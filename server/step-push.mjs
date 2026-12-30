import { agenda } from './ical-feed.ts';
import { states } from './execution.mjs';
import { readDoc } from './workspace.mjs';
import { reply } from './db.mjs';

const minute = 60_000;
const grace = 5 * minute;
const retention = 30 * 86_400_000;

// Only materialise attempts that are actually due. The app, iCal and push
// resolve the same branch, deferred occurrence and schedule overlays.
function occurrences(db, id) {
  return agenda(null, readDoc(db, 'draft', id), [], states(db, id));
}

export function stepReminders(db) {
  const prefs = db.prepare('SELECT * FROM push_channels WHERE device=?');
  const store = db.prepare(`INSERT OR REPLACE INTO push_channels(device,steps_from,timers_from)
    VALUES(?,?,?)`);
  const target = db.prepare(`SELECT s.experiment AS id,s.task AS key,s.start
    FROM step_delivery s JOIN push_devices d ON s.device=d.id
    JOIN lab_experiments e ON s.experiment=e.id AND e.account=d.owner
    WHERE s.token=? AND d.owner=? AND e.deleted IS NULL AND s.start>=?`);
  const enabled = db.prepare(`SELECT d.*,c.steps_from FROM push_channels c
    JOIN push_devices d ON c.device=d.id JOIN lab_users u ON u.id=d.owner
    WHERE c.steps_from IS NOT NULL AND u.enabled=1`);
  const runs = db.prepare(`SELECT e.id,e.version,r.version AS draft,r.updated,
      (SELECT max(stamp) FROM lab_execution WHERE experiment=e.id AND task='' AND action='active') AS resumed
    FROM lab_experiments e JOIN lab_revisions r ON r.owner=e.id AND r.kind='draft'
    WHERE e.account=? AND e.state='active' AND e.deleted IS NULL AND
      r.version=(SELECT max(version) FROM lab_revisions WHERE owner=e.id AND kind='draft')`);
  const marked = db.prepare('SELECT 1 FROM lab_task_marks WHERE experiment=? AND task=?');
  const reserve = db.prepare(`INSERT INTO step_delivery
    (device,experiment,task,start,lead,attempt,next_at,token,tag)
    VALUES(?,?,?,?,?,1,?,lower(hex(randomblob(16))),lower(hex(randomblob(12))))
    ON CONFLICT(device,experiment,task,start,lead) DO UPDATE SET
      attempt=attempt+1,next_at=excluded.next_at WHERE next_at<=?
    RETURNING attempt,token,tag`);
  const finish = db.prepare('UPDATE step_delivery SET next_at=? WHERE token=? AND attempt=?');
  const prune = db.prepare('DELETE FROM step_delivery WHERE start<?');
  const cache = new Map();

  function channels(d) {
    if (!d) return {};
    const c = prefs.get(d.id);
    return c ? { steps: c.steps_from !== null, timers: c.timers_from !== null } : {};
  }

  function configure(d, { steps, timers }, now) {
    const old = prefs.get(d.id);
    store.run(d.id, steps ? old?.steps_from ?? now : null,
      timers ? (old ? old.timers_from ?? now : d.registered) : null);
  }

  function resolve(owner, token) {
    const hit = typeof token === 'string' && /^[0-9a-f]{32}$/.test(token) &&
      target.get(token, owner, Date.now() - retention);
    if (!hit || !occurrences(db, hit.id).some(item => item.key === hit.key)) {
      return reply({ error: '此步骤已失效或无法访问。' }, 404);
    }
    return reply(hit);
  }

  // Reuse only immutable scheduling inputs between worker ticks. Draft saves
  // advance the draft revision. Records, shifts and lifecycle actions advance
  // the experiment version. No names, measurements or device keys are cached.
  function timeline(run, now) {
    const previous = cache.get(run.id);
    if (previous?.version === run.version && previous.draft === run.draft) return previous.events;
    const events = [];
    for (const { key, start, alarms } of occurrences(db, run.id)) {
      for (const lead of alarms) {
        const due = start - lead * minute;
        if (due < run.updated || due < run.resumed || due + grace <= now) continue;
        const until = lead ? Math.min(due + grace, start) : due + grace;
        events.push({ key, start, lead, due, until });
      }
    }
    events.sort((a, b) => a.due - b.due);
    cache.set(run.id, { version: run.version, draft: run.draft, events });
    return events;
  }

  // Called under the same immediate transaction as the timer lease. A fresh
  // subscription, disabled channel or changed schedule cannot inherit retries.
  function claim(now) {
    prune.run(now - retention);
    const owners = new Map(), live = new Set(), batch = [];
    for (const d of enabled.all()) {
      if (!owners.has(d.owner)) owners.set(d.owner, []);
      owners.get(d.owner).push(d);
    }
    for (const [owner, devices] of owners) {
      for (const run of runs.all(owner)) {
        live.add(run.id);
        let events;
        try { events = timeline(run, now); }
        catch { console.warn('无法读取步骤排期，已跳过本次提醒检查。'); continue; }
        for (const event of events) {
          if (event.due > now) break;
          if (event.until <= now || marked.get(run.id, event.key)) continue;
          for (const d of devices) {
            if (event.due < d.steps_from) continue;
            const lease = reserve.get(d.id, run.id, event.key, event.start, event.lead, now + 90_000, now);
            if (lease) batch.push({ ...d, ...lease, until: event.until, lead: event.lead });
            if (batch.length >= 8) return batch;
          }
        }
      }
    }
    for (const id of cache.keys()) if (!live.has(id)) cache.delete(id);
    return batch;
  }

  return {
    channels, configure, resolve, claim,
    finish(d, next) {
      finish.run(next && next < d.until ? next : null, d.token, d.attempt);
    }
  };
}
