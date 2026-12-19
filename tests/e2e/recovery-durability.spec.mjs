import {test,expect,chromium} from '@playwright/test';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {clickToolbar,expandEditorPanels} from './editor-panels.mjs';

const note={version:1,width:640,height:480,screens:[{id:'page-1',name:'試験用図面',elements:[{id:'memo',name:'Memo',type:'text',x:20,y:40,w:220,h:60,text:'最初の注記',font:20,bg:'transparent',color:'#172235',radius:0}]}]};
async function saved(page){
 const download=page.waitForEvent('download');
 await clickToolbar(page.locator('#saveJson'));
 return JSON.parse(await readFile(await(await download).path(),'utf8'));
}
async function persisted(page){
 return page.evaluate(async()=>{
  const storage=window.KaigiNoteRecovery,db=await storage.openRecovery(indexedDB);
  try{const data=await storage.readLatest(db);return data?JSON.parse(data):null}
  finally{db.close()}
 });
}
async function loadNote(page){
 await expandEditorPanels(page);
 await page.locator('#file').setInputFiles({name:'crash-test.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(note))});
 await page.locator('#layers .layer').filter({hasText:'Memo'}).click();
 await expect(page.locator('#pText')).toHaveValue('最初の注記');
 await expect(page.locator('#recoveryStatus')).toContainText('保存済み');
}
test('a pending manual file save cannot overwrite newer recovery data',async({page})=>{
 await page.goto('/');await loadNote(page);
 const original=await saved(page);
 await page.evaluate(()=>{
  window.showSaveFilePicker=()=>new Promise(resolve=>{window.finishPicker=()=>resolve({async createWritable(){return {async write(data){window.manualFile=JSON.parse(data)},async close(){},async abort(){}}}})});
 });
 await page.locator('#manualSave').click();
 await expect.poll(()=>page.evaluate(()=>typeof window.finishPicker)).toBe('function');
 // Read the status in the same event task to avoid depending on CI timing.
 const pending=await page.locator('#pText').evaluate(input=>{
  input.value='保存待ち中の新しい注記';input.dispatchEvent(new Event('input',{bubbles:true}));
  return document.querySelector('#recoveryStatus').textContent;
 });
 expect(pending).toContain('保存待ち');
 const latest=await saved(page);
 expect(latest.screens[0].elements[0].text).toBe('保存待ち中の新しい注記');
 await expect.poll(()=>persisted(page)).toEqual(latest);
 await page.evaluate(()=>window.finishPicker());
 await expect(page.locator('#meetingStatus')).toContainText('手動保存');
 expect(await page.evaluate(()=>window.manualFile)).toEqual(original);
 expect(await persisted(page)).toEqual(latest);
 await expect(page.locator('#recoveryStatus')).toContainText('保存済み');
});

// Launch an isolated, dedicated Chromium instance. Never kill the Playwright
// worker or an existing user's browser. Linux CI supports process-group SIGKILL.
async function launchIsolated(profile){
 await rm(join(profile,'DevToolsActivePort'),{force:true});
 const child=spawn(process.env.CHROMIUM_PATH||chromium.executablePath(),[
  '--headless=new','--no-sandbox','--disable-dev-shm-usage','--disable-background-networking',
  '--no-first-run','--no-default-browser-check','--remote-debugging-port=0',
  '--remote-debugging-address=127.0.0.1','--user-data-dir='+profile,'about:blank'
 ],{detached:true,stdio:['ignore','ignore','pipe']});
 let stderr='',failure=null,killed=false;
 child.stderr.on('data',chunk=>{stderr=(stderr+chunk).slice(-8000)});
 child.on('error',error=>{failure=error});
 async function kill(){
  if(killed||!child.pid)return;
  killed=true;
  const exited=child.exitCode!==null||child.signalCode!==null;
  const done=exited?Promise.resolve():once(child,'exit');
  try{process.kill(-child.pid,'SIGKILL')}catch(error){if(error.code!=='ESRCH')throw error}
  await done;
 }
 try{
  let port;
  await expect.poll(async()=>{
   if(failure||child.exitCode!==null||child.signalCode!==null)throw Error('Chromium launch failed: '+(failure||stderr));
   const active=await readFile(join(profile,'DevToolsActivePort'),'utf8').catch(()=>null);
   port=Number(active?.split('\n')[0]);return Number.isInteger(port)&&port>0;
  },{timeout:20000}).toBe(true);
  const browser=await chromium.connectOverCDP('http://127.0.0.1:'+port);
  return {browser,child,kill};
 }catch(error){await kill();throw error}
}
test('standalone note restores the committed IndexedDB record after a real browser SIGKILL',async()=>{
 test.skip(process.platform!=='linux','Linux process-group crash test; Windows manual validation is separate');
 test.setTimeout(120000);
 const profile=await mkdtemp(join(tmpdir(),'kaigi-crash-'));
 const url=pathToFileURL(resolve('dist/index.html')).href;
 let instance;
 try{
  instance=await launchIsolated(profile);
  const page=await instance.browser.contexts()[0].newPage();
  await page.setViewportSize({width:1440,height:1100});
  await page.goto(url);await loadNote(page);
  await page.locator('#pText').fill('強制終了直前の保存済み注記');
  const committed=await saved(page);
  expect(committed.screens[0].elements[0].text).toBe('強制終了直前の保存済み注記');
  await expect.poll(()=>persisted(page),{timeout:15000}).toEqual(committed);
  await expect(page.locator('#recoveryStatus')).toContainText('保存済み');
  // No close(), reload(), or pagehide is requested before terminating the process.
  await instance.kill();
  expect(instance.child.signalCode).toBe('SIGKILL');
  instance=await launchIsolated(profile);
  const restored=await instance.browser.contexts()[0].newPage();
  await restored.setViewportSize({width:1440,height:1100});
  await restored.goto(url);
  await expect(restored.locator('#startupChoices')).toBeVisible({timeout:20000});
  expect(await persisted(restored)).toEqual(committed);
  await restored.locator('#startupRestore').click();
  await expandEditorPanels(restored);
  expect(await saved(restored)).toEqual(committed);
 }finally{
  if(instance)await instance.kill();
  await rm(profile,{recursive:true,force:true,maxRetries:5,retryDelay:200});
 }
});

test('hiding the document starts pending recovery without waiting for the debounce',async({page})=>{
 await page.goto('/');await loadNote(page);
 const result=await page.evaluate(()=>{
  let puts=0;const put=IDBObjectStore.prototype.put;
  IDBObjectStore.prototype.put=function(...args){puts++;return put.apply(this,args)};
  try{
   const input=document.querySelector('#pText');
   input.value='非表示前の最新注記';input.dispatchEvent(new Event('input',{bubbles:true}));
   const pending=document.querySelector('#recoveryStatus').textContent,before=puts;
   Object.defineProperty(document,'visibilityState',{configurable:true,value:'hidden'});
   document.dispatchEvent(new Event('visibilitychange'));
   return {pending,before,after:puts};
  }finally{delete document.visibilityState;IDBObjectStore.prototype.put=put}
 });
 expect(result.pending).toContain('保存待ち');expect(result.before).toBe(0);expect(result.after).toBe(1);
 await expect.poll(async()=>(await persisted(page))?.screens[0].elements[0].text).toBe('非表示前の最新注記');
 await expect(page.locator('#recoveryStatus')).toContainText('保存済み');
});
