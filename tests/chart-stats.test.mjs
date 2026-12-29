import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import '../public/data-model.js';

const script=name=>readFileSync(new URL('../public/'+name+'.js',import.meta.url),'utf8');
const {analyze,render}=runInNewContext(script('common').split('const paths=')[0]+script('data-chart')+'\ndataChart;', {LabData});
const columns=[{name:'时间',type:'number',unit:'h'},{name:'样品',type:'sample',unit:''},{name:'读数',type:'number',unit:'mm'}];
const config={x:0,y:2,group:1,aggregate:'mean',error:'sd',kind:'bar'};
const rows=[
 ['2','01','3'],['1','1','8'],['1','01','-2'],['1.0','01','0'],['1e0','01','2'],
 ['2','1','4'],['2','1','6'],['','01','10'],['1','01',''],['bad','1','8'],['1','1','NaN']
];
const count=(s,re)=>s.match(re)?.length||0;

test('means merge numeric X and preserve group IDs, paired statistics and source ordering',()=>{
 const original=structuredClone(rows);
 const {summary,skipped,series,points,ticks}=analyze(columns,rows,config);
 assert.equal(summary.n,7);
 assert.equal(skipped,4);
 assert.equal(summary.mean,3); // Overall mean uses rows, not equally weighted means.
 assert.deepEqual(Array.from(series,s=>[s.name,s.summary.n]),[['01',4],['1',3]]);
 assert.deepEqual(Array.from(ticks,t=>t.px),[1,2]);
 assert.equal(points.length,4);
 const [first,second]=series[0].points;
 assert.equal(first.px,1);
 assert.equal(first.n,3);
 assert.equal(first.py,0);
 assert.equal(first.sd,2);
 assert.equal(first.margin,2);
 assert.equal(second.n,1);
 assert.equal(second.sd,null);
 assert.equal(second.margin,null);
 const sem=analyze(columns,rows,{...config,error:'sem'}).series[0].points[0];
 assert.equal(sem.margin,2/Math.sqrt(3));
 assert.deepEqual(rows,original)
});

test('no X means one estimate per group or a single overall mean, while raw points retain row numbers',()=>{
 const sample=[['','A','0'],['1','B','-2'],['2','A',''],['3','A','2']];
 const perGroup={...config,x:-1,error:'sem'};
 const {points}=analyze(columns,sample,perGroup);
 assert.deepEqual(Array.from(points,p=>[p.raw,p.n,p.py,p.margin]),[['A',2,1,1],['B',1,-2,null]]);
 const [total]=analyze(columns,sample,{...perGroup,group:-1}).points;
 assert.equal(total.raw,'全部');
 assert.equal(total.n,3);assert.equal(total.py,0);
 assert.equal(total.margin,2/Math.sqrt(3));
 const raw={...perGroup,aggregate:'raw'};
 assert.deepEqual(Array.from(analyze(columns,sample,raw).points,p=>p.px),[1,2,4]);
 assert.doesNotMatch(render(columns,sample,raw),/dc-error-bar/);
 const svg=render(columns,sample,perGroup);
 assert.equal(count(svg,/<rect /g),2);
 assert.equal(count(svg,/class="dc-error-bar"/g),1);
 assert.match(svg,/>A<\/text>/);
 assert.match(svg,/>B<\/text>/)
});

