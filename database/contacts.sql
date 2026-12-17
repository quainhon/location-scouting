-- Apply once to LC's D1 before enabling the directory. Safe to re-run.
CREATE TABLE IF NOT EXISTS contacts (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL CHECK(length(trim(name)) > 0),
  category TEXT NOT NULL CHECK(category IN ('host','boat','workshop','other')),
  phone TEXT NOT NULL DEFAULT '',
  zalo TEXT NOT NULL DEFAULT '',
  email TEXT NOT NULL DEFAULT '',
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK(status IN ('active','archived')),
  revision TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS contact_locations (
  contact_id TEXT NOT NULL REFERENCES contacts(id) ON DELETE CASCADE,
  location_id TEXT NOT NULL REFERENCES scout_locations(id) ON DELETE CASCADE,
  PRIMARY KEY(contact_id, location_id)
);
CREATE INDEX IF NOT EXISTS contacts_by_location ON contact_locations(location_id);
