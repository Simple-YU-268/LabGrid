import {createHash} from 'node:crypto';

// Execution writes bump experiment.version. Documents, timers, files and
// report membership can also change independently of that counter.
export function reportVersion(db,e){
  const select=sql=>db.prepare(sql).all(e.id);
  const versions=[e.id,e.version,
    select("SELECT kind,max(version) FROM lab_revisions WHERE owner=? AND kind IN ('guide','draft') GROUP BY kind ORDER BY kind"),
    select('SELECT id,version FROM lab_timers WHERE owner=? ORDER BY id'),
    select('SELECT id,version FROM lab_attachments WHERE experiment=? AND deleted IS NULL ORDER BY id'),
    db.prepare(`SELECT id FROM lab_results WHERE account=? AND include=1
      AND EXISTS (SELECT 1 FROM json_each(links) WHERE value=?) ORDER BY id`).all(e.account,e.id)];
  return createHash('sha256').update(JSON.stringify(versions)).digest('hex')
}
