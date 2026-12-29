// Shared between the authenticated web app and Node. Keep decimal strings verbatim.
(()=>{
'use strict';
const types={number:'数值',text:'文本',date:'日期',time:'日期时间',category:'分组',sample:'样品编号',repeat:'重复编号'};
const decimal=v=>/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(v)&&
  Number.isFinite(+v)&&Math.abs(+v)<=1e100&&(+v!==0||!/[1-9]/.test(v.split(/[Ee]/)[0]));
const label=c=>c.name+(c.unit?' ['+c.unit+']':'');
function valid(v,type){
 if(typeof v!=='string'||v.length>4000||v.includes('\0'))return false;
 if(!v)return true;
 if(type==='number')return decimal(v);
 if(type==='time'||type==='date'){
  const t=type==='date'?v+'T00:00':v;
  return (type==='date'?v.length===10:v.length===16)&&/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(t)&&
    Number.isFinite(Date.parse(t+'Z'))&&new Date(t+'Z').toISOString().slice(0,16)===t
 }
 return true
}
// Numeric groups share a key across equivalent decimal representations.
// Keep blank cells separate from zero and preserve text identifiers verbatim.
const groupKey=(v,type)=>type==='number'&&v!==''&&valid(v,type)?Number(v):v;
function validate(d){
 const {name,description,links,columns,rows}=d;
 if(typeof name!=='string'||!name.trim()||name.length>100||typeof description!=='string'||description.length>1000)
  return '请填写名称（最多 100 字），说明最多 1000 字。';
 if(!Array.isArray(links)||links.length>100||new Set(links).size!==links.length||links.some(x=>typeof x!=='string'||x.length>80))
  return '请选择有效实验，最多关联 100 个。';
 if(!Array.isArray(columns)||!columns.length||columns.length>64)return '每个数据集需要 1 至 64 列。';
 const labels=new Set();
 for(const c of columns){
  if(!c||typeof c.name!=='string'||!c.name.trim()||c.name.length>100||typeof c.unit!=='string'||c.unit.length>32||
    typeof c.type!=='string'||!Object.hasOwn(types,c.type)||/[\r\n\t\0]/.test(label(c)))return '请检查列名、类型和单位。';
  const key=label(c).trim().toLowerCase();
  if(labels.has(key))return '列名和单位组合重复，请区分各列。';
  labels.add(key)
 }
 if(!Array.isArray(rows)||rows.length>5000||rows.length*columns.length>100000)return '最多 5000 行、10 万个单元格。';
 for(const [i,row] of rows.entries()){
  if(!Array.isArray(row)||row.length!==columns.length)return '第 '+(i+1)+' 行列数不符。';
  const j=row.findIndex((v,j)=>!valid(v,columns[j].type));
  if(j!==-1)return '第 '+(i+1)+' 行「'+label(columns[j])+'」需要有效的'+types[columns[j].type]+'，每格最多 4000 字。'
 }
 return ''
}
function parse(raw,sep){
 if(raw.length>4194304)throw Error('请分批导入，每次最多 4 MiB。');
 raw=raw.replace(/^\uFEFF/,'');
 sep=sep|| (raw.split(/\r?\n/,1)[0].includes('\t')?'\t':',');
 const result=[];
 let row=[],value='',quoted=false,closed=false;
 for(let i=0;i<=raw.length;i++){
  const ch=raw[i];
  if(quoted){
   if(ch===undefined)throw Error('引号未闭合。');
   if(ch!=='"')value+=ch;
   else if(raw[i+1]==='"'){value+='"';i++}
   else{quoted=false;closed=true}
  }else if(ch===sep||ch==='\n'||ch==='\r'||ch===undefined){
   row.push(value);value='';closed=false;
   if(row.length>64)throw Error('超过 64 列。');
   if(ch===sep)continue;
   if(ch==='\r'&&raw[i+1]==='\n')i++;
   if(row.length>1||row[0]!=='')result.push(row);
   if(result.length>5001)throw Error('超过 5000 行。');
   row=[]
  }else if(closed)throw Error('引号后应为分隔符或换行。');
  else if(ch==='"'&&!value)quoted=true;
  else value+=ch
 }
 if(!result.length)throw Error('没有可导入的数据。');
 return result
}
function fromTable(raw,columns,header=true,sep){
 let rows=parse(raw,sep);
 const first=rows[0],names=header?rows.shift().map(x=>x.trim()):first.map((_,i)=>'列 '+(i+1));
 if(rows.some(row=>row.length!==names.length))throw Error('列数不一致，请检查分隔符和空单元格。');
 if(columns){
  if(names.length!==columns.length)throw Error('与当前数据集列数不符。');
  if(header){
   const order=columns.map(c=>names.indexOf(label(c)));
   if(order.includes(-1)||new Set(order).size!==names.length)throw Error('列名或单位不匹配，请使用导出的表头。');
   rows=rows.map(r=>order.map(i=>r[i]))
  }
 }else columns=names.map((n,i)=>{
  const [,name,unit='']=/^(.*?)(?:\s+\[([^\]]+)\])?$/.exec(n)||[];
  const values=rows.map(r=>r[i]).filter(Boolean);
  const type=values.length&&['number','date','time'].find(t=>values.every(v=>valid(v,t)&&!/^[+-]?0\d/.test(v)));
  return {name,unit,type:type||'text'}
 });
 const error=validate({name:'导入',description:'',links:[],columns,rows});
 if(error)throw Error(error);
 return {columns,rows}
}
function csv({columns,rows}){
 const quote=(v,numeric=false)=>{
  if(!numeric&&/^(?:[\r\n\t]|\s*[=+\-@＝＋－＠])/.test(v))v="'"+v;
  return '"'+v.replaceAll('"','""')+'"'
 };
 return '\uFEFF'+[columns.map(c=>quote(label(c))).join(','),...rows.map(r=>r.map((v,i)=>quote(v,columns[i].type==='number'&&decimal(v))).join(','))].join('\r\n')
}
function stats(rows,index){
 const a=rows.map(r=>r[index]).filter(v=>v!==''&&decimal(v)).map(Number).sort((a,b)=>a-b);
 const n=a.length;
 if(!n)return {n,missing:rows.length};
 let mean=0,m2=0;
 a.forEach((v,i)=>{const d=v-mean;mean+=d/(i+1);m2+=d*(v-mean)});
 return {n,missing:rows.length-n,min:a[0],max:a[n-1],mean,median:(a[Math.floor(n/2)]+a[Math.floor((n-1)/2)])/2,sd:n>1?Math.sqrt(m2/(n-1)):null}
}
globalThis.LabData={types,label,valid,groupKey,validate,parse,fromTable,csv,stats};
})();
