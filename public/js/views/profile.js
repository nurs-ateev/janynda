import { getApiBase, isNativeApp, setApiBase } from '../api.js';
import { icons } from '../icons.js';
import { esc, store } from '../state.js';

export function renderProfile() {
  const u = store.user;
  const m = store.metrics;
  const radiusLabel = u.radius_m >= 1000 ? `${u.radius_m / 1000} км` : `${u.radius_m} м`;
  const place = u.location_label || 'Мой район';

  return `
    <div class="top-bar">
      <div style="font-weight:700; font-size:18px;">Профиль</div>
    </div>

    <div class="screen-body">
      <div class="card">
        <div style="display:flex; align-items:center; gap:14px;">
          <span class="avatar avatar--lg" style="background:${esc(u.avatar_color)}">${esc(u.name.slice(0, 1))}</span>
          <div style="min-width:0;">
            <div style="font-size:19px; font-weight:800;">${esc(u.name)}</div>
            <div class="subtle-note" style="overflow:hidden; text-overflow:ellipsis;">${esc(u.contact || 'сосед')}</div>
          </div>
        </div>
        ${u.bio_skills ? `<div class="subtle-note" style="color:var(--text-primary);">${esc(u.bio_skills)}</div>` : ''}
        <div class="metrics-grid">
          <div class="metric-box">
            <div class="metric-val">${u.helped_count}</div>
            <div class="metric-lbl">Помог(ла) соседям</div>
          </div>
          <div class="metric-box">
            <div class="metric-val">${u.lent_count}</div>
            <div class="metric-lbl">Одолжил(а) вещей</div>
          </div>
        </div>
      </div>

      <div class="card">
        <div class="row-between">
          <div>
            <div style="font-weight:700;">Моё место на карте</div>
            <div class="subtle-note">${esc(place)} · радиус ${radiusLabel}</div>
          </div>
          <button type="button" class="btn btn--soft btn--sm" id="btn-profile-map">${icons.pin} Настроить</button>
        </div>
      </div>

      <form class="card" id="profile-bio-form">
        <div style="font-weight:700;">Чем могу выручить соседей</div>
        <input id="prof-skills" class="input" type="text" placeholder="Например: есть стремянка, присмотрю за котом" value="${esc(u.bio_skills)}" maxlength="200" />
        <button type="submit" class="btn btn--soft">Сохранить</button>
      </form>

      ${m ? `
        <div class="card">
          <div class="row-between">
            <div style="font-weight:700;">Пульс сообщества</div>
            <span class="badge badge--assistance">100% бесплатно</span>
          </div>
          <div class="metrics-grid">
            <div class="metric-box">
              <div class="metric-val">${m.activeMembers}</div>
              <div class="metric-lbl">Активных соседей</div>
            </div>
            <div class="metric-box">
              <div class="metric-val">${m.requestsPublished.total}</div>
              <div class="metric-lbl">Опубликовано просьб</div>
            </div>
            <div class="metric-box">
              <div class="metric-val">${m.responseRatePct}%</div>
              <div class="metric-lbl">Просьб с откликами</div>
            </div>
            <div class="metric-box">
              <div class="metric-val">${m.fulfilledRequests}</div>
              <div class="metric-lbl">Успешно выполнено</div>
            </div>
            <div class="metric-box">
              <div class="metric-val">${m.repeatUsagePct}%</div>
              <div class="metric-lbl">Повторное участие</div>
            </div>
            <div class="metric-box">
              <div class="metric-val">${m.engagement.totalInteractions}</div>
              <div class="metric-lbl">Откликов, чатов и спасибо</div>
            </div>
          </div>
        </div>
      ` : ''}

      ${isNativeApp() ? `
        <form class="card" id="native-api-form">
          <div style="font-weight:700;">Подключение к серверу (Android / iOS)</div>
          <div class="subtle-note">Для реального телефона укажите http://localhost:3000 (Termux) или IP компьютера в Wi-Fi.</div>
          <input id="native-api-url" class="input" type="url" placeholder="http://localhost:3000" value="${esc(getApiBase())}" />
          <button type="submit" class="btn btn--outline btn--sm" style="align-self:flex-start;">Сохранить адрес сервера</button>
        </form>
      ` : ''}

      <button type="button" class="btn btn--outline" id="btn-logout" style="color:var(--text-danger);">Выйти из аккаунта</button>

      <div class="subtle-note" style="text-align:center; padding:4px 8px;">
        JANYNDA — некоммерческая соседская взаимопомощь. Без оплат, подписок, комиссий и рекламы.
      </div>
    </div>
  `;
}

export function bindProfileEvents({ onUpdateSkills, onOpenLocationModal, onLogout, onSaveApiBase }) {
  document.getElementById('btn-profile-map').onclick = onOpenLocationModal;

  document.getElementById('profile-bio-form').onsubmit = (e) => {
    e.preventDefault();
    onUpdateSkills(document.getElementById('prof-skills').value);
  };

  document.getElementById('btn-logout').onclick = onLogout;

  const nativeApiForm = document.getElementById('native-api-form');
  if (nativeApiForm) {
    nativeApiForm.onsubmit = (e) => {
      e.preventDefault();
      const val = document.getElementById('native-api-url').value;
      setApiBase(val);
      onSaveApiBase(val);
    };
  }
}
