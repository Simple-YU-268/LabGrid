import {randomBytes, randomUUID, scrypt, scryptSync, timingSafeEqual} from 'node:crypto';
import {promisify} from 'node:util';
import {acceptsJson, reply, transaction, owner} from './db.mjs';
const derive=promisify(scrypt);
const hex=n=>randomBytes(n).toString('hex');
const cost={N:32768,r:8,p:3,maxmem:64*1024*1024};
const hash=(value,salt)=>derive(value,Buffer.from(salt,'hex'),64,cost);
export const defaultPassword='password';
export const validPassword=p=>typeof p==='string'&&p.trim()!==''&&[...p].length>=6&&p.length<=256;
const normalize=name=>typeof name==='string'?name.trim().toLowerCase():'';
const valid=name=>/^[a-z0-9][a-z0-9._-]{1,31}$/.test(name);
const fail=(error,status=400)=>reply({error},status);
export function accounts(db,{password,adminVerifier,adminLogin,fresh}){
  const lookup=db.prepare('SELECT * FROM lab_users WHERE username=?');
  if(adminLogin!==owner&&lookup.get(adminLogin))throw Error('Administrator login is already taken');
  const initialAdmin=lookup.get(owner);
  const [salt,encoded]=adminVerifier?adminVerifier.split(':'):[hex(16)];
  const verifier=encoded?Buffer.from(encoded,'hex'):scryptSync(password,Buffer.from(salt,'hex'),64,cost);
  // Never claim an existing workspace with an implicit default credential.
  if(password===defaultPassword&&!initialAdmin.verifier){
    if(!fresh)throw Error('已有数据库，请保留原 LAB_PASSWORD 或 LAB_ADMIN_VERIFIER。');
    db.prepare('UPDATE lab_users SET salt=?,verifier=? WHERE id=? AND verifier IS NULL').run(salt,verifier,owner);
  }
  const dummy=hex(16);
  const changes=new Map();
  let busy=0;
  const overloaded=Symbol('busy');
  async function authenticate(input){
    const username=normalize(input?.username??(adminLogin===owner?owner:''));
    if(!valid(username)||typeof input?.password!=='string'||input.password.length>256)return null;
    if(username===owner&&adminLogin!==owner)return null;
    const isAdmin=username===adminLogin;
    const row=lookup.get(isAdmin?owner:username);
    if(busy>=3)return overloaded;
    busy++;
    try{
      // The server credential only applies to the original, unmodified administrator.
      const initial=isAdmin&&row?.id===owner&&row.revision===1&&row.salt==null&&row.verifier==null;
      const key=await hash(input.password,initial?salt:(row?.salt??dummy));
      const expected=initial?verifier:row?.verifier;
      if(!row?.enabled||!expected||key.length!==expected.length||!timingSafeEqual(key,expected))return null;
      if(isAdmin)return row.id===owner?{...row,username:adminLogin}:null;
      return row.id===owner?null:row;
    }finally{busy--}
  }
  function active(actor){
    return db.prepare('SELECT 1 FROM lab_users WHERE id=? AND enabled=1 AND revision=?').get(actor.id,actor.revision);
  }
  function overview(actor){
    return reply({username:actor.username,admin:actor.id===owner,
      members:actor.id===owner?db.prepare("SELECT username,enabled FROM lab_users WHERE id<>'owner' ORDER BY username").all():undefined});
  }
  async function setPassword(actor,password){
    if(!validPassword(password))return fail('新密码需要 6 至 256 个字符');
    if(password===defaultPassword)return fail('请使用不同于初始密码的新密码');
    if(busy>=3)return fail('请求较多，请稍后重试。',429);
    const salt=hex(16);
    let verifier;
    busy++;
    try{verifier=await hash(password,salt)}finally{busy--}
    return transaction(db,true,()=>{
      if(!active(actor))return fail('请重新登录',401);
      db.prepare('UPDATE lab_users SET salt=?,verifier=?,revision=revision+1 WHERE id=?').run(salt,verifier,actor.id);
      db.prepare('DELETE FROM lab_sessions WHERE owner=?').run(actor.id);
      changes.delete(actor.id);
      return reply({ok:true,username:actor.username,passwordChanged:true});
    });
  }
  async function manage(req,actor){
    if(req.method==='GET')return overview(actor);
    if(!acceptsJson(req,'accounts'))return fail('无效请求',403);
    const body=await req.json().catch(()=>null);
    const action=body?.action;
    const self=action==='password';
    if(!self&&actor.id!==owner)return fail('仅管理员可管理成员',403);
    if(!['create','reset','enable','disable','password'].includes(action))return fail('未知操作');
    if(self){
      let limit=changes.get(actor.id);
      if(!limit||limit.until<=Date.now()){
        limit={tries:0,until:Date.now()+600000};
        changes.set(actor.id,limit);
      }
      if(limit.tries>=5)return fail('尝试次数过多，请十分钟后重试。',429);
      limit.tries++;
      const verified=await authenticate({username:actor.username,password:body.current});
      if(verified===overloaded){limit.tries--;return fail('请求较多，请稍后重试。',429)}
      if(!verified||verified.id!==actor.id)return fail('当前密码不正确');
      return setPassword(actor,body.password);
    }
    const name=normalize(body.username);
    if(name===owner||name===adminLogin||!valid(name))return fail('成员名须为 2 至 32 位字母、数字、点、短横线或下划线，首位为字母或数字，不可使用管理员名称。');
    const user=lookup.get(name);
    if(action==='create'&&user)return fail('此用户名已存在',409);
    if(action!=='create'&&!user)return fail('找不到该成员',404);
    const writePassword=action==='create'||action==='reset';
    const generated=writePassword?randomBytes(18).toString('base64url'):undefined;
    const salt=hex(16);
    let verifier=null;
    if(writePassword){
      if(busy>=3)return fail('请求较多，请稍后重试。',429);
      busy++;
      try{verifier=await hash(generated,salt)}finally{busy--}
    }
    return transaction(db,true,()=>{
      if(!active(actor))return fail('请重新登录',401);
      if(lookup.get(name)?.revision!==user?.revision)return fail('成员状态已更新，请刷新',409);
      if(action==='create'){
        const id=randomUUID();
        db.prepare('INSERT INTO lab_users(id,username,salt,verifier) VALUES(?,?,?,?)').run(id,name,salt,verifier);
        db.prepare('INSERT INTO lab_workspace_meta(owner,scope) VALUES(?,?)').run(id,hex(32));
        db.prepare('INSERT INTO lab_calendar(owner) VALUES(?)').run(id);
      }else{
        if(action==='reset')changes.delete(user.id);
        if(writePassword)db.prepare('UPDATE lab_users SET salt=?,verifier=?,revision=revision+1 WHERE id=?').run(salt,verifier,user.id);
        else db.prepare('UPDATE lab_users SET enabled=?,revision=revision+1 WHERE id=?').run(Number(action==='enable'),user.id);
        db.prepare('DELETE FROM lab_sessions WHERE owner=?').run(user.id);
        if(action==='disable'||action==='reset'){
          db.prepare('UPDATE lab_calendar SET token=NULL,namespace=NULL,generation=generation+1 WHERE owner=?').run(user.id);
          db.prepare('DELETE FROM push_devices WHERE owner=?').run(user.id);
        }
      }
      return reply({ok:true,username:name,generated});
    });
  }
  return {authenticate,active,manage,setPassword,busy:overloaded};
}
