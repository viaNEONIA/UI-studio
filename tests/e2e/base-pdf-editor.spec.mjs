import {test,expect} from '@playwright/test';
import {PDFDocument,degrees,rgb,StandardFonts} from 'pdf-lib';
import {readFile} from 'node:fs/promises';
import {gunzipSync} from 'node:zlib';
import {alignedFontkit} from '../../src/pdf-fontkit.mjs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {clickToolbar,expandEditorPanels,selectToolbar,settingsControl} from './editor-panels.mjs';
import {getDocument} from 'pdfjs-dist/legacy/build/pdf.mjs';
import {inspectSimplePaths} from '../../src/pdf-simple-path-edit.mjs';
async function sample(unsupported=false){
 const doc=await PDFDocument.create(),p=doc.addPage([300,200]);p.setCropBox(10,10,280,180);p.setRotation(degrees(90));
 p.drawLine({start:{x:20,y:30},end:{x:40,y:30},color:rgb(0,0,0),thickness:1});
 p.drawRectangle({x:50,y:60,width:30,height:30,color:rgb(1,0,0)});
 if(unsupported)p.drawText('unsupported',{x:100,y:100,rotate:degrees(90),font:await doc.embedFont(StandardFonts.Helvetica)});
 const other=doc.addPage([300,200]);other.drawRectangle({x:20,y:30,width:10,height:10,color:rgb(0,0,1)});
 return Buffer.from(await doc.save());
}
async function saveNote(page){
 const pending=page.waitForEvent('download');await clickToolbar(page.locator('#saveJson'));
 return JSON.parse(await readFile(await(await pending).path(),'utf8'));
}
async function importPDF(page,bytes){
 await page.locator('#documentFile').setInputFiles({name:'base.pdf',mimeType:'application/pdf',buffer:bytes});
 await expect(page.locator('#meetingStatus')).toContainText('取り込みました',{timeout:60000});
}
async function openTrial(page){
 await page.locator('#quickSettingsPanel').click();
 await page.locator('#basePDFEdit').evaluate(n=>{for(let p=n.parentElement;p&&p.tagName!=='DIALOG';p=p.parentElement)if(p.tagName==='DETAILS')p.open=true});
 await page.locator('#basePDFEdit').click();
 await expect(page.locator('#basePDFEditor')).toBeVisible();
 await expect(page.locator('#basePDFClose')).toBeEnabled({timeout:60000});
}
async function closeTrial(page){
 await page.locator('#basePDFClose').click();await expect(page.locator('#basePDFEditor')).toHaveCount(0);
 if(await page.locator('#screenSettingsDialog').evaluate(n=>n.open))await page.locator('#closeScreenSettings').click();
}
test('standalone trial moves rotated path in screen coordinates, deletes another path, downloads separately and leaves note unchanged',async({page})=>{
 await page.goto(pathToFileURL(resolve('dist/index.html')).href);await expandEditorPanels(page);
 const requests=[];page.on('request',r=>{if(/^https?:/.test(r.url()))requests.push(r.url())});
 const bytes=await sample();await importPDF(page,bytes);
 const before=await saveNote(page);expect(Object.values(before.pdfSources)).toEqual([bytes.toString('base64')]);
 await openTrial(page);await expect(page.locator('#basePDFStatus')).toContainText('編集候補 2 件');
 await expect(page.locator('#basePDFDownload')).toBeDisabled();
 const stage=page.locator('#basePDFStage'),rect=await stage.boundingBox();
 await stage.click({position:{x:rect.width*65/180,y:rect.height*55/280}});
 await expect(page.locator('#basePDFPath')).toHaveValue('path-1');await expect(page.locator('#basePDFHighlight')).toBeVisible();
 await page.locator('#basePDFMoveX').fill('20');await page.locator('#basePDFMoveY').fill('10');await page.locator('#basePDFMove').click();
 await expect(page.locator('#basePDFStatus')).toContainText('試験編集済み',{timeout:60000});
 await page.locator('#basePDFPath').selectOption('path-0');await page.locator('#basePDFDelete').click();
 await expect(page.locator('#basePDFStatus')).toContainText('編集候補 1 件',{timeout:60000});
 const pending=page.waitForEvent('download');await page.locator('#basePDFDownload').click();
 const output=new Uint8Array(await readFile(await(await pending).path()));
 expect((await inspectSimplePaths(output,1)).paths.map(p=>p.bounds)).toEqual([[60,80,90,110]]);
 expect((await inspectSimplePaths(output,2)).paths).toEqual((await inspectSimplePaths(bytes,2)).paths);
 await page.locator('#basePDFReset').click();await expect(page.locator('#basePDFStatus')).toContainText('編集候補 2 件',{timeout:60000});
 await expect(page.locator('#basePDFDownload')).toBeDisabled();
 await closeTrial(page);expect(await saveNote(page)).toEqual(before);expect(requests).toEqual([]);
});
test('unsupported mixed PDF disables all edits and leaves normal note usable',async({page})=>{
 await page.goto('/');await expandEditorPanels(page);await importPDF(page,await sample(true));const before=await saveNote(page);
 await openTrial(page);await expect(page.locator('#basePDFStatus')).toContainText('試験編集できません');
 for(const id of ['basePDFPath','basePDFMove','basePDFDelete','basePDFReset','basePDFDownload'])await expect(page.locator('#'+id)).toBeDisabled();
 await closeTrial(page);expect(await saveNote(page)).toEqual(before);
});

