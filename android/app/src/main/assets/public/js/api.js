import { getAuthToken, saveAuthToken } from './state.js';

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

async function fetchWithTimeout(url, options, timeoutMs = 2500) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchWithAutoFallback(path, options) {
  const saved = localStorage.getItem(API_BASE_KEY);
  if (saved || !isNativeApp()) {
    return fetchWithTimeout(`${getApiBase()}${path}`, options, 4000);
  }

  const candidates = resolvedAutoBase
    ? [resolvedAutoBase]
    : window.Capacitor?.getPlatform?.() === 'android'
      ? ['http://localhost:3000', 'http://10.0.2.2:3000']
      : ['http://localhost:3000'];

  let lastErr;
  for (const base of candidates) {
    try {
      const res = await fetchWithTimeout(`${base}${path}`, options, 2200);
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
  const token = getAuthToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  let res;
  try {
    res = await fetchWithAutoFallback(path, { ...options, headers });
  } catch {
    throw new Error(
      base
        ? `Нет связи с сервером (${base}). Проверьте адрес в настройках.`
        : 'Нет связи с сервером'
    );
  }
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && token && !path.startsWith('/api/auth/login')) {
    saveAuthToken('');
  }
  if (!res.ok) {
    throw new Error(data.error || 'Ошибка запроса');
  }
  return data;
}

export const api = {
  getCommunities: () => requestJson('/api/communities'),
  register: (payload) =>
    requestJson('/api/auth/register', { method: 'POST', body: JSON.stringify(payload) }),
  login: (payload) =>
    requestJson('/api/auth/login', { method: 'POST', body: JSON.stringify(payload) }),
  logout: () => requestJson('/api/auth/logout', { method: 'POST' }),
  getMe: () => requestJson('/api/auth/me'),
  updateLocation: (payload) =>
    requestJson('/api/users/me/location', { method: 'PUT', body: JSON.stringify(payload) }),
  getNotifications: () => requestJson('/api/notifications'),
  markNotificationsRead: (notificationIds) =>
    requestJson('/api/notifications/read', {
      method: 'POST',
      body: JSON.stringify({ notificationIds }),
    }),
  getRequests: ({ communityId, type, scope = 'feed' }) => {
    const params = new URLSearchParams({ scope });
    if (communityId) params.set('communityId', communityId);
    if (type) params.set('type', type);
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
  getChats: () => requestJson('/api/chats'),
  getChatThread: (responseId) => requestJson(`/api/chats/${responseId}`),
  sendMessage: (responseId, payload) =>
    requestJson(`/api/chats/${responseId}/messages`, { method: 'POST', body: JSON.stringify(payload) }),
  reportUser: (payload) =>
    requestJson('/api/safety/report', { method: 'POST', body: JSON.stringify(payload) }),
  getMetrics: (communityId) =>
    requestJson(`/api/metrics?communityId=${encodeURIComponent(communityId)}`),
};
