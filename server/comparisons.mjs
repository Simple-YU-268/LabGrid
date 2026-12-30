import {randomUUID} from 'node:crypto';
import {reply} from './db.mjs';
import {comparison,digest,resolveBatches,sourceToken} from './review.mjs';

const fail=(error,status=400)=>reply({error},status);
const fields='id,name,stamp,links';
const meta=({id,name,stamp,links})=>({id,name,stamp,links:JSON.parse(links),source:'review',sourceName:'跨批次复盘'});

export function listComparisons(db,account){
 return db.prepare(`SELECT ${fields} FROM lab_comparisons WHERE account=? ORDER BY stamp DESC,rowid DESC`).all(account).map(meta)
}

export function savedComparison(db,account,id){
 const row=db.prepare(`SELECT ${fields},payload FROM lab_comparisons WHERE account=? AND id=?`).get(account,id);
 if(!row)return null;
 const saved=meta(row),data=JSON.parse(row.payload);
 const selected=resolveBatches(db,account,saved.links);
 const sourceState=selected instanceof Response?'unavailable':
   sourceToken(db,selected)===data.token?'current':'changed';
 return reply({...saved,...data,sourceState})
}

export function readComparison(db,account,{links,key,token}){
 const selected=resolveBatches(db,account,links);
 if(selected instanceof Response)return selected;
 const data=comparison(db,selected,key,token);
 return data instanceof Response?data:reply(data)
}

// Must run under a write transaction. The client can select data, but never
// supplies any statistics, labels, or rows to be written into a snapshot.
export function saveComparison(db,account,{mutation,links,key,token,note=''}){
 if(typeof mutation!=='string'||!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(mutation)||
    typeof note!=='string'||note.length>1000||note.includes('\0')||!Array.isArray(links)||links.length<2)
   return fail('请选择至少两个批次，备注最多 1000 字。');
 const request=digest([links,key,token,note.trim()]);
 const prior=db.prepare(`SELECT ${fields},request FROM lab_comparisons WHERE account=? AND mutation=?`).get(account,mutation);
 if(prior)return prior.request===request?reply(meta(prior)):fail('本次保存内容已变更，请重新核对。',409);
 const selected=resolveBatches(db,account,links);
 if(selected instanceof Response)return selected;
 const data=comparison(db,selected,key,token);
 if(data instanceof Response)return data;
 if(!data.batches[0].value||!data.batches.slice(1).some(b=>b.value))
   return fail('基准和至少一个对比批次需要有同口径的读数。');
 const m=data.metric;
 const name=[data.batches[0].name,m.step,'第 '+m.round+' 轮',m.label+(m.unit?' ('+m.unit+')':''),m.group].filter(Boolean).join(' · ');
 const payload=JSON.stringify({...data,note:note.trim()});
 if(Buffer.byteLength(payload)>8*1024*1024)return fail('本次对比超过 8 MiB，请减少批次。',413);
 const row={id:randomUUID(),name,stamp:Date.now(),links:JSON.stringify(links)};
 db.prepare(`INSERT INTO lab_comparisons(account,${fields},mutation,request,payload) VALUES(?,?,?,?,?,?,?,?)`)
   .run(account,row.id,name,row.stamp,row.links,mutation,request,payload);
 return reply(meta(row))
}
