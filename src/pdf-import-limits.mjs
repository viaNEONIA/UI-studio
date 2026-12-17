// Limits match the existing project/JSON format. MB labels historically mean MiB.
const MiB=1024*1024;
export const PDF_FILE_LIMIT=50*MiB;
export const PDF_PAGE_LIMIT=50;
export const PDF_SOURCE_LIMIT=100*MiB;
export const PDF_PREVIEW_LIMIT=80*MiB;

export function assertPDFFileSize(size){
 if(size>PDF_FILE_LIMIT)throw Error('PDFは50MB以内にしてください');
}
export function assertPDFPageCount(count,replace=false){
 if(count>PDF_PAGE_LIMIT)throw Error('PDFは50ページ以内にしてください');
 if(replace&&count!==1)throw Error('背景の差し替えには1ページのPDFまたは画像を指定してください');
}
// Only count sources that will still be referenced after the proposed import.
// The exact Base64 length of a native File is known without reading its bytes.
export function assertPDFImportBudget(project,size,replacingId=null){
 assertPDFFileSize(size);
 const retainedIds=new Set(project.screens.filter(sc=>sc.id!==replacingId).map(sc=>sc.background?.pdf?.sourceId).filter(Boolean));
 let total=4*Math.ceil(size/3);
 for(const id of retainedIds)total+=(project.pdfSources?.[id]?.length||0);
 if(total>PDF_SOURCE_LIMIT)throw Error('元PDFの合計容量が大きすぎます');
}
// Abort while rendering, not after all preview strings have been accumulated.
// The caller still checks full JSON/candidate lengths including metadata.
export function createPDFPreviewBudget(limit=PDF_PREVIEW_LIMIT){
 let total=0;
 return {add(src){total+=src.length;if(total>limit)throw Error('変換後の背景が大きすぎます。ページを分けて取り込んでください');return total}};
}
