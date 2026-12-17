import {test,expect} from '@playwright/test';
import {PDFDocument} from 'pdf-lib';
import {readFile,writeFile,stat,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {clickToolbar,expandEditorPanels} from './editor-panels.mjs';
import {PDF_FILE_LIMIT,PDF_PAGE_LIMIT} from '../../src/pdf-import-limits.mjs';

async function pdfBytes(count){
 const pdf=await PDFDocument.create();
 for(let i=0;i<count;i++){const page=pdf.addPage([20,30]);page.drawLine({start:{x:1,y:1},end:{x:10,y:20},thickness:.1})}
 return Buffer.from(await pdf.save({useObjectStreams:false}));
}
async function saveBytes(page){
 const pending=page.waitForEvent('download');
 await clickToolbar(page.locator('#saveJson'));
 return readFile(await(await pending).path());
}
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
async function importPDF(page,bytes,selector='#documentFile'){
 await page.locator(selector).setInputFiles({name:'limits.pdf',mimeType:'application/pdf',buffer:bytes});
}

test('PDF page-count boundary and failed replacement keep the existing project intact',async({page})=>{
 test.setTimeout(120000);
 await page.goto('/');await expandEditorPanels(page);
 await importPDF(page,await pdfBytes(PDF_PAGE_LIMIT));
 await expect(page.locator('#meetingStatus')).toContainText('50ページを取り込みました',{timeout:60000});
 const before=JSON.parse((await saveBytes(page)).toString());
 expect(before.screens).toHaveLength(50);
 await importPDF(page,await pdfBytes(PDF_PAGE_LIMIT+1));
 await expect(page.locator('#meetingStatus')).toContainText('PDFは50ページ以内にしてください',{timeout:30000});
 expect(JSON.parse((await saveBytes(page)).toString())).toEqual(before);
 await importPDF(page,await pdfBytes(2),'#replaceFile');
 await expect(page.locator('#meetingStatus')).toContainText('差し替えには1ページ',{timeout:30000});
 expect(JSON.parse((await saveBytes(page)).toString())).toEqual(before);
});

// Insert a PDF comment before startxref, keeping all original object/xref offsets
// unchanged. This makes a real, valid PDF of the exact requested byte length.
async function paddedPDF(path,size){
 const pdf=await pdfBytes(1),at=pdf.lastIndexOf(Buffer.from('startxref'));
 if(at<0||size<=pdf.length+2)throw Error('Invalid test fixture padding');
 const padded=Buffer.alloc(size,32);
 pdf.copy(padded,0,0,at);
 padded[at]=37; // %
 const end=size-(pdf.length-at);
 padded[end-1]=10;
 pdf.copy(padded,end,at);
 await writeFile(path,padded);
 return sha(padded);
}
test('50 MiB PDF boundary, oversized source and aggregate overflow preserve current note',async({page},info)=>{
 test.setTimeout(180000);
 await page.goto('/');await expandEditorPanels(page);
 const atLimit=info.outputPath('at-limit.pdf'),overflow=info.outputPath('over-limit.pdf'),aggregate=info.outputPath('aggregate.pdf');
 try{
 const sourceHash=await paddedPDF(atLimit,PDF_FILE_LIMIT);
 await paddedPDF(overflow,PDF_FILE_LIMIT+1);
 await paddedPDF(aggregate,26*1024*1024);
 expect((await stat(atLimit)).size).toBe(PDF_FILE_LIMIT);
 await page.locator('#documentFile').setInputFiles(atLimit);
 await expect(page.locator('#meetingStatus')).toContainText('1ページを取り込みました',{timeout:90000});
 const before=await saveBytes(page),beforeHash=sha(before);
 const note=JSON.parse(before.toString());
 expect(note.screens).toHaveLength(1);
 const sources=Object.values(note.pdfSources);
 expect(sources).toHaveLength(1);expect(sources[0].length).toBe(4*Math.ceil(PDF_FILE_LIMIT/3));
 expect(sha(Buffer.from(sources[0],'base64'))).toBe(sourceHash);
 // Neither rejection should invoke the expensive PDF parser or renderer.
 await page.evaluate(()=>{window.pdfReadAttempts=0;const read=window.MeetingTools.readPDF;window.MeetingTools.readPDF=(...args)=>{window.pdfReadAttempts++;return read(...args)}});
 await page.locator('#documentFile').setInputFiles(overflow);
 await expect(page.locator('#meetingStatus')).toContainText('PDFは50MB以内にしてください');
 expect(sha(await saveBytes(page))).toBe(beforeHash);
 await page.locator('#documentFile').setInputFiles(aggregate);
 await expect(page.locator('#meetingStatus')).toContainText('元PDFの合計容量が大きすぎます');
 expect(sha(await saveBytes(page))).toBe(beforeHash);
 expect(await page.evaluate(()=>window.pdfReadAttempts)).toBe(0);
 }finally{await Promise.all([atLimit,overflow,aggregate].map(path=>rm(path,{force:true})))}
});
