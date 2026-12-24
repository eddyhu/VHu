import React, {useEffect, useRef, useState} from 'react';
import {getFileMeta, handleWebPExportSettings, copySomething} from '@utils/helper';
import {withGlobalContextConsumer, withTranslation} from '@app/context';
import {
  DEFAULT_SERVER_URL,
  DEFAULT_VIEWER_URL,
  normalizeServerUrl,
  createProject,
  listProjects,
  uploadProjectFile,
  uploadAsset,
  finishProject,
  resolveProjectUrl
} from '@utils/upload';
import {
  resolvePrefix,
  namespaceFileData,
  namespacePagedFrames,
  namespaceNestedFrames,
  namespaceAssetPath
} from '@utils/namespace';

import './generating-modal.less';

const GeneratingModal = ({globalData, framesData, messageData, t}) => {
  const {pagedFrames, nestedFrames, checkedKeys} = framesData;
  const [percentage, setPercentage] = useState(0);
  const [buttonText, setButtonText] = useState('processing design file');
  const [currentFileName, setCurrentFileName] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const [projectUrl, setProjectUrl] = useState('');
  const [copied, setCopied] = useState(false);

  const serverUrlRef = useRef(normalizeServerUrl(globalData.serverUrl || DEFAULT_SERVER_URL));
  const viewerUrlRef = useRef(normalizeServerUrl(globalData.viewerUrl || DEFAULT_VIEWER_URL));
  const projectIdRef = useRef('');
  const namespacePrefixRef = useRef('');
  const payloadRef = useRef<any>(null);
  const totalRef = useRef(0);
  const sentIndexRef = useRef(0);
  const uploadedRef = useRef(0);
  const exportWebPRef = useRef(!!globalData.exportWebP);

  // tell background to start exporting
  useEffect(() => {
    parent.postMessage(
      {
        type: 'ui:start-generating',
        selectedFrameKeys: checkedKeys,
        globalData
      },
      '*'
    );
  }, []);

  // listen to messages from background
  useEffect(() => {
    const {type, message} = messageData || {};
    switch (type) {
      case 'bg:document-got':
        startUpload(message.fileData);
        break;
      case 'bg:export-ready':
        uploadedRef.current = 0;
        sentIndexRef.current = 0;
        setPercentage(12);
        setButtonText('generating file');
        sendMessage({type: 'ui:export-image', index: 0});
        break;
      case 'bg:image-exported':
        handleImageExported(message);
        break;
      case 'bg:error':
        const {errorMessage} = message || {};
        setErrorMessage(errorMessage);
        break;
    }
  }, [messageData]);

  const setPercentageText = (percentage, buttonText) => {
    setPercentage(percentage);
    setButtonText(buttonText);
  };

  const sendMessage = message => {
    parent.postMessage(message, '*');
  };

  const getCountData = fileData => {
    return {
      frame: checkedKeys.length,
      component: fileData.components ? fileData.components.length : 0,
      exportSetting: fileData.exportSettings ? fileData.exportSettings.length : 0
    };
  };

  const getTotal = (count, includeComponents) =>
    Object.keys(count)
      .filter(key => (!includeComponents ? key !== 'component' : true))
      .map(key => count[key])
      .reduce((a, b) => a + b, 0);

  const startUpload = async fileData => {
    try {
      setErrorMessage('');
      const settings = {...globalData};
      delete settings.view;
      delete settings.imagesConvention;
      delete settings.overrideRepeatedImages;
      delete settings.serverUrl;
      delete settings.uploadProjectId;

      const exportSettings = handleWebPExportSettings(fileData.exportSettings, globalData.exportWebP);
      const fileDataWithExports = {...fileData, exportSettings};
      const countData = getCountData(fileData);
      exportWebPRef.current = !!globalData.exportWebP;
      totalRef.current = getTotal(countData, settings.includeComponents);

      const serverUrl = normalizeServerUrl(globalData.serverUrl || DEFAULT_SERVER_URL);
      const viewerUrl = normalizeServerUrl(globalData.viewerUrl || DEFAULT_VIEWER_URL);
      serverUrlRef.current = serverUrl;
      viewerUrlRef.current = viewerUrl;

      setPercentageText(6, 'uploading data');

      const sourceKey = `${(fileData.document && fileData.document.id) || ''}`;
      const targetProjectId = `${globalData.uploadProjectId || ''}`;
      let projectId = targetProjectId;
      let prefix = '';
      if (targetProjectId) {
        // Merge into an existing project. Re-uploads of the same source file
        // reuse its stored prefix; a new source file gets a fresh namespace so
        // file-local ids cannot collide with other files in the project.
        const projects = await listProjects(serverUrl);
        const target = projects.find(project => project.id === targetProjectId);
        if (!target) {
          throw new Error('目标项目不存在，请返回重新选择 / Target project no longer exists, please go back and reselect');
        }
        prefix = resolvePrefix(target.sources || [], sourceKey);
      } else {
        const project = await createProject(serverUrl, fileData.name || '未命名项目');
        projectId = project.id;
      }
      projectIdRef.current = projectId;
      namespacePrefixRef.current = prefix;

      payloadRef.current = {
        // Keep the existing project name when merging.
        name: targetProjectId ? undefined : fileData.name || '未命名项目',
        fileData: namespaceFileData(fileDataWithExports, prefix),
        pagedFrames: namespacePagedFrames(pagedFrames, prefix),
        nestedFrames: namespaceNestedFrames(nestedFrames, prefix),
        settings,
        merge: !!targetProjectId,
        sourceKey,
        sourcePrefix: prefix
      };
      await uploadProjectFile(serverUrl, projectId, payloadRef.current);

      if (totalRef.current > 0) {
        sendMessage({type: 'ui:start-exporting'});
      } else {
        await finalizeProject();
      }
    } catch (err) {
      handleUploadError(err);
    }
  };

  const exportWebP = (imgData, fileName) => {
    const {type} = getFileMeta(fileName);
    if (['png', 'jpg'].indexOf(type) < 0) {
      return Promise.resolve(null);
    }
    return new Promise(resolve => {
      const blob = new Blob([imgData], {type: `image/${type}`});
      const imageUrl = URL.createObjectURL(blob);
      const image = new Image();
      image.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = image.width;
        canvas.height = image.height;
        canvas.getContext('2d').drawImage(image, 0, 0);
        canvas.toBlob(webpBlob => {
          URL.revokeObjectURL(imageUrl);
          resolve(webpBlob);
        }, 'image/webp');
      };
      image.onerror = () => {
        URL.revokeObjectURL(imageUrl);
        resolve(null);
      };
      image.src = imageUrl;
    });
  };

  const uploadImageExport = async message => {
    const {type, fileName, imgData} = message;
    const serverUrl = serverUrlRef.current;
    const projectId = projectIdRef.current;
    const prefix = namespacePrefixRef.current;
    if (type === 'frame' || type === 'component') {
      await uploadAsset(serverUrl, projectId, namespaceAssetPath(`data/${fileName}`, prefix), imgData);
    } else if (type === 'exportSetting') {
      if (exportWebPRef.current) {
        const webpBlob = await exportWebP(imgData, fileName);
        if (webpBlob) {
          const {name} = getFileMeta(fileName);
          await uploadAsset(serverUrl, projectId, namespaceAssetPath(`data/exports/${name}.webp`, prefix), webpBlob);
        }
      }
      await uploadAsset(serverUrl, projectId, namespaceAssetPath(`data/exports/${fileName}`, prefix), imgData);
    }
  };

  const finalizeProject = async () => {
    const serverUrl = serverUrlRef.current;
    const result = await finishProject(serverUrl, projectIdRef.current);
    // Project links must point to the public viewer address, not the upload
    // endpoint (which may be a local SSH tunnel).
    const publicUrl = viewerUrlRef.current || serverUrl;
    const url = resolveProjectUrl(publicUrl, result.url || `/p/${projectIdRef.current}/`);
    setCurrentFileName('');
    setPercentage(100);
    setButtonText('over');
    setProjectUrl(url);
  };

  const handleImageExported = async message => {
    try {
      await uploadImageExport(message);
      uploadedRef.current += 1;
      const total = totalRef.current;
      setPercentage(Math.min(99, 12 + Math.floor((uploadedRef.current / Math.max(total, 1)) * 86)));

      const nextIndex = sentIndexRef.current + 1;
      if (nextIndex < total) {
        sentIndexRef.current = nextIndex;
        setCurrentFileName(message.fileActualName || message.fileName || '');
        sendMessage({type: 'ui:export-image', index: nextIndex});
      } else {
        setCurrentFileName('');
        setButtonText('uploading data');
        await finalizeProject();
      }
    } catch (err) {
      handleUploadError(err);
    }
  };

  const handleUploadError = err => {
    console.dir(err);
    setErrorMessage((err && err.message) || String(err));
  };

  const copyLink = e => {
    e && e.preventDefault();
    copySomething(projectUrl, () => {
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    });
  };

  const closePlugin = () => {
    parent.postMessage({type: 'ui:close-plugin'}, '*');
  };

  return (
    <div className="generating-modal-overlay">
      <div className="generating-modal">
        {errorMessage ? (
          <>
            <div className="modal-error type type--pos-small-bold">
              {t('upload failed')}
              {errorMessage}
            </div>
            <button className="button button--secondary" onClick={closePlugin}>
              {t('close check')}
            </button>
          </>
        ) : buttonText === 'over' && projectUrl ? (
          <>
            <div className="modal-tip type type--pos-small-bold">{t('exporting finished')}</div>
            <div className="project-url">
              <div className="project-url-label">{t('viewer url')}</div>
              <a href={projectUrl} target="_blank" rel="noopener noreferrer">
                {projectUrl}
              </a>
            </div>
            <a
              className="button button--primary btn-support"
              href={projectUrl}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t('open in website')}
            </a>
            <button className="button button--secondary btn-support" onClick={copyLink}>
              {copied ? t('copied') : t('copy link')}
            </button>
            <button className="button button--secondary" onClick={closePlugin}>
              {t('close plugin')}
            </button>
          </>
        ) : (
          <>
            <div className="modal-tip type type--pos-small-bold">{t("exporting and don't close")}</div>
            <button className="button button--primary" disabled>
              <div style={{width: `${percentage}%`}} />
              <span>
                {t(buttonText)} {currentFileName}
              </span>
            </button>
          </>
        )}
      </div>
    </div>
  );
};

export default withGlobalContextConsumer(withTranslation(GeneratingModal));
