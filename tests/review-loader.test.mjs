import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import '../public/export.js';

const read=file=>readFileSync(new URL('../public/'+file,import.meta.url),'utf8');
const code=read('review-source.js')+'\n'+read('review.js')+'\nLabReview';
const flush=()=>new Promise(done=>setImmediate(done));

// Deliberately let a cancelled response complete after its replacement.
function start(search=''){
 const pending=[],handlers={},status={
  set textContent(label){this.label=label;this.markup=''},
  insertAdjacentHTML(_,text){this.markup+=text}
 };
 const content={setAttribute(){this.busy=true},removeAttribute(){this.busy=false}};
 const nodes={'#review-status':status,'#review-content':content,'#review-add':{},
  '[data-review-refresh]':{},'[data-review-export]':{}};
 const body={querySelector:s=>nodes[s],querySelectorAll:()=>[],addEventListener(){}};
 const panel={open:true,isConnected:true,querySelector:()=>body,
  addEventListener:(event,fn)=>handlers[event]=fn,removeEventListener(){}};
 const review=runInNewContext(code,{LabExport,safe:String,icon:()=>'',location:{search},
  URLSearchParams,AbortController,setTimeout,clearTimeout,
  labFetch:(url,{signal})=>new Promise(resolve=>pending.push({url,signal,resolve}))});
 const instance=review.mount(panel,{id:'base'},[],b=>b.name);
 const toggle=open=>{panel.open=open;handlers.toggle()};
 return {pending,content,status,toggle,instance}
}

test('only the latest review owns its loading message and busy state',async()=>{
 const {pending,content,status,toggle,instance}=start();
 toggle(true);
 assert.match(status.label,/正在读取复盘/);
 assert.match(status.markup,/aria-hidden="true"/);
 const latest=instance.refresh();
 assert.ok(pending[0].signal.aborted);
 pending[0].resolve({ok:false,status:404});await flush();
 assert.match(status.markup,/rs-flow/);
 assert.equal(content.busy,true);
 pending[1].resolve({ok:false,status:413});await latest;
 assert.match(status.label,/减少对比批次/);
 assert.equal(status.markup,'');
 assert.equal(content.busy,false)
});

test('closing and reopening a saved comparison cancels the old read and retries the same selection',async()=>{
 const {pending,status,toggle,instance}=start('?recompute=saved');
 toggle(true);
 assert.match(status.label,/已存对比/);
 toggle(false);
 assert.ok(pending[0].signal.aborted);
 assert.equal(status.markup,'');
 toggle(true);
 assert.equal(pending[1].url,'/api/results?reviews=1&id=saved');
 pending[0].resolve({ok:false});await flush();
 assert.match(status.markup,/rs-flow/);
 instance.dispose();
 assert.ok(pending[1].signal.aborted);
 pending[1].resolve({ok:false});await flush();
 assert.equal(status.markup,'');
 assert.equal(status.label,'')
});
