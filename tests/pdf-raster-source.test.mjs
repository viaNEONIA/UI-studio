import test from 'node:test';
import assert from 'node:assert/strict';
import {PDFDocument,rgb} from 'pdf-lib';
import {createPDFEditJournal} from '../src/pdf-source-edit-journal.mjs';
import {inspectSimplePaths} from '../src/pdf-simple-path-edit.mjs';
import {encodePDFSource,decodePDFSource} from '../src/pdf-binary.mjs';
import {rasterEditHistory,resolveRasterPDFSource} from '../src/pdf-raster-source.mjs';
async function fixture(){
 const doc=await PDFDocument.create(),page=doc.addPage([300,200]);page.drawRectangle({x:20,y:30,width:40,height:50,color:rgb(1,0,0)});page.drawRectangle({x:100,y:30,width:40,height:50,color:rgb(0,0,1)});
 const bytes=await doc.save(),source=encodePDFSource(bytes),inspection=await inspectSimplePaths(bytes,1),journal=createPDFEditJournal({original:()=>bytes.slice()});let edited;
 await journal.append(bytes,{pageNumber:1,sourceHash:inspection.sourceHash,id:'path-0',action:'delete'},b=>edited=b);
 const sc={background:{visible:true,pdf:{sourceId:'a',pageNumber:1}}},project={pdfSources:{a:source},pdfEditHistories:{a:journal.serialize()},screens:[sc]};
 return {project,sc,source,edited};
}
test('raster source resolves saved cursor only in edited display mode, without changing note',async()=>{
 const {project,sc,source,edited}=await fixture(),before=structuredClone(project);
 assert.deepEqual(await resolveRasterPDFSource(project,sc),{source,edited:false});
 const result=await resolveRasterPDFSource(project,sc,{includeSourceEdits:true});assert.equal(result.edited,true);assert.deepEqual(decodePDFSource(result.source),edited);
 assert.equal((await inspectSimplePaths(decodePDFSource(result.source),1)).paths.length,1);assert.deepEqual(project,before);
 project.pdfEditHistories.a.cursor=0;assert.deepEqual(await resolveRasterPDFSource(project,sc,{includeSourceEdits:true}),{source,edited:false});
});
test('raster edited source uses matching verified preview and fails instead of falling back',async()=>{
 const {project,sc,source,edited}=await fixture();
 const result=await resolveRasterPDFSource(project,sc,{includeSourceEdits:true,resolveEdited:async request=>{assert.equal(request.source,source);assert.equal(request.saved,project.pdfEditHistories.a);assert.equal(request.pageNumber,1);return encodePDFSource(edited)}});assert.equal(result.edited,true);
 await assert.rejects(resolveRasterPDFSource(project,sc,{includeSourceEdits:true,resolveEdited:async()=>null}),/取得できません/);
 project.pdfEditHistories.a.entries[0].resultHash='0'.repeat(64);await assert.rejects(resolveRasterPDFSource(project,sc,{includeSourceEdits:true}),/一致/);
 assert.deepEqual(await resolveRasterPDFSource(project,sc),{source,edited:false});
 sc.background.visible=false;assert.equal(rasterEditHistory(project,sc,true),null);
});
