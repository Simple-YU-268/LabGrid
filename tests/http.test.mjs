import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {readFileSync,mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createLab} from '../server/main.mjs';
import {runInNewContext} from 'node:vm';

async function instance(t){
 const password=randomBytes(24).toString('base64url'),origin='https://lab.example.org';
 const dir=mkdtempSync(join(tmpdir(),'lab-http-'));
 const options={filename:join(dir,'run.sqlite'),password,origin,autoTick:false};
 let lab,base,cookie='',scope='';
 async function start(){
  lab=createLab(options);
  await new Promise(done=>lab.server.listen(0,'127.0.0.1',done));
  base='http://127.0.0.1:'+lab.server.address().port;
 }
 await start();t.after(async()=>{await lab.close();rmSync(dir,{recursive:true,force:true})});
 const get=(path,priv=false,h={},method='GET')=>fetch(base+path,{method,headers:{...priv?{cookie,'X-Lab-Scope':scope}:{},...h}});
 const post=(route,action,body,addr=origin)=>fetch(base+'/api/'+route,{method:'POST',headers:{'Content-Type':'application/json',origin:addr,cookie,'X-Lab-Scope':scope,'X-Lab-Action':action},body:JSON.stringify(body)});
 async function login(){
   const r=await post('session','login',{password});assert.equal(r.status,200);
   scope=(await r.json()).scope;
   const header=r.headers.get('set-cookie');assert.match(header,/HttpOnly.+Secure/);cookie=header.split(';')[0]
 }
 return {get,post,login,origin,async restart(){await lab.close();await start()}};
}
test('HTTP authentication, isolation, standalone manifest, icons, no third-party scripts',async t=>{
 const {get,post,login}=await instance(t);
 assert.equal((await get('/api/workspace')).status,401);
 assert.equal((await get('/api/calendar')).status,401);
 assert.match(await (await get('/')).text(),/访问密码/);
 const manifest=await (await get('/webapp.webmanifest')).json();
 assert.equal(manifest.id,'/');assert.equal(manifest.scope,'/');
 assert.equal(manifest.name,'知格 · LabGrid');assert.equal(manifest.short_name,'知格');
 assert.equal(manifest.display,'standalone');assert.equal(manifest.start_url,'/');
 for(const i of [...manifest.icons,{src:'/apple-touch-icon.png',sizes:'180x180'}]){
  const image=Buffer.from(await (await get(i.src)).arrayBuffer());
  assert.equal(image.readUInt32BE(16)+'x'+image.readUInt32BE(20),i.sizes)
 }
 assert.equal((await get('/sw.js')).status,200);
 await login();
 for(const path of ['/','/editor.html','/index.html','/editor','/archive.html']){
  const raw=await (await get(path,true)).text();
  assert.match(raw,/<title>[^<]+ · 知格<\/title>/);
  assert.match(raw,/name="apple-mobile-web-app-title" content="知格"/);
  assert.match(raw,/webapp.webmanifest/);assert.match(raw,/apple-touch-icon/);
  assert.ok(!raw.includes('https://'));
  for(const m of raw.matchAll(/(?:src|href)="([\/a-z0-9.-]+)"/g))assert.equal((await get('/'+m[1].replace(/^\//,''),true)).status,200,m[1]);
 }
 assert.equal((await post('calendar','calendar',{},'https://unrelated.invalid')).status,403);
 assert.equal((await get('/api/push',true)).status,200);
 assert.equal((await post('session','logout',{})).status,200);
 assert.equal((await get('/api/workspace',true)).status,401);
});
test('live subscription, calendar client without login, timer changes, titles, cache, restart, rotation, revocation',async t=>{
 const {get,post,login,origin,restart}=await instance(t);
 await login();
 const cfg=async obj=>{
   const result=await post('calendar','calendar',obj);assert.equal(result.status,200);
   return result.json()
 };
 let pref=await (await get('/api/calendar',true)).json();assert.equal(pref.enabled,false);
 const id=randomUUID(),timer=async(input)=>{const r=await post('timers','timer',{id,...input});assert.equal(r.status,200);return r.json()};
 await timer({action:'start',duration:120*3600000,label:'内部标签 A1'});
 pref=await cfg({...pref,action:'enable'});assert.ok(pref.url.startsWith(origin+'/cal/'));
 const path=new URL(pref.url).pathname;
 const res=await get(path);assert.equal(res.status,200);
 assert.match(res.headers.get('content-type'),/text\/calendar/);
 const original=await res.text(),tag=res.headers.get('etag'),uid=original.match(/^UID:.+$/m)?.[0];
 assert.match(original,/TRIGGER:PT0S/);assert.ok(uid);assert.doesNotMatch(original,/内部标签|A1样品/);assert.ok(!original.includes(id));
 assert.equal((await get(path,false,{'If-None-Match':tag})).status,304);
 assert.equal((await get(path,false,{},'HEAD')).status,200);
 await timer({action:'pause',version:1});
 const paused=await get(path,false,{'If-None-Match':tag});
 assert.equal(paused.status,200);assert.doesNotMatch(await paused.text(),/BEGIN:VEVENT/);
 await timer({action:'resume',version:2});
 await restart();
 assert.ok((await (await get(path)).text()).includes(uid));
 pref=await cfg({...pref,action:'save',showNames:true,includeDraft:true});
 assert.match(await (await get(path)).text(),/内部标签 A1/);
 const sched=runInNewContext(readFileSync(new URL('../public/schedule.js',import.meta.url),'utf8')+'\nSchedule');
 const value=sched.base('2027-02-18T12:00');
 const save=await post('workspace','sync',{value,version:0,key:'draft',mutation:randomUUID()});
 assert.equal(save.status,200);
 const latest=await (await get(path)).text();assert.equal((latest.match(/BEGIN:VEVENT/g)||[]).length,13);
 await timer({action:'stop',version:3});
 assert.doesNotMatch(await (await get(path)).text(),/内部标签 A1/);
 pref=await cfg({...pref,action:'rotate'});
 assert.equal((await get(path)).status,404);
 const fresh=new URL(pref.url).pathname;
 assert.equal((await get(fresh)).status,200);
 await cfg({...pref,action:'disable'});
 assert.equal((await get(fresh)).status,404);
});
