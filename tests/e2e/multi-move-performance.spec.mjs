import {test,expect} from '@playwright/test';
import {readFile} from 'node:fs/promises';
import {clickToolbar,expandEditorPanels} from './editor-panels.mjs';

async function save(page){
 const wait=page.waitForEvent('download');await clickToolbar(page.locator('#saveJson'));
 return JSON.parse(await readFile(await(await wait).path(),'utf8'));
}
const shape=(id,x,y,w,h,extra={})=>({id,type:'box',name:id,x,y,w,h,text:'注記',bg:'#dbeafe',color:'#172235',font:16,radius:0,...extra});
async function point(page,x,y){
 const rect=await page.locator('#device').boundingBox(),z=Number(await page.locator('#zoom').inputValue());
 return {x:rect.x+(x+2)*z,y:rect.y+(y+2)*z};
}
test('1000 annotations: marquee expands a 500-object group, then drag and undo preserve geometry',async({page},info)=>{
 test.setTimeout(90000);
 await page.goto('/');await expandEditorPanels(page);
 const elements=Array.from({length:1000},(_,i)=>shape('note-'+i,130+(i%25)*36,110+Math.floor(i/25)*24,26,18,i<500?{group:'large',locked:i===499}:{}));
 elements[0]=shape('note-0',20,20,75,55,{group:'large'});
 elements[1]={...elements[1],type:'compound',compoundWidth:26,compoundHeight:18,children:[shape('child-a',0,0,12,8),shape('child-b',13,9,12,8)]};
 const note={version:1,width:1200,height:1280,screens:[{id:'s',name:'大量注記',elements}]};
 await page.locator('#file').setInputFiles({name:'many.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(note))});
 await expect(page.locator('#device>.element')).toHaveCount(1000);
 await page.locator('#snapOn').uncheck();
 await page.locator('#meetingFit').click();
 const a=await point(page,5,5),b=await point(page,105,90);
 await page.mouse.move(a.x,a.y);await page.mouse.down();await page.mouse.move(b.x,b.y,{steps:8});await page.mouse.up();
 await expect(page.locator('#device>.element.selected,#device>.element.multi')).toHaveCount(499);
 await expect(page.locator('[data-id="note-499"]')).not.toHaveClass(/selected|multi/);
 const before=await save(page);
 const start=await point(page,45,44),z=Number(await page.locator('#zoom').inputValue());
 await page.mouse.move(start.x,start.y);await page.mouse.down();
 await page.evaluate(()=>{
  window.compoundChild=document.querySelector('[data-id="note-1"]').firstElementChild;
  window.presetNodes=[...document.querySelector('#propertyPreset').children];
 });
 const started=performance.now();
 await page.mouse.move(start.x+30*z,start.y+40*z,{steps:20});
 const elapsedMs=performance.now()-started;
 // Pointermove updates geometry but must not reconstruct compound children or inspector choices.
 const live=await page.evaluate(()=>({compound:document.querySelector('[data-id="note-1"]').firstElementChild===window.compoundChild,presets:[...document.querySelector('#propertyPreset').children].every((n,i)=>n===window.presetNodes[i]),x:Number(document.querySelector('#pX').value),y:Number(document.querySelector('#pY').value)}));
 expect(live.compound).toBe(true);expect(live.presets).toBe(true);
 expect(Math.abs(live.x-elements[498].x-30)).toBeLessThan(2/z);expect(Math.abs(live.y-elements[498].y-40)).toBeLessThan(2/z);
 await page.mouse.up();
 const after=await save(page);
 const geometry=p=>p.screens[0].elements.map(e=>[e.id,e.x,e.y,e.w,e.h]);
 const dx=after.screens[0].elements[0].x-before.screens[0].elements[0].x,dy=after.screens[0].elements[0].y-before.screens[0].elements[0].y;
 expect(Math.abs(dx-30)).toBeLessThan(2/z);expect(Math.abs(dy-40)).toBeLessThan(2/z);
 for(let i=0;i<1000;i++){const old=before.screens[0].elements[i],e=after.screens[0].elements[i],offset=i<499;expect(e.x).toBeCloseTo(old.x+(offset?dx:0),6);expect(e.y).toBeCloseTo(old.y+(offset?dy:0),6);expect([e.w,e.h]).toEqual([old.w,old.h])}
 expect(after.screens[0].elements[1].children).toEqual(before.screens[0].elements[1].children);
 await page.locator('#undo').click();expect(geometry(await save(page))).toEqual(geometry(before));
 await page.locator('#redo').click();expect(geometry(await save(page))).toEqual(geometry(after));
 await info.attach('multi-move-metrics',{body:JSON.stringify({objects:1000,selected:499,steps:20,elapsedMs:Math.round(elapsedMs)},null,2),contentType:'application/json'});
});