test('trial selects and edits individual placements of an image without replacing the note source',async({page})=>{
 const doc=await PDFDocument.create(),p=doc.addPage([240,200]),image=await doc.embedPng('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAABHNCSVQICAgIfAhkiAAAAAFzUkdCAK7OHOkAAAANSURBVAiZY/jPwPAfAAUAAf+rzjaJAAAAAElFTkSuQmCC');
 p.drawRectangle({x:10,y:10,width:20,height:20});
 p.drawImage(image,{x:40,y:40,width:30,height:30});
 p.drawImage(image,{x:130,y:40,width:20,height:20});
 const bytes=Buffer.from(await doc.save());
 await page.goto('/');await expandEditorPanels(page);await importPDF(page,bytes);const before=await saveNote(page);
 await openTrial(page);await expect(page.locator('#basePDFStatus')).toContainText('編集候補 3 件');
 await expect(page.locator('#basePDFPath option[value="path-1"]')).toContainText('画像');
 await page.locator('#basePDFPath').selectOption('path-1');
 await page.locator('#basePDFMoveX').fill('50');await page.locator('#basePDFMove').click();
 await expect(page.locator('#basePDFStatus')).toContainText('試験編集済み',{timeout:60000});
 await page.locator('#basePDFPath').selectOption('path-2');await page.locator('#basePDFDelete').click();
 await expect(page.locator('#basePDFStatus')).toContainText('編集候補 2 件',{timeout:60000});
 const pending=page.waitForEvent('download');await page.locator('#basePDFDownload').click();
 const output=new Uint8Array(await readFile(await(await pending).path()));
 expect((await inspectSimplePaths(output,1)).paths.map(p=>[p.kind,p.bounds])).toEqual([['rectangle',[10,10,30,30]],['image',[90,40,120,70]]]);
 await page.locator('#basePDFReset').click();await expect(page.locator('#basePDFStatus')).toContainText('編集候補 3 件',{timeout:60000});
 await closeTrial(page);expect(await saveNote(page)).toEqual(before);
});

