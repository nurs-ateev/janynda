import { api, getApiBase } from './api.js';
import { icons } from './icons.js';
import { mountMapPicker } from './mapPicker.js';
import {
  requestCurrentLocation,
  requestNotificationPermission,
  showSystemNotification,
} from './nativeBridge.js';
import { esc, formatTime, getAuthToken, saveAuthToken, store } from './state.js';
import { bindOnboardingEvents, renderOnboarding } from './views/onboarding.js';
import { bindFeedEvents, renderFeed } from './views/feed.js';
import { bindCreateEvents, renderCreateModal, resetCreateDraft } from './views/create.js';
import { bindChatsListEvents, bindChatThreadEvents, renderChatsList, renderChatThread } from './views/chat.js';
import { bindMyStuffEvents, renderMyStuff } from './views/myStuff.js';
import { bindProfileEvents, renderProfile } from './views/profile.js';

const root = document.getElementById('app');
let notifPollTimer = null;
let sseSource = null;
let locDraft = null;
let locMapHandle = null;

function showToast(msg) {
  store.toastMessage = msg;
  render();
  setTimeout(() => {
    if (store.toastMessage === msg) {
      store.toastMessage = '';
      render();
    }
  }, 2800);
}

async function fetchNotificationsAndAlert() {
  if (!store.user) return;
  try {
    const data = await api.getNotifications();
    const freshUnread = data.notifications.filter(
      (n) => !n.is_read && !store.seenNotifIds.has(n.id)
    );
    for (const n of data.notifications) {
      store.seenNotifIds.add(n.id);
    }
    const hadChanges =
      store.unreadNotifCount !== data.unreadCount ||
      store.notifications.length !== data.notifications.length;

    store.notifications = data.notifications;
    store.unreadNotifCount = data.unreadCount;

    for (const n of freshUnread.slice(0, 2)) {
      await showSystemNotification({ id: n.id, title: n.title, body: n.body });
    }
    if (hadChanges && !store.showCreateModal && !store.showLocationModal) {
      render();
    }
  } catch {
    // Silent background polling failure
  }
}

function startNotificationPolling() {
  if (notifPollTimer) clearInterval(notifPollTimer);
  notifPollTimer = setInterval(fetchNotificationsAndAlert, 25_000);
  startRealtimeStream();
}

function stopNotificationPolling() {
  if (notifPollTimer) {
    clearInterval(notifPollTimer);
    notifPollTimer = null;
  }
  stopRealtimeStream();
}

function startRealtimeStream() {
  const token = getAuthToken();
  if (!token || typeof EventSource === 'undefined') return;
  if (sseSource && sseSource.readyState !== EventSource.CLOSED) return;

  stopRealtimeStream();
  try {
    sseSource = new EventSource(`${getApiBase()}/api/events?token=${encodeURIComponent(token)}`);
    sseSource.addEventListener('notification', async (ev) => {
      try {
        const n = JSON.parse(ev.data);
        if (!store.seenNotifIds.has(n.id)) {
          store.seenNotifIds.add(n.id);
          store.notifications = [n, ...store.notifications.filter((x) => x.id !== n.id)];
          store.unreadNotifCount += 1;
          await showSystemNotification({ id: n.id, title: n.title, body: n.body });
          showToast(`${n.title}: ${n.body}`);
        }
        await refreshData();
        render();
      } catch {
        // Ignore malformed SSE payload
      }
    });
  } catch {
    // Fallback to periodic polling
  }
}

function stopRealtimeStream() {
  if (sseSource) {
    sseSource.close();
    sseSource = null;
  }
}

