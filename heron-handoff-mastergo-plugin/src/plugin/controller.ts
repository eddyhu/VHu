import {getAllPagedFrames} from '@utils/frames';
import {sendMessage, unwrapMessage, FIXED_EXPORT_OPTIONS} from '@utils/helper';
import {exportFrame, exportComponent, exportSlice} from '@utils/export';
import {walkDocument} from '@utils/walk';
import {getSelectedArtboards, initial, listenToChange, skipNextSelectionChange} from './background';

let fileData, globalData;
let frameNodes = [],
  exportSettingNodes = [],
  componentNodes = [],
  exportNodes = [];

mg.showUI(__html__, {width: 320, height: 520});

// Register the message handler BEFORE doing anything else, so UI messages
// (including the `ui:ready` handshake) are never lost if an init step fails.
mg.ui.onmessage = async rawMsg => {
  try {
    const msg = unwrapMessage(rawMsg);
    if (msg.type === 'ui:ready') {
      // UI listener is ready, (re)send initial state
      await initial();
    } else if (msg.type === 'ui:set-welcomed') {
      try {
        await mg.clientStorage.setAsync('welcomed', true);
      } catch (err) {
        console.log(err);
      }
    } else if (msg.type === 'ui:set-settings') {
      try {
        await mg.clientStorage.setAsync('heronHandoff.settings', msg.settings);
      } catch (err) {
        console.log(err);
      }
    } else if (msg.type === 'ui:get-frames') {
      sendMessage({
        type: 'bg:frames-got',
        message: {
          currentPageId: mg.document.currentPage.id,
          allFrames: getAllPagedFrames(mg.document),
          selectedFrames: getSelectedArtboards()
        }
      });
    } else if (msg.type === 'ui:checked-keys-changed') {
      const selectedKeys = msg.message || [];
      // Only the current page's selection can be changed in MasterGo
      try {
        const currentPage = mg.document.currentPage;
        skipNextSelectionChange();
        currentPage.selection = currentPage.children.filter(({id}) => selectedKeys.includes(id));
      } catch (err) {
        console.log(err);
      }
    } else if (msg.type === 'ui:start-generating') {
      const {selectedFrameKeys, globalData: gd} = msg;
      globalData = {...gd, ...FIXED_EXPORT_OPTIONS};
      const data = walkDocument(mg.document, selectedFrameKeys || [], globalData);
      fileData = data.fileData;
      frameNodes = data.frameNodes;
      exportSettingNodes = data.exportSettingNodes;
      componentNodes = data.componentNodes;

      sendMessage({
        type: 'bg:document-got',
        message: {fileData}
      });
    } else if (msg.type === 'ui:start-exporting') {
      const {includeComponents} = globalData;
      exportNodes = frameNodes.concat(exportSettingNodes, includeComponents ? componentNodes : []);
      sendMessage({
        type: 'bg:export-ready'
      });
    } else if (msg.type === 'ui:export-image') {
      // will post bg:image-exported message
      const {index} = msg;
      const {exportType, node} = exportNodes[index];
      switch (exportType) {
        case 'frame':
          await exportFrame(node);
          break;
        case 'exportSetting':
          await exportSlice(node, fileData.exportSettings, index - frameNodes.length);
          break;
        case 'component':
          await exportComponent(node);
          break;
      }
    } else if (msg.type === 'ui:close-plugin') {
      mg.closePlugin();
    }
  } catch (err) {
    console.error(err);
    sendMessage({
      type: 'bg:error',
      message: {errorMessage: (err && err.message) || String(err)}
    });
  }
};

// get if welcomed and settings from local storage
initial();

// listen selection or current page change,
// then tell UI to change checked frames
listenToChange();
