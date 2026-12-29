'use strict';
const $=id=>document.getElementById(id), M=$('modal'), storeKey='gastrodin-run-v1.1';
const act=(a,t,i)=>btn(a,t,i,'action');
const main=(a,t,i,d=false)=>btn(a,t,i,'btn primary',d);
const tag=(v,cl='')=>`<span class="tag ${cl}">${v}</span>`;
const pair=(n,v)=>`<div class="pair"><span>${n}</span><span>${v}</span></div>`;
const note=(v,w=false)=>`<div class="notice ${w?'warn':''}">${icon(w?'flag':'info')}<div>${v}</div></div>`;
const title=(h,d='',action='')=>`<div class="between section-title"><div class="grow"><h2>${h}</h2>${d?`<div class="sub">${d}</div>`:''}</div>${action}</div>`;
const foot=(txt,b)=>`<div class="foot mobile-sticky"><div class="sub">${txt}</div>${b}</div>`;
const field=(label,id,v='',type='text',attrs='')=>`<label class="field">${label}<input type="${type}" id="${id}" value="${safe(v)}" ${attrs}></label>`;
const dt=(label,id,v)=>field(label,id,v,'datetime-local','required min="2020-01-01T00:00" max="2099-12-31T23:59"');
const select=(label,id,vals,v)=>`<label class="field">${label}<select id="${id}">${vals.map(x=>`<option value="${safe(x[0])}" ${v==x[0]?'selected':''}>${safe(x[1])}</option>`).join('')}</select></label>`;
const rows=(head,a)=>`<div class="scroll"><table><thead><tr>${head.map(x=>`<th>${x}</th>`).join('')}</tr></thead><tbody>${a.map(r=>`<tr>${r.map(x=>`<td>${x}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`;
const toTime=v=>new Date(v).toISOString().slice(0,16), now=()=>toTime(Date.now()+28800000), add=(d,h)=>toTime(Date.parse(d+':00Z')+h*3600000), fmt=(t,full=false)=>t?t.slice(full?0:5).replaceAll('-','/').replace('T',' '):'—';
const delta=(a,b)=>Math.round((Date.parse(a+':00Z')-Date.parse(b+':00Z'))/60000);
const deltaText=n=>n===0?'按计划':(n<0?'提前 ':'延后 ')+Math.abs(n)+' 分钟';
const Rs=[24,48,72,96,120], ABC='ABCD',stages=['批次设置','文档核对','批次启动','样品登记','批次收尾','数据复核','批次归档'],stagePos=[0,1,2,3,8,9,10];
const prep=[['核对批次信息','确认记录人、批次编号与计划日期'],['核对文档版本','准备本次使用的记录表和参考文件'],['确认分组','核对各组名称和组内样品数'],['检查日程','预览本批次的提醒与预约'],['核对样品标签','对照编号表核查各轮样品编号']];
const closeChecks=[['确认样品去向','检查每份样品的去向或缺样说明'],['核对批次日志','查看登记时间和交接记录是否一致'],['标记待复核项','确保异常和缺失项已有记录']];
function blank(){return {ver:1,id:'DEMO-001',owner:'记录员 A',plan:now().slice(0,10)+'T09:00',groups:['分组 A','分组 B','分组 C','分组 D'],n:2,rep:2,pos:0,samples:{},checks:{},log:[],notes:'',order:'',paused:false,dates:{},seed:'',zero:'',end:'',hplc:'',place:'',mat:'',memo:'',file:''}}
let s=blank(),view='guide',filter=0,toastTimer,saved=true;

const log=(text,when='')=>s.log.push({eventId:crypto.randomUUID(),recorded:now(),who:s.owner,text,when});
function save(){saved=LabSync.write('guide',s)}
function toast(text){$('toast').textContent=text;clearTimeout(toastTimer);toastTimer=setTimeout(()=>$('toast').textContent='',3100)}
const groups=()=>s.groups.slice(0,s.n),wells=()=>groups().flatMap((_,i)=>Array.from({length:s.rep},(_,j)=>ABC[i]+(j+1)));
const sampleKey=(h,w)=>h+'-'+w, sampleName=(h,w)=>s.id+'-'+String(h).padStart(3,'0')+'H-'+w;
const list=(h=0)=>(h?[h]:Rs).flatMap(hour=>wells().map(w=>({h:hour,w,key:sampleKey(hour,w),id:sampleName(hour,w),status:'empty',...s.samples[sampleKey(hour,w)]})));
const taken=()=>list().filter(x=>x.status==='taken'),held=()=>list().filter(x=>x.status==='hold'),miss=()=>list().filter(x=>x.status==='skip');
const ready=x=>(x.od!==''&&x.od!=null&&x.gas!==''&&x.gas!=null)||!!x.why;
const missing=()=>taken().filter(x=>!ready(x));
const group=w=>s.groups[ABC.indexOf(w[0])],stage=()=>Math.min(6,s.pos<=3?s.pos:s.pos<=7?3:s.pos-4);
const planZero=()=>add(s.seed||s.plan,24),zero=()=>s.zero||planZero(),at=h=>add(zero(),h),hour=()=>Rs[s.pos-3];
const task=()=>s.pos===11?'已归档':hour()?`T+${hour()} h 登记`:stages[stage()];
const next=()=>s.pos===0?s.plan:s.pos===1?(s.seed?planZero():s.plan):s.pos===2?planZero():hour()?at(hour()):s.pos===8?at(120):s.pos===9?s.hplc:'';
const stageInfo=()=>['分组与编号核对','登记参考文件','记录实际 T0',s.pos<3?'5 轮 · 每日一次':s.pos>7?'已记录 5 轮':`第 ${s.pos-2} / 5 轮 · ${hour()} h`,'复核日志和去向','登记读数和来源','核对并导出'];
const locked=()=>s.pos===11||s.paused;
function rail(){return `<div class="between"><h3>实验流程</h3><span class="sub">${s.pos===11?'已归档':(stage()+1)+' / 7'}</span></div><div>${stages.map((a,i)=>`<button class="railStep ${i<stage()||s.pos===11?'done':i===stage()?'active':''}" data-a="step:${i}"><span class="num">${i<stage()||s.pos===11?icon('tick'):i+1}</span><span><strong>${a}</strong><span class="fine">${stageInfo()[i]}</span></span>${i===stage()&&s.pos!==11?'<i class="current"></i>':''}</button>`).join('')}</div>${btn('methods','记录指南','book')}${s.pos===11?'':btn('pause',s.paused?'恢复记录':'暂停与交接',s.paused?'play':'pause','btn ghost')}`}
const showPage=LabMotion.route();
function draw(scroll=false){
 if(view!==urlView())setViewHash(view);
 $('head').innerHTML=`<div class="wrap"><button type="button" class="brand" data-lab="home" aria-label="发酵手记 · 订阅与设备" title="订阅与设备"><img src="/apple-touch-icon.png" width="32" height="32" alt="">发酵手记<svg viewBox="0 0 24 24" width="14" height="14" stroke="currentColor" fill="none"><path d="m6 9 6 6 6-6"/></svg></button>${mainNavigation(view)}<div class="tools"><button type="button" class="btn tc-launch" data-tc="manage" aria-label="计时器">${icon('clock')}<span>计时器</span></button>${LabSync.control()}${btn('export','导出','down')}<button class="btn only" data-a="more" aria-label="更多操作">${icon('more')}</button></div></div>`;
 $('app').innerHTML=`<section class="hero"><div><div class="row"><span class="hero-id mono">${safe(s.id)}</span><span class="sim">${icon('play')}流程演练</span></div><h1>批次记录与归档</h1><div class="row"><span class="meta">${icon('user')}${safe(s.owner)}</span><span class="meta">${icon('cal')}${fmt(s.seed||s.plan,true).slice(0,10)} ${s.seed?'启动':'计划启动'}</span><span class="meta">${icon('clock')}7 个阶段 · 5 轮登记</span></div></div></section>
 ${!saved?note('保存失败，请先导出备份。',true):''}
 ${view==='guide'?`<div class="layout"><aside class="rail panel">${rail()}</aside><div style="min-width:0"><button class="mobile-rail" data-a="rail"><span class="flex">${icon('flow')} 第 ${stage()+1} / 7 阶段 · ${stages[stage()]}</span><span class="green">全部流程</span></button><section class="content panel" id="task">${guide()}</section></div></div>`:`<section class="content panel">${view==='calendar'?calendar():view==='samples'?ledger():journal()}</section>`}
 <p class="caption">演示排期采用北京时间，可直接推进至下一节点。${saved?'批次、样品台账与实验日志按账号同步。':'请及时导出。'} ${act('methods','查看指南')}</p>`;
 showPage(view,$('app').querySelector(':scope > .layout,:scope > .content'));
 if(scroll){window.scrollTo(0,0);if(innerWidth<=710&&view==='guide'&&s.pos>0)$('task').scrollIntoView()}
}
function plate(){
 let a='<span></span>'+[1,2,3,4,5,6].map(i=>`<span class="axis">${i}</span>`).join('');
 for(let i=0;i<4;i++){let l=ABC[i];a+=`<span class="axis">${l}</span>`;for(let j=1;j<=6;j++){const used=i<s.n&&j<=s.rep;a+=`<span class="well g${l} ${used?'used':''}" aria-label="${l+j} ${used?safe(s.groups[i]):'空位'}">${used?l+j:''}</span>`}}
 return `<div class="wellbox"><div class="between"><h3>样品编号表</h3><span class="sub">${s.n*s.rep} 个编号</span></div><div class="plate">${a}</div>${groups().map((g,i)=>`<div class="legend g${ABC[i]}"><em>${ABC[i]}</em>${safe(g)}<span class="fine">${s.rep} 份 / 轮</span></div>`).join('')}</div>`
}
const checked=(key,i)=>!!s.checks[key+i], all=(key,arr)=>arr.every((_,i)=>checked(key,i));
const checklist=(key,arr)=>`<div class="checklist">${arr.map(([name,desc],i)=>`<label class="check ${checked(key,i)?'isdone':''}"><input type="checkbox" data-check="${key+i}" ${checked(key,i)?'checked':''}><span><b>${name}</b>${desc?`<span class="sub">${desc}</span>`:''}</span></label>`).join('')}</div>`;
const peeks=['确认记录人、分组与样品编号。','登记文档编号并核对版本。','按实际起点重新计算五轮登记日程。','逐轮记录样品与异常，第二轮复核编号。','核对样品去向和日志。','核对两项读数、数据来源与缺失原因。','复核本批记录并导出，归档后只读。'];
function guide(){
 if(s.paused)return title('记录已暂停','批次时间和已排定的登记时点保持不变。')+pair('当前记录人',safe(s.owner))+pair('接手后继续',task())+pair('计划时间',fmt(next(),true))+pair('本轮未登记',hour()?list(hour()).filter(x=>x.status==='empty').map(x=>x.w).join('、')||'无':'—')+pair('待核对',held().map(x=>x.id).join('、')||'无')+pair('交接备注',safe(s.handover||'无'))+foot('在其他设备登录同一账号后可以接手。',main('pause','恢复或接手','play'));
 if(!s.pos){let n=prep.filter((_,i)=>checked('p',i)).length;
 return (s.customOnly?note('当前只安排自定义步骤。可单独修改分组或记录日志，启用批次引导后才会增加内置日程。'):'')+title('批次设置',`${s.n} 个分组 · 每组 ${s.rep} 份样品 / 轮 · 共 ${list().length} 份计划样品`,btn('setup','修改设置','edit'))+
 `<div class="duo"><div><div class="between"><h3>准备清单　<span class="green">${n} / 5</span></h3>${act('allPrep',n===5?'取消全选':'全部核对','tick')}</div>${checklist('p',prep)}</div><div>${plate()}<div class="between top8">${act('labels','导出样品标签','down')}${act('nav:calendar','预览日历','cal')}</div></div></div>`+foot(n===5?'准备完毕，下一步核对文档。':`还有 ${5-n} 项待核对`,main('advance',s.customOnly?'启用批次引导':'核对文档','play',n<5))}
 if(s.pos===1)return title('文档核对',s.seed?'已登记文档，可继续核对批次起点。':'登记参考文件的编号与版本，便于日后查阅。',tag('参考文件'))+
 `<div class="duo"><div class="stack">${s.seed?`<div class="soft"><div class="sub">计划启动时间</div><div class="metric">${fmt(planZero(),true)}</div><div class="fine">核对时间　${fmt(s.seed)}</div></div>${field('参考值（选填）','seedOD',s.seedOD,'number','min="0" step="any" inputmode="decimal"')}`:dt('文档核对时间','seedTime',s.seedDraft||s.plan)+field('参考文件编号','strain',s.strain||'DOC-001','text','maxlength="50"')+field('文档版本（选填）','medLot',s.medLot,'text','maxlength="36"')}</div><div class="soft"><h3>批次信息</h3>${pair('批次编号',safe(s.id))+pair('记录人',safe(s.owner))+pair('登记计划','共 5 轮，每轮 '+wells().length+' 份')+act('methods','查看记录指南','book')}</div></div>`+
 foot(s.seed?'可在下一步单独记录实际启动时间。':'示例排期默认在核对文档的次日启动。',main(s.seed?'seedEnd':'seed',s.seed?'确认文档，进入批次启动':'登记文档','clock'));
 if(s.pos===2)return title('批次启动','核对编号表并登记批次实际起点。登记计划将按实际 T0 更新。',tag('T0'))+
 `<div class="duo"><div class="stack">${dt('批次启动时间 · T0','zeroTime',s.t0Draft||planZero())}${field('登记表编号（选填）','medium',s.medium,'text','maxlength="36"')}<div class="sub">本示例使用五轮每日登记。自定义排期可在流程编辑器中创建。</div><div id="times">${previewTimes(s.t0Draft||planZero())}</div></div>${plate()}</div>`+foot('请核对分组与时间，再确认启动。',main('zero','确认启动批次','play'));
 if(hour())return round();
 if(s.pos===8)return title('批次收尾','收尾后仍可补记样品、处理异常和录入结果。',tag('记录汇总'))+
 `<div class="duo"><div>${checklist('c',closeChecks)}</div><div class="stack">${dt('实际结束时间','endTime',s.endDraft||latestSample())}${field('样品保存位置或去向','place',s.place,'text','placeholder="例如，样品架 A 或已交接" maxlength="80"')}${note(`已登记 ${taken().length} 份，待核对 ${held().length} 份，缺样 ${miss().length} 份。`,held().length)}</div></div>`+
 foot('收尾后进入数据复核。独立计时器需手动结束。',main('end','确认批次收尾','tick',!all('c',closeChecks)));
 if(s.pos===9)return detection();
 return archive();
}
function previewTimes(z){return z?note(`首轮 ${fmt(add(z,24))}，末轮 ${fmt(add(z,120))}。相对原计划${delta(z,planZero())===0?'无变化':deltaText(delta(z,planZero()))}。`):''}
function latestSample(){return [at(120),...taken().map(x=>x.time),s.matTime||''].sort().at(-1)}
function conflict(){return s.hplc&&(s.end||latestSample())>s.hplc?note('预约的复核时间早于本批次收尾，请核对日程。',true):''}
function focusCard(h){
 const first=list(h).find(x=>x.status==='empty'),flagged=list(h).filter(x=>x.status==='hold').length;
 const caption=first?'下一份 · '+first.id:flagged?flagged+' 份待核对':'本轮登记完成';
 const help=first?safe(group(first.w))+'，第 '+first.w[1]+' 份。请核对标签和编号，两项读数可稍后补录。':flagged?'有疑问的编号已单独标记，可继续登记其他样品。':'请核对本轮样品与缺样记录，确认后再继续。';
 return `<div class="focusCard"><div class="grow"><b>${caption}</b><p class="sub">${help}</p></div>${first?btn('sample:'+first.key,'登记 '+first.w,'tube','btn'):flagged?btn('issues','查看异常','flag'):''}</div>`
}
const st={empty:'未登记',taken:'已登记',skip:'缺样',hold:'待核对'};
function round(){
 const h=hour(),a=list(h),todo=a.filter(x=>x.status==='empty'),count=a.filter(x=>x.status==='taken').length;
 return title(`${h} h ${h===48?'样品登记与复核':h===120?'末轮登记':'样品登记'}`,`第 ${s.pos-2} / 5 轮 · 计划 ${fmt(at(h),true)}`,act('pause','暂停 / 交接','pause'))+
 `<div class="rounds">${Rs.map((v,i)=>btn('round:'+v,`<b>${v} h</b><span class="fine">${v===h?'本轮':v<h?'已登记':fmt(at(v)).slice(0,5)}</span>`,'',v===h?'selected':'')).join('')}</div>`+
 (h===48?`<div class="soft bottom"><div class="between"><h3>编号复核 · ${s.order?'已记录':'需核对'}</h3>${btn('mat',s.order?'查看记录':'填写复核记录','book','btn tint')}</div><p class="sub top8">${s.order?safe(s.order)+' · '+fmt(s.matTime)+' · '+safe(s.mat):'对照各组的编号表，记录标签核对结果和需要跟进的事项。'}</p></div>`:'')+
 `${focusCard(h)}<div class="between">${dt('本轮批量记录时间','when',s.dates[h]||at(h))}${btn('bulk',todo.length?'登记剩余 '+todo.length+' 份':'本轮已逐份登记','tick','btn tint',!todo.length)}</div>
 <p class="sub top8">可单独登记或整轮记录。批量操作只处理未登记的编号。</p>
 ${groups().map((g,i)=>`<div class="sample-row"><div class="legend g${ABC[i]}"><em>${ABC[i]}</em>${safe(g)}</div><div class="vials" style="--n:${s.rep}">${a.filter(x=>x.w[0]===ABC[i]).map(x=>btn('sample:'+x.key,`${x.w}<span>${x.status==='taken'?x.time.slice(11):st[x.status]}</span>`,'','vial '+x.status)).join('')}</div></div>`).join('')}`+
 (a.some(x=>x.status==='hold')?`<div class="top">${note('待核对样品将在台账中保留，不会进入待复核清单。',true)}</div>`:'')+
 foot(`已登记 ${count} / ${a.length} 份 · ${todo.length?'尚有 '+todo.length+' 份未登记':h===48&&!s.order?'还需核对编号':a.some(x=>x.status==='hold')?'待核对项暂存台账':a.some(x=>x.status==='skip')?'已登记缺样原因':'已全部登记'}`,main('nextRound',h===120?'进入批次收尾':`推进至 ${h+24} h`,'clock',!!todo.length||(h===48&&!s.order)))
}

function stats(){
 return `<div class="summary">${[['已登记',taken().length+' / '+list().length],['待核对',held().length+' 份'],['数据缺项',missing().length+' 份']].map(([label,x])=>`<div class="soft"><div class="sub">${label}</div><div class="metric">${x}</div></div>`).join('')}</div>`
}
const simulated=()=>taken().some(x=>x.demo);
const number=(s,u='')=>s===''||s==null?'—':safe(s)+u;
function sampleTable(a){
 if(!a.length)return '<p class="sub top">当前没有符合条件的样品。</p>';
 return rows(['样品编号','状态','记录时间','指标 A','指标 B','数据来源','操作'],a.map(x=>[act('sample:'+x.key,x.id),tag(x.status==='taken'?(ready(x)?(x.why?'已说明':'已录入'):'待读数'):st[x.status],x.status==='hold'?'warm':x.status==='taken'?'':'neutral'),fmt(x.time),number(x.od),number(x.gas),x.demo?'模拟值':x.od||x.gas?'手录':'—',act('sample:'+x.key,locked()||s.pos<Rs.indexOf(x.h)+3?'查看':'登记')]))
}
function ledger(){
 let a=filter==='hold'?held():filter==='missing'?missing():list(Number(filter));
 return title('样品台账','按批次、时间点和编号追溯。点击编号查看详情或补录。',btn('csv','样品 CSV','down'))+stats()+
 (s.pos>=4?`<div class="between top"><span class="sub">编号复核　${safe(s.order)||'尚未登记'}</span>${locked()?'':act('mat','查看复核记录','edit')}</div>`:'')+
 `<div class="row top">${[[0,'全部'],...Rs.map(h=>[h,h+' h']),['hold','待核对'],['missing','待读数']].map(([v,n])=>btn('filter:'+v,n,'','chip '+(filter==v?'selected':''))).join('')}</div>`+sampleTable(a)
}
function detection(){
 const n=missing().length,m=held().length;
 return title('数据复核','本批次于 '+fmt(s.end,true)+' 收尾。可保存部分读数，缺项需注明原因。',act('methods','记录指南','book'))+
 stats()+`<div class="top stack">${conflict()}${m?note(`${m} 份样品仍待核对。${act('issues','逐份处理')}`,true):''}
 ${field('原始数据文件名或存放位置（文字）','file',s.file,'text','placeholder="可填本地文件名、实验记录编号等" maxlength="150"')}
 <a class="action" href="/archive.html${safe(experimentQuery)}#files">上传图片或原始文件 ›</a>
 <div class="between"><h3>样品读数</h3><div class="row">${act('nav:samples','完整台账','tube')}${n?btn('demo','填入模拟读数','flask','btn tint'):''}</div></div></div>`+
 (simulated()?note('包含模拟读数。导出文件会逐份标注，仅供流程演示。',true):'')+
 sampleTable([...missing(),...taken().filter(ready)].slice(0,6))+
 foot(n+m?`请先处理 ${n} 份数据缺项和 ${m} 份待核对样品。`:'所有读数均已核对，缺样和缺测原因已保留。',main('review','确认复核结果','tick',!!(n+m)))
}
function archive(){
 let frozen=s.pos===11;
 const a=taken(),m=a.filter(x=>x.why);
 const avg=(g,h)=>{const v=a.filter(x=>x.h===h&&x.w[0]===g&&x.gas!==''&&x.gas!=null);return v.length?(v.reduce((n,x)=>n+Number(x.gas),0)/v.length).toFixed(2)+' ('+v.length+')':'—'};
 return title(frozen?'实验已归档':'归档前复核',frozen?'本批次已转为只读，仍可查看台账、日志与导出。':'请核对汇总和例外记录。确认归档后，本批次将转为只读。',tag(frozen?'只读':'待确认'))+
 (simulated()?note('本批次含模拟读数，以下汇总仅用于演示，不代表实验结果。',true):'')+
 `<div class="top">${stats()}</div><div class="top">${pair('记录起止',fmt(s.zero,true)+' 至 '+fmt(s.end,true))}${pair('编号复核',safe(s.order)+' · '+safe(s.mat))}${pair('样品去向',safe(s.place))}${pair('数据文件',safe(s.file)||'未关联')}${pair('例外记录',miss().length+' 份缺样 · '+m.length+' 份缺测')}</div>
 <h3 class="top">各组指标 B 均值 <span class="sub">括号内为有效读数数目</span></h3>${rows(['分组',...Rs.map(h=>h+' h')],groups().map((g,i)=>[safe(g),...Rs.map(h=>avg(ABC[i],h))]))}
 ${[...miss(),...m].map(x=>pair(x.id,safe(x.why||x.reason))).join('')}
 ${frozen?pair('实验小结',safe(s.memo)||'未填写'):`<label class="field top">实验小结（选填）<textarea id="memo" rows="3" maxlength="1200" placeholder="记录偏差、未完成事项与复核情况">${safe(s.memo)}</textarea></label>`}`+
 foot(frozen?'已归档，可导出副本留存。':`${act('backDetect','返回数据复核')}`,frozen?main('export','导出实验记录','down'):main('freeze','确认归档','save'))
}
function calendar(){
 const plan=calendarEvents();
 return title('发酵日历',s.customOnly?'批次引导预览 · 尚未启用内置日程':'当前批次 · 已保存的日程',`<div class="row"><button type="button" data-lab="cal" class="btn primary">${icon('cal')}订阅 iCal</button>${btn('nav:custom','预览编辑器草稿','grid')+btn('ics','导出批次日历','cal')}</div>`)+
 `<div class="between bottom"><div class="sub">${s.zero?'实际':'预计'} T0　${fmt(zero(),true)}</div>${locked()?'':act('booking',s.hplc?'修改 复核预约':'添加 复核预约','edit')}</div>`+conflict()+
 plan.map(([time,name,d,p])=>`<div class="event ${p===s.pos?'current':''}"><div class="stamp">${fmt(time)}<span class="fine" style="display:block">${['周日','周一','周二','周三','周四','周五','周六'][new Date(time+':00Z').getUTCDay()]}</span></div><div><b>${name}</b><p class="sub">${d}</p></div>${p===s.pos?btn('nav:guide','继续记录','','btn tint'):tag(p===9&&s.hplc?'固定预约':p<s.pos?'已登记':'计划','neutral')}</div>`).join('')+foot('日历订阅随排期更新，导出文件只保留当前版本。',btn('nav:guide','返回引导','flow'))
}
function calendarEvents(){
 const a=[[s.seed||s.plan,'文档核对','登记文档编号与版本',1],[zero(),'批次启动','T0 · 五轮登记的共同起点',2],
 ...Rs.map((h,i)=>[at(h),h+' h '+(h===48?'样品登记与复核':h===120?'末轮登记':'样品登记'),s.pos>i+3?'已登记 '+list(h).filter(x=>x.status==='taken').length+' 份':h===48?'核对样品编号和分组':wells().length+' 个编号',3+i]),[s.end||at(120),'批次收尾','核对样品去向与批次日志',8]];
 if(s.hplc)a.push([s.hplc,'数据复核','独立预约 · 不随 T0 调整',9]);
 return a.sort((x,y)=>x[0].localeCompare(y[0]))
}
function journal(){
 return title('实验日志','按登记时间倒序排列。模拟的实验发生时间与实际录入时间分别保留。',locked()?'':btn('note','添加笔记','edit'))+
 (s.log.length?[...s.log].reverse().map(x=>`<div class="event"><div class="stamp">${fmt(x.recorded)}<div class="fine">${safe(x.who)} · 录入</div></div><div class="note">${safe(x.text)}${x.when?`<div class="sub">实验时间　${fmt(x.when,true)}</div>`:''}</div></div>`).join(''):'<div class="soft">还没有操作记录。核对准备清单或添加第一条实验笔记。</div>')+foot('共 '+s.log.length+' 条记录',btn('export','导出日志','down'))
}
function modal(h,content,button='',label='确认'){
 M.innerHTML=`${miniTimer()}<div class="between boxhead"><h2 id="dialogTitle">${h}</h2><button type="button" class="btn only" data-a="close" aria-label="关闭">${icon('x')}</button></div><div class="modal-body">${content}<div class="bad" id="error" role="alert"></div></div>${button?`<div class="row end modal-actions">${btn('close','取消')}${main(button,label)}</div>`:''}`;
 modalGuard.show()
}
function menu(items){return items.map(([key,h,d,i])=>btn(key,`<span><b>${h}</b><span class="sub">${d}</span></span>`,i,'menu')).join('')}
function setup(){
 modal('批次设置',`<div class="stack"><div class="fields">${field('批次编号','runId',s.id,'text','maxlength="24"')}${field('记录人','owner',s.owner,'text','maxlength="20"')}</div>${dt('计划核对文档的时间','plan',s.plan)}<div class="fields">${select('分组数量','count',[2,3,4].map(q=>[q,q+' 组']),s.n)}${select('每组每轮样品数','rep',[1,2,3,4,5,6].map(q=>[q,q+' 个']),s.rep)}</div><div id="groupEdit" class="stack">${s.groups.map((g,i)=>`<div id="group${i}" ${i>=s.n?'hidden':''}>${field(ABC[i]+' 组','name'+i,g,'text','maxlength="24"')}</div>`).join('')}</div><p class="sub">变更分组后需重新核对标签和编号。进入文档核对后锁定布局。</p></div>`,'saveSetup','保存设置')
}
function methods(){
 modal('记录指南',`<div class="stack"><div class="sub">内置批次用于演示登记、核对与归档。自定义步骤和时间请使用流程编辑器。</div><div class="soft"><h3>记录与排期</h3>${pair('批次设置','填写批次编号、记录人及分组')}${pair('文档核对','登记参考文件的编号与版本')}${pair('批次启动','按实际起点更新每日登记日程')}</div><div class="soft"><h3>如何复核</h3>${pair('样品登记','按编号逐条或批量记录')}${pair('指标 A / B','填写两项读数，并在日志记录单位')}${pair('例外','标记缺项和原因，登记后可修订')}</div><div class="soft"><h3>导出与同步</h3>${pair('归档','归档后批次只读，可导出明细')}${pair('跨设备','更换设备前确认同步已完成')}</div>${note('使用模拟读数时，导出文件将保留模拟标记。')}</div>`)
}
function sampleDialog(key){
 const x=list().find(y=>y.key===key);if(!x)return;
 const ro=locked()||s.pos<Rs.indexOf(x.h)+3;
 const header=`<p class="sub bottom">${safe(group(x.w))} · 第 ${x.w[1]} 份 · 计划 ${fmt(at(x.h))}</p>`;
 if(ro)return modal(x.id,header+pair('状态',st[x.status])+pair('实际时间',fmt(x.time,true))+pair('指标 A',number(x.od))+pair('指标 B',number(x.gas))+pair('备注 / 异常',safe([x.reason,x.why].filter(Boolean).join(' · '))||'—')+note(s.paused?'已暂停，请先恢复记录。':s.pos===11?'已归档'+(x.demo?' · 模拟读数':''):'尚未到本轮登记。'));
 modal(x.id,header+`<div class="stack">${select('样品状态','status',[['taken','已登记'],['hold','待核对'],['skip','本轮缺样'],['empty','未登记，撤回记录']],x.status==='empty'?'taken':x.status)}
 <div id="takenBlock" ${['hold','skip'].includes(x.status)?'hidden':''}><div class="stack">${dt('实际登记时间','xTime',x.time||s.dates[x.h]||at(x.h))}
 <div class="fields">${field('指标 A','od',x.od,'number','min="0" step="any" inputmode="decimal"')}${field('指标 B','gas',x.gas,'number','min="0" step="any" inputmode="decimal"')}</div>
 ${field('缺测说明（仅在确定无法补测时填写）','why',x.why,'text','maxlength="150"')}
 ${x.demo?note('此样品含模拟值。替换为手录结果时请同时修改两项。',true):''}</div></div>
 ${field('备注 / 异常原因','reason',x.reason,'text','maxlength="160" placeholder="挂起、缺样或撤回时必填"')}
 <p class="sub">调整为未登记、待核对或缺样时，将从当前待复核清单移除。原记录保留在日志中。</p></div>`,'saveSample:'+key,'保存样品')
}
function showStep(i){
 if(i===stage()){M.close();view='guide';return draw(true)}
 const past=i<stage(),info=[plate(),pair('文档核对',fmt(s.seed||s.plan,true))+pair('参考值',number(s.seedOD)),pair('T0',fmt(zero(),true)),Rs.map(h=>pair(h+' h',fmt(at(h),true))).join(''),pair('收尾时间',fmt(s.end||at(120),true)),stats(),pair('状态',s.pos===11?'已归档':'待归档')][i];
 modal(stages[i],`<div class="stack">${note((past?'此阶段已完成。':'阶段预览。')+peeks[i])}${info}${btn(i===3||i===5?'nav:samples':past?'nav:log':'nav:calendar',i===3||i===5?'查看样品台账':past?'查看实验日志':'查看日程')}${main('nav:guide','回到当前步骤')}</div>`)
}


const val=id=>$(id)?.value.trim()||'';
function fail(message){if(M.open)$('error').textContent=message;else toast(message)}
function valid(id){return $(id)&&val(id)&&$(id).checkValidity()&&/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(val(id))}
function commit(message='',when='',jump=false){
 if(message)log(message,when);if(M.open)M.close();save();draw(jump)
}
function advance(message,time=''){s.pos++;filter=0;view='guide';commit(message,time,true)}
function statusChange(){
 if(s.pos===10&&(missing().length||held().length||list().some(x=>x.status==='empty'))){s.pos=9;log('样品有待处理项，返回数据复核')}
}
function writeSample(key){
 const x=list().find(a=>a.key===key),status=val('status'),time=val('xTime'),reason=val('reason');
 if(!x||locked())return;
 if(status!=='taken'&&!reason)return fail('请记录异常或撤回原因。');
 if(status==='empty'&&s.pos>Rs.indexOf(x.h)+3)return fail('本轮已结束，请改为待核对或本轮缺样。');
 let nextRecord={status,reason};
 if(status==='taken'){
  if(!valid('xTime')||time<zero()||s.end&&time>s.end)return fail('登记时间须在批次起止时间内。');
  if(!['od','gas'].every(id=>$(id).checkValidity()&&(!val(id)||Number.isFinite(Number(val(id))))))return fail('读数应为非负数或留空。');
  if(val('od')&&val('gas')&&val('why'))return fail('读数已齐全，请将缺测说明移至备注或清空。');
  Object.assign(nextRecord,{time,od:val('od'),gas:val('gas'),why:val('why'),demo:!!x.demo&&(val('od')===x.od||val('gas')===x.gas)});
 }

 const prev=s.samples[key];s.samples[key]=nextRecord;
 if(prev)log(x.id+' 修改前 · '+[st[prev.status],prev.od?'指标 A '+prev.od:'',prev.gas?'指标 B '+prev.gas:'',prev.demo?'含模拟值':'',prev.reason,prev.why].filter(Boolean).join(' · '),prev.time);
 statusChange();commit(x.id+' · '+st[status]+(status==='taken'?' · 指标 A '+number(nextRecord.od)+' · 指标 B '+number(nextRecord.gas)+(nextRecord.demo?'（含模拟值）':''):'')+' '+[reason,nextRecord.why].filter(Boolean).join(' · '),nextRecord.time)
}
function matDialog(){
 modal('第二轮编号复核',`<div class="stack">${note('核对每组的编号表，留存结果。')}
 ${groups().map((g,i)=>pair(ABC[i]+' 组',safe(g))).join('')}
 ${select('复核结果','order',[['','选择本次复核结果'],['核对无误','核对无误'],['已修正','已修正，详见备注'],['需跟进','需跟进，详见备注'],...(!s.order||['核对无误','已修正','需跟进'].includes(s.order)?[]:[[s.order,s.order]])],s.order)}
 ${dt('复核时间','matTime',s.matTime||at(48))}
 ${field('复核说明（必填）','mat',s.mat,'text','maxlength="240" placeholder="填写组别、核对范围或需跟进事项"')}</div>`,'saveMat','保存记录')
}
function onAction(a){
 const [cmd,q]=a.split(':'),i=Number(q);
 switch(cmd){
 case 'close':return modalGuard.close();
 case 'nav':M.close();if(q==='studio'||q==='custom'){location.href='editor.html'+experimentQuery+(q==='custom'?'#schedule':'');return}view=q;filter=0;draw(true);return;
 case 'rail':return modal('全部流程',rail());
 case 'step':return showStep(i);
 case 'subscribe':M.close();return LabReminders.open('cal');
 case 'install':M.close();return LabReminders.open('install');
 case 'methods':return methods();
 case 'more':return modal('批次工具',menu([['subscribe','订阅 iCal','实验排期与倒计时到期提醒','cal'],['install','添加到主屏幕','iPhone 网页 App 与系统通知','grid'],['methods','记录指南','查看登记、数据复核和归档说明','book'],...(s.pos===0&&!s.paused?[['setup','批次设置','记录人、起始时间与分组','edit']]:[]),...(s.pos!==11?[['pause',s.paused?'恢复记录':'暂停与交接','在另一台设备继续本次演练','pause']]:[]),['restart','重新演练','重置当前批次前需再次确认','redo']]));
 case 'restart':return modal('重新开始演练？',note('将重置所有设备上的当前批次，包括已录入的样品和日志。建议先导出完整记录。',true)+btn('json','先导出完整记录','down','btn top'),'reset','清空并重演');
 case 'reset':s=s.customOnly?{...blank(),customOnly:true}:blank();view='guide';filter=0;return commit('','','start');
 case 'setup':return setup();
 case 'saveSetup':{
  if(!/^[a-zA-Z0-9_-]{1,24}$/.test(val('runId'))||!val('owner')||!valid('plan'))return fail('请填写批次、记录人及时间。批次可用英文字母、数字、短横线和下划线。');
  let n=+val('count'),rep=+val('rep'),g=s.groups.map((x,i)=>val('name'+i)||'');
  if(g.slice(0,n).some(x=>!x)||new Set(g.slice(0,n)).size<n)return fail('请给每组填写不同的名称。');
  if(s.n!==n||s.rep!==rep||s.groups.join('/')!==g.join('/')||s.id!==val('runId')){s.checks.p2=false;s.checks.p4=false}
  Object.assign(s,{id:val('runId'),owner:val('owner'),plan:val('plan'),n,rep,groups:g});
  return commit('批次设置 · '+s.id+' · '+groups().join(' / ')+' · 每组 '+rep+' 份样品 / 轮',s.plan)}
 case 'allPrep':{let v=!all('p',prep);prep.forEach((_,i)=>s.checks['p'+i]=v);return commit(v?'确认全部五项准备工作':'撤销准备清单勾选')}
 case 'advance':
  if(s.pos===0&&all('p',prep)){
   if(s.customOnly&&!confirm('启用内置批次引导并添加批次日程？自定义流程将继续保留。'))return;
   delete s.customOnly;advance('完成批次设置 · 锁定分组与样品编号')
  }
  return;
 case 'seed':
  if(!valid('seedTime')||!val('strain'))return fail('请填写文档编号并核对时间。');
  s.seed=val('seedTime');s.strain=val('strain');s.medLot=val('medLot');
  return commit('登记参考文档 · '+s.strain+' · '+deltaText(delta(s.seed,s.plan)),s.seed,true);
 case 'seedEnd':if(!$('seedOD').checkValidity())return fail('参考值应为非负数，无需填写时请留空。');s.seedOD=val('seedOD');return advance('文档核对完成 · 参考值 '+number(s.seedOD));
 case 'zero':
  if(!valid('zeroTime')||val('zeroTime')<s.seed)return fail('T0 不能早于文档核对时间。');
  s.zero=val('zeroTime');s.medium=val('medium');return advance('确认 T0，更新五轮日程 · '+deltaText(delta(s.zero,planZero())),s.zero);
 case 'round':
  if(i===hour())return toast('当前位于 '+i+' h');
  return modal(i+' h 轮次',pair('计划时间',fmt(at(i),true))+pair('已登记',list(i).filter(x=>x.status==='taken').length+' / '+wells().length)+pair('异常',list(i).filter(x=>['hold','skip'].includes(x.status)).length+' 份')+btn('filter:'+i,'查看本轮台账','tube','btn top'));
 case 'bulk':{
  const h=hour(),t=val('when'),a=list(h).filter(x=>x.status==='empty');
  if(!h||!valid('when')||t<zero())return fail('请填写不早于 T0 的本轮实际登记时间。');
  s.dates[h]=t;a.forEach(x=>s.samples[x.key]={status:'taken',time:t,od:'',gas:''});
  return commit(h+' h 批量登记 · '+a.map(x=>x.w).join('、')+' · '+deltaText(delta(t,at(h))),t)}
 case 'mat':return matDialog();
 case 'saveMat':
  if(!val('order')||!valid('matTime')||val('matTime')<zero()||!val('mat'))return fail('请核对复核结果、时间和说明。');
  if(s.end&&val('matTime')>s.end)return fail('复核时间晚于批次收尾，请核对。');

  s.order=val('order');s.mat=val('mat');s.matTime=val('matTime');return commit('编号复核 · '+s.order+' · '+s.mat,s.matTime);
 case 'nextRound':{
  const h=hour(),a=list(h);
  if(!h||a.some(x=>x.status==='empty')||h===48&&!s.order)return fail('请先完成本轮记录。');

  return advance('本轮复核 · '+h+' h · 已登记 '+a.filter(x=>x.status==='taken').length+' 份，待核对 '+a.filter(x=>x.status==='hold').length+' 份，缺样 '+a.filter(x=>x.status==='skip').length+' 份')}
 case 'sample':return sampleDialog(q);
 case 'saveSample':return writeSample(q);
 case 'end':if(!valid('endTime')||val('endTime')<latestSample()||!val('place'))return fail('请填写样品去向，结束时间应不早于末轮登记与编号复核。');
  s.end=val('endTime');s.place=val('place');return advance('批次收尾 · 样品去向 '+s.place,s.end);
 case 'filter':view='samples';filter=q;M.close();return draw();
 case 'issues':view='samples';filter='hold';return draw(true);
 case 'demo':return modal('填入模拟读数？',note('仅为尚未填写且没有缺测说明的栏位生成演示数字。手录结果保留，含演示数字的样品会单独标注。',true),'makeDemo','仅填空白项');
 case 'makeDemo':{
  const a=missing();
  a.forEach((x,j)=>{const z=s.samples[x.key];if(!z.od)z.od=(1.2+(j*7%17)/9).toFixed(2);if(!z.gas)z.gas=(10+(j*13%21)/3).toFixed(2);z.demo=true});
  return commit('演练填入模拟读数 · '+a.map(x=>x.key).join('、'))}
 case 'review':
  if(held().length||missing().length||list().some(x=>x.status==='empty'))return fail('仍有未处理项。');
  s.file=val('file');return advance('完成数据复核 · '+(s.file||'未关联文件')+(simulated()?' · 含模拟读数':''));
 case 'backDetect':s.pos=9;return commit('返回数据复核','',true);
 case 'freeze':return modal('确认归档？',note('归档后本批次只读。'+(simulated()?'本批次包含模拟读数，导出时将保留标识。':''),simulated()),'freezeNow','确认只读归档');
 case 'freezeNow':if(s.pos===10&&!held().length&&!missing().length){s.memo=val('memo');s.archivedAt=now();return advance('完成批次归档 · '+(s.memo||'未填写小结'))}return;
 case 'pause':
  return s.paused?modal('恢复记录或接手',`<div class="stack">${note('登录同一账号即可确认接手。不会向其他人发送消息。')}${pair('上一位记录人',safe(s.owner))}${pair('交接内容',safe(s.handover)||'无')}${field('继续记录的人','nextOwner',s.owner,'text','maxlength="20"')}</div>`,'resume','确认继续'):modal('暂停与交接',`<div class="stack">${note('仅暂停引导，登记时间表不变。进度随账号同步。')}${pair('下次继续',task())}${pair('待核对',held().map(x=>x.id).join('、')||'无')}<label class="field">交接说明<textarea id="msg" rows="3" maxlength="400" placeholder="上一步已做到哪里、需要核对哪些样品"></textarea></label></div>`,'pauseNow','暂停记录');
 case 'pauseNow':s.handover=val('msg');s.paused=true;view='guide';return commit('暂停于 '+task()+' · '+s.handover,'',true);
 case 'resume':if(!val('nextOwner'))return fail('请填写记录人。');{let prior=s.owner;s.owner=val('nextOwner');s.paused=false;view='guide';return commit('从 '+prior+' 接手，恢复 '+task(),'',true)}
 case 'note':return modal('新增实验笔记','<label class="field">内容<textarea id="note" rows="5" maxlength="1200"></textarea></label>','addNote','保存笔记');
 case 'addNote':if(!val('note'))return fail('请先填写笔记。');return commit('笔记 · '+val('note'));
 case 'booking':return modal('复核预约记录',dt('固定时点 · 留空可移除','booking',s.hplc)+`<p class="sub top">仅在本批演练中记录，不会向其他人发送邀请。</p>`,'book','保存预约');
 case 'book':if(val('booking')&&!valid('booking'))return fail('请核对预约时间。');s.hplc=val('booking');return commit(s.hplc?'登记 复核预约':'清除 复核预约',s.hplc);
 case 'export':return modal('导出实验记录',`<div class="row"><a class="btn primary" href="/archive.html${safe(experimentQuery)}#report">实验报告与打包下载</a><a class="btn" href="/archive.html${safe(experimentQuery)}#files">图片与附件</a></div><p class="sub">报告使用已同步的记录，请等待同步完成。</p>`+menu([['subscribe','订阅 iCal','复制长期订阅链接或在系统日历打开','cal'],['csv','样品台账 · CSV','包含计划与实际时间、指标 A 和 B 的读数及异常','grid'],['report','实验日志 · TXT','批次小结、组别、例外和逐项操作记录','book'],['json','完整记录 · JSON','含设置、编号、样品、时间与操作历史','down'],['ics','发酵日历 · ICS','导出计划事件，导入设备日历后查看','cal'],['labels','样品标签 · CSV','按轮次与编号排列，用于核对或印制标签','tube']]));
 case 'csv':case 'json':case 'report':case 'labels':case 'ics':return download(cmd);
 }
}
function download(type){
 const prefix=s.id+'-演练-', flag=simulated()?'含模拟读数':'流程演练';
 let str='',file='',mime='text/plain';
 if(type==='json'){file='完整记录.json';mime='application/json';str=JSON.stringify({usage:'交互演练 · '+flag,timezone:'Asia/Shanghai',batch:s,table:list()},null,2)}
 if(type==='report'){
  file='实验日志.txt';
  str=['批次记录 · 流程演练 · '+flag,s.id+'　'+task()+'　北京时间',groups().map((g,i)=>ABC[i]+' '+g).join(' / ')+' · 每组 '+s.rep+' 份样品 / 轮','参考文档 '+(s.strain||'待登记')+' · 版本与登记表 '+(s.medLot||'—')+' / '+(s.medium||'—'),'文档核对 '+fmt(s.seed,true)+'　T0 '+fmt(s.zero,true)+'　批次收尾 '+fmt(s.end,true),'编号复核 '+s.order+' '+s.mat,'去向 '+s.place+'　数据文件 '+s.file,'已登记 '+taken().length+'　缺样 '+miss().length+'　待核对 '+held().length+'　数据缺项 '+missing().length,'小结 '+s.memo,'','样品例外',...list().filter(x=>x.why||x.reason).map(x=>x.id+' '+[x.reason,x.why].filter(Boolean).join(' / ')),'','操作日志',...s.log.map(x=>[fmt(x.recorded,true)+' 录入',x.who,x.text,x.when?'实验时间 '+fmt(x.when,true):''].join('　'))].join('\r\n')
 }
 if(type==='csv'||type==='labels'){
  const labels=type==='labels';mime='text/csv';file=labels?'样品标签.csv':'样品台账.csv';
  let keys=['样品编号','编号','组别','组内序号','轮次(h)','计划登记时间(北京时间)'];
  if(!labels)keys.push('实际时间','偏差(min)','状态','指标 A','指标 B','缺测原因','备注或异常','读数来源','第二轮编号复核','数据用途');
  const data=list().map(x=>[x.id,x.w,group(x.w),x.w[1],x.h,fmt(at(x.h),true),...(labels?[]:[fmt(x.time,true),x.time?delta(x.time,at(x.h)):'',st[x.status],x.od,x.gas,x.why,x.reason,x.demo?'含模拟值':x.gas||x.od?'手录':'',x.h===48?s.order:'','演练'])]);
  const cell=x=>'"'+(typeof x==='string'&&/^\s*[=+\-@\t\r]/.test(x)?"'":'')+String(x??'').replaceAll('"','""')+'"';
  str='\uFEFF'+[keys,...data].map(a=>a.map(cell).join(',')).join('\r\n')
 }
 if(type==='ics'){
  const stamp=v=>add(v,-8).replace(/[-:]/g,'')+'00Z';
  mime='text/calendar';file='排期.ics';
  str=['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Fermentation Notes//Batch//ZH','CALSCALE:GREGORIAN',...calendarEvents().flatMap(([t,name,d,p])=>['BEGIN:VEVENT','UID:'+s.id+'-'+s.plan.slice(0,10)+'-'+p+'@fermentation.local','DTSTAMP:'+stamp(now()),'DTSTART:'+stamp(t),'SUMMARY:演练 '+s.id+' '+name,'DESCRIPTION:'+d,'BEGIN:VALARM','TRIGGER:-PT15M','ACTION:DISPLAY','DESCRIPTION:实验日程提示','END:VALARM','END:VEVENT']),'END:VCALENDAR',''].join('\r\n')
 }
 const link=document.createElement('a'),url=URL.createObjectURL(new Blob([str],{type:mime+';charset=utf-8'}));
 link.href=url;link.download=prefix+file;document.body.appendChild(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);if(M.open)M.close();toast('已生成 '+file)
}
document.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(!b||b.disabled)return;onAction(b.dataset.a)});
document.addEventListener('change',e=>{
 const z=e.target;
 if(z.dataset.check){let key=z.dataset.check;s.checks[key]=z.checked;commit((z.checked?'已核对 · ':'撤销核对 · ')+(key[0]==='p'?prep:closeChecks)[Number(key[1])][0])}
 if(z.id==='count')s.groups.forEach((_,i)=>$('group'+i).hidden=i>=Number(z.value));
 if(z.id==='status')$('takenBlock').hidden=z.value!=='taken';
});
document.addEventListener('input',e=>{
 const z=e.target;if(M.open)return;
 let k=({seedTime:'seedDraft',strain:'strain',medLot:'medLot',zeroTime:'t0Draft',medium:'medium',seedOD:'seedOD',endTime:'endDraft',place:'place',file:'file',memo:'memo'})[z.id];
 if(k){s[k]=z.value;save()}
 if(z.id==='zeroTime')$('times').innerHTML=valid('zeroTime')?previewTimes(z.value):'';
 if(z.id==='when'&&hour()&&valid('when')){s.dates[hour()]=z.value;save()}
});
function urlView(){
 const key=location.hash.slice(1);
 return mainViews.some(([id])=>id===key&&id!=='studio')?key:'guide';
}
view=urlView();
window.addEventListener('hashchange',()=>{
 const next=urlView();
 if(next===view)return;
 view=next;filter=0;draw(true);
 const heading=$('app').querySelector('.content h2')||$('app');
 heading.tabIndex=-1;
 if(!M.open)heading.focus({preventScroll:true});
});
LabSync.boot({
 defaults:{guide:s},
 load(){s=LabSync.read('guide',blank());draw()},
 apply(keys){if(keys.includes('guide')){s=LabSync.read('guide',blank());saved=true;draw()}}
});


window.labClockDefaults=()=>({label:s.id+' · '+task(),seconds:0});
