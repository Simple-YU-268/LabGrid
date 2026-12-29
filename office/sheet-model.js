// Keep this adapter independent of the editor runtime. Only a value projection
// enters the data centre. The original workbook retains its formulas and styles.
const {label,valid,validate,types}=globalThis.LabData;
const defaults=['组别','样品编号','重复编号','读数'].map((name,i)=>({
 name,type:['category','sample','repeat','number'][i],unit:''
}));
const text=value=>({v:value,t:4}); // Univer CellValueType.FORCE_STRING
const numeric=value=>{
 // Values beyond reliable spreadsheet precision remain text instead of being rounded.
 if(!valid(value,'number')||value.split(/[Ee]/)[0].replace(/[^0-9]/g,'').replace(/^0+/,'').length>15)return text(value);
 const cell={v:Number(value),t:2};
 if(String(cell.v)!==value)cell.custom={labDecimal:value};
 const digits=value.match(/\.(\d{1,12})$/)?.[1];
 if(digits)cell.s={n:{pattern:'0.'+'0'.repeat(digits.length)}};
 return cell
};
const width=value=>Math.min(340,Math.max(124,30+String(value).slice(0,48).replace(/[^\x00-\x7f]/g,'xx').length*8));
export function initialWorkbook(name,table){
 const columns=table?.columns||defaults,rows=table?.rows||[];
 if(!columns.length||columns.length>512||rows.length>99999)throw Error('数据过大，请先缩小范围。');
 const cellData={0:{}},columnData={};
 for(const [j,c] of columns.entries()){
  const title=label(c);
  cellData[0][j]={...text(title),s:{bg:{rgb:'#E5EFFF'},cl:{rgb:'#174C93'},bl:1,ht:2,vt:2}};
  columnData[j]={w:width(title)};
  // Pasting into a typed identifier column should not turn 001 into 1.
  if(c.type!=='number')columnData[j].s={n:{pattern:'@'}}
 }
 for(const [i,row] of rows.entries()){
  const cells={};
  for(const [j,v] of row.entries()){
   if(v==null||v==='')continue;
   const col=columnData[j];
   col.w=Math.max(col.w,width(v));
   cells[j]=columns[j].type==='number'?numeric(String(v)):text(String(v))
  }
  if(Object.keys(cells).length)cellData[i+1]=cells
 }
 return {id:'workbook',name,sheetOrder:['data'],sheets:{data:{
  id:'data',name:'实验数据',rowCount:Math.max(5001,rows.length+1),columnCount:Math.max(64,columns.length),
  freeze:{xSplit:0,ySplit:1,startRow:1,startColumn:-1},defaultColumnWidth:115,defaultRowHeight:32,
  cellData,columnData,custom:{labColumns:columns.map(({name,type,unit})=>({name,type,unit}))}
 }}}
}

const errorValue=/^#(?:DIV\/0!|NAME\?|VALUE!|NUM!|N\/A|CYCLE!|REF!|SPILL!|CALC!|ERROR!|GETTING_DATA|NULL!)$/i;
function content(value,cell,location){
 if(cell?.f||cell?.si){
  if(value==null)throw Error(location+' 的公式尚未算出结果。');
  if(errorValue.test(String(value)))throw Error(location+' 的公式出错，请修正后再试。')
 }else{
  const raw=cell?.custom?.labDecimal;
  if(typeof value==='number'&&typeof raw==='string'&&raw&&valid(raw,'number')&&Number(raw)===value)return raw
 }
 if(value==null)return '';
 if(typeof value==='number'&&!Number.isFinite(value)||typeof value==='object')throw Error(location+' 无法转换为表格值。');
 return String(value)
}
function column(title,values,known){
 const saved=known.find(c=>c&&typeof c.name==='string'&&typeof c.unit==='string'&&Object.hasOwn(types,c.type)&&label(c).trim()===title);
 if(saved)return {name:saved.name,type:saved.type,unit:saved.unit};
 const [,name,unit='']=/^(.*?)(?:\s+\[([^\]]+)\])?$/.exec(title)||[];
 if(!name)throw Error('首行需填写每列的名称，单位可写成「长度 [mm]」。');
 let type;
 if(/^(样品编号|样品号|样品|sample( id)?)$/i.test(name))type='sample';
 else if(/^(重复|重复编号|repeat|replicate)$/i.test(name))type='repeat';
 else if(/^(组别|分组|group|condition)$/i.test(name))type='category';
 else if(values.length)type=['number','date','time'].find(t=>values.every(v=>valid(v,t)&&!/^[+-]?0\d/.test(v)));
 return {name,unit,type:type||'text'}
}

export function datasetFromSheet(sheet,selection=false){
 const ranges=selection?sheet.getSelection()?.getActiveRangeList():[sheet.getDataRange()];
 if(ranges?.length!==1)throw Error('请选择一个连续区域，首行包含列名。');
 const {startRow,startColumn,endRow,endColumn}=ranges[0].getRange();
 const lastRow=Math.min(endRow,sheet.getLastRow()),lastColumn=Math.min(endColumn,sheet.getLastColumn());
 const h=lastRow-startRow+1,w=lastColumn-startColumn+1;
 if(h<2||w<1)throw Error('请包含首行列名及至少一行数据。');
 // Check before allocating a dense range. Whole-column selections can span
 // thousands of empty rows, which were clipped to the used area above.
 if(w>64||h>5001||(h-1)*w>100000)throw Error('请缩小选区，最多 64 列、5000 行、10 万格。');
 for(const merge of sheet.getMergedRanges()){
  const m=merge.getRange();
  if(m.startRow<=lastRow&&m.endRow>=startRow&&m.startColumn<=lastColumn&&m.endColumn>=startColumn)
   throw Error('请先取消合并单元格，或选择不含合并单元格的区域。')
 }
 const range=sheet.getRange(startRow,startColumn,h,w);
 const cells=range.getCellDataGrid();
 const grid=range.getValues().map((row,i)=>row.map((v,j)=>content(v,cells[i][j],'第 '+(startRow+i+1)+' 行第 '+(startColumn+j+1)+' 列')));
 while(grid.length>1&&grid.at(-1).every(v=>v===''))grid.pop();
 if(grid.length<2)throw Error('当前区域没有可分析的数据。');
 const [head,...rows]=grid;
 const known=sheet.getCustomMetadata()?.labColumns;
 const columns=head.map((s,j)=>column(s.trim(),rows.map(row=>row[j]).filter(Boolean),Array.isArray(known)?known:[]));
 const error=validate({name:'工作表',description:'',links:[],columns,rows});
 if(error)throw Error(error);
 if(new TextEncoder().encode(JSON.stringify({columns,rows})).byteLength>4*1024*1024)throw Error('数据超过 4 MiB，请缩小选区。');
 return {columns,rows}
}
