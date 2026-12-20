import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const json=async path=>JSON.parse(await readFile(new URL(path,import.meta.url),'utf8'));
test('retired HTML/AI/PPTX features do not require runtime dependencies; fixture generator is dev-only',async()=>{
 const pkg=await json('../package.json'),lock=await json('../package-lock.json');
 assert.deepEqual(lock.packages[''].dependencies,pkg.dependencies);
 assert.deepEqual(lock.packages[''].devDependencies,pkg.devDependencies);
 for(const name of ['ajv','dompurify','jspdf','pptxgenjs'])assert.equal(pkg.dependencies[name],undefined);
 assert.equal(lock.packages['node_modules/ajv'],undefined);
 assert.equal(lock.packages['node_modules/pptxgenjs'],undefined);
 assert.ok(pkg.devDependencies.jspdf);
 assert.equal(lock.packages['node_modules/jspdf'].dev,true);
 for(const [path,info]of Object.entries(lock.packages))if(/(?:^|\/)node_modules\/dompurify$/.test(path))assert.equal(info.dev,true,path);
});

test('retired PPTX export has no UI entry or runtime API',async()=>{
 const html=await readFile(new URL('../index.html',import.meta.url),'utf8'),tools=await readFile(new URL('../src/meeting-tools.mjs',import.meta.url),'utf8');
 assert.doesNotMatch(html,/exportPptx|PPTX出力|exportPPTX/);assert.doesNotMatch(tools,/exportPPTX|pptxgenjs/i);
});
