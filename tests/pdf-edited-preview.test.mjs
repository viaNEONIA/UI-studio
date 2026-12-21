import test from 'node:test';
import assert from 'node:assert/strict';
import {createEditedPreviewCache} from '../src/pdf-edited-preview.mjs';
const deferred=()=>{let resolve;const promise=new Promise(r=>resolve=r);return {promise,resolve}};
const request=(pageNumber=1,cursor=1,source='a')=>({source,saved:{cursor},pageNumber});
test('edited page preview caches a single source, history and page combination',async()=>{
 let calls=0;const cache=createEditedPreviewCache(async({pageNumber})=>{calls++;return pageNumber});
 const a=cache.request(request());assert.equal(cache.request(request()),a);assert.equal(await a.promise,1);assert.equal(calls,1);
 const b=cache.request(request(2));assert.notEqual(b,a);assert.equal(await b.promise,2);
 assert.equal(cache.isCurrent(a),false);assert.equal(await cache.request(request(2,2)).promise,2);
 assert.equal(await cache.request(request(2,2,'other')).promise,2);assert.equal(calls,4);
});
test('obsolete in-flight previews and superseded queued pages never publish',async()=>{
 const gate=deferred(),calls=[];const cache=createEditedPreviewCache(async({pageNumber,isCurrent})=>{calls.push(pageNumber);if(pageNumber===1){await gate.promise;assert.equal(isCurrent(),false)}return pageNumber});
 const a=cache.request(request(1));await Promise.resolve();
 const b=cache.request(request(2)),c=cache.request(request(3));gate.resolve();
 assert.equal(await a.promise,null);assert.equal(await b.promise,null);assert.equal(await c.promise,3);assert.deepEqual(calls,[1,3]);
 cache.clear();assert.equal(cache.isCurrent(c),false);
});
test('failed render is not reused after clearing and later requests still run',async()=>{
 let fail=true;const cache=createEditedPreviewCache(async()=>{if(fail)throw Error('invalid PDF');return 'preview'});
 const a=cache.request(request());await assert.rejects(a.promise,/invalid PDF/);assert.equal(cache.request(request()),a);
 cache.clear();fail=false;assert.equal(await cache.request(request()).promise,'preview');
});
