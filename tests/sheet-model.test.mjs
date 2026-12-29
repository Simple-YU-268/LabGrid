import test from 'node:test';
import assert from 'node:assert/strict';
import '../public/data-model.js';
import {initialWorkbook,datasetFromSheet} from '../office/sheet-model.js';

// Pure projection tests run without loading the browser editor in Node.
function fromSheet({cellData,custom},selected,merged=[]){
 const range=(a,b,c,d)=>({getRange:()=>({startRow:a,startColumn:b,endRow:c,endColumn:d})});
 const last=Math.max(...Object.keys(cellData)),right=Math.max(...Object.keys(cellData[0]));
 return {
  getLastRow:()=>last,getLastColumn:()=>right,
  getMergedRanges:()=>merged.map(v=>range(...v)),
  getDataRange:()=>range(0,0,last,right),
  getSelection:()=>({getActiveRangeList:()=>selected.map(v=>range(...v))}),
  getCustomMetadata:()=>custom,
  getRange:(r,c,h,w)=>{
   const cells=Array.from({length:h},(_,i)=>Array.from({length:w},(_,j)=>cellData[r+i]?.[c+j]));
   return {getCellDataGrid:()=>cells,getValues:()=>cells.map(row=>row.map(cell=>cell?.v??null))}
  }
 }
}
const columns=['组','试样','重复','长度','观测时间','备注'].map((name,i)=>({
 name,type:['category','sample','repeat','number','time','text'][i],unit:i===3?'mm':''
}));
const rows=[['A','001','01','1.20','2027-01-01T10:01','=1+2'],['B','002','02','0','',''],['B','003','03','','','无读数']];

test('sheet import and projection preserve types, units, decimal spelling, literal formulas, zero and blank',()=>{
 const data=initialWorkbook('试验',{columns,rows}).sheets.data;
 assert.equal(data.freeze.ySplit,1);
 assert.equal(data.cellData[1][5].f,undefined);
 assert.equal(data.cellData[1][3].v,1.2);
 const copy=JSON.parse(JSON.stringify(data));
 assert.deepEqual(datasetFromSheet(fromSheet(copy)),{columns,rows});
 copy.cellData[1][3].v=9;
 assert.equal(datasetFromSheet(fromSheet(copy)).rows[0][3],'9');
 const blank=initialWorkbook('新建').sheets.data;
 assert.deepEqual(blank.custom.labColumns.map(c=>c.type),['category','sample','repeat','number']);
 assert.throws(()=>datasetFromSheet(fromSheet(blank)),/至少一行/)
});

test('selected range uses its own header and calculated values, never a formula or an out-of-range merged cell',()=>{
 const data=initialWorkbook('试验',{columns,rows}).sheets.data;
 data.cellData[0][4]={v:'面积 [mm²]'};
 data.cellData[1][4]={f:'=D2*D2',v:1.44};
 const range=[[0,2,1,4]];
 const project=()=>datasetFromSheet(fromSheet(data,range,[[2,0,2,1]]),true);
 assert.deepEqual(project(),{columns:[columns[2],columns[3],{name:'面积',unit:'mm²',type:'number'}],rows:[['01','1.20','1.44']]});
 delete data.cellData[1][4].v;
 assert.throws(project,/尚未/);
 data.cellData[1][4].v='#DIV/0!';
 assert.throws(project,/公式出错/);
 assert.throws(()=>datasetFromSheet(fromSheet(data,range,[[1,1,2,2]]),true),/合并/);
 assert.throws(()=>datasetFromSheet(fromSheet(data,[...range,...range]),true),/连续/)
});

test('dataset bounds checked before dense expansion and duplicated headers are rejected',()=>{
 const data=initialWorkbook('试验',{columns,rows}).sheets.data;
 const grid=fromSheet(data);
 grid.getDataRange=()=>({getRange:()=>({startRow:0,startColumn:0,endRow:5000,endColumn:63})});
 grid.getLastRow=()=>5000;grid.getLastColumn=()=>63;
 grid.getRange=()=>assert.fail('oversized sheet was read');
 assert.throws(()=>datasetFromSheet(grid),/10 万格/);
 data.cellData[0][1]={v:'组'};
 assert.throws(()=>datasetFromSheet(fromSheet(data)),/重复/)
});
