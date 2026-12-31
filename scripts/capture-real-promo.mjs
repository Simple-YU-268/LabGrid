import { createLab } from '../server/main.mjs';
import { randomUUID } from 'node:crypto';
import { mkdirSync,readFileSync,writeFileSync,mkdtempSync,rmSync,existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve,join } from 'node:path';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
const require=createRequire(join(process.env.PROMO_PLAYWRIGHT,'package.json'));
const { chromium }=require('playwright-core');
const source=process.env.PROMO_SOURCE;
assert.match(source,/^[a-f0-9]{40}$/);
const version=JSON.parse(readFileSync('package.json')).version;
assert.equal(version,'6.0.0');
const out=resolve('promo-output'),rawDir=join(out,'screenshots'),designDir=join(out,'posters');
mkdirSync(rawDir,{recursive:true});mkdirSync(designDir,{recursive:true});
const temp=mkdtempSync(join(tmpdir(),'labgrid-screens-')),origin='http://127.0.0.1:3217';
const password=randomUUID();
const lab=createLab({filename:join(temp,'demo.sqlite'),password,origin,autoTick:false,send:async()=>{}});
let browser;
const wall=(day,h,m=0)=>{let d=new Date(Date.now()+28800000+day*86400000).toISOString().slice(0,10);return d+'T'+String(h).padStart(2,'0')+':'+String(m).padStart(2,'0')};
const seedStart=wall(0,8);
const step=(key,name,offset,len=30,extra={})=>({key,name,details:'',kind:1,mode:'relative',base:'',offset,fixed:seedStart,count:1,len,gap:60,alerts:[10],...extra});
const fields=[{id:'od',label:'OD600',type:'number',min:0,max:null,unit:'',precision:3,required:true},{id:'concentration',label:'产物浓度',type:'number',min:0,max:null,unit:'g/L',precision:3,required:false},{id:'volume',label:'取样体积',type:'number',min:0,max:null,unit:'mL',precision:1,required:false},{id:'note',label:'观测备注',type:'memo',required:false}];
const nodes=[
 step('medium','配制发酵培养基',0,30,{details:'核对培养基配方、批次和体积。'}),
 step('inoculation','接种并开始培养',10,40,{mode:'after',base:'medium',details:'记录接种时间及初始培养条件。'}),
 step('sample','取样与 OD600 测定',20,30,{mode:'after',base:'inoculation',recordFields:fields,details:'核对样品编号，记录 OD600、产物浓度与取样体积。'}),
 step('hplc','HPLC 样品前处理',170,45,{mode:'after',base:'sample',details:'记录稀释倍数与检测批次。'}),
 step('next','24 h 取样与产物检测',1540,30,{recordFields:fields,count:4,gap:1440,details:'按计划采样，统一记录浓度。'}),
 step('summary','汇总实验数据',7300,35,{details:'检查原始记录与数据完整性。'})
];
let cookie='',scope='';
async function raw(path,body,action,run) {
 const response=await lab.handle(new Request(origin+'/api/'+path,{method:body?'POST':'GET',headers:{origin,cookie,'X-Lab-Scope':scope,'X-Lab-Action':action||path.split('?')[0],...(run?{'X-Lab-Experiment':run}:{}),'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined}),'loop');
 const result=await response.json();
 if(!response.ok)throw Error(path+' '+response.status+' '+JSON.stringify(result).slice(0,300));
 if(path==='session'){cookie=response.headers.get('set-cookie').split(';')[0];scope=result.scope}
 return result;
}
const seed=async()=>{
 await raw('session',{username:'owner',password},'login');
 // Use only the shipped server APIs on a fresh temporary database.
 const create=async(name,project,plan,steps)=>raw('experiments',{action:'create',name,project,plan,customOnly:true,workflow:{nodes:steps}});
 const a=await create('发酵性能评估 · A 批次','生物制造',seedStart,nodes);
 const b=await create('发酵性能评估 · B 批次','生物制造',wall(0,7,30),nodes);
 const m=await create('MOF 稳定性评估','材料表征',wall(0,10),[
  step('prep','准备材料样品',0,30),step('uv','检测吸收光谱',60,45,{recordFields:[{id:'abs',label:'吸光度',type:'number',min:0,max:null,unit:'',required:false,precision:3}]}),step('check','整理光谱原始数据',1440,40),step('comparison','对比材料稳定性',4320,30)
 ]);
 const e=await create('酶活性对照实验','生物制造',wall(0,11),[
  step('prep','准备标准样品',0,20),step('activity','测定酶活性',120,30,{recordFields:[{id:'activity',label:'酶活性',type:'number',min:0,max:null,unit:'U/mL',required:false,precision:2}]}),step('review','复核重复样本',1500,30)
 ]);
 const getRun=async id=>(await raw('experiments')).runs.find(x=>x.id===id);
 for(const id of [a.id,b.id]){
   for(const ix of [0,1]){
     const r=await getRun(id),item=r.items.filter(i=>i.step)[ix];
     await raw('experiments',{action:'mark',id,key:item.key,done:true,version:r.version,draftVersion:r.draftVersion});
   }
   const r=await getRun(id),item=r.items.find(i=>i.step==='sample')||r.items.filter(i=>i.step)[2];
   await raw('experiments',{action:'record',id,key:item.key,base:0,version:r.version,draftVersion:r.draftVersion,status:'open',values:{od:id===a.id?'0.826':'0.761',concentration:id===a.id?'0.52':'0.45',volume:'1.0',note:'演示记录：样品编号核对完成。'},flagged:false,note:'演示数据'});
 }
 const defaults=(await raw('experiments')).runs.filter(x=>![a.id,b.id,m.id,e.id].includes(x.id));
 for(const r of defaults){try{await raw('experiments',{action:'archived',id:r.id,version:r.version})}catch{/* Optional starter example may be protected. */}}
 const t={name:'培养时间',type:'number',unit:'h'},g={name:'实验组别',type:'category',unit:''},rep={name:'重复编号',type:'repeat',unit:''},y={name:'产物浓度',type:'number',unit:'g/L'};
 const rows=[];
 for(const [name,seq] of Object.entries({'对照组':[0,.13,.46,.78,1.04,1.18],'处理组 A':[0,.22,.72,1.39,2.05,2.36],'处理组 B':[0,.18,.59,1.06,1.48,1.63]})){
  seq.forEach((v,i)=>{for(let j=0;j<3;j++)rows.push([String(i*24),name,String(j+1),Math.max(0,v+(j-1)*(i?0.025+i*0.009:0)).toFixed(3)])})
 }
 const ds=await raw('datasets',{action:'create',version:0,name:'发酵性能 · 演示数据',description:'三个实验组的发酵产物浓度（演示数据，不代表真实研究结果）',links:[a.id,b.id],columns:[t,g,rep,y],rows});
 const chart=await raw('charts',{action:'create',version:0,name:'产物浓度变化 · 均值 ± SD',datasetId:ds.id,config:{kind:'line',x:t,y,group:g,aggregate:'mean',error:'sd'}});
 await raw('datasets',{action:'create',version:0,name:'酶活性测定 · 演示数据',description:'对照组与处理组示例读数',links:[e.id],columns:[g,{name:'酶活性',type:'number',unit:'U/mL'}],rows:[['对照组','1.21'],['对照组','1.18'],['处理组','1.76'],['处理组','1.81']]});
 return {a:a.id,b:b.id,m:m.id,e:e.id,ds:ds.id,chart:chart.id};
};
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
async function snap(p,name,expect){
 if(expect)await p.locator(expect).first().waitFor({state:'visible',timeout:15000});
 await p.evaluate(async()=>{await document.fonts.ready;document.activeElement?.blur();});
 await p.waitForTimeout(600);
 await p.screenshot({path:join(rawDir,name+'.png'),animations:'disabled'});
 const b=readFileSync(join(rawDir,name+'.png'));console.log('CAPTURE',name,b.readUInt32BE(16),b.readUInt32BE(20));
}
const uri=(name)=>'data:image/png;base64,'+readFileSync(join(rawDir,name+'.png')).toString('base64');
const logo='data:image/svg+xml;base64,'+readFileSync('public/app-icon.svg').toString('base64');
const styles=`
*{box-sizing:border-box}html,body{margin:0;overflow:hidden;width:100%;height:100%;font-family:"Noto Sans CJK SC","Noto Sans CJK","Arial",sans-serif}
body{background:#f4f5f8;color:#191a20;position:relative;background-image:radial-gradient(ellipse at 80% 65%,#e7f1ff 0,transparent 68%)}
.brand{display:flex;align-items:center;gap:16px;font-size:31px;line-height:1;font-weight:750;letter-spacing:-1px}
.brand img{width:52px;height:52px;border-radius:13px;box-shadow:0 1px 5px #172a4220}
.brand small{font-weight:500;font-size:19px;color:#585d69;letter-spacing:0;margin-left:auto}
.kicker{color:#005dc6;font-weight:700;letter-spacing:1px;font-size:23px}
h1{margin:12px 0 12px;font-size:58px;line-height:1.22;letter-spacing:-2px;font-weight:800}
h1 em{font-style:normal;color:#005dc6}
.desc{font-weight:400;font-size:26px;line-height:1.55;color:#585d69;margin:0}
.screen{overflow:hidden;border:1px solid #d7dce7;background:white;border-radius:19px;box-shadow:0 18px 44px #223a641c,0 2px 9px #1a2a3d0d}
.screen img{width:100%;display:block;height:auto}
.phone{border:6px solid #fff;border-radius:31px;box-shadow:0 19px 45px #223a6431,0 0 0 1px #d7dce7;overflow:hidden;background:#f4f5f8}
.phone img{width:100%;height:auto;display:block}
.label{font-weight:650;color:#585d69;font-size:18px;margin-bottom:10px}
.footer{border-top:1px solid #d5dde8;color:#585d69;display:flex;justify-content:space-between;align-items:center;gap:24px;font-size:18px;line-height:1.5}
.hero .brand{position:absolute;left:82px;right:82px;top:58px}
.hero .copy{position:absolute;left:82px;right:82px;top:144px}
.hero h1{font-size:69px;line-height:1.14;margin:9px 0 14px}
.hero .desc{font-size:27px}
.hero .pc{position:absolute;left:82px;top:312px;width:1074px}
.hero .mob{position:absolute;left:1200px;top:312px;width:298px}
.hero .side{position:absolute;left:1550px;top:402px;width:286px;color:#585d69;font-size:21px;line-height:1.8}
.hero .side strong{display:block;color:#005dc6;font-size:25px;margin-bottom:14px}
.hero .footer{position:absolute;left:82px;right:82px;bottom:29px;padding-top:14px}
.hero .screen img{height:640px;object-fit:contain;object-position:top center}
.hero .phone img{height:620px;object-fit:contain;object-position:top center}
.poster .brand{position:absolute;left:64px;right:64px;top:56px}
.poster .copy{position:absolute;left:64px;right:64px;top:150px}
.poster .copy h1{font-size:57px;max-width:950px}
.poster .art{position:absolute;top:395px;left:64px;right:64px}
.poster .art .screen img{width:100%;height:auto;max-height:730px;object-fit:contain}
.poster .mobile-pair{display:flex;justify-content:center;gap:38px;align-items:flex-start}
.poster .mobile-pair .phone{width:319px}
.poster .mobile-pair .phone img{width:100%;height:auto}
.poster .footer{position:absolute;left:64px;right:64px;bottom:58px;padding-top:16px;font-size:18px}
.poster .note{position:absolute;left:64px;right:64px;bottom:132px;color:#005dc6;font-size:22px;font-weight:650;line-height:1.5}
.poster .single-phone{display:flex;gap:38px;align-items:center;justify-content:center}
.poster .single-phone .phone{width:310px}
.poster .single-phone .desktop{flex:1}
`;
function html(cls,body){return '<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><style>'+styles+'</style></head><body class="'+cls+'">'+body+'</body></html>'}
const brand=(en=false)=>'<div class="brand"><img alt="" src="'+logo+'">知格 · LabGrid <small>v'+version+' · '+(en?'Open source':'开源实验工作台')+'</small></div>';
const screen=(name,kind='screen')=>'<div class="'+kind+'"><img alt="'+esc(name)+'" src="'+uri(name)+'"></div>';
function footer(en=false){return '<div class="footer"><span>github.com/Simple-YU-268/LabGrid</span><span>'+(en?'Real product UI · Synthetic data':'真实产品界面 · 演示数据')+' · '+source.slice(0,7)+'</span></div>'}
async function compose(p,name,w,h,body){
 await p.setViewportSize({width:w,height:h});await p.setContent(body);await p.evaluate(async()=>{await document.fonts.ready;await Promise.all(Array.from(document.images,i=>i.decode()))});
 // Avoid any screenshot substitution: inputs are exactly the captured PNGs.
 await p.screenshot({path:join(designDir,name+'.png'),animations:'disabled'});
}
try{
 await new Promise(r=>lab.server.listen(3217,'127.0.0.1',r));
 const ids=await seed();
 console.log('SEEDED product demo using actual server');
 const executablePath=['/usr/bin/google-chrome','/opt/google/chrome/chrome','/usr/bin/chromium'].find(existsSync);
 browser=await chromium.launch({executablePath,headless:true,args:['--no-sandbox','--disable-dev-shm-usage']});
 const context=await browser.newContext({viewport:{width:1440,height:900},deviceScaleFactor:1,colorScheme:'light',locale:'zh-CN',timezoneId:'Asia/Shanghai',reducedMotion:'reduce'});
 const mobile=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,isMobile:true,hasTouch:true,colorScheme:'light',locale:'zh-CN',timezoneId:'Asia/Shanghai',reducedMotion:'reduce'});
 const cookieEq=cookie.indexOf('=');
 for(const ctx of [context,mobile])await ctx.addCookies([{name:cookie.slice(0,cookieEq),value:cookie.slice(cookieEq+1),url:origin,httpOnly:true}]);
 const p=await context.newPage(),phone=await mobile.newPage();
 for(const page of [p,phone])page.on('pageerror',e=>console.log('PAGE ERROR',e.message));
 const go=async(page,path,text)=>{await page.goto(origin+path,{waitUntil:'domcontentloaded'});await page.getByText(text,{exact:true}).first().waitFor({timeout:15000})};
 await go(p,'/#today','今日工作台');await p.locator('.dash-week').waitFor({state:'visible'});await p.getByText('发酵性能评估 · A 批次',{exact:true}).first().waitFor();await snap(p,'pc-today','.dash-week');
 await go(phone,'/#today','今日工作台');await snap(phone,'mobile-today','.dash-week');
 await go(p,'/#calendar','统一日历');await snap(p,'pc-calendar','.cal-agenda');
 await go(p,'/#runs','我的实验');await snap(p,'pc-runs','.run-card');
 await go(p,'/?run='+ids.a+'#execute','执行工作台');await snap(p,'pc-execution','.exec-focus');
 await p.locator('.exec-focus [data-do="fill"]').click();await p.locator('#run-form[open]').waitFor();await p.locator('#run-form').getByText('OD600',{exact:false}).first().waitFor({timeout:15000});await snap(p,'pc-record','#run-form[open]');
 await p.locator('#run-form[open]').press('Escape');
 await p.goto(origin+'/editor.html?experiment='+ids.a+'#design',{waitUntil:'domcontentloaded'});await p.locator('.flow-node').first().waitFor({state:'visible',timeout:15000});await snap(p,'pc-workflow','.flow-node');
 await go(p,'/#data','实验数据中心');await p.locator('[data-dc="analyze"][data-id="'+ids.ds+'"]').waitFor();await snap(p,'pc-data','[data-dc="analyze"]');
 await p.locator('[data-dc="analyze"][data-id="'+ids.ds+'"]').click();
 await p.locator('#dc-chart-list option[value="'+ids.chart+'"]').waitFor({state:'attached'});
 await p.locator('#dc-chart-list').selectOption(ids.chart);
 await p.locator('svg.dc-chart polyline').first().waitFor({state:'visible'});
 await p.waitForFunction(()=>document.querySelectorAll('svg.dc-chart polyline').length>=3 && document.querySelectorAll('svg.dc-chart .dc-error-bar').length>0);
 await p.evaluate(()=>scrollTo(0,0));await snap(p,'pc-analysis','#dc-chart-title');
 await go(phone,'/#calendar','统一日历');await phone.locator('[data-lab="cal"]').first().click();await phone.locator('#lab-settings[open]').waitFor();await phone.getByText('选择订阅内容',{exact:true}).waitFor();await snap(phone,'mobile-ics','#lab-settings[open]');
 const design=await browser.newPage({viewport:{width:1920,height:1080},deviceScaleFactor:1});
 for(const en of [false,true]){
  const copy=en?'<div class="kicker">THE RESEARCH WORKSPACE</div><h1>From experiment plans to <em>data insights.</em></h1><p class="desc">Planning, workflows, records and visual analytics in one self-hosted workspace.</p>':'<div class="kicker">面向科研人员的自托管实验工作台</div><h1>从实验计划，<em>到数据洞察。</em></h1><p class="desc">实验排期 · 流程编排 · 结构化记录 · 可视化分析</p>';
  await compose(design,en?'hero-en':'hero-zh',1920,1080,html('hero',brand(en)+'<div class="copy">'+copy+'</div><div class="pc"><div class="label">'+(en?'Desktop · Visual analytics':'PC · 可视化分析工作台')+'</div>'+screen('pc-analysis')+'</div><div class="mob"><div class="label">'+(en?'Mobile · Today':'移动端 · 今日工作台')+'</div>'+screen('mobile-today','phone')+'</div><div class="side"><strong>AGPL-3.0</strong>'+(en?'Open source<br>Self-hosted<br>Desktop & mobile':'开源<br>Docker 自托管<br>跨端工作区')+'</div>'+footer(en)));
 }
 const posters=[
 ['01-today','今日工作台','今天的实验，一眼掌握。','待办、实验进度与七日安排，集中查看。','pc-today','从电脑到手机，同一工作区。'],
 ['02-calendar','统一日历','实验再多，也井然有序。','多项目排期与统一时间轴，统筹实验节奏。','pc-calendar','实验计划 · 时间轴 · 日历视图'],
 ['03-workflows','流程编排','让每次实验，有据可循。','把实验方法沉淀为可视化流程与可复用模板。','pc-workflow','实验步骤 · 条件分支 · 流程模板'],
 ['04-execution','执行工作台','专注于下一步。','从当前待办到后续步骤，在执行工作台管理任务。','pc-execution','实验执行 · 任务提醒 · 计时器'],
 ['05-records','结构化记录','每一次读数，都能找到来处。','使用自定义字段记录实验参数、样品与观测备注。','pc-record','记录与历史版本 · 关联实验步骤'],
 ['06-data','实验数据中心','让数据，不再散落。','组织结构化数据集并关联实验，按需导入与导出。','pc-data','数据集 · CSV / Excel · 可追溯记录'],
 ['07-analytics','可视化分析','从实验数据，到科研洞察。','配置图表、分组对比、均值和 SD/SEM 误差棒。','pc-analysis','示例为描述统计，不代表显著性检验。'],
 ['08-mobile','移动端与日历订阅','离开电脑，节奏依然在线。','通过移动 Web App 查看实验，并按需设置日历订阅。','mobile-today','ICS 在线订阅需公网可达的 HTTPS 地址（公网 IP / VPS 或安全代理）。','mobile-ics'],
 ['09-projects','多项目管理','既可选择，也能新建。','多实验并行管理，按项目组织实验、执行与数据入口。','pc-runs','AGPL-3.0 开源 · Docker 自托管']
 ];
 for(const [name,kicker,title,desc,main,note,second] of posters){
  let art=main.startsWith('mobile')?'<div class="mobile-pair">'+screen(main,'phone')+screen(second,'phone')+'</div>':screen(main);
  if(second&&main.startsWith('pc'))art='<div class="single-phone"><div class="desktop">'+screen(main)+'</div>'+screen(second,'phone')+'</div>';
  await compose(design,name,1080,1350,html('poster',brand()+'<div class="copy"><div class="kicker">'+kicker+'</div><h1>'+title+'</h1><p class="desc">'+desc+'</p></div><div class="art">'+art+'</div><div class="note">'+note+'</div>'+footer()));
 }
 const manifest={source,version,application:'Unmodified product server and assets; API-seeded temporary SQLite demo database; browser screenshots',data:'synthetic demo data; no production connection',screenshots:['pc-today','mobile-today','pc-calendar','pc-runs','pc-execution','pc-record','pc-workflow','pc-data','pc-analysis','mobile-ics'],posters:['hero-zh','hero-en',...posters.map(p=>p[0])]};
 writeFileSync(join(out,'source.json'),JSON.stringify(manifest,null,2)+'\n');
 console.log('PROMO COMPLETE',JSON.stringify(manifest));
}finally{if(browser)await browser.close();await lab.close();rmSync(temp,{recursive:true,force:true})}
