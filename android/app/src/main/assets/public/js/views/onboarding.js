import { getApiBase, isNativeApp, setApiBase } from '../api.js';
import { icons } from '../icons.js';
import { mountMapPicker } from '../mapPicker.js';
import { requestCurrentLocation } from '../nativeBridge.js';
import { esc, store } from '../state.js';

let regDraft = {
  name: '',
  contact: '',
  password: '',
  communityId: 'comm-solnechny',
  locationLabel: 'ЖК Солнечный',
  radiusM: 500,
  lat: 43.238949,
  lng: 76.889709,
  bioSkills: '',
};

let regMapHandle = null;

export function renderOnboarding() {
  const mode = store.authMode;
  const communities = store.communities;
  const showServerBox = !store.serverConnected || (isNativeApp() && communities.length === 0);

  return `
    <div class="screen-body" style="padding-top:24px; padding-bottom:36px; gap:18px;">
      <div style="display:flex; flex-direction:column; align-items:center; text-align:center; gap:10px;">
        <div class="location-icon-badge" style="width:56px; height:56px; border-radius:18px;">
          ${icons.homeLeaf}
        </div>
        <div style="font-size:13px; font-weight:800; letter-spacing:0.08em; color:var(--text-sage);">JANYNDA</div>
        <h1 style="margin:0; font-size:23px; line-height:1.25;">Бесплатная помощь соседей рядом</h1>
      </div>

      ${showServerBox ? `
        <form class="card" id="onboard-api-form" style="gap:10px; border-color:var(--text-amber); background:#FFF9EE;">
          <div style="font-weight:700; font-size:14px; color:var(--text-amber);">Нет связи с сервером JANYNDA</div>
          <div class="subtle-note">${esc(store.serverError || 'Убедитесь, что сервер запущен в Termux (npm start), или укажите адрес сервера ниже:')}</div>
          <input id="onboard-api-url" class="input" type="url" value="${esc(getApiBase() || 'http://localhost:3000')}" placeholder="http://localhost:3000" />
          <button type="submit" class="btn btn--outline btn--sm">Проверить подключение</button>
        </form>
      ` : ''}

      <div class="segmented">
        <button type="button" class="segmented-btn ${mode === 'login' ? 'segmented-btn--active' : ''}" data-auth-mode="login">Войти</button>
        <button type="button" class="segmented-btn ${mode === 'register' ? 'segmented-btn--active' : ''}" data-auth-mode="register">Регистрация</button>
      </div>

      ${mode === 'login' ? renderLoginForm() : renderRegisterForm(communities)}
    </div>
  `;
}

function renderLoginForm() {
  return `
    <form id="login-form" class="card" style="gap:14px;">
      <div>
        <label class="field-label" for="login-contact">Телефон или email</label>
        <input id="login-contact" class="input" type="text" required placeholder="+7 700 123 45 67 или email" autocomplete="username" />
      </div>
      <div>
        <label class="field-label" for="login-password">Пароль</label>
        <input id="login-password" class="input" type="password" required placeholder="Ваш пароль" autocomplete="current-password" />
      </div>
      <button type="submit" class="btn btn--primary">Войти в аккаунт</button>
      <div class="subtle-note" style="text-align:center;">
        Тестовый аккаунт: <button type="button" id="btn-fill-demo" style="color:var(--text-sage); font-weight:700; text-decoration:underline;">Алия (aliya@janynda.app)</button>
      </div>
    </form>
  `;
}

function renderRegisterForm(communities) {
  return `
    <form id="register-form" class="card" style="gap:14px;">
      <div>
        <label class="field-label" for="reg-name">Ваше имя</label>
        <input id="reg-name" class="input" type="text" required maxlength="60" placeholder="Например: Айгуль" value="${esc(regDraft.name)}" />
      </div>

      <div>
        <label class="field-label" for="reg-contact">Телефон или email</label>
        <input id="reg-contact" class="input" type="text" required maxlength="120" placeholder="+7 700 123 45 67 или email" value="${esc(regDraft.contact)}" />
      </div>

      <div>
        <label class="field-label" for="reg-password">Пароль (минимум 6 символов)</label>
        <input id="reg-password" class="input" type="password" required minlength="6" maxlength="100" placeholder="Придумайте пароль" value="${esc(regDraft.password)}" />
      </div>

      <div>
        <div class="row-between" style="margin-bottom:8px;">
          <span class="field-label" style="margin:0;">Покажите на карте, где вы живёте</span>
          <button type="button" class="btn btn--soft btn--sm" id="btn-reg-gps">${icons.pin} По GPS</button>
        </div>
        <div id="reg-map" class="map-box"></div>
        <p class="subtle-note" style="margin:6px 0 0; font-size:12px;">
          Нажмите на карту или перетащите метку. Соседи увидят только примерное расстояние (без точного адреса).
        </p>
      </div>

      ${communities.length ? `
        <div>
          <label class="field-label" for="reg-community">Ближайший район / ЖК</label>
          <select id="reg-community" class="select">
            ${communities.map((c) => `
              <option value="${esc(c.id)}" ${c.id === regDraft.communityId ? 'selected' : ''}>${esc(c.name)} (${esc(c.city)})</option>
            `).join('')}
          </select>
        </div>
      ` : ''}

      <div>
        <label class="field-label" for="reg-location-label">Название двора или улицы</label>
        <input id="reg-location-label" class="input" type="text" maxlength="80" placeholder="Например: ЖК Солнечный или ул. Абая" value="${esc(regDraft.locationLabel)}" />
      </div>

      <div>
        <span class="field-label">Радиус уведомлений и ленты</span>
        <div class="pills-row" id="reg-radius-pills">
          ${[300, 500, 1000, 3000].map((r) => `
            <button type="button" class="pill ${regDraft.radiusM === r ? 'pill--active' : ''}" data-reg-radius="${r}">
              ${r >= 1000 ? `${r / 1000} км` : `${r} м`}
            </button>
          `).join('')}
        </div>
      </div>

      <div>
        <label class="field-label" for="reg-skills">Чем можете выручить? (необязательно)</label>
        <input id="reg-skills" class="input" type="text" maxlength="200" placeholder="Есть стремянка, могу полить цветы" value="${esc(regDraft.bioSkills)}" />
      </div>

      <button type="submit" class="btn btn--primary">Создать аккаунт и войти</button>
    </form>
  `;
}

