import test from 'node:test';
import assert from 'node:assert/strict';
import {PDFDocument,StandardFonts,PDFName,PDFDict} from 'pdf-lib';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {gunzipSync} from 'node:zlib';
import {readFileSync} from 'node:fs';
import {createPDFEditJournal} from '../src/pdf-source-edit-journal.mjs';
import {inspectSimplePaths} from '../src/pdf-simple-path-edit.mjs';
import {composeVectorPDF} from '../src/pdf-vector-core.mjs';

const fontBytes=gunzipSync(readFileSync('assets/KaigiNoteSansJP.ttf.gz'));
async function fixture(labels){
 const doc=await PDFDocument.create(),font=await doc.embedFont(StandardFonts.Helvetica);
 for(const label of labels)doc.addPage([300,200]).drawText(label,{x:20,y:100,size:16,font});
 return doc.save();
}
async function setup(){
 const original=await fixture(['OLD','OTHER']),untouched=await fixture(['SEPARATE']);
 let current=original;const journal=createPDFEditJournal({original:()=>original.slice()}),install=bytes=>{current=bytes};
 for(const text of ['NEW','REDO']){
  const {sourceHash}=await inspectSimplePaths(current,1);
  await journal.append(current,{pageNumber:1,sourceHash,id:'path-0',action:'replaceText',text},install);
 }
 await journal.undo(install);
 const noteText={id:'memo',name:'memo',type:'text',x:30,y:150,w:150,h:30,font:16,text:'NOTE',bg:'transparent',color:'#000000',radius:0};
 const screen=(id,sourceId,pageNumber,elements=[])=>({id,name:id,elements,canvasWidth:400,canvasHeight:267,background:{x:0,y:0,w:400,h:267,visible:true,opacity:1,pdf:{sourceId,pageNumber,pageWidth:300,pageHeight:200}}});
 const project={width:400,height:267,pdfSources:{a:Buffer.from(original).toString('base64'),b:Buffer.from(untouched).toString('base64')},pdfEditHistories:{a:journal.serialize()},screens:[screen('first','a',1,[noteText]),screen('second','a',2),screen('copy','a',1),screen('separate','b',1)]};
 const prepared=project.screens.map(s=>({elements:s.elements.map(e=>({...e,textRuns:[{text:e.text,x:e.x,baseline:e.y+20,size:16,color:[0,0,0,1]}]}))}));
 return {project,prepared,journal,install};
}
async function textPages(bytes){
 const task=getDocument({data:Uint8Array.from(bytes),standardFontDataUrl:process.cwd()+'/node_modules/pdfjs-dist/standard_fonts/'});
 try{const doc=await task.promise,out=[];for(let i=1;i<=doc.numPages;i++){const page=await doc.getPage(i);out.push((await page.getTextContent()).items.map(i=>i.str).join(' '))}return out}finally{await task.destroy()}
}
test('explicit edited PDF export composes saved cursor, shared sources, other pages and note vector text without modifying note',async()=>{
 const {project,prepared}=await setup(),before=structuredClone(project);
 const normal=await composeVectorPDF(project,prepared,{fontBytes}),edited=await composeVectorPDF(project,prepared,{fontBytes,includeSourceEdits:true});
 assert.equal(normal.editedSources,0);assert.equal(edited.editedSources,1);
 const a=await textPages(normal.bytes),b=await textPages(edited.bytes);
 assert.match(a[0],/OLD/);assert.match(a[0],/NOTE/);
 assert.match(b[0],/NEW/);assert.match(b[0],/NOTE/);assert.doesNotMatch(b[0],/OLD|REDO/);
 assert.equal(b[1],'OTHER');assert.equal(b[2],'NEW');assert.equal(b[3],'SEPARATE');
 assert.doesNotMatch(Buffer.from(edited.bytes).toString('latin1'),/\/Subtype \/Image/);
 assert.deepEqual(project,before);
});
test('edited PDF export retains native FreeText annotation and respects cursor zero',async()=>{
 const {project,prepared,journal,install}=await setup();
 const editable=await composeVectorPDF(project,prepared,{fontBytes,mode:'editable',includeSourceEdits:true});
 const doc=await PDFDocument.load(editable.bytes),annots=doc.getPage(0).node.Annots().asArray().map(r=>doc.context.lookup(r,PDFDict));
 assert.equal(editable.editableAnnotations,1);
 assert.equal(annots[0].lookup(PDFName.of('Contents')).decodeText(),'NOTE');
 assert.match((await textPages(editable.bytes))[0],/NEW/);
 await journal.undo(install);project.pdfEditHistories.a=journal.serialize();
 const original=await composeVectorPDF(project,prepared,{fontBytes,includeSourceEdits:true});
 assert.equal(original.editedSources,0);assert.match((await textPages(original.bytes))[0],/OLD/);
});
test('edited export refuses corrupted redo or original mismatch; ordinary output remains available',async()=>{
 const {project,prepared}=await setup();
 for(const mutate of [p=>p.pdfEditHistories.a.entries[1].resultHash='0'.repeat(64),p=>p.pdfSources.a=p.pdfSources.b]){
  const bad=structuredClone(project);mutate(bad);const before=structuredClone(bad);
  await assert.rejects(composeVectorPDF(bad,prepared,{fontBytes,includeSourceEdits:true}),/一致|異なる/);
  assert.deepEqual(bad,before);
 }
 const bad=structuredClone(project);bad.pdfEditHistories.a.entries[1].resultHash='0'.repeat(64);
 const normal=await composeVectorPDF(bad,prepared,{fontBytes});assert.match((await textPages(normal.bytes))[0],/OLD/);
});
