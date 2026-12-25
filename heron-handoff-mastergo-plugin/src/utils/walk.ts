import {
  isVisibleNode,
  getFileName,
  getConventionName,
  renameImages,
  getNameAndVariantsProperties,
  normalizePaints,
  normalizeEffects,
  normalizeVariantProperties,
  hasStyleId,
  FIXED_EXPORT_OPTIONS
} from './helper';
import {getTextNodeStyle} from './text';
import {getFillStyle, getTextStyle, getEffectStyle, getGridStyle} from './style';

interface FileData {
  isFromPlugin: boolean;
  name: string;
  document: object;
  [propName: string]: any;
}

interface TreeNode {
  id: string;
  name: string;
  type: string;
  [propName: string]: any;
}

interface Style {
  id: string;
  key: string;
  name: string;
  description: string;
  remote: boolean;
}

interface Styles {
  fill?: Style;
  stroke?: Style;
  effect?: Style;
  text?: Style;
}

// map node type
const nodeTypeMaps = {
  POLYGON: 'REGULAR_POLYGON',
  PAGE: 'CANVAS'
};

const getStyleInformation = (styleId, convention): Style | null => {
  let style: any = null;
  try {
    style = mg.getStyleById(styleId);
  } catch (err) {
    style = null;
  }
  if (!style) {
    return null;
  }
  const {id, name, description} = style;
  const key = style.ukey || style.key || '';
  const remote = style.isExternal !== undefined ? !!style.isExternal : !!style.remote;
  return {id, key, name: getConventionName(name, convention), description: description || '', remote};
};

const getStyles = (node, convention) => {
  const fillStyleId = hasStyleId(node.fillStyleId) ? node.fillStyleId : '';
  const textStyleId = hasStyleId(node.textStyleId) ? node.textStyleId : '';
  const strokeStyleId = hasStyleId(node.strokeFillStyleId)
    ? node.strokeFillStyleId
    : hasStyleId(node.strokeStyleId)
    ? node.strokeStyleId
    : '';
  const effectStyleId = hasStyleId(node.effectStyleId) ? node.effectStyleId : '';
  if (!fillStyleId && !textStyleId && !strokeStyleId && !effectStyleId) {
    return false;
  }
  const styles: Styles = {};
  if (fillStyleId) {
    const style = getStyleInformation(fillStyleId, convention);
    if (style) styles.fill = style;
  }
  if (textStyleId) {
    const style = getStyleInformation(textStyleId, convention);
    if (style) styles.text = style;
  }
  if (strokeStyleId) {
    const style = getStyleInformation(strokeStyleId, convention);
    if (style) styles.stroke = style;
  }
  if (effectStyleId) {
    const style = getStyleInformation(effectStyleId, convention);
    if (style) styles.effect = style;
  }
  return Object.keys(styles).length ? styles : false;
};

const assignProperties = (treeNode, node) => {
  if (node.isVisible !== undefined) {
    treeNode.visible = node.isVisible;
  }
  if (node.isLocked !== undefined) {
    treeNode.locked = node.isLocked;
  }
  if (node.effects !== undefined) {
    treeNode.effects = normalizeEffects(node.effects);
  }
  const allowedProperties = [
    'blendMode',
    'clipsContent',
    'absoluteTransform',
    'relativeTransform',
    'isMask',
    'isMaskOutline',
    'booleanOperation'
  ];
  if (node.opacity !== 1 && node.opacity !== undefined) {
    treeNode.opacity = node.opacity;
  }
  allowedProperties.map(property => {
    if (node[property] !== undefined) {
      treeNode[property] = node[property];
    }
  });
};

