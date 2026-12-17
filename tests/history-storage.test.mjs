import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const window={};
vm.runInNewContext(readFileSync(new URL('../src/editor/history-storage.js',import.meta.url),'utf8'),{window});
const {capture,restore,trim}=window.KaigiNoteHistory;
const large='a'.repeat(65536),other='b'.repeat(65536);
const plain=value=>JSON.parse(JSON.stringify(value));
test('history round trips shared data, private token text and nested project JSON',()=>{
 const p={pdfSources:{a:large},screens:[{background:{src:large},elements:[{text:'\u0000KNH:a0'},{text:'\u0000KNH:shello'}]}],extra:null};
 const entry=capture(p);
 assert.equal(entry.assets.length,1);
 assert.ok(entry.json.length<500);
 assert.deepEqual(plain(restore(entry)),p);
 const restored=restore(entry);restored.screens[0].elements[0].text='changed';
 assert.deepEqual(plain(restore(entry)),p);
});
test('history retains 80 entries sharing the same large immutable data',()=>{
 const stack=Array.from({length:100},(_,i)=>capture({source:large,text:String(i)}));
 const stats=trim(stack,{metadataLimit:100000,assetLimit:65536});
 assert.equal(stack.length,80);assert.equal(restore(stack[0]).text,'20');
 assert.equal(stats.uniqueAssetChars,65536);
 assert.ok(stats.metadataChars<10000);
});
test('history evicts oldest distinct assets and retains one oversized snapshot',()=>{
 const stack=[capture({source:large}),capture({source:other}),capture({source:other})];
 const stats=trim(stack,{metadataLimit:10000,assetLimit:65536});
 assert.equal(stack.length,2);assert.equal(stats.uniqueAssetChars,65536);
 assert.equal(restore(stack[0]).source,other);
 const oversize=[capture({source:large})];
 assert.equal(trim(oversize,{metadataLimit:1,assetLimit:1}).entries,1);
});
test('metadata limit still bounds history independently of shared payloads',()=>{
 const stack=Array.from({length:10},(_,i)=>capture({source:large,text:'x'.repeat(1000)+i}));
 trim(stack,{metadataLimit:2500,assetLimit:65536});
 assert.equal(stack.length,2);
 assert.equal(restore(stack[0]).text.at(-1),'8');
});
