import React, {useEffect, useState} from 'react';
import {withGlobalContextConsumer, withTranslation} from '@app/context';
import {changeSettingsAndNotifyBackground} from '@utils/helper';
import {DEFAULT_SERVER_URL, normalizeServerUrl} from '@utils/upload';

const Upload = ({globalData, changeGlobalData, t}) => {
  const currentUrl = globalData.serverUrl || DEFAULT_SERVER_URL;
  const [value, setValue] = useState(currentUrl);

  useEffect(() => {
    setValue(currentUrl);
  }, [currentUrl]);

  const commit = () => {
    const normalized = normalizeServerUrl(value);
    setValue(normalized);
    if (normalized !== currentUrl) {
      changeGlobalData('serverUrl', normalized);
      changeSettingsAndNotifyBackground(globalData, {serverUrl: normalized});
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
          value={value}
          placeholder={DEFAULT_SERVER_URL}
          onChange={e => setValue(e.target.value)}
          onBlur={commit}
          onKeyDown={handleKeyDown}
        />
      </div>
      <div className="form-item-helper">
        <label className="label" />
        <div className="helper">{t('server url hint')}</div>
      </div>
    </div>
  );
};

export default withGlobalContextConsumer(withTranslation(Upload, 'settings'));
