import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const json=async path=>JSON.parse(await readFile(new URL(path,import.meta.url),'utf8'));
test('retired HTML/AI features do not require runtime dependencies; fixture generator is dev-only',async()=>{
 const pkg=await json('../package.json'),lock=await json('../package-lock.json');
 assert.deepEqual(lock.packages[''].dependencies,pkg.dependencies);
 assert.deepEqual(lock.packages[''].devDependencies,pkg.devDependencies);
 for(const name of ['ajv','dompurify','jspdf'])assert.equal(pkg.dependencies[name],undefined);
 assert.equal(lock.packages['node_modules/ajv'],undefined);
 assert.ok(pkg.devDependencies.jspdf);
 assert.equal(lock.packages['node_modules/jspdf'].dev,true);
 for(const [path,info]of Object.entries(lock.packages))if(/(?:^|\/)node_modules\/dompurify$/.test(path))assert.equal(info.dev,true,path);
});