async function refreshData() {
  try {
    const { communities } = await api.getCommunities();
    store.communities = communities;
    store.serverConnected = true;
    store.serverError = '';
  } catch (err) {
    store.serverConnected = false;
    store.serverError = err.message;
    throw err;
  }

  const token = getAuthToken();
  if (!token) {
    store.user = null;
    return;
  }

  try {
    const { user } = await api.getMe();
    store.user = user;
  } catch {
    store.user = null;
    return;
  }

  const commId = store.user.community_id;
  const typeParam = store.feedFilter === 'all' ? '' : store.feedFilter;

  const [feedRes, myReqRes, myHelpRes, chatsRes, metricsRes, notifRes] = await Promise.all([
    api.getRequests({ communityId: commId, type: typeParam, scope: 'feed' }),
    api.getRequests({ communityId: commId, scope: 'my_requests' }),
    api.getRequests({ communityId: commId, scope: 'my_helps' }),
    api.getChats(),
    api.getMetrics(commId),
    api.getNotifications(),
  ]);

  store.requests = feedRes.requests;
  store.myRequests = myReqRes.requests;
  store.myHelps = myHelpRes.requests;
  store.chats = chatsRes.chats;
  store.metrics = metricsRes.metrics;
  store.notifications = notifRes.notifications;
  store.unreadNotifCount = notifRes.unreadCount;
  for (const n of notifRes.notifications) {
    store.seenNotifIds.add(n.id);
  }

  if (store.activeChatId) {
    try {
      store.activeChatData = await api.getChatThread(store.activeChatId);
    } catch {
      store.activeChatId = null;
      store.activeChatData = null;
    }
  }
}

function renderNavShell() {
  const tabs = [
    { id: 'feed', label: 'Рядом', icon: icons.homeLeaf },
    { id: 'chats', label: 'Чаты', icon: icons.chat, badge: store.chats.length },
    { id: 'mystuff', label: 'Мои дела', icon: icons.checklist },
    { id: 'profile', label: 'Профиль', icon: icons.user },
  ];

  return `
    <nav class="app-nav" aria-label="Основная навигация">
      <div class="nav-brand">
        <span class="location-icon-badge">${icons.homeLeaf}</span>
        <div>
          <div class="nav-brand-title">JANYNDA</div>
          <div class="nav-brand-sub">Взаимопомощь рядом</div>
        </div>
      </div>
      <div class="nav-items">
        ${tabs.map((t) => `
          <button class="nav-item ${store.tab === t.id ? 'nav-item--active' : ''}" data-nav-tab="${t.id}">
            ${t.icon}
            <span>${t.label}</span>
            ${t.badge > 0 ? `<span class="nav-badge">${t.badge}</span>` : ''}
          </button>
        `).join('')}
      </div>
      <button class="btn btn--primary nav-rail-cta" id="btn-rail-create">${icons.plus} Попросить помощь</button>
    </nav>
  `;
}

function renderLocationModal() {
  if (!store.showLocationModal || !locDraft) return '';
  return `
    <div class="modal-backdrop" id="location-backdrop">
      <form class="modal-sheet" id="location-form">
        <div class="row-between">
          <h3 style="margin:0; font-size:18px;">Где вы живёте</h3>
          <button type="button" class="icon-btn" id="btn-close-location">${icons.close}</button>
        </div>
        <div class="row-between">
          <span class="subtle-note">Укажите точку на карте, чтобы видеть просьбы и получать уведомления рядом.</span>
          <button type="button" class="btn btn--soft btn--sm" id="btn-modal-gps">${icons.pin} GPS</button>
        </div>
        <div id="modal-map" class="map-box"></div>
        <div>
          <label class="field-label" for="loc-label-input">Название двора или улицы</label>
          <input id="loc-label-input" class="input" type="text" maxlength="80" value="${esc(locDraft.locationLabel)}" placeholder="Например: ЖК Солнечный" />
        </div>
        <div>
          <span class="field-label">Радиус поиска и уведомлений</span>
          <div class="pills-row" id="loc-radius-pills">
            ${[300, 500, 1000, 3000].map((r) => `
              <button type="button" class="pill ${locDraft.radiusM === r ? 'pill--active' : ''}" data-loc-radius="${r}">
                ${r >= 1000 ? `${r / 1000} км` : `${r} м`}
              </button>
            `).join('')}
          </div>
        </div>
        <button type="submit" class="btn btn--primary">Сохранить местоположение</button>
      </form>
    </div>
  `;
}

