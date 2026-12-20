import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {alignedFontkit} from '../src/pdf-fontkit.mjs';
import {PDFDocument,PDFName,PDFArray,PDFRawStream,PDFDict,PDFBool,PDFString,degrees,rgb,decodePDFRawStream,StandardFonts} from 'pdf-lib';
import {getDocument,AnnotationMode} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {inspectSimplePaths,editSimplePath} from '../src/pdf-simple-path-edit.mjs';
const name=PDFName.of,hash=b=>createHash('sha256').update(b).digest('hex');
const content='q\n0 0 1 rg\n20 20 80 80 re\nf\nQ\nq\n1 0 0 rg\n40 40 30 30 re\nf\nQ\nq\n0 0 0 RG\n2 w\n10 150 m\n110 150 l\nS\nQ\n';
async function fixture({raw=content,rotate=false,annotation=false,shared=true}={}){
 const doc=await PDFDocument.create(),p=doc.addPage([240,200]),other=doc.addPage([240,200]);
 const stream=doc.context.register(doc.context.flateStream(raw));p.node.set(name('Contents'),stream);
 other.node.set(name('Contents'),shared?stream:doc.context.register(doc.context.flateStream('q\n1 1 1 rg\n0 0 10 10 re\nf\nQ\n')));
 if(rotate){p.setCropBox(10,10,220,180);p.setRotation(degrees(90))}
 if(annotation){const annot=doc.context.register(doc.context.obj({Type:'Annot',Subtype:'Text',Rect:[5,5,15,15],Contents:PDFString.of('Test')}));p.node.addAnnot(annot)}
 return doc.save();
}
async function pixels(bytes,pageNumber){
 const task=getDocument({data:bytes.slice(),isEvalSupported:false,useSystemFonts:false,standardFontDataUrl:process.cwd()+'/node_modules/pdfjs-dist/standard_fonts/'});
 try{
  const doc=await task.promise,p=await doc.getPage(pageNumber),viewport=p.getViewport({scale:1});
  const {canvas,context}=doc.canvasFactory.create(viewport.width,viewport.height);
  await p.render({canvas,canvasContext:context,viewport,annotationMode:AnnotationMode.DISABLE}).promise;
  return {w:canvas.width,h:canvas.height,data:new Uint8Array(context.getImageData(0,0,canvas.width,canvas.height).data)};
 }finally{await task.destroy()}
}
function at(r,x,y){return Array.from(r.data.slice((y*r.w+x)*4,(y*r.w+x)*4+4))}
function unchangedOutside(a,b,regions){
 assert.equal(a.w,b.w);assert.equal(a.h,b.h);
 for(let y=0;y<a.h;y++)for(let x=0;x<a.w;x++){
  if(regions.some(([l,t,r,bot])=>x>=l&&x<r&&y>=t&&y<bot))continue;
  const i=(y*a.w+x)*4;for(let j=0;j<4;j++)assert.equal(a.data[i+j],b.data[i+j],x+','+y);
 }
}
async function edited(bytes,id,action,extra={}){
 const {sourceHash}=await inspectSimplePaths(bytes,1);
 return editSimplePath(bytes,{pageNumber:1,sourceHash,id,action,...extra});
}
test('delete truly removes PDF path, reveals underlying blue, preserves other pixels and shared page',async()=>{
 const source=await fixture(),original=hash(source),before=await pixels(source,1);
 const inspection=await inspectSimplePaths(source,1);assert.deepEqual(inspection.paths.map(p=>p.kind),['rectangle','rectangle','line']);
 const output=await edited(source,'path-1','delete'),after=await pixels(output,1);
 assert.deepEqual(at(before,55,145),[255,0,0,255]);assert.deepEqual(at(after,55,145),[0,0,255,255]);
 unchangedOutside(before,after,[[40,130,70,160]]);
 assert.equal(hash((await pixels(source,2)).data),hash((await pixels(output,2)).data));
 assert.equal(hash(source),original);
 assert.deepEqual((await inspectSimplePaths(output,1)).paths.map(p=>p.kind),['rectangle','line']);
 const out=await PDFDocument.load(output),p1=out.getPage(0),p2=out.getPage(1);
 assert.notEqual(p1.node.get(name('Contents')).toString(),p2.node.get(name('Contents')).toString());
 const stream=p1.node.Contents();assert.ok(stream instanceof PDFRawStream);
 const raw=new TextDecoder().decode(decodePDFRawStream(stream).decode());assert.equal(raw,content.replace('q\n1 0 0 rg\n40 40 30 30 re\nf\nQ',''));
});
test('move path by native PDF points and leave unaffected pixels and other page identical',async()=>{
 const source=await fixture(),before=await pixels(source,1);
 const output=await edited(source,'path-1','move',{dx:80,dy:0}),after=await pixels(output,1);
 assert.deepEqual(at(after,55,145),[0,0,255,255]);assert.deepEqual(at(after,135,145),[255,0,0,255]);
 unchangedOutside(before,after,[[40,130,70,160],[120,130,150,160]]);
 assert.equal(hash((await pixels(source,2)).data),hash((await pixels(output,2)).data));
 assert.deepEqual((await inspectSimplePaths(output,1)).paths[1].bounds,[120,40,150,70]);
});
test('page crop, rotation and previous annotations are retained; line move supports fractional displacement',async()=>{
 const source=await fixture({rotate:true,annotation:true}),output=await edited(source,'path-2','move',{dx:-.25,dy:10.125});
 const before=await PDFDocument.load(source),after=await PDFDocument.load(output),a=before.getPage(0),b=after.getPage(0);
 assert.deepEqual(b.getMediaBox(),a.getMediaBox());assert.deepEqual(b.getCropBox(),a.getCropBox());assert.equal(b.getRotation().angle,90);
 assert.equal(b.node.Annots().size(),a.node.Annots().size());
 const ref=b.node.Annots().get(0),dict=after.context.lookup(ref);
 assert.equal(dict.get(name('Subtype')).toString(),'/Text');assert.equal(dict.get(name('Contents')).toString(),'(Test)');
 assert.deepEqual((await inspectSimplePaths(output,1)).paths[2].bounds,[9.75,160.125,109.75,160.125]);
});
test('actual pdf-lib line and rectangle operators are supported; rotated text on selected page is rejected',async()=>{
 const doc=await PDFDocument.create(),p=doc.addPage([240,200]);
 p.drawLine({start:{x:10,y:20},end:{x:30,y:40},thickness:1,color:rgb(0,0,0)});
 p.drawRectangle({x:50,y:60,width:20,height:30,color:rgb(1,0,0)});
 const source=await doc.save();assert.deepEqual((await inspectSimplePaths(source,1)).paths.map(p=>p.bounds),[[10,20,30,40],[50,60,70,90]]);
 const textDoc=await PDFDocument.create(),textPage=textDoc.addPage([240,200]);textPage.drawLine({start:{x:10,y:20},end:{x:30,y:40}});textPage.drawText('text',{font:await textDoc.embedFont(StandardFonts.Helvetica),x:20,y:100,rotate:degrees(90)});await assert.rejects(inspectSimplePaths(await textDoc.save(),1),/対象外/);
});
test('reject unsupported operators, non-isolated paths, stale fingerprint, invalid moves and multi-stream pages',async()=>{
 for(const raw of ['10 10 m 20 20 l S','q 1 0 0 1 0 0 cm 0 0 m 1 1 l S Q Q','q 0 0 5 5 re W n Q','q 2 0 0 2 0 0 cm 0 0 5 5 re f Q','q /Im0 Do Q','q 0 0 m 1 1 l 2 3 l S Q','q 0 0 5 5 re f Q % comment','q 0 0 5 5 re f Q\nq BT ET Q','q 0 0 5 5 re f Q\nq 0 0 5 5 re Q']){
  await assert.rejects(inspectSimplePaths(await fixture({raw}),1),/対象外/,raw);
 }
 const source=await fixture(),{sourceHash}=await inspectSimplePaths(source,1);
 await assert.rejects(editSimplePath(source,{pageNumber:1,sourceHash:'wrong',id:'path-0',action:'delete'}),/原本が検査時と異なる/);
 await assert.rejects(edited(source,'path-0','move',{dx:1e-8}),/精度/);
 await assert.rejects(edited(source,'missing','delete'),/対象ID/);
 const doc=await PDFDocument.load(source),p=doc.getPage(0),ref=p.node.get(name('Contents'));p.node.set(name('Contents'),doc.context.obj([ref,ref]));
 await assert.rejects(inspectSimplePaths(await doc.save(),1),/複数コンテンツ/);
});
test('deleting the only path leaves an empty page rather than a replacement graphic',async()=>{
 const source=await fixture({raw:'q\n0 0 10 10 re\nf\nQ'});
 const output=await edited(source,'path-0','delete');assert.deepEqual((await inspectSimplePaths(output,1)).paths,[]);
 assert.deepEqual(at(await pixels(output,1),5,195),[255,255,255,255]);
});

