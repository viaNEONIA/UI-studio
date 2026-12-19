import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {encodeBase64Chunks,decodeBase64Chunks,encodePDFSource,decodePDFSource} from '../src/pdf-binary.mjs';
const chunk=48*1024;
const hash=bytes=>createHash('sha256').update(bytes).digest('hex');
function sample(size){
 const bytes=new Uint8Array(size);
 for(let i=0;i<size;i++)bytes[i]=(i*131+(i>>>8))&255;
 return bytes;
}
test('native and chunked PDF Base64 preserve bytes, padding and chunk boundaries',()=>{
 for(const size of [0,1,2,3,chunk-2,chunk-1,chunk,chunk+1,chunk+2,chunk*2,chunk*2+1]){
  const bytes=sample(size),expected=Buffer.from(bytes).toString('base64');
  assert.equal(encodePDFSource(bytes),expected);
  assert.equal(encodeBase64Chunks(bytes),expected);
  assert.deepEqual(decodePDFSource(expected),bytes);
  assert.deepEqual(decodeBase64Chunks(expected),bytes);
 }
});
test('fallback accepts ASCII whitespace and optional padding and rejects malformed Base64',()=>{
 const bytes=sample(chunk+2),encoded=encodeBase64Chunks(bytes);
 const spaced=encoded.slice(0,16)+' \t\r\n\f'+encoded.slice(16);
 assert.deepEqual(decodeBase64Chunks(spaced),bytes);
 assert.deepEqual(decodeBase64Chunks(encoded.replace(/=+$/,'')),bytes);
 for(const invalid of ['A','A===','AAAA!','AA=A','AAAA=','AA==AAAA','A'.repeat(65532)+'AA==AAAA','AAAA\v']){
  assert.throws(()=>decodeBase64Chunks(invalid));
  assert.throws(()=>decodePDFSource(invalid));
 }
});
test('26 MiB fallback conversion bounds intermediate binary strings and preserves SHA-256',t=>{
 const bytes=sample(26*1024*1024+1),expected=Buffer.from(bytes).toString('base64');
 let maxEncode=0,maxDecode=0;
 const originalBtoa=globalThis.btoa,originalAtob=globalThis.atob;
 t.mock.method(globalThis,'btoa',value=>{maxEncode=Math.max(maxEncode,value.length);return originalBtoa(value)});
 t.mock.method(globalThis,'atob',value=>{maxDecode=Math.max(maxDecode,value.length);return originalAtob(value)});
 // Force the production wrappers down the old-browser path.
 for(const [target,key] of [[Uint8Array.prototype,'toBase64'],[Uint8Array,'fromBase64']]){
  const descriptor=Object.getOwnPropertyDescriptor(target,key);
  Object.defineProperty(target,key,{value:undefined,configurable:true,writable:true});
  t.after(()=>descriptor?Object.defineProperty(target,key,descriptor):delete target[key]);
 }
 const encoded=encodePDFSource(bytes);
 assert.equal(encoded,expected);
 assert.equal(hash(decodePDFSource(encoded)),hash(bytes));
 assert.equal(maxEncode,chunk);
 assert.equal(maxDecode,65536);
});
