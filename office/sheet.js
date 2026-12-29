import {createUniver,LocaleType,mergeLocales} from '@univerjs/presets';
import {UniverSheetsCorePreset} from '@univerjs/preset-sheets-core';
import zh from '@univerjs/preset-sheets-core/locales/zh-CN';
import '@univerjs/preset-sheets-core/lib/index.css';
import {UniverSheetsFilterPreset} from '@univerjs/preset-sheets-filter';
import filterZh from '@univerjs/preset-sheets-filter/locales/zh-CN';
import '@univerjs/preset-sheets-filter/lib/index.css';
import {UniverSheetsSortPreset} from '@univerjs/preset-sheets-sort';
import sortZh from '@univerjs/preset-sheets-sort/locales/zh-CN';
import '@univerjs/preset-sheets-sort/lib/index.css';
import {UniverSheetsConditionalFormattingPreset} from '@univerjs/preset-sheets-conditional-formatting';
import formatZh from '@univerjs/preset-sheets-conditional-formatting/locales/zh-CN';
import '@univerjs/preset-sheets-conditional-formatting/lib/index.css';
import {UniverSheetsDataValidationPreset} from '@univerjs/preset-sheets-data-validation';
import validationZh from '@univerjs/preset-sheets-data-validation/locales/zh-CN';
import '@univerjs/preset-sheets-data-validation/lib/index.css';
import {initialWorkbook,datasetFromSheet} from './sheet-model.js';

export async function mount({snapshot,table,name}){
 const {univer,univerAPI}=createUniver({
  locale:LocaleType.ZH_CN,locales:{[LocaleType.ZH_CN]:mergeLocales(zh,filterZh,sortZh,formatZh,validationZh)},
  presets:[UniverSheetsCorePreset({container:'app',ribbonType:'simple',disableAutoFocus:true,formula:{initialFormulaComputing:0},
   sheets:{disableForceStringAlert:true,disableForceStringMark:true,warnBeforeDragOverwrite:true}}),
   UniverSheetsFilterPreset(),UniverSheetsSortPreset(),UniverSheetsConditionalFormattingPreset(),UniverSheetsDataValidationPreset()]
 });
 const dispose=()=>univer.dispose();
 try{
  const model=univerAPI.createWorkbook(snapshot||initialWorkbook(name,table));
  async function settle(){
   if(model.isCellEditing()&&!await model.endEditingAsync(true))throw Error('请先完成单元格编辑。');
   try{await univerAPI.getFormula().onCalculationResultApplied(15000)}
   catch{throw Error('公式仍在计算，请稍后重试。')}
  }
  function toDataset(selection=false){
   // A circular reference can have a plausible cached numeric value.
   if(model.getCircularReferences().length)throw Error('工作簿含循环引用，请先检查公式。');
   return datasetFromSheet(model.getActiveSheet(),selection)
  }
  await settle();
  const onEdit=fn=>univerAPI.addEvent(univerAPI.Event.SheetValueChanged,fn);
  return {model,settle,toDataset,dispose,onEdit}
 }catch(e){dispose();throw e}
}
