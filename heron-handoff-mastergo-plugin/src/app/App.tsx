import React, {Fragment} from 'react';
import cn from 'classnames';
import {withGlobalContextProvider} from './context';
import {Loader} from '@components/icons';
import Footer from '@components/Footer';
import Welcome from '@pages/Welcome';
import Selector from '@pages/Selector';
import Settings from '@pages/Settings';
import Support from '@pages/Support';
import {getSelectedPagedFrames, optionsToContents} from '@utils/frames';
import {FIXED_EXPORT_OPTIONS} from '@utils/helper';
import {
  DEFAULT_SERVER_URL,
  DEFAULT_VIEWER_URL,
  getLegacyServerUrls,
  normalizeServerUrl
} from '@utils/upload';

import './assets/ds.css';
import './assets/base.less';
import './assets/widgets.less';
import './app.less';

interface Props {
  globalData: any;
  changeGlobalData: (property, value) => void;
  initializeGlobalData: (data) => void;
}

class App extends React.Component<Props> {
  state = {
    type: '',
    message: '',
    isWaiting: true,
    isWelcomed: false,
    supportVisible: false,
    framesData: {},
    error: ''
  };
  waitingTimer: any = null;
  changeMessage = (type, message) => {
    this.setState({type, message});
  };
  toggleWaiting = () => {
    this.setState({isWaiting: false});
    if (this.waitingTimer) {
      clearTimeout(this.waitingTimer);
      this.waitingTimer = null;
    }
  };
  hideWelcomePanel = () => {
    this.setState({isWelcomed: true});
  };
  toggleSupport = () => {
    const {supportVisible} = this.state;
    this.setState({supportVisible: !supportVisible});
  };
  handleFramesSelected = (allFrames, nestedFrames, checkedKeys) => {
    const pageIds = allFrames.map(({key}) => key);
    this.setState({
      framesData: {
        pagedFrames: getSelectedPagedFrames(allFrames, checkedKeys),
        nestedFrames: optionsToContents(nestedFrames, checkedKeys, true),
        checkedKeys: checkedKeys
          // 过滤掉 page id
          .filter(key => !pageIds.includes(key))
          .filter(key => !key.startsWith('temp-'))
      }
    });
  };
  async componentDidMount() {
    window.onmessage = async event => {
      let data = event.data;
      if (typeof data === 'string') {
        try {
          data = JSON.parse(data);
        } catch (err) {
          data = {};
        }
      }
      if (data && data.pluginMessage) {
        data = data.pluginMessage;
      }
      const {type, message} = data || {};
      this.changeMessage(type, message);
      if (type === 'bg:check-welcome' || type === 'bg:error') {
        this.toggleWaiting();
      }
      if (type === 'bg:error') {
        this.setState({error: (message && message.errorMessage) || 'Unknown error'});
      } else if (type === 'bg:document-got' || type === 'bg:frames-got') {
        // A new parsing/upload pass started; clear any previous error banner.
        if (this.state.error) this.setState({error: ''});
      }
      if (type === 'bg:settings-got') {
        const {settings} = message || {};
        // if no local settings, store default values
        const {globalData, initializeGlobalData} = this.props;
        if (!settings) {
          const slimGlobalData = {...globalData};
          delete slimGlobalData.view;
          parent.postMessage({type: 'ui:set-settings', settings: slimGlobalData}, '*');
        } else {
          const mergedSettings = {...globalData, ...settings};
          const legacyServerUrls = getLegacyServerUrls();
          let settingsChanged = false;

          // Naming/duplicate/WebP export options are fixed for our workflow;
          // override any old values persisted by earlier plugin versions.
          Object.keys(FIXED_EXPORT_OPTIONS).forEach(key => {
            if (mergedSettings[key] !== FIXED_EXPORT_OPTIONS[key]) {
              mergedSettings[key] = FIXED_EXPORT_OPTIONS[key];
              settingsChanged = true;
            }
          });

          // Upgrade stale upload URLs saved by older builds (e.g. localhost:5001
          // or an intranet HTTP server that the plugin webview cannot reach).
          const savedServerUrl = settings.serverUrl ? normalizeServerUrl(settings.serverUrl) : '';
          if (!savedServerUrl || legacyServerUrls.indexOf(savedServerUrl) >= 0) {
            const nextServerUrl = globalData.serverUrl || DEFAULT_SERVER_URL;
            if (mergedSettings.serverUrl !== nextServerUrl) {
              mergedSettings.serverUrl = nextServerUrl;
              settingsChanged = true;
            }
          }

          // Old settings had no separate public viewer URL; fill it with the
          // build-time default so generated links still point to the website.
          if (!mergedSettings.viewerUrl) {
            mergedSettings.viewerUrl = globalData.viewerUrl || DEFAULT_VIEWER_URL;
            settingsChanged = true;
          }

          if (settingsChanged) {
            const slimSettings = {...mergedSettings};
            delete slimSettings.view;
            parent.postMessage({type: 'ui:set-settings', settings: slimSettings}, '*');
          }
          initializeGlobalData(mergedSettings);
        }
      }
    };
    // Fallback: never leave the user stuck on the loading spinner if the
    // plugin main thread fails to send the initial message.
    this.waitingTimer = setTimeout(() => {
      if (this.state.isWaiting) {
        this.setState({isWaiting: false});
      }
    }, 800);
    // Tell the plugin main thread that the UI listener is ready (avoids missing initial messages)
    parent.postMessage({type: 'ui:ready'}, '*');
  }
  componentWillUnmount() {
    if (this.waitingTimer) {
      clearTimeout(this.waitingTimer);
      this.waitingTimer = null;
    }
  }
  render() {
    const {type, message, isWaiting, isWelcomed, supportVisible, framesData, error} = this.state;
    return (
      <div className="app">
        {error && (
          <div
            style={{
              position: 'absolute',
              left: 8,
              right: 8,
              top: 8,
              zIndex: 999,
              padding: '6px 8px',
              background: '#fdecec',
              color: '#b42318',
              fontSize: 11,
              borderRadius: 4,
              wordBreak: 'break-all'
            }}>
            {error}
          </div>
        )}
        {isWaiting && (
          <div className="app-loading">
            <Loader size={60} />
          </div>
        )}
        <div className={cn('app-wrapper', {'app-wrapper-visible': !isWaiting})}>
          {!isWelcomed ? (
            <Welcome
              isWaiting={isWaiting}
              messageData={{type, message}}
              onChecked={this.toggleWaiting}
              onWelcomed={this.hideWelcomePanel}
            />
          ) : (
            <Fragment>
              <Selector messageData={{type, message}} onNext={this.handleFramesSelected} />
              <Settings messageData={{type, message}} framesData={framesData} onFinished={this.toggleSupport} />
              <Support visible={supportVisible} onClose={this.toggleSupport} />
            </Fragment>
          )}
        </div>
        <Footer messageData={{type, message}} isWelcomed={isWelcomed} onSupportClick={this.toggleSupport} />
      </div>
    );
  }
}

export default withGlobalContextProvider(App);
