import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import '../public/data-model.js';
import '../public/result-model.js';

const read=name=>readFileSync(new URL('../public/'+name+'.js',import.meta.url),'utf8');
const chart=runInNewContext(read('data-chart')+'\ndataChart',{LabData,safe:String});
const create=runInNewContext(read('chart-recommendations')+'\n'+read('chart-workbench')+'\ncreateChartWorkbench',{LabData,dataChart:chart,safe:String,icon:()=>'',structuredClone});
const group={name:'组别',type:'category',unit:''},time={name:'时间',type:'number',unit:'h'};
const metric={name:'长度',type:'number',unit:'mm'};
const saved={id:'chart',datasetId:'run:run1',version:1,name:'趋势',
 config:{x:time,y:metric,group,kind:'line',aggregate:'mean',error:'sd',groupValues:['乙','甲']}};

test('rebinding live axes preserves the chart baseline, undo, redo and group order, never substituting another unit',async()=>{
 const view=create({button:()=>'',options:()=>'',request:async()=>({charts:[saved]})});
 const old={id:saved.datasetId,runId:'run1',source:true,columns:[group,time,metric],rows:[['乙','1','9']]};
 const next={...old,columns:[metric,group,time],rows:[['2','乙','1']]};
 await view.load(old);
 view.render(old,old.rows,[],false,false);
 view.change('kind','bar');
 view.change('error','sem');
 view.step(false);
 assert.deepEqual([...view.rebind(old,next)],[1,2,0]);
 const cfg=()=>view.current(next).config;
 assert.equal(cfg().kind,'bar');
 assert.deepEqual([cfg().x,cfg().y,cfg().group],[2,0,1]);
 assert.deepEqual([...cfg().groupValues],['乙','甲']);
 assert.ok(view.pending());
 view.step(false);
 assert.equal(cfg().kind,'line');
 assert.equal(cfg().y,0);
 assert.equal(view.pending(),false);
 view.step(true);view.step(true);
 assert.equal(cfg().error,'sem');
 assert.equal(cfg().x,2);
 const incompatible={...next,columns:[{...metric,unit:'cm'},group,time]};
 view.rebind(next,incompatible);
 assert.throws(()=>view.current(incompatible),/图表设置/);
 assert.match(view.render(incompatible,incompatible.rows,[],false,false),/长度 \[mm\]/)
});

// A minimal mounted data center exercises the real query, filters, sorting,
// draft and redraw logic. Only the network and browser controls are stubbed.
test('retry refreshes only the live table, remaps scalar filters and sort and returns to the corrected point',async()=>{
 const base=Array.from({length:9},(_,i)=>({name:'固定列'+i,type:'text',unit:''}));
 const row=(key,...fields)=>['实验','同名步骤','','已完成','','','v1','run1',key,...fields];
 const before={source:true,id:saved.datasetId,runId:'run1',links:['run1'],columns:[...base,group,time,metric],
  rows:[row('a','甲','2','6'),row('b','乙','0','7'),row('c','甲','1','8')],sources:[{},{},{}],resultToken:'old'};
 const after={...before,columns:[...base,metric,group,time],
  rows:[row('b','7','乙','0'),row('c','8','甲','1'),row('a','3','甲','2')],
  fieldMap:[{9:'v'},{9:'v'},{9:'v'}],resultToken:'new'};
 let reads=0,index,rows,config;
 const handlers={},controls={},ready=Promise.withResolvers();
 const root={isConnected:true,dataset:{},setAttribute(){},removeAttribute(){ready.resolve()},
  addEventListener:(type,fn)=>handlers[type]=fn,
  querySelector:key=>key==='[data-chart-source]'?{dataset:{metric:String(config.y)}}:null};
 const document={createElement:()=>root,addEventListener(){},
  getElementById:key=>controls[key]??={focus(){},dataset:{}}};
 const dataChart={...chart,restoreSource:(_,i)=>{index=i;return true},
  render:(cols,data,cfg)=>{rows=data;config=cfg;return 'live chart'}};
 const labFetch=async path=>{
  if(path==='/api/charts')return {ok:true,json:async()=>({charts:[saved]})};
  assert.equal(path,'/api/datasets?source=run1');
  if(++reads===2||reads===4)throw TypeError('Failed to fetch');
  return {ok:true,json:async()=>reads===1?before:after}
 };
 const ctx={LabData,LabResults,document,dataChart,labFetch,icon:()=>'',safe:String,
  addEventListener(){},setInterval(){},setTimeout,clearTimeout,AbortController,
  location:{search:''},URLSearchParams,window:{innerWidth:1024}};
 const center=runInNewContext(read('chart-recommendations')+'\n'+read('chart-workbench')+'\n'+read('dataset-views')+'\n'+read('datasets')+'\ndataCenter',ctx);
 center.mount({replaceChildren(){}},[{id:'run1',name:'实验'}],'run1');
 await ready.promise;
 const change=(id,value,type='change')=>handlers[type]({target:Object.assign(document.getElementById('dc-'+id),{value})});
 change('match','9');
 change('query','同名','input');
 change('chart-name','未保存的配置','input');
 handlers.change({target:{dataset:{plot:'error'},value:'sem'}});
 handlers.click({target:{closest:s=>s==='[data-dc]'?{dataset:{dc:'sort',index:'10'},closest:()=>null}:null}});
 await new Promise(resolve=>setImmediate(resolve));
 const target={id:'run1',key:'a',fieldId:'v'};
 await center.refreshReading(target);
 assert.match(root.innerHTML,/重新读取/);
 assert.doesNotMatch(root.innerHTML,/live chart/);
 assert.match(controls['dc-error'].textContent,/已保存.*检查网络/);
 assert.doesNotMatch(controls['dc-error'].textContent,/Failed to fetch/);
 await center.refreshReading(target);
 assert.deepEqual(rows.map(r=>r[8]),['c','a']);
 assert.equal(rows[1][config.y],'3');
 assert.equal(index,2);
 assert.equal(config.error,'sem');
 assert.deepEqual([...config.groupValues],['乙','甲']);
 assert.match(root.innerHTML,/value="同名"/);
 assert.match(root.innerHTML,/value="未保存的配置"/);
 assert.match(root.innerHTML,/value="10" selected>组别/);
 assert.equal(reads,3);
 await center.refreshReading({...target,saved:false});
 assert.match(controls['dc-error'].textContent,/数据尚未刷新/);
 assert.doesNotMatch(controls['dc-error'].textContent,/已保存/);
 assert.match(root.innerHTML,/重新读取/);
 root.isConnected=false;
 await center.refreshReading(target);
 assert.equal(reads,4)
});
