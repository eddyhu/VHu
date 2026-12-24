import {normalizePaints} from './helper';

export const FONT_WEIGHTS = {
  Ultralight: 'ultralight',
  '100': 'ultralight',
  Thin: 'thin',
  '200': 'thin',
  Light: 'light',
  '300': 'light',
  Normal: 'regular',
  Regular: 'regular',
  '400': 'regular',
  Medium: 'medium',
  Semibold: 'semibold',
  Demibold: 'semibold',
  '500': 'semibold',
  '600': 'semibold', // that's not right but /shrug
  Bold: 'bold',
  '700': 'bold',
  Extrabold: 'heavy',
  Ultrabold: 'heavy',
  Heavy: 'heavy',
  '800': 'heavy',
  Black: 'black',
  '900': 'bacl'
};

export const getFontWeight = (styleName?, numericWeight?) => {
  if (styleName && FONT_WEIGHTS[styleName]) {
    return FONT_WEIGHTS[styleName];
  }
  if (numericWeight !== undefined && numericWeight !== null) {
    const key = String(numericWeight);
    if (FONT_WEIGHTS[key]) {
      return FONT_WEIGHTS[key];
    }
  }
  return styleName || (numericWeight !== undefined && numericWeight !== null ? String(numericWeight) : undefined);
};

export const compareStyles = (style1, style2) => {
  // Create arrays of property names
  const props1 = Object.getOwnPropertyNames(style1 || {});
  const props2 = Object.getOwnPropertyNames(style2 || {});

  // If number of properties is different,
  // styles are not equivalent
  if (props1.length !== props2.length) return false;
  //Loop through properties in object 1
  for (const p in style1) {
    //Check property exists on both objects
    if (style1.hasOwnProperty(p) !== style2.hasOwnProperty(p)) return false;

    switch (typeof style1[p]) {
      //Deep compare objects
      case 'object':
        if (!compareStyles(style1[p], style2[p])) return false;
        break;
      //Compare values
      default:
        if (style1[p] !== style2[p]) return false;
    }
  }

  return true;
};

export const getTrimedStyleId = styleId => {
  const isSymbol = typeof styleId === 'symbol';
  return isSymbol || !styleId ? '' : styleId;
};

const getLetterSpacingValue = letterSpacing => {
  if (letterSpacing === undefined || letterSpacing === null) {
    return {value: 0, unit: 'PIXELS'};
  }
  if (typeof letterSpacing === 'number') {
    return {value: letterSpacing, unit: 'PIXELS'};
  }
  return {
    value: letterSpacing.value !== undefined ? letterSpacing.value : 0,
    unit: letterSpacing.unit || 'PIXELS'
  };
};

const getLineHeightValue = (lineHeight, fallbackPx?) => {
  if (!lineHeight) {
    return {value: fallbackPx || 0, unit: 'PIXELS'};
  }
  return {
    value: lineHeight.value !== undefined ? lineHeight.value : fallbackPx || 0,
    unit: lineHeight.unit || 'PIXELS'
  };
};

const getFallbackTextStyle = (textNode, index?) => {
  // `index` is unused but kept for parity with older Figma code paths
  const textStyleId = getTrimedStyleId(textNode.textStyleId);
  const fillStyleId = getTrimedStyleId(textNode.fillStyleId);
  let style: any = null;
  if (textStyleId) {
    try {
      style = mg.getStyleById(textStyleId);
    } catch (err) {
      style = null;
    }
  }
  const letterSpacing = getLetterSpacingValue(style && style.letterSpacing);
  const letterSpacingUnit =
    style && style.letterSpacingUnit ? style.letterSpacingUnit : letterSpacing.unit;
  const lineHeight = getLineHeightValue(style && style.lineHeight);
  return {
    fillStyleId: index === undefined ? fillStyleId : '',
    textStyleId: index === undefined ? textStyleId : '',
    fontSize: style ? style.fontSize : undefined,
    fontFamily: style && style.fontName ? style.fontName.family : undefined,
    fontWeight: style
      ? getFontWeight(style.fontName && style.fontName.style, style.fontWeight)
      : undefined,
    textDecoration: style ? style.decoration || style.textDecoration || 'NONE' : 'NONE',
    letterSpacing: letterSpacing.value,
    letterSpacingUnit,
    lineHeight: lineHeight.value,
    lineHeightUnit: lineHeight.unit,
    fills: normalizePaints(textNode.fills),
    textAlignHorizontal: textNode.textAlignHorizontal,
    textAlignVertical: textNode.textAlignVertical
  };
};

export const getSingleTextStyle = (textNode, segment) => {
  const segStyle = segment && segment.textStyle;
  if (!segStyle) {
    return getFallbackTextStyle(textNode);
  }
  const fontName = segStyle.fontName;
  const letterSpacing = getLetterSpacingValue(segStyle.letterSpacing);
  const lineHeight = getLineHeightValue(segStyle.lineHeight, segStyle.lineHeightByPx);
  return {
    fillStyleId: getTrimedStyleId(segment.fillStyleId),
    textStyleId: getTrimedStyleId(segment.textStyleId),
    fontSize: segStyle.fontSize,
    fontFamily: fontName ? fontName.family : undefined,
    fontWeight: getFontWeight(fontName && fontName.style, segStyle.fontWeight),
    textDecoration: segStyle.textDecoration || 'NONE',
    letterSpacing: letterSpacing.value,
    letterSpacingUnit: letterSpacing.unit,
    lineHeight: lineHeight.value,
    lineHeightUnit: lineHeight.unit,
    fills: normalizePaints(segment.fills || textNode.fills),
    textAlignHorizontal: textNode.textAlignHorizontal,
    textAlignVertical: textNode.textAlignVertical
  };
};

// return style object while single style;
// return textTable array while mixed style;
export const getTextNodeStyle = textNode => {
  const segments = textNode.textStyles;
  if (!Array.isArray(segments) || segments.length === 0) {
    return getFallbackTextStyle(textNode);
  }
  const characters = textNode.characters || '';
  const pieces = segments
    .map(segment => {
      const text = characters.slice(segment.start, segment.end);
      const style = getSingleTextStyle(textNode, segment);
      return {text, style};
    })
    .filter(piece => piece.text.length > 0);

  if (pieces.length === 0) {
    return getSingleTextStyle(textNode, segments[0]);
  }

  // Merge adjacent segments with identical styles
  const merged = [];
  pieces.forEach(piece => {
    const last = merged[merged.length - 1];
    if (last && compareStyles(last.style, piece.style)) {
      last.text += piece.text;
    } else {
      merged.push({text: piece.text, style: piece.style});
    }
  });

  if (merged.length === 1) {
    return merged[0].style;
  }

  return merged.map(({text, style}) => ({text, ...style}));
};
