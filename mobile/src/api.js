import * as SecureStore from 'expo-secure-store';

const TOKEN_KEY = 'divvy_auth_token';
export const API_URL = String(process.env.EXPO_PUBLIC_API_URL || '').replace(/\/$/, '');

export function getStoredToken() {
  return SecureStore.getItemAsync(TOKEN_KEY);
}

export function setStoredToken(token) {
  return token
    ? SecureStore.setItemAsync(TOKEN_KEY, token)
    : SecureStore.deleteItemAsync(TOKEN_KEY);
}

export async function request(path, options = {}) {
  if (!API_URL) throw new Error('EXPO_PUBLIC_API_URL is not configured');
  const token = await getStoredToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };
  const body = options.body instanceof FormData
    ? options.body
    : options.body !== undefined
      ? JSON.stringify(options.body)
      : undefined;
  if (options.body instanceof FormData) delete headers['Content-Type'];

  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    body,
    headers,
  });
  if (response.status === 204) return null;
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed with status ${response.status}`);
  return data;
}

export const api = {
  register: (body) => request('/api/auth/register', { method: 'POST', body }),
  login: (identifier) => request('/api/auth/login', { method: 'POST', body: { identifier } }),
  verify: (body) => request('/api/auth/verify', { method: 'POST', body }),
  me: () => request('/api/auth/me'),
  updateMe: (name) => request('/api/auth/me', { method: 'PATCH', body: { name } }),
  divvys: {
    list: () => request('/api/divvys'),
    create: (body) => request('/api/divvys', { method: 'POST', body }),
    get: (id) => request(`/api/divvys/${id}`),
    updateReceipt: (id, body) => request(`/api/divvys/${id}/receipt`, { method: 'PUT', body }),
    addParty: (id, body) => request(`/api/divvys/${id}/parties`, { method: 'POST', body }),
    setPaid: (id, partyId, paid) =>
      request(`/api/divvys/${id}/parties/${partyId}`, { method: 'PATCH', body: { paid } }),
    addAllocations: (id, allocations, extra = {}) =>
      request(`/api/divvys/${id}/allocations`, {
        method: 'POST',
        body: { allocations, ...extra },
      }),
  },
  ocr: async (asset) => {
    const token = await getStoredToken();
    if (!API_URL) throw new Error('EXPO_PUBLIC_API_URL is not configured');
    const form = new FormData();
    form.append('image', {
      uri: asset.uri,
      name: asset.fileName || 'receipt.jpg',
      type: asset.mimeType || 'image/jpeg',
    });
    const response = await fetch(`${API_URL}/api/ocr`, {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: form,
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || 'Server OCR failed');
    return data;
  },
};
