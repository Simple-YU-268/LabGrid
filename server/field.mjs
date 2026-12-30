import {transaction,acceptsJson,reply} from './db.mjs';
import {change,findRun,summary} from './experiments.mjs';
import {readDoc} from './workspace.mjs';
import {once} from './receipts.mjs';
import {sampleRosters,blankReadings} from './execution.mjs';

const error=(error,status=400)=>reply({error},status);
function pack(db,e){
 const {id,name,project,items,draftVersion,version,docsVersion,record,position,guidePaused}=summary(db,e);
 const draft=readDoc(db,'draft',id),guide=readDoc(db,'guide',id);
 const latest=db.prepare('SELECT snapshot,stamp,actor FROM lab_execution WHERE experiment=? AND task=? ORDER BY version DESC LIMIT 1');
 const steps=items.filter(i=>i.step),answers=[];
 const roster=sampleRosters(db,id,draft);
 let size=0;
 for(const item of steps){
  if(!item.revision){
   const rows=roster(draft.nodes.find(n=>n.key===item.step),JSON.parse(item.key)[2]);
   if(rows?.length){
    item.roster=blankReadings(rows);
    size+=Buffer.byteLength(JSON.stringify(item.roster));
    if(size>16*1024*1024)return error('该实验的记录超过离线容量，请使用在线工作台。',413)
   }
   continue
  }
  const row=latest.get(id,item.key);
  size+=Buffer.byteLength(row.snapshot);
  if(size>16*1024*1024)return error('该实验的记录超过离线容量，请使用在线工作台。',413);
  const {fields,values,note,flagged,actualStart,actualEnd}=JSON.parse(row.snapshot);
  answers.push({key:item.key,fields,values,note,flagged,actualStart,actualEnd,actor:row.actor,stamp:row.stamp});
 }
 const nodes=draft?.nodes.map(({key,details,recordFields})=>({key,details,fields:recordFields||[]}))||[];
 return reply({id,project,name,items:steps,nodes,answers,draftVersion,version,docsVersion,record,
   canNote:!!guide&&position!==11&&!guidePaused,logs:guide?.log.slice(-10)||[],saved:Date.now()});
}

export async function field(req,db,actor){
 const get=req.method==='GET';
 if(!get&&!acceptsJson(req,'field'))return error('无效的同步请求。',403);
 const body=get?null:await req.json().catch(()=>null);
 const id=get?new URL(req.url).searchParams.get('id'):body?.id;
 if(typeof id!=='string')return error('请选择实验。');
 return transaction(db,!get,()=>{
  const e=findRun(db,actor.id,id);
  if(!e||e.deleted)return error('实验不可用，请检查回收站。',404);
  if(e.state!=='active')return error('实验已转为只读，请先恢复进行。',423);
  if(get)return pack(db,e);
  if(!['record','note'].includes(body.action)||!Number.isSafeInteger(body.captured)||
     body.captured<1577836800000||body.captured>4133980799999)return error('请检查设备时间和记录类型。');
  return once(db,id,body.mutation,body,()=>{
    // Scope a conflict to the exact repetition. Other edits to the experiment
    // (e.g. a different task or a quick log) must not block this operation.
    if(body.action==='record'){
      if(!Number.isSafeInteger(body.base))return error('缺少本轮版本。');
    }else{
      const guide=readDoc(db,'guide',id);
      if(!guide||guide.id!==body.batch)return error('批次已更换，已保留本机日志。',409);
    }
    const docsVersion=db.prepare("SELECT max(version) n FROM lab_revisions WHERE owner=? AND kind='guide'").get(id).n;
    return change(db,actor,{...body,version:e.version,docsVersion},body.captured);
  });
 });
}
