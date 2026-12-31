import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import '../public/export.js';

const code=['review-source','review','archive'].map(file=>
 readFileSync(new URL('../public/'+file+'.js',import.meta.url),'utf8')).join('\n');
const flush=()=>new Promise(done=>setImmediate(done));
const runs=['owner','sample001','sample002','other','removed'].map((id,i)=>({
 id,project:i===3?'项目乙':'项目甲',name:'同名批次',deleted:i===4,state:i===2?'archived':'active',
 items:[],total:1,completed:0,steps:[],anomalies:[],metrics:[]
}));

// Run the actual archive loader and review panel against a scoped run list.
// The default owner is deliberately valid even if a link omits its baseline.
async function open(search,stale=false){
 const calls=[],handlers={},location={hash:'#report',search};
 const root=new EventTarget(),choose={},status={},message={insertAdjacentHTML(){}};
 root.prepend=item=>{root.firstElementChild=item};
 const content={setAttribute(){},removeAttribute(){}},add={focus(){}},download={};
 const fields={'#review-status':message,'#review-content':content,'#review-add':add,
  '[data-review-refresh]':{focus(){}},'[data-review-export]':download};
 const listen=(type,fn)=>handlers[type]=fn;
 const body={querySelector:q=>fields[q],querySelectorAll:()=>[],addEventListener:listen};
 const panel={isConnected:true,querySelector:q=>q==='summary'?{focus(){}}:body,
  addEventListener:listen,removeEventListener(){}};
 const nodes={'archive-content':root,'choose-run':choose,'file-pop':{close(){}},'archive-status':status,'batch-review':panel};
 const api=async(id,path)=>{
  calls.push([id,path]);
  if(path==='experiments')return {runs};
  return {run:runs.find(r=>r.id===id),files:[],timers:[],records:[],generated:1,revision:'r1'}
 };
 const labFetch=async(url,{headers})=>{
  const query=new URLSearchParams(url.split('?')[1]);
  const ids=[headers['X-Lab-Experiment'],...query.getAll('compare')];
  calls.push(ids);
  if(stale)return {ok:false,status:404};
  return {ok:true,json:async()=>({revision:'r1',batches:ids.map(id=>runs.find(b=>b.id===id)),generated:1})}
 };
 runInNewContext(code,{
  LabExport,LabFiles:{api,preview:()=>false},labFetch,location,history:{replaceState:(_,__,url)=>location.search=url.split('#')[0]},
  document:{getElementById:key=>nodes[key],querySelectorAll:()=>[]},addEventListener(){},safe:String,icon:()=>'',
  URLSearchParams,AbortController,setTimeout,clearTimeout,dataChart:{inspect(){}},LabMotion:{route:()=>()=>{}},
  experimentId:new URLSearchParams(search).get('experiment')??'owner'
 });
 await flush();
 assert.equal(status.textContent,'');
 if(panel.open){handlers.toggle();await flush()}
 return {calls,root,panel,content,add,download,message,handlers,location,choose}
}

test('a project comparison opens on the explicit baseline and preserves peer order across edits',async()=>{
 const q='?experiment=sample002&compare=other&compare=sample001&compare=owner';
 const {calls,root,panel,content,handlers,location,add,choose}=await open(q);
 assert.equal(root.firstElementChild,panel);
 assert.ok(panel.open);
 assert.equal(choose.value,'sample002');
 assert.deepEqual(calls,[['sample002','experiments'],['sample002','report'],['sample002','other','sample001','owner']]);
 assert.match(content.innerHTML,/sample002<\/strong><span>基准<\/span>/);
 assert.equal(add.disabled,true);
 handlers.click({target:{closest:()=>({hasAttribute:()=>false,dataset:{reviewRemove:'sample001'}})}});
 await flush();
 assert.deepEqual(calls.at(-1),['sample002','other','owner']);
 assert.equal(location.search,'?experiment=sample002&compare=other&compare=owner');
 assert.equal(add.disabled,false);
 add.value='sample001';handlers.change({target:add});await flush();
 assert.deepEqual(calls.at(-1),['sample002','other','owner','sample001']);
 assert.equal(location.search,'?experiment=sample002&compare=other&compare=owner&compare=sample001')
});

test('malformed, repeated, removed or out-of-scope batches never fall back to another selection',async()=>{
 for(const params of ['compare=other','experiment=owner&experiment=sample001&compare=other',
  'experiment=removed&compare=other','experiment=owner&compare=','experiment=owner&compare=owner',
  'experiment=owner&compare=other&compare=other','experiment=owner&compare=other&compare=foreign',
  'experiment=owner&compare=removed','experiment=owner&compare=other&recompute=old',
  'experiment=owner&compare=sample002&compare=other&compare=sample001&compare=removed']){
  const {root,calls,panel}=await open('?'+params);
  assert.match(root.innerHTML,/重新选择/,params);
  assert.equal(calls.length,1,params);
  assert.ok(!panel.open)
 }
});

test('a peer removed after opening the report blocks the comparison, while plain reports remain lazy',async()=>{
 const {calls,message,download}=await open('?experiment=owner&compare=sample001',true);
 assert.deepEqual(calls.slice(2),[['owner','sample001']]);
 assert.match(message.textContent,/已移除/);
 assert.equal(download.disabled,true);
 const plain=await open('?experiment=owner');
 assert.ok(!plain.panel.open);
 assert.equal(plain.calls.length,2)
});
