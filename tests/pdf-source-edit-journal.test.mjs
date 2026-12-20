import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {PDFDocument,rgb,StandardFonts} from 'pdf-lib';
import {inspectSimplePaths} from '../src/pdf-simple-path-edit.mjs';
import {createPDFEditJournal,validatePDFEditHistories} from '../src/pdf-source-edit-journal.mjs';
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
async function fixture(){
 const doc=await PDFDocument.create(),page=doc.addPage([300,200]);page.drawRectangle({x:20,y:30,width:40,height:50,color:rgb(1,0,0)});
 page.drawText('OLD',{x:100,y:100,size:12,font:await doc.embedFont(StandardFonts.Helvetica)});return doc.save();
}
async function harness(limit=20){
 const source=await fixture();let current=source,dirty=false;
 const journal=createPDFEditJournal({original:()=>source.slice(),limit});
 const install=async(bytes,modified)=>{await inspectSimplePaths(bytes,1);current=bytes;dirty=modified};
 async function command(id,action,extra={}){
  const {sourceHash}=await inspectSimplePaths(current,1);
  return {pageNumber:1,sourceHash,id,action,...extra};
 }
 return {source,journal,install,command,current:()=>current,dirty:()=>dirty,
  async append(id,action,extra){await journal.append(current,await command(id,action,extra),install)}};
}
test('real PDF operation journal undoes and redoes exact bytes, including original, without retaining PDF snapshots',async()=>{
 const h=await harness(),original=hash(h.source);
 await h.append('path-0','move',{dx:10,dy:-5});const one=hash(h.current());
 await h.append('path-1','replaceText',{text:'NEW'});const two=hash(h.current());
 await h.append('path-0','delete');const three=hash(h.current());
 assert.equal(h.journal.state().cursor,3);
 await h.journal.undo(h.install);assert.equal(hash(h.current()),two);
 await h.journal.undo(h.install);assert.equal(hash(h.current()),one);
 await h.journal.undo(h.install);assert.equal(hash(h.current()),original);assert.equal(h.dirty(),false);
 assert.equal(await h.journal.undo(h.install),false);
 await h.journal.redo(h.current(),h.install);assert.equal(hash(h.current()),one);
 await h.journal.redo(h.current(),h.install);assert.equal(hash(h.current()),two);
 await h.journal.redo(h.current(),h.install);assert.equal(hash(h.current()),three);
 assert.equal(hash(h.source),original);assert.equal(h.dirty(),true);
});
test('new edit after undo discards redo; limit refuses further changes; reset clears history',async()=>{
 const h=await harness(2);await h.append('path-0','move',{dx:10});await h.append('path-1','replaceText',{text:'NEW'});
 const before=hash(h.current());await assert.rejects(h.append('path-0','delete'),/履歴上限/);assert.equal(hash(h.current()),before);
 await h.journal.undo(h.install);await h.append('path-1','replaceText',{text:'OTHER'});
 assert.equal(h.journal.state().canRedo,false);assert.equal((await inspectSimplePaths(h.current(),1)).paths[1].text,'OTHER');
 await h.journal.undo(h.install);await h.journal.undo(h.install);assert.equal(h.journal.state().canRedo,true);
 await h.journal.reset(h.install);assert.deepEqual(h.journal.state(),{cursor:0,length:0,limit:2,canUndo:false,canRedo:false});
 assert.equal(hash(h.current()),hash(h.source));
});
test('failed inspection or preview does not move the journal cursor and failed edits keep redo',async()=>{
 const h=await harness();await h.append('path-0','move',{dx:20});await h.journal.undo(h.install);
 const before=hash(h.current()),state=h.journal.state(),fail=async()=>{throw Error('preview failed')};
 await assert.rejects(h.journal.redo(h.current(),fail),/preview failed/);
 assert.deepEqual(h.journal.state(),state);assert.equal(hash(h.current()),before);
 await assert.rejects(h.journal.append(h.current(),await h.command('path-1','replaceText',{text:'日本語'}),h.install),/ASCII/);
 assert.deepEqual(h.journal.state(),state);
 await h.journal.redo(h.current(),h.install);const current=hash(h.current()),next=h.journal.state();
 await assert.rejects(h.journal.undo(fail),/preview failed/);assert.equal(hash(h.current()),current);assert.deepEqual(h.journal.state(),next);
 await assert.rejects(h.journal.reset(fail),/preview failed/);assert.deepEqual(h.journal.state(),next);
});

