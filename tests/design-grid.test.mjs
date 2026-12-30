import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,readdirSync} from 'node:fs';

test('layout declarations use spacing and corner tokens across all app screens',()=>{
 const failures=[];
 const property=/(?:^|[;{])\s*((?:scroll-)?(?:margin|padding)(?:-[a-z-]+)?|(?:grid-)?(?:row-|column-)?gap|border(?:-[a-z]+)*-radius|--(?:gap|radius))\s*:\s*([^;}]+)/gi;
 for(const dir of ['public','office']){
  const folder=new URL('../'+dir+'/',import.meta.url);
  for(const name of readdirSync(folder).filter(f=>f.endsWith('.css'))){
   const css=readFileSync(new URL(name,folder),'utf8').replace(/\/\*[\s\S]*?\*\//g,'');
   for(const [,key,value] of css.matchAll(property)){
    // Circles, zero, env() safe areas, proportions and physical print units
    // are independent of the on-screen spacing scale.
    if(/(?:\d|\.)\d*(?:px|em|rem|[ds]v[wh]|v[wh])\b/i.test(value))failures.push(name+' '+key+' '+value.trim());
    for(const [,step] of value.matchAll(/var\(\s*--space-(\d+)\s*[,)]/g)){
     if(!['4','8','12','16','24','32','48'].includes(step))failures.push(name+' invalid spacing '+step);
    }
   }
  }
 }
 assert.deepEqual(failures,[]);
});

test('type, spacing and shared icon geometry retain their documented roles',()=>{
 const dir=new URL('../public/',import.meta.url);
 const read=name=>readFileSync(new URL(name,dir),'utf8');
 const theme=read('appearance.css');
 for(const step of [4,8,12,16,24,32,48])assert.ok(theme.includes(`--space-${step}:${step}px;`));
 for(const [role,px] of Object.entries({caption:12,label:14,body:16,heading:18,title:24,display:32})){
  const size=theme.match(new RegExp('--text-'+role+':([.0-9]+)rem;'));
  assert.equal(Number(size?.[1])*16,px,role);
 }
 for(const [role,weight] of Object.entries({regular:400,medium:500,semibold:600,bold:700})){
  assert.ok(theme.includes(`--weight-${role}:${weight};`));
 }
 for(const sheet of readdirSync(dir).filter(name=>name.endsWith('.css'))){
  const css=read(sheet).replace(/\/\*[\s\S]*?\*\//g,'');
  for(const [,key,value] of css.matchAll(/(?:^|[;{])\s*(font-size|line-height|font-weight)\s*:\s*([^;}]+)/gi)){
   const v=value.trim();
   // Physical print, hidden text, mobile input floors and full-screen clocks.
   if(key==='font-size'&&/^(?:0|[.\d]+pt|max\(16px,var\(--text-body\)\)|min\([.\d]+vw,[.\d]+vh,\d+px\))$/.test(v))continue;
   const role=key==='font-weight'?'weight':key==='line-height'?'leading':'text';
   assert.ok(v.startsWith('var(--'+role+'-')&&theme.includes(v.slice(4,-1)+':'),sheet+' '+key+' '+v);
  }
 }
 for(const [role,size] of Object.entries({sm:16,md:20,lg:24}))assert.ok(theme.includes(`--icon-${role}:${size}px;`));
 assert.match(read('common.js'),/class="lab-icon"[^>]+viewBox="0 0 24 24"[^>]+aria-hidden="true"/);
});
