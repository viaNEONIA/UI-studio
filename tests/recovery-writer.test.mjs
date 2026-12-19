import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const window={};
vm.runInNewContext(readFileSync(new URL('../src/editor/recovery-storage.js',import.meta.url),'utf8'),{window});
const {createLatestWriter}=window.KaigiNoteRecovery;
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
 let value='initial',serializations=0,id=0;const timers=new Map(),writes=[],states=[];
 const writer=createLatestWriter({
  snapshot:()=>{serializations++;return value},write:data=>new Promise((resolve,reject)=>writes.push({data,resolve,reject})),
  notify:(state,error)=>states.push([state,error?.message]),
  setTimer:fn=>{timers.set(++id,fn);return id},clearTimer:key=>timers.delete(key)
 });
 return {writer,writes,states,edit:v=>{value=v;writer.mark()},timer:()=>{const callbacks=[...timers.values()];timers.clear();callbacks.forEach(fn=>fn())},count:()=>serializations};
}
test('in-flight recovery coalesces edited revisions without serializing waiting snapshots',async()=>{
 const f=fixture();f.edit('A');f.timer();f.edit('B');f.timer();f.edit('C');f.timer();
 assert.equal(f.count(),1);assert.deepEqual(f.writes.map(w=>w.data),['A']);
 const flushed=f.writer.flush();f.writes[0].resolve();await tick();
 assert.deepEqual(f.writes.map(w=>w.data),['A','C']);assert.equal(f.states.at(-1)[0],'pending');
 f.writes[1].resolve();assert.equal(await flushed,true);assert.equal(f.states.at(-1)[0],'saved');
 assert.equal(await f.writer.flush(),true);assert.equal(f.count(),2);
});
test('flush joins the active revision; newer edits stay pending until saved',async()=>{
 const f=fixture();f.edit('A');const first=f.writer.flush(),same=f.writer.flush();
 f.edit('B');f.writes[0].resolve();assert.equal(await first,true);assert.equal(await same,true);
 assert.equal(f.writes.length,1);assert.equal(f.states.at(-1)[0],'pending');
 f.timer();const second=f.writer.flush();f.writes[1].resolve();assert.equal(await second,true);assert.equal(f.states.at(-1)[0],'saved');
});
test('old failure does not overwrite newer status; current failure is retryable',async()=>{
 const f=fixture();f.edit('A');const old=f.writer.flush();f.edit('B');const latest=f.writer.flush();
 f.writes[0].reject(Error('old quota'));assert.equal(await old,false);await tick();
 assert.equal(f.states.at(-1)[0],'pending');f.writes[1].reject(Error('quota'));assert.equal(await latest,false);
 assert.deepEqual(f.states.at(-1),['failed','quota']);const retry=f.writer.flush();f.writes[2].resolve();
 assert.equal(await retry,true);assert.equal(f.states.at(-1)[0],'saved');
});
test('force flush writes a fresh current snapshot and a clean lifecycle flush does not duplicate it',async()=>{
 const f=fixture();assert.equal(await f.writer.flush(),true);assert.equal(f.count(),0);
 const forced=f.writer.flush({force:true});assert.equal(f.count(),1);const hidden=f.writer.flush();
 f.writes[0].resolve();assert.equal(await forced,true);assert.equal(await hidden,true);
 f.timer();assert.equal(f.count(),1);assert.equal(await f.writer.flush(),true);
});
