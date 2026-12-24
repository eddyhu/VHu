import React, {useEffect, useState} from 'react';
import {withGlobalContextConsumer, withTranslation} from '@app/context';
import {changeSettingsAndNotifyBackground} from '@utils/helper';
import {DEFAULT_SERVER_URL, DEFAULT_VIEWER_URL, normalizeServerUrl} from '@utils/upload';

const Upload = ({globalData, changeGlobalData, t}) => {
  const currentServerUrl = normalizeServerUrl(globalData.serverUrl || DEFAULT_SERVER_URL);
  const currentViewerUrl = normalizeServerUrl(globalData.viewerUrl || DEFAULT_VIEWER_URL);
  const [serverValue, setServerValue] = useState(currentServerUrl);
  const [viewerValue, setViewerValue] = useState(currentViewerUrl);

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
