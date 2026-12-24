// Namespacing for merging multiple design files into one project.
//
// MasterGo node ids are file-local: two different files can both contain a
// page/frame with id "M" or "952:70282". When an upload targets a project that
// already holds data from another source file, every id and exported file name
// in the payload is prefixed with a stable per-file prefix so the server can
// merge by id without collisions. Re-uploads of the same file reuse the same
// prefix (stored on the server), so frames update in place.

export interface ProjectSource {
  key: string;
  prefix: string;
}

export const sanitizeSourceKey = (key: string) => `${key || ''}`.replace(/[^A-Za-z0-9]/g, '');

export const makePrefix = (sourceKey: string) => {
  const clean = sanitizeSourceKey(sourceKey);
  return clean ? `f${clean}_` : '';
};

// Decide which prefix this upload should use inside the target project.
// Returns '' when no namespacing is needed (first source of the project, or a
// re-upload of a source that was stored without a prefix).
export const resolvePrefix = (sources: ProjectSource[], sourceKey: string): string => {
  const list = Array.isArray(sources) ? sources : [];
  const matched = list.find(source => source && source.key === sourceKey);
  if (matched) {
    return matched.prefix || '';
  }
  if (!list.length) {
    return '';
  }
  let prefix = makePrefix(sourceKey);
  if (!prefix) {
    prefix = `f${Date.now().toString(36)}_`;
  }
  // Extremely unlikely, but keep prefixes unique within the project.
  while (list.some(source => source && source.prefix === prefix)) {
    prefix = `${prefix}${Math.random().toString(36).slice(2, 5)}_`;
  }
  return prefix;
};

const prefixId = (value: any, prefix: string) =>
  typeof value === 'string' && value ? `${prefix}${value}` : value;

// Recursively prefix ids inside fileData (document tree, components, styles,
// export settings). `fileName` is only prefixed on export-setting objects
// (identified by having a `format`), matching the asset paths uploaded later.
const transformNode = (node: any, prefix: string): any => {
  if (!node || typeof node !== 'object') return node;
  if (Array.isArray(node)) return node.map(item => transformNode(item, prefix));
  const result: any = {...node};
  if (typeof result.id === 'string') {
    result.id = prefixId(result.id, prefix);
  }
  if (result.mainComponent && typeof result.mainComponent === 'object') {
    result.mainComponent = {...result.mainComponent, id: prefixId(result.mainComponent.id, prefix)};
  }
  if (typeof result.fileName === 'string' && result.format !== undefined) {
    result.fileName = `${prefix}${result.fileName}`;
  }
  Object.keys(result).forEach(key => {
    if (key === 'id' || key === 'fileName' || key === 'mainComponent') return;
    const value = result[key];
    if (value && typeof value === 'object') {
      result[key] = transformNode(value, prefix);
    }
  });
  return result;
};

export const namespaceFileData = (fileData: any, prefix: string) => {
  if (!prefix) return fileData;
  return transformNode(fileData, prefix);
};

export const namespacePagedFrames = (pagedFrames: any, prefix: string) => {
  if (!prefix || !pagedFrames) return pagedFrames;
  const result: any = {};
  Object.keys(pagedFrames).forEach(pageId => {
    const page = pagedFrames[pageId] || {};
    result[`${prefix}${pageId}`] = {
      ...page,
      frames: (page.frames || []).map((frame: any) => ({...frame, id: prefixId(frame.id, prefix)}))
    };
  });
  return result;
};

export const namespaceNestedFrames = (nestedFrames: any, prefix: string) => {
  if (!prefix || !Array.isArray(nestedFrames)) return nestedFrames;
  const walk = (items: any[]): any[] =>
    items.map(item => ({
      ...item,
      id: prefixId(item.id, prefix),
      children: item.children ? walk(item.children) : item.children
    }));
  return walk(nestedFrames);
};

// Asset path helpers: keep uploaded file names in sync with the namespaced ids
// the viewer will request (viewer: id.replace(/:/g, '-') + '.png').
export const namespaceAssetPath = (assetPath: string, prefix: string) => {
  if (!prefix) return assetPath;
  const slashIndex = assetPath.lastIndexOf('/');
  if (slashIndex < 0) return `${prefix}${assetPath}`;
  return `${assetPath.slice(0, slashIndex + 1)}${prefix}${assetPath.slice(slashIndex + 1)}`;
};