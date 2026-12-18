import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {createHash} from 'node:crypto';
import JSZip from 'jszip';
import {packageValidationKit} from '../scripts/package-validation-kit.mjs';

test('validation kit binds the tested note, fixture, HTML and metrics to file hashes and rejects failed tests',async()=>{
 const root=await mkdtemp(join(tmpdir(),'kaigi-validation-'));
 try{
  const input=join(root,'input'),dist=join(root,'dist'),docs=join(root,'docs'),output=join(root,'output');
  await Promise.all([input,dist,docs].map(path=>mkdir(path)));
  // Packaging only: the actual valid PDF and app are covered by the E2E test.
  const pdf=Buffer.alloc(26*1024*1024,32),note={pdfSources:{source:pdf.toString('base64')},screens:[1,2].map(pageNumber=>({elements:Array.from({length:250},(_,i)=>({id:i})),background:{pdf:{sourceId:'source',pageNumber}}}))};
  const report={completed:true,minutes:0,cycles:2,annotations:500,pdfMiB:26,pageErrors:[],networkRequests:[]};
  for(const [path,bytes]of [[join(input,'test-a1.pdf'),pdf],[join(input,'test-note.json'),JSON.stringify(note)],[join(input,'endurance-metrics.json'),JSON.stringify(report)],[join(dist,'index.html'),'HTML'],[join(dist,'THIRD_PARTY_NOTICES.txt'),'Notices'],[join(docs,'WINDOWS_VALIDATION.txt'),'Guide'],[join(docs,'WINDOWS_TEST_LOG.txt'),'Log']])await writeFile(path,bytes);
  const options={input,dist,docs,output,commit:'verified-test-commit'};
  const archive=await JSZip.loadAsync(await readFile(await packageValidationKit(options)));
  const manifest=JSON.parse(await archive.file('manifest.json').async('string'));
  assert.equal(manifest.commit,'verified-test-commit');assert.equal(manifest.annotations,500);
  for(const [name,meta]of Object.entries(manifest.files)){const bytes=await archive.file(name).async('nodebuffer');assert.equal(createHash('sha256').update(bytes).digest('hex'),meta.sha256);assert.equal(bytes.length,meta.bytes)}
  assert.match(await archive.file('SHA256SUMS.txt').async('string'),/manifest\.json/);
  await writeFile(join(input,'endurance-metrics.json'),JSON.stringify({...report,completed:false}));
  await assert.rejects(packageValidationKit(options),/did not pass/);
  await writeFile(join(input,'endurance-metrics.json'),JSON.stringify(report));pdf[0]=33;
  await writeFile(join(input,'test-a1.pdf'),pdf);
  await assert.rejects(packageValidationKit(options),/does not match/);
 }finally{await rm(root,{recursive:true,force:true})}
});
