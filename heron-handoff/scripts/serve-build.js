#!/usr/bin/env node
/**
 * Heron Handoff server.
 *
 * Serves:
 *   - GET  /                       project list (website home)
 *   - GET  /viewer/                original viewer entry / demo
 *   - GET  /p/:id/                 a project's handoff viewer page (data injected)
 *   - GET  /p/:id/data/*           project exported images
 *   - GET  /p/:id/static/*         viewer build assets
 *   - API used by the MasterGo plugin:
 *       GET  /api/projects
 *       POST /api/projects                    { name } -> { id, url }
 *       PUT  /api/projects/:id                { name } -> rename project
 *       DELETE /api/projects/:id              -> delete project and its layout positions
 *       PUT  /api/projects/:id/file           project JSON payload
 *       PUT  /api/projects/:id/asset?path=... raw image bytes
 *       POST /api/projects/:id/finish         -> { id, url }
 *
 * Projects are persisted on disk under DATA_DIR (default: ./storage).
 *
 * Usage:
 *   PORT=5001 npm run serve
 *   DATA_DIR=/var/lib/heron-handoff HOST=0.0.0.0 PORT=8080 node scripts/serve-build.js
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const PORT = Number(process.env.PORT) || 5001;
const HOST = process.env.HOST || '0.0.0.0';
const ROOT_DIR = path.resolve(__dirname, '..');
const BUILD_DIR = path.resolve(ROOT_DIR, process.env.BUILD_DIR || 'build');
const DATA_DIR = path.resolve(ROOT_DIR, process.env.DATA_DIR || 'storage');
const PROJECTS_DIR = path.join(DATA_DIR, 'projects');
const HOME_PAGE_PATH = path.join(ROOT_DIR, 'scripts', 'home-page.html');
const LAYOUT_PATH = path.join(DATA_DIR, 'canvas-layout.json');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.webp': 'image/webp',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.md': 'text/markdown; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

const MAX_JSON_BODY = 200 * 1024 * 1024; // 200MB, fileData JSON is text only

if (!fs.existsSync(BUILD_DIR)) {
  console.error(`Build directory not found: ${BUILD_DIR}\nRun "npm run build" first.`);
  process.exit(1);
}
fs.mkdirSync(PROJECTS_DIR, {recursive: true});

const escapeHtml = value =>
  String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const jsonStringForScript = value => JSON.stringify(value).replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');

const sendJson = (res, status, data) => {
  const body = JSON.stringify(data);
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store'
  });
  res.end(body);
};

const sendText = (res, status, text, contentType = 'text/plain; charset=utf-8') => {
  res.writeHead(status, {'Content-Type': contentType, 'Cache-Control': 'no-store'});
  res.end(text);
};

const safeProjectId = id => typeof id === 'string' && /^[A-Za-z0-9_-]+$/.test(id);
const getProjectDir = id => path.join(PROJECTS_DIR, id);
const getProjectJsonPath = id => path.join(getProjectDir(id), 'project.json');

const readProject = id => {
  try {
    return JSON.parse(fs.readFileSync(getProjectJsonPath(id), 'utf8'));
  } catch (err) {
    return null;
  }
};

const writeProject = (id, data) => {
  fs.mkdirSync(getProjectDir(id), {recursive: true});
  fs.writeFileSync(getProjectJsonPath(id), JSON.stringify(data, null, 2));
};

const frameKey = (projectId, frameId) => `${projectId}::${frameId}`;

const readLayout = () => {
  try {
    const data = JSON.parse(fs.readFileSync(LAYOUT_PATH, 'utf8'));
    return data && data.positions && typeof data.positions === 'object' && !Array.isArray(data.positions)
      ? data.positions
      : {};
  } catch (err) {
    return {};
  }
};

const writeLayout = positions => {
  fs.mkdirSync(DATA_DIR, {recursive: true});
  const tmpPath = `${LAYOUT_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify({positions}, null, 2));
  fs.renameSync(tmpPath, LAYOUT_PATH);
};

// Projects created before source tracking have no `sources` array; fall back to
// the document id stored in fileData so cross-file detection still works.
const getProjectSources = project => {
  const sources = (project && Array.isArray(project.sources) ? project.sources : [])
    .map(entry => (typeof entry === 'string' ? {key: entry, prefix: ''} : entry))
    .filter(entry => entry && entry.key);
  // The project's original document was uploaded without a namespace prefix.
  // Always represent it as a source (even when later merges added other files)
  // so re-uploads of that same file update in place instead of being prefixed
  // again and duplicated.
  const docId = project && project.fileData && project.fileData.document && project.fileData.document.id;
  if (docId && !sources.some(entry => `${entry.key}` === `${docId}`)) {
    sources.unshift({key: `${docId}`, prefix: ''});
  }
  return sources;
};

const listProjects = () => {
  let names = [];
  try {
    names = fs.readdirSync(PROJECTS_DIR);
  } catch (err) {
    return [];
  }
  return names
    .filter(safeProjectId)
    .map(id => readProject(id))
    .filter(project => project && project.id)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0));
};

// Collect frame dimensions from fileData so the homepage / sidebar can show
// correctly proportioned previews without shipping the whole fileData.
const collectNodeSizes = (node, sizes) => {
  if (!node || typeof node !== 'object') return;
  if (node.id) {
    const box = node.absoluteBoundingBox;
    const width = (box && Number(box.width)) || Number(node.width);
    const height = (box && Number(box.height)) || Number(node.height);
    if (width > 0 && height > 0) {
      sizes[node.id] = {width, height};
    }
  }
  if (Array.isArray(node.children)) {
    node.children.forEach(child => collectNodeSizes(child, sizes));
  }
};

const buildProjectDetails = (project, layoutPositions = readLayout()) => {
  const sizes = {};
  collectNodeSizes(project.fileData && project.fileData.document, sizes);
  const pagedFrames = project.pagedFrames || {};
  let frameCount = 0;
  const pages = Object.keys(pagedFrames).map(pageId => {
    const page = pagedFrames[pageId] || {};
    const frames = (page.frames || []).map(frame => {
      const size = sizes[frame.id] || {};
      const fileName = `${String(frame.id).replace(/:/g, '-')}.png`;
      frameCount += 1;
      const position = layoutPositions[frameKey(project.id, frame.id)];
      const item = {
        id: frame.id,
        name: frame.name || '未命名画板',
        width: size.width || 1440,
        height: size.height || 900,
        image: `/p/${encodeURIComponent(project.id)}/data/${encodeURIComponent(fileName)}`
      };
      if (position && Number.isFinite(position.x) && Number.isFinite(position.y)) {
        item.x = position.x;
        item.y = position.y;
      }
      return item;
    });
    return {
      id: pageId,
      name: page.name || '未命名页面',
      frames
    };
  });
  return {
    id: project.id,
    name: project.name || '未命名项目',
    createdAt: project.createdAt,
    updatedAt: project.updatedAt,
    frameCount: project.frameCount != null ? project.frameCount : frameCount,
    url: `/p/${encodeURIComponent(project.id)}/`,
    pages
  };
};

// ---- Merge helpers: append/update an upload into an existing project ----
// MasterGo node ids are file-local, so the plugin namespaces ids when the
// incoming source file differs from the project's current source. The server
// simply merges by id: same id -> replace, new id -> append. This keeps
// re-uploads of the same file updating in place while different files coexist.

const mergeById = (existingItems, incomingItems, key = 'id') => {
  const result = Array.isArray(existingItems) ? [...existingItems] : [];
  const indexByKey = new Map(result.map((item, index) => [item && item[key], index]));
  (Array.isArray(incomingItems) ? incomingItems : []).forEach(item => {
    if (!item) return;
    const key_ = item[key];
    if (indexByKey.has(key_)) {
      result[indexByKey.get(key_)] = item;
    } else {
      indexByKey.set(key_, result.length);
      result.push(item);
    }
  });
  return result;
};

const mergeDocumentTree = (existingDoc, incomingDoc) => {
  if (!existingDoc) return incomingDoc;
  if (!incomingDoc) return existingDoc;
  const merged = {...existingDoc};
  // Merge pages (CANVAS) by id; within a page merge frames/nodes by id.
  const existingPages = Array.isArray(existingDoc.children) ? existingDoc.children : [];
  const incomingPages = Array.isArray(incomingDoc.children) ? incomingDoc.children : [];
  const pages = mergeById(existingPages, incomingPages.map(page => {
    const existingPage = existingPages.find(p => p && p.id === page.id);
    if (!existingPage) return page;
    return {
      ...existingPage,
      ...page,
      children: mergeById(existingPage.children, page.children)
    };
  }));
  merged.children = pages;
  return merged;
};

const mergePagedFrames = (existing, incoming) => {
  const result = {...(existing || {})};
  Object.keys(incoming || {}).forEach(pageId => {
    const incomingPage = incoming[pageId] || {};
    const existingPage = result[pageId];
    if (!existingPage) {
      result[pageId] = incomingPage;
      return;
    }
    result[pageId] = {
      ...existingPage,
      ...incomingPage,
      frames: mergeById(existingPage.frames, incomingPage.frames)
    };
  });
  return result;
};

const mergeNestedFrames = (existing, incoming) => {
  // Nested frames are a tree keyed by id; merge top-level entries by id and
  // recurse into children so same-file re-uploads update in place.
  const mergeNodes = (a, b) => {
    const result = Array.isArray(a) ? [...a] : [];
    const indexById = new Map(result.map((item, index) => [item && item.id, index]));
    (Array.isArray(b) ? b : []).forEach(item => {
      if (!item) return;
      if (indexById.has(item.id)) {
        const prev = result[indexById.get(item.id)];
        result[indexById.get(item.id)] = {
          ...prev,
          ...item,
          children: item.children ? mergeNodes(prev.children, item.children) : prev.children
        };
      } else {
        indexById.set(item.id, result.length);
        result.push(item);
      }
    });
    return result;
  };
  return mergeNodes(existing, incoming);
};

const mergeStyles = (existing, incoming) => {
  const result = {...(existing || {})};
  Object.keys(incoming || {}).forEach(category => {
    result[category] = mergeById(result[category], incoming[category]);
  });
  return result;
};

const countFrames = pagedFrames =>
  Object.keys(pagedFrames || {}).reduce(
    (sum, key) => sum + (((pagedFrames[key] || {}).frames) || []).length,
    0
  );

const mergeProjectPayload = (existing, body) => {
  const existingFileData = (existing && existing.fileData) || null;
  const incomingFileData = body.fileData;
  let fileData;
  if (!existingFileData) {
    fileData = incomingFileData;
  } else {
    fileData = {
      ...existingFileData,
      ...incomingFileData,
      name: existingFileData.name || incomingFileData.name,
      document: mergeDocumentTree(existingFileData.document, incomingFileData.document),
      components: mergeById(existingFileData.components, incomingFileData.components),
      exportSettings: mergeById(existingFileData.exportSettings, incomingFileData.exportSettings, 'fileName'),
      styles: mergeStyles(existingFileData.styles, incomingFileData.styles)
    };
  }
  const pagedFrames = mergePagedFrames(existing && existing.pagedFrames, body.pagedFrames);
  const nestedFrames = mergeNestedFrames(existing && existing.nestedFrames, body.nestedFrames);
  return {
    fileData,
    pagedFrames,
    nestedFrames,
    frameCount: countFrames(pagedFrames)
  };
};

const readJsonBody = req =>
  new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      if (size > MAX_JSON_BODY) {
        reject(Object.assign(new Error('Request body too large'), {status: 413}));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const text = Buffer.concat(chunks).toString('utf8');
        resolve(text ? JSON.parse(text) : {});
      } catch (err) {
        reject(Object.assign(new Error('Invalid JSON body'), {status: 400}));
      }
    });
    req.on('error', reject);
  });

const serveFile = (res, filePath, options = {}) => {
  fs.stat(filePath, (err, stat) => {
    if (err || !stat.isFile()) {
      return sendText(res, 404, 'Not Found');
    }
    const ext = path.extname(filePath).toLowerCase();
    const headers = {
      'Content-Type': MIME[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': options.cache || 'no-cache'
    };
    if (options.downloadName) {
      headers['Content-Disposition'] = `attachment; filename*=UTF-8''${encodeURIComponent(options.downloadName)}`;
    }
    res.writeHead(200, headers);
    if (options.headOnly) {
      return res.end();
    }
    fs.createReadStream(filePath)
      .on('error', () => {
        res.destroy();
      })
      .pipe(res);
  });
};

const serveBuildFile = (res, relativePath) => {
  const target = path.resolve(BUILD_DIR, relativePath);
  const buildRoot = BUILD_DIR.endsWith(path.sep) ? BUILD_DIR : BUILD_DIR + path.sep;
  if (target !== BUILD_DIR && !target.startsWith(buildRoot)) {
    return sendText(res, 403, 'Forbidden');
  }
  serveFile(res, target);
};

const injectViewerHtml = (project) => {
  const indexPath = path.join(BUILD_DIR, 'index.html');
  let html = fs.readFileSync(indexPath, 'utf8');
  const fileData = project.fileData || {};
  const settings = project.settings || {};
  const pagedFrames = project.pagedFrames || {};
  const nestedFrames = project.nestedFrames || [];
  const frames = settings.useNestedPages ? nestedFrames : pagedFrames;
  html = html
    .replace(/PAGED_FRAMES\s*=\s*""/, `PAGED_FRAMES = ${jsonStringForScript(frames)}`)
    .replace(/SETTINGS\s*=\s*""/, `SETTINGS = ${jsonStringForScript(settings)}`)
    .replace(/FILE_DATA\s*=\s*""/, `FILE_DATA = ${jsonStringForScript(fileData)}`);
  return html;
};

const renderHomePage = projects => {
  const template = fs.readFileSync(HOME_PAGE_PATH, 'utf8');
  const positions = readLayout();
  const details = projects.map(project => buildProjectDetails(project, positions));
  return template.replace('/*__PROJECTS__*/[]', () => jsonStringForScript(details));
};