function renderNotificationsModal() {
  if (!store.showNotificationsModal) return '';
  const items = store.notifications;
  return `
    <div class="modal-backdrop" id="notif-backdrop">
      <div class="modal-sheet">
        <div class="row-between">
          <h3 style="margin:0; font-size:18px;">Уведомления</h3>
          <div style="display:flex; align-items:center; gap:6px;">
            ${store.unreadNotifCount > 0 ? `<button type="button" class="btn btn--soft btn--sm" id="btn-mark-all-read">Прочитать все</button>` : ''}
            <button type="button" class="icon-btn" id="btn-close-notif">${icons.close}</button>
          </div>
        </div>
        ${items.length === 0 ? `
          <div class="empty-state">
            <div style="font-weight:700;">Пока уведомлений нет</div>
            <div class="subtle-note">Когда сосед рядом попросит о помощи или ответит на вашу просьбу, сообщение придёт сюда.</div>
          </div>
        ` : items.map((n) => `
          <button type="button" class="notif-item ${n.is_read ? '' : 'notif-item--unread'}" data-notif-id="${esc(n.id)}" data-notif-type="${esc(n.type)}" data-notif-entity="${esc(n.entity_id || '')}">
            <div class="row-between">
              <span style="font-weight:700; font-size:14px;">${esc(n.title)}</span>
              <span class="meta-time">${formatTime(n.created_at)}</span>
            </div>
            <div class="subtle-note" style="color:var(--text-primary);">${esc(n.body)}</div>
          </button>
        `).join('')}
      </div>
    </div>
  `;
}

function renderRespondModal() {
  const req = store.respondTargetRequest;
  if (!req) return '';
  const quickOffers = req.type === 'item'
    ? ['Привет! Есть дома, могу одолжить 😊', 'Могу вынести сегодня вечером']
    : ['Привет! Готов(а) помочь сегодня', 'Освобожусь через 20 минут, подойду'];

  return `
    <div class="modal-backdrop" id="respond-backdrop">
      <form class="modal-sheet" id="respond-form">
        <div class="row-between">
          <h3 style="margin:0; font-size:18px;">Откликнуться на просьбу</h3>
          <button type="button" class="icon-btn" id="btn-close-respond">${icons.close}</button>
        </div>
        <div class="subtle-note"><b>${esc(req.title)}</b> · ${esc(req.author_name)} (${esc(req.author_distance)})</div>
        <div class="pills-row" style="flex-wrap:wrap;">
          ${quickOffers.map((q) => `<button type="button" class="pill pill--sage" data-offer-chip="${esc(q)}">${esc(q)}</button>`).join('')}
        </div>
        <textarea id="respond-message" class="textarea" required maxlength="500" placeholder="Напишите пару слов соседу...">${esc(quickOffers[0])}</textarea>
        <button type="submit" class="btn btn--primary">Открыть приватный чат</button>
      </form>
    </div>
  `;
}

function renderGratitudeModal() {
  const req = store.gratitudeTargetRequest;
  if (!req) return '';
  const tags = ['Очень выручил(а)!', 'Откликнулся быстро', 'Было приятно познакомиться'];

  return `
    <div class="modal-backdrop" id="gratitude-backdrop">
      <form class="modal-sheet" id="gratitude-form">
        <div class="row-between">
          <div style="width:32px;"></div>
          <div class="location-icon-badge" style="width:48px; height:48px; border-radius:16px;">${icons.heart}</div>
          <button type="button" class="icon-btn" id="btn-close-gratitude">${icons.close}</button>
        </div>
        <div style="text-align:center;">
          <h3 style="margin:0 0 6px; font-size:20px;">Сказать спасибо соседу</h3>
          <div class="subtle-note">По просьбе «${esc(req.title)}»</div>
        </div>
        <div class="pills-row" style="justify-content:center; flex-wrap:wrap;" id="grat-tag-pills">
          ${tags.map((t, i) => `<button type="button" class="pill ${i === 0 ? 'pill--active' : ''}" data-grat-tag="${esc(t)}">${esc(t)}</button>`).join('')}
        </div>
        <input type="hidden" id="grat-selected-tag" value="${esc(tags[0])}" />
        <input id="grat-note" class="input" type="text" placeholder="Несколько тёплых слов (необязательно)" maxlength="250" />
        <button type="submit" class="btn btn--primary">Отправить благодарность</button>
      </form>
    </div>
  `;
}