test('rejects compressed expansion beyond the research budget, overlong token lists and form-bearing documents',async()=>{
 await assert.rejects(inspectSimplePaths(await fixture({raw:' '.repeat(4*1024*1024+1)}),1),/展開ストリーム容量/);
 await assert.rejects(inspectSimplePaths(await fixture({raw:'q '.repeat(100001)}),1),/描画命令数/);
 const doc=await PDFDocument.load(await fixture());doc.getForm().createTextField('field');
 await assert.rejects(inspectSimplePaths(await doc.save(),1),/フォーム・署名/);
});

const redPNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAABHNCSVQICAgIfAhkiAAAAAFzUkdCAK7OHOkAAAANSURBVAiZY/jPwPAfAAUAAf+rzjaJAAAAAElFTkSuQmCC';
async function imageFixture(){
 const doc=await PDFDocument.create(),page=doc.addPage([240,200]),second=doc.addPage([240,200]),img=await doc.embedPng(redPNG);
 page.drawRectangle({x:20,y:20,width:80,height:80,color:rgb(0,0,1)});
 page.drawImage(img,{x:40,y:40,width:30,height:30});
 page.drawImage(img,{x:130,y:40,width:20,height:20});
 second.drawImage(img,{x:20,y:20,width:40,height:40});
 return doc.save();
}
async function imageRefs(bytes){
 const doc=await PDFDocument.load(bytes),refs=doc.getPages().flatMap(page=>page.node.Resources().lookup(name('XObject'),PDFDict).values().map(r=>r.toString()));
 return {refs,hash:hash(doc.context.lookup(doc.getPage(0).node.Resources().lookup(name('XObject'),PDFDict).values()[0],PDFRawStream).getContents())};
}
test('image placement moves and deletes without modifying shared underlying image or other page',async()=>{
 const source=await imageFixture(),original=hash(source),before=await pixels(source,1);
 const initial=await inspectSimplePaths(source,1);
 assert.deepEqual(initial.paths.map(p=>[p.kind,p.bounds]),[['rectangle',[20,20,100,100]],['image',[40,40,70,70]],['image',[130,40,150,60]]]);
 const moved=await edited(source,'path-1','move',{dx:50,dy:0}),after=await pixels(moved,1);
 assert.deepEqual(at(before,55,145),[255,0,0,255]);assert.deepEqual(at(after,55,145),[0,0,255,255]);
 assert.deepEqual(at(after,105,145),[255,0,0,255]);assert.deepEqual(at(after,140,150),[255,0,0,255]);
 unchangedOutside(before,after,[[40,130,70,160],[90,130,120,160]]);
 assert.deepEqual((await inspectSimplePaths(moved,1)).paths[1].bounds,[90,40,120,70]);
 const removed=await edited(moved,'path-1','delete'),last=await pixels(removed,1);
 assert.deepEqual(at(last,105,145),[255,255,255,255]);assert.deepEqual(at(last,140,150),[255,0,0,255]);
 assert.deepEqual((await inspectSimplePaths(removed,1)).paths.map(p=>p.kind),['rectangle','image']);
 assert.equal(hash((await pixels(source,2)).data),hash((await pixels(removed,2)).data));assert.equal(hash(source),original);
 const origRefs=await imageRefs(source),outRefs=await imageRefs(removed);
 assert.equal(new Set(origRefs.refs).size,1);assert.deepEqual(outRefs,origRefs);
});
test('image transform composes prior scale with later translation; unsupported forms and masks fail closed',async()=>{
 const doc=await PDFDocument.load(await imageFixture()),page=doc.getPage(0),objects=page.node.Resources().lookup(name('XObject'),PDFDict),key=objects.keys()[0];
 page.node.set(name('Contents'),doc.context.register(doc.context.flateStream('q 20 0 0 30 0 0 cm 1 0 0 1 2 3 cm '+key.toString()+' Do Q')));
 const bytes=await doc.save(),r=await inspectSimplePaths(bytes,1);
 assert.deepEqual(r.paths[0].bounds,[40,90,60,120]);
 assert.deepEqual((await inspectSimplePaths(await edited(bytes,'path-0','move',{dx:5,dy:7}),1)).paths[0].bounds,[45,97,65,127]);
 const masked=await PDFDocument.load(bytes),maskPage=masked.getPage(0),maskImage=maskPage.node.Resources().lookup(name('XObject'),PDFDict).lookup(key,PDFRawStream);
 maskImage.dict.set(name('ImageMask'),PDFBool.True);
 await assert.rejects(inspectSimplePaths(await masked.save(),1),/画像マスク/);
 const f=await PDFDocument.create(),source=f.addPage([100,100]);source.drawRectangle({x:5,y:5,width:30,height:30});const target=f.addPage([200,200]),form=await f.embedPage(source);target.drawPage(form);
 await assert.rejects(inspectSimplePaths(await f.save(),2),/画像以外のXObject/);
 const rot=await PDFDocument.create(),rp=rot.addPage([200,200]),img=await rot.embedPng(redPNG);rp.drawImage(img,{x:20,y:20,width:30,height:40,rotate:degrees(90)});
 await assert.rejects(inspectSimplePaths(await rot.save(),1),/対象外/);
});

