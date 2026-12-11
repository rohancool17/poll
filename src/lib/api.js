const ADMIN_TOKEN_KEY = 'medipoll_admin_token';

export function getAdminToken() {
  return localStorage.getItem(ADMIN_TOKEN_KEY) || '';
}

export function setAdminToken(token) {
  if (token) {
    localStorage.setItem(ADMIN_TOKEN_KEY, token);
  } else {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
  }
}

export async function apiFetch(url, options = {}) {
  const token = getAdminToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (token && !headers.Authorization) {
    headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(url, {
    ...options,
    headers,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export function downloadWithAuth(url, filename) {
  const token = getAdminToken();
  const sep = url.includes('?') ? '&' : '?';
  const fullUrl = `${url}${sep}token=${encodeURIComponent(token)}`;
  const a = document.createElement('a');
  a.href = fullUrl;
  a.download = filename || '';
  document.body.appendChild(a);
  a.click();
  a.remove();
}