const handleApi = async (req, res, url) => {
  const {pathname} = url;
  if (pathname === '/api/layout' && req.method === 'GET') {
    return sendJson(res, 200, {positions: readLayout()});
  }
  if (pathname === '/api/layout' && req.method === 'PUT') {
    const body = await readJsonBody(req);
    const raw = body && body.positions;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return sendJson(res, 400, {error: 'Missing positions'});
    }
    const keys = Object.keys(raw);
    if (keys.length > 20000) {
      return sendJson(res, 400, {error: 'Too many positions'});
    }
    const positions = {};
    keys.forEach(key => {
      if (typeof key !== 'string' || key.length > 300) return;
      const pos = raw[key];
      if (!pos || typeof pos !== 'object') return;
      const x = Number(pos.x);
      const y = Number(pos.y);
      if (!Number.isFinite(x) || !Number.isFinite(y)) return;
      if (Math.abs(x) > 1e7 || Math.abs(y) > 1e7) return;
      positions[key] = {x: Math.round(x), y: Math.round(y)};
    });
    writeLayout(positions);
    return sendJson(res, 200, {ok: true, positions});
  }
  if (pathname === '/api/projects' && req.method === 'GET') {
    const projects = listProjects();
    const withDetails = url.searchParams.get('details') === '1' || url.searchParams.get('details') === 'true';
    const layoutPositions = withDetails ? readLayout() : {};
    return sendJson(res, 200, {
      projects: withDetails
        ? projects.map(project => buildProjectDetails(project, layoutPositions))
        : projects.map(project => ({
            id: project.id,
            name: project.name,
            createdAt: project.createdAt,
            updatedAt: project.updatedAt,
            frameCount: project.frameCount,
            sources: getProjectSources(project),
            url: `/p/${project.id}/`
          }))
    });
  }

  if (pathname === '/api/projects' && req.method === 'POST') {
    const body = await readJsonBody(req);
    const name = String((body && body.name) || '').trim();
    if (!name) {
      return sendJson(res, 400, {error: '项目名称不能为空'});
    }
    if (name.length > 100) {
      return sendJson(res, 400, {error: '项目名称不能超过 100 个字符'});
    }
    const id = `${Date.now().toString(36)}${crypto.randomBytes(3).toString('hex')}`;
    const now = Date.now();
    writeProject(id, {id, name, createdAt: now, updatedAt: now, frameCount: 0});
    return sendJson(res, 201, {id, name, url: `/p/${id}/`, createdAt: now, updatedAt: now});
  }

  const match = pathname.match(/^\/api\/projects\/([^/]+)(?:\/([^/]+))?$/);
  if (!match) {
    return sendJson(res, 404, {error: 'Not found'});
  }
  const id = decodeURIComponent(match[1]);
  const action = match[2] || '';
  if (!safeProjectId(id)) {
    return sendJson(res, 400, {error: 'Invalid project id'});
  }
  const existing = readProject(id);

  if (!existing && action !== '') {
    return sendJson(res, 404, {error: 'Project not found'});
  }

  if (action === '' && req.method === 'GET') {
    if (!existing) {
      return sendJson(res, 404, {error: 'Project not found'});
    }
    return sendJson(res, 200, {
      id: existing.id,
      name: existing.name,
      createdAt: existing.createdAt,
      updatedAt: existing.updatedAt,
      frameCount: existing.frameCount,
      sources: getProjectSources(existing),
      url: `/p/${existing.id}/`
    });
  }

  if (action === '' && req.method === 'DELETE') {
    if (!existing) {
      return sendJson(res, 404, {error: 'Project not found'});
    }
    fs.rmSync(getProjectDir(id), {recursive: true, force: true});
    const positions = readLayout();
    let layoutChanged = false;
    Object.keys(positions).forEach(key => {
      if (key.indexOf(`${id}::`) === 0) {
        delete positions[key];
        layoutChanged = true;
      }
    });
    if (layoutChanged) writeLayout(positions);
    return sendJson(res, 200, {ok: true, id});
  }

  if (action === '' && (req.method === 'PUT' || req.method === 'PATCH')) {
    if (!existing) {
      return sendJson(res, 404, {error: 'Project not found'});
    }
    const body = await readJsonBody(req);
    const name = String((body && body.name) || '').trim();
    if (!name) {
      return sendJson(res, 400, {error: '项目名称不能为空'});
    }
    if (name.length > 100) {
      return sendJson(res, 400, {error: '项目名称不能超过 100 个字符'});
    }
    const updated = {...existing, name, updatedAt: Date.now()};
    writeProject(id, updated);
    return sendJson(res, 200, {
      ok: true,
      id,
      name: updated.name,
      updatedAt: updated.updatedAt
    });
  }

  if (action === 'file' && req.method === 'PUT') {
    const body = await readJsonBody(req);
    if (!body || typeof body !== 'object' || !body.fileData) {
      return sendJson(res, 400, {error: 'Missing fileData'});
    }
    const now = Date.now();
    // merge=1 (or merging into a project that already has data) appends/updates
    // frames by id instead of replacing the whole project.
    const wantMerge = body.merge === true || body.merge === 1 || body.merge === '1';
    const hasExistingData = !!(existing && existing.fileData);
    let fileData, pagedFrames, nestedFrames, frameCount;
    if (wantMerge && hasExistingData) {
      const merged = mergeProjectPayload(existing, body);
      fileData = merged.fileData;
      pagedFrames = merged.pagedFrames;
      nestedFrames = merged.nestedFrames;
      frameCount = merged.frameCount;
    } else {
      fileData = body.fileData;
      pagedFrames = body.pagedFrames || {};
      nestedFrames = body.nestedFrames || [];
      frameCount = countFrames(pagedFrames);
    }
    // Track source files (with the id namespace prefix used for each) so the
    // plugin can keep re-uploads of the same file stable and avoid collisions
    // between different design files merged into one project.
    const sourceKey = body.sourceKey || (body.fileData && body.fileData.document && body.fileData.document.id) || '';
    const sourcePrefix = typeof body.sourcePrefix === 'string' ? body.sourcePrefix.slice(0, 120) : '';
    // Base the persisted source list on getProjectSources so the project's
    // original (unprefixed) document is always recorded, even for projects
    // created before source tracking or after earlier cross-file merges.
    const sources = getProjectSources(existing);
    if (sourceKey && !sources.some(entry => `${entry.key}` === `${sourceKey}`)) {
      sources.push({key: sourceKey, prefix: sourcePrefix});
    }
    const project = {
      ...existing,
      id,
      name: body.name || existing.name || '未命名项目',
      fileData,
      pagedFrames,
      nestedFrames,
      // On merge keep the project's existing display settings (first upload wins).
      settings: (wantMerge && hasExistingData && existing.settings) || body.settings || (existing && existing.settings) || {},
      frameCount,
      sources,
      updatedAt: now
    };
    writeProject(id, project);
    return sendJson(res, 200, {ok: true, id, url: `/p/${id}/`, frameCount, sources});
  }

  if (action === 'asset' && req.method === 'PUT') {
    const relRaw = url.searchParams.get('path') || '';
    const rel = relRaw.replace(/\\/g, '/').replace(/^\/+/, '');
    const parts = rel.split('/');
    const filesRoot = path.resolve(getProjectDir(id), 'files');
    const target = path.resolve(filesRoot, rel);
    if (!rel || parts.some(part => !part || part === '.' || part === '..') || !target.startsWith(filesRoot + path.sep)) {
      return sendJson(res, 400, {error: 'Invalid asset path'});
    }
    await new Promise((resolve, reject) => {
      fs.mkdirSync(path.dirname(target), {recursive: true});
      const ws = fs.createWriteStream(target);
      let bytes = 0;
      req.on('data', chunk => {
        bytes += chunk.length;
      });
      req.on('aborted', () => {
        ws.destroy();
        reject(new Error('Upload aborted'));
      });
      req.on('error', err => {
        ws.destroy();
        reject(err);
      });
      ws.on('error', reject);
      ws.on('finish', () => resolve(bytes));
      req.pipe(ws);
    });
    return sendJson(res, 200, {ok: true, path: rel});
  }

  if (action === 'finish' && req.method === 'POST') {
    const now = Date.now();
    const project = {...existing, finished: true, updatedAt: now};
    writeProject(id, project);
    return sendJson(res, 200, {id, url: `/p/${id}/`});
  }

  return sendJson(res, 405, {error: 'Method not allowed'});
};

