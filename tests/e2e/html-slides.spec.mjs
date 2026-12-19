import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {createCanvas} from '@napi-rs/canvas';
import {PDFDocument} from 'pdf-lib';
import {expandEditorPanels,clickToolbar,settingsControl,selectToolbar} from './editor-panels.mjs';

// Model the stored output of the retired importer, not a new import.
const html='<!doctype html><script>localStorage.setItem("legacy-html-executed","yes")</script><img src="https://example.invalid/legacy.png"><section id="one">確認事項</section>';
function legacyNote(){
 const canvas=createCanvas(640,360),ctx=canvas.getContext('2d');ctx.fillStyle='#f0c0a0';ctx.fillRect(0,0,640,360);
 const src=canvas.toDataURL('image/png'),sourceId='old-source';
 const background=i=>({name:'slides.html',src,x:0,y:0,w:640,h:360,opacity:1,visible:true,locked:true,html:{sourceId,slideIndex:i,selector:'#one',width:640,height:360,targets:[{selector:'#one',elementId:'one',textHint:'確認事項',bounds:{x:0,y:0,width:120,height:60}}]}});
 const annotation={id:'note1',type:'text',name:'確認',x:40,y:40,w:180,h:50,font:20,radius:0,text:'修正事項',bg:'transparent',color:'#172235',pdfComment:'既存コメント',aiInstruction:{text:'配置変更',action:'move',sourceId,slideIndex:0,targetSelector:'#one'}};
 return {version:1,width:640,height:360,htmlSources:{[sourceId]:{name:'slides.html',html,sourceHash:createHash('sha256').update(html).digest('hex'),viewport:{width:640,height:360}}},screens:[{id:'s1',name:'旧ページ1',canvasWidth:640,canvasHeight:360,background:background(0),elements:[annotation]},{id:'s2',name:'旧ページ2',canvasWidth:640,canvasHeight:360,background:background(1),elements:[]}]};
}
async function saved(page){const event=page.waitForEvent('download');await clickToolbar(page.locator('#saveJson'));return JSON.parse(await readFile(await(await event).path(),'utf8'))}
async function load(page,note){await page.locator('#file').setInputFiles({name:'note.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(note))})}
async function exported(page,id){const event=page.waitForEvent('download');await clickToolbar(page.locator(id));return readFile(await(await event).path())}
test.beforeEach(async({page})=>{await page.goto('/');await expandEditorPanels(page)});
test('retired HTML and AI controls and public import API no longer exist',async({page})=>{
 for(const id of ['htmlSlidePanel','importHTML','htmlFile','htmlImportDialog','htmlSource','exportHTMLSource','exportAI','aiInstructionBlock','pAIText','pAITarget'])await expect(page.locator('#'+id)).toHaveCount(0);
 expect(await page.evaluate(()=>[typeof window.MeetingTools.importHTMLSlides,typeof window.MeetingTools.buildAIInstructions,typeof window.MeetingTools.verifyHTMLSource])).toEqual(['undefined','undefined','undefined']);
 await expect(page.locator('#legacyHTMLDataNotice')).toHaveAttribute('hidden','');
});
test('legacy pages retain background, source and annotations through JSON and ZIP without executing HTML',async({page})=>{
 const requests=[];page.on('request',r=>{if(r.url().includes('example.invalid'))requests.push(r.url())});
 const legacy=legacyNote();await load(page,legacy);await expect(page.locator('[data-id="note1"]')).toBeVisible();await expect(page.locator('#legacyHTMLDataNotice')).not.toHaveAttribute('hidden','');
 let note=await saved(page);expect(note.htmlSources).toEqual(legacy.htmlSources);expect(note.screens.map(s=>s.background)).toEqual(legacy.screens.map(s=>s.background));expect(note.screens[0].elements[0]).toMatchObject(legacy.screens[0].elements[0]);expect(note.screens.map(s=>[s.canvasWidth,s.canvasHeight])).toEqual([[640,360],[640,360]]);
 await load(page,note);expect(await saved(page)).toEqual(note);
 const zip=await exported(page,'#backupZip');await page.locator('#file').setInputFiles({name:'backup.zip',mimeType:'application/zip',buffer:zip});expect(await saved(page)).toEqual(note);
 expect(await page.evaluate(()=>localStorage.getItem('legacy-html-executed'))).toBeNull();expect(requests).toEqual([]);await expect(page.locator('iframe[data-html-import]')).toHaveCount(0);
 const preview=(await exported(page,'#exportHtml')).toString();expect(preview).toContain('data:image/png;base64,');expect(preview).not.toContain('legacy-html-executed');
});
test('mixed legacy and PDF pages retain source bytes and support normal and editable PDF export',async({page})=>{
 await load(page,legacyNote());const pdf=await PDFDocument.create();pdf.addPage([300,400]);const bytes=Buffer.from(await pdf.save());
 await page.locator('#documentFile').setInputFiles({name:'source.pdf',mimeType:'application/pdf',buffer:bytes});await expect(page.locator('#meetingStatus')).toContainText('取り込みました',{timeout:60000});
 const note=await saved(page);expect(note.screens).toHaveLength(3);expect(note.htmlSources).toEqual(legacyNote().htmlSources);expect(Object.values(note.pdfSources)).toContain(bytes.toString('base64'));
 const normal=await PDFDocument.load(await exported(page,'#exportPdf'));expect(normal.getPageCount()).toBe(3);
 await selectToolbar(page.locator('#pdfExportMode'),'editable');const editable=await PDFDocument.load(await exported(page,'#exportPdf'));expect(editable.getPageCount()).toBe(3);expect(editable.getPage(0).node.Annots()?.size()).toBeGreaterThan(0);
 expect((await saved(page)).htmlSources).toEqual(note.htmlSources);
});
test('source references are validated; intentional background removal is undoable',async({page})=>{
 const legacy=legacyNote();await load(page,legacy);const note=await saved(page),bad=structuredClone(note);bad.screens[0].background.html.sourceId='missing';page.once('dialog',d=>d.accept());await load(page,bad);expect(await saved(page)).toEqual(note);
 await settingsControl(page,'#bgRemove').click();expect((await saved(page)).htmlSources).toEqual(note.htmlSources);
 await page.locator('#nextPage').click();await settingsControl(page,'#bgRemove').click();expect((await saved(page)).htmlSources).toBeUndefined();await page.locator('#undo').click();expect((await saved(page)).htmlSources).toEqual(note.htmlSources);
});
