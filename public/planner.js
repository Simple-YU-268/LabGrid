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
     if(shiftFixed===true||Array.isArray(shiftFixed)&&shiftFixed.includes(n.key))offset=date-selected;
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
     presence:n.presence,equipment:n.equipment,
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

 function occupied(S,items){
  const list=items.flatMap(i=>S.occupancy(i).map(s=>({
   resource:s.equipment,start:Math.floor(local(s.start)),end:Math.ceil(local(s.end)),
   title:[i.runName,i.title].filter(Boolean).join(' · ')||'已有日程'
  }))).sort((a,b)=>a.start-b.start);
  // For each start keep only the interval extending the frontier. The first
  // end after a query's start gives a real overlapping title, even with nesting.
  const byResource=new Map();
  for(const i of list){
   if(!byResource.has(i.resource))byResource.set(i.resource,[]);
   const frontier=byResource.get(i.resource);
   if(!frontier.length||i.end>frontier.at(-1).end)frontier.push(i)
  }
  return byResource
 }
 function firstAfter(busy,start){
  let l=0,r=busy.length;
  while(l<r){const m=(l+r)>>1;if(busy[m].end<=start)l=m+1;else r=m}
  return l
 }
 // A zero-duration join may coincide with its successor. Two coincident
 // batch milestones (last round and wrap-up) are also intentional.
 const independent=(a,b)=>a.index!==b.index&&a.resource===b.resource&&!(a.guide&&b.guide&&!a.fixed&&!b.fixed)&&
   (a.resource||!(a.lane&&a.lane===b.lane&&a.step!==b.step));

 // The write path needs the selected minute only. Keep every overlapping
 // reservation here, including nested ones that the search frontier skips.
 function review({draft,guide,items}){
  const S=globalThis.LabSchedule;
  const {rows,selected}=projection(S,draft,guide,false);
  const byResource=new Map(),affected=[],equipment=[],attendance=[],limit=20;
  let conflictCount=0;
  function collision(a,b){
   const start=Math.max(a.start,b.start),end=Math.min(a.end,b.end);
   if(start>=end)return false;
   // One instrument collision already covers any coincident attendance.
   if(!a.resource&&a.equipment&&a.equipment===b.equipment)return false;
   conflictCount++;
   const list=a.resource?equipment:attendance;
   if(list.length<limit)list.push({title:a.title,runName:b.runName||'',other:b.title,
    equipment:a.resource,start:S.time(start),end:S.time(end)});
   return true
  }
  for(const [index,row] of rows.entries()){
   const t=at(row,selected);
   for(const slot of S.occupancy({...row,start:0,end:row.len*minute})){
    const resource=slot.equipment;
    const current={...row,index,resource,start:t+slot.start/minute,end:t+slot.end/minute};
    if(!byResource.has(resource))byResource.set(resource,[]);
    const existing=byResource.get(resource);
    for(const peer of existing)if(independent(current,peer))collision(current,peer);
    existing.push(current)
   }
  }
  for(const targets of byResource.values())targets.sort((a,b)=>a.start-b.start);
  for(const item of items){
   for(const slot of S.occupancy(item)){
    const targets=byResource.get(slot.equipment);
    if(!targets)continue;
    const occupied={...item,start:Math.floor(local(slot.start)),end:Math.ceil(local(slot.end))};
    let touched=false;
    for(const target of targets){
     if(target.start>=occupied.end)break;
     if(collision(target,occupied))touched=true
    }
    if(touched)affected.push([item.runId,item.key,item.runName,item.title,slot.start,slot.end,slot.equipment])
   }
  }
  return {blocked:equipment.length>0,conflictCount,conflicts:[...equipment,...attendance].slice(0,limit),
   affected,proposed:rows}
 }

 // Intersect the two linear pieces of every event pair once. Mark ranges
 // of conflicting T0 choices on a difference array, not a DAG per minute.
 function internal(rows,lo,hi){
  const blocked=new Int32Array(hi-lo+2);
  const pieces=rows.map(r=>{
   const turn=r.fixedAt-r.offset;
   const parts=[];
   if(turn>=lo)parts.push({left:lo,right:Math.min(hi,turn),b:r.fixedAt,len:r.len,moves:false});
   if(turn<hi)parts.push({left:Math.max(lo,turn+1),right:hi,b:r.offset,len:r.len,moves:true});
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
  const calendars=occupied(S,items);
  // Project the full task for display but search the actual resource spans.
  // Both edges of a visit always belong to one task in the displayed counts.
  const segments=rows.flatMap((r,index)=>S.occupancy({...r,start:0,end:r.len*minute}).map(s=>({
   ...r,index,resource:s.equipment,busy:calendars.get(s.equipment)||[],
   offset:r.offset+s.start/minute,fixedAt:r.fixedAt+s.start/minute,len:(s.end-s.start)/minute
  })));
  // Adjacent or overlapping attendance spans form one visit. Each start is
  // max(fixedAt, T0 + offset), so merge two sorted lists without re-sorting
  // hundreds of tasks at every candidate minute.
  const people=segments.filter(s=>!s.resource);
  const anchored=people.filter(r=>Number.isFinite(r.fixedAt)).sort((a,b)=>a.fixedAt-b.fixedAt);
  const moving=people.filter(r=>Number.isFinite(r.offset)).sort((a,b)=>a.offset-b.offset);
  function visits(t){
   let a=0,m=0,end=-Infinity,count=0;
   while(a<anchored.length||m<moving.length){
    const x=anchored[a],y=moving[m];
    if(x&&x.fixedAt<t+x.offset){a++;continue}
    if(y&&y.fixedAt>=t+y.offset){m++;continue}
    const r=!y||x&&x.fixedAt<=t+y.offset?anchored[a++]:moving[m++];
    const start=at(r,t);
    if(start>end)count++;
    end=Math.max(end,start+r.len)
   }
   return count
  }
  const night=(row,t)=>!row.resource&&(t-open+day)%day+row.len>span;
  function render(t,label){
   let end=-Infinity;
   const events=rows.map(r=>{
    const a=at(r,t),b=a+r.len;
    end=Math.max(end,b);
    return {title:r.title,start:S.time(a),end:S.time(b),fixed:r.fixed,night:false,conflict:''}
   });
   const slots=segments.map(r=>({...r,start:at(r,t)})).sort((a,b)=>a.start-b.start);
   function mark(segment,title){
    const e=events[segment.index];
    if(!e.conflict||segment.resource)e.conflict=segment.resource?'设备「'+segment.resource+'」 · '+title:title
   }
   for(let i=0;i<slots.length;i++){
    const r=slots[i],b=r.start+r.len,prev=r.busy[firstAfter(r.busy,r.start)];
    if(night(r,r.start))events[r.index].night=true;
    if(prev&&prev.start<b)mark(r,prev.title);
    for(let j=i+1;j<slots.length&&slots[j].start<b;j++){
     const x=slots[j];
     if(independent(r,x)){mark(r,x.title);mark(x,r.title)}
    }
   }
   events.sort((a,b)=>a.start<b.start?-1:a.start>b.start?1:0);
   return {label,start:S.time(t),visits:visits(t),end:S.time(events.length?end:t),events,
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
  const n=hi-lo+1,blocked=internal(segments,lo,hi);
  const offHours=new Uint16Array(n),nearby=new Uint16Array(n);
  const counted=new Uint16Array(n),padded=new Uint16Array(n);
  // Each row traverses at most seven days. Event start times are monotone
  // in T0, so busy intervals can be scanned in order rather than per choice.
  for(const r of segments){
   const {busy}=r;
   let idx=firstAfter(busy,at(r,lo)-15);
   for(let k=0;k<n;k++){
    if(blocked[k])continue;
    const a=at(r,lo+k),b=a+r.len;
    while(idx<busy.length&&busy[idx].end<=a)idx++;
    if(idx<busy.length&&busy[idx].start<b){blocked[k]=1;continue}
    if(padded[k]!==r.index+1&&(idx>0&&a-busy[idx-1].end<15||idx<busy.length&&busy[idx].start-b<15)){
     nearby[k]++;padded[k]=r.index+1
    }
    if(counted[k]!==r.index+1&&night(r,a)){offHours[k]++;counted[k]=r.index+1}
   }
  }
  const trips=new Uint16Array(n);
  const constantVisits=(!anchored.length||!moving.length)?visits(lo):null;
  let first=-1,daytime=-1,buffer=-1;
  for(let i=0;i<n;i++){
   const k=deadline?n-1-i:i;
   if(blocked[k])continue;
   if(first<0)first=k;
   trips[k]=constantVisits??visits(lo+k);
   if(daytime<0||offHours[k]<offHours[daytime]||offHours[k]===offHours[daytime]&&trips[k]<trips[daytime])daytime=k;
   if(buffer<0||nearby[k]<nearby[buffer]||nearby[k]===nearby[buffer]&&offHours[k]<offHours[buffer])buffer=k
  }
  if(first<0){
   const conflict=current.events.find(e=>e.conflict);
   return finish('在可选范围内按分钟查找最多 7 天，未找到无冲突的起点。'+
    (conflict?'请检查「'+conflict.title+'」与「'+conflict.conflict+'」的占用。':'请调整预约或截止时间。'))
  }
  candidates.push(render(lo+first,deadline?'最晚可行':'最早可行'));
  if(offHours[daytime]<offHours[first])candidates.push(render(lo+daytime,'减少夜间操作'));
  else if(trips[daytime]<trips[first])candidates.push(render(lo+daytime,'减少到场'));
  if(nearby[buffer]<nearby[first]&&(candidates.length===1||nearby[buffer]<nearby[daytime]))
   candidates.push(render(lo+buffer,'预留缓冲'));
  return finish(deadline&&S.minute(current.end)>latest?'当前安排超过截止时间，可改用下方建议。':'')
 }
 return {suggest,review}
})();
