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

test('primary, secondary, selected, warning and error text stay readable in both themes',()=>{
 const palettes=[...css.matchAll(/:root\s*\{([^}]+)\}/g)].slice(0,2);
 assert.equal(palettes.length,2);
 for(const [,block] of palettes){
  const colors=Object.fromEntries([...block.matchAll(/--([\w-]+):(#\w{6})/g)].map(m=>[m[1],m[2]]));
  for(const [a,b] of [['ink','surface'],['ink','soft'],['muted','surface'],['muted','bg'],['muted','track'],
    ['sea','surface'],['sea','wash'],['on-accent','sea'],['yellow','sand'],['red','error-wash'],['red','surface']]){
   const value=ratio(colors[a],colors[b]);
   assert.ok(value>=4.5,`${a} on ${b}: ${value}`)
  }
  for(const role of ['focus','control-line'])assert.ok(ratio(colors[role],colors.surface)>=3)
 }
 assert.ok(ratio('#d2eee5','#0d4941')>=4.5);
 assert.ok(ratio('#0b4739','#ccf4e4')>=4.5);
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
