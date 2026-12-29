import {backup, DatabaseSync} from 'node:sqlite';
import {mkdirSync,existsSync,chmodSync} from 'node:fs';
import {join,resolve} from 'node:path';
process.umask(0o077);
const dataDir=resolve(process.env.DATA_DIR||'data');
const dbpath=join(dataDir,'lab.sqlite');
if(!existsSync(dbpath))throw Error('找不到 lab.sqlite，请核对 DATA_DIR。');
const folder=join(dataDir,'backups');
mkdirSync(folder,{recursive:true,mode:0o700});
const filename=join(folder,'lab-'+new Date().toISOString().replace(/[:.]/g,'-')+'.sqlite');
const db=new DatabaseSync(dbpath,{readOnly:true});
try{
 await backup(db,filename);chmodSync(filename,0o600);
 const check=new DatabaseSync(filename,{readOnly:true});
 try{if(check.prepare('PRAGMA integrity_check').get().integrity_check!=='ok')throw Error('备份完整性检查失败')}finally{check.close()}
 console.log(filename);
}finally{db.close()}