const handleProjectRequest = (req, res, url, pathname) => {
  const parts = pathname.split('/').filter(Boolean); // ['p', ':id', ...]
  const id = parts[1];
  if (!safeProjectId(id)) return sendText(res, 404, 'Project not found');
  const project = readProject(id);
  if (!project || !project.fileData) return sendText(res, 404, 'Project not found');

  const prefix = `/p/${id}`;
  const hasTrailingSlash = pathname === `${prefix}/`;
  const rest = pathname.startsWith(prefix) ? pathname.slice(prefix.length).replace(/^\/+/, '') : '';
  // Redirect /p/:id to /p/:id/ so relative asset URLs work.
  if (!hasTrailingSlash && rest === '') {
    res.writeHead(302, {Location: `/p/${encodeURIComponent(id)}/${url.search}`});
    return res.end();
  }
  if (rest === '' || rest === 'index.html') {
    const html = injectViewerHtml(project);
    res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
    return res.end(html);
  }
  if (rest.startsWith('data/')) {
    const filesRoot = path.resolve(getProjectDir(id), 'files');
    const target = path.resolve(filesRoot, rest);
    if (!target.startsWith(filesRoot + path.sep)) return sendText(res, 403, 'Forbidden');
    return serveFile(res, target, {cache: 'public, max-age=31536000, immutable'});
  }
  // Everything else (static/js, static/css, static/media, favicon, logo, manifest...) comes from the viewer build.
  return serveBuildFile(res, rest);
};

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET,HEAD,POST,PUT,PATCH,DELETE,OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', '*');
  res.setHeader('Access-Control-Allow-Private-Network', 'true');
  res.setHeader('Access-Control-Max-Age', '86400');
  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  let url;
  try {
    url = new URL(req.url || '/', 'http://localhost');
  } catch (err) {
    return sendText(res, 400, 'Bad Request');
  }
  let pathname;
  try {
    pathname = decodeURIComponent(url.pathname);
    if (url.pathname.startsWith('/api/')) {
      return await handleApi(req, res, url);
    }
    if (pathname === '/' || pathname === '/index.html') {
      const html = renderHomePage(listProjects());
      res.writeHead(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'});
      return res.end(html);
    }
    if (pathname === '/viewer') {
      res.writeHead(302, {Location: '/viewer/'});
      return res.end();
    }
    if (pathname.startsWith('/viewer/')) {
      const rest = pathname.slice('/viewer/'.length);
      if (!rest || rest === 'index.html') {
        return serveBuildFile(res, 'index.html');
      }
      return serveBuildFile(res, rest);
    }
    if (pathname.startsWith('/p/')) {
      return handleProjectRequest(req, res, url, pathname);
    }
    // Backwards-compatible static serving of the build root (assets only).
    if (pathname.startsWith('/static/') || /\.[A-Za-z0-9]+$/.test(pathname)) {
      return serveBuildFile(res, pathname.replace(/^\/+/, ''));
    }
    return sendText(res, 404, 'Not Found');
  } catch (err) {
    console.error(err);
    if (!res.headersSent) {
      sendJson(res, err.status || 500, {error: err.message || 'Internal Server Error'});
    } else {
      res.end();
    }
  }
});

server.listen(PORT, HOST, () => {
  console.log(`Heron Handoff server is running`);
  console.log(`  Viewer build: ${BUILD_DIR}`);
  console.log(`  Project data: ${DATA_DIR}`);
  console.log(`  Local:        http://localhost:${PORT}/`);
  console.log(`  Network:      http://<your-ip>:${PORT}/`);
});
