-- PlotLint Press consolidated D1 schema (idempotent)

CREATE TABLE IF NOT EXISTS settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  hint       TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS admin_sessions (
  token      TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS books_catalog (
  book_id       TEXT PRIMARY KEY,
  series_slug   TEXT NOT NULL,
  series_title  TEXT,
  number        INTEGER NOT NULL,
  title         TEXT NOT NULL,
  subtitle      TEXT,
  status        TEXT NOT NULL DEFAULT 'planned',
  blurb         TEXT,
  cover_path    TEXT,
  word_count    INTEGER NOT NULL DEFAULT 0,
  scene_count   INTEGER NOT NULL DEFAULT 0,
  chapter_count INTEGER NOT NULL DEFAULT 0,
  store_links   TEXT NOT NULL DEFAULT '{}',
  artifacts     TEXT NOT NULL DEFAULT '{}',
  spoiler_guard TEXT NOT NULL DEFAULT '{}',
  updated_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_books_series_num ON books_catalog(series_slug, number);

CREATE TABLE IF NOT EXISTS posts (
  id           TEXT PRIMARY KEY,
  title        TEXT NOT NULL,
  dek          TEXT,
  category     TEXT,
  accent       TEXT,
  excerpt      TEXT,
  body_html    TEXT NOT NULL,
  read_time    TEXT,
  tags         TEXT,
  hero_caption TEXT,
  hero_image   TEXT,
  featured     INTEGER NOT NULL DEFAULT 0,
  publish_at   TEXT NOT NULL,
  status       TEXT NOT NULL DEFAULT 'published',
  source_path  TEXT,
  content_hash TEXT,
  created_at   TEXT NOT NULL,
  updated_at   TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_posts_publish ON posts(status, publish_at);
CREATE INDEX IF NOT EXISTS idx_posts_featured ON posts(featured, publish_at);

CREATE TABLE IF NOT EXISTS subscribers (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  email         TEXT NOT NULL UNIQUE,
  status        TEXT NOT NULL DEFAULT 'pending', -- pending | active | unsubscribed | bounced | complained
  tags          TEXT NOT NULL DEFAULT '[]',
  unsub_token   TEXT,
  confirm_token TEXT,
  confirmed_at  TEXT,
  ip            TEXT,
  user_agent    TEXT,
  referer       TEXT,
  created_at    TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subscribers_status ON subscribers(status);

CREATE TABLE IF NOT EXISTS newsletters (
  id            TEXT PRIMARY KEY,
  subject       TEXT NOT NULL,
  preheader     TEXT,
  body_html     TEXT NOT NULL,
  body_text     TEXT,
  target_tag    TEXT,
  send_at       TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'queued', -- draft | queued | sending | sent | canceled | dismissed
  source_path   TEXT,
  content_hash  TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  sent_at       TEXT
);
CREATE INDEX IF NOT EXISTS idx_newsletters_status_send_at ON newsletters(status, send_at);

CREATE TABLE IF NOT EXISTS sends (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  newsletter_id  TEXT NOT NULL,
  subscriber_id  INTEGER NOT NULL,
  email          TEXT NOT NULL,
  ses_message_id TEXT,
  status         TEXT NOT NULL DEFAULT 'queued', -- queued | sent | delivered | bounced | complained | failed
  attempts       INTEGER NOT NULL DEFAULT 0,
  next_retry_at  TEXT,
  sent_at        TEXT,
  error          TEXT,
  UNIQUE(newsletter_id, subscriber_id)
);
CREATE INDEX IF NOT EXISTS idx_sends_newsletter ON sends(newsletter_id);
CREATE INDEX IF NOT EXISTS idx_sends_ses_message ON sends(ses_message_id);

CREATE TABLE IF NOT EXISTS social_posts (
  id            TEXT PRIMARY KEY,
  platform      TEXT NOT NULL,                -- bluesky | x | instagram | facebook | threads
  body          TEXT NOT NULL,
  link_url      TEXT,
  media_url     TEXT,
  media_type    TEXT,                         -- image | video
  container_id  TEXT,
  post_at       TEXT NOT NULL,
  status        TEXT NOT NULL DEFAULT 'queued', -- queued | processing | posting | posted | failed | canceled | dismissed
  attempts      INTEGER NOT NULL DEFAULT 0,
  next_retry_at TEXT,
  newsletter_id TEXT,
  remote_id     TEXT,
  source_path   TEXT,
  content_hash  TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  posted_at     TEXT,
  error         TEXT
);
CREATE INDEX IF NOT EXISTS idx_social_status_post_at ON social_posts(status, post_at);

CREATE TABLE IF NOT EXISTS social_replies (
  id              TEXT PRIMARY KEY,
  platform        TEXT NOT NULL DEFAULT 'bluesky',
  cid             TEXT NOT NULL,
  reason          TEXT,
  author_did      TEXT,
  author_handle   TEXT,
  author_name     TEXT,
  author_bio      TEXT,
  text            TEXT,
  root_uri        TEXT,
  root_cid        TEXT,
  context         TEXT,
  thread          TEXT,
  answered_by_her INTEGER NOT NULL DEFAULT 0,
  received_at     TEXT,
  status          TEXT NOT NULL DEFAULT 'new', -- new | approved | posted | skipped | held | failed
  reply_text      TEXT,
  decision_note   TEXT,
  review          TEXT,
  decided_by      TEXT,
  decided_at      TEXT,
  remote_id       TEXT,
  posted_at       TEXT,
  error           TEXT,
  attempts        INTEGER NOT NULL DEFAULT 0,
  created_at      TEXT NOT NULL,
  updated_at      TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_social_replies_status ON social_replies(status, received_at);

CREATE TABLE IF NOT EXISTS announcements (
  id          TEXT PRIMARY KEY,
  eyebrow     TEXT,
  title       TEXT NOT NULL,
  body        TEXT,
  cta_label   TEXT,
  cta_url     TEXT,
  starts_at   TEXT NOT NULL,
  ends_at     TEXT,
  is_active   INTEGER NOT NULL DEFAULT 1,
  priority    INTEGER NOT NULL DEFAULT 10,
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS links (
  id          TEXT PRIMARY KEY,
  target_url  TEXT NOT NULL,
  book_id     TEXT,
  label       TEXT,
  clicks      INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS events (
  id             INTEGER PRIMARY KEY AUTOINCREMENT,
  type           TEXT NOT NULL,
  newsletter_id  TEXT,
  subscriber_id  INTEGER,
  email          TEXT,
  url            TEXT,
  ses_message_id TEXT,
  meta           TEXT,
  created_at     TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_events_type ON events(type);
CREATE INDEX IF NOT EXISTS idx_events_newsletter ON events(newsletter_id);

CREATE TABLE IF NOT EXISTS inbound_messages (
  id              TEXT PRIMARY KEY,
  message_id      TEXT,
  in_reply_to     TEXT,
  thread_key      TEXT,
  from_addr       TEXT NOT NULL,
  from_name       TEXT,
  to_addr         TEXT,
  subject         TEXT,
  body_text       TEXT,
  body_html       TEXT,
  snippet         TEXT,
  subscriber_id   INTEGER,
  spf_pass        INTEGER,
  dkim_pass       INTEGER,
  has_attachments INTEGER NOT NULL DEFAULT 0,
  r2_raw_key      TEXT,
  size_bytes      INTEGER,
  is_read         INTEGER NOT NULL DEFAULT 0,
  is_archived     INTEGER NOT NULL DEFAULT 0,
  received_at     TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS automations (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  trigger_tag TEXT NOT NULL DEFAULT '*',
  status      TEXT NOT NULL DEFAULT 'active', -- active | paused | draft
  created_at  TEXT NOT NULL,
  updated_at  TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS automation_steps (
  id            TEXT PRIMARY KEY,
  automation_id TEXT NOT NULL,
  step_order    INTEGER NOT NULL DEFAULT 1,
  delay_days    INTEGER NOT NULL DEFAULT 0,
  subject       TEXT NOT NULL,
  preheader     TEXT,
  body_html     TEXT NOT NULL,
  body_text     TEXT,
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  UNIQUE(automation_id, step_order)
);
CREATE INDEX IF NOT EXISTS idx_automation_steps_auto ON automation_steps(automation_id, step_order);

CREATE TABLE IF NOT EXISTS automation_enrollments (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  automation_id TEXT NOT NULL,
  subscriber_id INTEGER NOT NULL,
  current_step  INTEGER NOT NULL DEFAULT 0,
  next_send_at  TEXT,
  status        TEXT NOT NULL DEFAULT 'active', -- active | completed | paused | canceled
  created_at    TEXT NOT NULL,
  updated_at    TEXT NOT NULL,
  UNIQUE(automation_id, subscriber_id)
);
CREATE INDEX IF NOT EXISTS idx_automation_enroll_due ON automation_enrollments(status, next_send_at);
