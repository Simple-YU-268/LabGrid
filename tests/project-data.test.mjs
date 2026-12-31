import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {runInNewContext} from 'node:vm';
import '../public/result-model.js';

// Exercise the same scope used by both lists, without a running server.
const source=readFileSync(new URL('../public/datasets.js',import.meta.url),'utf8');
const scopeFor=runInNewContext(source+'\nprojectDataScope',{
 LabData:{},LabResults,createChartWorkbench:()=>({}),document:{addEventListener(){}},addEventListener(){},setInterval(){}
});
const runs=[
 {id:'a',project:'甲',name:'色卡'},
 {id:'ab',project:'乙',name:'色卡'},
 {id:'b',project:'乙',name:'色卡',state:'archived'},
 {id:'c',project:'乙',name:'色卡',deleted:123}
];
const cards=[
 {id:'r1',name:'甲图',links:['a']},
 {id:'r2',name:'乙图',links:['ab']},
 {id:'r3',name:'复盘',links:['a','ab','b']},
 {id:'r4',name:'单独保存',links:[]},
 {id:'r5',name:'已移除',links:['c']},
 {id:'r6',name:'归档',links:['b']}
];
const ids=(scope,q='')=>cards.filter(item=>scope.matches(item,q)).map(item=>item.id);
test('project lists intersect current experiment IDs, retain cross-project snapshots once and leave originals intact',()=>{
 const copy=structuredClone(cards);
 const chosen=scopeFor(runs,'乙','ab');
 assert.deepEqual(ids(chosen),['r2','r3']);
 assert.equal(chosen.crossProject(cards[2]),true);
 assert.equal(chosen.crossProject(cards[1]),false);
 assert.deepEqual(ids(scopeFor(runs,'乙','')),['r2','r3','r6']);
 assert.deepEqual(ids(scopeFor(runs,'','a')),['r1','r3']);
 assert.deepEqual(ids(scopeFor(runs,'','')),['r1','r2','r3','r4','r5','r6']);
 assert.deepEqual(copy,cards)
});
test('search can narrow a scope by result name or linked project, run and short number',()=>{
 const scope=scopeFor(runs,'乙','',r=>r.name+' · '+r.id);
 assert.deepEqual(ids(scope,' 复盘  '),['r3']);
 assert.deepEqual(ids(scope,'甲'),['r3']);
 assert.deepEqual(ids(scope,'色卡 · AB'),['r2','r3']);
 assert.deepEqual(ids(scope,'单独保存'),[])
});
test('project and stale run scopes cannot silently request account-wide statistics',()=>{
 assert.equal(scopeFor(runs,'','').canSummarize,true);
 assert.equal(scopeFor(runs,'乙','ab').canSummarize,true);
 assert.equal(scopeFor(runs,'乙','').canSummarize,false);
 assert.equal(scopeFor(runs,'乙','').canSummarizeProject,true);
 assert.equal(scopeFor(runs,'乙','ab').canSummarizeProject,false);
 assert.equal(scopeFor(runs,'','').canSummarizeProject,false);
 assert.equal(scopeFor(runs,'旧项目','').canSummarizeProject,false);
 for(const [project,id] of [['乙','a'],['乙','c'],['','c'],['','gone'],['旧项目','']]){
  const scope=scopeFor(runs,project,id);
  assert.equal(scope.canSummarize,false);
  assert.deepEqual(ids(scope),[])
 }
});
