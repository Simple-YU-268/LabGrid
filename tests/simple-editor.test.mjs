import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {Schedule} from '../server/schedule.mjs';

const list=runInNewContext(readFileSync(new URL('../public/step-list.js',import.meta.url),'utf8')+'\nStepList',{Schedule});
const workflow=()=>{
 const doc=Schedule.base('2027-03-01T09:00');
 doc.nodes=doc.nodes.slice(0,3).map((n,i,nodes)=>({...n,
  mode:i?'after':'relative',base:i?nodes[i-1].key:'',offset:[-20,10,0][i],
  len:10,count:i===1?2:1,gap:25,alerts:[15]}));
 return doc
};
const keys=doc=>Array.from(list.chain(doc),n=>n.key);

test('linear editing follows dependencies, preserves IDs, form fields and repeat timing',()=>{
 const doc=workflow(),field={id:'q',type:'text',label:'Name',required:false};
 doc.nodes[0].recordFields=[field];
 doc.nodes.reverse();
 assert.deepEqual(keys(doc),['prep','seed','start']);
 list.move(doc,'prep','start');
 assert.deepEqual(keys(doc),['seed','start','prep']);
 assert.deepEqual(Array.from(doc.nodes,n=>n.offset),[-20,10,0]);
 assert.equal(doc.nodes[2].recordFields[0],field);
 assert.deepEqual(Schedule.calc(doc).list.map(x=>x.start.slice(-5)),['08:40','09:05','09:25','09:35']);
 list.remove(doc,'start');
 assert.deepEqual(keys(doc),['seed','prep']);
 list.remove(doc,'seed');
 assert.equal(doc.nodes[0].mode,'relative');
 assert.equal(doc.nodes[0].offset,-20);
 assert.equal(Schedule.calc(doc).list[0].start,'2027-03-01T08:40')
});

test('a parallel lane, fixed time, second anchor or decision is never flattened by reordering',()=>{
 for(const patch of [{mode:'parallel'},{mode:'fixed'},{mode:'relative'},{flow:{condition:{label:'Q',op:'manual',value:null}}}]){
  const doc=workflow();
  Object.assign(doc.nodes[1],patch);
  const original=structuredClone(doc);
  assert.equal(list.chain(doc),null);
  assert.throws(()=>list.move(doc,'prep','start'),/流程图/);
  assert.deepEqual(doc,original)
 }
});

test('defaults apply to new steps and matching existing steps only on request',()=>{
 const doc=workflow();
 doc.nodes[1].alertOverride=true;
 doc.nodes[2].alerts=[30];
 list.setDefaults(doc,[],true);
 assert.deepEqual(Array.from(doc.nodes,n=>Array.from(n.alerts)),[[],[15],[30]]);
 list.setDefaults(doc,[10,0],false);
 assert.deepEqual(Array.from(doc.nodes[0].alerts),[]);
 const times=list.defaults(doc);
 times.push(120);
 assert.deepEqual(Array.from(doc.defaultAlerts),[10,0]);
 assert.equal(Schedule.calc(doc).alerts.length,3)
});
