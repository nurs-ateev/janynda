import crypto from 'node:crypto';
import { AppError, createId, requireText } from '../utils/http.mjs';
import { recordEvent } from './metrics.mjs';

const AVATAR_PALETTE = ['#2E7D5B', '#D98A6C', '#6C9BD2', '#9A6FB0', '#C48A3A'];

export function hashPassword(password, existingSalt = null) {
  const salt = existingSalt || crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPassword(password, storedHash) {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, expectedHex] = storedHash.split(':');
  const actualBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (actualBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(actualBuf, expectedBuf);
}

/** Normalize phone number or email address for consistent login lookup. */
export function normalizeContact(raw) {
  const text = requireText(raw, 'Телефон или email', 120);
  if (text.includes('@')) {
    const email = text.toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AppError('Введите корректный email или номер телефона', 400);
    }
    return email;
  }
  const phone = text.replace(/[\s\-()]/g, '');
  if (!/^\+?\d{10,15}$/.test(phone)) {
    throw new AppError('Введите корректный номер телефона (например, +77001234567) или email', 400);
  }
  return phone.startsWith('+') ? phone : `+${phone}`;
}

/** Strip sensitive fields before returning user data to the client. */
export function sanitizeSelfUser(user) {
  if (!user) return null;
  const { password_hash: _pw, ...safe } = user;
  return safe;
}

export function createSession(db, userId) {
  const token = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token, user_id, created_at) VALUES (?, ?, ?)').run(
    token,
    userId,
    new Date().toISOString()
  );
  return token;
}

export function getUserByToken(db, token) {
  if (!token) return null;
  const row = db.prepare(`
    SELECT u.*
    FROM sessions s
    JOIN users u ON u.id = s.user_id
    WHERE s.token = ?
  `).get(token.trim());
  return row || null;
}

export function getUserFromRequest(db, req) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) return null;
  return getUserByToken(db, header.slice(7));
}

export function registerAccount(db, payload) {
  const name = requireText(payload.name, 'Имя', 60);
  const contact = normalizeContact(payload.contact);
  const password = requireText(payload.password, 'Пароль', 100);
  if (password.length < 6) {
    throw new AppError('Пароль должен содержать минимум 6 символов', 400);
  }

  const existing = db.prepare('SELECT id FROM users WHERE contact = ?').get(contact);
  if (existing) {
    throw new AppError('Аккаунт с этим телефоном или email уже существует. Войдите в него.', 409);
  }

  const communityId = payload.communityId || 'comm-solnechny';
  const comm = db.prepare('SELECT * FROM communities WHERE id = ?').get(communityId);
  if (!comm) {
    throw new AppError('Район не найден', 404);
  }

  const lat = Number.isFinite(Number(payload.lat)) ? Number(payload.lat) : comm.center_lat;
  const lng = Number.isFinite(Number(payload.lng)) ? Number(payload.lng) : comm.center_lng;
  const radiusM = [300, 500, 1000, 3000].includes(Number(payload.radiusM))
    ? Number(payload.radiusM)
    : 500;
  const locationLabel = typeof payload.locationLabel === 'string' && payload.locationLabel.trim()
    ? payload.locationLabel.trim().slice(0, 80)
    : comm.name;
  const bioSkills = typeof payload.bioSkills === 'string' ? payload.bioSkills.trim().slice(0, 200) : '';

  const id = createId('user');
  const now = new Date().toISOString();
  const color = AVATAR_PALETTE[Math.floor(Math.random() * AVATAR_PALETTE.length)];
  const passwordHash = hashPassword(password);

  db.prepare(`
    INSERT INTO users (
      id, name, contact, password_hash, avatar_color, community_id,
      radius_m, lat, lng, location_label, distance_label, bio_skills, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '~0 м', ?, ?)
  `).run(
    id,
    name,
    contact,
    passwordHash,
    color,
    communityId,
    radiusM,
    lat,
    lng,
    locationLabel,
    bioSkills,
    now
  );

  const token = createSession(db, id);
  recordEvent(db, { userId: id, communityId, eventType: 'session_active' });

  const created = db.prepare('SELECT * FROM users WHERE id = ?').get(id);
  return { token, user: sanitizeSelfUser(created) };
}

export function loginAccount(db, payload) {
  const contact = normalizeContact(payload.contact);
  const password = requireText(payload.password, 'Пароль', 100);

  const user = db.prepare('SELECT * FROM users WHERE contact = ?').get(contact);
  if (!user || !verifyPassword(password, user.password_hash)) {
    throw new AppError('Неверный телефон/email или пароль', 401);
  }

  const token = createSession(db, user.id);
  recordEvent(db, { userId: user.id, communityId: user.community_id, eventType: 'session_active' });
  return { token, user: sanitizeSelfUser(user) };
}

export function logoutAccount(db, token) {
  if (token) {
    db.prepare('DELETE FROM sessions WHERE token = ?').run(token);
  }
}

export function updateMemberLocationAndProfile(db, userId, payload) {
  const user = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  if (!user) throw new AppError('Пользователь не найден', 404);

  const name = typeof payload.name === 'string' && payload.name.trim()
    ? payload.name.trim().slice(0, 60)
    : user.name;
  const communityId = payload.communityId || user.community_id;
  const comm = db.prepare('SELECT * FROM communities WHERE id = ?').get(communityId);
  if (!comm) throw new AppError('Район не найден', 404);

  const radiusM = [300, 500, 1000, 3000].includes(Number(payload.radiusM))
    ? Number(payload.radiusM)
    : user.radius_m;
  const lat = Number.isFinite(Number(payload.lat)) ? Number(payload.lat) : user.lat;
  const lng = Number.isFinite(Number(payload.lng)) ? Number(payload.lng) : user.lng;
  const locationLabel = typeof payload.locationLabel === 'string' && payload.locationLabel.trim()
    ? payload.locationLabel.trim().slice(0, 80)
    : (payload.communityId && payload.communityId !== user.community_id ? comm.name : user.location_label);
  const bioSkills = typeof payload.bioSkills === 'string'
    ? payload.bioSkills.trim().slice(0, 200)
    : user.bio_skills;

  db.prepare(`
    UPDATE users
    SET name = ?, community_id = ?, radius_m = ?, lat = ?, lng = ?, location_label = ?, bio_skills = ?
    WHERE id = ?
  `).run(name, communityId, radiusM, lat, lng, locationLabel, bioSkills, userId);

  const updated = db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  return sanitizeSelfUser(updated);
}
