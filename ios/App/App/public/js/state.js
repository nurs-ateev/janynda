const TOKEN_KEY = 'janynda_auth_token';

export function esc(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function formatTime(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

export function statusLabel(status, type) {
  const map = {
    open: 'Открыт',
    matched: 'Договорились',
    handed_over: 'Вещь передана',
    returned: 'Вещь возвращена',
    completed: 'Помощь получена',
    cancelled: 'Отменена',
  };
  if (status === 'completed' && type === 'item') return 'Вещь возвращена';
  return map[status] || status;
}

export function getAuthToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function saveAuthToken(token) {
  if (token) {
    localStorage.setItem(TOKEN_KEY, token);
  } else {
    localStorage.removeItem(TOKEN_KEY);
  }
}

export const store = {
  user: null,
  communities: [],
  serverConnected: true,
  serverError: '',
  authMode: 'login', // 'login' | 'register'
  tab: 'feed', // 'feed' | 'chats' | 'mystuff' | 'profile'
  myStuffTab: 'my_requests',
  feedFilter: 'all', // 'all' | 'item' | 'assistance'
  feedSearch: '',
  searchOpen: false,
  requests: [],
  myRequests: [],
  myHelps: [],
  chats: [],
  notifications: [],
  unreadNotifCount: 0,
  seenNotifIds: new Set(),
  activeChatId: null,
  activeChatData: null,
  metrics: null,
  showCreateModal: false,
  showLocationModal: false,
  showNotificationsModal: false,
  respondTargetRequest: null,
  gratitudeTargetRequest: null,
  toastMessage: '',
};