test('aligned grouped bars, ordered lines and scatter use the same estimates and uncertainty bounds',()=>{
 for(const kind of ['bar','line','scatter']){
  const html=render(columns,rows,{...config,kind});
  assert.equal(count(html,kind==='bar'?/<rect /g:/<circle /g),4);
  assert.equal(count(html,/<polyline /g),kind==='line'?2:0);
  assert.equal(count(html,/class="dc-error-bar"/g),2);
  assert.match(html,/分组对比/);assert.match(html,/按横轴/);
  assert.match(html,/均值 0 · n = 3 · SD 2/);
  assert.match(html,/均值 8 · n = 1 · SD —/);
  assert.doesNotMatch(html,/NaN|Infinity|undefined/);
  if(kind==='bar'){
   const [a1,a2,b1,b2]=Array.from(html.matchAll(/<rect [^>]* x="([^"]+)"/g),m=>+m[1]);
   assert.ok(a1<b1&&b1<a2&&a2<b2)
  }
 }
 const negative=render(columns,[['0','A','-4'],['0','A','-2']],config);
 const bounds=negative.match(/class="dc-error-bar" d="M[^ ]+ ([^h]+)h12M[^V]+V([^M]+)/);
 assert.ok(+bounds[1]>=24&&+bounds[1]<+bounds[2]&&+bounds[2]<=266);
 assert.doesNotMatch(render(columns,rows,{...config,error:'none'}),/dc-error-bar/)
});

test('dates are validated before grouping, categorical X stays literal and every user label is escaped',()=>{
 const date=[{...columns[0],type:'date'},...columns.slice(1)];
 const sample=[['2026-02-29','A','2'],['2028-02-29','A','0'],['2028-01-01','','1']];
 const {skipped,ticks,series}=analyze(date,sample,config);
 assert.equal(skipped,1);
 assert.equal(ticks[0].raw,'2028-01-01');
 assert.equal(series[1].name,'（空白）');
 const text=[{type:'text',name:'<svg onload="x">',unit:''},...columns.slice(1)];
 const labels=[['001','</title><script>','1'],['1','</title><script>','2'],['<img>','B','3']];
 assert.equal(analyze(text,labels,config).points.length,3);
 const html=render(text,labels,config);
 assert.doesNotMatch(html,/<script>|<img>|<svg onload/);
 assert.match(html,/&lt;script&gt;/);assert.match(html,/&lt;img&gt;/);
 assert.match(html,/&lt;svg onload=&quot;x&quot;&gt;/)
});

test('chart limits apply to displayed marks after aggregation, including sparse data and zero error',()=>{
 const many=Array.from({length:121},(_,i)=>[String(i),'A','0']);
 assert.match(render(columns,many,config),/120 根柱/);
 assert.match(render(columns,many.map(r=>[r[0],r[0],'0']),config),/8 个分组/);
 assert.match(render(columns,[],config),/没有可绘制/);
 const constant=render(columns,many,{...config,x:-1});
 assert.equal(count(constant,/<rect /g),1);
 assert.equal(count(constant,/class="dc-error-bar"/g),1);
 assert.match(constant,/n = 121 · SD 0/);
 assert.doesNotMatch(constant,/NaN|Infinity|undefined/);
 const huge=Array(5001).fill(['0','A','1']);
 assert.match(render(columns,huge,{...config,kind:'scatter',aggregate:'raw'}),/5000 个点/)
});

test('compact plots use readable ticks, while long labels and dense bars keep scrollable width',()=>{
 const sample=[['0','A','0.1'],['0','A','1.1'],['1','A','3.7'],['1','A','3.8']];
 const html=render(columns,sample,config);
 assert.match(html,/class="dc-chart dc-compact" style="min-width:280px"/);
 const ticks=Array.from(html.matchAll(/<text [^>]+ y="(?!294")[^>]+>([^<]+)<\/text>/g),m=>+m[1]);
 assert.deepEqual(ticks,[-1,0,1,2,3,4]);
 const time=[{name:'时刻',type:'time',unit:''},...columns.slice(1)];
 const dated=render(time,[['2026-01-01T11:00','A','1'],['2026-01-01T12:00','B','2']],config);
 assert.doesNotMatch(dated,/dc-compact/);
 assert.match(dated,/2026-01-01 11:00/);
 const dense=Array.from({length:70},(_,i)=>[String(i),'A','2']);
 assert.doesNotMatch(render(columns,dense,config),/dc-compact/);
 for(const [a,b] of [['1','1.0000000000000002'],['5e-324','1e-323'],['-1e100','1e100']]){
  const edges=render(columns,[['1','a',a],['2','a',b]],{...config,kind:'line'});
  assert.doesNotMatch(edges,/NaN|Infinity|undefined/);
  assert.equal(count(edges,/<circle /g),2)
 }
});

