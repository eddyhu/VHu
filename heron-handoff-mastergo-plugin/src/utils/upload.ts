// Upload helpers for sending exported handoff data/images to the Heron Handoff website.
//
// Two addresses can be configured at build time:
//   HERON_UPLOAD_URL  - where the plugin sends upload requests (default: http://localhost:5001/)
//                       For remote servers whose plain HTTP address is blocked by the MasterGo
//                       webview, point this to a local SSH tunnel such as http://127.0.0.1:15001/
//   HERON_VIEWER_URL  - public viewer address used for generated project links
//                       (default: same as HERON_UPLOAD_URL; if HERON_UPLOAD_URL is omitted,
//                       HERON_VIEWER_URL is used for both uploads and links)
//   HERON_LEGACY_SERVER_URLS - comma separated old upload URLs that should be migrated to
//                              the current default upload URL automatically
const ENV_UPLOAD_URL = process.env.HERON_UPLOAD_URL || '';
const ENV_VIEWER_URL = process.env.HERON_VIEWER_URL || '';
const ENV_LEGACY_SERVER_URLS = process.env.HERON_LEGACY_SERVER_URLS || '';
const DEFAULT_BASE_URL = 'http://localhost:5001/';

export const normalizeServerUrl = (url?: string) => {
  let value = `${url || ''}`.trim();
  if (!value) {
    value = DEFAULT_BASE_URL;
  }
  if (!/^https?:\/\//i.test(value)) {
    value = `http://${value}`;
  }
  return value.endsWith('/') ? value : `${value}/`;
};

// When HERON_UPLOAD_URL is omitted, HERON_VIEWER_URL is used for both uploads
// and generated links (e.g. a public HTTPS deployment).
export const DEFAULT_UPLOAD_URL = normalizeServerUrl(ENV_UPLOAD_URL || ENV_VIEWER_URL || DEFAULT_BASE_URL);
export const DEFAULT_VIEWER_URL = normalizeServerUrl(ENV_VIEWER_URL || ENV_UPLOAD_URL || DEFAULT_BASE_URL);
// Backwards-compatible name: serverUrl is the upload endpoint.
export const DEFAULT_SERVER_URL = DEFAULT_UPLOAD_URL;

export const getLegacyServerUrls = (): string[] => {
  const urls = ['http://localhost:5001/', 'http://127.0.0.1:5001/']
    .concat(ENV_LEGACY_SERVER_URLS.split(/[,\s]+/))
    .map(url => url.trim())
    .filter(Boolean)
    .map(normalizeServerUrl);
  return urls.filter((url, index) => urls.indexOf(url) === index);
};

const buildUrl = (serverUrl: string, path: string) =>
  `${normalizeServerUrl(serverUrl)}${path.replace(/^\/+/, '')}`;

const parseResponse = async (res: Response) => {
  const text = await res.text();
  let data: any = {};
  try {
    data = text ? JSON.parse(text) : {};
  } catch (err) {
    data = {error: text};
  }
  if (!res.ok) {
    throw new Error((data && (data.error || data.message)) || `请求失败 (${res.status})`);
  }
  return data;
};

const request = async (serverUrl: string, path: string, options?: RequestInit) => {
  const baseUrl = normalizeServerUrl(serverUrl);
  let res: Response;
  try {
    res = await fetch(buildUrl(baseUrl, path), options);
  } catch (err) {
    const reason = (err && (err as any).message) || String(err);
    throw new Error(
      `无法连接上传服务 ${baseUrl}（${reason}）。请确认上传地址或 SSH 隧道已启动。 / Unable to reach ${baseUrl}: ${reason}`
    );
  }
  return parseResponse(res);
};

export const createProject = async (serverUrl: string, name: string) =>
  request(serverUrl, 'api/projects', {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({name})
  });

export const listProjects = async (serverUrl: string): Promise<any[]> => {
  const data = await request(serverUrl, 'api/projects');
  return (data && Array.isArray(data.projects) && data.projects) || [];
};

export const uploadProjectFile = async (serverUrl: string, projectId: string, payload: any) =>
  request(serverUrl, `api/projects/${encodeURIComponent(projectId)}/file`, {
    method: 'PUT',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload)
  });

export const uploadAsset = async (
  serverUrl: string,
  projectId: string,
  assetPath: string,
  data: Uint8Array | ArrayBuffer | Blob
) => {
  const body = typeof Blob !== 'undefined' && data instanceof Blob ? data : new Blob([data as any]);
  return request(
    serverUrl,
    `api/projects/${encodeURIComponent(projectId)}/asset?path=${encodeURIComponent(assetPath)}`,
    {
      method: 'PUT',
      headers: {'Content-Type': 'application/octet-stream'},
      body
    }
  );
};

export const finishProject = async (serverUrl: string, projectId: string) =>
  request(serverUrl, `api/projects/${encodeURIComponent(projectId)}/finish`, {
    method: 'POST'
  });

export const resolveProjectUrl = (serverUrl: string, url: string) => {
  try {
    return new URL(url, normalizeServerUrl(serverUrl)).href;
  } catch (err) {
    return `${normalizeServerUrl(serverUrl)}${`${url || ''}`.replace(/^\/+/, '')}`;
  }
};
