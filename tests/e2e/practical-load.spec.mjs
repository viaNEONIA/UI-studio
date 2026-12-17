import {test,expect} from '@playwright/test';
import {jsPDF} from 'jspdf';
import {readFile,writeFile} from 'node:fs/promises';
import {performance} from 'node:perf_hooks';
import JSZip from 'jszip';
import {clickToolbar,expandEditorPanels} from './editor-panels.mjs';

// Synthetic drawings only: no project/customer files. A1 landscape, A4 portrait,
// A1 portrait and A3 landscape; many small vector segments simulate plan details.
const sizes=[[841,594],[210,297],[594,841],[420,297]];
function drawingPDF(){
 const pdf=new jsPDF({unit:'mm',format:sizes[0],orientation:'landscape',compress:false});
 for(const [i,[w,h]] of sizes.entries()){
  if(i)pdf.addPage([w,h],w>h?'landscape':'portrait');
  pdf.setLineWidth(.15);
  for(let n=0;n<2000;n++){
   const x=10+(n%50)*(w-30)/50,y=10+Math.floor(n/50)*(h-30)/40;
   pdf.line(x,y,x+7,y+5);
  }
  pdf.text('Synthetic plan '+(i+1),15,15);
 }
 return Buffer.from(pdf.output('arraybuffer'));
}
function objects(count){
 return Array.from({length:count},(_,i)=>{
  const type=['text','box','circle','arrow'][i%4];
  return {id:'load-'+i,name:'Load object '+i,type,x:20+(i%40)*75,y:20+Math.floor(i/40)*75,w:55,h:40,
   text:type==='text'?'注記 '+i:'',font:16,radius:0,bg:'transparent',color:'#172235',stroke:'#d00000',strokeWidth:2,
   ...(type==='arrow'?{points:[[0,0],[1,1]]}:{})};
 });
}
async function download(page,id){
 const pending=page.waitForEvent('download');
 await clickToolbar(page.locator(id));
 return readFile(await(await pending).path());
}
const saved=async page=>JSON.parse((await download(page,'#saveJson')).toString('utf8'));
async function load(page,data){
 await page.locator('#file').setInputFiles({name:'synthetic-note.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(data))});
}
async function recovery(page){
 return page.evaluate(async()=>{
  const store=window.KaigiNoteRecovery,db=await store.openRecovery(indexedDB);
  try{const value=await store.readLatest(db);return value?JSON.parse(value):null}
  finally{db.close()}
 });
}
test('mixed-size vector plans and 100/500/1000 objects retain annotations through edit, page navigation, ZIP and recovery',async({page},info)=>{
 test.setTimeout(180000);
 const metrics={pdfBytes:0,pages:[],stages:[]},errors=[];
 page.on('pageerror',error=>errors.push(error.message));
 await page.goto('/');await expandEditorPanels(page);
 const pdf=drawingPDF();metrics.pdfBytes=pdf.length;
 let start=performance.now();
 await page.locator('#documentFile').setInputFiles({name:'synthetic-plans.pdf',mimeType:'application/pdf',buffer:pdf});
 await expect(page.locator('#meetingStatus')).toContainText('4ページを取り込みました',{timeout:90000});
 metrics.pdfImportMs=Math.round(performance.now()-start);
 const imported=await saved(page);
 expect(imported.screens).toHaveLength(sizes.length);
 expect(Object.values(imported.pdfSources)).toEqual([pdf.toString('base64')]);
 for(let i=0;i<sizes.length;i++){
  const screen=imported.screens[i],{pageWidth,pageHeight,pageNumber}=screen.background.pdf;
  expect(pageNumber).toBe(i+1);
  expect(pageWidth).toBeCloseTo(sizes[i][0]*72/25.4,1);
  expect(pageHeight).toBeCloseTo(sizes[i][1]*72/25.4,1);
  metrics.pages.push({widthPt:pageWidth,heightPt:pageHeight});
 }
 for(const count of [100,500,1000]){
  const data=structuredClone(imported);data.screens[0].elements=objects(count);
  start=performance.now();await load(page,data);
  await expect(page.locator('#device > .element')).toHaveCount(count,{timeout:30000});
  const importMs=Math.round(performance.now()-start);
  start=performance.now();await page.locator('#layers .layer').filter({hasText:/Load object 0 —/}).click();
  await page.locator('#pText').fill('変更済み '+count);
  await page.locator('#pText').blur();
  const editMs=Math.round(performance.now()-start);
  let before=await saved(page);
  expect(before.screens[0].elements[0].text).toBe('変更済み '+count);
  expect(before.screens[0].elements.map(e=>e.id)).toEqual(data.screens[0].elements.map(e=>e.id));
  start=performance.now();
  await page.locator('#nextPage').click();await expect(page.locator('#pageCount')).toHaveText('2 / 4');
  await expect(page.locator('#device > .element')).toHaveCount(0);
  await page.locator('#previousPage').click();await expect(page.locator('#device > .element')).toHaveCount(count);
  const navigationMs=Math.round(performance.now()-start);
  expect(await saved(page)).toEqual(before);
  metrics.stages.push({objects:count,importMs,editMs,navigationMs});
 }
 // Wait for the actual latest persisted record, not a stale "saved" label.
 const before=await saved(page);
 await expect.poll(()=>recovery(page),{timeout:20000}).toEqual(before);
 start=performance.now();
 const zipBytes=await download(page,'#backupZip');
 metrics.zipMs=Math.round(performance.now()-start);metrics.zipBytes=zipBytes.length;
 const zip=await JSZip.loadAsync(zipBytes,{checkCRC32:true});
 expect(JSON.parse(await zip.file('note.json').async('string'))).toEqual(before);
 await page.locator('#file').setInputFiles({name:'synthetic-note.zip',mimeType:'application/zip',buffer:zipBytes});
 await expect(page.locator('#meetingStatus')).toContainText('ZIPからノートを読み込みました');
 expect(await saved(page)).toEqual(before);
 await expect.poll(()=>recovery(page),{timeout:20000}).toEqual(before);
 await page.reload();await expect(page.locator('#startupChoices')).toBeVisible({timeout:30000});
 start=performance.now();await page.locator('#startupRestore').click();
 await expect(page.locator('#device > .element')).toHaveCount(1000,{timeout:30000});
 metrics.restoreMs=Math.round(performance.now()-start);
 await expandEditorPanels(page);expect(await saved(page)).toEqual(before);
 expect(errors).toEqual([]);
 const metricsPath=info.outputPath('practical-load-metrics.json');
 await writeFile(metricsPath,JSON.stringify(metrics,null,2)+'\n');
 await info.attach('practical-load-metrics',{path:metricsPath,contentType:'application/json'});
});