function openLocationSheet() {
  const u = store.user;
  const comm = store.communities.find((c) => c.id === u.community_id);
  locDraft = {
    lat: typeof u.lat === 'number' ? u.lat : (comm?.center_lat || 43.238949),
    lng: typeof u.lng === 'number' ? u.lng : (comm?.center_lng || 76.889709),
    radiusM: u.radius_m || 500,
    locationLabel: u.location_label || comm?.name || 'Мой район',
  };
  store.showLocationModal = true;
  render();
}

function bindLocationModalEvents() {
  if (!store.showLocationModal) return;
  const close = () => {
    locMapHandle?.destroy();
    locMapHandle = null;
    store.showLocationModal = false;
    render();
  };
  document.getElementById('btn-close-location').onclick = close;
  document.getElementById('location-backdrop').onclick = (e) => {
    if (e.target.id === 'location-backdrop') close();
  };

  locMapHandle = mountMapPicker(document.getElementById('modal-map'), {
    lat: locDraft.lat,
    lng: locDraft.lng,
    radiusM: locDraft.radiusM,
    onChange: ({ lat, lng }) => {
      locDraft.lat = lat;
      locDraft.lng = lng;
    },
  });

  document.getElementById('btn-modal-gps').onclick = async () => {
    try {
      const coords = await requestCurrentLocation();
      locDraft.lat = coords.lat;
      locDraft.lng = coords.lng;
      locMapHandle?.update({ lat: coords.lat, lng: coords.lng, radiusM: locDraft.radiusM });
      showToast('Координаты по GPS обновлены');
    } catch (err) {
      showToast(err.message);
    }
  };

  document.querySelectorAll('[data-loc-radius]').forEach((btn) => {
    btn.onclick = () => {
      locDraft.radiusM = Number(btn.dataset.locRadius);
      document.querySelectorAll('[data-loc-radius]').forEach((p) => p.classList.remove('pill--active'));
      btn.classList.add('pill--active');
      locMapHandle?.update({ lat: locDraft.lat, lng: locDraft.lng, radiusM: locDraft.radiusM });
    };
  });

  document.getElementById('loc-label-input').oninput = (e) => {
    locDraft.locationLabel = e.target.value;
  };

  document.getElementById('location-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api.updateLocation({
        lat: locDraft.lat,
        lng: locDraft.lng,
        radiusM: locDraft.radiusM,
        locationLabel: locDraft.locationLabel,
      });
      locMapHandle?.destroy();
      locMapHandle = null;
      store.showLocationModal = false;
      await refreshData();
      showToast('Местоположение и радиус сохранены');
    } catch (err) {
      showToast(err.message);
    }
  };
}

