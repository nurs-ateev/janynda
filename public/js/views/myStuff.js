import { esc, statusLabel, store } from '../state.js';

export function renderMyStuff() {
  const subTab = store.myStuffTab;
  const list = subTab === 'my_requests' ? store.myRequests : store.myHelps;

  return `
    <div class="top-bar">
      <div style="font-weight:700; font-size:18px;">Мои дела</div>
    </div>

    <div class="screen-body">
      <div class="segmented">
        <button class="segmented-btn ${subTab === 'my_requests' ? 'segmented-btn--active' : ''}" data-mystuff-tab="my_requests">Я прошу (${store.myRequests.length})</button>
        <button class="segmented-btn ${subTab === 'my_helps' ? 'segmented-btn--active' : ''}" data-mystuff-tab="my_helps">Я помогаю (${store.myHelps.length})</button>
      </div>

      ${list.length === 0 ? `
        <div class="empty-state">
          <div style="font-weight:700;">Пока пусто</div>
          <div class="subtle-note">${subTab === 'my_requests' ? 'Здесь появятся ваши просьбы и отклики соседей.' : 'Откликнитесь на любую просьбу в ленте «Рядом».'}</div>
        </div>
      ` : `<div class="cards-grid">${list.map((r) => renderMyItemCard(r, subTab)).join('')}</div>`}
    </div>
  `;
}

function renderMyItemCard(r, subTab) {
  const isDone = r.status === 'completed' || r.status === 'returned';
  const typeBadge = r.type === 'item'
    ? `<span class="badge badge--item">Вещь</span>`
    : `<span class="badge badge--assistance">Помощь</span>`;

  let footer = '';
  if (subTab === 'my_requests') {
    const canCancel = r.status === 'open' || r.status === 'matched';
    footer = `
      <div class="row-between" style="flex-wrap:wrap;">
        <span class="subtle-note">Откликов: <b>${r.response_count}</b>${r.matched_helper_name ? ` · Помогает ${esc(r.matched_helper_name)}` : ''}</span>
        <div style="display:flex; gap:8px;">
          ${r.response_count > 0 ? `<button class="btn btn--soft btn--sm" data-goto-chats="1">В чаты</button>` : ''}
          ${isDone && !r.gratitude_id ? `<button class="btn btn--primary btn--sm" data-thank-req="${esc(r.id)}">Спасибо!</button>` : ''}
          ${canCancel ? `<button class="btn btn--outline btn--sm" data-cancel-req="${esc(r.id)}">Отменить</button>` : ''}
        </div>
      </div>
    `;
  } else {
    footer = `
      <div class="row-between">
        <span class="subtle-note">Сосед: <b>${esc(r.author_name)}</b> (${esc(r.author_distance)})</span>
        ${r.viewer_response_id ? `<button class="btn btn--soft btn--sm" data-open-thread="${esc(r.viewer_response_id)}">Открыть чат</button>` : ''}
      </div>
    `;
  }

  return `
    <article class="card">
      <div class="card-top">
        <div style="display:flex; gap:6px; align-items:center;">
          ${typeBadge}
          <span class="badge ${isDone ? 'badge--done' : 'badge--status'}">${esc(statusLabel(r.status, r.type))}</span>
        </div>
        <span class="meta-time">${esc(r.needed_when)}</span>
      </div>
      <h3 class="card-title" style="font-size:17px;">${esc(r.title)}</h3>
      ${r.description ? `<p class="card-desc">${esc(r.description)}</p>` : ''}
      ${footer}
    </article>
  `;
}

export function bindMyStuffEvents({ onSwitchSubTab, onOpenThread, onGotoChats, onCancelRequest, onOpenGratitude }) {
  document.querySelectorAll('[data-mystuff-tab]').forEach((btn) => {
    btn.onclick = () => onSwitchSubTab(btn.dataset.mystuffTab);
  });
  document.querySelectorAll('[data-open-thread]').forEach((btn) => {
    btn.onclick = () => onOpenThread(btn.dataset.openThread);
  });
  document.querySelectorAll('[data-goto-chats]').forEach((btn) => {
    btn.onclick = onGotoChats;
  });
  document.querySelectorAll('[data-cancel-req]').forEach((btn) => {
    btn.onclick = () => onCancelRequest(btn.dataset.cancelReq);
  });
  document.querySelectorAll('[data-thank-req]').forEach((btn) => {
    btn.onclick = () => onOpenGratitude(btn.dataset.thankReq);
  });
}
