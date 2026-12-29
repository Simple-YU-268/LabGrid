import {createServer} from 'node:http';
import {resolve,dirname,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {readFileSync,readdirSync,existsSync} from 'node:fs';
import {createHmac,randomBytes,timingSafeEqual,createHash} from 'node:crypto';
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
const digest=s=>createHash('sha256').update(s).digest();
const jsonError=(error,status=400)=>reply({error},status);
const privatePages=new Set(['/','/index.html','/editor','/editor.html']);
const publicFiles=new Set(['/webapp.webmanifest','/apple-touch-icon.png','/icon-192.png','/icon-512.png','/app-icon.svg','/favicon.svg','/sw.js','/login.css','/login.js','/login.html','/offline.html']);
const staticFiles=new Map();
for(const f of readdirSync(resolve(root,'public'))){
  const type=mime[extname(f)];
  if(type)staticFiles.set('/'+f,{type,data:readFileSync(resolve(root,'public',f))});
}
function asset(p) {
  const a=staticFiles.get(p);
  if(!a)return new Response('Not found',{status:404});
  return new Response(a.data,{headers:{'Content-Type':a.type,'Cache-Control':publicFiles.has(p)?'no-cache':'private,no-store'}})
}
function normalizeOrigin(value){
 const u=new URL(value);
 if(u.origin!==value.replace(/\/$/,'')||!(u.protocol==='https:'||
   (u.protocol==='http:'&&['localhost','127.0.0.1','[::1]'].includes(u.hostname))))throw Error('LAB_ORIGIN 需为独立 HTTPS 域名，本机测试可用 http://localhost:3000');
 return u.origin
}
export function createLab({filename,password,origin:configured,send,autoTick=true}){
 const origin=normalizeOrigin(configured);
 if(!password||password.length<20||password.length>256||password.includes('CHANGE_ME'))throw Error('请先运行安装配置，设置随机 LAB_PASSWORD。');
 const db=openDatabase(filename);
 const cal=createCalendar(db,origin),push=createPush(db,{origin,send});
 const secure=origin.startsWith('https:');
 const cookieName=secure?'__Host-lab':'lab';
 const life=30*86400;
 const cookie=(v,seconds)=>`${cookieName}=${v}; HttpOnly; SameSite=Lax; Path=/; Max-Age=${seconds}${secure?'; Secure':''}`;
 const stamp=token=>createHmac('sha256',password).update(token).digest('hex');
 db.exec('CREATE TABLE IF NOT EXISTS lab_sessions(digest TEXT PRIMARY KEY,expires INTEGER NOT NULL);');
 const attempts=new Map();
 function logged(req){
   const token=(req.headers.get('cookie')||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookieName+'='))?.split('=')[1];
   if(!token||!/^[A-Za-z0-9_-]{43}$/.test(token))return null;
   const hash=stamp(token);
   return db.prepare('SELECT 1 FROM lab_sessions WHERE digest=? AND expires>?').get(hash,Date.now())?hash:null
 }
 async function handle(req,ip){
   const url=new URL(req.url),p=url.pathname,method=req.method;
   if(!['GET','HEAD','POST'].includes(method))return new Response(null,{status:405});
   if(p.startsWith('/cal/')&&method!=='POST')return cal.feed(p,req.headers);
   if(p==='/healthz'&&method==='GET')return reply({ok:db.prepare('SELECT 1 n').get().n===1});
   if(method!=='POST'&&publicFiles.has(p))return asset(p);
   if(method==='POST'&&(req.headers.get('origin')!==origin||req.headers.get('sec-fetch-site')==='cross-site'||
       !req.headers.get('x-lab-action')||!req.headers.get('content-type')?.toLowerCase().startsWith('application/json')))
      return jsonError('请从本站页面提交，检查 LAB_ORIGIN 配置。',403);
   if(p==='/api/session'&&method==='POST'&&acceptsJson(req,'login')){
     const now=Date.now();
     const prev=attempts.get(ip),entry=prev?.expires>now?prev:{expires:now+600000,count:0};
     if(entry.count>=10)return jsonError('尝试次数过多，请十分钟后重试。',429);
     const obj=await req.json().catch(()=>null);
     if(typeof obj?.password!=='string'||!timingSafeEqual(digest(obj.password),digest(password))){
       entry.count++;attempts.set(ip,entry);return jsonError('访问密码不正确。',401);
     }
     attempts.delete(ip);
     const token=randomBytes(32).toString('base64url');
     db.prepare('DELETE FROM lab_sessions WHERE expires<=?').run(now);
     db.prepare('INSERT INTO lab_sessions VALUES(?,?)').run(stamp(token),now+life*1000);
     return Response.json({ok:true},{headers:{'Set-Cookie':cookie(token,life)}})
   }
   const session=logged(req);
   if(!session){
     if(privatePages.has(p)&&method!=='POST')return asset('/login.html');
     return jsonError('登录已过期，请重新登录。',401)
   }
   if(method==='POST'&&p==='/api/session'&&acceptsJson(req,'logout')){
     db.prepare('DELETE FROM lab_sessions WHERE digest=?').run(session);
     return Response.json({ok:true},{headers:{'Set-Cookie':cookie('',0)}})
   }
   if(p==='/api/workspace')return workspace(req,db);
   if(p==='/api/timers')return timers(req,db);
   if(p==='/api/calendar')return cal.manage(req);
   if(p==='/api/push')return push.handle(req);
   if(p==='/api/import'&&method==='POST')return importBackup(req,db);
   if(method==='POST')return jsonError('不存在此操作',404);
   return asset(p==='/'?'/index.html':p==='/editor'?'/editor.html':p)
 }
 const server=createServer({maxHeaderSize:16384,requestTimeout:30000,headersTimeout:15000},async (input,out)=>{
   try{
     const url=new URL(input.url,origin);
     if(url.origin!==origin||!input.url.startsWith('/')||input.url.startsWith('//')){out.writeHead(400,common);out.end();return}
     const method=input.method==='HEAD'?'GET':input.method;
     const cap=url.pathname==='/api/import'?34*1024*1024:url.pathname==='/api/workspace'?9*1024*1024:49152;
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
 const lab=createLab({filename:resolve(process.env.DATA_DIR||resolve(root,'data'),'lab.sqlite'),password:process.env.LAB_PASSWORD,origin});
 lab.server.listen(port,host,()=>console.log('发酵手记已启动 '+origin));
 let closing=false;
 for(const signal of ['SIGINT','SIGTERM'])process.on(signal,async()=>{if(!closing){closing=true;await lab.close()}})
}
