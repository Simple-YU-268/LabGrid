import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {randomBytes} from 'node:crypto';
import {tmpdir} from 'node:os';
import {mkdtempSync,readFileSync,existsSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {runInNewContext} from 'node:vm';
import {fileURLToPath} from 'node:url';
import {createLab} from '../server/main.mjs';
import {screenshots} from '../server/wiki.mjs';

function temp(t) {
 const dir=mkdtempSync(join(tmpdir(),'selfhost-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 return dir
}
const run=(script,dir,args=[],input)=>spawnSync(process.execPath,[fileURLToPath(new URL('../scripts/'+script+'.mjs',import.meta.url)),...args],
 {env:{...process.env,DATA_DIR:dir},cwd:dir,input,timeout:12000});

test('setup creates private session and activation keys, respects proxy mode and refuses to overwrite',t=>{
 const dir=temp(t),p=join(dir,'.env');
 assert.notEqual(run('setup',dir,['https://lab.example.org/path']).status,0);
 assert.ok(!existsSync(p));
 assert.equal(run('setup',dir,['lab.example.org','proxy']).status,0);
 const start=readFileSync(p,'utf8');
 assert.match(start,/^LAB_PASSWORD=password$/m);
 assert.match(start,/^LAB_SESSION_KEY=[a-f0-9]{64}$/m);
 assert.match(start,/^LAB_SETUP_CODE=[a-zA-Z0-9_-]{24}$/m);
 assert.match(start,/^COMPOSE_PROFILES=$/m);
 assert.match(start,/^LAB_ORIGIN=https:\/\/lab\.example\.org$/m);
 assert.notEqual(run('setup',dir,['lab.example.org']).status,0);
 assert.equal(readFileSync(p,'utf8'),start)
});
test('live SQLite backup to clean restore, session reset, subscription preserved, no clobber',async t=>{
 const src=temp(t),dest=temp(t);
 const dbPath=dir=>join(dir,'lab.sqlite');
 const init=dir=>createLab({filename:dbPath(dir),password:randomBytes(25).toString('hex'),origin:'https://lab.example.org',autoTick:false});
 const original=init(src);
 const scope=db=>db.prepare('SELECT scope FROM lab_workspace_meta').get().scope;
 const before=scope(original.db);
 const publicKey=db=>db.prepare('SELECT publicKey FROM push_identity').get().publicKey;
 const identity=publicKey(original.db);
 const token=randomBytes(32).toString('base64url');
 let content;
 try{
  original.db.prepare("INSERT INTO lab_sessions(digest,expires) VALUES('unused',666)").run();
  original.db.prepare('UPDATE lab_calendar SET token=?').run(token);
  const action=run('backup',src);
  assert.equal(action.status,0,action.stderr.toString());
  content=readFileSync(action.stdout.toString().trim());
 }finally{await original.close()}
 assert.notEqual(run('restore-db',dest,[],Buffer.alloc(1000)).status,0);
 assert.equal(existsSync(dbPath(dest)),false);
 const restored=run('restore-db',dest,[],content);
 assert.equal(restored.status,0,restored.stderr.toString());
 assert.notEqual(run('restore-db',dest,[],content).status,0);
 const target=init(dest);
 try{
  assert.notEqual(scope(target.db),before);
  assert.equal(publicKey(target.db),identity);
  assert.equal(target.db.prepare('SELECT token FROM lab_calendar').get().token,token);
  assert.equal(target.db.prepare('SELECT COUNT(*) n FROM lab_sessions').get().n,0);
 }finally{await target.close()}
});

function worker(){
 const handlers={},posted=[],opened=[],cached=[],tabs=[];
 const self={location:{origin:'https://lab.example.org'},addEventListener:(k,f)=>handlers[k]=f,skipWaiting:async()=>{},
   clients:{claim:async()=>{},matchAll:async()=>tabs,openWindow:async url=>opened.push(url)},
   registration:{showNotification:async(title,data)=>posted.push({title,data})}};
 const caches={open:async()=>({addAll:async urls=>cached.push(...urls)}),keys:async()=>[]};
 runInNewContext(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),{self,URL,caches});
 const fire=async(k,e={})=>{let task;handlers[k]({...e,waitUntil:p=>{task=p}});await task};
 return {fire,posted,opened,cached,tabs}
}
test('service worker caches only public assets and leaves APIs and calendar URLs alone',async()=>{
 const {fire,cached}=worker();
 await fire('install');
 await fire('activate');
 assert.deepEqual(cached.sort(),['/appearance.css','/apple-touch-icon.png','/data-model.js','/favicon.svg','/field-store.js','/field.css','/field.js','/icon-192.png','/login.css','/offline.html','/record-inputs.js','/sample-inputs.css',...screenshots.map(name=>'/'+name).sort(),'/wiki.css','/wiki.html','/wiki.js']);
 for(const path of ['/cal/private.ics','/api/field','/api/attachments','/api/datasets','/api/charts','/api/workspace','/api/timers','/api/push','/api/calendar']){
  await fire('fetch',{request:{url:'https://lab.example.org'+path,method:'GET',mode:'navigate'},respondWith:()=>assert.fail('unexpected interception')})
 }
});
test('notification opens the list with the page closed or focuses an existing editor',async()=>{
 const {fire,posted,opened,tabs}=worker();
 await fire('push',{data:{json:()=>({body:'测试',tag:'item',url:'https://unrelated.invalid'})}});
 assert.equal(posted[0].data.body,'测试');
 let closed=0,focused=0,message;
 const notification={close:()=>closed++};
 await fire('notificationclick',{notification});
 assert.deepEqual(opened,['/?timers=1']);
 tabs.push({url:'https://lab.example.org/editor.html',focus:async()=>focused++,postMessage:m=>message=m.type});
 await fire('notificationclick',{notification});
 assert.equal(opened.length,1);
 assert.equal(closed,2); assert.equal(focused,1);assert.equal(message,'open-timers');
});

test('offline home, workbook and editor navigation return the anonymous cached page on network failure',async()=>{
 const handlers={};
 const self={location:{origin:'https://lab.example.org'},addEventListener:(k,f)=>handlers[k]=f};
 const caches={match:async path=>path};
 const fetch=async()=>{throw Error('offline')};
 runInNewContext(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),{self,URL,caches,fetch});
 for(const path of ['/','/field.html','/editor.html?experiment=private','/field.js']){
  let response;
  handlers.fetch({request:{url:self.location.origin+path,method:'GET',mode:'navigate'},respondWith(p){response=p}});
  assert.equal(await response,path==='/field.js'?path:'/offline.html')
 }
});

test('every public wiki screenshot can be read without a network connection',async()=>{
 const handlers={},origin='https://lab.example.org';
 const self={location:{origin},addEventListener:(k,f)=>handlers[k]=f};
 const caches={match:async path=>path};
 const fetch=async()=>{throw Error('offline')};
 runInNewContext(readFileSync(new URL('../public/sw.js',import.meta.url),'utf8'),{self,URL,caches,fetch});
 for(const name of screenshots){
  const path='/'+name;
  let response;
  handlers.fetch({request:{url:origin+path,method:'GET',mode:'no-cors'},respondWith(p){response=p}});
  assert.equal(await response,path)
 }
});

test('a previous worker and an old cache cannot announce that the new offline form is ready',async()=>{
 const noop=()=>{},flush=()=>new Promise(resolve=>setImmediate(resolve));
 const old={state:'activated'},next={state:'installing'};
 const registration={active:old,update:async()=>{registration.installing=next}};
 const serviceWorker={register:async()=>registration,controller:old,ready:Promise.resolve(registration)};
 const install={},document={body:{dataset:{scope:'test'}},addEventListener:noop,
  getElementById:key=>key==='install'?install:{addEventListener:noop}};
 let advance;
 runInNewContext(readFileSync(new URL('../public/field.js',import.meta.url),'utf8'),{
  navigator:{serviceWorker,onLine:true},document,recordInputs:()=>({}),caches:{match:async()=>true},
  addEventListener:noop,setInterval:noop,setTimeout:fn=>{advance=fn}
 });
 await flush();
 assert.equal(install.textContent,'正在准备离线页面…');
 next.state='activated';
 advance();await flush();
 assert.equal(install.textContent,'正在准备离线页面…');
 serviceWorker.controller=next;
 advance();await flush();
 assert.equal(install.textContent,'离线页面已就绪。')
});
