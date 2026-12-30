import {editorAsset} from './editor-assets.mjs';
import {office} from './office.mjs';
import {wikiPage,screenshots} from './wiki.mjs';
import {datasets} from './datasets.mjs';
import {charts} from './charts.mjs';
import {results} from './results.mjs';
import {createServer} from 'node:http';
import {resolve,dirname,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {field} from './field.mjs';
import {archive,uploadCap} from './archive.mjs';
import {experiments,findRun} from './experiments.mjs';
import {accounts,defaultPassword,validPassword} from './accounts.mjs';
import {createHmac,randomBytes} from 'node:crypto';
import {openDatabase,reply,acceptsJson} from './db.mjs';
import {createCalendar} from './calendar.mjs';
import {workspace} from './workspace.mjs';
import {timers} from './timers.mjs';
import {createPush} from './push.mjs';
import {importBackup} from './restore.mjs';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'..');
const mime={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8',
  '.svg':'image/svg+xml','.png':'image/png','.webmanifest':'application/manifest+json; charset=utf-8'};
const common={'X-Content-Type-Options':'nosniff','X-Frame-Options':'DENY','Referrer-Policy':'no-referrer',
  'X-Robots-Tag':'noindex, noarchive','Cache-Control':'no-store',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; object-src 'none'; form-action 'self'; worker-src 'self'",
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()'};

const jsonError=(error,status=400)=>reply({error},status);
const privatePages=new Set(['/','/field.html','/dashboard.html','/archive.html','/index.html','/editor','/editor.html','/office.html']);
const publicFiles=new Set(['/wiki.html','/wiki.css','/wiki.js','/webapp.webmanifest','/apple-touch-icon.png','/icon-192.png','/icon-512.png','/icon-maskable-512.png','/app-icon.svg','/favicon.svg','/sw.js','/appearance.css','/login.css','/login.js','/login.html','/offline.html','/field.css','/field-store.js','/field.js','/record-inputs.js','/data-model.js','/sample-inputs.css']);
const staticFiles=new Map();
for(const f of readdirSync(resolve(root,'public'))){
  const type=mime[extname(f)];
  if(type)staticFiles.set('/'+f,{type,data:readFileSync(resolve(root,'public',f))});
}
for(const name of screenshots){
  publicFiles.add('/'+name);
  staticFiles.set('/'+name,{type:mime['.png'],data:readFileSync(resolve(root,'docs/wiki',name))});
}
const wiki=staticFiles.get('/wiki.html');
wiki.data=Buffer.from(wikiPage(wiki.data.toString()));
function asset(p,session,adminLogin) {
  const a=staticFiles.get(p);
  if(!a)return new Response('Not found',{status:404});
  // Both fields come from our restricted identifier alphabet, never a client-supplied display name.
  if(p==='/login.html')return new Response(a.data.toString().replaceAll('{{adminLogin}}',adminLogin),{headers:{'Content-Type':a.type,'Cache-Control':'no-store'}});
  const body=session&&a.type.startsWith('text/html')?a.data.toString().replace('<body>',`<body data-username="${session.username}" data-admin="${session.id==='owner'}" data-scope="${session.scope}" data-primary="${session.id}">`):a.data;
  return new Response(body,{headers:{'Content-Type':a.type,'Cache-Control':!session&&publicFiles.has(p)?'no-cache':'private,no-store'}})
}
function normalizeOrigin(value){
 const u=new URL(value);
 if(u.origin!==value.replace(/\/$/,'')||!(u.protocol==='https:'||
   (u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname))))throw Error('LAB_ORIGIN 需为独立 HTTPS 域名，本机测试可用 http://localhost:3000');
 return u.origin
}
export function createLab({filename,password,adminVerifier,sessionKey,setupCode,origin:configured,send,autoTick=true}){
 const origin=normalizeOrigin(configured);
 const secure=origin.startsWith('https:');
 const fresh=filename===':memory:'||!existsSync(filename);
 if(!adminVerifier&&!password)password=defaultPassword;
 const firstRun=password===defaultPassword;
 if(adminVerifier){
   if(password||!/^[a-f0-9]{32}:[a-f0-9]{128}$/.test(adminVerifier))throw Error('Invalid LAB_ADMIN_VERIFIER configuration');
 }else if(!validPassword(password)||password.includes('CHANGE_ME'))throw Error('Invalid LAB_PASSWORD');
 if(firstRun&&secure&&(!setupCode||setupCode.length<16))throw Error('请运行安装脚本生成 LAB_SETUP_CODE，已有数据库请保留原 LAB_PASSWORD。');
 if(sessionKey&&!/^[a-f0-9]{64}$/.test(sessionKey))throw Error('Invalid LAB_SESSION_KEY');
 if(adminVerifier&&!sessionKey)throw Error('Missing LAB_SESSION_KEY');
 // Preserve existing long-key sessions. Never use a short bootstrap password as a signing key.
 const keyMaterial=sessionKey?Buffer.from(sessionKey,'hex'):password.length>=20?password:randomBytes(32);
 const adminLogin=adminVerifier||firstRun?'admin':'owner';
 const db=openDatabase(filename);
 let users;
 try{users=accounts(db,{password,adminVerifier,adminLogin,fresh})}catch(err){db.close();throw err}
 const cal=createCalendar(db,origin),push=createPush(db,{origin,send});
 const cookieName=secure?'__Host-lab':'lab';
 const life=30*86400;
 const cookie=(v,seconds)=>`${cookieName}=${v}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${seconds}${secure?'; Secure':''}`;
 const stamp=token=>createHmac('sha256',keyMaterial).update(token).digest('hex');
 const attempts=new Map();
 function logged(req){
   const token=(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.split('=')[1];
   if(!token||!/^[A-Za-z0-9_-]{43}$/.test(token))return null;
   const hash=stamp(token);
   const user=db.prepare(`SELECT s.digest,u.id,u.username,u.revision,m.scope FROM lab_sessions s
     JOIN lab_users u ON u.id=s.owner JOIN lab_workspace_meta m ON m.owner=s.owner
     WHERE s.digest=? AND s.expires>? AND u.enabled=1`).get(hash,Date.now());
   if(user?.id==='owner')user.username=adminLogin;
   return user;
 }
 async function handle(req,ip){
   const url=new URL(req.url),p=url.pathname,method=req.method;
   if(!['GET','HEAD','POST'].includes(method))return new Response(null,{status:405});
   if(p.startsWith('/cal/')&&method!=='POST')return cal.feed(p,req.headers);
   if(p==='/healthz'&&method==='GET')return reply({ok:db.prepare('SELECT 1 n').get().n===1});
   if(method!=='POST'&&publicFiles.has(p))return asset(p,null,adminLogin);
   const upload=p==='/api/attachments'&&req.headers.get('x-lab-action')==='upload'&&
     req.headers.get('content-type')?.toLowerCase().startsWith('multipart/form-data;');
   if(method==='POST'&&(req.headers.get('origin')!==origin||req.headers.get('sec-fetch-site')==='cross-site'||
       !req.headers.get('x-lab-action')||(!upload&&!req.headers.get('content-type')?.toLowerCase().startsWith('application/json'))))
      return jsonError('请从本站页面提交，检查 LAB_ORIGIN 配置。',403);
   if(p==='/api/session'&&method==='POST'&&acceptsJson(req,'login')){
     const now=Date.now();
     const obj=await req.json().catch(()=>null);
     // A reverse proxy can put the whole team behind the same address.
     const name=typeof obj?.username==='string'?obj.username.trim().toLowerCase().slice(0,32):'owner';
     const key=ip+'|'+name;
     const bucket=id=>{
       const prev=attempts.get(id);
       if(prev?.expires>now)return prev;
       const entry={expires:now+600000,count:0};
       attempts.set(id,entry);
       return entry;
     };
     const network=bucket(ip);
     if(network.count>=100)return jsonError('尝试次数过多，请十分钟后重试。',429);
     const entry=bucket(key);
     if(entry.count>=(name==='admin'&&adminLogin==='admin'?5:10))return jsonError('尝试次数过多，请十分钟后重试。',429);
     entry.count++;network.count++;
     const actor=await users.authenticate(obj);
     if(actor===users.busy){
       entry.count--;network.count--;
       if(!entry.count&&attempts.get(key)===entry)attempts.delete(key);
       return jsonError('登录请求较多，请稍后重试。',429);
     }
     if(!actor||!users.active(actor))return jsonError('用户名或访问密码不正确。',401);
     if(actor.id==='owner'&&obj.password===defaultPassword){
       if(!obj.newPassword){
         entry.count--;network.count--;
         return reply({mustChangePassword:true,requiresCode:secure});
       }
       if(secure&&(!setupCode||obj.setupCode!==setupCode))return jsonError('激活码不正确',403);
       const result=await users.setPassword(actor,obj.newPassword);
       if(result.ok){network.count--;attempts.delete(key)}
       return result;
     }
     network.count--;
     attempts.delete(key);
     const token=randomBytes(32).toString('base64url');
     db.prepare('DELETE FROM lab_sessions WHERE expires<=?').run(now);
     const previous=logged(req);
     if(previous)db.prepare('DELETE FROM lab_sessions WHERE digest=?').run(previous.digest);
     db.prepare('INSERT INTO lab_sessions(digest,expires,owner) VALUES(?,?,?)').run(stamp(token),now+life*1000,actor.id);
     const {scope}=db.prepare('SELECT scope FROM lab_workspace_meta WHERE owner=?').get(actor.id);
     return Response.json({ok:true,username:actor.username,scope},{headers:{'Set-Cookie':cookie(token,life)}})
   }
   const session=logged(req);
   if(!session){
     if(privatePages.has(p)&&method!=='POST')return asset('/login.html',null,adminLogin);
     return jsonError('登录已过期，请重新登录。',401)
   }
   if(p.startsWith('/api/')&&req.headers.get('x-lab-scope')!==session.scope){
     const changed=jsonError('登录账号或工作区已变化，请重新打开页面。',403);
     changed.headers.set('X-Lab-Session','changed');return changed
   }
   if(p==='/field.html'&&method==='GET')return asset('/offline.html',session);
   if(p.startsWith('/univer/')&&method!=='POST')return editorAsset(p,req.headers);
   if(p==='/api/office')return office(req,db,session);
   if(p==='/api/datasets')return datasets(req,db,session);
   if(p==='/api/charts')return charts(req,db,session);
   if(p==='/api/results')return results(req,db,session);
   if(p==='/api/field')return field(req,db,session);
   if(p==='/api/accounts')return users.manage(req,session);
   if(method==='POST'&&p==='/api/session'&&acceptsJson(req,'logout')){
     const body=await req.json().catch(()=>null);
     if(typeof body?.endpoint==='string'){
       db.prepare('DELETE FROM push_devices WHERE owner=? AND endpoint=?').run(session.id,body.endpoint);
     }
     db.prepare('DELETE FROM lab_sessions WHERE digest=?').run(session.digest);
     return Response.json({ok:true},{headers:{'Set-Cookie':cookie('',0)}})
   }
   if(['/api/attachments','/api/report','/api/recycle'].includes(p))return archive(req,db,session);
   if(p==='/api/experiments')return experiments(req,db,session);
   if(['/api/workspace','/api/import','/api/timers'].includes(p)){
     const id=req.headers.get('x-lab-experiment')??session.id;
     if(p==='/api/timers'&&url.searchParams.get('all')==='1')return timers(req,db,id,session.id);
     const run=findRun(db,session.id,id);
     if(!run||run.deleted)return jsonError('该实验不存在或已移至回收站，请返回工作台。',404);
     if(p==='/api/workspace')return workspace(req,db,id);
     if(p==='/api/import'&&method==='POST')return importBackup(req,db,id);
     if(p==='/api/timers')return timers(req,db,id);
   }
   if(p==='/api/calendar')return cal.manage(req,session.id);
   if(p==='/api/push')return push.handle(req,session.id);
   if(method==='POST')return jsonError('不存在此操作',404);
   return asset(p==='/'?'/dashboard.html':p==='/editor'?'/editor.html':p,session)
 }
 const server=createServer({maxHeaderSize:16384,requestTimeout:30000,headersTimeout:15000},async (input,out)=>{
   try{
     const url=new URL(input.url,origin);
     if(url.origin!==origin||!input.url.startsWith('/')||input.url.startsWith('//')){out.writeHead(400,common);out.end();return}
     const method=input.method==='HEAD'?'GET':input.method;
     const uploading=url.pathname==='/api/attachments'&&input.headers['x-lab-action']==='upload';
     if(method==='POST'&&uploading){
       const actor=logged({headers:new Headers(input.headers)});
       if(!actor||input.headers.origin!==origin||actor.scope!==input.headers['x-lab-scope']){
         out.writeHead(actor?403:401,{...common,'Connection':'close'});out.end();return;
       }
     }
     const cap=url.pathname==='/api/office'?9*1024*1024:url.pathname==='/api/datasets'?5*1024*1024:uploading?uploadCap:url.pathname==='/api/import'?34*1024*1024:url.pathname==='/api/workspace'?9*1024*1024:['/api/experiments','/api/field'].includes(url.pathname)?256*1024:49152;
     let body;
     if(method==='POST'){
       let n=0;const chunks=[];
       for await (const chunk of input){n+=chunk.length;if(n>cap){out.writeHead(413,common);out.end();return}chunks.push(chunk)}
       body=Buffer.concat(chunks)
     }
     const req=new Request(url,{method,headers:input.headers,body});
     const ip=input.socket.remoteAddress;
     const result=await handle(req,ip);
     const buffer=Buffer.from(await result.arrayBuffer());
     const headers={...common,...Object.fromEntries(result.headers)};
     if(result.status!==304)headers['Content-Length']=buffer.length;
     out.writeHead(result.status,headers);
     out.end(input.method==='HEAD'?undefined:buffer)
   }catch{
     if(!out.headersSent)out.writeHead(500,{...common,'Content-Type':'application/json; charset=utf-8'});
     out.end('{"error":"服务暂时不可用，请检查存储和配置。"}')
   }
 });
 let timer;
 if(autoTick)timer=setInterval(()=>{push.tick().catch(()=>console.warn('请检查推送队列。'));for(const [ip,e] of attempts)if(e.expires<=Date.now())attempts.delete(ip)},3000);
 async function close(){
   clearInterval(timer);
   if(server.listening)await new Promise(resolve=>server.close(resolve));
   await push.close();db.close()
 }
 return {server,db,close,handle,push}
}

if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 process.umask(0o077);
 if(existsSync(resolve(root,'.env')))process.loadEnvFile(resolve(root,'.env'));
 const port=Number(process.env.PORT||3000),host=process.env.HOST||'127.0.0.1';
 const origin=process.env.LAB_ORIGIN||'http://localhost:'+port;
 const lab=createLab({filename:resolve(process.env.DATA_DIR||resolve(root,'data'),'lab.sqlite'),password:process.env.LAB_PASSWORD,origin,
   adminVerifier:process.env.LAB_ADMIN_VERIFIER,sessionKey:process.env.LAB_SESSION_KEY,setupCode:process.env.LAB_SETUP_CODE});
 lab.server.listen(port,host,()=>console.log('知格 LabGrid 已启动 '+origin));
 let closing=false;
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{if(!closing){closing=true;await lab.close()}})
}
