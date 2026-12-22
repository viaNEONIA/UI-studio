import {replaySavedPDFSource} from './pdf-source-edit-journal.mjs';
import {encodePDFSource} from './pdf-binary.mjs';

// Match the canvas trial mode: only a visible PDF with an applied saved cursor
// uses edited content. No history, hidden background, or cursor zero is original.
export function rasterEditHistory(project,sc,includeSourceEdits){
 const b=sc?.background,id=b?.pdf?.sourceId;
 if(!includeSourceEdits||!b?.visible||!id||!Object.hasOwn(project.pdfEditHistories||{},id))return null;
 const saved=project.pdfEditHistories[id];
 return saved?.cursor>0?saved:null;
}
export async function resolveRasterPDFSource(project,sc,{includeSourceEdits=false,resolveEdited=async({source,saved})=>encodePDFSource(await replaySavedPDFSource(source,saved))}={}){
 const id=sc?.background?.pdf?.sourceId,source=project.pdfSources?.[id];
 if(!id||!Object.hasOwn(project.pdfSources||{},id)||typeof source!=='string'||!source)throw Error('元PDFがありません');
 const saved=rasterEditHistory(project,sc,includeSourceEdits);
 if(!saved)return {source,edited:false};
 const result=await resolveEdited({source,saved,pageNumber:sc.background.pdf.pageNumber});
 if(typeof result!=='string'||!result)throw Error('編集済みPDFを取得できません');
 return {source:result,edited:true};
}
