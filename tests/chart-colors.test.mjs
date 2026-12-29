import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import '../public/data-model.js';

const read=file=>readFileSync(new URL('../public/'+file,import.meta.url),'utf8');
const {render,swatch}=runInNewContext(read('data-chart.js')+'\ndataChart;', {LabData,safe:String});
const slots=Array.from({length:8},(_,i)=>i);
const shape=svg=>svg.match(/ d="([^"]+)"/)[1];
function luminance(hex){
 const [r,g,b]=hex.slice(1).match(/../g).map(s=>parseInt(s,16)/255).map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4);
 return .2126*r+.7152*g+.0722*b
}
function contrast(a,b){
 const l=[a,b].map(luminance);
 return (Math.max(...l)+.05)/(Math.min(...l)+.05)
}
test('eight distinct series and picker markers maintain graphical contrast in each theme',()=>{
 const surfaces=[...read('appearance.css').matchAll(/:root\s*\{([^}]+)\}/g)].slice(0,2);
 const dark=read('chart-view.css');
 const symbols=slots.map(swatch);
 assert.equal(new Set(symbols.map(shape)).size,8);
 for(const [i,[,css]] of surfaces.entries()){
  const colors=symbols.map(svg=>{
   const [,key,light]=svg.match(/var\((--series-\d),(#\w{6})\)/);
   return i?dark.match(new RegExp(key+':(#\\w{6})'))[1]:light
  });
  assert.equal(new Set(colors).size,8);
  for(const role of ['surface','soft','warning-bg']){
   const background=css.match(new RegExp('--'+role+':(#\\w{6})'))[1];
   for(const color of colors)assert.ok(contrast(color,background)>=3,color+' on '+background)
  }
 }
});
test('saved groups keep their symbol across line, scatter and bar plots when a group is missing',()=>{
 const columns=[{name:'x',type:'number'},{name:'y',type:'number'},{name:'group',type:'category'}];
 const groups=slots.map(i=>'group '+i),rows=slots.filter(i=>i!==1).map(i=>['0',String(i),groups[i]]);
 for(const kind of ['line','scatter','bar']){
  const html=render(columns,rows.toReversed(),{x:0,y:1,group:2,groupValues:groups,aggregate:'mean',kind});
  const symbols=Array.from(html.matchAll(/<path class="dc-symbol" d="([^"]+)"/g),m=>m[1]);
  assert.deepEqual(symbols,slots.filter(i=>i!==1).map(i=>shape(swatch(i))));
  for(const i of slots)assert.equal(html.includes(swatch(i)),i!==1);
  assert.equal(html.match(/data-point="/g).length,7)
 }
});
