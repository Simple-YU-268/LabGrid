import test from 'node:test';
import assert from 'node:assert/strict';
import {runInNewContext} from 'node:vm';
import {readFileSync} from 'node:fs';
import {fixture} from './lab-fixture.mjs';
import '../public/data-model.js';

const source=file=>readFileSync(new URL('../public/'+file+'.js',import.meta.url),'utf8');
const chart=runInNewContext(source('common').split('const paths=')[0]+source('data-chart')+'\ndataChart',{LabData});
const create=runInNewContext(source('chart-recommendations')+'\n'+source('chart-workbench')+'\ncreateChartWorkbench',{LabData,dataChart:chart,safe:String,icon:()=>''});
const columns=['实验 ID','组别','样品编号','重复','时间','长度'].map((name,i)=>
 ({name,type:['text','category','sample','repeat','number','number'][i],unit:['','','','','h','mm'][i]}));
const samples={run:0,group:1,sample:2,repeat:3,metrics:[5]};
const rows=[
 ['r1','A','01','1','0','0'],['r1','A','01','2','0','2'],['r1','A','02','1','0','9'],
 ['r1','A','03','1','0',''],['r1','A','01','1','1','5'],['r2','A','01','1','0','7'],
 ['r2','B','01','1','0','6'],['r2','B','','1','0','999']
];
const config={kind:'scatter',aggregate:'sample',group:1,x:4,y:5,error:'sem'};
const origins=new Map(rows.map((r,i)=>[r,i]));

test('sample estimates weight one mean per sample and retain all underlying rows',()=>{
 const data=chart.analyze(columns,rows.slice(0,5),config,{samples,origins});
 assert.equal(data.summary.sampleCount,2);
 assert.equal(data.summary.rowCount,4);
 assert.equal(data.skipped,1);
 const [first,second]=data.series[0].points;
 // Two readings 0 and 2 count as one sample with mean 1. The other sample is 9.
 assert.equal(first.n,2);assert.equal(first.py,5);
 assert.equal(first.rowCount,3);
 assert.equal(first.margin,4);
 assert.deepEqual([...first.sources],[0,1,2]);
 assert.equal(second.n,1);assert.equal(second.margin,null);
 const raw=chart.analyze(columns,rows.slice(0,5),{...config,aggregate:'mean'},{samples});
 assert.equal(raw.points[0].n,3);
 assert.equal(raw.points[0].py,11/3);
 assert.equal(raw.points[0].sampleCount,2);
 const merged=chart.analyze(columns,rows,{...config,x:-1,group:-1},{samples});
 assert.equal(merged.skipped,2);
 assert.equal(merged.summary.n,4); // r1/A/01, r1/A/02, r2/A/01, r2/B/01
 assert.equal(merged.summary.rowCount,6);
 assert.ok(Math.abs(merged.summary.mean-((0+2+5)/3+9+7+6)/4)<1e-12)
});

test('source indices survive filtering, visual reordering, choice and grouping without attaching to static data',()=>{
 const subset=[rows[4],rows[6],rows[1],rows[0]];
 const cfg={...config,groupValues:['A']};
 const html=chart.render(columns,subset,cfg,{samples,origins});
 assert.match(html,/data-point="1" data-sources="1,0"/);
 assert.match(html,/data-point="2" data-sources="4"/);
 assert.match(html,/data-chart-source data-metric="5"/);
 assert.doesNotMatch(chart.render(columns,subset,cfg),/data-sources|data-chart-source/);
 const raw=chart.render(columns,subset,{...cfg,aggregate:'raw',error:'none'},{samples,origins});
 assert.match(raw,/data-point="1" data-sources="1"/);
 assert.match(raw,/样品 01/)
});

test('workbench shows raw points first, preserves the sample basis with error bars and blocks mismatched reuse',async()=>{
 let saved;
 const request=async body=>body?(saved={...body,id:'one',version:1}):{charts:[]};
 const view=create({request,button:()=>'',options:()=>''});
 const data={id:'test',columns,rows};
 const draw=()=>view.render(data,data.rows,[],false,false);
 await view.load(data);
 assert.match(draw(),/data-kind="scatter" aria-pressed="true"/);
 view.change('aggregate','sample');
 view.change('error','sd');
 assert.match(draw(),/样品均值 ± SD/);
 await view.action('chartSave',data,false,false);
 assert.equal(saved.config.aggregate,'sample');
 assert.deepEqual(saved.config.sample,columns[2]);
 const changed={...data,columns:columns.map(c=>c.type==='sample'?{...c,name:'新编号'}:c)};
 assert.match(view.render(changed,rows,[],false,false),/缺少匹配的样品编号/);
 await assert.rejects(view.action('chartSave',changed,false,false),/样品编号/);
 view.change('aggregate','raw');
 assert.match(draw(),/原始值/)
});

test('server only persists an explicit valid sample ID binding, with old row means unchanged',async t=>{
 const f=fixture(t),u=await f.login();
 const {id}=await f.api(u,'datasets',{name:'样品',action:'create',version:0,columns,rows,description:'',links:[]});
 const config={kind:'bar',aggregate:'sample',error:'sem',x:columns[4],y:columns[5],group:columns[1],sample:columns[2]};
 const request={action:'create',version:0,datasetId:id,name:'样品均值',config};
 const saved=await f.api(u,'charts',request);
 assert.deepEqual(saved.config,config);
 for(const sample of [null,columns[1],{...columns[2],name:'unknown'}])
  await f.api(u,'charts',{...request,config:{...config,sample}},400);
 assert.deepEqual((await f.api(u,'charts')).charts,[saved])
});
