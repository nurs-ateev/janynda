import { api } from './api.js';
import { icons } from './icons.js';
import { esc, getSavedUserId, saveUserId, store } from './state.js';
import { bindOnboardingEvents, renderOnboarding } from './views/onboarding.js';
import { bindFeedEvents, renderFeed } from './views/feed.js';
import { bindCreateEvents, renderCreateModal, resetCreateDraft } from './views/create.js';
import { bindChatsListEvents, bindChatThreadEvents, renderChatsList, renderChatThread } from './views/chat.js';
import { bindMyStuffEvents, renderMyStuff } from './views/myStuff.js';
import { bindProfileEvents, renderProfile } from './views/profile.js';

const root = document.getElementById('app');

function showToast(msg) {
  store.toastMessage = msg;
  render();
  setTimeout(() => {
    if (store.toastMessage === msg) {
      store.toastMessage = '';
      render();
    }
  }, 2600);
}

async function refreshData() {
  const [{ communities }, { users }] = await Promise.all([
    api.getCommunities(),
    api.getUsers(),
  ]);
  store.communities = communities;
  store.users = users;

  if (!store.user) {
    const savedId = getSavedUserId();
    const matched = users.find((u) => u.id === savedId);
    if (matched) {
      store.user = matched;
    }
  } else {
    store.user = users.find((u) => u.id === store.user.id) || store.user;
  }

  if (!store.user) return;

  const commId = store.user.community_id;
  const typeParam = store.feedFilter === 'all' ? '' : store.feedFilter;

  const [feedRes, myReqRes, myHelpRes, chatsRes, metricsRes] = await Promise.all([
    api.getRequests({ communityId: commId, type: typeParam, scope: 'feed', viewerId: store.user.id }),
    api.getRequests({ communityId: commId, scope: 'my_requests', viewerId: store.user.id }),
    api.getRequests({ communityId: commId, scope: 'my_helps', viewerId: store.user.id }),
    api.getChats(store.user.id),
    api.getMetrics(commId),
  ]);

  store.requests = feedRes.requests;
  store.myRequests = myReqRes.requests;
  store.myHelps = myHelpRes.requests;
  store.chats = chatsRes.chats;
  store.metrics = metricsRes.metrics;

  if (store.activeChatId) {
    try {
      store.activeChatData = await api.getChatThread(store.activeChatId, store.user.id);
    } catch {
      store.activeChatId = null;
      store.activeChatData = null;
    }
  }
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
        await api.createRequest({ ...payload, authorId: store.user.id });
        store.showCreateModal = false;
        store.activeChatId = null;
        store.tab = 'feed';
        await refreshData();
        showToast('Просьба опубликована для соседей!');
      } catch (err) {
        showToast(err.message);
      }
    },
  });
}

function render() {
  const toastHtml = store.toastMessage ? `<div class="toast">${esc(store.toastMessage)}</div>` : '';

  if (!store.user) {
    root.className = 'app-shell';
    root.innerHTML = `${toastHtml}<div class="onboarding-wrap">${renderOnboarding({})}</div>`;
    bindOnboardingEvents({
      onRefresh: render,
      onSaveApiBase: async () => {
        try {
          await refreshData();
          showToast('Подключено к серверу!');
        } catch (err) {
          showToast(err.message);
        }
        render();
      },
      onSelectDemoUser: async (userId) => {
        saveUserId(userId);
        store.user = store.users.find((u) => u.id === userId) || null;
        await refreshData();
        render();
      },
      onComplete: async (payload) => {
        try {
          const { user } = await api.onboardUser(payload);
          saveUserId(user.id);
          store.user = user;
          await refreshData();
          showToast(`Добро пожаловать, ${user.name}!`);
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
          await api.sendMessage(store.activeChatId, { senderId: store.user.id, body: text });
          await refreshData();
          render();
        } catch (err) {
          showToast(err.message);
        }
      },
      onLifecycle: async (action, helperId) => {
        try {
          const reqId = store.activeChatData.thread.request_id;
          const { request } = await api.updateLifecycle(reqId, {
            actorId: store.user.id,
            action,
            helperId,
          });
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
            reporterId: store.user.id,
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
    ${renderRespondModal()}
    ${renderGratitudeModal()}
  `;

  bindNavEvents();
  bindCreateModalIfOpen();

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
          await api.updateLifecycle(reqId, { actorId: store.user.id, action: 'cancel' });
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
      onUpdateProfile: async (payload) => {
        try {
          const { user } = await api.onboardUser({
            userId: store.user.id,
            name: store.user.name,
            ...payload,
          });
          store.user = user;
          await refreshData();
          showToast('Настройки района сохранены');
        } catch (err) {
          showToast(err.message);
        }
      },
      onSwitchUser: async (userId) => {
        saveUserId(userId);
        store.user = store.users.find((u) => u.id === userId) || null;
        store.activeChatId = null;
        await refreshData();
        showToast(`Вы переключились на: ${store.user?.name || ''}`);
      },
      onRestartOnboarding: () => {
        saveUserId('');
        store.user = null;
        store.onboardingStep = 1;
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
          helperId: store.user.id,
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
        fromUserId: store.user.id,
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

refreshData().catch((err) => showToast(err.message)).then(render);