test('trial edits standard text, moves it and preserves original note and other text',async({page})=>{
 const doc=await PDFDocument.create(),p=doc.addPage([300,200]),font=await doc.embedFont(StandardFonts.Helvetica);
 p.drawText('OLD 123',{x:30,y:70,size:12,font});p.drawText('Keep',{x:150,y:110,size:12,font});
 const bytes=Buffer.from(await doc.save());await page.goto('/');await expandEditorPanels(page);await importPDF(page,bytes);const before=await saveNote(page);
 await openTrial(page);await expect(page.locator('#basePDFStatus')).toContainText('編集候補 2 件');
 await page.locator('#basePDFPath').selectOption('path-0');await expect(page.locator('#basePDFText')).toHaveValue('OLD 123');
 await page.locator('#basePDFText').fill('日本語');await page.locator('#basePDFReplaceText').click();await expect(page.locator('#basePDFStatus')).toContainText('ASCII');
 await page.locator('#basePDFText').fill('NEW 456');await page.locator('#basePDFReplaceText').click();await expect(page.locator('#basePDFStatus')).toContainText('試験編集済み',{timeout:60000});
 await page.locator('#basePDFPath').selectOption('path-0');await expect(page.locator('#basePDFText')).toHaveValue('NEW 456');
 await page.locator('#basePDFMoveX').fill('10');await page.locator('#basePDFMoveY').fill('20');await page.locator('#basePDFMove').click();await expect(page.locator('#basePDFStatus')).toContainText('試験編集済み',{timeout:60000});
 const pending=page.waitForEvent('download');await page.locator('#basePDFDownload').click();const output=new Uint8Array(await readFile(await(await pending).path()));
 const initial=await inspectSimplePaths(bytes,1),result=await inspectSimplePaths(output,1);expect(result.paths.map(p=>p.text)).toEqual(['NEW 456','Keep']);
 expect(result.paths[0].bounds[0]).toBeCloseTo(initial.paths[0].bounds[0]+10);expect(result.paths[0].bounds[1]).toBeCloseTo(initial.paths[0].bounds[1]-20);
 expect(result.paths[1]).toEqual(initial.paths[1]);
 await page.locator('#basePDFReset').click();await expect(page.locator('#basePDFStatus')).toContainText('原本',{timeout:60000});await closeTrial(page);expect(await saveNote(page)).toEqual(before);
});

test('trial Japanese subset text reuses existing glyphs, rejects missing characters and leaves the note unchanged',async({page})=>{
 const doc=await PDFDocument.create(),p=doc.addPage([300,200]);doc.registerFontkit(alignedFontkit);
 const font=await doc.embedFont(gunzipSync(await readFile(new URL('../../assets/KaigiNoteSansJP.ttf.gz',import.meta.url))),{subset:true});
 p.drawText('照明 φ 確認',{x:20,y:100,size:12,font});p.drawText('変更',{x:180,y:130,size:12,font});
 const bytes=Buffer.from(await doc.save());await page.goto('/');await expandEditorPanels(page);await importPDF(page,bytes);const before=await saveNote(page);
 await openTrial(page);await expect(page.locator('#basePDFStatus')).toContainText('編集候補 2 件');
 await page.locator('#basePDFPath').selectOption('path-0');await expect(page.locator('#basePDFText')).toHaveValue('照明 φ 確認');
 await expect(page.locator('#basePDFTextHint')).toContainText('収録字形');
 await page.locator('#basePDFText').fill('未登録');await page.locator('#basePDFReplaceText').click();await expect(page.locator('#basePDFStatus')).toContainText('未収録');
 await page.locator('#basePDFText').fill('変更 φ 確認');await page.locator('#basePDFReplaceText').click();await expect(page.locator('#basePDFStatus')).toContainText('試験編集済み',{timeout:60000});
 const pending=page.waitForEvent('download');await page.locator('#basePDFDownload').click();const output=new Uint8Array(await readFile(await(await pending).path()));
 expect((await inspectSimplePaths(output,1)).paths.map(p=>p.text)).toEqual(['変更 φ 確認','変更']);
 await page.locator('#basePDFReset').click();await expect(page.locator('#basePDFStatus')).toContainText('原本',{timeout:60000});await closeTrial(page);expect(await saveNote(page)).toEqual(before);
});

