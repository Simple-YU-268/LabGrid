import {createHash} from 'node:crypto';
import {reply} from './db.mjs';

// The receipt and the effect commit together, including retries after a lost response.
// Receipts contain no copies of files, notes or field values.
export function once(db,experiment,mutation,content,apply){
  if(typeof mutation!=='string'||!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(mutation))
    return reply({error:'离线操作标识无效。'},400);
  const digest=createHash('sha256').update(JSON.stringify(content)).digest('hex');
  const old=db.prepare('SELECT digest FROM lab_sync_receipts WHERE experiment=? AND mutation=?').get(experiment,mutation);
  if(old)return old.digest===digest?reply({ok:true,replayed:true}):reply({error:'操作标识已使用，请核对内容。'},409);
  const result=apply();
  if(result.ok)db.prepare('INSERT INTO lab_sync_receipts VALUES(?,?,?,?)').run(experiment,mutation,digest,Date.now());
  return result;
}
