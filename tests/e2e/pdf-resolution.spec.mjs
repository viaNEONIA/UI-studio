import {settingsControl} from './editor-panels.mjs';
import {clickToolbar} from './editor-panels.mjs';
import {test,expect} from '@playwright/test';
import {jsPDF} from 'jspdf';
import {readFile} from 'node:fs/promises';
import {expandEditorPanels} from './editor-panels.mjs';
function sample(pages=2){const pdf=new jsPDF({unit:'pt',format:[600,800]});for(let i=0;i<pages;i++){if(i)pdf.addPage();pdf.setFillColor(...(i?[200,230,245]:[245,220,200]));pdf.rect(0,0,600,800,'F');pdf.setDrawColor(0,0,0);pdf.setLineWidth(.2);for(let x=260;x<340;x+=4.3)pdf.line(x,350,x,450);pdf.setFontSize(6);pdf.text('Vector PDF detail 0123456789',240,460)}return Buffer.from(pdf.output('arraybuffer'))}
async function saved(page){const w=page.waitForEvent('download');await clickToolbar(page.locator('#saveJson'));return JSON.parse(await readFile(await(await w).path(),'utf8'))}
async function load(page,p){await page.locator('#file').setInputFiles({name:'pdf-project.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(p))})}
async function imported(page,bytes=sample()){await page.locator('#documentFile').setInputFiles({name:'vector.pdf',mimeType:'application/pdf',buffer:bytes});await expect(page.locator('#meetingStatus')).toContainText('取り込みました',{timeout:60000});return bytes}
async function view(page,zoom=4){await page.evaluate(z=>{const select=document.querySelector('#zoom'),option=document.createElement('option');option.value=String(z);select.append(option);select.value=String(z);select.dispatchEvent(new Event('change'));const w=document.querySelector('#workspace'),d=document.querySelector('#device').getBoundingClientRect(),r=w.getBoundingClientRect();w.scrollLeft+=d.left+d.width/2-(r.left+w.clientWidth/2);w.scrollTop+=d.top+d.height/2-(r.top+w.clientHeight/2)},zoom);await expect.poll(()=>page.locator('.pdf-background-render').getAttribute('data-pixel-ratio').catch(()=>null)).toBe(String(zoom*await page.evaluate(()=>window.devicePixelRatio||1)));await expect(page.locator('#pdfQualityStatus')).toContainText('再描画済み')}
test.beforeEach(async({page})=>{await page.goto('/');await expandEditorPanels(page);await settingsControl(page,'#preset').selectOption('794,1123')});
test('original PDF is shared once, zoom rerenders visible vector detail instead of stretching the preview',async({page},info)=>{
 const bytes=await imported(page),before=await saved(page);expect(Object.values(before.pdfSources)).toEqual([bytes.toString('base64')]);expect(before.screens[0].background.pdf.sourceId).toBe(before.screens[1].background.pdf.sourceId);expect(before.screens[1].background.pdf.pageNumber).toBe(2);await view(page,4);
 const detail=await page.evaluate(async b=>{const tile=document.querySelector('.pdf-background-render'),ratio=Number(tile.dataset.pixelRatio),bounds={x:parseFloat(tile.style.left),y:parseFloat(tile.style.top),width:parseFloat(tile.style.width),height:parseFloat(tile.style.height)},plan=window.MeetingTools.planPDFRegion(b.pdf,b,bounds,ratio),img=new Image();img.src=b.src;await img.decode();const c=document.createElement('canvas');c.width=tile.width;c.height=tile.height;const ctx=c.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,c.width,c.height);ctx.drawImage(img,-plan.cropX*ratio,-plan.cropY*ratio,plan.fullWidth*ratio,plan.fullHeight*ratio);const low=ctx.getImageData(0,0,c.width,c.height).data,high=tile.getContext('2d').getImageData(0,0,c.width,c.height).data;let diff=0,sharp=0,blur=0;for(let y=1;y<c.height-1;y++)for(let x=1;x<c.width-1;x++){const i=(y*c.width+x)*4;diff+=Math.abs(high[i]-low[i]);sharp+=(high[i]-high[i-4])**2;blur+=(low[i]-low[i-4])**2}return {diff,sharp,blur,width:tile.width,height:tile.height,previewWidth:img.width}},before.screens[0].background);
 await info.attach('pdf-detail-metrics',{body:JSON.stringify(detail,null,2),contentType:'application/json'});expect(detail.diff).toBeGreaterThan(1000);expect(detail.sharp).toBeGreaterThan(detail.blur*1.1);expect(detail.width*detail.height).toBeLessThanOrEqual(8388608);expect(await saved(page)).toEqual(before);await page.screenshot({path:info.outputPath('pdf-vector-detail-400-percent.png')});
});
test('JSON round trip and startup recovery preserve original bytes and adaptive rendering',async({page})=>{
 await imported(page);const before=await saved(page);await load(page,before);await view(page,4);expect(await saved(page)).toEqual(before);await expect(page.locator('#recoveryStatus')).toContainText('保存済み');await page.reload();await page.locator('#startupRestore').click();await expandEditorPanels(page);await view(page,4);expect(await saved(page)).toEqual(before);
});
test('rapid viewport and page changes discard stale render requests',async({page})=>{
 await imported(page);await page.evaluate(()=>{const render=window.MeetingTools.renderPDFRegion;window.MeetingTools.renderPDFRegion=async(...args)=>{await new Promise(r=>setTimeout(r,150));return render(...args)}});await settingsControl(page,'#zoom').selectOption('1');await settingsControl(page,'#zoom').selectOption('1.5');await page.locator('#nextPage').click();await view(page,4);await expect(page.locator('.pdf-background-render')).toHaveAttribute('data-page-number','2');await page.waitForTimeout(300);await expect(page.locator('.pdf-background-render')).toHaveCount(1);const color=await page.locator('.pdf-background-render').evaluate(c=>[...c.getContext('2d').getImageData(10,10,1,1).data]);for(const [i,value]of [200,230,245].entries())expect(Math.abs(color[i]-value)).toBeLessThanOrEqual(1);await page.locator('#previousPage').click();await expect(page.locator('.pdf-background-render')).toHaveAttribute('data-page-number','1');
});
test('removing and replacing backgrounds prunes only unused sources and undo restores them',async({page})=>{
 await imported(page);const original=await saved(page);await page.locator('#replaceFile').setInputFiles({name:'single.pdf',mimeType:'application/pdf',buffer:sample(1)});await expect(page.locator('#meetingStatus')).toContainText('取り込みました');expect(Object.keys((await saved(page)).pdfSources)).toHaveLength(2);await settingsControl(page,'#bgRemove').click();let p=await saved(page);expect(Object.keys(p.pdfSources)).toHaveLength(1);expect(p.pdfSources).toEqual(original.pdfSources);await page.locator('#undo').click();expect(Object.keys((await saved(page)).pdfSources)).toHaveLength(2);await page.locator('#nextPage').click();await settingsControl(page,'#bgRemove').click();p=await saved(page);expect(Object.keys(p.pdfSources)).toHaveLength(1);
});
test('invalid PDF references reject JSON atomically and malformed retained PDFs show preview fallback',async({page})=>{
 await imported(page);const before=await saved(page),bad=structuredClone(before);bad.screens[0].background.pdf.sourceId='missing';page.once('dialog',d=>d.accept());await load(page,bad);expect(await saved(page)).toEqual(before);const corrupt=structuredClone(before);for(const id of Object.keys(corrupt.pdfSources))corrupt.pdfSources[id]=Buffer.from('%PDF-1.7\ninvalid data').toString('base64');await load(page,corrupt);await expect(page.locator('#pdfQualityStatus')).toContainText('プレビューを表示しています',{timeout:15000});await expect(page.locator('img.document-background')).toBeVisible();expect((await saved(page)).screens).toEqual(corrupt.screens);
});
test('legacy PNG-only projects and unbuilt HTML preserve compatibility and PDF bytes',async({page})=>{
 await imported(page);const p=await saved(page),old=structuredClone(p);delete old.pdfSources;for(const s of old.screens)delete s.background.pdf;await load(page,old);await expect(page.locator('.pdf-background-render')).toHaveCount(0);expect(await saved(page)).toEqual(old);const {pathToFileURL}=await import('node:url');await page.goto(pathToFileURL(process.cwd()+'/index.html').href);await expandEditorPanels(page);await load(page,p);await expect(page.locator('#pdfQualityStatus')).toContainText('ビルド済み');expect(await saved(page)).toEqual(p);
});
test('standalone file rerenders offline and export renders the original full page at export resolution',async({page})=>{
 const {pathToFileURL}=await import('node:url');await page.goto(pathToFileURL(process.cwd()+'/dist/index.html').href);await expandEditorPanels(page);await settingsControl(page,'#preset').selectOption('794,1123');const requests=[];page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});await imported(page);await view(page,4);const before=await saved(page);await page.evaluate(()=>{const render=window.MeetingTools.renderPDFRegion;window.pdfExportPlans=[];window.MeetingTools.renderPDFRegion=(...args)=>{window.pdfExportPlans.push(args[2]);return render(...args)}});const w=page.waitForEvent('download');await clickToolbar(page.locator('#exportPng'));const png=await readFile(await(await w).path());expect(png.readUInt32BE(16)).toBe(1600);expect(Math.abs(png.readUInt32BE(20)-800*96/72*2)).toBeLessThanOrEqual(2);const plans=await page.evaluate(()=>window.pdfExportPlans);expect(plans.some(p=>p.pixelRatio===2&&p.cropX===0&&p.width>790&&p.height>1050)).toBe(true);expect(await saved(page)).toEqual(before);expect(requests).toEqual([]);
});
test('PDF opacity is applied once and unlocked backgrounds still move under the rendered tile',async({page},info)=>{
 await imported(page);await settingsControl(page,'#bgOpacity').fill('50');await page.locator('#bgOpacity').dispatchEvent('change');await expect(page.locator('.pdf-background-render')).toHaveCSS('opacity','0.5');await expect(page.locator('img.document-background')).toHaveCSS('mask-image','linear-gradient(rgba(0, 0, 0, 0), rgba(0, 0, 0, 0))');await settingsControl(page,'#bgLocked').uncheck();await expect(page.locator('.pdf-background-render')).toHaveCount(1);const before=await saved(page),b=await page.locator('img.document-background').boundingBox(),z=Number(await page.locator('#zoom').inputValue());await page.mouse.move(b.x+b.width/2,b.y+b.height/2);await page.mouse.down();await page.mouse.move(b.x+b.width/2+13,b.y+b.height/2+13);await page.mouse.up();const after=await saved(page);expect(after.screens[0].background.x).toBeCloseTo(before.screens[0].background.x+13/z,2);await expect(page.locator('.pdf-background-render')).toHaveCount(1);await page.screenshot({path:info.outputPath('pdf-opacity-and-background-movement.png')});
});

