import { test, expect } from '@playwright/test';

const shape=(id,x,y,locked=false)=>({id,type:'box',name:id,x,y,w:60,h:50,text:'',bg:'#ffffff',color:'#172235',font:16,radius:0,locked});
const callout={...shape('callout',100,100),type:'text',w:300,h:240,text:'確認事項',stroke:'#ff0000',strokeWidth:2,callout:{box:[.6,.1,.35,.25],points:[[.05,.9],[.5,.225],[.6,.225]]}};
async function load(page,lockedBackground=false){
 await page.goto('/');
 await page.locator('#startupBegin').click();
 await expect(page.locator('#startupDialog')).not.toBeVisible();
 const note={version:1,width:600,height:500,screens:[{id:'s1',name:'ページ 1',elements:[shape('under',300,270),shape('second',70,360),shape('locked',170,360,true),callout]}]};
 if(lockedBackground)note.screens[0].background={name:'固定背景',src:'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=',x:0,y:0,w:600,h:500,opacity:1,visible:true,locked:true};
 await page.locator('#file').setInputFiles({name:'selection.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(note))});
 await expect(page.locator('[data-id="under"]')).toBeVisible();
 await page.locator('#meetingFit').click();
}
async function point(page,x,y){
 return page.locator('#device').evaluate((n,[x,y])=>{const r=n.getBoundingClientRect(),z=r.width/n.offsetWidth;return {x:r.left+(x+2)*z,y:r.top+(y+2)*z}},[x,y]);
}
async function click(page,x,y){const p=await point(page,x,y);await page.mouse.click(p.x,p.y)}
test('settings dialog and toolbar use existing controls',async({page})=>{
 await load(page);
 await expect(page.locator('#noteToolbar #newNote')).toBeVisible();
 await expect(page.locator('#noteToolbar #pageNavigation')).toBeVisible();
 await expect(page.locator('#primaryToolbar #modeLabel')).toBeVisible();
 await page.locator('#quickSettingsPanel').click();
 await expect(page.locator('#screenSettingsDialog')).toBeVisible();
 for(const id of ['preset','canvasW','canvasH','applySize','fitZoom','importDocument','replaceBackground','bgVisible','bgLocked','bgOpacity','crosshairCursor','gridOn','gridSize','zoom','autoLayoutOn','pdfExportMode','pdfAuthor','importHTML','htmlSource','exportHTMLSource']){
  await expect(page.locator('#screenSettingsDialog #'+id)).toBeVisible();
 }
 await expect(page.locator('#screenSettings > summary')).toBeHidden();
 await expect(page.locator('#placementControls #snapOn')).toBeVisible();
 await expect(page.locator('#exportMenu #exportAI')).toBeAttached();
 await expect(page.locator('#pdfExportOptions > summary')).toBeVisible();
 await page.locator('#pdfAuthor').fill('試験作成者');
 await page.locator('#pdfExportMode').selectOption('editable');
 for(const [panel,controls] of [['objectDefaults',['defaultObjectType','saveObjectDefaults','resetObjectDefaults']],['circleCenterSettings',['circleCenterMode']]]){
  await expect(page.locator('#'+panel+' > summary')).toBeVisible();
  await page.locator('#'+panel+' > summary').click();
  for(const id of controls)await expect(page.locator('#'+id)).toBeVisible();
 }
 await expect(page.locator('#quickSettingsPanel')).toHaveAttribute('aria-expanded','true');
 await page.keyboard.press('Escape');
 await expect(page.locator('#screenSettingsDialog')).not.toBeVisible();
 await expect(page.locator('#quickSettingsPanel')).toHaveAttribute('aria-expanded','false');
 await page.locator('#quickSettingsPanel').click();
 await expect(page.locator('#pdfAuthor')).toHaveValue('試験作成者');
 await expect(page.locator('#pdfExportMode')).toHaveValue('editable');
 await page.locator('#closeScreenSettings').click();
 await expect(page.locator('#screenSettingsDialog')).not.toBeVisible();
 await page.locator('#exportMenu > summary').click();
 await expect(page.locator('#exportMenu #exportAI')).toBeVisible();
});
test('callout empty area passes through to lower object; text box remains selectable',async({page})=>{
 await load(page);
 await click(page,325,290);
 await expect(page.locator('[data-id="under"]')).toHaveClass(/selected/);
 await click(page,330,155);
 await expect(page.locator('[data-id="callout"]')).toHaveClass(/selected/);
 await click(page,325,290);
 await expect(page.locator('[data-id="under"]')).toHaveClass(/selected/);
});
for(const lockedBackground of [false,true])test('marquee selects fully enclosed unlocked objects and excludes locked objects'+(lockedBackground?' over locked background':''),async({page})=>{
 await load(page,lockedBackground);
 const start=await point(page,40,340),end=await point(page,250,440);
 await page.mouse.move(start.x,start.y);
 await page.mouse.down();
 await page.mouse.move(end.x,end.y,{steps:10});
 await expect(page.locator('.marquee-selection')).toBeVisible();
 await page.mouse.up();
 await expect(page.locator('[data-id="second"]')).toHaveClass(/selected/);
 await expect(page.locator('[data-id="locked"]')).not.toHaveClass(/selected|multi/);
 await expect(page.locator('[data-id="callout"]')).not.toHaveClass(/selected|multi/);
 await expect(page.locator('.marquee-selection')).toHaveCount(0);
});
