import {sendMessage, trimFilePath} from '../utils/helper';

export const handleError = node => {
  const errorMessage = node.name;
  sendMessage({
    type: 'bg:error',
    message: {
      errorMessage
    }
  });
  try {
    const currentPage = mg.document.currentPage;
    const page =
      node.parent && node.parent.type === 'PAGE'
        ? node.parent
        : node.parent && node.parent.parent && node.parent.parent.type === 'PAGE'
        ? node.parent.parent
        : null;
    if (page && page.id === currentPage.id) {
      currentPage.selection = [node];
    }
  } catch (err) {
    // ignore selection errors
  }
  try {
    mg.viewport.scrollAndZoomIntoView([node]);
  } catch (err) {
    // ignore viewport errors
  }
};

// start export frames's image
export const exportFrame = async frameNode => {
  try {
    const imgData = await frameNode.exportAsync({
      format: 'PNG',
      constraint: {
        type: 'SCALE',
        value: 2
      }
    });
    const fileName = trimFilePath(`${frameNode.id}.png`);
    const fileActualName = `${frameNode.name}.png`;
    sendMessage({
      type: 'bg:image-exported',
      message: {
        imgData,
        fileActualName,
        fileName,
        type: 'frame'
      }
    });
  } catch (err) {
    // console.log(err)
    handleError(frameNode);
  }
};

// start export exportSettings' image
export const exportSlice = async (exportNode, exportSettings, index) => {
  try {
    const exportSetting = {...exportSettings[index]};
    const {fileName, format} = exportSetting;
    const isWithoutConstraint = format === 'SVG' || format === 'PDF';
    // Only pass properties accepted by MasterGo's exportAsync
    const cleanExportSetting: any = {format};
    if (!isWithoutConstraint) {
      cleanExportSetting.constraint = exportSetting.constraint || {type: 'SCALE', value: 1};
    }
    if (exportSetting.useAbsoluteBounds !== undefined) {
      cleanExportSetting.useAbsoluteBounds = exportSetting.useAbsoluteBounds;
    }
    if (exportSetting.useRenderBounds !== undefined) {
      cleanExportSetting.useRenderBounds = exportSetting.useRenderBounds;
    }
    const imgData = await exportNode.exportAsync(cleanExportSetting);
    sendMessage({
      type: 'bg:image-exported',
      message: {
        imgData,
        fileActualName: fileName,
        fileName,
        type: 'exportSetting'
      }
    });
  } catch (err) {
    console.log(err);
    handleError(exportNode);
  }
};

// start export components's image
export const exportComponent = async componentNode => {
  try {
    const imgData = await componentNode.exportAsync({
      format: 'PNG',
      constraint: {
        type: 'SCALE',
        value: 2
      }
    });
    const fileName = trimFilePath(`${componentNode.id}.png`);
    const fileActualName = `${componentNode.name}.png`;
    sendMessage({
      type: 'bg:image-exported',
      message: {
        imgData,
        fileActualName,
        fileName,
        type: 'component'
      }
    });
  } catch (err) {
    // console.log(err)
    handleError(componentNode);
  }
};
