// Upload helpers for sending exported handoff data/images to the Heron Handoff website.

// Build-time default website address, e.g.
//   HERON_VIEWER_URL=https://handoff.example.com/ npm run build
// Defaults to the local server started by `npm run serve` in heron-handoff.
const ENV_SERVER_URL = process.env.HERON_VIEWER_URL || '';
export const DEFAULT_SERVER_URL = normalizeServerUrl(ENV_SERVER_URL || 'http://localhost:5001/');

export function normalizeServerUrl(url?: string) {
  let value = `${url || ''}`.trim();
  if (!value) {
    value = 'http://localhost:5001/';
  }
  if (!/^https?:\/\//i.test(value)) {
    value = `http://${value}`;
  }
  return value.endsWith('/') ? value : `${value}/`;
}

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

export const createProject = async (serverUrl: string, name: string) => {
  const res = await fetch(buildUrl(serverUrl, 'api/projects'), {
    method: 'POST',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify({name})
  });
  return parseResponse(res);
};

export const uploadProjectFile = async (serverUrl: string, projectId: string, payload: any) => {
  const res = await fetch(buildUrl(serverUrl, `api/projects/${encodeURIComponent(projectId)}/file`), {
    method: 'PUT',
    headers: {'Content-Type': 'application/json'},
    body: JSON.stringify(payload)
  });
  return parseResponse(res);
};

export const uploadAsset = async (
  serverUrl: string,
  projectId: string,
  assetPath: string,
  data: Uint8Array | ArrayBuffer | Blob
) => {
  const body = typeof Blob !== 'undefined' && data instanceof Blob ? data : new Blob([data as any]);
  const res = await fetch(
    buildUrl(serverUrl, `api/projects/${encodeURIComponent(projectId)}/asset?path=${encodeURIComponent(assetPath)}`),
    {
      method: 'PUT',
      headers: {'Content-Type': 'application/octet-stream'},
      body
    }
  );
  return parseResponse(res);
};

export const finishProject = async (serverUrl: string, projectId: string) => {
  const res = await fetch(buildUrl(serverUrl, `api/projects/${encodeURIComponent(projectId)}/finish`), {
    method: 'POST'
  });
  return parseResponse(res);
};

export const resolveProjectUrl = (serverUrl: string, url: string) => {
  try {
    return new URL(url, normalizeServerUrl(serverUrl)).href;
  } catch (err) {
    return `${normalizeServerUrl(serverUrl)}${`${url || ''}`.replace(/^\/+/, '')}`;
  }
};
