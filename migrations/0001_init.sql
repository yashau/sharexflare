-- Devices: one per ShareX install. Only a hash of the upload token is kept;
-- the token itself exists only in the .sxcu file handed to the device.
CREATE TABLE devices (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  token_hint TEXT NOT NULL,
  token_issued_at INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  created_by TEXT NOT NULL,
  last_upload_at INTEGER
);

CREATE UNIQUE INDEX devices_name ON devices (name COLLATE NOCASE);

-- Files: the object itself is in R2 under `files/<id>`.
CREATE TABLE files (
  id TEXT PRIMARY KEY,
  device_id TEXT REFERENCES devices (id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  ext TEXT NOT NULL,
  content_type TEXT NOT NULL,
  kind TEXT NOT NULL,
  size INTEGER NOT NULL,
  delete_token_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  -- Set when the file is moved to the trash. Trashed files are not served, and
  -- are deleted for good TRASH_DAYS later.
  deleted_at INTEGER
);

CREATE INDEX files_created ON files (created_at DESC, id DESC);
CREATE INDEX files_device_created ON files (device_id, created_at DESC);
CREATE INDEX files_kind_created ON files (kind, created_at DESC);
CREATE INDEX files_deleted ON files (deleted_at) WHERE deleted_at IS NOT NULL;
