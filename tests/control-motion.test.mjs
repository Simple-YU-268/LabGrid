import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdtempSync,readFileSync,rmSync,writeFileSync} from 'node:fs';
import {spawnSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {pathToFileURL} from 'node:url';

const read=name=>readFileSync(new URL('../public/'+name+'.css',import.meta.url),'utf8');
const shared=read('appearance');
test('press, input, selection and panel feedback have a short, ordered timing scale',()=>{
 const times=['press','control','select','panel'].map(key=>
  Number(shared.match(new RegExp('--motion-'+key+':\\s*(\\d+)ms'))?.[1]));
 assert.ok(times.every((ms,i)=>ms>0&&ms<=220&&(!i||ms>times[i-1])),times.join(', '))
});

// Exercise the cascade in the same order as the dashboard. No external assets.
function exercise(){
 const $=s=>document.querySelector(s);
 const style=s=>getComputedStyle($(s));
 const check=(value,name)=>{if(!value)throw Error(name)};
 const enabled=matchMedia('screen and (prefers-reduced-motion:no-preference) and (forced-colors:none)').matches;
 for(const selector of ['button.primary','input','select','.segment','a']){
  const s=style(selector);
  check((parseFloat(s.transitionDuration)>0)===enabled,selector+' duration');
  if(enabled)check(!/all|outline|width|height|translate|transform/.test(s.transitionProperty),selector+' geometry')
 }
 for(const selector of [':disabled','[aria-disabled=true]','.dc-grid input','#office-frame button']){
  check(parseFloat(style(selector).transitionDuration)===0,selector+' isolated')
 }
 $('input').focus();
 check(parseFloat(style('input').outlineWidth)>=2,'immediate focus');
 const track=$('.lab-channel [aria-hidden]');
 check(track.offsetWidth===48&&track.offsetHeight===28,'track geometry');
 check(getComputedStyle(track,'::before').animationName==='none','initial state is still');
 const changed=$('.lab-channel').cloneNode(true);
 changed.setAttribute('aria-checked','false');
 changed.dataset.toggled='';
 document.body.append(changed);
 const thumb=getComputedStyle(changed.querySelector('[aria-hidden]'),'::before');
 check((thumb.animationName==='lab-switch')===enabled,'rebuilt switch');
 check(getComputedStyle(track,'::before').animationName==='none','unrelated switch is still')
}
const chrome=process.env.CHROME_BIN||['/usr/bin/google-chrome','/opt/google/chrome/chrome'].find(p=>existsSync(p));
if(chrome)test('controls keep focus and animate only the confirmed switch after a redraw',t=>{
 const dir=mkdtempSync(join(tmpdir(),'lab-controls-'));
 t.after(()=>rmSync(dir,{recursive:true,force:true}));
 const page=join(dir,'index.html');
 const css=['ui','mobile','dashboard','appearance','quick-run'].map(read).join('\n');
 writeFileSync(page,`<!doctype html><style>${css}</style>
  <button class="btn primary">Save</button><input><select><option>A</option></select>
  <button class="segment" aria-pressed="false">Day</button><a href="#guide">Guide</a>
  <button disabled>Disabled</button><button aria-disabled="true">Unavailable</button>
  <div id="office-frame"><button>Embedded</button></div><div class="dc-grid"><input></div>
  <button class="lab-option lab-channel" role="switch" aria-checked="true">Timer<span aria-hidden="true"></span></button>
  <script>try{(${exercise.toString()})();document.body.dataset.check='ok'}
  catch(e){document.body.dataset.check=e.message}</script>`);
 const result=spawnSync(chrome,['--headless','--disable-gpu','--no-first-run','--disable-background-networking',
  '--user-data-dir='+join(dir,'profile'),'--dump-dom',pathToFileURL(page).href],{encoding:'utf8',timeout:30000});
 assert.equal(result.status,0,result.error?.message||result.stderr?.slice(-500));
 assert.equal(result.stdout.match(/<body[^>]*data-check="([^"]+)"/)?.[1],'ok')
});
