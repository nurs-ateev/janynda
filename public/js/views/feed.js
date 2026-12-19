import { icons } from '../icons.js';
import { esc, statusLabel, store } from '../state.js';

export function renderFeed() {
  const user = store.user;
  const community = store.communities.find((c) => c.id === user.community_id);
  const commName = community ? community.name : 'Мой район';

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
      <button class="location-pill" id="btn-switch-community" title="Сменить район в профиле">
        <span class="location-icon-badge">${icons.homeLeaf}</span>
        <span>${esc(commName)} • до ${user.radius_m} м</span>
      </button>
      <div style="display:flex; gap:4px;">
        <button class="icon-btn" id="btn-toggle-search" aria-label="Поиск">${icons.search}</button>
        <button class="icon-btn" id="btn-open-pulse" aria-label="Пульс сообщества" title="Пульс сообщества">${icons.pulse}</button>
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
          <div style="font-weight:700; font-size:17px;">В этом радиусе пока тихо</div>
          <div class="subtle-note">Будьте первым в вашем дворе — попросить небольшую помощь или вещь у соседа совсем не страшно.</div>
          <button class="btn btn--primary" style="width:auto; padding:10px 18px;" id="btn-empty-create">+ Попросить помощь</button>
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

export function bindFeedEvents({ onFilterChange, onOpenCreate, onOpenRespond, onOpenChat, onNavigateTab, onRefresh }) {
  document.querySelectorAll('[data-filter]').forEach((btn) => {
    btn.onclick = () => onFilterChange(btn.dataset.filter);
  });

  const createBtn = document.getElementById('btn-open-create');
  if (createBtn) createBtn.onclick = onOpenCreate;

  const emptyCreate = document.getElementById('btn-empty-create');
  if (emptyCreate) emptyCreate.onclick = onOpenCreate;

  const switchComm = document.getElementById('btn-switch-community');
  if (switchComm) switchComm.onclick = () => onNavigateTab('profile');

  const pulseBtn = document.getElementById('btn-open-pulse');
  if (pulseBtn) pulseBtn.onclick = () => onNavigateTab('profile');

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
