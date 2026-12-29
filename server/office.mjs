import {randomUUID} from 'node:crypto';
import {acceptsJson,reply,transaction} from './db.mjs';

const fail=(error,status=400)=>reply({error},status);
const missing=()=>fail('文件或版本不存在。',404);
const fields='id,version,kind,name,actor,action,stamp,deleted,links,origin,bytes';
const meta=r=>({...r,links:JSON.parse(r.links),origin:JSON.parse(r.origin)});
const kinds=['sheet','doc','template'];
const sourceTypes={sheet:['dataset','run','result'],doc:['run','result','template'],template:[]};
const text=(v,max)=>typeof v==='string'&&v.length<=max&&v.trim().length>0&&!/[\0\r\n\t]/.test(v);
const object=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
const forbidden=new Set(['__proto__','constructor','prototype']);
const validId=v=>text(v,128)&&!forbidden.has(v);
const limit=(n,max)=>Number.isInteger(n)&&n>0&&n<=max;

// The server stores a versioned JSON document. It never evaluates expressions,
// expands references or fetches resources. Validate before serializing a tree.
function safeTree(value,depth=0){
 if(depth>64)return false;
 if(value===null||typeof value!=='object')return typeof value!=='number'||Number.isFinite(value);
 for(const key of Object.keys(value)){
  if(forbidden.has(key)||!safeTree(value[key],depth+1))return false
 }
 return true
}

