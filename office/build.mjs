// Build once on the host architecture. Ship static, same-origin assets only.
import {build} from 'esbuild';
import {readFileSync,writeFileSync,readdirSync,existsSync,rmSync,mkdirSync} from 'node:fs';
import {join,basename,resolve} from 'node:path';
import {gzipSync} from 'node:zlib';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('.',import.meta.url)));
const outdir='../public/univer';
const lock=JSON.parse(readFileSync('package-lock.json','utf8'));
const notices=[];
for(const [path,item] of Object.entries(lock.packages)){
 if(!path||!existsSync(path))continue;
 if(path.includes('@univerjs-pro/'))throw Error('Unexpected Pro dependency: '+path);
 const pkg=JSON.parse(readFileSync(join(path,'package.json'),'utf8'));
 notices.push(pkg.name+' '+pkg.version+' · '+(pkg.license||item.license||''));
 for(const file of readdirSync(path).filter(f=>/^(license|licence|notice)([.-].*)?$/i.test(f))){
  notices.push(readFileSync(join(path,file),'utf8'))
 }
}
const result=await build({entryPoints:['sheet.js','doc.js'],outdir,bundle:true,write:false,minify:true,format:'esm',
 splitting:true,metafile:true,define:{'process.env.NODE_ENV':'"production"'},target:'es2022',legalComments:'inline'});
if(Object.keys(result.metafile.inputs).some(path=>path.includes('@univerjs-pro/')))throw Error('Pro modules cannot be bundled.');
rmSync(outdir,{recursive:true,force:true});mkdirSync(outdir,{recursive:true});
for(const out of result.outputFiles){
 const path=join(outdir,basename(out.path));
 if(resolve(path)!==out.path)throw Error('Unexpected asset path');
 writeFileSync(path,out.contents);
 if(out.contents.length>4096)writeFileSync(path+'.gz',gzipSync(out.contents,{level:7}))
}
writeFileSync(join(outdir,'licenses.txt'),notices.join('\n\n'));
console.log('Local open-source editor assets prepared:',result.outputFiles.length);
