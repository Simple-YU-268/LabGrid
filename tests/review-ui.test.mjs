import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import '../public/export.js';

const script=readFileSync(new URL('../public/review.js',import.meta.url),'utf8');
const safe=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const review=runInNewContext(script+'\nLabReview',{LabExport,safe});
const metric={step:'测量',round:1,type:'samples',label:'长度',group:'甲',unit:'mm',mean:0,n:2,rows:3};
const base={id:'abcdefgh1',project:'测试',name:'<同名>',state:'finished',version:3,total:4,completed:1,skipped:0,
 timed:0,plannedMinutes:0,actualMinutes:0,delayed:0,steps:[],anomalies:[],ambiguous:0,metrics:[metric]};

test('review uses distinct labels even with eight shared ID characters, preserving the source name',()=>{
 const peer={...base,id:'abcdefgh2'},independent={...base,project:'其他',id:'third'};
 const name=review.batchNames([base,peer,independent]);
 assert.notEqual(name(base),name(peer));
 assert.equal(name(independent),base.name);
 assert.equal(name(base),'<同名> · abcdefgh1');
 assert.equal(base.name,'<同名>')
});

test('comparison prefers shared definitions and separates groups, rounds, units and scalar fields',()=>{
 const other=[{...metric,group:'乙'},{...metric,unit:'cm'},{...metric,round:2},{...metric,type:'number'},
   {...metric,label:'宽度'},{...metric,step:'复核'}];
 const input=[{...base,metrics:[...other,metric]},{...base,metrics:[{...metric,mean:10}]}];
 const aligned=review.align(input);
 assert.equal(aligned.length,7);
 assert.equal(aligned[0].count,2);
 assert.equal(aligned[0].values[0].mean,0);
 assert.equal(aligned[0].values[1].mean,10);
 assert.ok(aligned.slice(1).every(entry=>entry.count===1))
});

test('comparison shows real zero, negative bars, missing values and no delta against a missing baseline',()=>{
 const batches=[base,{...base,metrics:[{...metric,mean:-2}]},{...base,metrics:[{...metric,mean:2}]},{...base,metrics:[]}];
 const chart=list=>review.plot(list,review.align(list)[0]);
 const html=chart(batches);
 assert.match(html,/0 mm/);
 assert.match(html,/较基准 -2/);
 assert.match(html,/较基准 \+2/);
 assert.match(html,/x="0" width="50"/);
 assert.match(html,/x="50" width="50"/);
 assert.match(html,/无对应读数/);
 assert.doesNotMatch(html,/<同名>|Infinity|NaN/);
 assert.doesNotMatch(chart(batches.slice().reverse()),/较基准/);
 assert.doesNotMatch(chart([base,base]),/Infinity|NaN/);
 assert.match(chart([base,base]),/持平/)
});

test('standalone workbook keeps all metrics and IDs, leaves missing timings blank and escapes user text',async()=>{
 const peer={...base,id:'second',timed:1,plannedMinutes:25,actualMinutes:30,
  metrics:[{...metric,round:2},{...metric,group:'乙',mean:19}],
  steps:[{key:'a',title:'复核',count:1,planned:25,median:30}],
  anomalies:[{key:'task',title:'复核',status:'done',flagged:true,note:'=2+3',version:2,reason:'<复核>',stamp:1}]};
 const data={batches:[base,peer],generated:1},before=structuredClone(data);
 const sheets=review.sheets(data);
 assert.deepEqual(Array.from(sheets,s=>s.rows.length),[2,3,1,1]);
 assert.equal(sheets[0].rows[0][8],null);
 assert.equal(sheets[0].rows[1][9],5);
 assert.equal(sheets[1].rows[0][9],0);
 assert.equal(sheets[1].rows[2][2],peer.id);
 const book=Buffer.from(await LabExport.spreadsheet(sheets).arrayBuffer()).toString();
 assert.match(book,/&lt;复核&gt;/);
 assert.match(book,/=2\+3/);
 assert.doesNotMatch(book,/<f>/);
 assert.deepEqual(data,before)
});
