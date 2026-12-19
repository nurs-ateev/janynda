import { getApiBase, isNativeApp, setApiBase } from '../api.js';
import { esc, store } from '../state.js';

export function renderProfile() {
  const u = store.user;
  const m = store.metrics;

  return `
    <div class="top-bar">
      <div style="font-weight:700; font-size:18px;">Профиль и сообщество</div>
    </div>

    <div class="screen-body">
      <div class="card">
        <div style="display:flex; align-items:center; gap:14px;">
          <span class="avatar avatar--lg" style="background:${esc(u.avatar_color)}">${esc(u.name.slice(0, 1))}</span>
          <div>
            <div style="font-size:19px; font-weight:800;">${esc(u.name)}</div>
            <div class="subtle-note">${esc(u.distance_label)} · добрососед</div>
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

      <form class="card" id="profile-location-form">
        <div style="font-weight:700;">Мой район и радиус</div>
        <select id="prof-community" class="select">
          ${store.communities.map((c) => `
            <option value="${esc(c.id)}" ${c.id === u.community_id ? 'selected' : ''}>${esc(c.name)} (${esc(c.city)})</option>
          `).join('')}
        </select>
        <div class="pills-row" id="prof-radius-pills">
          ${[300, 500, 1000].map((r) => `
            <button type="button" class="pill ${u.radius_m === r ? 'pill--active' : ''}" data-prof-radius="${r}">${r >= 1000 ? '1 км' : `${r} м`}</button>
          `).join('')}
        </div>
        <input type="hidden" id="prof-radius" value="${u.radius_m}" />
        <input id="prof-skills" class="input" type="text" placeholder="Чем можете выручить соседей" value="${esc(u.bio_skills)}" maxlength="200" />
        <button type="submit" class="btn btn--soft">Сохранить настройки</button>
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

      <div class="card">
        <div style="font-weight:700;">Тест от лица другого соседа</div>
        <div class="subtle-note">Удобно, чтобы проверить двустороннее общение, передачу вещи и благодарность на одном устройстве.</div>
        <div class="pills-row" style="flex-wrap:wrap;">
          ${store.users.map((other) => `
            <button class="pill ${other.id === u.id ? 'pill--active' : ''}" data-switch-user="${esc(other.id)}">${esc(other.name)}</button>
          `).join('')}
        </div>
        <button class="btn btn--outline btn--sm" id="btn-new-neighbor" style="align-self:flex-start;">Создать нового соседа (онбординг)</button>
      </div>

      ${isNativeApp() ? `
        <form class="card" id="native-api-form">
          <div style="font-weight:700;">Подключение к серверу (Android / iOS)</div>
          <div class="subtle-note">Для реального телефона укажите IP вашего компьютера в Wi-Fi или домен сервера (например, http://192.168.1.50:3000).</div>
          <input id="native-api-url" class="input" type="url" placeholder="http://10.0.2.2:3000" value="${esc(getApiBase())}" />
          <button type="submit" class="btn btn--outline btn--sm" style="align-self:flex-start;">Сохранить адрес сервера</button>
        </form>
      ` : ''}

      <div class="subtle-note" style="text-align:center; padding:4px 8px;">
        JANYNDA — некоммерческая соседская взаимопомощь. Без оплат, подписок, комиссий и рекламы.
      </div>
    </div>
  `;
}

export function bindProfileEvents({ onUpdateProfile, onSwitchUser, onRestartOnboarding, onSaveApiBase }) {
  const radiusWrap = document.getElementById('prof-radius-pills');
  radiusWrap.querySelectorAll('[data-prof-radius]').forEach((btn) => {
    btn.onclick = () => {
      radiusWrap.querySelectorAll('.pill').forEach((p) => p.classList.remove('pill--active'));
      btn.classList.add('pill--active');
      document.getElementById('prof-radius').value = btn.dataset.profRadius;
    };
  });

  document.getElementById('profile-location-form').onsubmit = (e) => {
    e.preventDefault();
    onUpdateProfile({
      communityId: document.getElementById('prof-community').value,
      radiusM: Number(document.getElementById('prof-radius').value),
      bioSkills: document.getElementById('prof-skills').value,
    });
  };

  document.querySelectorAll('[data-switch-user]').forEach((btn) => {
    btn.onclick = () => onSwitchUser(btn.dataset.switchUser);
  });

  document.getElementById('btn-new-neighbor').onclick = onRestartOnboarding;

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
