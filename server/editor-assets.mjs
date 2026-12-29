import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {join,extname} from 'node:path';
import {fileURLToPath} from 'node:url';
const folder=fileURLToPath(new URL('../public/univer/',import.meta.url));
const files=new Set(existsSync(folder)?readdirSync(folder):[]);
const types={'.css':'text/css','.js':'text/javascript','.txt':'text/plain'};
// The logged-in editor fetches only the modules for the current document.
export function editorAsset(path,headers){
 const key=path.slice('/univer/'.length),type=types[extname(key)];
 if(!type||!files.has(key))return new Response('编辑器资源不可用，请检查服务端构建。',{status:404});
 const compressed=files.has(key+'.gz')&&/\bgzip\b/i.test(headers.get('accept-encoding')||'');
 const bytes=readFileSync(join(folder,key+(compressed?'.gz':'')));
 return new Response(bytes,{headers:{'Content-Type':type+'; charset=utf-8','Cache-Control':'private, no-cache',
   Vary:'Accept-Encoding',...(compressed?{'Content-Encoding':'gzip'}:{})}})
}
