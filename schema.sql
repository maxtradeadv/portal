CREATE TABLE IF NOT EXISTS portal_content (id INTEGER PRIMARY KEY CHECK(id=1), document TEXT NOT NULL);
INSERT OR IGNORE INTO portal_content VALUES (1,'{"categories":["Work","Industrial Tool","Finance","Utilities"],"apps":[],"banners":[],"help":{"about":"Discover MAXSAVE applications.","report":"","terms":""}}');
CREATE TABLE IF NOT EXISTS portal_media (id TEXT PRIMARY KEY, body BLOB NOT NULL, mime TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS portal_reports (id TEXT PRIMARY KEY, created INTEGER NOT NULL, subject TEXT NOT NULL, email TEXT NOT NULL, contents TEXT NOT NULL, email_status TEXT NOT NULL, rate_key TEXT NOT NULL);
CREATE INDEX IF NOT EXISTS portal_reports_rate ON portal_reports(rate_key,created);
CREATE TABLE IF NOT EXISTS apk_orders (id TEXT PRIMARY KEY, token TEXT NOT NULL, asset INTEGER NOT NULL, amount INTEGER NOT NULL, created INTEGER NOT NULL, name TEXT NOT NULL, status TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS apk_assets (id INTEGER PRIMARY KEY, name TEXT NOT NULL, size INTEGER NOT NULL);
