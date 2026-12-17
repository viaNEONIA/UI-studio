import {test,expect} from '@playwright/test';
import {PDFDocument} from 'pdf-lib';
import {readFile,writeFile,rm} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {clickToolbar,expandEditorPanels,placePendingObject} from './editor-panels.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
async function syntheticPDF(path){
 const doc=await PDFDocument.create(),page=doc.addPage([480,360]);
 page.drawLine({start:{x:20,y:20},end:{x:300,y:250},thickness:1});
 const pdf=Buffer.from(await doc.save({useObjectStreams:false})),at=pdf.lastIndexOf(Buffer.from('startxref'));
 // 26 MiB raw => over the old 32 Mi-character per-history-stack limit in Base64.
 const padded=Buffer.alloc(26*1024*1024,32),end=padded.length-(pdf.length-at);
 pdf.copy(padded,0,0,at);padded[at]=37;padded[end-1]=10;pdf.copy(padded,end,at);
 await writeFile(path,padded);return sha(padded);
}
async function save(page){
 const pending=page.waitForEvent('download');await clickToolbar(page.locator('#saveJson'));
 return JSON.parse(await readFile(await(await pending).path(),'utf8'));
}
test('large PDF retains twenty edit undo/redo steps and original bytes',async({page},info)=>{
 test.setTimeout(180000);
 const fixture=info.outputPath('large-history.pdf'),metrics=[];
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Performance.enable');
 async function measure(stage){
  await cdp.send('HeapProfiler.collectGarbage');
  const {metrics:values}=await cdp.send('Performance.getMetrics');
  const fields=Object.fromEntries(values.filter(m=>['JSHeapUsedSize','JSHeapTotalSize','Nodes','Documents'].includes(m.name)).map(m=>[m.name,m.value]));
  metrics.push({stage,...fields});
 }
 try{
  const hash=await syntheticPDF(fixture);
  await page.goto('/');await expandEditorPanels(page);
  await page.locator('#documentFile').setInputFiles(fixture);
  await expect(page.locator('#meetingStatus')).toContainText('1ページを取り込みました',{timeout:90000});
  await page.locator('#components button').filter({hasText:'テキスト'}).first().click();
  await placePendingObject(page);
  const text=page.locator('#pText'),object=page.locator('#device > .element');
  await expect(object).toHaveCount(1);
  await text.fill('初期注記');await text.blur();
  await measure('before');
  const started=performance.now();
  for(let i=1;i<=20;i++){
   await text.fill('履歴試験 '+i);await text.blur();
   if(i===10)await measure('after-10-edits');
  }
  await expect(object).toContainText('履歴試験 20');
  await measure('after-20-edits');
  for(let i=19;i>=0;i--){
   await page.locator('#undo').click();
   await expect(object).toContainText(i?'履歴試験 '+i:'初期注記');
  }
  await measure('after-20-undos');
  for(let i=1;i<=20;i++){
   await page.locator('#redo').click();
   await expect(object).toContainText('履歴試験 '+i);
  }
  await measure('after-20-redos');
  const note=await save(page);
  expect(note.screens[0].elements[0].text).toBe('履歴試験 20');
  expect(sha(Buffer.from(Object.values(note.pdfSources)[0],'base64'))).toBe(hash);
  const path=info.outputPath('history-memory-metrics.json');
  await writeFile(path,JSON.stringify({elapsedMs:Math.round(performance.now()-started),metrics},null,2)+'\n');
  await info.attach('history-memory-metrics',{path,contentType:'application/json'});
 }finally{await cdp.detach();await rm(fixture,{force:true})}
});
