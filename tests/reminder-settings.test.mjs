import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../public/reminders.js',import.meta.url),'utf8');
const endpoint='https://example.invalid/device';

// Drive the actual settings click handler without requesting OS notifications.
async function settings({subscribed=false,permission='default',answer='granted',fail}={}){
 const calls=[],browser=[],notice={scrollIntoView(){}};
 let click;
 const dialog={
  setAttribute(){},addEventListener(){},showModal(){this.open=true},
  querySelectorAll:()=>[],querySelector:s=>s==='#lab-notice'?notice:null
 };
 const device={endpoint,toJSON:()=>({endpoint}),async unsubscribe(){browser.push('unsubscribe')}};
 const pushManager={
  getSubscription:async()=>subscribed?device:null,
  async subscribe(options){
   assert.equal(options.userVisibleOnly,true);
   browser.push('subscribe');return device
  }
 };
 const Notification={permission,async requestPermission(){browser.push('permission');return this.permission=answer}};
 const window={Notification,PushManager:{},addEventListener(){}};
 runInNewContext(source,{
  window,Notification,atob,icon:()=>'',safe:String,setTimeout(){},
  navigator:{serviceWorker:{register:async()=>{},ready:Promise.resolve({pushManager})}},
  document:{body:{appendChild(){}},createElement:()=>dialog,addEventListener(type,fn){if(type==='click')click=fn}},
  async labFetch(path,options){
   const body=JSON.parse(options.body);
   calls.push(body);
   const status=path==='/api/push'?(fail?.[body.action]||200):400;
   const reply={publicKey:'AQID',subscribed:body.action==='status'?subscribed:body.action!=='unsubscribe',
     steps:body.steps,timers:body.timers};
   return {ok:status===200,status,json:async()=>status===200?reply:{error:'操作失败'}}
  }
 });
 await window.LabReminders.open('push');
 const button=key=>dialog.innerHTML.match(new RegExp('<button[^>]+data-lab="'+key+'"[^>]*>'))?.[0]||'';
 function check(steps,timers){
  for(const [key,active] of Object.entries({steps,timers})){
   assert.match(button(key),/role="switch"/);
   assert.ok(button(key).includes('aria-checked="'+active+'"'),button(key))
  }
 }
 const tap=key=>click({target:{closest:()=>({dataset:{lab:key},classList:{contains:()=>false}})}});
 return {browser,calls,dialog,notice,button,check,tap}
}

test('steps alone can register this device, then toggles reuse its subscription until the last is off',async()=>{
 const {browser,calls,dialog,notice,button,check,tap}=await settings();
 check(false,false);
 assert.match(dialog.innerHTML,/iCal.*两次/);
 assert.deepEqual(browser,[]);
 await tap('steps');check(true,false);
 assert.ok(button('test'));
 await tap('test');assert.match(notice.textContent,/推送服务已接受/);
 await tap('timers');check(true,true);
 await tap('steps');check(false,true);
 await tap('timers');check(false,false);
 assert.equal(button('test'),'');
 assert.deepEqual(browser,['permission','subscribe','unsubscribe']);
 assert.deepEqual(calls,[
  {action:'status'},{action:'subscribe',subscription:{endpoint},steps:true,timers:false},
  {action:'test',endpoint},{action:'channels',endpoint,steps:true,timers:true},
  {action:'channels',endpoint,steps:false,timers:true},{action:'unsubscribe',endpoint}
 ])
});

test('an existing subscription with no channel flags is timers only and failed changes keep that state',async()=>{
 const {browser,calls,notice,check,tap}=await settings({subscribed:true,permission:'granted',fail:{channels:503,test:410}});
 check(false,true);
 await tap('steps');check(false,true);
 assert.equal(notice.className,'caution');
 assert.deepEqual(calls[1],{action:'channels',endpoint,steps:true,timers:true});
 await tap('test');check(false,false);
 assert.deepEqual(browser,[])
});

test('denying permission leaves both switches off and does not register a device',async()=>{
 const {browser,calls,button,check,tap}=await settings({answer:'denied'});
 await tap('steps');check(false,false);
 assert.match(button('steps'),/disabled/);
 assert.match(button('timers'),/disabled/);
 assert.deepEqual(browser,['permission']);
 assert.deepEqual(calls,[{action:'status'}])
});

test('a user with notification permission can choose only timers without a second permission request',async()=>{
 const {browser,calls,check,tap}=await settings({permission:'granted'});
 await tap('timers');check(false,true);
 assert.deepEqual(browser,['subscribe']);
 assert.deepEqual(calls[1],{action:'subscribe',subscription:{endpoint},steps:false,timers:true})
});