test('one keyboard stop reads points in visual order and reports the actual error bounds',()=>{
 for(const kind of ['line','scatter','bar']){
  const html=render(columns,rows,{...config,kind});
  assert.equal(count(html,/tabindex=/g),1);
  assert.match(html,/role="slider" tabindex="0"/);
  assert.match(html,/aria-valuemax="4" aria-valuenow="1"/);
  assert.equal(count(html,/class="dc-current"/g),1);
  // The SVG is painted one group at a time, while the keyboard follows X.
  assert.deepEqual(Array.from(html.matchAll(/data-point="(\d+)"/g),m=>+m[1]),[1,3,2,4]);
  assert.match(html,/data-point-info[^>]*>1 \/ 4 · 分组 01 · 横轴 1 · 均值 0 · n = 3 · SD 2 · 下限 -2 · 上限 2<\/div>/);
  assert.match(html,/均值 8 · n = 1 · SD —（缺少重复）<\/title>/)
 }
 const sem=render(columns,[['2','A','-5'],['2','A','-1']],{...config,error:'sem'});
 assert.match(sem,/均值 -3 · n = 2 · SEM 2 · 下限 -5 · 上限 -1/);
 const zero=render(columns,[['1','B','3'],['1','B','3']],config);
 assert.match(zero,/SD 0 · 下限 3 · 上限 3/)
});

test('raw readout preserves text, zeroes and raw bar order without unsafe markup',()=>{
 const raw=render(columns,[['2','A<"x">','0.000'],['1','B','-2']],{...config,aggregate:'raw',error:'none'});
 assert.match(raw,/aria-valuetext="1 \/ 2 · 分组 A&lt;&quot;x&quot;&gt; · 横轴 2 · 原始值 0.000 · n = 1"/);
 assert.doesNotMatch(raw,/A<"x">|缺少重复|下限|上限/);
 const many=render(columns,Array(5000).fill(['1','B','0']),{...config,kind:'scatter',aggregate:'raw',error:'none'});
 assert.equal(count(many,/tabindex=/g),1);
 assert.equal(count(many,/data-point="/g),5000)
});

test('only the plot expands, and stepping is offered only for multiple marks',()=>{
 const html=render(columns,rows,config);
 const [chart,stats]=html.split('<div class="stack dc-chart-stats">');
 assert.match(chart,/^<div class="dc-plot">/);
 assert.match(chart,/data-chart-expand aria-haspopup="dialog"/);
 assert.match(chart,/data-point-step="-1"[^>]* disabled>/);
 assert.match(chart,/data-point-step="1"[^>]*>/);
 assert.doesNotMatch(chart,/data-point-step="1"[^>]* disabled|dc-stats|<table/);
 assert.match(stats,/统计仅含/);
 assert.match(stats,/dc-stats/);
 assert.match(stats,/分组对比/);
 const one=render(columns,rows,{...config,x:-1,group:-1});
 assert.match(one,/data-chart-expand/);
 assert.match(one,/data-point-info[^>]*>1 \/ 1/);
 assert.doesNotMatch(one,/data-point-step|按左右键/);
 assert.doesNotMatch(render(columns,[],config),/data-chart-expand|data-point-step/)
});

test('selected groups retain slot order and colours when a target dataset lacks a group',()=>{
 const subset={...config,groupValues:['1','other','01']};
 const sample=[...rows,['2','other','7'],['1','excluded','999']];
 const original=analyze(columns,sample,subset);
 assert.deepEqual(Array.from(original.series,g=>g.name),['1','other','01']);
 assert.equal(original.summary.n,8);
 assert.equal(original.skipped,4);
 const target=analyze(columns,rows.toReversed(),subset);
 assert.deepEqual(Array.from(target.series,g=>g.name),['1','01']);
 assert.equal(target.series[1].color,original.series[2].color);
 assert.equal(target.series[0].points[0].slot,0);
 assert.equal(target.series[1].points[0].slot,1);
 assert.equal(target.summary.mean,3);
 assert.equal(analyze(columns,rows,{...config,groupValues:['missing']}).summary.n,0);
 const numeric=analyze(columns,rows,{...config,group:0,x:-1,groupValues:['1.00']});
 assert.equal(numeric.series.length,1);
 assert.equal(numeric.summary.n,4);
 assert.equal(numeric.summary.mean,2)
});