// MasterGo export settings are close to Figma's, but use `fileName`/`isSuffix` instead of `suffix`.
// Normalize them into the shape the viewer/export helper expects, while keeping a clean copy for exportAsync.
const normalizeExportSetting = (rawSetting, node, imagesConvention) => {
  const format = `${rawSetting.format || 'PNG'}`.toUpperCase();
  const isWithoutConstraint = format === 'SVG' || format === 'PDF';
  let constraint = rawSetting.constraint;
  if (!constraint && !isWithoutConstraint) {
    constraint = {type: 'SCALE', value: 1};
  }
  let suffix = '';
  if (typeof rawSetting.suffix === 'string') {
    suffix = rawSetting.suffix;
  } else if (rawSetting.isSuffix && typeof rawSetting.fileName === 'string') {
    suffix = rawSetting.fileName;
  }
  const extendedExportSetting: any = {
    ...rawSetting,
    format,
    suffix,
    constraint,
    id: node.id,
    name: node.name
  };
  if (isWithoutConstraint) {
    delete extendedExportSetting.constraint;
  }
  extendedExportSetting.fileName = getFileName(extendedExportSetting, imagesConvention);
  return extendedExportSetting;
};

const handleExportSettings = (treeNode, node, callback, imagesConvention?) => {
  if (node.exportSettings) {
    treeNode.exportSettings = node.exportSettings.map(setting =>
      normalizeExportSetting(setting, node, imagesConvention)
    );
    // store all exports
    if (node.exportSettings.length) {
      callback && callback(node.exportSettings);
    }
  }
};

const handleBoundingBox = (treeNode, node, type) => {
  if (type !== 'CANVAS' && type !== 'DOCUMENT') {
    try {
      treeNode.absoluteBoundingBox = {
        x: node.absoluteTransform[0][2],
        y: node.absoluteTransform[1][2],
        width: node.width,
        height: node.height
      };
    } catch (err) {
      if (node.absoluteBoundingBox) {
        treeNode.absoluteBoundingBox = node.absoluteBoundingBox;
      }
    }
  }
};

const handleCornerRadius = (treeNode, node) => {
  try {
    if (node.cornerRadius !== undefined) {
      // four corners equal
      if (typeof node.cornerRadius === 'number') {
        const radii = [node.topLeftRadius, node.topRightRadius, node.bottomRightRadius, node.bottomLeftRadius];
        const hasDifferentRadii =
          radii.every(r => typeof r === 'number') && radii.some(r => r !== node.cornerRadius);
        if (hasDifferentRadii) {
          treeNode.rectangleCornerRadii = radii;
        } else if (node.cornerRadius) {
          treeNode.cornerRadius = node.cornerRadius;
          treeNode.rectangleCornerRadii = Array.from(Array(4), () => node.cornerRadius);
        }
      } else {
        // four corners not equal
        const radii = [node.topLeftRadius, node.topRightRadius, node.bottomRightRadius, node.bottomLeftRadius];
        if (radii.every(r => typeof r === 'number')) {
          treeNode.rectangleCornerRadii = radii;
          if (radii.every(r => r === radii[0])) {
            treeNode.cornerRadius = radii[0];
          }
        }
      }
    }
  } catch (err) {
    console.warn('Skipped non-critical node metadata issue:', node && node.name, err);
  }
};

const handleStroke = (treeNode, node) => {
  try {
    const top = node.strokeTopWeight;
    const right = node.strokeRightWeight;
    const bottom = node.strokeBottomWeight;
    const left = node.strokeLeftWeight;
    const hasSideWeights = [top, right, bottom, left].every(weight => typeof weight === 'number');
    const isMixedStroke =
      node.strokeWeight === mg.mixed || (hasSideWeights && (top !== right || right !== bottom || bottom !== left));
    if (isMixedStroke) {
      if (hasSideWeights) {
        treeNode.strokeTopWeight = top;
        treeNode.strokeRightWeight = right;
        treeNode.strokeBottomWeight = bottom;
        treeNode.strokeLeftWeight = left;
      }
    } else if (node.strokeWeight) {
      // equal border
      treeNode.strokeWeight = node.strokeWeight;
    }
    if (node.strokeDashes && node.strokeDashes.length) {
      treeNode.strokeDashes = node.strokeDashes;
    }
  } catch (err) {
    console.warn('Skipped non-critical node metadata issue:', node && node.name, err);
  }
};