function bindNotificationsModalEvents() {
  if (!store.showNotificationsModal) return;
  const close = () => {
    store.showNotificationsModal = false;
    render();
  };
  document.getElementById('btn-close-notif').onclick = close;
  document.getElementById('notif-backdrop').onclick = (e) => {
    if (e.target.id === 'notif-backdrop') close();
  };

  const markAllBtn = document.getElementById('btn-mark-all-read');
  if (markAllBtn) {
    markAllBtn.onclick = async () => {
      const res = await api.markNotificationsRead();
      store.notifications = res.notifications;
      store.unreadNotifCount = res.unreadCount;
      render();
    };
  }

  document.querySelectorAll('[data-notif-id]').forEach((btn) => {
    btn.onclick = async () => {
      const id = btn.dataset.notifId;
      const type = btn.dataset.notifType;
      const entityId = btn.dataset.notifEntity;
      await api.markNotificationsRead([id]).catch(() => {});
      store.showNotificationsModal = false;
      if ((type === 'new_response' || type === 'new_message' || type === 'request_update') && entityId) {
        store.activeChatId = entityId;
      } else {
        store.tab = 'feed';
      }
      await refreshData();
      render();
    };
  });
}

function bindNavEvents() {
  document.querySelectorAll('[data-nav-tab]').forEach((btn) => {
    btn.onclick = async () => {
      store.activeChatId = null;
      store.activeChatData = null;
      store.tab = btn.dataset.navTab;
      await refreshData();
      render();
    };
  });

  const railCreate = document.getElementById('btn-rail-create');
  if (railCreate) {
    railCreate.onclick = () => {
      resetCreateDraft();
      store.showCreateModal = true;
      render();
    };
  }
}

function bindCreateModalIfOpen() {
  if (!store.showCreateModal) return;
  bindCreateEvents({
    onClose: () => {
      store.showCreateModal = false;
      render();
    },
    onRerender: render,
    onSubmit: async (payload) => {
      try {
        const { request } = await api.createRequest(payload);
        store.showCreateModal = false;
        store.activeChatId = null;
        store.tab = 'feed';
        await refreshData();
        const extra = request.notifiedNeighbors > 0
          ? ` Уведомлено соседей рядом: ${request.notifiedNeighbors}`
          : '';
        showToast(`Просьба опубликована!${extra}`);
      } catch (err) {
        showToast(err.message);
      }
    },
  });
}

