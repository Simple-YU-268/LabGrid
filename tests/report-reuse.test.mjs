import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import '../public/export.js';

const source={id:'original',name:'同名实验',state:'archived',project:'原项目',stepCount:1,items:[]};
const sibling={...source,id:'another',project:'另一项目'};
const read=name=>readFileSync(new URL('../public/'+name+'.js',import.meta.url),'utf8');
const nextTurn=()=>new Promise(resolve=>setImmediate(resolve));
const common={
  safe:String,icon:()=>'',addEventListener(){},LabMotion:{route:()=>()=>{}},URLSearchParams
};

test('only the report view offers a single rerun link, by timing review or the overview',async()=>{
  for(const timing of [undefined,{completed:1,timed:0,steps:[],adjusted:0,delayed:0}]){
    const run={...source,timing};
    const report={run,records:[],timers:[],files:[],generated:Date.now()};
    const nodes={'archive-content':new EventTarget(),'choose-run':{},'file-pop':{close(){}},'archive-status':{}};
    runInNewContext(read('review')+'\n'+read('archive'),{
      ...common,LabExport,dataChart:{inspect(){}},experimentId:run.id,location:{hash:'#report',search:'?experiment='+run.id},
      document:{getElementById:id=>nodes[id],querySelectorAll:()=>[]},
      LabFiles:{preview:()=>false,api:async(id,path)=>path==='experiments'?{runs:[sibling,run]}:report}
    });
    await nextTurn();
    const html=nodes['archive-content'].innerHTML;
    assert.equal(html.match(/再做一次/g)?.length,1);
    assert.match(html,/href="\/#again=original"/);
    assert.ok(html.includes('report-reuse"><h2>'+(timing?'用时复盘':'实验概况')+'</h2>'));
    const tables=LabExport.sections(report);
    for(const output of [LabExport.preview(tables),LabExport.markdown(tables)])
      assert.doesNotMatch(output,/再做一次|#again=/)
  }
});

async function dashboard(sourceId,runs){
  const opened=[],redirects=[],actions=[];
  const form={isConnected:true};
  const dialog=Object.assign(new EventTarget(),{
    querySelector:()=>form,showModal(){this.open=true},
    close(value){this.open=false;this.returnValue=value;this.dispatchEvent(new Event('close'))}
  });
  const nodes={head:{querySelectorAll:()=>[]},board:Object.assign(new EventTarget(),{contains:()=>false}),'run-form':dialog,'sync-error':{}};
  const location={hash:'#again='+sourceId,replace:path=>redirects.push(path),assign:path=>redirects.push(path)};
  let submit;
  runInNewContext(read('project-context')+'\n'+read('dashboard-views')+'\n'+read('dashboard'),{
    ...common,location,history:{replaceState:(_,__,hash)=>{location.hash=hash}},
    document:{getElementById:id=>nodes[id],addEventListener(){},querySelectorAll:()=>[],querySelector:()=>null},
    labAccount:{username:'user'},navigator:{},LabCalendar:{},executionUI:()=>({}),
    setInterval(){},setTimeout,clearTimeout,AbortController,
    labFetch:async(_,options)=>{
      if(options.body)actions.push(JSON.parse(options.body));
      return Response.json(options.body?{id:'created-copy'}:{runs,now:Date.now()})
    },
    quickRunUI:({mutate})=>{
      submit=()=>mutate({action:'create'},'已创建','execute');
      return {create:(_,__,x)=>{opened.push(x.id);dialog.showModal()}}
    }
  });
  await nextTurn();
  assert.equal(location.hash,'#runs');
  assert.equal(nodes['sync-error'].hidden,true);
  return {dialog,opened,redirects,actions,submit}
}

test('rerun uses the requested experiment, cancel returns to the report and success opens the new run',async()=>{
  const cancel=await dashboard(source.id,[sibling,source]);
  assert.deepEqual(cancel.opened,[source.id]);
  cancel.dialog.close();
  assert.deepEqual(cancel.redirects,['/archive.html?experiment=original&focus=again#report']);
  assert.deepEqual(cancel.actions,[]);
  const create=await dashboard(source.id,[sibling,source]);
  await create.submit();
  assert.deepEqual(create.redirects,['/?run=created-copy#execute']);
  assert.equal(create.actions.length,1)
});

test('missing, removed and empty report sources never fall back to a different experiment',async()=>{
  for(const runs of [[sibling],[sibling,{...source,deleted:1}],[sibling,{...source,stepCount:0}]]){
    const {dialog,opened,redirects,actions}=await dashboard(source.id,runs);
    assert.deepEqual(opened,[]);
    assert.match(dialog.innerHTML,/无法复用实验/);
    assert.doesNotMatch(dialog.innerHTML,/同名实验|type="submit"/);
    dialog.close();
    assert.deepEqual(redirects,[]);
    assert.deepEqual(actions,[])
  }
});
