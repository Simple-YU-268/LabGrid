import {randomUUID,createHash} from 'node:crypto';
import {acceptsJson,reply,transaction} from './db.mjs';
import {findRun,summary} from './experiments.mjs';
import {readDoc} from './workspace.mjs';
import {reportResults} from './results.mjs';
import {reportVersion} from './report-version.mjs';
import {review} from './review.mjs';
import {once} from './receipts.mjs';
import {agenda} from './ical-feed.ts';

const MiB=1024*1024, maxFile=12*MiB, quota=256*MiB;
export const uploadCap=maxFile+65536;
const error=(error,status=400)=>reply({error},status);
const missing=()=>error('实验或文件不可用。',404);
const stale=()=>error('内容已更新，请刷新后再试。',409);
const meta='id,experiment,task,title,name,mime,bytes,digest,caption,created,actor,version,deleted';
const list=(db,id)=>db.prepare(`SELECT ${meta} FROM lab_attachments WHERE experiment=? AND deleted IS NULL ORDER BY created DESC,id`).all(id);

function format(name,b){
  const ext=name.toLowerCase().split('.').at(-1);
  const sig=h=>b.subarray(0,h.length/2).toString('hex')===h;
  const tag=(at,n)=>b.toString('latin1',at,at+n);
  if(['jpg','jpeg'].includes(ext)&&sig('ffd8ff'))return 'image/jpeg';
  if(ext==='png'&&sig('89504e470d0a1a0a')&&tag(12,4)==='IHDR')return 'image/png';
  if(ext==='webp'&&tag(0,4)==='RIFF'&&tag(8,4)==='WEBP')return 'image/webp';
  if(ext==='gif'&&/^GIF8[79]a$/.test(tag(0,6)))return 'image/gif';
  if(['heic','heif'].includes(ext)&&tag(4,4)==='ftyp'&&['heic','heix','hevc','hevx','mif1','msf1'].includes(tag(8,4)))return 'image/heic';
  if(['tif','tiff'].includes(ext)&&(sig('49492a00')||sig('4d4d002a')))return 'image/tiff';
  if(ext==='pdf'&&tag(0,5)==='%PDF-')return 'application/pdf';
  if(ext==='xlsx'&&sig('504b0304'))return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
  if(['txt','csv'].includes(ext)&&!b.includes(0))return ext==='csv'?'text/csv':'text/plain';
}