const handleStyle = (treeNode, node, type, convention) => {
  if (type !== 'TEXT' || !treeNode.isMixedText || !treeNode.fills) {
    if (node.fills !== undefined && typeof node.fills !== 'symbol') {
      treeNode.fills = normalizePaints(node.fills);
    }
  }
  if (node.strokes !== undefined) {
    treeNode.strokes = normalizePaints(node.strokes);
    handleStroke(treeNode, node);
    treeNode.strokeAlign = node.strokeAlign || 'INSIDE';
  }
  const styles = getStyles(node, convention);
  if (styles) {
    treeNode.styles = styles;
  }
};

const handleSpecialNode = (treeNode, node, type, convention) => {
  switch (type) {
    case 'CANVAS':
      treeNode.backgroundColor = node.bgColor
        ? {...node.bgColor}
        : node.backgrounds && node.backgrounds[0]
        ? node.backgrounds[0]
        : undefined;
      break;
    case 'TEXT':
      treeNode.characters = node.characters;
      const textStyle = getTextNodeStyle(node);
      const isMixedText = Array.isArray(textStyle);
      treeNode.isMixedText = isMixedText;
      if (isMixedText) {
        const firstStyle = {...textStyle[0]};
        delete firstStyle.text;
        treeNode.style = firstStyle;
        treeNode.textTable = textStyle;
        treeNode.fills = textStyle[0].fills;
      } else {
        treeNode.textTable = [];
        treeNode.style = textStyle;
        if (!treeNode.fills && textStyle && textStyle.fills) {
          treeNode.fills = textStyle.fills;
        }
      }
      break;
    case 'COMPONENT':
      try {
        const {name, variantProperties} = getNameAndVariantsProperties(node);
        treeNode.name = getConventionName(name || node.name, convention);
        treeNode.variantProperties = variantProperties;
        treeNode.key = node.ukey || node.key || '';
        treeNode.description = node.description || '';
      } catch (err) {
        console.warn('Skipped non-critical node metadata issue:', node && node.name, err);
      }
      break;
    case 'INSTANCE':
      try {
        let mainComponent: any = null;
        try {
          mainComponent = node.mainComponent;
        } catch (err) {
          // Detached/remote instances can throw when reading mainComponent.
          console.warn('Could not read mainComponent for instance:', node && node.name, err);
        }
        if (mainComponent) {
          const {id, ukey, key, description} = mainComponent;
          const {name, variantProperties} = getNameAndVariantsProperties(mainComponent);
          treeNode.variantProperties = variantProperties;
          treeNode.mainComponent = {
            id: id || '',
            name: getConventionName(name || mainComponent.name || '', convention) || '',
            key: ukey || key || '',
            description: description || ''
          };
        } else {
          // Remote/detached instances may have no mainComponent. Always emit a
          // fallback object: the viewer expects `mainComponent` to exist.
          treeNode.variantProperties = normalizeVariantProperties(node.variantProperties);
          treeNode.mainComponent = {
            id: '',
            name: getConventionName(node.name || '', convention) || '',
            key: '',
            description: ''
          };
        }
      } catch (err) {
        console.warn('Skipped non-critical node metadata issue:', node && node.name, err);
        try {
          treeNode.mainComponent = {
            id: '',
            name: getConventionName(node.name || '', convention) || '',
            key: '',
            description: ''
          };
        } catch (fallbackErr) {
          treeNode.mainComponent = {id: '', name: `${(node && node.name) || ''}`, key: '', description: ''};
        }
      }
      break;
  }
};

