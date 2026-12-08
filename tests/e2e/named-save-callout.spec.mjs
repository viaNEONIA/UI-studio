import {settingsControl} from './editor-panels.mjs';
import {clickToolbar,selectToolbar} from './editor-panels.mjs';
import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {PDFDocument,PDFName,PDFDict} from 'pdf-lib';
import {expandEditorPanels} from './editor-panels.mjs';
const N=PDFName.of;
async function load(page,note={version:1,width:700,height:700,screens:[{id:'s',name:'s',elements:[]}]}){await page.locator('#file').setInputFiles({name:'note.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(note))})}
async function save(page,id='saveJson'){const waiting=page.waitForEvent('download');await clickToolbar(page.locator('#'+id));const download=await waiting;return {name:download.suggestedFilename(),bytes:await readFile(await download.path())}}
async function note(page){return JSON.parse((await save(page)).bytes)}
async function at(page,x,y,click=false){const box=await page.locator('#device').boundingBox(),z=Number(await page.locator('#zoom').inputValue());await page.mouse.move(box.x+(x+2)*z,box.y+(y+2)*z);if(click)await page.mouse.click(box.x+(x+2)*z,box.y+(y+2)*z)}
async function callout(page){await page.locator('#quickCallout').click();await at(page,120,330,true);expect((await note(page)).screens[0].elements).toHaveLength(0);await at(page,380,180,true);await expect(page.locator('.element')).toHaveCount(1);await expect(page.locator('#device')).toHaveAttribute('data-drawing-type','')}
test.beforeEach(async({page})=>{await page.goto('/');await expandEditorPanels(page);await load(page)});
test('one filename field names every export and retains the base name on reload',async({page})=>{
 await page.locator('#saveFileName').fill('設備打合せ.pdf');await page.locator('#saveFileName').blur();
 for(const [id,name]of [['saveJson','設備打合せ.json'],['exportHtml','設備打合せ-閲覧用.html'],['exportPng','設備打合せ-ページ-1.png'],['exportPdf','設備打合せ.pdf'],['exportPptx','設備打合せ.pptx'],['backupZip','設備打合せ-バックアップ.zip']]){const saved=await save(page,id);expect(saved.name).toBe(name);expect(saved.bytes.length).toBeGreaterThan(10)}
 await page.locator('#quickText').click();await at(page,350,350,true);await page.keyboard.press('Enter');await page.locator('#propertyPresetName').fill('文字設定');await page.locator('#savePropertyPreset').click();expect((await save(page,'exportPropertyPresets')).name).toBe('設備打合せ-プロパティ設定.json');
 const before=await note(page);await load(page,before);await expect(page.locator('#saveFileName')).toHaveValue('設備打合せ.pdf');await selectToolbar(page.locator('#pdfExportMode'),'editable');expect((await save(page,'exportPdf')).name).toBe('設備打合せ-注釈編集用.pdf');
 await page.locator('#saveFileName').fill('設備/確認:資料.json');expect((await save(page)).name).toBe('設備_確認_資料.json');
});
test('Save As obtains a fresh file handle and cancellation leaves note unchanged',async({page})=>{
 await page.evaluate(()=>{window.pickerNames=[];window.writes=[];window.showSaveFilePicker=async options=>{window.pickerNames.push(options.suggestedName);return {async createWritable(){return {async write(text){window.writes.push(text)},async close(){},async abort(){}}}}}});
 await page.locator('#saveFileName').fill('議事録');await page.locator('#manualSave').click();await page.locator('#manualSave').click();await clickToolbar(page.locator('#saveNoteAs'));expect(await page.evaluate(()=>window.pickerNames)).toEqual(['議事録.json','議事録.json']);expect(await page.evaluate(()=>window.writes.length)).toBe(3);
 const before=await note(page);await page.evaluate(()=>window.showSaveFilePicker=async()=>{throw new DOMException('cancelled','AbortError')});await clickToolbar(page.locator('#saveNoteAs'));expect(await note(page)).toEqual(before);await page.locator('#manualSave').click();expect(await page.evaluate(()=>window.writes.length)).toBe(4);
});
test('F and Q toggle modes without consuming drawing points or text input',async({page})=>{
 await page.locator('#quickLine').click();await at(page,80,150,true);await page.keyboard.press('f');await expect(page.locator('#snapOn')).not.toBeChecked();await page.keyboard.press('q');await expect(page.locator('#angleLock')).toBeChecked();await expect(page.locator('#device')).toHaveAttribute('data-drawing-type','line');await at(page,220,290,true);await expect(page.locator('.element')).toHaveCount(1);
 await page.locator('#saveFileName').focus();await page.keyboard.type('fq');await expect(page.locator('#saveFileName')).toHaveValue('fq');await expect(page.locator('#snapOn')).not.toBeChecked();await expect(page.locator('#angleLock')).toBeChecked();await page.locator('#saveFileName').blur();await page.keyboard.press('f');await page.keyboard.press('q');await expect(page.locator('#snapOn')).toBeChecked();await expect(page.locator('#angleLock')).not.toBeChecked();
 await page.locator('#showShortcuts').click();await expect(page.locator('#shortcutList')).toContainText('スマート吸着 ON/OFF');await page.keyboard.press('Escape');
});
test('callout supports two-click placement, text editing, tip drag, resize and JSON round trip',async({page},info)=>{
 await callout(page);const first=(await note(page)).screens[0].elements[0];expect(first.callout.points).toHaveLength(3);expect(first.createdAt).toBeTruthy();await expect(page.locator('.callout-handle')).toHaveCount(2);
 // Double click the text frame itself, excluding the leader and handles.
 const frame=page.locator('.element > div:not(.resize)').first();const frameBox=await frame.boundingBox();await page.mouse.dblclick(frameBox.x+frameBox.width/2,frameBox.y+frameBox.height/2);await page.locator('#objectTextEditor').fill('照明位置を確認');await page.locator('#objectFontNumber').fill('24');await page.locator('#objectTextColor').fill('#2563eb');await page.locator('#commitObjectText').click();
 const old=(await note(page)).screens[0].elements[0],box=old.callout.box.map((v,i)=>v*(i%2?old.h:old.w));const tip=page.locator('.callout-handle[data-index="0"]'),bounds=await tip.boundingBox();await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);await page.mouse.down();await page.mouse.move(bounds.x-50,bounds.y+60);await page.mouse.up();const changed=(await note(page)).screens[0].elements[0],next=changed.callout.box.map((v,i)=>v*(i%2?changed.h:changed.w));expect(changed.x+next[0]).toBeCloseTo(old.x+box[0],3);expect(changed.y+next[1]).toBeCloseTo(old.y+box[1],3);expect(changed.text).toBe('照明位置を確認');expect(changed.font).toBe(24);expect(changed.color).toBe('#2563eb');expect(Date.parse(changed.updatedAt)).toBeGreaterThanOrEqual(Date.parse(old.updatedAt));
 const saved=await note(page);await load(page,saved);expect(await note(page)).toEqual(saved);await page.locator('#layers button.layer').first().click();await page.locator('#pW').fill(String(changed.w+40));await page.locator('#pW').blur();expect((await note(page)).screens[0].elements[0].w).toBeCloseTo(changed.w+40);await page.screenshot({path:info.outputPath('callout-text-and-handles.png')});
});
test('PDF options export author and modification dates for callout and comment in both modes',async({page},info)=>{
 await callout(page);await page.locator('#pPdfComment').fill('調整内容');await page.locator('#pdfExportOptions').evaluate(n=>n.open=true);await settingsControl(page,'#pdfAuthor').fill('設備担当 山田');const original=await note(page);
 for(const mode of ['normal','editable']){await selectToolbar(page.locator('#pdfExportMode'),mode);const saved=await save(page,'exportPdf'),doc=await PDFDocument.load(saved.bytes,{updateMetadata:false});expect(doc.getAuthor()).toBe('設備担当 山田');const annotations=doc.getPage(0).node.Annots()?.asArray()||[];expect(annotations.length).toBe(mode==='editable'?2:0);for(const ref of annotations){const a=doc.context.lookup(ref,PDFDict);expect(a.lookup(N('T')).decodeText()).toBe('設備担当 山田');expect(a.lookup(N('M')).decodeText()).toMatch(/^D:\d{14}Z$/);expect(a.lookup(N('CreationDate')).decodeText()).toMatch(/^D:\d{14}Z$/)}if(mode==='editable'){const a=doc.context.lookup(annotations[0],PDFDict);expect(a.lookup(N('IT')).decodeText()).toBe('FreeTextCallout');expect(a.lookup(N('CL')).size()).toBe(6);expect(a.lookup(N('RD')).size()).toBe(4)}await info.attach('callout-'+mode+'.pdf',{body:saved.bytes,contentType:'application/pdf'})}
 expect(await note(page)).toEqual(original);await load(page,original);await expect(page.locator('#pdfAuthor')).toHaveValue('設備担当 山田');
});
