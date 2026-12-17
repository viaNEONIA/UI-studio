import {test,expect} from '@playwright/test';
import {PDFDocument} from 'pdf-lib';
import {readFile,writeFile,rm,mkdir,copyFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {performance} from 'node:perf_hooks';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {clickToolbar,expandEditorPanels} from './editor-panels.mjs';

const sha=bytes=>createHash('sha256').update(bytes).digest('hex');
const minutes=Number(process.env.KAIGI_ENDURANCE_MINUTES||0);
if(![0,10,30,120].includes(minutes))throw Error('KAIGI_ENDURANCE_MINUTES must be 0, 10, 30 or 120');
const total=500;
async function fixture(path){
 const pdf=await PDFDocument.create();
 for(let i=0;i<2;i++){
  // Landscape A1 in PDF points, synthetic vector geometry, no private drawings.
  const p=pdf.addPage([2384,1684]);
  for(let x=20;x<2300;x+=50)p.drawLine({start:{x,y:20},end:{x,y:1640},thickness:0.4});
  for(let y=20;y<1640;y+=40)p.drawLine({start:{x:20,y},end:{x:2300,y},thickness:0.4});
  p.drawLine({start:{x:40,y:40},end:{x:2300,y:1600-i*200},thickness:2});
 }
 const bytes=Buffer.from(await pdf.save({useObjectStreams:false})),at=bytes.lastIndexOf(Buffer.from('startxref'));
 const padded=Buffer.alloc(26*1024*1024,32),end=padded.length-(bytes.length-at);
 if(at<0||end<=at+1)throw Error('Invalid fixture');
 bytes.copy(padded,0,0,at);padded[at]=37;padded[end-1]=10;bytes.copy(padded,end,at);
 await writeFile(path,padded);return sha(padded);
}
async function saved(page){
 const pending=page.waitForEvent('download');await clickToolbar(page.locator('#saveJson'));
 return JSON.parse(await readFile(await(await pending).path(),'utf8'));
}
function annotations(p,index){
 const w=p.canvasWidth,h=p.canvasHeight;
 return Array.from({length:total/2},(_,i)=>({
  id:'endurance-'+index+'-'+i,name:i===total/2-1?'検証注記 '+(index+1):'図面注記 '+i,type:i===total/2-1?'text':i%3===0?'box':i%3===1?'circle':'arrow',
  x:w*(.05+(i%20)*.043),y:h*(.05+Math.floor(i/20)*.06),w:w*.035,h:h*.035,
  text:'初期 '+index+'-'+i,font:16,color:'#172235',bg:'#dbeafe',radius:0,stroke:'#172235',strokeWidth:2,
  ...(i!==total/2-1&&i%3===2?{points:[[0,0],[1,1]],endCap:'arrow'}:{})
 }));
}
async function recoveryDigest(page){
 return page.evaluate(async()=>{
  const db=await window.KaigiNoteRecovery.openRecovery(indexedDB);
  try{
   const raw=await window.KaigiNoteRecovery.readLatest(db);
   if(!raw)throw Error('No recovery record');
   const bytes=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(raw));
   return Array.from(new Uint8Array(bytes),b=>b.toString(16).padStart(2,'0')).join('');
  }finally{db.close()}
 });
}
test('A1 PDF endurance: edits, page changes, zoom, history and recovery remain consistent',async({page},info)=>{
 test.setTimeout(minutes*60000+300000);
 const path=info.outputPath('endurance.pdf'),jsonPath=info.outputPath('endurance-note.json'),metricsPath=info.outputPath('endurance-metrics.json');
 const report={minutes,cycles:0,completed:false,annotations:total,pdfMiB:26,samples:[],pageErrors:[],networkRequests:[]};
 let started=performance.now();
 page.on('pageerror',error=>report.pageErrors.push(String(error)));
 page.on('crash',()=>report.pageErrors.push('page crashed'));
 page.on('request',r=>{if(/^https?:/.test(r.url()))report.networkRequests.push(r.url())});
 const cdp=await page.context().newCDPSession(page);
 await cdp.send('Performance.enable');
 async function record(stage){
  await cdp.send('HeapProfiler.collectGarbage');
  const {metrics}=await cdp.send('Performance.getMetrics');
  const values=Object.fromEntries(metrics.filter(x=>['JSHeapUsedSize','JSHeapTotalSize','Nodes','Documents','LayoutCount','LayoutDuration','RecalcStyleCount','RecalcStyleDuration','TaskDuration'].includes(x.name)).map(x=>[x.name,x.value]));
  report.samples.push({stage,cycle:report.cycles,elapsedMs:Math.round(performance.now()-started),...values});
  await writeFile(metricsPath,JSON.stringify(report,null,2)+'\n');
 }
 async function verifyPage(index){
  await expect(page.locator('#currentPageLabel')).toHaveText((index+1)+' / 2');
  await expect(page.locator('#device > .element')).toHaveCount(total/2);
  await expect(page.locator('.pdf-background-render')).toHaveAttribute('data-page-number',String(index+1),{timeout:30000});
  await expect(page.locator('#pdfQualityStatus')).toContainText('再描画済み',{timeout:30000});
 }
 try{
  const sourceHash=await fixture(path);
  await page.goto(pathToFileURL(resolve('dist/index.html')).href);
  await expandEditorPanels(page);
  await page.locator('#documentFile').setInputFiles(path);
  await expect(page.locator('#meetingStatus')).toContainText('2ページを取り込みました',{timeout:90000});
  const imported=await saved(page);
  expect(imported.screens).toHaveLength(2);
  expect(Object.values(imported.pdfSources)).toHaveLength(1);
  expect(sha(Buffer.from(Object.values(imported.pdfSources)[0],'base64'))).toBe(sourceHash);
  for(const [i,p] of imported.screens.entries())p.elements=annotations(p,i);
  await writeFile(jsonPath,JSON.stringify(imported));
  await page.locator('#file').setInputFiles(jsonPath);
  await verifyPage(0);
  await expect(page.locator('#recoveryStatus')).toContainText('保存済み',{timeout:30000});
  const baseline=await saved(page);
  let expectedTexts=baseline.screens.map(p=>p.elements.at(-1).text);
  started=performance.now();
  await record('start');let lastSample=performance.now();
  // Normal CI uses two complete cycles. Manual endurance uses actual wall time.
  do{
   for(let index=0;index<2;index++){
    await verifyPage(index);
    const target=page.locator('[data-id="endurance-'+index+'-'+(total/2-1)+'"]');
    await page.locator('#layers button.layer').first().click();
    const previous=expectedTexts[index],next='連続試験 '+(report.cycles+1)+'-'+(index+1);
    await expect(page.locator('#pText')).toHaveValue(previous);
    await page.locator('#pText').fill(next);await page.locator('#pText').blur();
    await expect(target).toContainText(next);
    await page.locator('#undo').click();await expect(target).toContainText(previous);
    await page.locator('#redo').click();await expect(target).toContainText(next);
    expectedTexts[index]=next;
    await page.locator('#meetingZoomIn').click();
    await page.locator('#workspace').evaluate(w=>{w.scrollLeft+=120;w.scrollTop+=80});
    await verifyPage(index);
    await page.locator('#meetingFit').click();
    await expect(page.locator('#recoveryStatus')).toContainText('保存済み',{timeout:30000});
    await page.locator(index===0?'#nextPage':'#previousPage').click();
   }
   report.cycles++;
   expect(report.pageErrors).toEqual([]);
   if(!minutes||performance.now()-lastSample>=60000){await record('cycle');lastSample=performance.now()}
  }while(minutes?performance.now()-started<minutes*60000:report.cycles<2);
  report.elapsedMs=Math.round(performance.now()-started);
  await verifyPage(0);
  await expect(page.locator('#recoveryStatus')).toContainText('保存済み',{timeout:30000});
  const finalNote=await saved(page);
  expect(finalNote.screens.map(p=>p.elements.at(-1).text)).toEqual(expectedTexts);
  // All other objects, background geometry, source bytes and page IDs are unchanged.
  for(let i=0;i<2;i++){
   expect(finalNote.screens[i].elements.slice(0,-1)).toEqual(baseline.screens[i].elements.slice(0,-1));
   expect(finalNote.screens[i].background).toEqual(baseline.screens[i].background);
   expect(finalNote.screens[i].id).toBe(baseline.screens[i].id);
  }
  expect(sha(Buffer.from(Object.values(finalNote.pdfSources)[0],'base64'))).toBe(sourceHash);
  const digest=sha(JSON.stringify(finalNote));
  expect(await recoveryDigest(page)).toBe(digest);
  await record('before-reload');
  await page.reload();await page.locator('#startupRestore').click();await expandEditorPanels(page);
  await verifyPage(0);
  expect(sha(JSON.stringify(await saved(page)))).toBe(digest);
  expect(report.pageErrors).toEqual([]);expect(report.networkRequests).toEqual([]);
  await record('restored');report.completed=true;
  if(process.env.KAIGI_BUILD_VALIDATION_KIT==='1'){
   if(minutes)throw Error('Validation kit requires the normal two-cycle smoke test');
   const out=resolve('validation-input');await mkdir(out,{recursive:true});
   await copyFile(path,resolve(out,'test-a1.pdf'));
   await copyFile(jsonPath,resolve(out,'test-note.json'));
   await writeFile(resolve(out,'endurance-metrics.json'),JSON.stringify(report,null,2)+'\n');
  }
 }finally{
  await writeFile(metricsPath,JSON.stringify(report,null,2)+'\n');
  await info.attach('endurance-metrics',{path:metricsPath,contentType:'application/json'});
  await cdp.detach().catch(()=>{});
  await Promise.all([rm(path,{force:true}),rm(jsonPath,{force:true})]);
 }
});