// walk file to get file data
export const walkDocument = (document, selectedFrameKeys, globalData) => {
  const {includeComponents} = globalData;
  // Naming style, slice naming and duplicate-slice behavior are fixed.
  const {convention, imagesConvention, overrideRepeatedImages} = FIXED_EXPORT_OPTIONS;
  const fileData: FileData = {
    isFromPlugin: true,
    name: document.name,
    document: {}
  };
  let componentNodes = [];
  const frameNodes = [];
  const exportSettingNodes = [];
  let exportSettings = [];

  const step = (node, isSteppingComponent?) => {
    const type = nodeTypeMaps[node.type] || node.type;
    const treeNode: TreeNode = {
      id: node.id,
      name: isSteppingComponent ? getConventionName(node.name, convention) : node.name,
      type
    };
    assignProperties(treeNode, node);
    handleSpecialNode(treeNode, node, type, convention);
    handleStyle(treeNode, node, type, convention);
    handleCornerRadius(treeNode, node);
    handleBoundingBox(treeNode, node, type);
    handleExportSettings(treeNode, node, (rawExportSettings?) => {
      const nodeExportSettings = (rawExportSettings || []).map(setting =>
        normalizeExportSetting(setting, node, imagesConvention)
      );
      treeNode.exportSettings = nodeExportSettings;
      // should not export if isn't visible (also if an ancestor is not visible) or is mask
      if (!isSteppingComponent && isVisibleNode(node) && !node.isMask) {
        nodeExportSettings.map(nodeExportSetting => {
          const extendedExportSetting = {...nodeExportSetting, id: node.id, name: node.name};
          let exportedImageName = getFileName(extendedExportSetting, imagesConvention);
          extendedExportSetting.fileName = exportedImageName;
          if (
            !(overrideRepeatedImages && exportSettings.map(({fileName}) => fileName).indexOf(exportedImageName) > -1)
          ) {
            exportSettings.push(extendedExportSetting);
            exportSettingNodes.push({exportType: 'exportSetting', node});
          }
        });
      }
    }, imagesConvention);

    if (node.children) {
      treeNode.children = node.children
        .filter(child => {
          // exclude frames that are not selected
          const isArtboard = child.parent && child.parent.type === 'PAGE' && child.type === 'FRAME';
          if (isArtboard && selectedFrameKeys.indexOf(child.id) > -1) {
            frameNodes.push({exportType: 'frame', node: child});
          }
          return isArtboard
            ? selectedFrameKeys.indexOf(child.id) > -1
            : child.parent && child.parent.type !== 'PAGE';
        })
        .map(child => step(child));
    }
    return treeNode;
  };

  // handle styles
  fileData.styles = {
    FILL: mg.getLocalPaintStyles().map(style => getFillStyle(style, convention)),
    TEXT: mg.getLocalTextStyles().map(style => getTextStyle(style, convention)),
    EFFECT: mg.getLocalEffectStyles().map(style => getEffectStyle(style, convention)),
    GRID: mg.getLocalGridStyles().map(style => getGridStyle(style, convention))
  };
  // step in components
  componentNodes = document
    .findAll(c => c.type === 'COMPONENT' && c.isVisible !== false)
    .map(node => ({exportType: 'component', node}));
  fileData.components = componentNodes.map(({node}) => {
    if (includeComponents) {
      return step(node, true);
    }
    const {name} = getNameAndVariantsProperties(node);
    return {
      id: node.id,
      name: getConventionName(name || node.name, convention),
      description: node.description || ''
    };
  });
  // start to step in document
  fileData.document = step(document);
  if (!overrideRepeatedImages) {
    const renamedNames = renameImages(exportSettings.map(({fileName}) => fileName));
    exportSettings = exportSettings.map((exportSetting, index) => ({...exportSetting, fileName: renamedNames[index]}));
  }
  fileData.exportSettings = exportSettings;
  return {fileData, frameNodes, exportSettingNodes, componentNodes};
};
