import {DatabaseSync} from 'node:sqlite';
import {mkdirSync,mkdtempSync,existsSync,linkSync,rmSync,createWriteStream,statSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {pipeline} from 'node:stream/promises';

process.umask(0o077);
const dir=resolve(process.env.DATA_DIR||'data');
const final=join(dir,'lab.sqlite');
function empty(){
 if(['','-wal','-shm','-journal'].some(ext=>existsSync(final+ext)))throw Error('目标已有数据库或日志。请在未启动过应用的空数据卷中恢复。');
}
if(process.stdin.isTTY)throw Error('请通过标准输入传入完整备份文件。');
mkdirSync(dir,{recursive:true,mode:0o700});
empty();
const folder=mkdtempSync(join(dir,'.restore-'));
const stage=join(folder,'restoring.sqlite');
try{
 await pipeline(process.stdin,createWriteStream(stage,{flags:'wx',mode:0o600}));
 if(statSync(stage).size<512)throw Error('备份文件不完整。');
 const db=new DatabaseSync(stage);
 try{
   const required=['lab_timers','lab_workspace_meta','lab_revisions','lab_revision_parts','lab_calendar','push_identity','push_devices','push_delivery','lab_sessions'];
   if(db.prepare('PRAGMA integrity_check').get()?.integrity_check!=='ok'||db.prepare('PRAGMA foreign_key_check').get())throw Error('备份完整性检查失败。');
   for(const name of required)if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(name))throw Error('需要知格（原发酵手记）v5 完整备份。');
   if(!db.prepare("SELECT scope FROM lab_workspace_meta WHERE owner='owner'").get()?.scope)throw Error('缺少个人工作区。');
   db.exec("PRAGMA journal_mode = DELETE; BEGIN IMMEDIATE; DELETE FROM lab_sessions; UPDATE lab_workspace_meta SET scope=lower(hex(randomblob(32))); COMMIT;");
 }finally{db.close()}
 empty();
 linkSync(stage,final);
 console.log('数据库已恢复。请启动服务并重新登录，检查日历链接和各设备提醒。');
}finally{rmSync(folder,{recursive:true,force:true})}
