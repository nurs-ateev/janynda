import { icons } from '../icons.js';
import { esc, statusLabel, store } from '../state.js';

export function renderFeed() {
  const user = store.user;
  const community = store.communities.find((c) => c.id === user.community_id);
  const placeName = user.location_label || (community ? community.name : 'Мой район');
  const radiusLabel = user.radius_m >= 1000 ? `${user.radius_m / 1000} км` : `${user.radius_m} м`;

  const query = store.feedSearch.trim().toLowerCase();
  const visibleRequests = store.requests.filter((r) => {
    if (!query) return true;
    return (
      r.title.toLowerCase().includes(query) ||
      (r.description || '').toLowerCase().includes(query)
    );
  });

  return `
    <div class="top-bar">
      <button class="location-pill" id="btn-open-location" title="Показать на карте, где вы живёте">
        <span class="location-icon-badge">${icons.pin}</span>
        <span>${esc(placeName)} • ${radiusLabel}</span>
      </button>
      <div style="display:flex; gap:4px; flex-shrink:0;">
        <button class="icon-btn" id="btn-toggle-search" aria-label="Поиск">${icons.search}</button>
        <button class="icon-btn" id="btn-open-notifications" aria-label="Уведомления">
          ${icons.bell}
          ${store.unreadNotifCount > 0 ? `<span class="icon-badge">${store.unreadNotifCount}</span>` : ''}
        </button>
      </div>
    </div>

    <div class="screen-body">
      ${store.searchOpen ? `
        <input id="feed-search-input" class="input" type="search" placeholder="Поиск по просьбам рядом..." value="${esc(store.feedSearch)}" />
      ` : ''}

      <div class="pills-row">
        <button class="pill ${store.feedFilter === 'all' ? 'pill--active' : ''}" data-filter="all">Все</button>
        <button class="pill ${store.feedFilter === 'item' ? 'pill--active' : ''}" data-filter="item">Вещи на время</button>
        <button class="pill ${store.feedFilter === 'assistance' ? 'pill--active' : ''}" data-filter="assistance">Помощь</button>
      </div>

      ${visibleRequests.length === 0 ? `
        <div class="empty-state">
          <div style="font-weight:700; font-size:17px;">В радиусе ${radiusLabel} пока тихо</div>
          <div class="subtle-note">Будьте первым в вашем дворе или увеличьте радиус на карте сверху.</div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; justify-content:center;">
            <button class="btn btn--primary" style="width:auto; padding:10px 18px;" id="btn-empty-create">+ Попросить помощь</button>
            <button class="btn btn--outline" style="width:auto; padding:10px 16px;" id="btn-empty-map">Карта и радиус</button>
          </div>
        </div>
      ` : `<div class="cards-grid">${visibleRequests.map((r) => renderRequestCard(r, user.id)).join('')}</div>`}
    </div>

    <div class="fab-wrap">
      <button class="fab-btn" id="btn-open-create">${icons.plus} Попросить помощь</button>
    </div>
  `;
}

function renderRequestCard(r, viewerId) {
  const isAuthor = r.author_id === viewerId;
  const typeBadge = r.type === 'item'
    ? `<span class="badge badge--item">Вещь на время</span>`
    : `<span class="badge badge--assistance">Помощь</span>`;

  const timeInfo = r.type === 'item' && r.return_by
    ? `${esc(r.needed_when)} · вернуть: ${esc(r.return_by)}`
    : esc(r.needed_when);

  let actionBlock = '';
  if (isAuthor) {
    actionBlock = `
      <button class="btn btn--soft" data-open-mystuff="${esc(r.id)}">
        Ваша просьба · ${r.response_count > 0 ? `откликов: ${r.response_count}` : statusLabel(r.status, r.type)}
      </button>
    `;
  } else if (r.viewer_response_id) {
    actionBlock = `
      <button class="btn btn--soft" data-open-chat="${esc(r.viewer_response_id)}">
        Открыть чат с ${esc(r.author_name)}
      </button>
    `;
  } else if (r.status === 'open') {
    actionBlock = `
      <button class="btn btn--primary" data-respond-id="${esc(r.id)}">Могу помочь</button>
    `;
  } else {
    actionBlock = `
      <div class="badge badge--status" style="align-self:flex-start;">${esc(statusLabel(r.status, r.type))}</div>
    `;
  }

  return `
    <article class="card">
      <div class="card-top">
        ${typeBadge}
        <span class="meta-time">${timeInfo}</span>
      </div>
      <h2 class="card-title">${esc(r.title)}</h2>
      ${r.description ? `<p class="card-desc">${esc(r.description)}</p>` : ''}
      ${r.photo_data_url ? `<img class="card-photo" src="${esc(r.photo_data_url)}" alt="Фото к просьбе" />` : ''}
      <div class="author-row">
        <div class="author-info">
          <span class="avatar" style="background:${esc(r.author_color)}">${esc(r.author_name.slice(0, 1))}</span>
          <span>${esc(r.author_name)} • ${esc(r.author_distance)}</span>
        </div>
        ${r.author_helped_count > 0 ? `<span class="helped-tag">Помог(ла) ${r.author_helped_count} раз</span>` : ''}
      </div>
      ${actionBlock}
    </article>
  `;
}

export function bindFeedEvents({
  onFilterChange,
  onOpenCreate,
  onOpenRespond,
  onOpenChat,
  onNavigateTab,
  onOpenLocation,
  onOpenNotifications,
  onRefresh,
}) {
  document.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.onclick = () => onFilterChange(btn.dataset.filter);
  });

  const createBtn = document.getElementById('btn-open-create');
  if (createBtn) createBtn.onclick = onOpenCreate;

  const emptyCreate = document.getElementById('btn-empty-create');
  if (emptyCreate) emptyCreate.onclick = onOpenCreate;

  const emptyMap = document.getElementById('btn-empty-map');
  if (emptyMap) emptyMap.onclick = onOpenLocation;

  const locBtn = document.getElementById('btn-open-location');
  if (locBtn) locBtn.onclick = onOpenLocation;

  const notifBtn = document.getElementById('btn-open-notifications');
  if (notifBtn) notifBtn.onclick = onOpenNotifications;

  const searchBtn = document.getElementById('btn-toggle-search');
  if (searchBtn) {
    searchBtn.onclick = () => {
      store.searchOpen = !store.searchOpen;
      if (!store.searchOpen) store.feedSearch = '';
      onRefresh();
    };
  }

  const searchInput = document.getElementById('feed-search-input');
  if (searchInput) {
    searchInput.oninput = (e) => {
      store.feedSearch = e.target.value;
      onRefresh();
      const restored = document.getElementById('feed-search-input');
      if (restored) {
        restored.focus();
        restored.setSelectionRange(restored.value.length, restored.value.length);
      }
    };
  }

  document.querySelectorAll('[data-respond-id]').forEach((btn) => {
    btn.onclick = () => onOpenRespond(btn.dataset.respondId);
  });

  document.querySelectorAll('[data-open-chat]').forEach((btn) => {
    btn.onclick = () => onOpenChat(btn.dataset.openChat);
  });

  document.querySelectorAll('[data-open-mystuff]').forEach((btn) => {
    btn.onclick = () => onNavigateTab('mystuff');
  });
}