function render() {
  const toastHtml = store.toastMessage ? `<div class="toast">${esc(store.toastMessage)}</div>` : '';

  if (!store.user) {
    stopNotificationPolling();
    root.className = 'app-shell';
    root.innerHTML = `${toastHtml}<div class="onboarding-wrap">${renderOnboarding()}</div>`;
    bindOnboardingEvents({
      onRefresh: render,
      onNotify: showToast,
      onSaveApiBase: async () => {
        try {
          await refreshData();
          showToast('Подключено к серверу!');
        } catch (err) {
          showToast(err.message);
        }
        render();
      },
      onLogin: async (payload) => {
        try {
          const { token, user } = await api.login(payload);
          saveAuthToken(token);
          store.user = user;
          await refreshData();
          requestNotificationPermission();
          startNotificationPolling();
          showToast(`С возвращением, ${user.name}!`);
        } catch (err) {
          showToast(err.message);
        }
      },
      onRegister: async (payload) => {
        try {
          const { token, user } = await api.register(payload);
          saveAuthToken(token);
          store.user = user;
          await refreshData();
          requestNotificationPermission();
          startNotificationPolling();
          showToast(`Добро пожаловать в JANYNDA, ${user.name}!`);
        } catch (err) {
          showToast(err.message);
        }
      },
    });
    return;
  }

  if (store.activeChatId) {
    root.className = 'app-shell app-shell--authed app-shell--chat';
    root.innerHTML = `
      ${toastHtml}
      ${renderNavShell()}
      <main class="main-stage">${renderChatThread()}</main>
      ${store.showCreateModal ? renderCreateModal() : ''}
      ${renderGratitudeModal()}
    `;
    bindNavEvents();
    bindCreateModalIfOpen();
    bindChatThreadEvents({
      onBack: async () => {
        store.activeChatId = null;
        store.activeChatData = null;
        await refreshData();
        render();
      },
      onSendMessage: async (text) => {
        try {
          await api.sendMessage(store.activeChatId, { body: text });
          await refreshData();
          render();
        } catch (err) {
          showToast(err.message);
        }
      },
      onLifecycle: async (action, helperId) => {
        try {
          const reqId = store.activeChatData.thread.request_id;
          const { request } = await api.updateLifecycle(reqId, { action, helperId });
          await refreshData();
          if (request.status === 'completed' || request.status === 'returned') {
            if (request.author_id === store.user.id) {
              store.gratitudeTargetRequest = request;
            }
            showToast('Просьба выполнена! Спасибо за взаимопомощь');
          } else {
            showToast('Статус обновлён');
          }
          render();
        } catch (err) {
          showToast(err.message);
        }
      },
      onOpenGratitude: () => {
        const t = store.activeChatData.thread;
        store.gratitudeTargetRequest = { id: t.request_id, title: t.request_title };
        render();
      },
      onReportUser: async () => {
        const t = store.activeChatData.thread;
        const targetId = t.author_id === store.user.id ? t.helper_id : t.author_id;
        const reason = window.prompt('Укажите причину жалобы (пользователь будет скрыт из вашей ленты):');
        if (!reason || !reason.trim()) return;
        try {
          await api.reportUser({
            targetUserId: targetId,
            requestId: t.request_id,
            reason,
          });
          store.activeChatId = null;
          store.activeChatData = null;
          await refreshData();
          showToast('Жалоба отправлена, пользователь скрыт');
        } catch (err) {
          showToast(err.message);
        }
      },
    });
    bindGratitudeModalEvents();
    return;
  }

  let bodyHtml = '';
  if (store.tab === 'feed') bodyHtml = renderFeed();
  else if (store.tab === 'chats') bodyHtml = renderChatsList();
  else if (store.tab === 'mystuff') bodyHtml = renderMyStuff();
  else if (store.tab === 'profile') bodyHtml = renderProfile();

  root.className = 'app-shell app-shell--authed';
  root.innerHTML = `
    ${toastHtml}
    ${renderNavShell()}
    <main class="main-stage">${bodyHtml}</main>
    ${store.showCreateModal ? renderCreateModal() : ''}
    ${renderLocationModal()}
    ${renderNotificationsModal()}
    ${renderRespondModal()}
    ${renderGratitudeModal()}
  `;

  bindNavEvents();
  bindCreateModalIfOpen();
  bindLocationModalEvents();
  bindNotificationsModalEvents();

  if (store.tab === 'feed') {
    bindFeedEvents({
      onFilterChange: async (filter) => {
        store.feedFilter = filter;
        await refreshData();
        render();
      },
      onOpenCreate: () => {
        resetCreateDraft();
        store.showCreateModal = true;
        render();
      },
      onOpenRespond: (reqId) => {
        store.respondTargetRequest = store.requests.find((r) => r.id === reqId) || null;
        render();
      },
      onOpenChat: async (responseId) => {
        store.activeChatId = responseId;
        await refreshData();
        render();
      },
      onNavigateTab: async (tab) => {
        store.tab = tab;
        await refreshData();
        render();
      },
      onOpenLocation: openLocationSheet,
      onOpenNotifications: async () => {
        await fetchNotificationsAndAlert();
        store.showNotificationsModal = true;
        render();
      },
      onRefresh: render,
    });
  } else if (store.tab === 'chats') {
    bindChatsListEvents({
      onOpenThread: async (responseId) => {
        store.activeChatId = responseId;
        await refreshData();
        render();
      },
    });
  } else if (store.tab === 'mystuff') {
    bindMyStuffEvents({
      onSwitchSubTab: (sub) => {
        store.myStuffTab = sub;
        render();
      },
      onOpenThread: async (responseId) => {
        store.activeChatId = responseId;
        await refreshData();
        render();
      },
      onGotoChats: async () => {
        store.tab = 'chats';
        await refreshData();
        render();
      },
      onCancelRequest: async (reqId) => {
        try {
          await api.updateLifecycle(reqId, { action: 'cancel' });
          await refreshData();
          showToast('Просьба отменена');
        } catch (err) {
          showToast(err.message);
        }
      },
      onOpenGratitude: (reqId) => {
        store.gratitudeTargetRequest = store.myRequests.find((r) => r.id === reqId) || null;
        render();
      },
    });
  } else if (store.tab === 'profile') {
    bindProfileEvents({
      onUpdateSkills: async (bioSkills) => {
        try {
          await api.updateLocation({ bioSkills });
          await refreshData();
          showToast('Профиль обновлён');
        } catch (err) {
          showToast(err.message);
        }
      },
      onOpenLocationModal: openLocationSheet,
      onLogout: async () => {
        await api.logout().catch(() => {});
        saveAuthToken('');
        stopNotificationPolling();
        store.user = null;
        store.activeChatId = null;
        store.tab = 'feed';
        render();
      },
      onSaveApiBase: async () => {
        await refreshData();
        showToast('Адрес сервера обновлён');
      },
    });
  }

  if (store.respondTargetRequest) {
    document.getElementById('btn-close-respond').onclick = () => {
      store.respondTargetRequest = null;
      render();
    };
    document.getElementById('respond-backdrop').onclick = (e) => {
      if (e.target.id === 'respond-backdrop') {
        store.respondTargetRequest = null;
        render();
      }
    };
    document.querySelectorAll('[data-offer-chip]').forEach((btn) => {
      btn.onclick = () => {
        document.getElementById('respond-message').value = btn.dataset.offerChip;
      };
    });
    document.getElementById('respond-form').onsubmit = async (e) => {
      e.preventDefault();
      try {
        const msg = document.getElementById('respond-message').value;
        const { response } = await api.respondToRequest(store.respondTargetRequest.id, {
          initialMessage: msg,
        });
        store.respondTargetRequest = null;
        store.activeChatId = response.id;
        await refreshData();
        render();
      } catch (err) {
        showToast(err.message);
      }
    };
  }

  bindGratitudeModalEvents();
}

