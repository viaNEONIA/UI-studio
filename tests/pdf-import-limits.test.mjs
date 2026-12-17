import test from 'node:test';
import assert from 'node:assert/strict';
import {PDF_FILE_LIMIT,PDF_PAGE_LIMIT,PDF_SOURCE_LIMIT,assertPDFFileSize,assertPDFPageCount,assertPDFImportBudget,createPDFPreviewBudget} from '../src/pdf-import-limits.mjs';
const screen=(id,sourceId)=>({id,background:{pdf:{sourceId}}});
test('PDF file and page boundaries are inclusive; replacement accepts one page only',()=>{
 assert.doesNotThrow(()=>assertPDFFileSize(PDF_FILE_LIMIT));
 assert.throws(()=>assertPDFFileSize(PDF_FILE_LIMIT+1),/50MB/);
 assert.doesNotThrow(()=>assertPDFPageCount(PDF_PAGE_LIMIT));
 assert.throws(()=>assertPDFPageCount(PDF_PAGE_LIMIT+1),/50ページ/);
 assert.doesNotThrow(()=>assertPDFPageCount(1,true));
 assert.throws(()=>assertPDFPageCount(2,true),/差し替え/);
});
test('aggregate Base64 budget counts distinct retained sources and exact boundary',()=>{
 const size=PDF_FILE_LIMIT,encoded=4*Math.ceil(size/3);
 const project={screens:[screen('a','shared'),screen('b','shared')],pdfSources:{shared:{length:PDF_SOURCE_LIMIT-encoded},unused:{length:PDF_SOURCE_LIMIT}}};
 assert.doesNotThrow(()=>assertPDFImportBudget(project,size));
 project.pdfSources.shared.length++;
 assert.throws(()=>assertPDFImportBudget(project,size),/合計容量/);
 assert.throws(()=>assertPDFImportBudget(project,size,'a'),/合計容量/);
 project.screens.pop();
 assert.doesNotThrow(()=>assertPDFImportBudget(project,size,'a'));
 assert.equal(project.pdfSources.shared.length,PDF_SOURCE_LIMIT-encoded+1);
});
test('preview budget aborts at first overflowing page, exact limit accepted',()=>{
 const budget=createPDFPreviewBudget(10);
 assert.equal(budget.add('1234'),4);
 assert.equal(budget.add('567890'),10);
 assert.throws(()=>budget.add('x'),/変換後の背景/);
});

import {decodePDFSource} from '../src/pdf-binary.mjs';
test('large retained PDF decoding preserves all byte values and padding',()=>{
 const bytes=Buffer.alloc(262145);for(let i=0;i<bytes.length;i++)bytes[i]=i%256;
 assert.deepEqual(Buffer.from(decodePDFSource(bytes.toString('base64'))),bytes);
});
