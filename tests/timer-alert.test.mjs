import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {fixture,timer as startTimer} from './lab-fixture.mjs';

const source=readFileSync(new URL('../public/timer.js',import.meta.url),'utf8');
const start=1790000000000;
const timer=(id,overrides={})=>({id,experiment:'run',experimentName:'批次',experimentState:'active',label:id,
  started:start,duration:1000,paused:null,ended:null,paused_total:0,version:1,...overrides});
const settle=()=>new Promise(resolve=>setImmediate(resolve));

// Exercise the real page clock with deterministic server and monotonic times.
async function clock(rows,{scope='one',storage=new Map(),time=0,offline=false,experiments=[]}={}){
  const nodes=new Map(),intervals=new Map(),calls=[],signals=[];
  let sleep=0,delayed;
  function element(){
    const on={};
    return {on,open:false,shown:0,innerHTML:'',classList:{toggle(){}},setAttribute(){},
      addEventListener(key,fn){on[key]=fn},querySelector(){return this},querySelectorAll(){return []},
      showModal(){this.shown++;this.open=true},close(){this.open=false},select(){}};
  }
  const items=element();
  nodes.set('tc-alarm-items',items);
  nodes.set('head',{after(){}});
  nodes.set('tc-inputs',element());nodes.set('tc-label',element());
  const document={...element(),createElement:element,getElementById:id=>nodes.get(id),
    body:{classList:{toggle(){}},append(node){nodes.set(node.id,node)}},hidden:false,hasFocus:()=>true};
  const window={...element(),dispatchEvent(){}};
  runInNewContext(source,{
    URLSearchParams,location:{search:''},CustomEvent,AbortController,setTimeout,clearTimeout,queueMicrotask,
    setInterval(fn,ms){intervals.set(ms,fn)},window,document,performance:{now:()=>time},
    Date:class extends Date {static now(){return start+time+sleep}},
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)},
    navigator:{vibrate:ms=>signals.push(ms)},Notification:{permission:'denied'},
    icon:()=>'',safe:String,LabReminders:{update(){},launch:()=>''},labAccount:{scope},experimentId:'owner',crypto,
    async labFetch(_,options){
      calls.push(options.method);
      if(offline)throw Error('offline');
      const data=structuredClone({list:rows,now:start+time+sleep,recent:[],experiments});
      if(delayed){const wait=delayed;delayed=null;await wait.promise}
      return {ok:true,json:async()=>data};
    }
  });
  await settle();
  return {alarm:nodes.get('tc-alarm'),items,calls,signals,document,window,pop:nodes.get('tc-pop'),
    open(tc,experiment){return document.on.click({target:{closest:()=>({dataset:{tc,experiment}})}})},
    tick(ms=0){time+=ms;intervals.get(200)()},
    sleep(ms){sleep+=ms},
    delayNext(){delayed=Promise.withResolvers();return delayed.resolve},
    pause(){return document.on.click({target:{closest:()=>({dataset:{tc:'pause'}})}})},
    hide(){document.hidden=true;document.on.visibilitychange()},
    async show(failed=false){offline=failed;document.hidden=false;document.on.visibilitychange();await settle()},
    ack(){nodes.get('tc-alarm').on.click({preventDefault(){}})}};
}

test('the global timer list keeps project labels for paused and finished experiments',async t=>{
  const f=fixture(t),user=await f.login(),project='工作台甲';
  const {id}=await f.api(user,'experiments',{action:'create',name:'批次',project,plan:'2027-01-02T10:00'});
  const change=async action=>{
    const {version}=(await f.api(user,'experiments')).runs.find(r=>r.id===id);
    await f.api(user,'experiments',{id,action,version})
  };
  const timer=startTimer();
  await f.api(user,'timers?all=1',{...timer,experiment:id});
  await change('paused');
  const {list,experiments}=await f.api(user,'timers?all=1');
  assert.ok(!experiments.some(r=>r.id===id));
  assert.equal(list[0].experimentProject,project);
  await f.api(user,'timers?all=1',{action:'stop',experiment:id,id:timer.id,version:list[0].version});
  await change('finished');
  assert.equal((await f.api(user,'timers?all=1')).recent[0].experimentProject,project)
});

