import test from 'node:test';
import assert from 'node:assert/strict';
import {initialDocument,resultLines} from '../office/doc-model.js';

const frozen={
 name:'长度对比',sourceName:'尺寸表',sourceVersion:3,stamp:0,columns:[{name:'长度',unit:'mm'},{name:'组别'}],
 rows:[['101','甲'],['104','乙']],config:{y:0,aggregate:'sample',group:1,error:'sem'},
 analysis:{summary:{n:4,mean:0,sd:2,rowCount:8,sampleCount:4},skipped:2,series:[
  {name:'甲',summary:{n:3,mean:1,sd:0}},{name:'乙',summary:{n:1,mean:-3,sd:null}}
 ]}
};

test('固定值采用保存时统计量，不从读数重算，区分单样品与零误差',()=>{
 const data=resultLines(frozen).slice(1).join('\n');
 assert.match(data,/来源 尺寸表 · v3 · 保存于 1970-01-01 08:00:00/);
 assert.match(data,/长度 · 单位 mm · 按样品均值 · 误差棒 SEM · 分组 组别 · 8 行 · 4 份样品 · 忽略 2 行/);
 assert.match(data,/总体 · n = 4 · 均值 0 · SD 2 · SEM 1/);
 assert.match(data,/甲 · n = 3 · 均值 1 · SD 0 · SEM 0/);
 assert.match(data,/乙 · n = 1 · 均值 -3 · SD — · SEM —/);
 const narrowed=resultLines({...frozen,filter:{query:'测量',matchColumn:1,matchValue:'甲'}});
 assert.ok(narrowed.some(line=>typeof line==='string'&&line.includes('检索 测量 · 组别 · 等于 甲')));
 assert.throws(()=>resultLines({name:'旧结果'}),/固定结果/);
 assert.match(initialDocument({result:frozen}).body.dataStream,/固定结果　长度对比/)
});

test('报告保留正文、各类记录、独立来源版本，不插入凭据和内部标识',()=>{
 const privateValue='SECRET';
 const row=['培养','测量','',null,'',privateValue,'v5',privateValue,privateValue];
 const report={
  run:{name:'实验 🧪',project:'甲',state:'active',token:privateValue},draft:{title:'生长曲线'},generated:0,
  guide:{memo:'结论\n第二行',notes:'注意\x00时间',log:[{when:'2026-06-02T10:15',who:'王',text:'复检'}]},
  records:[{title:'测量',version:6,status:'done',stamp:0,note:'补录',actor:'张',task:privateValue,
   fields:[{id:'s',label:'记录',type:'samples',unit:'mm'},{id:'c',label:'确认',type:'check'},
    {id:'t',label:'测量表',type:'table',options:['长度','宽度']}],
   values:{s:[{id:privateValue,group:'甲',sample:'001',repeat:0,value:'0.000'}],c:false,t:[[0,'1.00']],unlisted:privateValue}}],
  results:[{...frozen,sourceVersion:null,rows:[row,row],source:privateValue}],files:[{path:privateValue}]
 };
 const {body}=initialDocument({name:'文档',report}),s=body.dataStream;
 assert.match(s,/结论\r第二行/);
 assert.match(s,/注意 时间/);
 assert.match(s,/2026-06-02 10:15 · 王 · 复检/);
 assert.equal(s.split('培养 · 测量 · v5').length,2);
 assert.match(s,/测量 · v6 · 完成/);
 assert.match(s,/样品 001 · 重复 0 · 0.000 mm/);
 assert.match(s,/确认 · 否/);
 assert.match(s,/测量表 · 长度 0 · 宽度 1.00/);
 assert.doesNotMatch(s,/SECRET|\0/);
 assert.equal(s.slice(-2),'\r\n');
 assert.deepEqual(body.paragraphs.map(p=>p.startIndex),[...s.matchAll(/\r/g)].map(m=>m.index));
 assert.equal(body.sectionBreaks[0].startIndex,s.length-1);
 assert.equal(s.slice(body.textRuns[0].st,body.textRuns[0].ed),'实验 🧪')
});

test('空白文档与两种模板相互独立',()=>{
 assert.deepEqual(initialDocument({name:'空白'}),{title:'空白'});
 assert.match(initialDocument({template:'weekly'}).body.dataStream,/下周计划/);
 assert.match(initialDocument({template:'plan'}).body.dataStream,/样品与分组/);
 assert.equal(initialDocument({template:'__proto__'}).body,undefined)
});