test('trial undo redo restores exact downloaded bytes, returns to original and clears branched redo',async({page})=>{
 const bytes=await sample();await page.goto('/');await expandEditorPanels(page);await importPDF(page,bytes);const before=await saveNote(page);
 await openTrial(page);await expect(page.locator('#basePDFHistoryStatus')).toContainText('履歴 0 / 0');
 for(const id of ['basePDFUndo','basePDFRedo'])await expect(page.locator('#'+id)).toBeDisabled();
 async function output(){const pending=page.waitForEvent('download');await page.locator('#basePDFDownload').click();return readFile(await(await pending).path())}
 await page.locator('#basePDFPath').selectOption('path-1');await page.locator('#basePDFMoveX').fill('20');await page.locator('#basePDFMove').click();
 await expect(page.locator('#basePDFHistoryStatus')).toContainText('履歴 1 / 1',{timeout:60000});const moved=await output();
 await page.locator('#basePDFPath').selectOption('path-0');await page.locator('#basePDFDelete').click();
 await expect(page.locator('#basePDFHistoryStatus')).toContainText('履歴 2 / 2',{timeout:60000});const deleted=await output();
 await page.locator('#basePDFUndo').click();await expect(page.locator('#basePDFHistoryStatus')).toContainText('履歴 1 / 2',{timeout:60000});expect(await output()).toEqual(moved);
 await page.locator('#basePDFRedo').click();await expect(page.locator('#basePDFHistoryStatus')).toContainText('履歴 2 / 2',{timeout:60000});expect(await output()).toEqual(deleted);
 await page.locator('#basePDFUndo').click();await expect(page.locator('#basePDFHistoryStatus')).toContainText('履歴 1 / 2',{timeout:60000});
 await page.locator('#basePDFUndo').click();await expect(page.locator('#basePDFHistoryStatus')).toContainText('履歴 0 / 2',{timeout:60000});
 await expect(page.locator('#basePDFDownload')).toBeDisabled();await expect(page.locator('#basePDFRedo')).toBeEnabled();
 await page.locator('#basePDFPath').selectOption('path-0');await page.locator('#basePDFDelete').click();
 await expect(page.locator('#basePDFHistoryStatus')).toContainText('履歴 1 / 1',{timeout:60000});await expect(page.locator('#basePDFRedo')).toBeDisabled();
 await page.locator('#basePDFReset').click();await expect(page.locator('#basePDFHistoryStatus')).toContainText('履歴 0 / 0',{timeout:60000});
 await closeTrial(page);expect(await saveNote(page)).toEqual(before);
});