function bindGratitudeModalEvents() {
  if (!store.gratitudeTargetRequest) return;
  document.getElementById('btn-close-gratitude').onclick = () => {
    store.gratitudeTargetRequest = null;
    render();
  };
  document.getElementById('gratitude-backdrop').onclick = (e) => {
    if (e.target.id === 'gratitude-backdrop') {
      store.gratitudeTargetRequest = null;
      render();
    }
  };
  document.querySelectorAll('[data-grat-tag]').forEach((btn) => {
    btn.onclick = () => {
      document.querySelectorAll('[data-grat-tag]').forEach((p) => p.classList.remove('pill--active'));
      btn.classList.add('pill--active');
      document.getElementById('grat-selected-tag').value = btn.dataset.gratTag;
    };
  });
  document.getElementById('gratitude-form').onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api.sendGratitude(store.gratitudeTargetRequest.id, {
        tag: document.getElementById('grat-selected-tag').value,
        note: document.getElementById('grat-note').value,
      });
      store.gratitudeTargetRequest = null;
      await refreshData();
      showToast('Благодарность отправлена соседу!');
    } catch (err) {
      showToast(err.message);
    }
  };
}

// Render UI immediately on first paint, then hydrate from API asynchronously.
render();

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && store.user) {
    startRealtimeStream();
    fetchNotificationsAndAlert();
  }
});

if (window.Capacitor?.Plugins?.App?.addListener) {
  window.Capacitor.Plugins.App.addListener('appStateChange', ({ isActive }) => {
    if (isActive && store.user) {
      startRealtimeStream();
      fetchNotificationsAndAlert();
    }
  });
}

refreshData()
  .then(() => {
    if (store.user) {
      requestNotificationPermission();
      startNotificationPolling();
    }
    render();
  })
  .catch((err) => {
    store.serverConnected = false;
    store.serverError = err.message;
    render();
  });
