const API_BASE_KEY = 'janynda_api_base';
let resolvedAutoBase = null;

export function isNativeApp() {
  return Boolean(window.Capacitor?.isNativePlatform?.());
}

export function getApiBase() {
  const saved = localStorage.getItem(API_BASE_KEY);
  if (saved) return saved.replace(/\/+$/, '');
  if (resolvedAutoBase) return resolvedAutoBase;
  if (isNativeApp()) {
    return 'http://localhost:3000';
  }
  return '';
}

export function setApiBase(url) {
  resolvedAutoBase = null;
  const clean = (url || '').trim().replace(/\/+$/, '');
  if (clean) {
    localStorage.setItem(API_BASE_KEY, clean);
  } else {
    localStorage.removeItem(API_BASE_KEY);
  }
}

async function fetchWithAutoFallback(path, options) {
  const saved = localStorage.getItem(API_BASE_KEY);
  if (saved || !isNativeApp()) {
    return fetch(`${getApiBase()}${path}`, options);
  }

  const candidates = resolvedAutoBase
    ? [resolvedAutoBase]
    : window.Capacitor?.getPlatform?.() === 'android'
      ? ['http://localhost:3000', 'http://10.0.2.2:3000']
      : ['http://localhost:3000'];

  let lastErr;
  for (const base of candidates) {
    try {
      const res = await fetch(`${base}${path}`, options);
      resolvedAutoBase = base;
      return res;
    } catch (err) {
      lastErr = err;
    }
  }
  throw lastErr || new Error('Network error');
}

async function requestJson(path, options = {}) {
  const base = getApiBase();
  let res;
  try {
    res = await fetchWithAutoFallback(path, {
      headers: { 'Content-Type': 'application/json', ...(options.headers || {}) },
      ...options,
    });
  } catch {
    throw new Error(
      base
        ? `Нет связи с сервером (${base}). Проверьте адрес в настройках.`
        : 'Нет связи с сервером'
    );
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data.error || 'Ошибка запроса');
  }
  return data;
}

export const api = {
  getCommunities: () => requestJson('/api/communities'),
  getUsers: (communityId) =>
    requestJson(`/api/users${communityId ? `?communityId=${encodeURIComponent(communityId)}` : ''}`),
  onboardUser: (payload) =>
    requestJson('/api/users/onboard', { method: 'POST', body: JSON.stringify(payload) }),
  getRequests: ({ communityId, type, scope = 'feed', viewerId }) => {
    const params = new URLSearchParams({ communityId, scope });
    if (type) params.set('type', type);
    if (viewerId) params.set('viewerId', viewerId);
    return requestJson(`/api/requests?${params.toString()}`);
  },
  createRequest: (payload) =>
    requestJson('/api/requests', { method: 'POST', body: JSON.stringify(payload) }),
  respondToRequest: (requestId, payload) =>
    requestJson(`/api/requests/${requestId}/respond`, { method: 'POST', body: JSON.stringify(payload) }),
  updateLifecycle: (requestId, payload) =>
    requestJson(`/api/requests/${requestId}/lifecycle`, { method: 'POST', body: JSON.stringify(payload) }),
  sendGratitude: (requestId, payload) =>
    requestJson(`/api/requests/${requestId}/gratitude`, { method: 'POST', body: JSON.stringify(payload) }),
  getChats: (userId) => requestJson(`/api/chats?userId=${encodeURIComponent(userId)}`),
  getChatThread: (responseId, viewerId) =>
    requestJson(`/api/chats/${responseId}?viewerId=${encodeURIComponent(viewerId)}`),
  sendMessage: (responseId, payload) =>
    requestJson(`/api/chats/${responseId}/messages`, { method: 'POST', body: JSON.stringify(payload) }),
  reportUser: (payload) =>
    requestJson('/api/safety/report', { method: 'POST', body: JSON.stringify(payload) }),
  getMetrics: (communityId) =>
    requestJson(`/api/metrics?communityId=${encodeURIComponent(communityId)}`),
};