async function strings(bytes,pageNumber){
 const task=getDocument({data:Uint8Array.from(bytes),isEvalSupported:false,useSystemFonts:false,standardFontDataUrl:process.cwd()+'/node_modules/pdfjs-dist/standard_fonts/'});
 try{const doc=await task.promise,page=await doc.getPage(pageNumber);return (await page.getTextContent()).items.filter(i=>i.str).map(i=>({str:i.str,transform:i.transform}))}finally{await task.destroy()}
}
async function textFixture(){
 const doc=await PDFDocument.create(),p=doc.addPage([300,200]),other=doc.addPage([300,200]),font=await doc.embedFont(StandardFonts.Helvetica);
 p.drawRectangle({x:5,y:5,width:10,height:10});p.drawText('OLD 123',{x:30,y:70,size:12,font});p.drawText('Keep',{x:150,y:110,size:12,font});
 other.drawText('Shared font',{x:20,y:80,size:12,font});return doc.save();
}
test('standard ASCII text run replacement, movement and deletion preserve other text and source bytes',async()=>{
 const source=await textFixture(),original=hash(source),initial=await inspectSimplePaths(source,1);
 assert.deepEqual(initial.paths.map(p=>p.kind),['rectangle','text','text']);assert.equal(initial.paths[1].text,'OLD 123');
 const updated=await edited(source,'path-1','replaceText',{text:'NEW (456) / #'});
 const beforePixels=await pixels(source,1),updatedPixels=await pixels(updated,1);
 assert.notEqual(hash(beforePixels.data),hash(updatedPixels.data));unchangedOutside(beforePixels,updatedPixels,[[25,110,160,150]]);
 const texts=await strings(updated,1);assert.deepEqual(texts.map(t=>t.str),['NEW (456) / #','Keep']);
 assert.deepEqual(texts[0].transform,[12,0,0,12,30,70]);
 const moved=await edited(updated,'path-1','move',{dx:10,dy:20});
 const after=await strings(moved,1);assert.deepEqual(after[0].transform,[12,0,0,12,40,90]);assert.deepEqual(after[1],texts[1]);
 const removed=await edited(moved,'path-1','delete');assert.deepEqual((await strings(removed,1)).map(t=>t.str),['Keep']);
 assert.deepEqual(await strings(removed,2),await strings(source,2));assert.equal(hash(source),original);
 assert.deepEqual((await inspectSimplePaths(removed,1)).paths.map(p=>p.kind),['rectangle','text']);
});
test('text replacement refuses non-ASCII, empty, overlong and non-text targets; altered font encoding or metrics are refused',async()=>{
 const source=await textFixture();
 for(const text of ['日本語','', ' ', 'abc\n','A'.repeat(501)])await assert.rejects(edited(source,'path-1','replaceText',{text}),/ASCII/);
 await assert.rejects(edited(source,'path-0','replaceText',{text:'abc'}),/ASCII/);
 for(const [key,value] of [['Encoding',name('MacRomanEncoding')],['ToUnicode',name('Unexpected')],['BaseFont',name('UnknownFont')]]){
  const doc=await PDFDocument.load(source),fonts=doc.getPage(0).node.Resources().lookup(name('Font'),PDFDict),font=fonts.lookup(fonts.keys()[0],PDFDict);
  font.set(name(key),value);await assert.rejects(inspectSimplePaths(await doc.save(),1),/対象外/);
 }
});