export function bindOnboardingEvents({ onLogin, onRegister, onRefresh, onSaveApiBase, onNotify }) {
  const apiForm = document.getElementById('onboard-api-form');
  if (apiForm) {
    apiForm.onsubmit = (e) => {
      e.preventDefault();
      setApiBase(document.getElementById('onboard-api-url').value);
      onSaveApiBase();
    };
  }

  document.querySelectorAll('[data-auth-mode]').forEach((btn) => {
    btn.onclick = () => {
      if (regMapHandle) {
        regMapHandle.destroy();
        regMapHandle = null;
      }
      store.authMode = btn.dataset.authMode;
      onRefresh();
    };
  });

  if (store.authMode === 'login') {
    const fillBtn = document.getElementById('btn-fill-demo');
    if (fillBtn) {
      fillBtn.onclick = () => {
        document.getElementById('login-contact').value = 'aliya@janynda.app';
        document.getElementById('login-password').value = 'janynda123';
      };
    }

    document.getElementById('login-form').onsubmit = (e) => {
      e.preventDefault();
      onLogin({
        contact: document.getElementById('login-contact').value,
        password: document.getElementById('login-password').value,
      });
    };
    return;
  }

  const mapEl = document.getElementById('reg-map');
  if (mapEl) {
    regMapHandle = mountMapPicker(mapEl, {
      lat: regDraft.lat,
      lng: regDraft.lng,
      radiusM: regDraft.radiusM,
      onChange: ({ lat, lng }) => {
        regDraft.lat = lat;
        regDraft.lng = lng;
      },
    });
  }

  document.getElementById('btn-reg-gps').onclick = async () => {
    try {
      const coords = await requestCurrentLocation();
      regDraft.lat = coords.lat;
      regDraft.lng = coords.lng;
      regMapHandle?.update({ lat: coords.lat, lng: coords.lng, radiusM: regDraft.radiusM });
      onNotify('Местоположение определено!');
    } catch (err) {
      onNotify(err.message);
    }
  };

  const commSelect = document.getElementById('reg-community');
  if (commSelect) {
    commSelect.onchange = () => {
      regDraft.communityId = commSelect.value;
      const comm = store.communities.find((c) => c.id === commSelect.value);
      if (comm) {
        regDraft.lat = comm.center_lat;
        regDraft.lng = comm.center_lng;
        regDraft.locationLabel = comm.name;
        document.getElementById('reg-location-label').value = comm.name;
        regMapHandle?.update({ lat: comm.center_lat, lng: comm.center_lng, radiusM: regDraft.radiusM });
      }
    };
  }

  const radiusWrap = document.getElementById('reg-radius-pills');
  radiusWrap.querySelectorAll('[data-reg-radius]').forEach((btn) => {
    btn.onclick = () => {
      regDraft.radiusM = Number(btn.dataset.regRadius);
      radiusWrap.querySelectorAll('.pill').forEach((p) => p.classList.remove('pill--active'));
      btn.classList.add('pill--active');
      regMapHandle?.update({ lat: regDraft.lat, lng: regDraft.lng, radiusM: regDraft.radiusM });
    };
  });

  document.getElementById('reg-name').oninput = (e) => { regDraft.name = e.target.value; };
  document.getElementById('reg-contact').oninput = (e) => { regDraft.contact = e.target.value; };
  document.getElementById('reg-password').oninput = (e) => { regDraft.password = e.target.value; };
  document.getElementById('reg-location-label').oninput = (e) => { regDraft.locationLabel = e.target.value; };
  document.getElementById('reg-skills').oninput = (e) => { regDraft.bioSkills = e.target.value; };

  document.getElementById('register-form').onsubmit = (e) => {
    e.preventDefault();
    onRegister({
      name: regDraft.name,
      contact: regDraft.contact,
      password: regDraft.password,
      communityId: regDraft.communityId,
      locationLabel: regDraft.locationLabel,
      radiusM: regDraft.radiusM,
      lat: regDraft.lat,
      lng: regDraft.lng,
      bioSkills: regDraft.bioSkills,
    });
  };
}