test.describe('high pixel density display',()=>{
 test.use({deviceScaleFactor:2});
 test('rendered pixels follow device pixel ratio as well as application zoom',async({page})=>{
  await imported(page);await view(page,2);const density=await page.locator('.pdf-background-render').evaluate(c=>({x:c.width/c.getBoundingClientRect().width,y:c.height/c.getBoundingClientRect().height,pixels:c.width*c.height}));expect(density.x).toBeCloseTo(2,1);expect(density.y).toBeCloseTo(2,1);expect(density.pixels).toBeLessThanOrEqual(8388608);
 });
});

test('buffered pans reuse sharp tiles, retain old pixels during refresh, and bound cache memory',async({page},info)=>{
 await page.evaluate(()=>{const proto=window.MeetingTools.PDFPreviewCache.prototype,put=proto.put;proto.put=function(...args){window.pdfPanCache=this;return put.apply(this,args)}});
 await imported(page);await view(page,4);
 await page.evaluate(()=>{window.firstPDFTile=document.querySelector('.pdf-background-render');window.pdfPanCalls=0;const render=window.MeetingTools.renderPDFRegion;window.MeetingTools.renderPDFRegion=async(...args)=>{window.pdfPanCalls++;await new Promise(r=>setTimeout(r,350));return render(...args)}});
 await page.evaluate(()=>document.querySelector('#workspace').scrollLeft+=60);await page.waitForTimeout(400);
 expect(await page.evaluate(()=>window.pdfPanCalls)).toBe(0);expect(await page.evaluate(()=>document.querySelector('.pdf-background-render')===window.firstPDFTile)).toBe(true);
 // A UI rebuild must also reuse the completed bitmap without another PDF render.
 await settingsControl(page,'#bgOpacity').fill('50');await page.locator('#bgOpacity').dispatchEvent('change');await page.waitForTimeout(250);expect(await page.evaluate(()=>window.pdfPanCalls)).toBe(0);
 await page.evaluate(()=>document.querySelector('#workspace').scrollLeft+=450);
 await expect.poll(()=>page.evaluate(()=>window.pdfPanCalls)).toBe(1);
 expect(await page.evaluate(()=>document.querySelector('.pdf-background-render')===window.firstPDFTile)).toBe(true);
 await expect.poll(()=>page.evaluate(()=>document.querySelector('.pdf-background-render')!==window.firstPDFTile)).toBe(true);
 await expect(page.locator('img.document-background')).toHaveCSS('mask-composite',/^exclude(?:, exclude)?$/);
 const stats=await page.evaluate(()=>({pixels:window.pdfPanCache.pixels,entries:window.pdfPanCache.entries.length,calls:window.pdfPanCalls}));expect(stats.pixels).toBeLessThanOrEqual(8388608);expect(stats.entries).toBeLessThanOrEqual(2);expect(stats.calls).toBe(1);
 await page.evaluate(()=>document.querySelector('#workspace').scrollLeft-=450);await page.waitForTimeout(400);expect(await page.evaluate(()=>window.pdfPanCalls)).toBe(1);
 await info.attach('pdf-pan-cache',{body:JSON.stringify(stats),contentType:'application/json'});await page.screenshot({path:info.outputPath('pdf-buffered-pan.png')});
});

