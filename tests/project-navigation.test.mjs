import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,existsSync,rmSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';
import {navigationPage,exerciseNavigation} from './project-navigation-fixture.mjs';

const chrome=process.env.CHROME_BIN||['/usr/bin/google-chrome','/opt/google/chrome/chrome'].find(p=>existsSync(p));
function checkRoute(t,scenario,query){
 const dir=mkdtempSync(join(tmpdir(),'lab-route-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const html=join(dir,'route.html');
 const script=`<script>
   (${exerciseNavigation.toString()})('${scenario}').then(()=>{
    document.documentElement.dataset.outcome='passed'
   }).catch(e=>{document.documentElement.dataset.outcome=e.message})
  </script>`;
 writeFileSync(html,navigationPage().replace('</body>',()=>script+'</body>'));
 const result=spawnSync(chrome,[
  '--headless','--disable-gpu','--no-first-run','--disable-background-networking',
  '--user-data-dir='+join(dir,'profile'),'--window-size=390,880',
  '--virtual-time-budget=2000','--dump-dom',pathToFileURL(html).href+query
 ],{encoding:'utf8',timeout:30000});
 assert.equal(result.status,0,result.error?.message||result.stderr?.slice(-500));
 assert.equal(result.stdout.match(/<html[^>]*data-outcome="([^"]+)"/)?.[1],'passed')
}
if(chrome){
 test('data and execution links keep the same run and reload keeps manual selection',
  t=>checkRoute(t,'roundtrip','?run=sample001#data'));
 test('invalid execution links leave timer unset and step targets survive history and reload',
  t=>checkRoute(t,'reminder','?run=unavailable#execute'));
 test('Back from a cross-project step restores the experiment list and Forward restores the reminder target',
  t=>checkRoute(t,'catalog','#runs'))
}
