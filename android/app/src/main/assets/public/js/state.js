const STORAGE_KEY = 'janynda_active_user_id';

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

export function getSavedUserId() {
  return localStorage.getItem(STORAGE_KEY) || '';
}

export function saveUserId(userId) {
  if (userId) {
    localStorage.setItem(STORAGE_KEY, userId);
  } else {
    localStorage.removeItem(STORAGE_KEY);
  }
}

export const store = {
  user: null,
  communities: [],
  users: [],
  tab: 'feed', // 'feed' | 'chats' | 'mystuff' | 'profile'
  myStuffTab: 'my_requests',
  feedFilter: 'all', // 'all' | 'item' | 'assistance'
  feedSearch: '',
  searchOpen: false,
  requests: [],
  myRequests: [],
  myHelps: [],
  chats: [],
  activeChatId: null,
  activeChatData: null,
  metrics: null,
  showCreateModal: false,
  respondTargetRequest: null,
  gratitudeTargetRequest: null,
  onboardingStep: 1,
  toastMessage: '',
};
