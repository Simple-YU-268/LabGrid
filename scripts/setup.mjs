import { randomBytes } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const domain=process.argv[2]?.toLowerCase(),mode=process.argv[3]||'https';
const local=domain==='localhost';
if(!['proxy','https'].includes(mode)||!domain||(!local&&(!/^[a-z0-9.-]+$/.test(domain)||!domain.includes('.')||domain.length>253||
   !domain.split('.').every(k=>/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(k))))){
  console.error('请提供有效域名，例如 node scripts/setup.mjs lab.example.org。请省略协议和路径。');process.exit(1)
}
const origin=local?'http://localhost:3000':'https://'+domain;
const env=`LAB_DOMAIN=${domain}\nLAB_ORIGIN=${origin}\nLAB_PASSWORD=password\nLAB_SESSION_KEY=${randomBytes(32).toString('hex')}\nLAB_SETUP_CODE=${randomBytes(18).toString('base64url')}\nCOMPOSE_PROFILES=${mode==='https'&&!local?'https':''}\n`;
try{writeFileSync('.env',env,{flag:'wx',mode:0o600})}catch(e){
 if(e.code==='EEXIST'){console.error('已存在 .env，保留原配置。');process.exit(1)}
 throw e
}
console.log('已生成 .env。初始账号 admin，初始密码 password。公网首次改密还需 .env 中的 LAB_SETUP_CODE。');
console.log('站点地址 '+origin);
const extra=mode==='proxy'||local?' -f compose.proxy.yaml':'';
console.log('从源码构建请运行 docker compose -f compose.yaml'+extra+' up -d --build');
console.log('使用已导入的镜像请运行 docker compose -f compose.yaml -f compose.image.yaml'+extra+' up -d --no-build');
if(local)console.log('直接运行 Node.js 可使用 npm ci --ignore-scripts && npm start');
