// Messages between the plugin main thread (code.js) and the UI (ui.html).
// MasterGo delivers messages as plain objects (no Figma `pluginMessage` wrapper).
export const unwrapMessage = (rawMessage: any) => {
  if (rawMessage && rawMessage.pluginMessage) {
    return rawMessage.pluginMessage;
  }
  return rawMessage || {};
};

export const sendMessage = message => {
  // console.log(message.type)
  mg.ui.postMessage(message);
};

export const sendMessageToBackground = (type, message) => {
  parent.postMessage({type, message}, '*');
};

export const changeSettingsAndNotifyBackground = (globalData, changes) => {
  const slimGlobalData = {...globalData};
  delete slimGlobalData.view;
  parent.postMessage(
    {
      type: 'ui:set-settings',
      settings: {...slimGlobalData, ...changes}
    },
    '*'
  );
};

export const asyncForEach = async (array, callback) => {
  for (let index = 0; index < array.length; index++) {
    await callback(array[index], index, array);
  }
};

export const camelCase = (text, pascalCase?) => {
  const capitalizeText = text => text[0].toUpperCase() + text.slice(1);
  const pieces = text.split('-');
  return pieces.map((piece, index) => (!pascalCase && index === 0 ? piece : capitalizeText(piece))).join('');
};

