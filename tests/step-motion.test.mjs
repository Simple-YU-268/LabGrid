import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const common=readFileSync(new URL('../public/common.js',import.meta.url),'utf8');
function setup(activation){
 const events={};
 const animations=[];
 const dom={addEventListener(){},setAttribute(){},append(){},dataset:{}};
 const media={matches:true,addEventListener(type,fn){assert.equal(type,'change');this.change=fn}};
 const {motion,icon,document}=runInNewContext(common+'\n({motion:LabMotion,icon,document})',{
  document:{getElementById:()=>dom,createElement:()=>({...dom}),body:dom},window:dom,addEventListener(type,fn){events[type]=fn},navigation:{activation},
  location:{search:''},URLSearchParams,matchMedia(query){
   assert.match(query,/prefers-reduced-motion: no-preference/);
   return media
  }
 });
 const list={top:100,rows:[],animate(){},getBoundingClientRect(){return {top:this.top}},querySelectorAll(){return this.rows}};
 const row=(key,y)=>({
  contains:()=>false,dataset:{key},getBoundingClientRect:()=>({top:list.top+y}),
  animate(frames,options){
   const animation={key,frames,options,id:options.id,cancelled:false,cancel(){this.cancelled=true;this.oncancel?.()}};
   animations.push(animation);
   return animation
  }
 });
 return {motion,media,list,row,animations,events,icon,document}
}

test('reorder tracks rebuilt steps by key and ignores scrolling, unchanged and new rows',()=>{
 const {motion,list,row,animations}=setup();
 list.rows=[row('a',0),row('b',55),row('c',110)];
 const finish=motion.beforeMove(list,'.node');
 list.top=-125;
 list.rows=[row('b',0),row('a',55),row('c',110),row('d',165)];
 finish();
 assert.deepEqual(animations.map(a=>[a.key,a.frames[0].translate]),[['b','0 55px'],['a','0 -55px']])
});

test('repeat actions replace active animations and reducing motion immediately cancels the rest',()=>{
 const {motion,list,row,media,animations}=setup();
 const first=row('a',0);
 list.rows=[first,row('b',400)];
 motion.enter(first);
 const finish=motion.beforeMove(list,'.qr-row');
 assert.equal(animations[0].cancelled,true);
 list.rows=[row('b',0),row('a',55)];
 finish();
 assert.equal(animations[1].frames[0].translate,'0 14px');
 animations[1].onfinish();
 media.matches=false;
 media.change();
 assert.equal(animations[1].cancelled,false);
 assert.equal(animations[2].cancelled,true);
 list.getBoundingClientRect=()=>assert.fail('no motion should skip layout reads');
 motion.enter(first);
 motion.beforeMove(list,'.qr-row')();
 assert.equal(animations.length,3);
 media.matches=true;
 media.change();
 motion.beforeMove({},'.qr-row')();
 motion.enter({});
 motion.enter(first);
 assert.equal(animations.length,4)
});

test('view changes play once, including link navigation but not reloads or refreshes',()=>{
 for(const type of [undefined,'push','reload']){
  const {motion,animations,row}=setup(type&&{navigationType:type,from:{}});
  const show=motion.route(),board=row('board',0);
  show('today',board);show('today',board);
  const initial=type==='push'?1:0;
  assert.equal(animations.length,initial);
  show('calendar',board);show('calendar',board);show('data',board);
  assert.equal(animations.length,initial+2);
  assert.equal(animations.at(-2).cancelled,true);
  assert.equal(animations.at(-1).id,'lab-page')
 }
});

test('calendar keeps time direction, chart preserves geometry, and print or reduced motion stops all',()=>{
 const {motion,animations,row,media,events}=setup();
 const content=row('calendar',0),series=row('series',0);
 motion.calendar(content,7);
 motion.calendar(content,-7);
 assert.equal(animations[0].frames[0].translate,'8px 0');
 assert.equal(animations[1].frames[0].translate,'-8px 0');
 motion.chart(series);
 assert.deepEqual(Object.keys(animations[2].frames[0]),['opacity']);
 events.beforeprint();
 assert.ok(animations.every(a=>a.cancelled));
 media.matches=false;
 motion.page(content);motion.calendar(content,1);motion.chart(series);
 assert.equal(animations.length,3)
});

test('backgrounding cancels running feedback, without replay on return',()=>{
 const {motion,animations,row,events,document}=setup();
 const day=row('day',0);
 motion.datePicked(day);
 assert.equal(animations[0].id,'lab-date');
 document.hidden=true;
 events.visibilitychange();
 assert.equal(animations[0].cancelled,true);
 motion.datePicked(day);
 motion.page(day);
 document.hidden=false;
 events.visibilitychange();
 assert.equal(animations.length,1);
 motion.datePicked(day);
 assert.equal(animations.length,2)
});

test('tab details can animate independently without splitting ordinary icons',()=>{
 const {icon}=setup();
 for(const [name,count] of [['today',1],['cal',3],['chart',3],['play',0],['flask',0]]){
  const plain=icon(name),tab=icon(name,true);
  assert.equal(plain.match(/<path /g).length,1);
  assert.equal((tab.match(/pathLength="1"/g)||[]).length,count);
  const geometry=svg=>Array.from(svg.matchAll(/<path d="([^"]+)"/g),m=>m[1]).join('');
  assert.equal(geometry(plain),geometry(tab));
  assert.match(tab,/aria-hidden="true"/)
 }
 assert.equal(icon('unknown',true),'')
});

test('tab feedback cancels only the previous icon and respects visibility and live preferences',()=>{
 const {motion,row,animations,media,document}=setup();
 const marks=[0,1,2].map(i=>row(i,0));
 const svg=Object.assign(row('svg',0),{querySelectorAll:()=>marks});
 const tab=hash=>({hash,querySelector:()=>svg});
 motion.enter(row('step',0));
 motion.selectTab(tab('#data'));
 const bars=animations.slice(1);
 assert.deepEqual(bars.map(a=>a.key),[0,1,2]);
 for(const a of bars){
  assert.equal(a.id,'lab-tab');
  assert.ok(a.options.duration<=210);
  assert.equal(a.frames.at(-1).strokeDashoffset,0);
  const times=a.frames.map(f=>f.offset??1).slice(1);
  assert.ok(times.every((t,i)=>t<=1&&t>=(times[i-1]??0)))
 }
 motion.selectTab(tab('#calendar'));
 assert.ok(bars.every(a=>a.cancelled));
 assert.equal(animations[0].cancelled,false);
 assert.equal(animations.at(-1).frames.at(-1).opacity,1);
 motion.selectTab(tab('#execute'));
 assert.ok(animations.slice(4,7).every(a=>a.cancelled));
 assert.equal(animations.at(-1).frames.at(-1).transform,'none');
 document.hidden=true;
 motion.selectTab(tab('#runs'));
 assert.equal(animations.length,8);
 assert.equal(animations.at(-1).cancelled,true);
 document.hidden=false;
 motion.selectTab(tab('#runs'));
 media.matches=false;
 media.change();
 assert.ok(animations.every(a=>a.cancelled));
 motion.selectTab(tab('#today'));
 assert.equal(animations.length,9)
});