function safeResources(list){
 if(list===undefined)return true;
 return Array.isArray(list)&&list.every(r=>{
  if(!object(r)||!text(r.name,256)||typeof r.data!=='string')return false;
  // Some Univer plugins keep a nested JSON object in a string.
  if(!/^[\s]*[\[{]/.test(r.data))return true;
  try{return safeTree(JSON.parse(r.data))}catch{return false}
 })
}

const index=(i,size)=>/^(0|[1-9]\d*)$/.test(i)&&Number(i)<size;
function validAxis(data,size){
 return data===undefined||object(data)&&Object.keys(data).every(k=>index(k,size)&&
  (data[k]===null||object(data[k])))
}
function validGrid(book){
 const {sheetOrder:ids,sheets}=book;
 if(!Array.isArray(ids)||!limit(ids.length,32)||new Set(ids).size!==ids.length||
    !object(sheets)||Object.keys(sheets).length!==ids.length)return false;
 let slots=0,cells=0;
 for(const id of ids){
  if(!validId(id)||!Object.hasOwn(sheets,id))return false;
  const s=sheets[id];
  if(!object(s)||s.id!==id||!text(s.name,128))return false;
  const {rowCount:rows,columnCount:cols,cellData={}}=s;
  if(!limit(rows,100000)||!limit(cols,512)||(slots+=rows*cols)>10000000||!object(cellData)||
      !validAxis(s.rowData,rows)||!validAxis(s.columnData,cols))return false;
  if(s.mergeData!==undefined&&(!Array.isArray(s.mergeData)||s.mergeData.some(m=>!object(m)||
    !Number.isInteger(m.startRow)||!Number.isInteger(m.endRow)||m.startRow<0||m.endRow>=rows||m.endRow<m.startRow||
    !Number.isInteger(m.startColumn)||!Number.isInteger(m.endColumn)||m.startColumn<0||m.endColumn>=cols||m.endColumn<m.startColumn)))return false;
  for(const i of Object.keys(cellData)){
   const row=cellData[i];
   if(!index(i,rows)||!object(row))return false;
   for(const j of Object.keys(row)){
    if(!index(j,cols)||++cells>300000)return false;
    const cell=row[j];
    if(cell!==null&&(!object(cell)||cell.f!=null&&typeof cell.f!=='string'||
       cell.v!=null&&!['string','number','boolean'].includes(typeof cell.v)))return false
   }
  }
 }
 return true
}

// Document offsets address UTF-16 code units. The saved stream includes
// the closing paragraph and section, even for a new, otherwise empty page.
function validBody(body){
 if(!object(body)||typeof body.dataStream!=='string'||!body.dataStream.endsWith('\r\n'))return false;
 const n=body.dataStream.length;
 const offset=i=>Number.isInteger(i)&&i>=0&&i<n;
 for(const key of ['paragraphs','sectionBreaks','customBlocks']){
  if(body[key]!==undefined&&(!Array.isArray(body[key])||!body[key].every(v=>object(v)&&offset(v.startIndex))))return false
 }
 const runs=body.textRuns;
 return runs===undefined||Array.isArray(runs)&&runs.every(r=>object(r)&&Number.isInteger(r.st)&&Number.isInteger(r.ed)&&
  0<=r.st&&r.st<=r.ed&&r.ed<=n&&(r.ts===undefined||object(r.ts)))
}
function validDocument(doc){
 if(!validBody(doc.body)||doc.sheets!==undefined||doc.sheetOrder!==undefined)return false;
 for(const key of ['headers','footers']){
  const items=doc[key];
  if(items!==undefined&&(!object(items)||!Object.values(items).every(v=>object(v)&&validBody(v.body))))return false
 }
 return doc.documentStyle===undefined||object(doc.documentStyle)
}

function validSnapshot(kind,s){
 return object(s)&&validId(s.id)&&safeTree(s)&&safeResources(s.resources)&&
  (s.styles===undefined||object(s.styles))&&(kind==='sheet'?validGrid(s):validDocument(s))
}

function read(db,account,q){
 const kind=q.get('kind');
 if(kind!==null&&!kinds.includes(kind))return fail('文件类型无效。');
 if(!q.has('id')){
  const list=db.prepare(`SELECT ${fields} FROM lab_office o WHERE account=? AND (? IS NULL OR kind=?)
    AND version=(SELECT max(version) FROM lab_office WHERE account=o.account AND id=o.id)
    ORDER BY stamp DESC,rowid DESC`).all(account,kind,kind).map(meta);
  return reply({list})
 }
 const id=q.get('id');
 if(!validId(id))return missing();
 const where='WHERE account=? AND id=? AND (? IS NULL OR kind=?)';
 const args=[account,id,kind,kind];
 if(q.has('history')){
  const history=db.prepare(`SELECT ${fields} FROM lab_office ${where} ORDER BY version DESC`).all(...args).map(meta);
  return reply({history})
 }
 const row=q.has('version')?db.prepare(`SELECT ${fields},payload FROM lab_office ${where} AND version=?`).get(...args,q.get('version')):
  db.prepare(`SELECT ${fields},payload FROM lab_office ${where} ORDER BY version DESC LIMIT 1`).get(...args);
 if(!row)return missing();
 const {payload,...head}=row;
 return reply({...meta(head),snapshot:JSON.parse(payload)})
}

// A snapshot is a copy. Its attribution is fixed at creation, even when the
// source later changes or moves to trash.
function originOf(v,kind){
 if(v==null)return null;
 if(!object(v)||!sourceTypes[kind].includes(v.type)||!validId(v.id)||
    Object.keys(v).some(k=>!['type','id','version'].includes(k))||
    (v.version!==undefined&&!text(v.version,128)&&!limit(v.version,Number.MAX_SAFE_INTEGER)))return false;
 return {type:v.type,id:v.id,...(v.version===undefined?{}:{version:v.version})}
}
function visible(db,account,origin){
 const sql={
  dataset:'SELECT deleted FROM lab_datasets WHERE account=? AND id=? ORDER BY version DESC LIMIT 1',
  run:'SELECT deleted FROM lab_experiments WHERE account=? AND id=?',
  result:'SELECT NULL AS deleted FROM lab_results WHERE account=? AND id=?'
 };
 return db.prepare(sql[origin.type]).get(account,origin.id)?.deleted===null
}

function write(db,user,b){
 const {action,version}=b,account=user.id,creating=action==='create';
 if(!['create','save','trash','restore','revert'].includes(action)||!Number.isSafeInteger(version))return fail('请核对操作和版本。');
 const id=creating?randomUUID():b.id;
 if(!validId(id))return missing();
 const where='WHERE account=? AND id=?';
 const prev=creating?null:db.prepare(`SELECT ${fields} FROM lab_office ${where} ORDER BY version DESC LIMIT 1`).get(account,id);
 if(!creating&&!prev)return missing();
 if((prev?.version??0)!==version||!!prev?.deleted!==(action==='restore'))return fail('文件已更新，请重新打开或另存副本。',409);
 const kind=b.kind??prev?.kind;
 if(!kinds.includes(kind)||prev&&kind!==prev.kind)return fail('文件类型无效。');
 // Templates keep user-authored content but never acquire experiment links
 // or inherit another file's provenance. Copies use the active template version.
 const origin=creating&&kind==='template'?null:b.origin===undefined&&prev?JSON.parse(prev.origin):originOf(b.origin,kind);
 if(origin===false||prev&&JSON.stringify(origin)!==prev.origin)return fail('文件来源无效或已更改。');
 if(creating&&origin?.type==='template'){
  const latest=db.prepare(`SELECT version,deleted FROM lab_office
   WHERE account=? AND id=? AND kind='template' ORDER BY version DESC LIMIT 1`).get(account,origin.id);
  if(!latest||latest.deleted)return fail('模板不可用。',404);
  if(origin.version!==undefined&&String(origin.version)!==String(latest.version))return fail('模板已更新，请重新打开。',409);
  origin.version=latest.version
 }else if(creating&&origin&&!visible(db,account,origin))return fail('数据来源不可用。',404);

 let name,links,payload,bytes;
 if(creating||action==='save'){
  if(!text(b.name,100))return fail('请输入文件名，最多 100 字。');
  name=b.name.trim();
  links=kind==='template'?[]:b.links??(prev?JSON.parse(prev.links):[]);
  if(!Array.isArray(links)||links.length>100||links.some(id=>!validId(id))||new Set(links).size!==links.length)
   return fail('请选择有效的关联实验。');
  const existing=new Set(prev?JSON.parse(prev.links):[]);
  for(const id of links)if(!existing.has(id)&&!visible(db,account,{type:'run',id}))return fail('关联实验不可用。',404);
  if(!validSnapshot(kind,b.snapshot))return fail(kind!=='sheet'?'请检查文档内容和格式。':'请检查工作簿格式和范围。最多 32 张表，每张 10 万行、512 列，总计 1000 万格、30 万个有内容的单元格。');
  payload=JSON.stringify(b.snapshot);
  bytes=Buffer.byteLength(payload);
  if(bytes>8*1024*1024)return fail('文件超过 8 MiB，请拆分后再保存。',413)
 }else{
  const revert=action==='revert';
  if(revert&&!limit(b.target,version-1))return fail('请选择旧版本。');
  const old=db.prepare(`SELECT name,links,payload,bytes,deleted FROM lab_office ${where} AND version=?`).get(account,id,revert?b.target:version);
  if(!old||revert&&old.deleted)return missing();
  ({name,payload,bytes}=old);
  links=JSON.parse(old.links)
 }
 const stamp=Date.now(),deleted=action==='trash'?stamp:null,actor=user.username;
 db.prepare(`INSERT INTO lab_office(account,${fields},payload) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)`)
  .run(account,id,version+1,kind,name,actor,action,stamp,deleted,JSON.stringify(links),JSON.stringify(origin),bytes,payload);
 return reply({id,version:version+1,kind,name,actor,action,stamp,deleted,links,origin,bytes})
}

export async function office(req,db,user){
 if(req.method==='GET')return transaction(db,false,()=>read(db,user.id,new URL(req.url).searchParams));
 if(req.method!=='POST'||!acceptsJson(req,'office'))return fail('无效请求。',403);
 const body=await req.json().catch(()=>null);
 if(!object(body))return fail('无效数据。');
 return transaction(db,true,()=>write(db,user,body))
}
