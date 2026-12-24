import React, {useEffect, useState} from 'react';
import {withGlobalContextConsumer, withTranslation} from '@app/context';
import {changeSettingsAndNotifyBackground} from '@utils/helper';
import {DEFAULT_SERVER_URL, DEFAULT_VIEWER_URL, normalizeServerUrl, listProjects} from '@utils/upload';

const Upload = ({globalData, changeGlobalData, t}) => {
  const currentServerUrl = normalizeServerUrl(globalData.serverUrl || DEFAULT_SERVER_URL);
  const currentViewerUrl = normalizeServerUrl(globalData.viewerUrl || DEFAULT_VIEWER_URL);
  const [serverValue, setServerValue] = useState(currentServerUrl);
  const [viewerValue, setViewerValue] = useState(currentViewerUrl);
  const [projects, setProjects] = useState<any[]>([]);
  const [projectsLoading, setProjectsLoading] = useState(false);
  const [projectsLoaded, setProjectsLoaded] = useState(false);
  const [projectsError, setProjectsError] = useState('');
  const selectedProjectId = `${globalData.uploadProjectId || ''}`;

  const loadProjects = async () => {
    setProjectsLoading(true);
    setProjectsLoaded(false);
    setProjectsError('');
    try {
      const list = await listProjects(currentServerUrl);
      setProjects(list);
      setProjectsLoaded(true);
    } catch (err) {
      setProjects([]);
      setProjectsError((err && err.message) || String(err));
    } finally {
      setProjectsLoading(false);
    }
  };

  useEffect(() => {
    loadProjects();
  }, [currentServerUrl]);

  // The saved target may have been deleted on the server (including settings
  // that finish loading after the initial project list request). Fall back to
  // "new project" as soon as we know the list and the saved id is missing.
  useEffect(() => {
    if (!projectsLoaded || projectsLoading) return;
    if (selectedProjectId && !projects.some(project => project.id === selectedProjectId)) {
      changeGlobalData('uploadProjectId', '');
      changeSettingsAndNotifyBackground(globalData, {uploadProjectId: ''});
    }
  }, [selectedProjectId, projects, projectsLoaded, projectsLoading]);

  const handleProjectChange = e => {
    const value = e.target.value;
    changeGlobalData('uploadProjectId', value);
    changeSettingsAndNotifyBackground(globalData, {uploadProjectId: value});
  };

  useEffect(() => {
    setServerValue(currentServerUrl);
  }, [currentServerUrl]);

  useEffect(() => {
    setViewerValue(currentViewerUrl);
  }, [currentViewerUrl]);

  const commitServer = () => {
    const normalized = normalizeServerUrl(serverValue);
    setServerValue(normalized);
    if (normalized !== currentServerUrl) {
      changeGlobalData('serverUrl', normalized);
      changeSettingsAndNotifyBackground(globalData, {serverUrl: normalized});
    }
  };

  const commitViewer = () => {
    const normalized = normalizeServerUrl(viewerValue);
    setViewerValue(normalized);
    if (normalized !== currentViewerUrl) {
      changeGlobalData('viewerUrl', normalized);
      changeSettingsAndNotifyBackground(globalData, {viewerUrl: normalized});
    }
  };

  const handleKeyDown = e => {
    if (e.key === 'Enter') {
      e.currentTarget.blur();
    }
  };

  return (
    <div className="settings-block">
      <div className="section-title type type--pos-medium-bold">{t('upload')}</div>
      <div className="form-item">
        <label className="label">{t('target project')}</label>
        <select
          name="uploadProjectId"
          className="select"
          value={selectedProjectId}
          onChange={handleProjectChange}
          disabled={projectsLoading}
        >
          <option value="">{t('new project')}</option>
          {projects.map(project => (
            <option value={project.id} key={project.id}>
              {project.name || project.id}
              {project.frameCount ? ` (${project.frameCount})` : ''}
            </option>
          ))}
        </select>
      </div>
      <div className="form-item-helper">
        <label className="label" />
        <div className="helper">
          <span>{projectsError ? t('projects load failed') : t('target project hint')}</span>
          <a onClick={loadProjects} style={{marginLeft: 8, cursor: 'pointer', whiteSpace: 'nowrap'}}>
            {t('refresh projects')}
          </a>
        </div>
      </div>
      <div className="form-item">
        <label className="label">{t('server url')}</label>
        <input
          name="serverUrl"
          type="text"
          className="input"
          value={serverValue}
          placeholder={DEFAULT_SERVER_URL}
          onChange={e => setServerValue(e.target.value)}
          onBlur={commitServer}
          onKeyDown={handleKeyDown}
        />
      </div>
      <div className="form-item-helper">
        <label className="label" />
        <div className="helper">{t('server url hint')}</div>
      </div>
      <div className="form-item">
        <label className="label">{t('viewer url')}</label>
        <input
          name="viewerUrl"
          type="text"
          className="input"
          value={viewerValue}
          placeholder={DEFAULT_VIEWER_URL}
          onChange={e => setViewerValue(e.target.value)}
          onBlur={commitViewer}
          onKeyDown={handleKeyDown}
        />
      </div>
      <div className="form-item-helper">
        <label className="label" />
        <div className="helper">{t('viewer url hint')}</div>
      </div>
    </div>
  );
};

export default withGlobalContextConsumer(withTranslation(Upload, 'settings'));
