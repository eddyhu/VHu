import {getConventionName, normalizePaints, normalizeEffects} from './helper';
import {getFontWeight} from './text';

const getStyleKey = style => (style as any).ukey || (style as any).key || '';

const getStyleRemote = style =>
  (style as any).isExternal !== undefined ? !!(style as any).isExternal : !!(style as any).remote;

const getGridVisible = grid => {
  if (!grid) return grid;
  const normalized: any = {...grid};
  if (normalized.isVisible !== undefined) {
    normalized.visible = normalized.isVisible !== false;
    delete normalized.isVisible;
  } else if (normalized.visible === undefined) {
    normalized.visible = true;
  }
  if (normalized.color) {
    normalized.color = {...normalized.color};
  }
  if (!normalized.pattern && normalized.gridType) {
    normalized.pattern = normalized.gridType;
  }
  return normalized;
};

export const getFillStyle = (style, convention) => ({
  id: style.id,
  key: getStyleKey(style),
  name: getConventionName(style.name, convention),
  description: style.description || '',
  remote: getStyleRemote(style),
  styleType: 'FILL',
  items: normalizePaints(style.paints)
});

export const getTextStyle = (style, convention) => {
  const letterSpacing =
    typeof style.letterSpacing === 'number'
      ? {value: style.letterSpacing, unit: style.letterSpacingUnit || 'PIXELS'}
      : {value: 0, unit: 'PIXELS'};
  const lineHeight = style.lineHeight || {unit: 'AUTO'};
  return {
    id: style.id,
    key: getStyleKey(style),
    name: getConventionName(style.name, convention),
    description: style.description || '',
    remote: getStyleRemote(style),
    styleType: 'TEXT',
    items: {
      fontSize: style.fontSize,
      fontFamily: style.fontName ? style.fontName.family : undefined,
      fontWeight: getFontWeight(style.fontName && style.fontName.style, (style as any).fontWeight),
      textDecoration: style.decoration || (style as any).textDecoration || 'NONE',
      letterSpacing: letterSpacing.value,
      letterSpacingUnit: letterSpacing.unit,
      lineHeight: lineHeight.value,
      lineHeightUnit: lineHeight.unit
    }
  };
};

export const getEffectStyle = (style, convention) => ({
  id: style.id,
  key: getStyleKey(style),
  name: getConventionName(style.name, convention),
  description: style.description || '',
  remote: getStyleRemote(style),
  styleType: 'EFFECT',
  items: normalizeEffects(style.effects)
});

export const getGridStyle = (style, convention) => ({
  id: style.id,
  key: getStyleKey(style),
  name: getConventionName(style.name, convention),
  description: style.description || '',
  remote: getStyleRemote(style),
  styleType: 'GRID',
  items: Array.isArray(style.layoutGrids) ? style.layoutGrids.map(getGridVisible) : style.layoutGrids
});
