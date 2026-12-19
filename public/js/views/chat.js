import { icons } from '../icons.js';
import { esc, formatTime, statusLabel, store } from '../state.js';

export function renderChatsList() {
  const chats = store.chats;

  return `
    <div class="top-bar">
      <div style="font-weight:700; font-size:18px;">Чаты с соседями</div>
      <div class="subtle-note">${chats.length} ${chats.length === 1 ? 'диалог' : 'диалогов'}</div>
    </div>

    <div class="screen-body">
      ${chats.length === 0 ? `
        <div class="empty-state">
          <div style="font-weight:700; font-size:17px;">Пока нет переписок</div>
          <div class="subtle-note">Откликнитесь на просьбу соседа в ленте или подождите отклик на свою просьбу — чат откроется автоматически.</div>
        </div>
      ` : chats.map((c) => `
        <button class="card" style="text-align:left;" data-open-thread="${esc(c.response_id)}">
          <div class="row-between">
            <div class="author-info">
              <span class="avatar" style="background:${esc(c.peer_color)}">${esc(c.peer_name.slice(0, 1))}</span>
              <div>
                <div style="font-weight:700;">${esc(c.peer_name)} <span class="subtle-note" style="font-weight:400;">• ${esc(c.peer_distance)}</span></div>
                <div class="subtle-note" style="font-size:13px;">${esc(c.request_title)}</div>
              </div>
            </div>
            <span class="badge ${c.request_status === 'completed' || c.request_status === 'returned' ? 'badge--done' : 'badge--status'}">
              ${esc(statusLabel(c.request_status, c.request_type))}
            </span>
          </div>
          ${c.last_message ? `
            <div class="row-between">
              <span class="subtle-note" style="overflow:hidden; text-overflow:ellipsis; white-space:nowrap;">${esc(c.last_message)}</span>
              <span class="meta-time">${formatTime(c.last_message_at)}</span>
            </div>
          ` : ''}
        </button>
      `).join('')}
    </div>
  `;
}

