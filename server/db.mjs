import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, chmodSync } from 'node:fs';
import {randomBytes} from 'node:crypto';
import { dirname, join } from 'node:path';

// v5.1 documents retain the reserved owner identity after upgrade.
export const owner = 'owner';

export function openDatabase(filename) {
  if (typeof filename === 'string' && filename !== ':memory:') {
    mkdirSync(dirname(filename), { recursive: true, mode: 0o700 });
  }
  const db = new DatabaseSync(filename);
  try {
    db.exec('PRAGMA busy_timeout = 5000');
    prepareUpgrade(db,filename);
    db.exec(`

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
    installAccounts(db);
    installExperiments(db);
    // Append-only snapshots. Keep the original marks and document IDs intact.
    db.exec(`CREATE TABLE IF NOT EXISTS lab_execution(
      id INTEGER PRIMARY KEY, experiment TEXT NOT NULL REFERENCES lab_experiments(id),
      task TEXT NOT NULL, version INTEGER NOT NULL, stamp INTEGER NOT NULL,
      actor TEXT NOT NULL, action TEXT NOT NULL, reason TEXT NOT NULL,
      title TEXT NOT NULL, status TEXT NOT NULL, deferred INTEGER, flagged INTEGER NOT NULL,
      snapshot TEXT NOT NULL, UNIQUE(experiment,task,version)
    );
    CREATE INDEX IF NOT EXISTS execution_log ON lab_execution(experiment,id);`);
    db.exec(`CREATE TABLE IF NOT EXISTS lab_attachments(
      id TEXT PRIMARY KEY NOT NULL, experiment TEXT NOT NULL REFERENCES lab_experiments(id),
      task TEXT NOT NULL, title TEXT NOT NULL, name TEXT NOT NULL, mime TEXT NOT NULL,
      bytes INTEGER NOT NULL, digest TEXT NOT NULL, caption TEXT NOT NULL, created INTEGER NOT NULL,
      actor TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, deleted INTEGER, data BLOB NOT NULL
    );
    CREATE INDEX IF NOT EXISTS attachment_list ON lab_attachments(experiment,deleted,created);`);
    db.exec(`CREATE TABLE IF NOT EXISTS lab_sync_receipts(
      experiment TEXT NOT NULL REFERENCES lab_experiments(id), mutation TEXT NOT NULL,
      digest TEXT NOT NULL, received INTEGER NOT NULL, PRIMARY KEY(experiment,mutation)
    )`);
    // A dataset revision belongs to the account, even when a linked run is in trash.
    db.exec(`CREATE TABLE IF NOT EXISTS lab_datasets(
      account TEXT NOT NULL REFERENCES lab_users(id), id TEXT NOT NULL,
      version INTEGER NOT NULL, stamp INTEGER NOT NULL, actor TEXT NOT NULL,
      action TEXT NOT NULL, reason TEXT NOT NULL, deleted INTEGER,
      name TEXT NOT NULL, links TEXT NOT NULL, row_count INTEGER NOT NULL,
      col_count INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(account,id,version)
    )`);
    // Charts follow the dataset's latest revision without changing its history.
    db.exec(`CREATE TABLE IF NOT EXISTS lab_charts(
      account TEXT NOT NULL REFERENCES lab_users(id), id TEXT NOT NULL,
      dataset TEXT NOT NULL, name TEXT NOT NULL, version INTEGER NOT NULL,
      stamp INTEGER NOT NULL, config TEXT NOT NULL, PRIMARY KEY(account,id)
    )`);
    // Saved analyses never follow source changes. Only report membership
    // is editable, and a result remains owned by its original account.
    db.exec(`CREATE TABLE IF NOT EXISTS lab_results(
      account TEXT NOT NULL REFERENCES lab_users(id), id TEXT NOT NULL,
      name TEXT NOT NULL, stamp INTEGER NOT NULL, source TEXT NOT NULL,
      sourceName TEXT NOT NULL, sourceVersion INTEGER, links TEXT NOT NULL,
      include INTEGER NOT NULL CHECK(include IN (0,1)),
      bytes INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(account,id)
    );
    CREATE INDEX IF NOT EXISTS lab_results_list ON lab_results(account,stamp DESC);`);
    // Cross-batch comparisons never enter a single-run report or Office's
    // chart inputs. Retries share one immutable result per account/mutation.
    db.exec(`CREATE TABLE IF NOT EXISTS lab_comparisons(
      account TEXT NOT NULL REFERENCES lab_users(id), id TEXT NOT NULL,
      name TEXT NOT NULL, stamp INTEGER NOT NULL, links TEXT NOT NULL,
      mutation TEXT NOT NULL, request TEXT NOT NULL, payload TEXT NOT NULL,
      PRIMARY KEY(account,id), UNIQUE(account,mutation)
    );
    CREATE INDEX IF NOT EXISTS lab_comparisons_list ON lab_comparisons(account,stamp DESC);`);
    // Native editor snapshots are separate from typed measurements. Activity
    // in an editor cannot change a source dataset, report or task version.
    db.exec(`CREATE TABLE IF NOT EXISTS lab_office(
      account TEXT NOT NULL REFERENCES lab_users(id), id TEXT NOT NULL,
      version INTEGER NOT NULL, kind TEXT NOT NULL, name TEXT NOT NULL,
      actor TEXT NOT NULL, action TEXT NOT NULL, stamp INTEGER NOT NULL,
      deleted INTEGER, links TEXT NOT NULL, origin TEXT NOT NULL,
      bytes INTEGER NOT NULL, payload TEXT NOT NULL, PRIMARY KEY(account,id,version)
    )`);
    // Append-only schedule changes live outside the measurement journal.
    db.exec(`CREATE TABLE IF NOT EXISTS lab_schedule_changes(
      experiment TEXT NOT NULL REFERENCES lab_experiments(id), version INTEGER NOT NULL,
      task TEXT NOT NULL, draft_version INTEGER NOT NULL, execution_version INTEGER NOT NULL,
      previous INTEGER, effective INTEGER, stamp INTEGER NOT NULL, actor TEXT NOT NULL,
      action TEXT NOT NULL, PRIMARY KEY(experiment,version,task)
    );
    CREATE INDEX IF NOT EXISTS schedule_task ON lab_schedule_changes(experiment,task,version);`);
    // A missing preference row retains the original timer-only subscription.
    // New step deliveries reference the device, never a timer or a record.
    transaction(db,true,()=>db.exec(`
      CREATE TABLE IF NOT EXISTS push_devices (
        id INTEGER PRIMARY KEY AUTOINCREMENT, owner TEXT NOT NULL DEFAULT 'owner', endpoint TEXT UNIQUE NOT NULL,
        p256dh TEXT NOT NULL, auth TEXT NOT NULL, registered INTEGER NOT NULL,
        expires INTEGER, tested INTEGER
      );
      CREATE TABLE IF NOT EXISTS push_channels(
        device INTEGER PRIMARY KEY REFERENCES push_devices(id) ON DELETE CASCADE,
        steps_from INTEGER, timers_from INTEGER,
        CHECK(steps_from IS NOT NULL OR timers_from IS NOT NULL)
      );
      CREATE TABLE IF NOT EXISTS step_delivery(
        device INTEGER NOT NULL REFERENCES push_devices(id) ON DELETE CASCADE,
        experiment TEXT NOT NULL REFERENCES lab_experiments(id) ON DELETE CASCADE,
        task TEXT NOT NULL, start INTEGER NOT NULL, lead INTEGER NOT NULL,
        attempt INTEGER NOT NULL, next_at INTEGER,
        token TEXT UNIQUE NOT NULL, tag TEXT NOT NULL,
        PRIMARY KEY(device,experiment,task,start,lead)
      );
      CREATE INDEX IF NOT EXISTS step_expiry ON step_delivery(start);
    `));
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

const exists=(db,name)=>!!db.prepare("SELECT 1 FROM sqlite_master WHERE name=? AND type='table'").get(name);

// Snapshot the *existing* v5 database before any schema changes. Fail closed.
function prepareUpgrade(db,filename){
  if(filename===':memory:'||!exists(db,'lab_workspace_meta'))return;
  const missing=[
    ['lab_users','pre-users-'],['lab_experiments','pre-experiments-'],
    ['lab_execution','pre-5.5-'],['lab_attachments','pre-5.5.1-'],
    ['lab_sync_receipts','pre-5.5.2-'],['lab_datasets','pre-5.6.0-'],['lab_charts','pre-5.6.1-'],
    ['lab_results','pre-5.8.1-'],['lab_office','pre-5.9.0-'],['lab_schedule_changes','pre-5.9.2-'],
    ['push_channels','pre-5.12.0-'],['step_delivery','pre-5.12.0-'],['lab_comparisons','pre-5.15.0-']
  ].find(([name])=>!exists(db,name));
  if(!missing)return;
  const folder=join(dirname(filename),'backups');
  mkdirSync(folder,{recursive:true,mode:0o700});
  const prefix=missing[1];
  const path=join(folder,prefix+Date.now()+'-'+randomBytes(4).toString('hex')+'.sqlite');
  db.prepare('VACUUM INTO ?').run(path);
  chmodSync(path,0o600);
  const check=new DatabaseSync(path,{readOnly:true});
  try{
    if(check.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('升级前备份校验失败');
  }finally{check.close()}
}

function installAccounts(db){
  if(exists(db,'lab_users'))return;
  transaction(db,true,()=>{
    if(exists(db,'lab_users'))return;
    if(exists(db,'lab_sessions')){
      // A former shared login must not silently become an administrator session.
      db.exec("DELETE FROM lab_sessions; ALTER TABLE lab_sessions ADD COLUMN owner TEXT NOT NULL DEFAULT 'owner'");
    }else db.exec("CREATE TABLE lab_sessions(digest TEXT PRIMARY KEY, expires INTEGER NOT NULL, owner TEXT NOT NULL DEFAULT 'owner')");
    if(exists(db,'push_devices'))db.exec("ALTER TABLE push_devices ADD COLUMN owner TEXT NOT NULL DEFAULT 'owner'");
    if(exists(db,'lab_calendar')){
      db.exec(`DROP TRIGGER IF EXISTS calendar_documents;
        DROP TRIGGER IF EXISTS calendar_timer_INSERT;
        DROP TRIGGER IF EXISTS calendar_timer_UPDATE;
        DROP TRIGGER IF EXISTS calendar_timer_DELETE;
        ALTER TABLE lab_calendar RENAME TO calendar_v51;`);
    }
    db.exec(`CREATE TABLE lab_users(
        id TEXT PRIMARY KEY NOT NULL, username TEXT UNIQUE NOT NULL,
        salt TEXT, verifier BLOB, enabled INTEGER NOT NULL DEFAULT 1,
        revision INTEGER NOT NULL DEFAULT 1,
        CHECK(id='owner' OR (salt IS NOT NULL AND verifier IS NOT NULL)));
      INSERT INTO lab_users(id,username) VALUES('owner','owner');
      CREATE TABLE lab_calendar(
        owner TEXT PRIMARY KEY NOT NULL, token TEXT UNIQUE, namespace TEXT,
        includeTimers INTEGER NOT NULL DEFAULT 1, includeGuide INTEGER NOT NULL DEFAULT 0,
        includeDraft INTEGER NOT NULL DEFAULT 0, showNames INTEGER NOT NULL DEFAULT 0,
        generation INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 1,
        updated INTEGER NOT NULL DEFAULT 0);`);
    if(exists(db,'calendar_v51'))db.exec(`INSERT INTO lab_calendar
      SELECT 'owner',token,namespace,includeTimers,includeGuide,includeDraft,showNames,generation,revision,updated
      FROM calendar_v51 WHERE id=1;
      DROP TABLE calendar_v51;`);
    db.exec("INSERT OR IGNORE INTO lab_calendar(owner) VALUES('owner')");
  });
}

// Document and timer owner keys are workspace IDs. Preserve every legacy key
// and scope as the first experiment, including members created before 5.3.
function installExperiments(db){
  if(exists(db,'lab_experiments'))return;
  transaction(db,true,()=>{
    if(exists(db,'lab_experiments'))return;
    db.exec(`CREATE TABLE lab_experiments(
      id TEXT PRIMARY KEY NOT NULL, account TEXT NOT NULL REFERENCES lab_users(id),
      project TEXT NOT NULL DEFAULT '默认项目', name TEXT NOT NULL DEFAULT '初始实验',
      color TEXT NOT NULL DEFAULT '#097563', tag TEXT NOT NULL DEFAULT '', assignee TEXT NOT NULL DEFAULT '',
      state TEXT NOT NULL DEFAULT 'active' CHECK(state IN ('active','paused','finished','archived')),
      deleted INTEGER, version INTEGER NOT NULL DEFAULT 1,
      updated INTEGER NOT NULL DEFAULT (CAST(unixepoch('subsec')*1000 AS INTEGER))
    );
    CREATE INDEX experiments_account ON lab_experiments(account,deleted,state);
    INSERT INTO lab_experiments(id,account) SELECT id,id FROM lab_users;
    CREATE TRIGGER initial_experiment AFTER INSERT ON lab_users BEGIN
      INSERT INTO lab_experiments(id,account) VALUES(NEW.id,NEW.id);
    END;
    CREATE TABLE lab_task_marks(
      experiment TEXT REFERENCES lab_experiments(id), task TEXT NOT NULL, completed INTEGER NOT NULL,
      PRIMARY KEY(experiment,task)
    );
    CREATE TABLE lab_held_timers(timer TEXT PRIMARY KEY REFERENCES lab_timers(id) ON DELETE CASCADE);
    ALTER TABLE lab_calendar ADD COLUMN experiment TEXT;
    UPDATE lab_calendar SET experiment=owner WHERE token IS NOT NULL;
    DROP TRIGGER IF EXISTS calendar_documents;
    DROP TRIGGER IF EXISTS calendar_timer_INSERT;
    DROP TRIGGER IF EXISTS calendar_timer_UPDATE;
    DROP TRIGGER IF EXISTS calendar_timer_DELETE;`);
  });
}

export const isActive=(db,id)=>!!db.prepare("SELECT 1 FROM lab_experiments WHERE id=? AND deleted IS NULL AND state='active'").get(id);
