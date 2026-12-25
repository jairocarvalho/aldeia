export const migrations = `
CREATE TABLE IF NOT EXISTS rules (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1,
  bazaar_type TEXT NOT NULL,
  match_pattern TEXT NOT NULL,
  use_regex INTEGER NOT NULL DEFAULT 0,
  max_total_price REAL,
  max_unit_price REAL,
  unit TEXT NOT NULL DEFAULT 'per_total',
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS current_matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  rule_id INTEGER NOT NULL,
  listing_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  seller TEXT NOT NULL,
  total_price REAL NOT NULL,
  per_unit_text TEXT,
  compared_price REAL NOT NULL,
  limit_price REAL NOT NULL,
  limit_label TEXT NOT NULL,
  ends_in TEXT NOT NULL,
  url TEXT NOT NULL,
  rule_name TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE(rule_id, listing_id)
);

CREATE TABLE IF NOT EXISTS alerted_listings (
  rule_id INTEGER NOT NULL,
  listing_id INTEGER NOT NULL,
  price_at_alert REAL NOT NULL,
  alerted_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (rule_id, listing_id)
);

CREATE TABLE IF NOT EXISTS poll_status (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  last_poll_at TEXT,
  next_poll_at TEXT,
  last_error TEXT,
  last_duration_ms INTEGER,
  current_interval_ms INTEGER,
  content_hash TEXT,
  last_match_count INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS enemy_members (
  name TEXT PRIMARY KEY,
  rank TEXT NOT NULL,
  title TEXT,
  vocation TEXT NOT NULL,
  world TEXT NOT NULL,
  level INTEGER NOT NULL,
  previous_level INTEGER,
  online INTEGER NOT NULL DEFAULT 0,
  hunting INTEGER NOT NULL DEFAULT 0,
  gained_today INTEGER,
  leveled_up_at TEXT,
  profile_url TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
`;

export const DEFAULT_SETTINGS: Record<string, string> = {
  soundEnabled: "true",
  desktopNotifyEnabled: "true",
  pollIntervalSeconds: "75",
  jitterSeconds: "15",
  enemyGuildName: "Exercito Vermelho",
  enemyGuildName2: "El Bravos",
  enemyGuildName3: "Nofear",
  onlyEnemyList: "true",
  scanEnabled: "true",
  serverScanEnabled: "true",
  scanMinConfidence: "0",
  logHuntingEnabled: "false",
  scanPollIntervalSeconds: "37",
  scanJitterSeconds: "8",
};

export const MIN_SCAN_POLL_INTERVAL_SECONDS = 20;

export const LEVEL_UP_BADGE_MS = 12 * 60 * 60 * 1000;
export const HUNTING_BADGE_MS = 10 * 60 * 1000;