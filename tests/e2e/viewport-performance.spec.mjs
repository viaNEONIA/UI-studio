import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {clickToolbar,expandEditorPanels,settingsControl} from './editor-panels.mjs';

async function saved(page){
 const pending=page.waitForEvent('download');
 await clickToolbar(page.locator('#saveJson'));
 return JSON.parse(await readFile(await(await pending).path(),'utf8'));
}
test('1000 annotations keep their DOM, selection and saved data during viewport-only operations',async({page},info)=>{
 test.setTimeout(90000);
 await page.goto('/');await expandEditorPanels(page);
 const elements=Array.from({length:1000},(_,i)=>({
  id:'note-'+i,type:i===999?'arrow':i%3===0?'circle':i%3===1?'box':'text',
  name:'注記 '+i,x:40+(i%25)*110,y:40+Math.floor(i/25)*50,w:90,h:35,text:'点検 '+i,
  bg:'#dbeafe',color:'#172235',font:16,radius:0,stroke:'#172235',strokeWidth:3,
  ...(i===999?{points:[[0,0],[1,1]],endCap:'arrow'}:{})
 }));
 const project={version:1,width:3000,height:2200,screens:[{id:'s',name:'試験',elements}]};
 await page.locator('#file').setInputFiles({name:'1000.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(project))});
 await expect(page.locator('#device > .element')).toHaveCount(1000);
 await page.locator('#layers button.layer').first().click();
 await expect(page.locator('[data-id="note-999"]')).toHaveClass(/selected/);
 const before=await saved(page);
 await expect(page.locator('#recoveryStatus')).toContainText('保存済み');
 await page.evaluate(()=>{
  window.viewportNodes=[...document.querySelectorAll('#device > .element,#layers .layer-row')];
  window.viewportSaveChanges=0;
  const observer=new MutationObserver(records=>window.viewportSaveChanges+=records.length);
  observer.observe(document.querySelector('#recoveryStatus'),{childList:true,subtree:true,characterData:true});
 });
 await settingsControl(page,'#zoom').selectOption('1');
 const metrics=await page.evaluate(()=>{
  const w=document.querySelector('#workspace'),r=w.getBoundingClientRect(),start=performance.now();
  for(let i=0;i<20;i++)w.dispatchEvent(new WheelEvent('wheel',{deltaY:i%2===0?-70:70,clientX:r.left+w.clientWidth/2,clientY:r.top+w.clientHeight/2,cancelable:true}));
  return {wheelEvents:20,elapsedMs:Math.round(performance.now()-start)};
 });
 await page.locator('#meetingZoomIn').click();
 await page.locator('#meetingZoomOut').click();
 await page.locator('#meetingFit').click();
 await page.setViewportSize({width:1320,height:1000});
 await page.waitForFunction(()=>{
  const w=document.querySelector('#workspace'),z=Number(document.querySelector('#zoom').value);
  return Math.abs(z-Math.min(1,Math.max(.001,(w.clientWidth-96)/3000),Math.max(.001,(w.clientHeight-96)/2200)))<1e-8;
 });
 const result=await page.evaluate(()=>{
  const now=[...document.querySelectorAll('#device > .element,#layers .layer-row')],z=Number(document.querySelector('#zoom').value);
  return {preserved:now.filter((node,i)=>node===window.viewportNodes[i]).length,count:now.length,saveChanges:window.viewportSaveChanges,hit:Number(document.querySelector('[data-id="note-999"] .line-hit').getAttribute('stroke-width')),vertex:document.querySelector('[data-id="note-999"] .vertex').getBoundingClientRect().width,z};
 });
 expect(result.count).toBe(2000);expect(result.preserved).toBe(2000);
 expect(result.saveChanges).toBe(0);
 expect(result.hit).toBeCloseTo(Math.max(3,12/result.z),5);
 expect(result.vertex).toBeCloseTo(10.5,0);
 await expect(page.locator('[data-id="note-999"]')).toHaveClass(/selected/);
 expect(await saved(page)).toEqual(before);
 await info.attach('viewport-metrics',{body:JSON.stringify({...metrics,...result},null,2),contentType:'application/json'});
});
