import {createUniver,LocaleType} from '@univerjs/presets';
import {UniverDocsCorePreset} from '@univerjs/preset-docs-core';
import zh from '@univerjs/preset-docs-core/locales/zh-CN';
import '@univerjs/preset-docs-core/lib/index.css';
import {initialDocument,resultLines,headingStyle} from './doc-model.js';

export async function mount({snapshot,name,report,result,template}){
 const data=snapshot||initialDocument({name,report,result,template});
 const {univer,univerAPI}=createUniver({
  locale:LocaleType.ZH_CN,locales:{[LocaleType.ZH_CN]:zh},
  presets:[UniverDocsCorePreset({container:'app',ribbonType:'simple',disableAutoFocus:true})]
 });
 const dispose=()=>univer.dispose();
 try{
  const model=univerAPI.createDocument(data);
  // Let the editor finish the current input event, including IME composition.
  const settle=()=>new Promise(resolve=>setTimeout(resolve,0));
  async function appendResult(result){
   const [title,...lines]=resultLines(result);
   await settle();
   const stream=model.getBody().dataStream;
   if(!stream.endsWith('\r\n'))throw Error('文档尚未就绪，请稍后重试。');
   // Insert once before the terminal paragraph and section markers. The
   // current selection may be in the middle of unsaved text.
   const offset=stream.length-2;
   const prefix=offset&&!stream.endsWith('\r\r\n')?'\r':'';
   const start=offset+prefix.length;
   if(!model.insertText(offset,prefix+[title.value,...lines,''].join('\r')))throw Error('结果插入失败。');
   model.getTextRange(start,start+title.value.length).setTextStyle(headingStyle(title.size));
   await settle()
  }
  const onEdit=fn=>univerAPI.addEvent(univerAPI.Event.CommandExecuted,event=>{
   if(event.id==='doc.mutation.rich-text-editing')fn()
  });
  return {model,settle,dispose,appendResult,onEdit}
 }catch(e){dispose();throw e}
}
