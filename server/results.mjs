import {listComparisons,savedComparison,readComparison,saveComparison} from './comparisons.mjs';
import {randomUUID} from 'node:crypto';
import {acceptsJson,reply,transaction} from './db.mjs';
import {executionTable,latestDataset,resultToken} from './datasets.mjs';
import '../public/data-model.js';
import '../public/data-chart.js';
import '../public/result-model.js';

const MiB=1024*1024;
const fail=(error,status=400)=>reply({error},status);
const missing=()=>fail('分析结果或数据来源不可用。',404);
const fields='id,name,stamp,source,sourceName,sourceVersion,links,include';
const meta=r=>({...r,links:JSON.parse(r.links),include:!!r.include});
const full=({payload,...r})=>({...JSON.parse(payload),...meta(r)});
const validId=id=>typeof id==='string'&&id.length>0&&id.length<=80&&!id.includes('\0');

function read(db,account,q){
 const reviews=q.get('reviews')==='1';
 if(!q.has('id')){
  const results=db.prepare(`SELECT ${fields} FROM lab_results WHERE account=? ORDER BY stamp DESC,rowid DESC`).all(account);
  const list=results.map(meta);
  if(reviews)list.push(...listComparisons(db,account));
  return reply({results:list.sort((a,b)=>b.stamp-a.stamp)})
 }
 const row=db.prepare(`SELECT ${fields},payload FROM lab_results WHERE account=? AND id=?`).get(account,q.get('id'));
 if(row)return reply(full(row));
 return reviews?savedComparison(db,account,q.get('id'))??missing():missing()
}

// Use this exact query for the size limit and report export. SQLite's
// json_each compares whole identifiers and cannot match an ID substring.
const included=`FROM lab_results r WHERE r.account=? AND r.include=1
 AND EXISTS (SELECT 1 FROM json_each(r.links) WHERE value=?)`;
export function reportResults(db,account,run){
 return db.prepare(`SELECT ${fields},payload ${included} ORDER BY stamp,rowid`).all(account,run).map(full)
}

function activeLinks(db,account,links){
 const exists=db.prepare('SELECT 1 FROM lab_experiments WHERE account=? AND id=? AND deleted IS NULL');
 return [...new Set(links)].filter(id=>exists.get(account,id))
}

function checkReport(db,account,ids,bytes){
 if(!ids.length)return fail('没有可加入报告的关联实验。');
 const usage=db.prepare(`SELECT coalesce(sum(bytes),0) used ${included}`);
 for(const id of ids){
  if(usage.get(account,id).used+bytes>32*MiB)
   return fail('报告中的分析结果总量超过 32 MiB，请先从报告移出部分结果。',413)
 }
}

function setReport(db,account,{id,include}){
 if(!validId(id)||typeof include!=='boolean')return fail('请选择分析结果和报告状态。');
 const row=db.prepare(`SELECT ${fields},bytes FROM lab_results WHERE account=? AND id=?`).get(account,id);
 if(!row)return missing();
 const {bytes,...data}=row;
 const result=meta(data);
 if(include===result.include)return reply(result);
 if(include){
  if(!activeLinks(db,account,result.links).length)return missing();
  // Even if a linked experiment is temporarily in trash, include its
  // existing snapshots in the quota so restoration cannot bypass the cap.
  const error=checkReport(db,account,result.links,bytes);
  if(error)return error
 }
 db.prepare('UPDATE lab_results SET include=? WHERE account=? AND id=?').run(Number(include),account,id);
 return reply({...result,include})
}

function create(db,account,b){
 const {source,token,config,filter,include=false}=b;
 const name=typeof b.name==='string'?b.name.trim():'';
 if(!name||name.length>100||/[\r\n\t\0]/.test(name)||typeof include!=='boolean'||typeof source!=='string'||typeof token!=='string')
  return fail('请核对结果名称和来源。');
 let table;
 if(source==='all'||source.startsWith('run:')&&validId(source.slice(4))){
  const run=source==='all'?'':source.slice(4);
  table=executionTable(db,account,run);
  if(table.error)return fail(table.error,413);
  if(run&&table.runId!==run)return missing()
 }else if(source.startsWith('project:')&&validId(source.slice(8))&&source.slice(8).length<=40){
  table=executionTable(db,account,'',undefined,source.slice(8));
  if(table.error)return fail(table.error,table.status||413)
 }else if(source.startsWith('dataset:')&&validId(source.slice(8))){
  table=latestDataset(db,account,source.slice(8));
  if(!table)return missing()
 }else return fail('请先保存并选择数据来源。');
 if(token!==(table.source?resultToken(table):String(table.version)))return fail('源数据已更新，请重新读取后核对结果。',409);

 // All rows, source versions and statistics come from the verified projection
 // inside this write transaction, never from client-provided result data.
 let snapshot;
 try{snapshot=LabResults.freeze(table,config,filter)}
 catch(e){return fail(e.message)}
 const {sourceName,sourceVersion,links,...frozen}=snapshot;
 const linked=activeLinks(db,account,links);
 const payload=JSON.stringify(frozen),bytes=Buffer.byteLength(payload);
 if(bytes>8*MiB)return fail('本次分析超过 8 MiB，请缩小筛选范围。',413);
 if(include){
  const error=checkReport(db,account,linked,bytes);
  if(error)return error
 }
 const id=randomUUID(),stamp=Date.now();
 db.prepare(`INSERT INTO lab_results(account,${fields},bytes,payload) VALUES(?,?,?,?,?,?,?,?,?,?,?)`)
  .run(account,id,name,stamp,source,sourceName,sourceVersion,JSON.stringify(linked),Number(include),bytes,payload);
 return reply({id,name,stamp,source,sourceName,sourceVersion,links:linked,include})
}

export async function results(req,db,user){
 if(req.method==='GET')return transaction(db,false,()=>read(db,user.id,new URL(req.url).searchParams));
 if(req.method!=='POST'||!acceptsJson(req,'results'))return fail('无效请求。',403);
 const body=await req.json().catch(()=>null);
 if(body?.action==='reviewSource')return transaction(db,false,()=>readComparison(db,user.id,body));
 if(body?.action==='review')return transaction(db,true,()=>saveComparison(db,user.id,body));
 if(body?.action==='create')return transaction(db,true,()=>create(db,user.id,body));
 if(body?.action==='report')return transaction(db,true,()=>setReport(db,user.id,body));
 return fail('请保存新结果或更改报告选项。')
}