async function japaneseFixture(){
 const doc=await PDFDocument.create(),page=doc.addPage([300,200]),other=doc.addPage([300,200]);doc.registerFontkit(alignedFontkit);
 const font=await doc.embedFont(gunzipSync(readFileSync(new URL('../assets/KaigiNoteSansJP.ttf.gz',import.meta.url))),{subset:true});
 page.drawText('照明 φ 確認',{x:20,y:100,size:12,font});page.drawText('確認',{x:160,y:130,size:12,font});
 other.drawText('変更確認',{x:20,y:100,size:12,font});return doc.save();
}
function cidInfo(doc){
 const fonts=doc.getPage(0).node.Resources().lookup(name('Font'),PDFDict),font=fonts.lookup(fonts.keys()[0],PDFDict);
 const cid=font.lookup(name('DescendantFonts'),PDFArray).lookup(0,PDFDict);
 return {font,cid,descriptor:cid.lookup(name('FontDescriptor'),PDFDict)};
}
async function fontHashes(bytes){
 const doc=await PDFDocument.load(bytes),{font,descriptor}=cidInfo(doc);
 return [hash(font.lookup(name('ToUnicode'),PDFRawStream).getContents()),hash(descriptor.lookup(name('FontFile2'),PDFRawStream).getContents())];
}
test('Japanese subset reuses existing glyph codes for replacement, movement and deletion, preserving font bytes',async()=>{
 const bytes=await japaneseFixture(),original=hash(bytes),initial=await inspectSimplePaths(bytes,1);
 assert.equal(initial.paths[0].text,'照明 φ 確認');assert.equal(initial.paths[0].textMode,'subset');
 assert.ok(initial.paths[0].availableCharacters.includes('変'));
 const revised=await edited(bytes,'path-0','replaceText',{text:'変更 φ 確認'}),extracted=await strings(revised,1);
 assert.deepEqual(extracted.map(x=>x.str),['変更 φ 確認','確認']);
 const before=await pixels(bytes,1),after=await pixels(revised,1);assert.notEqual(hash(before.data),hash(after.data));unchangedOutside(before,after,[[15,80,140,115]]);
 const moved=await edited(revised,'path-0','move',{dx:10,dy:20});assert.deepEqual((await strings(moved,1))[0].transform,[12,0,0,12,30,120]);
 const deleted=await edited(moved,'path-0','delete');assert.deepEqual((await strings(deleted,1)).map(t=>t.str),['確認']);
 assert.deepEqual(await strings(deleted,2),await strings(bytes,2));assert.deepEqual(await fontHashes(deleted),await fontHashes(bytes));assert.equal(hash(bytes),original);
 await assert.rejects(edited(bytes,'path-0','replaceText',{text:'未登録'}),/未収録/);
});
test('Japanese editing fails closed on ambiguous mapping, missing ToUnicode and nonidentity CID map',async()=>{
 const source=await japaneseFixture();
 for(const kind of ['duplicate','missing','map','width']){
  const doc=await PDFDocument.load(source),{font,cid}=cidInfo(doc);
  if(kind==='missing')font.delete(name('ToUnicode'));
  else if(kind==='map')cid.set(name('CIDToGIDMap'),name('Different'));
  else if(kind==='width')cid.delete(name('W'));
  else{
   const raw=new TextDecoder().decode(decodePDFRawStream(font.lookup(name('ToUnicode'),PDFRawStream)).decode());
   const altered=raw.replace('<0002> <660E>','<0002> <7167>');
   assert.notEqual(raw,altered);font.set(name('ToUnicode'),doc.context.register(doc.context.flateStream(altered)));
  }
  await assert.rejects(inspectSimplePaths(await doc.save(),1),/対象外/);
 }
});
