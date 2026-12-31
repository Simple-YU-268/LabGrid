import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';

const script=readFileSync(new URL('../public/execution.js',import.meta.url),'utf8');
const run=(id,project,start=1)=>({id,project,name:'色卡',state:'active',version:3,
 items:[{step:'x',key:'x-2',title:'核对',start,fieldCount:1}]});
const a=run('a','甲'),b=run('b','乙'),c=run('c','乙',2);

function workspace(){
 let change,html,form,scope;
 const events={addEventListener(){}};
 const dialog={...events,open:true,querySelector:s=>s==='form'?{isConnected:true}:null};
 const board={addEventListener(type,listener){if(type==='change')change=listener}};
 const create=runInNewContext(script+'\nexecutionUI',{
  document:events,addEventListener(){},navigator:{},recordInputs:()=>({}),
  icon:()=>'',safe:String,LabCalendar:{late:()=>false},URLSearchParams,
  labFetch:async()=>({ok:true,json:async()=>({version:3,history:[]})})
 });
 const render=()=>html=ui.page(scope.list,{project:scope.project,picker:'<select id="project"></select>'});
 const ui=create({$:id=>id==='board'?board:dialog,render,nameOf:r=>r.name+' · '+r.id,
  now:()=>1,time:String,date:String,head:()=>'',clocks:()=>'',entry:()=>'',empty:()=>'',
  options:rows=>rows.map(([,text])=>text).join('|'),showForm:(_,content)=>form=content,
  btn:(action,t,i,css,attrs)=>'<button data-do="'+action+'" '+attrs+'>'+t+'</button>'});
 return {
  page(list,project,runId){scope={list,project};return ui.page(list,{project,runId,picker:'<select id="project"></select>'})},
  select(value){change({target:{id:'exec-run',value}});return html},
  async notify(target){
   scope={list:[target],project:target.project};
   const done={...target.items[0],done:true};
   await ui.openStep(target,done,done.start,()=>assert.fail('notification failed'));
   return {html,form}
  }
 }
}

test('execution scopes same-name runs, retains explicit selection on refresh and resets on project change',()=>{
 const w=workspace();
 const page=w.page([b,c],'乙','c');
 assert.match(page,/id="project"/);
 assert.match(page,/乙 \/ 色卡 · c/);
 assert.doesNotMatch(page,/data-id="b"/);
 assert.match(w.page([b,c],'乙'),/data-do="fill" data-id="c"/);
 assert.match(w.select('b'),/data-do="fill" data-id="b"/);
 assert.match(w.page([a],'甲'),/data-do="fill" data-id="a"/);
 const empty=w.page([],'丙');
 assert.match(empty,/data-do="new"/);
 assert.doesNotMatch(empty,/data-do="fill"/)
});

test('a stale link or removed execution target never silently starts a different experiment',()=>{
 const w=workspace();
 w.page([b,c],'乙','c');
 for(const page of [w.page([b],'乙'),w.page([a,b],'','missing-link'),w.page([b],'')]){
  assert.match(page,/原实验不可用/);
  assert.doesNotMatch(page,/data-do="(fill|records|mark)"|missing-link/)
 }
 assert.match(w.select(''),/data-do="fill" data-id="b"/)
});

test('an explicit step notification can cross project scopes and labels the history with its actual run',async()=>{
 const w=workspace();
 w.page([b,c],'乙','c');
 const {html,form}=await w.notify(a);
 assert.match(html,/data-do="records" data-id="a"/);
 assert.match(form,/甲 \/ 色卡 · a/);
 assert.doesNotMatch(form,/乙 \/ 色卡/)
});
