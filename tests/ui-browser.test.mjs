import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,existsSync,rmSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {batchPage,exerciseBatches,keyboardPage,exerciseSourceKeyboard} from './batch-picker-fixture.mjs';
import {fixturePage,exercise} from './ui-fixture.mjs';
import {reusePage,exerciseReuse} from './project-reuse-fixture.mjs';
import {viewportPage,exerciseViewport} from './viewport-fixture.mjs';
import {fieldPage,exerciseField} from './field-fixture.mjs';
import {projectPage,exerciseProject} from './project-fixture.mjs';
import {designerPage,exerciseDesigner} from './designer-fixture.mjs';

// Run with the hosted Linux runner's Chrome or a local Chrome. The fixture is
// isolated from the network and from the developer's browser profile.
const chrome=process.env.CHROME_BIN||['/usr/bin/google-chrome','/opt/google/chrome/chrome'].find(p=>existsSync(p));
function checkPage(t,width,dark,page,run,height=940){
   const dir=mkdtempSync(join(tmpdir(),'lab-ui-'));
   t.after(()=>rmSync(dir,{recursive:true,force:true}));
   const html=join(dir,'test.html');
   const script=`<script>
    (${run.toString()})(window,true).then(()=>{
     const theme=getComputedStyle(document.documentElement).colorScheme;
     document.documentElement.dataset.outcome='passed-'+theme;
    }).catch(e=>{document.documentElement.dataset.outcome=e.message});
    </script>`;
   writeFileSync(html,page().replace('</body>',()=>script+'</body>'));
   const result=spawnSync(chrome,[
    '--headless','--disable-gpu','--no-first-run','--disable-background-networking',
    '--user-data-dir='+join(dir,'profile'),'--window-size='+width+','+height,
    ...(dark?['--force-dark-mode']:[]),
    '--virtual-time-budget=2000','--dump-dom',pathToFileURL(html).href
   ],{encoding:'utf8',timeout:30000});
   assert.equal(result.status,0,result.error?.message||result.stderr?.slice(-500));
   const outcome=result.stdout.match(/<html[^>]*data-outcome="([^"]+)"/)?.[1];
   assert.equal(outcome,'passed-'+(dark?'dark':'light'))
}
async function landscapePicker(w){
 const doc=w.document,$=s=>doc.querySelector(s);
 for(let i=0;i<50&&!$('.dash-week');i++)await new Promise(resolve=>w.setTimeout(resolve,10));
 $('.dash-actions [data-do=new]').click();
 $('.qr-project-input button').click();
 for(const a of doc.getAnimations())a.finish();
 const menu=$('#qr-projects');
 for(const item of menu.children){
  menu.scrollTop=item.offsetTop;
  const rect=item.getBoundingClientRect();
  const hit=doc.elementFromPoint(rect.left+rect.width/2,rect.top+rect.height/2);
  if(!item.contains(hit))throw Error('project covered by '+(hit?.className||'viewport'))
 }
 menu.lastElementChild.click();
 if(!menu.hidden||doc.activeElement!==$('#qr-project'))throw Error('new project field is not active')
}
if(chrome){
 for(const width of [390,1280])test(`designer views retain workflow editing, undo and schedule (${width})`,
  t=>checkPage(t,width,width===390,designerPage,exerciseDesigner));
 test('installed app keeps workflow search and its results above the mobile keyboard',
  t=>checkPage(t,390,false,keyboardPage,exerciseSourceKeyboard,844))
 for(const width of [320,1280])test(`reuse searches the chosen project and preserves target and source (${width})`,
  t=>checkPage(t,width,width===320,reusePage,exerciseReuse))
 for(const width of [320,390,1280])test(`project batch picker keeps ordered IDs, constraints and return context (${width})`,
  t=>checkPage(t,width,width===390,batchPage,exerciseBatches))
 for(const width of [320,390,440,1280])test(`project scope follows all five views (${width})`,t=>checkPage(t,width,width===390,projectPage,exerciseProject))
 test('installed app keeps settings and navigation in the visible viewport after keyboard changes',
  t=>checkPage(t,440,true,viewportPage,exerciseViewport,1217))
 for(const [width,dark] of [[320,false],[390,true],[1280,false]]){
  test(`dashboard navigation, reflow and keyboard focus (${width}, ${dark?'dark':'light'})`,
   t=>checkPage(t,width,dark,fixturePage,exercise))
 }
 test('offline times, validation and correction in a legacy pack',t=>checkPage(t,320,false,fieldPage,exerciseField))
 test('landscape project choices stay clickable above the bottom actions',t=>
  checkPage(t,844,false,()=>fixturePage(9),landscapePicker,390))
}
