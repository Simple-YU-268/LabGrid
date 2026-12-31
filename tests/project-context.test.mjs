import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const script=readFileSync(new URL('../public/project-context.js',import.meta.url),'utf8');

function setup(initial=null){
 let stored=initial,auth='login1',scrollY=440;
 const sessionStorage={getItem:()=>stored,setItem:(_,value)=>stored=value,removeItem:()=>stored=null};
 const localStorage={getItem:()=>auth};
 const window={scrollY,innerHeight:700,scrollTo:({top})=>scrollY=top};
 const context=runInNewContext(script+'\nprojectContext',{sessionStorage,localStorage,window});
 return {context,scroll:()=>scrollY,login:()=>{auth='login2';scrollY=0},stored:()=>stored}
}

test('project preferences and history bookmarks expire on account changes and re-login',()=>{
 const tab=setup(),a=tab.context('alice');
 a.state.project='甲';a.state.query='卡片';a.persist();
 const mark=a.bookmark('甲');
 assert.equal(tab.context('alice').state.query,'卡片');
 assert.equal(setup().context('alice').state.project,undefined);
 assert.equal(tab.context('bob').owns(mark),false);
 assert.equal(tab.context('bob').state.project,undefined);
 a.persist();tab.login();
 assert.equal(tab.context('alice').owns(mark),false);
 a.persist();
 assert.equal(tab.stored(),null)
});

test('malformed state and disabled session storage do not block work',()=>{
 for(const stored of ['broken',...['[]','null','7','"bad"'].map(state=>
  '{"state":'+state+',"scope":"alice","auth":"login1"}')]){
  const view=setup(stored).context('alice');
  assert.equal(Object.keys(view.state).length,0);
  view.state.project='ok';view.persist()
 }
 const view=runInNewContext(script+'\nprojectContext("no-storage")',{});
 view.state.project='乙';view.persist();
 assert.equal(view.state.project,'乙')
});

test('a saved card anchor restores once after reordering without shifting focus to a neighbour',()=>{
 const tab=setup(),ctx=tab.context('a');
 const hit=[];
 const link=id=>({dataset:{},closest:()=>null,getAttribute:()=>'/editor.html?experiment='+id,
  focus:()=>hit.push(id),getBoundingClientRect:()=>({top:60,bottom:100})});
 const board={contains:()=>true,querySelectorAll:()=>[link('A'),link('B')]};
 ctx.capture(board,{closest:()=>link('B')});
 const next=tab.context('a');
 next.restore(board);next.restore(board);
 assert.equal(tab.scroll(),440);assert.deepEqual(hit,['B']);
 next.capture(board,{closest:()=>link('C')});next.restore(board);
 assert.deepEqual(hit,['B'])
});

test('matching names get a unique short ID or a full ID when prefixes collide',()=>{
 const names=runInNewContext(script+'\nexperimentNames',{});
 const runs=['12345678a','12345678b','987654321','removed','unique'].map((id,i)=>({
  id,name:i>=3?'unique':'same',deleted:i===3
 }));
 assert.deepEqual(runs.map(names(runs)),['same · 12345678a','same · 12345678b','same · 98765432','unique','unique'])
});

test('return from a comparison restores the project action without inventing an experiment ID',()=>{
 const tab=setup(),ctx=tab.context('a');
 const focused=[];
 const button=action=>({dataset:{do:action},getAttribute:()=>null,closest:()=>null,
  focus:()=>focused.push(action),getBoundingClientRect:()=>({top:40,bottom:84})});
 const board={contains:()=>true,querySelectorAll:()=>[button('new'),button('compareBatches')]};
 ctx.capture(board,{closest:()=>button('compareBatches')});
 tab.context('a').restore(board);
 assert.deepEqual(focused,['compareBatches'])
});