test('PDF parsing uses a real offline worker with a functional fallback when workers are blocked',async({page})=>{
 const {pathToFileURL}=await import('node:url');await page.goto(pathToFileURL(process.cwd()+'/dist/index.html').href);await expandEditorPanels(page);await imported(page,sample(1));await view(page,4);
 expect(page.workers().some(worker=>worker.url().startsWith('blob:'))).toBe(true);expect(await page.evaluate(()=>!!globalThis.pdfjsWorker?.WorkerMessageHandler)).toBe(false);
 await settingsControl(page,'#bgRemove').click();await expect.poll(()=>page.workers().length).toBe(0);
 await page.addInitScript(()=>{window.Worker=class{constructor(){throw Error('Worker blocked for fallback test')}}});await page.reload();await expandEditorPanels(page);await imported(page,sample(1));await view(page,4);expect(await page.evaluate(()=>!!globalThis.pdfjsWorker?.WorkerMessageHandler)).toBe(true);
});

test('near-limit integer canvas stays within budget and renders real tall PDF content',async({page})=>{
 const pdf=new jsPDF({unit:'pt',format:[268,2024]});pdf.setFillColor(245,220,200);pdf.rect(0,0,268,2024,'F');
 const bytes=Buffer.from(pdf.output('arraybuffer'));await imported(page,bytes);const before=await saved(page);
 const result=await page.evaluate(async({source,meta})=>{
  const tools=window.MeetingTools,b={x:0,y:0,w:meta.pageWidth,h:meta.pageHeight},plan=tools.planPDFRegion(meta,b,{x:0,y:0,width:b.w,height:b.h},4),canvas=document.createElement('canvas');
  try{
   const painted=await tools.renderPDFRegion(source,1,plan,canvas),pixels=canvas.width*canvas.height,center=[...canvas.getContext('2d').getImageData(Math.floor(canvas.width/2),Math.floor(canvas.height/2),1,1).data];
   return {painted,pixels,width:canvas.width,height:canvas.height,center};
  }finally{canvas.width=canvas.height=0}
 },{source:bytes.toString('base64'),meta:before.screens[0].background.pdf});
 expect(result.painted).toBe(true);expect(result.pixels).toBeLessThanOrEqual(8388608);expect(result.width).toBeLessThanOrEqual(8192);expect(result.height).toBeLessThanOrEqual(8192);expect(result.center[0]).toBeGreaterThan(230);expect(result.center[1]).toBeLessThan(235);expect(result.center[2]).toBeLessThan(220);expect(result.center[3]).toBe(255);
 expect(await saved(page)).toEqual(before);
});
