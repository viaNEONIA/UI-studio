import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {PDFDocument,StandardFonts,degrees,rgb} from 'pdf-lib';
import {getDocument,OPS,AnnotationMode} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {inspectPDFPage,hitPDFCandidates} from '../src/pdf-source-inspection.mjs';
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
async function fixture(rotation=0){
 const doc=await PDFDocument.create(),p=doc.addPage([300,200]);p.setCropBox(10,10,280,180);p.setRotation(degrees(rotation));
 p.drawLine({start:{x:30,y:20},end:{x:50,y:40},thickness:1,color:rgb(0,0,0)});
 p.drawRectangle({x:50,y:60,width:20,height:30,color:rgb(1,0,0)});
 p.drawText('Hello',{x:20,y:100,size:12,font:await doc.embedFont(StandardFonts.Helvetica)});
 const image=await doc.embedPng(png);p.drawImage(image,{x:100,y:20,width:30,height:40});
 const scan=doc.addPage([300,200]);scan.drawImage(image,{x:0,y:0,width:300,height:200});
 return doc.save();
}
async function check(bytes,fn){
 const before=hash(bytes),task=getDocument({data:bytes.slice(),standardFontDataUrl:process.cwd()+'/node_modules/pdfjs-dist/standard_fonts/',useSystemFonts:false,isEvalSupported:false});
 try{const doc=await task.promise;await fn(doc);assert.equal(hash(bytes),before)}finally{await task.destroy()}
}
const inspect=(page,options={})=>inspectPDFPage(page,{ops:OPS,annotationMode:AnnotationMode.DISABLE,...options});
const sameBox=(a,b)=>a.forEach((n,i)=>assert.ok(Math.abs(n-b[i])<.001,JSON.stringify({a,b})));
test('real PDF display list finds paths, extracted text and image in cropped rotated viewport',async()=>{
 for(const angle of [0,90,180,270])await check(await fixture(angle),async doc=>{
  const page=await doc.getPage(1),r=await inspect(page);
  assert.equal(r.width,angle%180?180:280);assert.equal(r.height,angle%180?280:180);
  assert.deepEqual(r.candidates.map(c=>c.kind),['path','path','image','text']);
  const point=(x,y)=>({0:[x-10,190-y],90:[y-10,x-10],180:[290-x,y-10],270:[190-y,290-x]})[angle];
  const box=([a,b,c,d])=>{const [x1,y1]=point(a,b),[x2,y2]=point(c,d);return [Math.min(x1,x2),Math.min(y1,y2),Math.max(x1,x2),Math.max(y1,y2)]};
  sameBox(r.candidates[0].bounds,box([30,20,50,40]));sameBox(r.candidates[1].bounds,box([50,60,70,90]));sameBox(r.candidates[2].bounds,box([100,20,130,60]));
  const text=r.candidates[3];assert.equal(text.text,'Hello');const center=[(text.bounds[0]+text.bounds[2])/2,(text.bounds[1]+text.bounds[3])/2];
  assert.ok(hitPDFCandidates(r,...center).includes(text));assert.ok(hitPDFCandidates(r,...point(20,100)).includes(text));
  assert.ok(r.candidates.every(c=>c.readOnly&&c.approximate));assert.equal(r.truncated,false);
 });
});
test('image-only scanned page is an image candidate, never invented OCR or vector paths',async()=>{
 await check(await fixture(),async doc=>{
  const r=await inspect(await doc.getPage(2));assert.deepEqual(r.candidates.map(c=>c.kind),['image']);sameBox(r.candidates[0].bounds,[0,0,300,200]);
 });
});
test('nested shared form graphics are deliberately not presented as standalone paths',async()=>{
 const source=await PDFDocument.create(),p=source.addPage([100,100]);p.drawRectangle({x:10,y:10,width:30,height:40});
 const doc=await PDFDocument.create(),page=doc.addPage([300,200]),embedded=await doc.embedPage(p);
 page.drawPage(embedded,{x:10,y:10});page.drawPage(embedded,{x:150,y:10});
 page.drawRectangle({x:100,y:120,width:20,height:20});
 await check(await doc.save(),async pdf=>{
  const r=await inspect(await pdf.getPage(1));assert.ok(r.warnings.includes('nested-content'));assert.deepEqual(r.candidates.map(c=>c.kind),['path']);sameBox(r.candidates[0].bounds,[100,60,120,80]);
 });
});
test('candidate and operator limits are explicit, hit test returns overlaps and rejects off-page coordinates',async()=>{
 await check(await fixture(),async doc=>{
  const page=await doc.getPage(1),r=await inspect(page,{maxCandidates:1});assert.equal(r.candidates.length,1);assert.equal(r.truncated,true);assert.ok(r.warnings.includes('candidate-limit'));
  const limited=await inspect(page,{maxOperators:1});assert.equal(limited.truncated,true);assert.deepEqual(limited.candidates,[]);assert.ok(limited.warnings.includes('operator-limit'));
 });
 const r={width:100,height:100,candidates:[{id:'a',bounds:[10,10,30,30]},{id:'b',bounds:[20,20,40,40]}]};
 assert.deepEqual(hitPDFCandidates(r,25,25).map(c=>c.id),['a','b']);assert.deepEqual(hitPDFCandidates(r,-1,25),[]);assert.deepEqual(hitPDFCandidates(r,25,25,-1),[]);
});
