import { icons } from '../icons.js';
import { esc } from '../state.js';

let draft = {
  type: 'item',
  title: '',
  description: '',
  neededWhen: 'Сегодня',
  returnBy: 'Через 1–2 дня',
  photoDataUrl: '',
};

const ITEM_CHIPS = ['Стремянка на час', 'Перфоратор на 20 мин', 'Велосипедный насос'];
const HELP_CHIPS = ['Полить цветы', 'Донести коробки', 'Помочь с коляской'];

export function resetCreateDraft() {
  draft = {
    type: 'item',
    title: '',
    description: '',
    neededWhen: 'Сегодня',
    returnBy: 'Через 1–2 дня',
    photoDataUrl: '',
  };
}

export function renderCreateModal() {
  const isItem = draft.type === 'item';
  const chips = isItem ? ITEM_CHIPS : HELP_CHIPS;
  const timingOptions = isItem
    ? ['Сегодня', 'Через 1–2 дня', 'На выходных']
    : ['Сегодня', 'Завтра', 'На выходных'];

  return `
    <div class="modal-backdrop" id="create-backdrop">
      <form class="modal-sheet" id="create-form">
        <div class="row-between">
          <div style="width:32px;"></div>
          <h2 style="margin:0; font-size:18px;">Новая просьба</h2>
          <button type="button" class="icon-btn" id="btn-close-create" aria-label="Закрыть">${icons.close}</button>
        </div>

        <div class="segmented">
          <button type="button" class="segmented-btn ${isItem ? 'segmented-btn--active' : ''}" data-create-type="item">Одолжить вещь</button>
          <button type="button" class="segmented-btn ${!isItem ? 'segmented-btn--active' : ''}" data-create-type="assistance">Бытовая помощь</button>
        </div>

        <div>
          <label class="field-label" for="create-title">Что вам нужно?</label>
          <input id="create-title" class="input" type="text" required maxlength="120"
            placeholder="${isItem ? 'Например: перфоратор на 20 минут' : 'Например: помочь поднять коляску'}"
            value="${esc(draft.title)}" />
        </div>

        <div class="pills-row" style="flex-wrap:wrap;">
          ${chips.map((c) => `<button type="button" class="pill pill--amber" data-chip="${esc(c)}">${esc(c)}</button>`).join('')}
        </div>

        <div>
          <label class="field-label" for="create-desc">Детали (по желанию)</label>
          <textarea id="create-desc" class="textarea" maxlength="400"
            placeholder="Например: повесить полку, аккуратно верну вечером">${esc(draft.description)}</textarea>
        </div>

        <div>
          <span class="field-label">${isItem ? 'Когда вернёте?' : 'Когда актуально?'}</span>
          <div class="pills-row">
            ${timingOptions.map((opt) => {
              const active = (isItem ? draft.returnBy : draft.neededWhen) === opt;
              return `<button type="button" class="pill ${active ? 'pill--active' : ''}" data-timing="${esc(opt)}">${esc(opt)}</button>`;
            }).join('')}
          </div>
        </div>

        <label class="photo-drop" style="cursor:pointer;">
          ${icons.camera}
          <span>${draft.photoDataUrl ? 'Фото прикреплено (нажмите, чтобы заменить)' : '+ Добавить фото (необязательно)'}</span>
          <input type="file" accept="image/*" id="create-photo-input" style="display:none;" />
        </label>

        <button type="submit" class="btn btn--primary">Попросить соседей</button>
      </form>
    </div>
  `;
}

export function bindCreateEvents({ onClose, onSubmit, onRerender }) {
  document.getElementById('btn-close-create').onclick = onClose;
  document.getElementById('create-backdrop').onclick = (e) => {
    if (e.target.id === 'create-backdrop') onClose();
  };

  document.querySelectorAll('[data-create-type]').forEach((btn) => {
    btn.onclick = () => {
      draft.type = btn.dataset.createType;
      onRerender();
    };
  });

  document.querySelectorAll('[data-chip]').forEach((btn) => {
    btn.onclick = () => {
      draft.title = btn.dataset.chip;
      onRerender();
    };
  });

  document.querySelectorAll('[data-timing]').forEach((btn) => {
    btn.onclick = () => {
      if (draft.type === 'item') {
        draft.returnBy = btn.dataset.timing;
      } else {
        draft.neededWhen = btn.dataset.timing;
      }
      onRerender();
    };
  });

  document.getElementById('create-title').oninput = (e) => {
    draft.title = e.target.value;
  };
  document.getElementById('create-desc').oninput = (e) => {
    draft.description = e.target.value;
  };

  document.getElementById('create-photo-input').onchange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.length <= 280_000) {
        draft.photoDataUrl = reader.result;
      } else {
        draft.photoDataUrl = '';
      }
      onRerender();
    };
    reader.readAsDataURL(file);
  };

  document.getElementById('create-form').onsubmit = (e) => {
    e.preventDefault();
    onSubmit({
      type: draft.type,
      title: draft.title,
      description: draft.description,
      neededWhen: draft.neededWhen,
      returnBy: draft.type === 'item' ? draft.returnBy : null,
      photoDataUrl: draft.photoDataUrl || null,
    });
  };
}
