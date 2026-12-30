'use strict';
// Search in integer Beijing wall minutes, the same coordinates as Schedule.calc.
// A recommendation is a preview. It does not change the draft or its decisions.
globalThis.LabPlanner=(()=>{
 const day=1440,minute=60000,local=ms=>ms/minute+480;
 const at=(row,t)=>Math.max(row.fixedAt,t+row.offset);
 const check=(ok,message)=>{if(!ok)throw Error(message)};
 function hours(value){
  check(typeof value==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(value),'请核对方便到场的时段。');
  return Number(value.slice(0,2))*60+Number(value.slice(3))
 }

 // Each start is max(absolute anchor, T0 + offset). Taking a maximum over
 // predecessors preserves this form even for a join of fixed and moving lanes.
 function projection(S,draft,guide,shiftFixed){
  const rows=[],selected=S.minute(guide.plan);
  let pending=0;
  if(draft){
   const plan=S.calc(draft,{conflicts:false});
   const active=new Map(plan.blocks.filter(b=>b.state==='active').map(b=>[b.key,b.s]));
   const anchors=new Map();
   function resolve(key){
    if(anchors.has(key))return anchors.get(key);
    const n=active.get(key),parents=S.parents(n).filter(k=>active.has(k)).map(resolve);
    let fixedAt=-Infinity,offset=n.offset;
    if(n.mode==='fixed'){
     const date=S.minute(n.fixed);
     if(shiftFixed)offset=date-selected;
     else{fixedAt=date;offset=-Infinity}
    }else if(parents.length){
     const delay=p=>n.mode==='parallel'?0:p.duration;
     fixedAt=Math.max(...parents.map(p=>p.fixedAt+delay(p)))+n.offset;
     offset=Math.max(...parents.map(p=>p.offset+delay(p)))+n.offset
    }
    const anchor={fixedAt,offset,duration:(n.count-1)*n.gap+n.len};
    anchors.set(key,anchor);
    return anchor
   }
   const lanes=new Map(plan.blocks.map(b=>[b.key,b.lane]));
   for(const e of plan.list){
    const n=active.get(e.key),p=resolve(e.key),gap=e.j*n.gap;
    rows.push({title:e.title,step:e.key,lane:lanes.get(e.key),fixed:n.mode==='fixed',len:n.len,
     fixedAt:p.fixedAt+gap,offset:p.offset+gap})
   }
   pending=plan.pending.length
  }
  if(!guide.customOnly){
   // Keep the same visible milestones as server/ical-feed.ts. Explicit
   // observations are anchored. New guides derive their dates from T0.
   const mark=(title,date,offset,booking=false)=>rows.push({title,len:0,guide:true,fixed:booking,
    fixedAt:date?S.minute(date)+offset:-Infinity,offset:date?-Infinity:offset});
   mark('文档核对',guide.seed,0);
   const base=guide.zero||guide.seed,delay=guide.zero?0:day;
   mark('批次启动',base,delay);
   for(const h of [24,48,72,96,120]){
    const title=h===48?'样品登记与复核':h===120?'末轮登记':'样品登记';
    mark(h+' h '+title,base,delay+h*60)
   }
   if(guide.end)mark('批次收尾',guide.end,0);
   else mark('批次收尾',base,delay+5*day);
   if(guide.hplc)mark('数据复核',guide.hplc,0,true)
  }
  return {rows,pending,selected}
 }

 function occupied(items){
  const list=items.filter(i=>!i.done&&i.status!=='skip'&&i.status!=='done'&&i.group!=='倒计时').map(i=>({
   start:Math.floor(local(i.start)),end:Math.ceil(local(Math.max(i.end??i.start,i.start+minute))),
   title:[i.runName,i.title].filter(Boolean).join(' · ')||'已有日程'
  })).sort((a,b)=>a.start-b.start);
  // For each start keep only the interval extending the frontier. The first
  // end after a query's start gives a real overlapping title, even with nesting.
  const frontier=[];
  for(const i of list)if(!frontier.length||i.end>frontier.at(-1).end)frontier.push(i);
  return frontier
 }
 function firstAfter(busy,start){
  let l=0,r=busy.length;
  while(l<r){const m=(l+r)>>1;if(busy[m].end<=start)l=m+1;else r=m}
  return l
 }
 // A zero-duration join may coincide with its successor. Two coincident
 // batch milestones (last round and wrap-up) are also intentional.
 const occupies=r=>r.len||(r.guide?1:0);
 const independent=(a,b)=>occupies(a)&&occupies(b)&&!(a.guide&&b.guide&&!a.fixed&&!b.fixed)&&
   !(a.lane&&a.lane===b.lane&&a.step!==b.step);

 // Intersect the two linear pieces of every event pair once. Mark ranges
 // of conflicting T0 choices on a difference array, not a DAG per minute.
 function internal(rows,lo,hi){
  const blocked=new Int32Array(hi-lo+2);
  const pieces=rows.map(r=>{
   const turn=r.fixedAt-r.offset;
   const parts=[];
   if(turn>=lo)parts.push({left:lo,right:Math.min(hi,turn),b:r.fixedAt,len:occupies(r),moves:false});
   if(turn<hi)parts.push({left:Math.max(lo,turn+1),right:hi,b:r.offset,len:occupies(r),moves:true});
   return parts
  });
  function pair(a,b){
   let left=Math.max(a.left,b.left),right=Math.min(a.right,b.right);
   if(a.moves===b.moves){
    if(a.b+a.len<=b.b||b.b+b.len<=a.b)return
   }else{
    if(!a.moves)[a,b]=[b,a];
    left=Math.max(left,b.b-a.b-a.len+1);
    right=Math.min(right,b.b-a.b+b.len-1)
   }
   if(left<=right){blocked[left-lo]++;blocked[right-lo+1]--}
  }
  for(let i=0;i<rows.length;i++)for(let j=0;j<i;j++)if(independent(rows[i],rows[j])){
   for(const a of pieces[i])for(const b of pieces[j])pair(a,b)
  }
  for(let i=1;i<blocked.length;i++)blocked[i]+=blocked[i-1];
  return blocked
 }

 function suggest({draft,guide,shiftFixed=false,items=[],preferences={},now=Date.now()}){
  const S=globalThis.LabSchedule;
  check(S.fixed(guide?.plan)&&(!draft||draft.t0===guide.plan)&&Number.isFinite(now),'请核对实验起点。');
  check(preferences&&typeof preferences==='object'&&!Array.isArray(preferences),'请核对排期偏好。');
  const {from='08:00',to='18:00',deadline=''}=preferences;
  const open=hours(from),span=(hours(to)-open+day)%day;
  check(span,'到场时段的开始与结束不能相同。');
  check(deadline===''||S.fixed(deadline),'请核对最晚完成时间。');
  const {rows,pending,selected}=projection(S,draft,guide,shiftFixed);
  const busy=occupied(items);
  const night=(row,t)=>(t-open+day)%day+Math.max(1,row.len)>span;
  function render(t,label){
   const slots=rows.map(r=>({...r,start:at(r,t)})).sort((a,b)=>a.start-b.start);
   let end=-Infinity;
   const events=slots.map((r,i)=>{
    const a=r.start,b=a+r.len;
    end=Math.max(end,b);
    const prev=busy[firstAfter(busy,a)];
    let conflict=prev&&prev.start<a+Math.max(1,r.len)?prev.title:'';
    if(!conflict)for(let j=0;j<slots.length;j++){
     const x=slots[j];
     if(x.start>=a+occupies(r))break;
     if(i!==j&&independent(r,x)&&x.start+occupies(x)>a){conflict=x.title;break}
    }
    return {title:r.title,start:S.time(a),end:S.time(b),fixed:r.fixed,night:night(r,a),conflict}
   });
   return {label,start:S.time(t),end:S.time(events.length?end:t),events,
    night:events.filter(e=>e.night).length,conflicts:events.filter(e=>e.conflict).length}
  }
  const current=render(selected,'当前安排'),candidates=[];
  const finish=notice=>({current,candidates,pending,notice:[notice,pending?'含待判定分支，仅预览已生效步骤。':''].filter(Boolean).join(' ')});
  if(!rows.length)return finish('添加步骤后即可预览。');
  const today=Math.max(Math.ceil(local(now)),S.minute('2020-01-01T00:00'));
  const latest=deadline?S.minute(deadline):S.minute('2100-12-31T23:59');
  let lo=deadline?today:Math.max(today,selected),hi=latest;
  for(const r of rows){
   if(r.fixedAt<today)lo=Math.max(lo,today-r.offset);
   if(r.fixedAt+r.len>latest||lo>latest-r.offset-r.len||lo>hi)
    return finish('「'+r.title+'」无法在可用时间内完成，请核对固定预约或截止时间。');
   hi=Math.min(hi,latest-r.offset-r.len)
  }
  if(rows.every(r=>r.offset===-Infinity))return finish('所有步骤均已固定，调整起点不会移动预约。');
  if(deadline)lo=Math.max(lo,hi-7*day);
  else hi=Math.min(hi,lo+7*day);
  const n=hi-lo+1,blocked=internal(rows,lo,hi);
  const offHours=new Uint16Array(n),nearby=new Uint16Array(n);
  // Each row traverses at most seven days. Event start times are monotone
  // in T0, so busy intervals can be scanned in order rather than per choice.
  for(const r of rows){
   let idx=firstAfter(busy,at(r,lo)-15);
   for(let k=0;k<n;k++){
    if(blocked[k])continue;
    const a=at(r,lo+k),b=a+Math.max(1,r.len);
    while(idx<busy.length&&busy[idx].end<=a)idx++;
    if(idx<busy.length&&busy[idx].start<b){blocked[k]=1;continue}
    if(idx>0&&a-busy[idx-1].end<15||idx<busy.length&&busy[idx].start-b<15)nearby[k]++;
    if(night(r,a))offHours[k]++
   }
  }
  let first=-1,daytime=-1,buffer=-1;
  for(let i=0;i<n;i++){
   const k=deadline?n-1-i:i;
   if(blocked[k])continue;
   if(first<0)first=k;
   if(daytime<0||offHours[k]<offHours[daytime]||offHours[k]===offHours[daytime]&&nearby[k]<nearby[daytime])daytime=k;
   if(buffer<0||nearby[k]<nearby[buffer]||nearby[k]===nearby[buffer]&&offHours[k]<offHours[buffer])buffer=k
  }
  if(first<0){
   const conflict=current.events.find(e=>e.conflict);
   return finish('在可选范围内按分钟查找最多 7 天，未找到无冲突的起点。'+
    (conflict?'请检查「'+conflict.title+'」与「'+conflict.conflict+'」的占用。':'请调整预约或截止时间。'))
  }
  candidates.push(render(lo+first,deadline?'最晚可行':'最早可行'));
  if(offHours[daytime]<offHours[first])candidates.push(render(lo+daytime,'减少夜间操作'));
  if(nearby[buffer]<nearby[first]&&(candidates.length===1||nearby[buffer]<nearby[daytime]))
   candidates.push(render(lo+buffer,'预留缓冲'));
  return finish(deadline&&S.minute(current.end)>latest?'当前安排超过截止时间，可改用下方建议。':'')
 }
 return {suggest}
})();
