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
 const motion=runInNewContext(common+'\nLabMotion',{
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
 return {motion,media,list,row,animations,events}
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
