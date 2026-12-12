-- Internship records schema (SQLite)
CREATE TABLE IF NOT EXISTS internships (
  id              INTEGER PRIMARY KEY AUTOINCREMENT,
  title           TEXT    NOT NULL CHECK (length(title) BETWEEN 3 AND 100),
  company         TEXT    NOT NULL CHECK (length(company) BETWEEN 2 AND 100),
  domain          TEXT    NOT NULL,
  mode            TEXT    NOT NULL CHECK (mode IN ('Remote', 'Hybrid', 'On-site')),
  location        TEXT    NOT NULL,
  stipend         INTEGER NOT NULL DEFAULT 0 CHECK (stipend >= 0),
  duration_months INTEGER NOT NULL CHECK (duration_months BETWEEN 1 AND 12),
  skills          TEXT    NOT NULL DEFAULT '[]',   -- JSON array stored as text
  description     TEXT    NOT NULL DEFAULT '',
  created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
  updated_at      TEXT    NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_internships_domain ON internships(domain);
CREATE INDEX IF NOT EXISTS idx_internships_mode   ON internships(mode);

-- Applications submitted through the form (one per person per internship)
CREATE TABLE IF NOT EXISTS applications (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  internship_id INTEGER NOT NULL REFERENCES internships(id) ON DELETE CASCADE,
  full_name     TEXT    NOT NULL CHECK (length(full_name) BETWEEN 2 AND 80),
  email         TEXT    NOT NULL CHECK (length(email) <= 254),
  phone         TEXT,
  cover_note    TEXT    NOT NULL CHECK (length(cover_note) BETWEEN 10 AND 1000),
  created_at    TEXT    NOT NULL DEFAULT (datetime('now')),
  UNIQUE (internship_id, email)
);
