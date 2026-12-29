import { randomBytes, timingSafeEqual, createHash } from 'node:crypto';
import { owner, acceptsJson, reply } from './db.mjs';
import { readDoc } from './workspace.mjs';
import { buildFeed } from './ical-feed.ts';

const random=()=>randomBytes(32).toString('base64url');
const flags=['includeTimers','includeGuide','includeDraft','showNames'];
const present=(v)=>Object.fromEntries(flags.map(k=>[k,!!v[k]]));
export function createCalendar(db,origin){
  db.exec(`CREATE TABLE IF NOT EXISTS lab_calendar(
    id INTEGER PRIMARY KEY CHECK(id=1), token TEXT, namespace TEXT,
    includeTimers INTEGER NOT NULL DEFAULT 1, includeGuide INTEGER NOT NULL DEFAULT 0,
    includeDraft INTEGER NOT NULL DEFAULT 0, showNames INTEGER NOT NULL DEFAULT 0,
    generation INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 1,
    updated INTEGER NOT NULL DEFAULT 0);
    INSERT OR IGNORE INTO lab_calendar(id) VALUES (1);
    CREATE TRIGGER IF NOT EXISTS calendar_documents AFTER INSERT ON lab_revisions
    WHEN NEW.kind IN ('guide','draft')
    BEGIN
      UPDATE lab_calendar SET revision=revision+1, updated=cast(unixepoch('subsec')*1000 as integer)
      WHERE token IS NOT NULL AND ((NEW.kind='guide' AND includeGuide) OR (NEW.kind='draft' AND includeDraft));
    END;
  `);
  for(const op of ['INSERT','UPDATE','DELETE']){
    db.exec(`CREATE TRIGGER IF NOT EXISTS calendar_timer_${op} AFTER ${op} ON lab_timers
      BEGIN
       UPDATE lab_calendar SET revision=revision+1,updated=cast(unixepoch('subsec')*1000 as integer)
       WHERE token IS NOT NULL AND includeTimers;
      END;`)
  }
  const read=()=>db.prepare('SELECT * FROM lab_calendar WHERE id=1').get();
  let cached=null;
  function settings(){
    const s=read();
    return reply({...present(s),enabled:!!s.token,version:s.generation,updated:s.updated,
      url:s.token?origin+'/cal/'+s.token+'.ics':'',
      count:db.prepare('SELECT count(*) n FROM lab_timers WHERE owner=? AND paused IS NULL AND ended IS NULL AND duration>0').get(owner).n,
      guide:!!readDoc(db,'guide'), draft:!!readDoc(db,'draft')
    });
  }
  async function manage(req){
    if(req.method==='GET')return settings();
    if(!acceptsJson(req,'calendar'))return reply({error:'订阅请求无效'},403);
    const v=await req.json().catch(()=>null);
    const s=read();
    if(!v||!['enable','save','rotate','disable'].includes(v.action))return reply({error:'请核对订阅设置'},400);
    if(v.version!==s.generation || Boolean(s.token)===(v.action==='enable'))return reply({error:'订阅已在其他设备上更新，请重新打开设置。'},409);
    let token=s.token,ns=s.namespace,options=present(s);
    if(['enable','save'].includes(v.action)){
      if(!flags.every(k=>typeof v[k]==='boolean')||!(v.includeGuide||v.includeTimers||v.includeDraft))return reply({error:'请至少选择一个订阅来源'},400);
      options=present(v)
    }
    if(['enable','rotate'].includes(v.action)){token=random();ns=random()}
    if(v.action==='disable'){token=null;ns=null;options.showNames=false}
    const changed=db.prepare(`UPDATE lab_calendar SET token=?,namespace=?,includeTimers=?,includeGuide=?,includeDraft=?,showNames=?,
      generation=generation+1,revision=revision+1,updated=? WHERE id=1 AND generation=?`)
      .run(token,ns,...flags.map(k=>Number(options[k])),Date.now(),v.version);
    if(!changed.changes)return reply({error:'订阅设置已变化，请重试。'},409);
    cached=null;
    return settings()
  }
  async function feed(path,headers){
    const s=read(), match=/^\/cal\/([A-Za-z0-9_-]{43})\.ics$/.exec(path);
    const missing=()=>new Response('Not found',{status:404,headers:{'Cache-Control':'no-store'}});
    if(!s.token||!match||!timingSafeEqual(Buffer.from(match[1]),Buffer.from(s.token)))return missing();
    const tag='"'+createHash('sha256').update('v1:'+s.namespace+':'+s.revision).digest('hex')+'"';
    const meta={'Content-Type':'text/calendar; charset=utf-8','Content-Disposition':'inline; filename="lab.ics"',
       'Cache-Control':'private, no-cache, max-age=0, must-revalidate','ETag':tag,
       'Last-Modified':new Date(s.updated).toUTCString(),'X-Robots-Tag':'noindex, nofollow, noarchive'};
    const prev=headers.get('if-none-match');
    if(prev?.split(',').some(t=>t.trim().replace(/^W\//,'')===tag))return new Response(null,{status:304,headers:meta});
    if(cached?.tag!==tag){
      const input={...present(s),revision:s.revision,updated:s.updated,feedId:s.namespace,
        timers:s.includeTimers?db.prepare('SELECT * FROM lab_timers WHERE owner=? AND duration>0 AND ended IS NULL AND paused IS NULL').all(owner):[],
        guide:s.includeGuide?readDoc(db,'guide'):null,draft:s.includeDraft?readDoc(db,'draft'):null};
      cached={tag,promise:buildFeed(input)}
    }
    const item=cached;
    try{
      const raw=await item.promise;
      if(read().token!==s.token)return missing();
      return new Response(raw,{headers:meta})
    }catch{
      if(cached===item)cached=null;
      return new Response('Calendar is temporarily unavailable',{status:503,headers:{'Retry-After':'120'}})
    }
  }
  return {feed,manage}
}
