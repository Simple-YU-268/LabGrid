import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../public/timer.js',import.meta.url),'utf8');
const start=1790000000000;
const timer=(id,overrides={})=>({id,experiment:'run',experimentName:'批次',experimentState:'active',label:id,
  started:start,duration:1000,paused:null,ended:null,paused_total:0,version:1,...overrides});
const settle=()=>new Promise(resolve=>setImmediate(resolve));

// Exercise the real page clock with deterministic server and monotonic times.
async function clock(rows,{scope='one',storage=new Map(),time=0,offline=false}={}){
  const nodes=new Map(),intervals=new Map(),calls=[],signals=[];
  let sleep=0;
  function element(){
    const on={};
    return {on,open:false,shown:0,innerHTML:'',classList:{toggle(){}},setAttribute(){},
      addEventListener(key,fn){on[key]=fn},querySelector(){return this},querySelectorAll(){return []},
      showModal(){this.shown++;this.open=true},close(){this.open=false}};
  }
  const items=element();
  nodes.set('tc-alarm-items',items);
  nodes.set('head',{after(){}});
  const document={...element(),createElement:element,getElementById:id=>nodes.get(id),
    body:{classList:{toggle(){}},append(node){nodes.set(node.id,node)}},hidden:false,hasFocus:()=>true};
  const window={...element(),dispatchEvent(){}};
  runInNewContext(source,{
    URLSearchParams,location:{search:''},CustomEvent,AbortController,setTimeout,clearTimeout,queueMicrotask,
    setInterval(fn,ms){intervals.set(ms,fn)},window,document,performance:{now:()=>time},
    Date:class extends Date {static now(){return start+time+sleep}},
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    navigator:{vibrate:ms=>signals.push(ms)},Notification:{permission:'denied'},
    icon:()=>'',safe:String,LabReminders:{update(){},launch:()=>''},labAccount:{scope},
    async labFetch(_,options){
      calls.push(options.method);
      if(offline)throw Error('offline');
      const data=structuredClone({list:rows,now:start+time+sleep,recent:[]});
      return {ok:true,json:async()=>data};
    }
  });
  await settle();
  return {alarm:nodes.get('tc-alarm'),items,calls,signals,document,window,
    tick(ms=0){time+=ms;intervals.get(200)()},
    sleep(ms){sleep+=ms},
    hide(){document.hidden=true;document.on.visibilitychange()},
    async show(failed=false){offline=failed;document.hidden=false;document.on.visibilitychange();await settle()},
    ack(){nodes.get('tc-alarm').on.click({preventDefault(){}})}};
}

test('the page signals all due timers once without notification permission and keeps measuring',async()=>{
  const rows=[timer('up',{duration:0}),timer('a'),timer('b'),timer('later',{duration:1500}),
    timer('paused',{paused:start+100}),timer('held',{experimentState:'paused'}),timer('old',{started:start-90000000})];
  const state=await clock(rows);
  const {alarm,items,tick,ack,signals,calls}=state;
  tick(999);assert.equal(alarm.open,false);
  tick(1);assert.equal(alarm.open,true);
  assert.match(items.innerHTML,/批次 · a/);
  assert.match(items.innerHTML,/批次 · b/);
  assert.doesNotMatch(items.innerHTML,/paused|held|up|old|later/);
  tick(300);assert.equal(signals.length,1);
  tick(200);assert.match(items.innerHTML,/later/);
  assert.equal(alarm.shown,1);assert.equal(signals.length,2);
  ack();tick(1000);assert.equal(alarm.open,false);
  assert.deepEqual(calls,['GET']);
  assert.equal(state.document.title.startsWith('00:00:02'),true);
});

test('hidden pages reconcile pauses and remote stops before catch-up, with offline fallback',async()=>{
  const rows=[timer('paused'),timer('stopped'),timer('running',{duration:2000})];
  const {hide,show,tick,sleep,alarm,items}=await clock(rows);
  hide();tick(1200);assert.equal(alarm.open,false);
  rows[0].paused=start+200;rows.splice(1,1);
  await show();assert.equal(alarm.open,false);
  hide();sleep(1000);await show(true);
  assert.equal(alarm.open,true);assert.match(items.innerHTML,/running/);
  assert.doesNotMatch(items.innerHTML,/paused|stopped/);
  rows.length=0;await show();assert.equal(alarm.open,false);
});

test('acknowledgment survives reload, remote pause/resume and other tabs but stays within an account',async()=>{
  const storage=new Map(),rows=[timer('a',{label:'private name'})];
  const one=await clock(rows,{storage,time:1200});
  const two=await clock(rows,{storage,time:1200});
  assert.equal(one.alarm.open,true);assert.equal(two.alarm.open,true);
  one.alarm.on.cancel({preventDefault(){}});
  const key='lab-clock-one:ack';
  assert.equal(storage.get(key),'a');
  two.window.on.storage({key,newValue:storage.get(key)});
  assert.equal(two.alarm.open,false);
  rows[0].version=3;rows[0].paused_total=200;
  const again=await clock(rows,{storage,time:2000});
  assert.equal(again.alarm.open,false);
  const other=await clock(rows,{scope:'two',storage,time:2000});
  assert.equal(other.alarm.open,true);
});

test('paused time extends the deadline and muting the page keeps its visual alert',async()=>{
  const storage=new Map([['lab-clock-one:muted','1']]);
  const {alarm,tick,signals}=await clock([timer('step',{paused_total:700})],{storage});
  tick(1699);assert.equal(alarm.open,false);
  tick(1);assert.equal(alarm.open,true);assert.deepEqual(signals,[]);
});