// replace `/`、`:` and space as -
export const trimFilePath = filePath =>
  filePath
    .replace(/\//g, '-')
    .replace(/:/g, '-')
    .replace(/ /g, '');

export const getFileName = (exportSetting, imagesConvention?) => {
  const {name, format} = exportSetting;
  const suffix = exportSetting.suffix || '';
  const constraint = exportSetting.constraint || {type: 'SCALE', value: 1};
  let fileName = suffix ? `${name}-${suffix}` : name;
  const isScaleX = /^@([1-9]\d*)x$/.test(suffix);
  const isWithoutConstraint = format === 'SVG' || format === 'PDF';
  const scale = isWithoutConstraint || isScaleX ? '' : `@${constraint.value}x`;
  const fileFormat = `${format}`.toLowerCase();
  fileName = `${fileName}${scale}.${fileFormat}`;
  return getConventionName(fileName, imagesConvention);
};

export const getConventionName = (name, convention) => {
  switch (convention) {
    case 1:
      return trimFilePath(name).replace(/-/g, '_');
    case 2:
      return trimFilePath(name);
    case 3:
      return camelCase(trimFilePath(name));
    case 4:
      return camelCase(trimFilePath(name), true);
    default:
      return trimFilePath(name);
  }
};

export const getFileMeta = fileName => {
  const pieces = fileName.split('.');
  const type = pieces[pieces.length - 1];
  pieces.pop();
  const name = pieces.join('.');
  return {type, name};
};

export const handleWebPExportSettings = (exportSettings, exportWebP) => {
  if (!exportWebP) {
    return exportSettings;
  }
  const newExportSettings = [...exportSettings];
  exportSettings.map(exportSetting => {
    if (['PNG', 'JPG'].indexOf(exportSetting.format) > -1) {
      const {name} = getFileMeta(exportSetting.fileName);
      newExportSettings.push({...exportSetting, format: 'WEBP', fileName: `${name}.webp`});
    }
  });
  return newExportSettings;
};

// get source Code
export const getSourceCode = url =>
  fetch(url, {cache: 'reload'})
    .then(response => response.text())
    .catch(error => {
      console.dir(error);
      return {err: error};
    });

// get buffer data
export const getBufferData = url => {
  return fetch(url)
    .then(response => response.arrayBuffer())
    .catch(error => {
      console.dir(error);
      return {err: error};
    });
};

export const copySomething = (text, callback?) => {
  const textarea = document.createElement('textarea');
  textarea.setAttribute('readonly', 'readonly');
  textarea.value = text;
  document.body.appendChild(textarea);
  textarea.focus();
  textarea.setSelectionRange(0, 9999);
  if (document.execCommand('copy')) {
    document.execCommand('copy');
    callback && callback();
  }
  document.body.removeChild(textarea);
};

export const sliceName = name => {
  const namePieces = name.split('.');
  const format = namePieces.pop();
  return [namePieces.join('.'), format];
};

export const renameImages = names => {
  const count = {};
  const namesArray = [...names];
  namesArray.forEach(function(x, i) {
    const [m, n] = sliceName(x);
    if (namesArray.indexOf(x) !== i) {
      const c = x in count ? (count[x] = count[x] + 1) : (count[x] = 1);
      let j = c;
      let k = m + '-' + j + '.' + n;

      while (namesArray.indexOf(k) !== -1) {
        k = m + '-' + ++j + '.' + n;
      }
      namesArray[i] = k;
    }
  });
  return namesArray;
};

// MasterGo uses `isVisible` while the viewer expects `visible`.
export const isVisibleNode = node => {
  if (!node) return false;
  if (node.type === 'PAGE' || node.type === 'DOCUMENT') return true;
  if (node.isVisible === false) return false;
  const parent = node.parent;
  if (!parent || parent.type === 'PAGE' || parent.type === 'DOCUMENT') return true;
  return isVisibleNode(parent);
};

export const hasStyleId = styleId => typeof styleId === 'string' && styleId.length > 0;

// Convert MasterGo paints into the shape the viewer expects (Figma-like):
// `isVisible` -> `visible`, alpha folded into `opacity`, gradient transform -> gradientTransform.
export const normalizePaint = paint => {
  if (!paint) return paint;
  const normalized: any = {...paint};
  if (normalized.isVisible !== undefined) {
    normalized.visible = normalized.isVisible !== false;
    delete normalized.isVisible;
  } else if (normalized.visible === undefined) {
    normalized.visible = true;
  }
  if (normalized.type === 'SOLID') {
    if (normalized.opacity === undefined) {
      normalized.opacity =
        normalized.color && typeof normalized.color.a === 'number'
          ? normalized.color.a
          : normalized.alpha !== undefined
          ? normalized.alpha
          : 1;
    }
  } else {
    if (normalized.opacity === undefined) {
      normalized.opacity = normalized.alpha !== undefined ? normalized.alpha : 1;
    }
    if (normalized.transform && !normalized.gradientTransform) {
      normalized.gradientTransform = normalized.transform;
    }
    if (normalized.gradientStops) {
      normalized.gradientStops = normalized.gradientStops.map(stop => ({
        ...stop,
        color: stop.color ? {...stop.color} : stop.color
      }));
    }
  }
  return normalized;
};

export const normalizePaints = paints => (Array.isArray(paints) ? paints.map(normalizePaint) : paints);

// Convert MasterGo effects into the shape the viewer expects (`isVisible` -> `visible`).
export const normalizeEffect = effect => {
  if (!effect) return effect;
  const normalized: any = {...effect};
  if (normalized.visible === undefined) {
    normalized.visible = normalized.isVisible !== false;
  }
  if (normalized.isEffectShow === false) {
    normalized.visible = false;
  }
  delete normalized.isVisible;
  if (normalized.color) {
    normalized.color = {...normalized.color};
  }
  return normalized;
};

export const normalizeEffects = effects => (Array.isArray(effects) ? effects.map(normalizeEffect) : effects);

// MasterGo variantProperties: Array<{property, value}> -> viewer expects [property, value] pairs.
export const normalizeVariantProperties = (variantProperties?) => {
  if (!Array.isArray(variantProperties)) return undefined;
  return variantProperties
    .map(item => {
      if (Array.isArray(item)) return item;
      if (!item) return null;
      return [item.property, item.value];
    })
    .filter(item => item && item[0] !== undefined);
};

export function getNameAndVariantsProperties(mainComponent) {
  if (!mainComponent) {
    return {name: '', variantProperties: undefined};
  }
  const variantProperties = normalizeVariantProperties(mainComponent.variantProperties);
  if (mainComponent.parent && mainComponent.parent.type === 'COMPONENT_SET') {
    return {name: mainComponent.parent.name, variantProperties};
  }
  return {name: mainComponent.name, variantProperties};
}
