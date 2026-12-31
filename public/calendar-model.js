'use strict';
// Keep the source event intact. The same item can be displayed on multiple days.
globalThis.LabCalendar=(()=>{
 const S=typeof Schedule!=='undefined'?Schedule:globalThis.LabSchedule;
 const day=86400000;
 const end=i=>Math.max(i.start+60000,i.end??i.start);
 const intersects=(item,left,right)=>item.start<right&&end(item)>left;
 const late=(i,t)=>!i.done&&(i.end>i.start?i.end<=t:i.start<t);
 function slices(items,left,right,midnight){
  const days=new Map();
  for(const i of items){
   for(let t=Math.max(left,midnight(i.start));t<Math.min(end(i),right);t+=day){
    if(!days.has(t))days.set(t,[]);
    days.get(t).push(i)
   }
  }
  return days
 }
 // Compute over the whole account, including tasks hidden by a project filter.
 // Clip to the displayed interval to avoid reporting yesterday's conflicts today.
 function conflicts(all,left,right){
  const found=new Map(),ongoing=new Map();
  const ordered=all.filter(i=>!i.done&&i.group!=='倒计时'&&intersects(i,left,right)).sort((a,b)=>a.start-b.start);
  for(const i of ordered){
   const current=S.occupancy(i);
   if(!current.length)continue;
   for(const [prev,reservations] of ongoing){
    if(end(prev)<=i.start){ongoing.delete(prev);continue}
    if(!S.occupancyConflict(i,prev,left,right,current,reservations))continue;
    if(!found.has(i))found.set(i,prev);
    if(!found.has(prev))found.set(prev,i)
   }
   ongoing.set(i,current)
  }
  return found
 }
 return {end,intersects,late,slices,conflicts}
})();
