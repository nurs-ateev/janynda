import { getApiBase, isNativeApp, setApiBase } from '../api.js';
import { icons } from '../icons.js';
import { esc, store } from '../state.js';

export function renderOnboarding({ onComplete, onSelectDemoUser }) {
  const step = store.onboardingStep;
  const communities = store.communities;

  if (step === 1) {
    return `
      <div class="screen-body" style="justify-content: center; padding-bottom: 36px; gap: 20px;">
        <div style="display:flex; flex-direction:column; align-items:center; text-align:center; gap: 14px;">
          <div class="location-icon-badge" style="width:64px; height:64px; border-radius:20px;">
            ${icons.homeLeaf}
          </div>
          <div style="font-size:13px; font-weight:700; letter-spacing:0.08em; color:var(--text-sage);">JANYNDA</div>
          <h1 style="margin:0; font-size:26px; line-height:1.25;">Соседи рядом готовы выручить бесплатно</h1>
          <p class="subtle-note" style="margin:0; font-size:15px;">
            Просить о небольшой помощи — нормально, а помогать соседу — ценно. Никаких цен, комиссий и рекламы.
          </p>
        </div>

        <div class="card" style="gap:12px;">
          <div style="font-weight:700; font-size:15px;">О чём обычно просят в JANYNDA:</div>
          <div class="pills-row" style="flex-wrap:wrap;">
            <span class="pill pill--amber">Одолжить стремянку на час</span>
            <span class="pill pill--sage">Полить цветы на выходных</span>
            <span class="pill">Помочь занести коляску</span>
          </div>
        </div>

        <button class="btn btn--primary" id="btn-onboard-next">Начать</button>

        ${isNativeApp() && communities.length === 0 ? `
          <form class="card" id="onboard-api-form" style="gap:10px;">
            <div style="font-weight:700; font-size:14px;">Сервер JANYNDA не отвечает</div>
            <div class="subtle-note">Укажите адрес запущенного сервера (например, http://localhost:3000 в Termux или IP компьютера в Wi-Fi).</div>
            <input id="onboard-api-url" class="input" type="url" value="${esc(getApiBase())}" placeholder="http://localhost:3000" />
            <button type="submit" class="btn btn--outline btn--sm">Подключиться</button>
          </form>
        ` : ''}

        ${store.users.length ? `
          <div style="text-align:center; margin-top:4px;">
            <div class="subtle-note" style="margin-bottom:8px;">Или сразу зайти в демо от лица соседа:</div>
            <div class="pills-row" style="justify-content:center; flex-wrap:wrap;">
              ${store.users.slice(0, 3).map((u) => `
                <button class="pill" data-demo-user="${esc(u.id)}">${esc(u.name)} (${esc(u.distance_label)})</button>
              `).join('')}
            </div>
          </div>
        ` : ''}
      </div>
    `;
  }

  return `
    <div class="top-bar">
      <button class="icon-btn" id="btn-onboard-back" aria-label="Назад">${icons.back}</button>
      <div style="font-weight:700;">Ваш район</div>
      <div style="width:38px;"></div>
    </div>
    <form id="onboard-form" class="screen-body" style="padding-bottom:32px; gap:18px;">
      <div>
        <label class="field-label" for="onboard-name">Как вас зовут?</label>
        <input id="onboard-name" class="input" type="text" placeholder="Например: Айгуль" required maxlength="60" />
      </div>

      <div>
        <label class="field-label" for="onboard-community">Где вы живёте?</label>
        <select id="onboard-community" class="select">
          ${communities.map((c) => `<option value="${esc(c.id)}">${esc(c.name)} (${esc(c.city)})</option>`).join('')}
        </select>
      </div>

      <div>
        <span class="field-label">В каком радиусе показывать просьбы?</span>
        <div class="pills-row" id="radius-pills">
          <button type="button" class="pill" data-radius="300">300 м</button>
          <button type="button" class="pill pill--active" data-radius="500">500 м</button>
          <button type="button" class="pill" data-radius="1000">1 км</button>
        </div>
        <input type="hidden" id="onboard-radius" value="500" />
        <p class="subtle-note" style="margin:8px 0 0;">Точный адрес и номер квартиры в ленте не показываются.</p>
      </div>

      <div>
        <label class="field-label" for="onboard-skills">Чем вы сами можете выручить? (необязательно)</label>
        <input id="onboard-skills" class="input" type="text" placeholder="Например: есть стремянка, могу присмотреть за котом" maxlength="200" />
      </div>

      <button type="submit" class="btn btn--primary" style="margin-top:auto;">Войти в ленту соседей</button>
    </form>
  `;
}

export function bindOnboardingEvents({ onComplete, onSelectDemoUser, onRefresh, onSaveApiBase }) {
  const apiForm = document.getElementById('onboard-api-form');
  if (apiForm) {
    apiForm.onsubmit = (e) => {
      e.preventDefault();
      setApiBase(document.getElementById('onboard-api-url').value);
      if (onSaveApiBase) onSaveApiBase();
    };
  }

  const nextBtn = document.getElementById('btn-onboard-next');
  if (nextBtn) {
    nextBtn.onclick = () => {
      store.onboardingStep = 2;
      onRefresh();
    };
  }

  const backBtn = document.getElementById('btn-onboard-back');
  if (backBtn) {
    backBtn.onclick = () => {
      store.onboardingStep = 1;
      onRefresh();
    };
  }

  document.querySelectorAll('[data-demo-user]').forEach((btn) => {
    btn.onclick = () => onSelectDemoUser(btn.dataset.demoUser);
  });

  const radiusWrap = document.getElementById('radius-pills');
  if (radiusWrap) {
    radiusWrap.querySelectorAll('[data-radius]').forEach((btn) => {
      btn.onclick = () => {
        radiusWrap.querySelectorAll('.pill').forEach((p) => p.classList.remove('pill--active'));
        btn.classList.add('pill--active');
        document.getElementById('onboard-radius').value = btn.dataset.radius;
      };
    });
  }

  const form = document.getElementById('onboard-form');
  if (form) {
    form.onsubmit = (e) => {
      e.preventDefault();
      onComplete({
        name: document.getElementById('onboard-name').value,
        communityId: document.getElementById('onboard-community').value,
        radiusM: Number(document.getElementById('onboard-radius').value),
        bioSkills: document.getElementById('onboard-skills').value,
      });
    };
  }
}