test('replay divergence is detected before installing or changing the cursor',async()=>{
 const source=Uint8Array.of(1),originalHash=hash(source);let current=source,diverge=false;
 const journal=createPDFEditJournal({original:()=>source.slice(),edit:async()=>diverge?Uint8Array.of(3):Uint8Array.of(2)});
 const install=async bytes=>{current=bytes};
 await journal.append(current,{pageNumber:1,sourceHash:originalHash,id:'path-0',action:'delete'},install);
 await journal.undo(install);diverge=true;
 await assert.rejects(journal.redo(current,install),/再現結果が一致しません/);
 assert.deepEqual([...current],[1]);assert.equal(journal.state().cursor,0);assert.equal(journal.state().canRedo,true);
});

test('persisted history reconstructs exact PDF and redo branch after JSON round trip',async()=>{
 const h=await harness();await h.append('path-0','move',{dx:10});const one=hash(h.current());await h.append('path-1','replaceText',{text:'NEW'});const two=hash(h.current());await h.journal.undo(h.install);
 const saved=JSON.parse(JSON.stringify(h.journal.serialize()));assert.equal(saved.originalHash,hash(h.source));assert.equal(saved.cursor,1);
 assert.ok(JSON.stringify(saved).length<1500);
 let current;const restored=createPDFEditJournal({original:()=>h.source.slice()});const install=async bytes=>{current=bytes};
 await restored.restore(saved,install);assert.equal(hash(current),one);assert.deepEqual(restored.serialize(),saved);
 await restored.redo(current,install);assert.equal(hash(current),two);
 await restored.undo(install);await restored.undo(install);assert.equal(hash(current),hash(h.source));
 await restored.reset(install);assert.equal(restored.serialize(),null);
});
test('restore rejects wrong original, malformed cursor, corrupted redo and failed preview atomically',async()=>{
 const h=await harness();await h.append('path-0','move',{dx:10});await h.append('path-1','replaceText',{text:'NEW'});await h.journal.undo(h.install);
 const saved=h.journal.serialize(),before=hash(h.current());let installs=0;
 for(const mutate of [
  s=>s.cursor=99,s=>s.version=2,s=>s.entries[0].sourceHash='0'.repeat(64),
  s=>s.entries[1].resultHash='0'.repeat(64),s=>s.entries[1].text='OTHER',
  s=>{s.originalHash='0'.repeat(64);s.entries[0].sourceHash=s.originalHash}
 ]){
  const bad=structuredClone(saved);mutate(bad);
  await assert.rejects(h.journal.restore(bad,async()=>{installs++}));
  assert.deepEqual(h.journal.serialize(),saved);assert.equal(hash(h.current()),before);
 }
 assert.equal(installs,0);
 await assert.rejects(h.journal.restore(saved,async()=>{throw Error('preview failed')}),/preview failed/);
 assert.deepEqual(h.journal.serialize(),saved);
});
test('project history validates references, format and size without requiring histories in old notes',async()=>{
 const h=await harness();await h.append('path-0','delete');
 const project={screens:[{background:{pdf:{sourceId:'a'}}}],pdfSources:{a:'original'}};
 assert.doesNotThrow(()=>validatePDFEditHistories(project));
 project.pdfEditHistories={a:h.journal.serialize()};validatePDFEditHistories(project);
 const missing=structuredClone(project);missing.screens=[];assert.throws(()=>validatePDFEditHistories(missing),/原本参照/);
 const tooMany=structuredClone(project);tooMany.pdfEditHistories.a.entries=Array(21).fill(tooMany.pdfEditHistories.a.entries[0]);assert.throws(()=>validatePDFEditHistories(tooMany),/形式/);
 const extra=structuredClone(project);extra.pdfEditHistories.a.entries[0].pdf='payload';assert.throws(()=>validatePDFEditHistories(extra),/連鎖/);
});