test('saved trial journal survives JSON, ZIP and recovery with original PDF and redo branch intact',async({page})=>{
 test.setTimeout(120000);
 const bytes=await sample();await page.goto('/');await expandEditorPanels(page);await importPDF(page,bytes);const before=await saveNote(page);
 await openTrial(page);
 await page.locator('#basePDFPath').selectOption('path-1');await page.locator('#basePDFMoveX').fill('20');await page.locator('#basePDFMove').click();
 await expect(page.locator('#basePDFHistoryStatus')).toContainText('履歴 1 / 1');
 const output=async()=>{const pending=page.waitForEvent('download');await page.locator('#basePDFDownload').click();return readFile(await(await pending).path())};
 const moved=await output();
 await page.locator('#basePDFPath').selectOption('path-0');await page.locator('#basePDFDelete').click();await expect(page.locator('#basePDFHistoryStatus')).toContainText('履歴 2 / 2');
 const deleted=await output();await page.locator('#basePDFUndo').click();await expect(page.locator('#basePDFHistoryStatus')).toContainText('履歴 1 / 2');
 await page.locator('#basePDFSaveHistory').click();await expect(page.locator('#basePDFStatus')).toContainText('編集履歴をノートに保存しました');await closeTrial(page);
 const note=await saveNote(page),id=Object.keys(before.pdfSources)[0];
 expect(note.pdfEditHistories[id].cursor).toBe(1);
 const {pdfEditHistories,...unchanged}=note;expect(unchanged).toEqual(before);
 await expect.poll(()=>page.evaluate(async()=>{const r=window.KaigiNoteRecovery,db=await r.openRecovery(indexedDB);try{return JSON.parse(await r.readLatest(db))?.pdfEditHistories}finally{db.close()}})).toEqual(pdfEditHistories);
 const zp=page.waitForEvent('download');await clickToolbar(page.locator('#backupZip'));const zip=await readFile(await(await zp).path());
 for(const file of [{name:'note.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(note))},{name:'note.zip',mimeType:'application/zip',buffer:zip}]){
  await page.locator('#file').setInputFiles({name:'original.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(before))});await expect(page.locator('#file')).toHaveValue('');expect(await saveNote(page)).toEqual(before);
  await page.locator('#file').setInputFiles(file);await expect(page.locator('#file')).toHaveValue('');expect(await saveNote(page)).toEqual(note);
  await openTrial(page);await expect(page.locator('#basePDFHistoryStatus')).toContainText('履歴 1 / 2');expect(await output()).toEqual(moved);await closeTrial(page);
 }
 await expect.poll(()=>page.evaluate(async()=>{const r=window.KaigiNoteRecovery,db=await r.openRecovery(indexedDB);try{return JSON.parse(await r.readLatest(db))?.pdfEditHistories}finally{db.close()}})).toEqual(pdfEditHistories);
 await page.reload();await page.locator('#startupRestore').click();await expandEditorPanels(page);await openTrial(page);
 expect(await output()).toEqual(moved);await page.locator('#basePDFRedo').click();await expect(page.locator('#basePDFHistoryStatus')).toContainText('履歴 2 / 2');expect(await output()).toEqual(deleted);
 await page.locator('#basePDFReset').click();await expect(page.locator('#basePDFHistoryStatus')).toContainText('履歴 0 / 0');
 await page.locator('#basePDFSaveHistory').click();await expect(page.locator('#basePDFStatus')).toContainText('編集履歴をノートに保存しました');await closeTrial(page);
 expect(await saveNote(page)).toEqual(before);
});

test('explicit PDF export includes saved trial edits and preserves original export and note',async({page})=>{
 test.setTimeout(120000);
 const doc=await PDFDocument.create(),p=doc.addPage([300,200]),font=await doc.embedFont(StandardFonts.Helvetica);
 p.drawText('ORIGINAL',{x:20,y:100,size:16,font});
 await page.goto('/');await expandEditorPanels(page);await importPDF(page,Buffer.from(await doc.save()));
 const before=await saveNote(page);
 before.screens[0].elements.push({id:'memo',type:'text',name:'memo',x:20,y:20,w:150,h:30,font:16,text:'NOTE',bg:'transparent',color:'#000000',radius:0});
 await page.locator('#file').setInputFiles({name:'note.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(before))});await expect(page.locator('#file')).toHaveValue('');
 await openTrial(page);await page.locator('#basePDFPath').selectOption('path-0');await page.locator('#basePDFText').fill('EDITED');await page.locator('#basePDFReplaceText').click();
 await expect(page.locator('#basePDFHistoryStatus')).toContainText('履歴 1 / 1');await page.locator('#basePDFSaveHistory').click();await expect(page.locator('#basePDFStatus')).toContainText('編集履歴をノートに保存しました');await closeTrial(page);
 const note=await saveNote(page);
 async function output(mode){
  await selectToolbar(page.locator('#pdfExportMode'),mode);
  const pending=page.waitForEvent('download');await clickToolbar(page.locator('#exportPdf'));const download=await pending,bytes=await readFile(await download.path());
  const task=getDocument({data:Uint8Array.from(bytes),standardFontDataUrl:process.cwd()+'/node_modules/pdfjs-dist/standard_fonts/'});
  let text;try{const pdf=await task.promise;text=(await(await pdf.getPage(1)).getTextContent()).items.map(i=>i.str).join('').replace(/\s/g,'')}finally{await task.destroy()}
  return {text,name:download.suggestedFilename(),pdf:await PDFDocument.load(bytes)};
 }
 expect(await page.locator('#pdfExportMode').inputValue()).toBe('normal');
 const normal=await output('normal');expect(normal.text).toContain('ORIGINAL');expect(normal.text).toContain('NOTE');
 const edited=await output('normal-edited');expect(edited.name).toContain('試験編集反映');expect(edited.text).toContain('EDITED');expect(edited.text).toContain('NOTE');expect(edited.text).not.toContain('ORIGINAL');
 const editable=await output('editable-edited');expect(editable.text).toContain('EDITED');expect(editable.pdf.getPage(0).node.Annots().size()).toBe(1);
 expect(await saveNote(page)).toEqual(note);
 const id=Object.keys(note.pdfSources)[0],bad=structuredClone(note);bad.pdfEditHistories[id].entries[0].resultHash='0'.repeat(64);
 await page.locator('#file').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))});await expect(page.locator('#file')).toHaveValue('');
 const downloads=[];page.on('download',d=>downloads.push(d));
 await clickToolbar(page.locator('#exportPdf'));await expect(page.locator('#meetingStatus')).toContainText('再現結果が一致しません');expect(downloads).toHaveLength(0);
 expect(await saveNote(page)).toEqual(bad);
});

test('canvas switch displays verified saved edits, isolates other pages and leaves note data unchanged',async({page})=>{
 test.setTimeout(120000);
 const bytes=await sample();await page.goto('/');await expandEditorPanels(page);await importPDF(page,bytes);const original=await saveNote(page);
 await openTrial(page);await page.locator('#basePDFPath').selectOption('path-1');await page.locator('#basePDFDelete').click();
 await expect(page.locator('#basePDFHistoryStatus')).toContainText('履歴 1 / 1');await page.locator('#basePDFSaveHistory').click();await expect(page.locator('#basePDFStatus')).toContainText('編集履歴をノートに保存しました');await closeTrial(page);
 const saved=await saveNote(page),bg=page.locator('#device img.document-background');
 await settingsControl(page,'#showEditedPDF').check();
 await expect(bg).toHaveAttribute('data-edited-preview','ready',{timeout:60000});
 expect(await bg.getAttribute('src')).not.toBe(original.screens[0].background.src);
 expect(await bg.evaluate(async n=>{const c=document.createElement('canvas');c.width=n.naturalWidth;c.height=n.naturalHeight;const ctx=c.getContext('2d');ctx.drawImage(n,0,0);const d=ctx.getImageData(0,0,c.width,c.height).data;let red=0;for(let i=0;i<d.length;i+=4)if(d[i]>200&&d[i+1]<70&&d[i+2]<70)red++;return red})).toBe(0);
 await expect(page.locator('#exportPng')).toBeEnabled();await expect(page.locator('#exportHtml')).toBeDisabled();await expect(page.locator('#captureStamp')).toBeEnabled();
 const tile=page.locator('.pdf-background-render');
 await expect(tile).toHaveAttribute('data-source-mode','edited',{timeout:60000});
 await page.evaluate(()=>{const z=document.querySelector('#zoom'),o=document.createElement('option');o.value='4';z.append(o);z.value='4';z.dispatchEvent(new Event('change'));const w=document.querySelector('#workspace'),d=document.querySelector('#device').getBoundingClientRect(),r=w.getBoundingClientRect();w.scrollLeft+=d.left+d.width/2-(r.left+w.clientWidth/2);w.scrollTop+=d.top+d.height/2-(r.top+w.clientHeight/2)});
 await expect.poll(()=>tile.getAttribute('data-pixel-ratio').catch(()=>null)).toBe(String(4*await page.evaluate(()=>window.devicePixelRatio||1)));
 await expect(tile).toHaveAttribute('data-source-mode','edited');
 expect(await tile.evaluate(n=>{const d=n.getContext('2d').getImageData(0,0,n.width,n.height).data;let red=0;for(let i=0;i<d.length;i+=4)if(d[i]>200&&d[i+1]<70&&d[i+2]<70&&d[i+3]>200)red++;return red})).toBe(0);

 await page.locator('#nextPage').click();await expect(bg).toHaveAttribute('data-edited-preview','ready',{timeout:60000});
 expect(await bg.evaluate(n=>n.naturalWidth)).toBeGreaterThan(0);
 await page.locator('#previousPage').click();await expect(bg).toHaveAttribute('data-edited-preview','ready',{timeout:60000});
 await settingsControl(page,'#showEditedPDF').uncheck();await expect(bg).toHaveAttribute('src',original.screens[0].background.src);
 await expect(tile).toHaveAttribute('data-source-mode','original',{timeout:60000});
 await expect(page.locator('#exportPng')).toBeEnabled();expect(await saveNote(page)).toEqual(saved);
 const bad=structuredClone(saved),id=Object.keys(bad.pdfSources)[0];bad.pdfEditHistories[id].entries[0].resultHash='0'.repeat(64);
 await page.locator('#file').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))});await expect(page.locator('#file')).toHaveValue('');
 await settingsControl(page,'#showEditedPDF').check();await expect(bg).toHaveAttribute('data-edited-preview','error',{timeout:60000});await expect(bg).toHaveCSS('visibility','hidden');await expect(tile).toHaveCount(0);
 await settingsControl(page,'#showEditedPDF').uncheck();await expect(bg).toHaveAttribute('src',original.screens[0].background.src);expect(await saveNote(page)).toEqual(bad);
});

