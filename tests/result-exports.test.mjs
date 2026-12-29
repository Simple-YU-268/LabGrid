import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/data-model.js';
import '../public/data-chart.js';
import '../public/result-model.js';
import '../public/export.js';

const time=Date.parse('2027-01-04T10:00+08:00');
const cfg={kind:'bar',aggregate:'sample',error:'sem',group:0,y:2};
const columns=['组别','样品编号','长度','备注'].map((name,i)=>({name,type:['category','sample','number','text'][i],unit:i===2?'mm':''}));
const rows=[['甲','001','-1.00','=3+7'],['甲','001','1.00',''],['甲','002','2',''],['乙','003','0',''],['乙','004','','未补']];
const report=results=>LabExport.sections({run:{items:[]},files:[],timers:[],records:[],generated:time,results});

test('fixed result exports preserve exact rows, units, statistics and source revisions across independent snapshots',async()=>{
 const table={columns,rows,name:'长度表',version:3};
 const r={name:'<统计>',stamp:time,id:'id',source:'dataset:test',...LabResults.freeze(table,cfg)};
 const saved=JSON.parse(JSON.stringify(r));
 const groups=report([saved,{...saved,name:'第二次',sourceVersion:4}]);
 const get=key=>groups.find(s=>s.name===key);
 assert.ok(get('固定结果').rows[0].includes('长度表 · v3'));
 assert.ok(get('固定结果').rows[1].includes('长度表 · v4'));
 const [a,b]=get('分组统计').rows;
 assert.deepEqual(a.slice(0,9),['结果明细 1','甲','按样品均值 ± SEM','长度','mm',3,2,2,1]);
 assert.equal(a.at(-1),1);assert.equal(b.at(-1),null);
 assert.equal(get('图表点位').rows[1][5],0);
 const details=get('结果明细 1');
 assert.equal(details.rows.length,4);
 const csv=LabExport.csv(details);
 assert.match(csv,/"001","-1.00","'=3\+7"/);
 assert.doesNotMatch(csv,/未补/);
 assert.match(LabExport.csv(get('结果明细 2')),/"dataset:test","v4"/);
 assert.match(LabExport.markdown(groups),/&lt;统计&gt;/);
 assert.doesNotMatch(LabExport.preview(groups),/<统计>/);
 assert.equal(report([]).some(s=>s.name==='固定结果'),false);
});

test('execution exports retain original row numbers, task versions and stable row IDs after sorting',()=>{
 const source={name:'汇总',source:true,columns:[...columns,...Array.from({length:24},(_,j)=>({name:'其他'+j,type:'text',unit:''}))],
  rows:rows.map((row,i)=>[...row,'','','v'+(i+1),'experiment','task',...Array(19).fill('')]),
  sources:rows.map((_,i)=>({rowId:'row'+i,observed:'2027-01-01T10:00'}))};
 const r={name:'实验明细',id:'report',stamp:time,source:'all',...LabResults.freeze(source,
  {...cfg,aggregate:'mean',groupValues:['甲']},{sort:2,asc:false})};
 const details=report([r]).at(-1);
 assert.equal(details.rows.length,3);
 const row=details.rows[0];
 assert.deepEqual(row.slice(0,2),[3,'row2']);
 assert.equal(row[details.head.indexOf('来源版本')],'v3');
 assert.equal(row[details.head.indexOf('观测时间（来源）')],'2027-01-01T10:00')
});

test('wide spreadsheets use Excel column addresses past Z and keep untrusted text inert',async()=>{
 const sheet={name:'检查',head:Array(64).fill('列'),rows:[Array(64).fill('＋SUM(1,2)')]};
 const book=await LabExport.spreadsheet([sheet]).text();
 assert.match(book,/<c r="AA1"/);assert.match(book,/<c r="BL2" t="inlineStr"/);
 assert.doesNotMatch(book,/<f>/);
 assert.match(LabExport.csv(sheet),/"'＋SUM/);
});