export function renderChatThread() {
  const data = store.activeChatData;
  if (!data) {
    return `<div class="screen-body"><div class="subtle-note">Загрузка чата...</div></div>`;
  }

  const { thread, messages } = data;
  const me = store.user;
  const isAuthor = thread.author_id === me.id;
  const peerName = isAuthor ? thread.helper_name : thread.author_name;
  const peerColor = isAuthor ? thread.helper_color : thread.author_color;
  const peerDistance = isAuthor ? thread.helper_distance : thread.author_distance;
  const peerId = isAuthor ? thread.helper_id : thread.author_id;

  const isItem = thread.request_type === 'item';
  const typeBadge = isItem
    ? `<span class="badge badge--item">Вещь на время</span>`
    : `<span class="badge badge--assistance">Помощь</span>`;

  let lifecycleActions = '';
  if (thread.request_status === 'open' && isAuthor) {
    lifecycleActions = `
      <button class="btn btn--primary btn--sm" data-lifecycle="match" data-helper="${esc(thread.helper_id)}">Договорились</button>
    `;
  } else if (thread.request_status === 'matched') {
    if (isItem) {
      lifecycleActions = `
        <button class="btn btn--primary btn--sm" data-lifecycle="hand_over">Вещь передана</button>
        ${isAuthor ? `<button class="btn btn--outline btn--sm" data-lifecycle="reopen">Снова открыть</button>` : ''}
      `;
    } else {
      lifecycleActions = `
        <button class="btn btn--primary btn--sm" data-lifecycle="complete">Помощь получена</button>
        ${isAuthor ? `<button class="btn btn--outline btn--sm" data-lifecycle="reopen">Снова открыть</button>` : ''}
      `;
    }
  } else if (thread.request_status === 'handed_over') {
    lifecycleActions = `
      <button class="btn btn--primary btn--sm" data-lifecycle="complete">Вещь возвращена</button>
    `;
  } else if ((thread.request_status === 'completed' || thread.request_status === 'returned') && isAuthor && !thread.gratitude_id) {
    lifecycleActions = `
      <button class="btn btn--primary btn--sm" id="btn-chat-thank">Сказать спасибо!</button>
    `;
  }

  const quickReplies = ['Буду через 10 мин', 'Спасибо огромное!', 'Удобно у подъезда?'];

  return `
    <div class="chat-shell">
      <div class="top-bar">
        <div style="display:flex; align-items:center; gap:10px;">
          <button class="icon-btn" id="btn-chat-back" aria-label="Назад">${icons.back}</button>
          <span class="avatar" style="background:${esc(peerColor)}">${esc(peerName.slice(0, 1))}</span>
          <div>
            <div style="font-weight:700; line-height:1.2;">${esc(peerName)}</div>
            <div class="subtle-note" style="font-size:12px;">${esc(peerDistance)} от вас</div>
          </div>
        </div>
        <button class="icon-btn" id="btn-chat-report" aria-label="Пожаловаться" title="Пожаловаться или скрыть">${icons.dots}</button>
      </div>

      <div class="screen-body screen-body--chat" style="overflow:hidden;">
        <div class="chat-pinned">
          <div class="row-between" style="flex-wrap:wrap;">
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              ${typeBadge}
              <span style="font-weight:700; font-size:15px;">${esc(thread.request_title)}</span>
            </div>
            ${isItem && thread.request_return_by ? `<span class="meta-time">Вернуть: ${esc(thread.request_return_by)}</span>` : ''}
          </div>
          <div class="row-between" style="flex-wrap:wrap;">
            <span class="badge ${thread.request_status === 'completed' || thread.request_status === 'returned' ? 'badge--done' : 'badge--status'}">
              ${esc(statusLabel(thread.request_status, thread.request_type))}
            </span>
            <div style="display:flex; gap:6px; flex-wrap:wrap;">
              ${lifecycleActions}
            </div>
          </div>
        </div>

        <div class="chat-messages" id="chat-messages-scroll">
          ${messages.map((m) => {
            const out = m.sender_id === me.id;
            return `
              <div class="bubble-row ${out ? 'bubble-row--out' : 'bubble-row--in'}">
                <div class="bubble ${out ? 'bubble--out' : 'bubble--in'}">${esc(m.body)}</div>
                <span class="bubble-time">${formatTime(m.created_at)}</span>
              </div>
            `;
          }).join('')}
        </div>
      </div>

      <form class="chat-composer" id="chat-send-form">
        <div class="pills-row">
          ${quickReplies.map((q) => `<button type="button" class="pill" data-quick-reply="${esc(q)}">${esc(q)}</button>`).join('')}
        </div>
        <div class="composer-row">
          <input id="chat-input" class="composer-input" type="text" placeholder="Написать соседу..." maxlength="1000" required />
          <button type="submit" class="send-circle" aria-label="Отправить">${icons.send}</button>
        </div>
      </form>
    </div>
  `;
}

export function bindChatsListEvents({ onOpenThread }) {
  document.querySelectorAll('[data-open-thread]').forEach((btn) => {
    btn.onclick = () => onOpenThread(btn.dataset.openThread);
  });
}

export function bindChatThreadEvents({ onBack, onSendMessage, onLifecycle, onOpenGratitude, onReportUser }) {
  const scrollBox = document.getElementById('chat-messages-scroll');
  if (scrollBox) {
    scrollBox.scrollTop = scrollBox.scrollHeight;
  }

  document.getElementById('btn-chat-back').onclick = onBack;

  document.getElementById('chat-send-form').onsubmit = (e) => {
    e.preventDefault();
    const input = document.getElementById('chat-input');
    const text = input.value.trim();
    if (!text) return;
    input.value = '';
    onSendMessage(text);
  };

  document.querySelectorAll('[data-quick-reply]').forEach((btn) => {
    btn.onclick = () => onSendMessage(btn.dataset.quickReply);
  });

  document.querySelectorAll('[data-lifecycle]').forEach((btn) => {
    btn.onclick = () => onLifecycle(btn.dataset.lifecycle, btn.dataset.helper || null);
  });

  const thankBtn = document.getElementById('btn-chat-thank');
  if (thankBtn) {
    thankBtn.onclick = onOpenGratitude;
  }

  document.getElementById('btn-chat-report').onclick = onReportUser;
}
