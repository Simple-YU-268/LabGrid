'use strict';
const safe=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const paths={
 up:'M4 16v4h16v-4M12 15V3m-5 5 5-5 5 5',
 bell:'M4 17h16q-2-2-2-7a6 6 0 10-12 0q0 5-2 7M10 21h4',
 flask:'M9 3h6m-5 0v6L4 19q-.8 2 2 2h12q2.8 0 2-2L14 9V3M7 14q3-2 5 0t5 0M18 4v4m-2-2h4',
 flow:'M9 5h11M9 12h11M9 19h11M3 5l1 1 2-2M3 12l1 1 2-2M3 19l1 1 2-2',
 cal:'M4 5h16q1 0 1 2v12q0 2-2 2H5q-2 0-2-2V7q0-2 1-2M3 10h18M8 3v4m8-4v4M7 14h2m4 0h2m-8 3h2',
 tube:'M8 3h8M9 3v15a3 3 0 0 0 6 0V3M9 11h6m-2-4h2M4 6v10m16-10v10',
 book:'M6 3h14v18H6a2 2 0 0 1 0-4h14M4 19V5q0-2 2-2m3 5h7m-7 4h4',
 more:'M5 12h.1m6.9 0h.1m6.9 0h.1',down:'M12 3v12m-5-5 5 5 5-5M4 15v4q0 2 2 2h12q2 0 2-2v-4',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 6v6l4 2',user:'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 21a8 6 0 0 1 16 0',
 tick:'M5 12l4 4L19 6',x:'M6 6l12 12M18 6 6 18',edit:'m4 16 12-12q1-1 2 0l2 2q1 1 0 2L8 20H4zm10-10 4 4M13 20h7',
 save:'M20 12V6l-3-3H4v18h7M8 3v6h8V3M9 20v-6h4M14 18l2 2 5-5',
 info:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.2',
 flag:'M5 21V4q4-2 8 0t7 0v10q-3 2-7 0t-8 0',
 pause:'M9 5v14M15 5v14',play:'M6 4l13 8-13 8z',grid:'M4 4h16v16H4zM4 10h16M10 4v16m5-10v10M4 15h16',note:'M5 4h14v16H5zM9 9h6m-6 4h4',redo:'M3 5v6h6m-6 0a9 9 0 1 1 3 8',
};
const icon=name=>name?`<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"${name==='more'?' style="stroke-width:3.8"':''}/></svg>`:'';
const btn=(a,t,i='',cls='btn',disabled=false)=>`<button type="button" class="${cls}" data-a="${a}" ${disabled?'disabled':''}>${icon(i)}${t}</button>`;

function miniTimer(){return '<button class="tc-mini" type="button" data-tc="full" aria-label="放大当前计时">'+icon('clock')+'<span></span><strong></strong></button>'}