test('PNG and stamp capture use the displayed PDF source and never silently restore deleted elements',async({page})=>{
 test.setTimeout(120000);
 const doc=await PDFDocument.create(),p=doc.addPage([300,200]);p.drawRectangle({x:0,y:0,width:150,height:200,color:rgb(1,0,0)});p.drawRectangle({x:150,y:0,width:150,height:200,color:rgb(0,0,1)});
 await page.goto('/');await expandEditorPanels(page);await importPDF(page,Buffer.from(await doc.save()));
 await openTrial(page);await page.locator('#basePDFPath').selectOption('path-0');await page.locator('#basePDFDelete').click();await expect(page.locator('#basePDFHistoryStatus')).toContainText('履歴 1 / 1');await page.locator('#basePDFSaveHistory').click();await expect(page.locator('#basePDFStatus')).toContainText('編集履歴をノートに保存しました');await closeTrial(page);
 const note=await saveNote(page);
 async function colors(src){return page.evaluate(async src=>{const img=new Image();img.src=src;await img.decode();const c=document.createElement('canvas');c.width=img.width;c.height=img.height;const ctx=c.getContext('2d');ctx.drawImage(img,0,0);const a=ctx.getImageData(0,0,c.width,c.height).data;let red=0,blue=0,opaque=0;for(let i=0;i<a.length;i+=4){if(a[i+3]>200){opaque++;if(a[i]>200&&a[i+1]<70&&a[i+2]<70)red++;if(a[i+2]>200&&a[i]<70&&a[i+1]<70)blue++}}return {red,blue,opaque}},src)}
 async function png(){const pending=page.waitForEvent('download');await clickToolbar(page.locator('#exportPng'));const d=await pending;return {name:d.suggestedFilename(),...await colors('data:image/png;base64,'+(await readFile(await d.path())).toString('base64'))}}
 async function stamp(){if(!await page.locator('#stampTools').evaluate(n=>n.open))await page.locator('#quickStamp').click();await page.locator('#captureStamp').click();const r=await page.locator('.stamp-region').boundingBox();await page.mouse.move(r.x+r.width*.2,r.y+r.height*.2);await page.mouse.down();await page.mouse.move(r.x+r.width*.8,r.y+r.height*.8,{steps:8});await page.mouse.up();await expect(page.locator('#stampPreviewDialog')).toBeVisible()}
 const original=await png();expect(original.red).toBeGreaterThan(0);expect(original.blue).toBeGreaterThan(0);
 await settingsControl(page,'#showEditedPDF').check();await expect(page.locator('#device img.document-background')).toHaveAttribute('data-edited-preview','ready',{timeout:60000});
 const edited=await png();expect(edited.name).toContain('試験編集反映');expect(edited.red).toBe(0);expect(edited.blue).toBeGreaterThan(0);
 await stamp();const captured=await colors(await page.locator('#stampPreviewImage').getAttribute('src'));expect(captured.red).toBe(0);expect(captured.blue).toBeGreaterThan(0);
 await page.locator('#stampTransparent').check();expect((await colors(await page.locator('#stampPreviewImage').getAttribute('src'))).opaque).toBe(0);
 await page.locator('#cancelCapturedStamp').click();expect(await saveNote(page)).toEqual(note);
 await settingsControl(page,'#showEditedPDF').uncheck();await stamp();expect((await colors(await page.locator('#stampPreviewImage').getAttribute('src'))).red).toBeGreaterThan(0);await page.locator('#cancelCapturedStamp').click();
 const bad=structuredClone(note),id=Object.keys(bad.pdfSources)[0];bad.pdfEditHistories[id].entries[0].resultHash='0'.repeat(64);
 await page.locator('#file').setInputFiles({name:'bad.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(bad))});await expect(page.locator('#file')).toHaveValue('');
 await settingsControl(page,'#showEditedPDF').check();await expect(page.locator('#device img.document-background')).toHaveAttribute('data-edited-preview','error',{timeout:60000});
 const downloads=[];page.on('download',d=>downloads.push(d));await clickToolbar(page.locator('#exportPng'));await expect(page.locator('#meetingStatus')).toContainText('再現結果が一致しません');expect(downloads).toHaveLength(0);
});
