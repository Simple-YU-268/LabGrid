import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';
import {fixture} from './lab-fixture.mjs';

const dir=new URL('../public/',import.meta.url);
const read=name=>readFileSync(new URL(name,dir),'utf8');
const css=read('appearance.css');
const stylesheets=readdirSync(dir).filter(f=>f.endsWith('.css'));
function luminance(hex){
 const [r,g,b]=hex.slice(1).match(/../g).map(s=>parseInt(s,16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
 return .2126*r+.7152*g+.0722*b
}
function ratio(a,b){
 const values=[a,b].map(luminance);
 return (Math.max(...values)+.05)/(Math.min(...values)+.05)
}

test('semantic colors maintain text and control contrast in both themes',()=>{
 const palettes=[...css.matchAll(/:root\s*\{([^}]+)\}/g)].slice(0,2);
 assert.equal(palettes.length,2);
 for(const [,block] of palettes){
  const colors=Object.fromEntries([...block.matchAll(/--([\w-]+):(#\w{6})/g)].map(m=>[m[1],m[2]]));
  const text=(a,b)=>{
   const value=ratio(colors[a],colors[b]);
   assert.ok(value>=4.5,`${a} on ${b}: ${value}`)
  };
  for(const bg of ['bg','surface','soft','track']){
   for(const role of ['ink','muted','primary','warning','error','success','purple','teal'])text(role,bg)
  }
  for(const bg of ['field-fill','field-raised']){
   for(const role of ['ink','muted','primary','error'])text(role,bg);
   assert.ok(ratio(colors.focus,colors[bg])>=3,'focus on '+bg);
  }
  for(const role of ['primary','success','warning','error','purple','teal']){
   text(role,role+'-bg');text('ink',role+'-bg');text('muted',role+'-bg')
  }
  for(const fill of ['primary','primary-hover','primary-pressed'])text('on-primary',fill);
  for(const role of ['focus','control-line']){
   for(const bg of ['bg','surface','soft'])assert.ok(ratio(colors[role],colors[bg])>=3,role+' on '+bg)
  }
 }
 assert.match(css,/--info:var\(--primary\)/);
 for(const file of stylesheets)assert.doesNotMatch(read(file),/--([\w-]+):\s*var\(--\1\)/,file)
});

test('shared appearance is anonymous and linked on all pages including the offline shell',async t=>{
 const f=fixture(t);
 const res=await f.raw(null,'/appearance.css');
 assert.equal(res.status,200);
 assert.match(res.headers.get('content-type'),/^text\/css/);
 assert.equal(await res.text(),css);
 for(const file of readdirSync(dir).filter(f=>f.endsWith('.html'))){
  const html=read(file);
  assert.equal(html.split('href="/appearance.css"').length,2,file);
  assert.doesNotMatch(html,/user-scalable=no|maximum-scale=/,file)
 }
});
