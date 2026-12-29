import { DatabaseSync } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

// All callers use the same private workspace. Authentication happens in the
// HTTP server, never through a client-supplied owner or account header.
export const owner = 'owner';

export function openDatabase(filename) {
  if (typeof filename === 'string' && filename !== ':memory:') {
    mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
  }
  const db = new DatabaseSync(filename);
  try {
    db.exec(`
      PRAGMA busy_timeout = 5000;
      PRAGMA foreign_keys = ON;
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = FULL;

      CREATE TABLE IF NOT EXISTS lab_timers (
        id TEXT PRIMARY KEY NOT NULL,
        owner TEXT NOT NULL,
        label TEXT NOT NULL,
        duration INTEGER NOT NULL,
        started INTEGER NOT NULL,
        paused INTEGER,
        paused_total INTEGER DEFAULT 0 NOT NULL,
        ended INTEGER,
        version INTEGER DEFAULT 1 NOT NULL
      );
      CREATE INDEX IF NOT EXISTS timers_by_owner ON lab_timers(owner,ended);
      CREATE UNIQUE INDEX IF NOT EXISTS one_active_label
        ON lab_timers(owner,label) WHERE ended IS NULL;

      CREATE TABLE IF NOT EXISTS lab_revisions (
        owner TEXT NOT NULL,
        kind TEXT NOT NULL,
        version INTEGER NOT NULL,
        updated INTEGER NOT NULL,
        mutation TEXT NOT NULL,
        parts INTEGER NOT NULL,
        PRIMARY KEY (owner,kind,version)
      );
      CREATE UNIQUE INDEX IF NOT EXISTS lab_revision_mutation
        ON lab_revisions(owner,kind,mutation);

      CREATE TABLE IF NOT EXISTS lab_revision_parts (
        owner TEXT NOT NULL,
        kind TEXT NOT NULL,
        version INTEGER NOT NULL,
        part INTEGER NOT NULL,
        payload TEXT NOT NULL,
        PRIMARY KEY (owner,kind,version,part),
        FOREIGN KEY (owner,kind,version) REFERENCES lab_revisions(owner,kind,version)
          ON DELETE CASCADE
      );

      -- A fresh installation must never replay a previous installation's
      -- browser queue, even if the hostname and the login stayed the same.
      CREATE TABLE IF NOT EXISTS lab_workspace_meta (
        owner TEXT PRIMARY KEY NOT NULL,
        scope TEXT NOT NULL
      );
    `);
    db.prepare('INSERT OR IGNORE INTO lab_workspace_meta(owner,scope) VALUES(?,lower(hex(randomblob(32))))').run(owner);
    return db;
  } catch (err) {
    db.close();
    throw err;
  }
}

// No asynchronous work inside the transaction. The write lock is acquired
// before checking the revision, including when two server processes coexist.
export function transaction(db, write, work) {
  db.exec(write ? 'BEGIN IMMEDIATE' : 'BEGIN');
  try {
    const result = work();
    db.exec('COMMIT');
    return result;
  } catch (err) {
    if (db.isTransaction) db.exec('ROLLBACK');
    throw err;
  }
}

export function acceptsJson(req, action) {
  return req.headers.get('content-type')?.split(';',1)[0].trim().toLowerCase() === 'application/json'
    && req.headers.get('sec-fetch-site') !== 'cross-site'
    && req.headers.get('x-lab-action') === action;
}

export function reply(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'private, no-store, max-age=0', Vary: 'Cookie' }
  });
}