async function parse(req){
  if(Number(req.headers.get('content-length'))>uploadCap)return;
  const form=await req.formData().catch(()=>null);
  const file=form?.get('file'),caption=form?.get('caption')??'',task=form?.get('task')??'';
  if(!(file instanceof File)||!file.size||file.size>maxFile||typeof caption!=='string'||caption.length>500||
     typeof task!=='string'||task.length>150||form.getAll('file').length!==1)return;
  const name=file.name.normalize('NFC').trim();
  if(!/^.+\.[a-z0-9]+$/i.test(name)||name.length>150||/[\\/:*?"<>|\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(name))return;
  const data=Buffer.from(await file.arrayBuffer()),mime=format(name,data);
  if(!mime)return;
  return {mutation:form.get('mutation'),name,task,caption:caption.trim(),mime,data,digest:createHash('sha256').update(data).digest('hex'),
    draftVersion:Number(form.get('draftVersion')),version:Number(form.get('version'))};
}

function attach(db,e,actor,file){
  const {task,caption,name,mime,digest,data}=file;
  if(e.version!==file.version)return stale();
  let title='';
  if(task){
    const head=db.prepare("SELECT max(version) v FROM lab_revisions WHERE kind='draft' AND owner=?").get(e.id);
    if(head.v!==file.draftVersion)return stale();
    const item=agenda(null,readDoc(db,'draft',e.id)).find(i=>i.key===task);
    if(!item)return stale();
    title=item.title;
  }
  const usage=db.prepare('SELECT count(*) n, coalesce(sum(bytes),0) used FROM lab_attachments WHERE experiment=?').get(e.id);
  if(usage.used+data.length>quota||usage.n>=500)return error('该实验的附件已达 256 MiB 或 500 个，含回收站。',413);
  const id=randomUUID();
  db.prepare(`INSERT INTO lab_attachments(id,experiment,task,title,name,mime,bytes,digest,caption,created,actor,data)
    VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`).run(id,e.id,task,title,name,mime,data.length,digest,caption,Date.now(),actor.username,data);
  return reply({ok:true,id});
}

function change(db,e,body){
  if(typeof body?.id!=='string')return missing();
  const file=db.prepare('SELECT name,deleted,version FROM lab_attachments WHERE experiment=? AND id=?').get(e.id,body.id);
  if(!file)return missing();
  if(file.version!==body.version)return stale();
  if(body.action==='purge'){
    if(!file.deleted||file.name!==body.confirm)return error('仅可彻底删除回收站内的文件，请输入完整文件名。');
    db.prepare('DELETE FROM lab_attachments WHERE experiment=? AND id=?').run(e.id,body.id);
  }else if(body.action==='caption'&&!file.deleted&&typeof body.caption==='string'&&body.caption.length<=500){
    db.prepare('UPDATE lab_attachments SET caption=?,version=version+1 WHERE experiment=? AND id=?').run(body.caption.trim(),e.id,body.id);
  }else if((body.action==='trash'&&!file.deleted)||(body.action==='restore'&&file.deleted)){
    db.prepare('UPDATE lab_attachments SET deleted=?,version=version+1 WHERE experiment=? AND id=?').run(file.deleted?null:Date.now(),e.id,body.id);
  }else return error('请检查附件状态。');
  return reply({ok:true});
}

function recycle(db,actor){
  const experiments=db.prepare(`SELECT id,name,project,version,deleted FROM lab_experiments
    WHERE account=? AND deleted IS NOT NULL ORDER BY deleted DESC`).all(actor.id);
  const files=db.prepare(`SELECT a.id,a.experiment,a.task,a.title,a.name,a.bytes,a.deleted,a.version,e.name AS run,e.state
    FROM lab_attachments a JOIN lab_experiments e ON a.experiment=e.id WHERE e.account=? AND
    e.deleted IS NULL AND a.deleted IS NOT NULL ORDER BY a.deleted DESC`).all(actor.id);
  return reply({experiments,files});
}

function report(db,e,known){
  const revision=reportVersion(db,e);
  if(known===revision)return reply({revision,unchanged:true});
  // Capture the report and the file manifest in one read transaction. Never include
  // account credentials, push settings, subscription tokens or another experiment.
  const run=summary(db,e);
  delete run.library;
  const query=`FROM lab_execution x WHERE experiment=? AND task<>'' AND version=(
    SELECT max(version) FROM lab_execution WHERE experiment=x.experiment AND task=x.task)`;
  if(db.prepare('SELECT coalesce(sum(length(CAST(snapshot AS BLOB))),0) n '+query).get(e.id).n>32*MiB)
    return error('当前执行记录过大，请分任务查看历史并保留整库备份。',413);
  const records=db.prepare('SELECT task,version,stamp,actor,reason,title,status,deferred,snapshot '+query+' ORDER BY stamp,id')
    .all(e.id).map(({snapshot,...v})=>({...v,...JSON.parse(snapshot)}));
  const timers=db.prepare('SELECT label,started,ended,paused,duration,paused_total FROM lab_timers WHERE owner=? ORDER BY started').all(e.id);
  const results=reportResults(db,e.account,e.id);
  return reply({revision,run,records,timers,results,guide:readDoc(db,'guide',e.id),draft:readDoc(db,'draft',e.id),files:list(db,e.id),generated:Date.now()});
}

export async function archive(req,db,actor){
  const {pathname,searchParams:q}=new URL(req.url);
  const id=req.headers.get('x-lab-experiment')??actor.id;
  if(req.method==='GET')return transaction(db,false,()=>{
    if(pathname==='/api/recycle')return recycle(db,actor);
    const e=findRun(db,actor.id,id);
    if(!e||e.deleted)return missing();
    if(pathname==='/api/report'){
      if(q.has('review')||q.has('compare'))return review(db,e,q);
      return report(db,e,q.get('known'))
    }
    if(!q.has('file')){
      const used=db.prepare('SELECT coalesce(sum(bytes),0) n FROM lab_attachments WHERE experiment=?').get(id).n;
      return reply({files:list(db,id),used,quota,maxFile});
    }
    const row=db.prepare('SELECT name,mime,data,version FROM lab_attachments WHERE experiment=? AND id=? AND deleted IS NULL').get(id,q.get('file'));
    if(!row)return missing();
    if(q.has('version')&&Number(q.get('version'))!==row.version)return stale();
    return new Response(row.data,{headers:{'Content-Type':row.mime,'Cache-Control':'private, no-store',
      'Content-Disposition':"attachment; filename*=UTF-8''"+encodeURIComponent(row.name).replace(/'/g,'%27'),
      'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; sandbox"}});
  });
  if(pathname!=='/api/attachments'||req.method!=='POST')return error('请求不支持。',405);
  const upload=req.headers.get('x-lab-action')==='upload';
  if(!upload&&!acceptsJson(req,'attachments'))return error('请求无效。',403);
  const body=upload?await parse(req):await req.json().catch(()=>null);
  if(!body)return error('请检查文件名、实际格式和大小（每个文件最多 12 MiB）。');
  return transaction(db,true,()=>{
    const e=findRun(db,actor.id,id);
    if(!e||e.deleted)return missing();
    if(e.state!=='active')return error('实验为只读，请先恢复进行。',423);
    if(upload&&body.mutation!==null){
      const {mutation,data,version,...identity}=body;
      // File bytes are already bound to the request by identity.digest.
      return once(db,id,mutation,identity,()=>attach(db,e,actor,{...body,version:e.version}));
    }
    return upload?attach(db,e,actor,body):change(db,e,body);
  });
}