test('same-name alarms identify the project and disambiguate matching batch IDs',async()=>{
  const rows=['abcd1234-1','abcd1234-2','efgh5678-1'].map((experiment,i)=>timer('clock'+i,
    {experiment,experimentProject:i===2?'乙':'甲',label:'检查'}));
  const {items,tick}=await clock(rows);
  tick(1000);
  assert.match(items.innerHTML,/甲 \/ 批次 · abcd1234-1 · 检查/);
  assert.match(items.innerHTML,/甲 \/ 批次 · abcd1234-2 · 检查/);
  assert.match(items.innerHTML,/乙 \/ 批次 · 检查/)
});

test('creating a timer honors project defaults, explicit targets and the unselected state',async()=>{
  const experiments=['owner','abcdef12-1','bcdef123-2'].map((id,i)=>({id,name:'批次',project:i?'乙':'甲'}));
  const {window,open,pop}=await clock([],{experiments});
  await open('new');
  assert.match(pop.innerHTML,/value="owner" selected/);
  window.labClockDefaults=()=>({experiment:'select',label:'新计时'});
  await open('new');
  assert.match(pop.innerHTML,/选择进行中的实验/);
  assert.doesNotMatch(pop.innerHTML,/ selected/);
  assert.match(pop.innerHTML,/乙 \/ 批次 · abcdef12</);
  await open('new','abcdef12-1');
  assert.match(pop.innerHTML,/value="abcdef12-1" selected/);
  window.labClockDefaults=()=>({experiment:'bcdef123-2',label:'新计时'});
  for(const action of ['new','manage']){
    await open(action);
    assert.match(pop.innerHTML,/value="bcdef123-2" selected/)
  }
});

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

test('a read stuck since before sleep cannot trigger an alarm stopped on another device',async()=>{
  const rows=[timer('stopped')];
  const {window,delayNext,hide,sleep,tick,show,alarm,calls}=await clock(rows);
  const release=delayNext();
  window.on.focus();
  hide();sleep(1500);rows.length=0;
  await show();
  tick(2100);
  const falseAlarm=alarm.open;
  release();await settle();
  assert.equal(falseAlarm,false);
  assert.equal(alarm.shown,0);
  assert.deepEqual(calls,['GET','GET','GET']);
});

test('a stale read cannot undo the offline deadline correction when the monotonic clock slept',async()=>{
  const {window,delayNext,hide,sleep,show,alarm,signals}=await clock([timer('elapsed')]);
  const release=delayNext();
  window.on.focus();
  hide();sleep(1500);
  await show(true);
  release();await settle();
  assert.equal(alarm.open,true);
  assert.equal(signals.length,1);
});

test('a pause in flight is never replayed on wake and preserves the offline clock for other timers',async()=>{
  const rows=[timer('paused'),timer('running')];
  const {delayNext,pause,hide,sleep,show,alarm,items,calls}=await clock(rows);
  rows[0].paused=start+100;
  const release=delayNext(),write=pause();
  hide();sleep(1500);
  await show(true);
  assert.deepEqual(calls,['GET','POST']);
  release();await write;await settle();
  assert.deepEqual(calls,['GET','POST','GET']);
  assert.equal(alarm.open,true);
  assert.match(items.innerHTML,/running/);
  assert.doesNotMatch(items.innerHTML,/paused/);
});

test('a slow pause request does not delay another timer in the foreground',async()=>{
  const rows=[timer('paused'),timer('running')];
  const {delayNext,pause,tick,alarm,items,signals}=await clock(rows);
  rows[0].paused=start+100;
  const release=delayNext(),write=pause();
  tick(1000);
  const onTime=alarm.open,labels=items.innerHTML;
  release();await write;
  assert.equal(onTime,true);
  assert.match(labels,/running/);
  assert.doesNotMatch(labels,/paused/);
  assert.equal(alarm.open,true);
  tick(1000);
  assert.equal(signals.length,1);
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
