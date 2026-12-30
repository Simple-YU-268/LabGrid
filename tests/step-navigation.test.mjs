import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const read=name=>readFileSync(new URL('../public/'+name,import.meta.url),'utf8');
const token='0123456789abcdef0123456789abcdef';
const origin='https://lab.example.org';
function worker(){
 const handlers={},notifications=[],windows=[],tabs=[];
 const self={location:{origin},addEventListener:(type,fn)=>handlers[type]=fn,
  registration:{showNotification:async(title,data)=>notifications.push({title,...data})},
  clients:{matchAll:async()=>tabs,openWindow:async path=>windows.push(path)}};
 runInNewContext(read('sw.js'),{self,URL});
 const fire=async(type,e)=>{let task;handlers[type]({...e,waitUntil:p=>{task=p}});await task};
 const push=async payload=>{
  await fire('push',{data:{json:()=>payload}});
  return notifications.at(-1)
 };
 const click=async data=>{
  let closed=false;
  await fire('notificationclick',{notification:{data,close:()=>{closed=true}}});
  assert.ok(closed)
 };
 return {push,click,tabs,windows}
}

test('step clicks carry only the validated token and cannot navigate an editor or arbitrary URL',async()=>{
 const {push,click,windows,tabs}=worker();
 const n=await push({type:'step',title:'secret',body:'步骤提醒',tag:'tag',token,url:'https://external.invalid',id:'private'});
 assert.equal(n.title,'知格');
 assert.equal(n.body,'步骤提醒');
 assert.equal(n.tag,'tag');
 assert.deepEqual({...n.data},{type:'step',token});
 const focused=[];
 for(const url of [origin+'/editor.html',origin+'/office.html','https://external.invalid/']){
  tabs.push({url,focus:()=>focused.push(url)})
 }
 await click(n.data);
 assert.deepEqual(focused,[]);
 assert.deepEqual(windows,['/#step='+token]);
 for(const invalid of ['bad',token.toUpperCase(),token+'?task=3',[token]]){
  await click((await push({type:'step',token:invalid})).data);
  assert.equal(windows.at(-1),'/#step=')
 }
});

test('step clicks reuse a dashboard without navigating away; timers keep their original path',async()=>{
 const {push,click,windows,tabs}=worker();
 const messages=[];
 tabs.push({url:origin+'/',focus:async()=>{throw Error('closed')}});
 tabs.push({url:origin+'/dashboard.html#data',focus:async()=>messages.push('focus'),postMessage:m=>messages.push({...m})});
 await click((await push({type:'step',token})).data);
 assert.deepEqual(messages,['focus',{type:'open-step',token}]);
 assert.equal(windows.length,0);
 tabs.length=0;
 await click((await push({body:'倒计时',tag:'clock'})).data);
 assert.deepEqual(windows,['/?timers=1'])
});

test('login preserves a reminder on the protected home page and allows no external redirect',async()=>{
 for(const pathname of ['/','/dashboard.html','/login.html']){
  const calls=[],elements={username:{value:'user'},password:{value:'pass'}};
  const fields={access:{elements,reset(){},querySelector:()=>({})},feedback:{},activation:{hidden:true}};
  const location={pathname,hash:'',replace:p=>calls.push(p),reload:()=>calls.push('reload')};
  let message;
  runInNewContext(read('login.js'),{navigator:{serviceWorker:{addEventListener:(_,fn)=>{message=fn}}},
   document:{getElementById:id=>fields[id]},history:{replaceState:(_,__,v)=>{location.hash=v}},location,
   fetch:async()=>({ok:true,json:async()=>({})})});
  message({data:{type:'open-step',token}});
  message({data:{type:'open-step',token:'https://external.invalid'}});
  assert.equal(location.hash,'#step='+token);
  await fields.access.onsubmit({preventDefault(){}});
  assert.deepEqual(calls,[pathname==='/login.html'?'/#step='+token:'reload'])
 }
});

test('timer clicks skip closed tabs, then use a live timer page or reopen the list',async()=>{
 const {click,tabs,windows}=worker();
 const messages=[];
 tabs.push({url:origin+'/',focus:async()=>{throw Error('suspended')}});
 tabs.push({url:origin+'/editor.html',focus:async()=>{},postMessage:data=>messages.push(data.type)});
 await click();
 assert.deepEqual(messages,['open-timers']);
 assert.deepEqual(windows,[]);
 tabs.pop();
 await click();
 assert.deepEqual(windows,['/?timers=1'])
});

test('a timer notification received while signed out opens the list after login',async()=>{
 for(const pathname of ['/','/editor.html','/archive.html']){
  const calls=[],elements={username:{value:'user'},password:{value:'pass'}};
  const fields={access:{elements,reset(){},querySelector:()=>({})},feedback:{},activation:{hidden:true}};
  const location={pathname,hash:'',replace:p=>calls.push(p),reload:()=>calls.push('reload')};
  let message;
  runInNewContext(read('login.js'),{navigator:{serviceWorker:{addEventListener:(_,fn)=>{message=fn}}},
   document:{getElementById:id=>fields[id]},history:{replaceState:(_,__,v)=>{location.hash=v}},location,
   fetch:async()=>({ok:true,json:async()=>({})})});
  message({data:{type:'open-timers',url:'https://external.invalid'}});
  assert.match(fields.feedback.textContent,/计时器/);
  await fields.access.onsubmit({preventDefault(){}});
  assert.deepEqual(calls,['/?timers=1'])
 }
});
