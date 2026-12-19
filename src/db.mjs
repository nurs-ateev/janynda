import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { hashPassword } from './services/auth.mjs';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS communities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  city TEXT NOT NULL,
  default_radius_m INTEGER NOT NULL DEFAULT 500,
  center_lat REAL NOT NULL DEFAULT 43.238949,
  center_lng REAL NOT NULL DEFAULT 76.889709,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  contact TEXT UNIQUE,
  password_hash TEXT,
  avatar_color TEXT NOT NULL,
  community_id TEXT NOT NULL REFERENCES communities(id),
  radius_m INTEGER NOT NULL DEFAULT 500,
  lat REAL,
  lng REAL,
  location_label TEXT NOT NULL DEFAULT '',
  distance_label TEXT NOT NULL DEFAULT '~250 м',
  bio_skills TEXT NOT NULL DEFAULT '',
  helped_count INTEGER NOT NULL DEFAULT 0,
  lent_count INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS requests (
  id TEXT PRIMARY KEY,
  author_id TEXT NOT NULL REFERENCES users(id),
  community_id TEXT NOT NULL REFERENCES communities(id),
  type TEXT NOT NULL CHECK (type IN ('item', 'assistance')),
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  photo_data_url TEXT,
  needed_when TEXT NOT NULL DEFAULT 'Сегодня',
  return_by TEXT,
  lat REAL,
  lng REAL,
  status TEXT NOT NULL DEFAULT 'open'
    CHECK (status IN ('open', 'matched', 'handed_over', 'returned', 'completed', 'cancelled')),
  matched_helper_id TEXT REFERENCES users(id),
  handed_over_at TEXT,
  completed_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS responses (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES requests(id),
  helper_id TEXT NOT NULL REFERENCES users(id),
  initial_message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'accepted', 'closed')),
  created_at TEXT NOT NULL,
  UNIQUE(request_id, helper_id)
);

CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY,
  response_id TEXT NOT NULL REFERENCES responses(id),
  sender_id TEXT NOT NULL REFERENCES users(id),
  body TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS gratitudes (
  id TEXT PRIMARY KEY,
  request_id TEXT NOT NULL REFERENCES requests(id) UNIQUE,
  from_user_id TEXT NOT NULL REFERENCES users(id),
  to_user_id TEXT NOT NULL REFERENCES users(id),
  tag TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  entity_id TEXT,
  is_read INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS safety_reports (
  id TEXT PRIMARY KEY,
  reporter_id TEXT NOT NULL REFERENCES users(id),
  target_user_id TEXT NOT NULL REFERENCES users(id),
  request_id TEXT,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS analytics_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id TEXT NOT NULL,
  community_id TEXT NOT NULL,
  event_type TEXT NOT NULL,
  entity_id TEXT,
  meta_json TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_requests_community_status ON requests(community_id, status, created_at);
CREATE INDEX IF NOT EXISTS idx_responses_request ON responses(request_id);
CREATE INDEX IF NOT EXISTS idx_messages_response ON messages(response_id, created_at);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications(user_id, is_read, created_at);
CREATE INDEX IF NOT EXISTS idx_analytics_community ON analytics_events(community_id, event_type, created_at);
`;

function ensureColumn(db, table, column, definition) {
  const cols = db.prepare(`PRAGMA table_info(${table})`).all();
  if (!cols.some((c) => c.name === column)) {
    db.exec(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
  }
}

function migrateExistingDb(db) {
  ensureColumn(db, 'communities', 'center_lat', 'REAL NOT NULL DEFAULT 43.238949');
  ensureColumn(db, 'communities', 'center_lng', 'REAL NOT NULL DEFAULT 76.889709');
  ensureColumn(db, 'users', 'contact', 'TEXT');
  ensureColumn(db, 'users', 'password_hash', 'TEXT');
  ensureColumn(db, 'users', 'lat', 'REAL');
  ensureColumn(db, 'users', 'lng', 'REAL');
  ensureColumn(db, 'users', 'location_label', "TEXT NOT NULL DEFAULT ''");
  ensureColumn(db, 'requests', 'lat', 'REAL');
  ensureColumn(db, 'requests', 'lng', 'REAL');
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS idx_users_contact ON users(contact) WHERE contact IS NOT NULL');

  // Backfill coordinates & demo credentials on seeded users if upgrading an older DB.
  const demoUpdates = [
    ['user-aliya', 'aliya@janynda.app', 43.2403, 76.8912, 'ЖК Солнечный'],
    ['user-timur', 'timur@janynda.app', 43.2371, 76.8868, 'ЖК Солнечный'],
    ['user-marat', 'marat@janynda.app', 43.2397, 76.8884, 'ЖК Солнечный'],
  ];
  const defaultPw = hashPassword('janynda123');
  for (const [id, contact, lat, lng, label] of demoUpdates) {
    db.prepare(`
      UPDATE users
      SET contact = COALESCE(contact, ?),
          password_hash = COALESCE(password_hash, ?),
          lat = COALESCE(lat, ?),
          lng = COALESCE(lng, ?),
          location_label = CASE WHEN location_label = '' THEN ? ELSE location_label END
      WHERE id = ?
    `).run(contact, defaultPw, lat, lng, label, id);
  }
  db.prepare(`
    UPDATE requests
    SET lat = COALESCE(lat, (SELECT lat FROM users WHERE users.id = requests.author_id)),
        lng = COALESCE(lng, (SELECT lng FROM users WHERE users.id = requests.author_id))
  `).run();
}

/** Open SQLite database, initialize schema, and seed demo community data if empty. */
export function openDatabase(dbPath) {
  if (dbPath !== ':memory:') {
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  }
  const db = new DatabaseSync(dbPath);
  db.exec('PRAGMA foreign_keys = ON;');
  if (dbPath !== ':memory:') {
    db.exec('PRAGMA journal_mode = WAL;');
  }
  db.exec(SCHEMA_SQL);
  migrateExistingDb(db);
  seedDatabase(db);
  return db;
}

/** Populate initial neighbor community data so the MVP feels alive on first launch. */
function seedDatabase(db) {
  const existing = db.prepare('SELECT COUNT(*) AS cnt FROM communities').get();
  if (existing.cnt > 0) {
    return;
  }

  const now = new Date().toISOString();
  const earlier = (minsAgo) => new Date(Date.now() - minsAgo * 60_000).toISOString();

  const insertComm = db.prepare(
    'INSERT INTO communities (id, name, city, default_radius_m, center_lat, center_lng, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)'
  );
  insertComm.run('comm-solnechny', 'ЖК Солнечный', 'Алматы', 500, 43.238949, 76.889709, now);
  insertComm.run('comm-arman', 'ЖК Арман', 'Алматы', 500, 43.218, 76.9285, now);
  insertComm.run('comm-center', 'Тихий центр', 'Алматы', 1000, 43.2565, 76.942, now);

  const demoPass = hashPassword('janynda123');
  const insertUser = db.prepare(`
    INSERT INTO users (
      id, name, contact, password_hash, avatar_color, community_id,
      radius_m, lat, lng, location_label, distance_label, bio_skills, helped_count, lent_count, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertUser.run('user-aliya', 'Алия', 'aliya@janynda.app', demoPass, '#D98A6C', 'comm-solnechny', 500, 43.2403, 76.8912, 'ЖК Солнечный', '~200 м', 'Есть отпариватель и набор отверток', 5, 3, earlier(1800));
  insertUser.run('user-timur', 'Тимур', 'timur@janynda.app', demoPass, '#6C9BD2', 'comm-solnechny', 500, 43.2371, 76.8868, 'ЖК Солнечный', '~350 м', 'Могу помочь с техникой или тяжестями', 2, 1, earlier(1200));
  insertUser.run('user-marat', 'Марат', 'marat@janynda.app', demoPass, '#5A9E7D', 'comm-solnechny', 500, 43.2397, 76.8884, 'ЖК Солнечный', '~150 м', 'Есть стремянка и перфоратор, люблю котов', 4, 4, earlier(900));

  const insertRequest = db.prepare(`
    INSERT INTO requests (
      id, author_id, community_id, type, title, description, needed_when, return_by,
      lat, lng, status, matched_helper_id, completed_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertRequest.run(
    'req-ladder', 'user-aliya', 'comm-solnechny', 'item',
    'Нужна стремянка', 'Поменять лампочку в прихожей', 'На 2 часа', 'Сегодня вечером',
    43.2403, 76.8912, 'open', null, null, earlier(45)
  );
  insertRequest.run(
    'req-stroller', 'user-timur', 'comm-solnechny', 'assistance',
    'Помочь с коляской', 'Лифт не работает, нужно поднять на 3 этаж', 'Сегодня', null,
    43.2371, 76.8868, 'open', null, null, earlier(90)
  );
  insertRequest.run(
    'req-flowers', 'user-marat', 'comm-solnechny', 'assistance',
    'Полить цветы на выходных', 'Уезжаем на 2 дня, 4 горшка на подоконнике', 'На выходных', null,
    43.2397, 76.8884, 'open', null, null, earlier(160)
  );
  insertRequest.run(
    'req-pump-done', 'user-aliya', 'comm-solnechny', 'item',
    'Велосипедный насос на 10 минут', 'Подкачать колесо детской коляски перед прогулкой', 'Вчера', 'Через час',
    43.2403, 76.8912, 'returned', 'user-marat', earlier(600), earlier(720)
  );

  const insertResponse = db.prepare(`
    INSERT INTO responses (id, request_id, helper_id, initial_message, status, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  insertResponse.run('resp-seed-1', 'req-pump-done', 'user-marat', 'Насос есть дома, вынесу к подъезду!', 'accepted', earlier(700));

  const insertMsg = db.prepare(`
    INSERT INTO messages (id, response_id, sender_id, body, created_at)
    VALUES (?, ?, ?, ?, ?)
  `);
  insertMsg.run('msg-seed-1', 'resp-seed-1', 'user-marat', 'Насос есть дома, вынесу к подъезду!', earlier(700));
  insertMsg.run('msg-seed-2', 'resp-seed-1', 'user-aliya', 'Спасибо огромное! Уже спускаюсь.', earlier(690));

  db.prepare(`
    INSERT INTO gratitudes (id, request_id, from_user_id, to_user_id, tag, note, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run('grat-seed-1', 'req-pump-done', 'user-aliya', 'user-marat', 'Очень выручил!', 'Быстро помог перед прогулкой', earlier(595));

  const insertEvent = db.prepare(`
    INSERT INTO analytics_events (user_id, community_id, event_type, entity_id, meta_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `);
  const seedEvents = [
    ['user-aliya', 'comm-solnechny', 'request_created', 'req-pump-done', { type: 'item' }, earlier(720)],
    ['user-marat', 'comm-solnechny', 'response_created', 'resp-seed-1', null, earlier(700)],
    ['user-marat', 'comm-solnechny', 'message_sent', 'resp-seed-1', null, earlier(700)],
    ['user-aliya', 'comm-solnechny', 'message_sent', 'resp-seed-1', null, earlier(690)],
    ['user-aliya', 'comm-solnechny', 'request_fulfilled', 'req-pump-done', { type: 'item' }, earlier(600)],
    ['user-aliya', 'comm-solnechny', 'gratitude_sent', 'grat-seed-1', null, earlier(595)],
    ['user-aliya', 'comm-solnechny', 'request_created', 'req-ladder', { type: 'item' }, earlier(45)],
    ['user-timur', 'comm-solnechny', 'request_created', 'req-stroller', { type: 'assistance' }, earlier(90)],
    ['user-marat', 'comm-solnechny', 'request_created', 'req-flowers', { type: 'assistance' }, earlier(160)],
  ];
  for (const [uid, cid, etype, eid, meta, ts] of seedEvents) {
    insertEvent.run(uid, cid, etype, eid, meta ? JSON.stringify(meta) : null, ts);
  }
}
