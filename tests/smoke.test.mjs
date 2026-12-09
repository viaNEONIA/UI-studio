import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { Script } from 'node:vm';
import { editorScripts, inlineEditorScripts } from '../scripts/inline-editor-scripts.mjs';
import { inlineEditorStyles } from '../scripts/inline-editor-styles.mjs';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const baseline = readFileSync(new URL('../docs/v0.6.sha256', import.meta.url), 'utf8').trim();

test('HTML document has core structure', () => {
  assert.match(html, /<!doctype html>/i);
  assert.match(html, /<html[^>]*lang="ja"/i);
  assert.match(html, /<title>.*会議ノート/i);
});

test('inline JavaScript parses', () => {
  const scripts = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
  assert.ok(scripts.length > 0, 'inline scripts must exist');
  for (const [, code] of scripts) new Script(code);
});

test('v0.6 source matches archived baseline', () => {
  const digest = createHash('sha256').update(readFileSync(new URL('fixtures/v0.6.html', import.meta.url))).digest('hex');
  assert.equal(digest, baseline);
});

test('core editor does not depend on build-time handler injection', () => {
  assert.doesNotMatch(html, /\/\* MEETING_EDITOR \*\//);
});

test('build restores both editor styles inline in their original order', async () => {
  const assembled=await inlineEditorStyles(html);
  assert.doesNotMatch(assembled,/<link[^>]+href="src\/styles\//);
  assert.ok(html.includes('<link rel="stylesheet" href="src/styles/editor-base.css">'));
  assert.ok(html.includes('<link rel="stylesheet" id="revised-ui-css" href="src/styles/editor-revised.css">'));
  const base=readFileSync(new URL('../src/styles/editor-base.css',import.meta.url),'utf8');
  const revised=readFileSync(new URL('../src/styles/editor-revised.css',import.meta.url),'utf8');
  assert.ok(assembled.includes('<style>'+base+'</style>'));
  assert.ok(assembled.includes('<style id="revised-ui-css">'+revised+'</style>'));
  assert.ok(assembled.indexOf('<style>'+base)<assembled.indexOf('<style id="revised-ui-css">'));
  await assert.rejects(inlineEditorStyles(html.replace('<link rel="stylesheet" href="src/styles/editor-base.css">','')),/Expected one CSS link/);
});

test('settings UI source is valid classic JavaScript and loaded before editor init',()=>{
 const source=readFileSync(new URL('../src/editor/settings-ui.js',import.meta.url),'utf8');
 const window={};new Script(source).runInNewContext({window});
 assert.equal(typeof window.KaigiNoteEditorUI.setupRevisedUI,'function');
 const link='<script src="src/editor/settings-ui.js"></script>';
 assert.equal(html.split(link).length,2);
 assert.ok(html.indexOf(link)<html.indexOf('window.KaigiNoteEditorUI.setupRevisedUI($,document)'));
});

test('marquee controller loads before editor initialization',()=>{
 const source=readFileSync(new URL('../src/editor/marquee-selection.js',import.meta.url),'utf8');
 const window={};new Script(source).runInNewContext({window});
 assert.equal(typeof window.KaigiNoteMarquee.setupMarqueeSelection,'function');
 const link='<script src="src/editor/marquee-selection.js"></script>';
 assert.equal(html.split(link).length,2);
 assert.ok(html.indexOf(link)<html.indexOf('window.KaigiNoteMarquee.setupMarqueeSelection('));
});

test('rotation UI loads before init and respects view-only mode',()=>{
 const source=readFileSync(new URL('../src/editor/rotation-ui.js',import.meta.url),'utf8');
 const window={};new Script(source).runInNewContext({window});
 const api=window.KaigiNoteRotationUI;
 assert.equal(typeof api.setupRotationHandle,'function');
 const link='<script src="src/editor/rotation-ui.js"></script>';
 assert.equal(html.split(link).length,2);
 assert.ok(html.indexOf(link)<html.indexOf('window.KaigiNoteRotationUI.setupRotationHandle('));
 const controls={rotationStep:{value:90},rotationSnap:{checked:true},rotateApply:{},rotateLeft:{},rotateRight:{},rotationDegrees:{value:90}};
 const item={type:'box',x:0,y:0,w:10,h:10,rotation:0};
 let locked=true, snapshots=0,renders=0;
 api.setupRotationControls({$:id=>controls[id],chosen:()=>[item],isViewOnly:()=>locked,rotationSelectionBounds:()=>({left:0,top:0,right:10,bottom:10}),snapshot:()=>snapshots++,render:()=>renders++});
 controls.rotateRight.onclick();
 assert.equal(item.rotation,0);assert.equal(snapshots,0);
 locked=false;controls.rotateRight.onclick();
 assert.equal(item.rotation,90);assert.equal(snapshots,1);assert.equal(renders,1);
 assert.equal(item.x,0);assert.equal(item.y,0);
});

test('drawing overlays load before editor use and hide crosshair in view-only mode',()=>{
 const source=readFileSync(new URL('../src/editor/drawing-overlays.js',import.meta.url),'utf8');
 const window={};new Script(source).runInNewContext({window});
 const api=window.KaigiNoteDrawingOverlays;
 for(const name of ['renderCursorCrosshair','renderMidpointReference','renderCircleCenters'])assert.equal(typeof api[name],'function');
 const link='<script src="src/editor/drawing-overlays.js"></script>';
 assert.equal(html.split(link).length,2);
 assert.ok(html.indexOf(link)<html.indexOf('window.KaigiNoteDrawingOverlays.renderCursorCrosshair('));
 let removed=0,added=0;
 const svg={classList:{add(){}},setAttribute(){}};
 const document={querySelector:()=>({remove:()=>removed++}),createElementNS:()=>svg};
 const controls={crosshairCursor:{checked:true},zoom:{value:2},workspace:{classList:{contains:()=>false}},device:{append:()=>added++}};
 const ctx={$:id=>controls[id],document,viewOnly:true,laserEnabled:false,project:{width:100,height:100}};
 api.renderCursorCrosshair(ctx,[50,50]);assert.equal(added,0);
 api.renderCursorCrosshair({...ctx,viewOnly:false},[50,50]);assert.equal(added,1);
 assert.equal(removed,2);assert.match(svg.innerHTML,/stroke-width="0.5"/);
});

test('guide module loads before editor and clips guides to page boundaries',()=>{
 const source=readFileSync(new URL('../src/editor/guidelines.js',import.meta.url),'utf8');
 const window={};new Script(source).runInNewContext({window});
 const {clippedGuide,renderGuidelines}=window.KaigiNoteGuidelines;
 assert.equal(typeof renderGuidelines,'function');
 const link='<script src="src/editor/guidelines.js"></script>';
 assert.equal(html.split(link).length,2);
 assert.ok(html.indexOf(link)<html.indexOf('window.KaigiNoteGuidelines.clippedGuide('));
 const page={width:100,height:80};
 assert.deepEqual(Array.from(clippedGuide({x:30,y:20,dx:1,dy:0},page)),[0,20,100,20]);
 assert.deepEqual(Array.from(clippedGuide({x:30,y:20,dx:0,dy:1},page)),[30,0,30,80]);
 assert.deepEqual(Array.from(clippedGuide({x:-20,y:20,dx:50,dy:0,segment:true},page)),[0,20,30,20]);
 assert.equal(clippedGuide({x:0,y:90,dx:1,dy:0},page),null);
});

test('layer list preserves stacking order, locked navigation and editable selection',()=>{
 const source=readFileSync(new URL('../src/editor/layer-ui.js',import.meta.url),'utf8');
 const window={};new Script(source).runInNewContext({window});
 const link='<script src="src/editor/layer-ui.js"></script>';
 assert.equal(html.split(link).length,2);
 assert.ok(html.indexOf(link)<html.indexOf('window.KaigiNoteLayerUI.renderLayers('));
 const node=()=>({children:[],dataset:{},setAttribute(){},append(...items){this.children.push(...items)}});
 const controls={layers:node(),layerLock:node()};
 const elements=[{id:'a',type:'box',locked:false},{id:'b',type:'circle',locked:true}];
 const actions=[];
 window.KaigiNoteLayerUI.renderLayers({$:id=>controls[id],document:{createElement:node},screen:()=>({elements}),multi:new Set(['a']),isViewOnly:()=>false,esc:s=>s,layerLabel:e=>e.id,navigateLayer:e=>actions.push('navigate:'+e.id),selectItem:id=>actions.push('select:'+id),render(){},centerLayer(){},snapshot(){}});
 const [top,bottom]=controls.layers.children;
 assert.equal(top.children[0].dataset.locked,'true');
 assert.equal(bottom.children[0].className,'layer sel');
 top.children[0].onclick({});bottom.children[0].onclick({});
 assert.deepEqual(actions,['navigate:b','select:a']);
 assert.equal(controls.layerLock.disabled,false);
});

test('property inspector module loads before initialization and reflects palette selection',()=>{
 const source=readFileSync(new URL('../src/editor/property-ui.js',import.meta.url),'utf8');
 const window={};new Script(source).runInNewContext({window});
 const api=window.KaigiNotePropertyUI;
 for(const name of ['renderProps','renderColorPalettes','renderInspectorLayout'])assert.equal(typeof api[name],'function');
 const link='<script src="src/editor/property-ui.js"></script>';
 assert.equal(html.split(link).length,2);
 assert.ok(html.indexOf(link)<html.indexOf('window.KaigiNotePropertyUI.renderProps('));
 const button=color=>({dataset:{color},closest:()=>null,setAttribute(k,v){this[k]=v}});
 const controls=Object.fromEntries(['fillPalette','shapeFluorescentPalette','textColorPalette','outlinePalette'].map(id=>[id,{children:[button('#ff0000')]}]));
 const item={type:'box',bg:'#ff0000',color:'#000000',stroke:'#ff0000'};
 const ctx={$:id=>controls[id],el:()=>item,isShape:()=>true,viewOnly:false};
 api.renderColorPalettes(ctx);
 assert.equal(controls.fillPalette.children[0]['aria-pressed'],'true');
 assert.equal(controls.textColorPalette.children[0]['aria-pressed'],'false');
 api.renderColorPalettes({...ctx,viewOnly:true});
 assert.equal(controls.outlinePalette.children[0].disabled,true);
});

test('recovery storage preserves database name, latest key and transaction completion',async()=>{
 const source=readFileSync(new URL('../src/editor/recovery-storage.js',import.meta.url),'utf8');
 const window={};new Script(source).runInNewContext({window});
 const api=window.KaigiNoteRecovery;
 const link='<script src="src/editor/recovery-storage.js"></script>';
 assert.equal(html.split(link).length,2);
 assert.ok(html.indexOf(link)<html.indexOf('window.KaigiNoteRecovery.openRecovery('));
 const calls=[],request={},read={},tx={objectStore(name){calls.push(name);return {put(data,key){calls.push(data,key)},get(key){calls.push(key);return read}}}};
 const db={createObjectStore(name){calls.push(name)},transaction(...args){calls.push(...args);return tx}};
 const opening=api.openRecovery({open(...args){calls.push(...args);return request}});
 request.result=db;request.onupgradeneeded();request.onsuccess();
 assert.equal(await opening,db);
 const data='{"screens":[]}';
 const writing=api.writeLatest(db,data);tx.oncomplete();await writing;
 const reading=api.readLatest(db);read.result=data;read.onsuccess();assert.equal(await reading,data);
 assert.deepEqual(calls,['ui-studio-recovery',1,'projects','projects','readwrite','projects',data,'latest','projects','projects','latest']);
 const failing=api.writeLatest(db,data);tx.error=new Error('quota');tx.onabort();await assert.rejects(failing,/quota/);
});

test('note save module preserves file handle, download fallback and abort behavior',async()=>{
 const source=readFileSync(new URL('../src/editor/note-save.js',import.meta.url),'utf8');
 const window={};new Script(source).runInNewContext({window});
 const api=window.KaigiNoteSave,link='<script src="src/editor/note-save.js"></script>';
 assert.equal(html.split(link).length,2);
 assert.ok(html.indexOf(link)<html.indexOf('window.KaigiNoteSave.saveJSON('));
 const calls=[],data='{"screens":[]}';
 const writable={async write(value){calls.push(value)},async close(){calls.push('close')},async abort(){calls.push('abort')}};
 const handle={async createWritable(){return writable}};
 const ctx={window:{async showSaveFilePicker(){calls.push('picker');return handle}},data,saveAs:false,noteSaveHandle:handle,namedDownload:s=>s,download:(...args)=>calls.push(...args)};
 assert.equal(await api.saveJSON(ctx),handle);
 assert.deepEqual(calls,[data,'close']);
 calls.length=0;await api.saveJSON({...ctx,saveAs:true});assert.deepEqual(calls,['picker',data,'close']);
 calls.length=0;await api.saveJSON({...ctx,window:{}});assert.deepEqual(calls,['会議ノート.json',data,'application/json']);
 writable.write=async()=>{throw Error('write failed')};calls.length=0;
 await assert.rejects(api.saveJSON(ctx),/write failed/);assert.deepEqual(calls,['abort']);
});

test('note load validates JSON and ZIP before replacing editor state',async()=>{
 const source=readFileSync(new URL('../src/editor/note-load.js',import.meta.url),'utf8');
 const window={};new Script(source).runInNewContext({window});
 const api=window.KaigiNoteLoad,link='<script src="src/editor/note-load.js"></script>';
 assert.equal(html.split(link).length,2);
 assert.ok(html.indexOf(link)<html.indexOf('window.KaigiNoteLoad.readJSON('));
 const validateProject=p=>{if(!Array.isArray(p.screens))throw Error('invalid note');return p};
 const validatePropertySettings=s=>{if(!Array.isArray(s.presets))throw Error('invalid settings');return s};
 const note='{"screens":[{"id":"a"}]}';
 assert.equal((await api.readJSON({text:async()=>note},validateProject)).screens[0].id,'a');
 await assert.rejects(api.readJSON({text:async()=>'{bad'},validateProject));
 await assert.rejects(api.readJSON({text:async()=>'{}'},validateProject),/invalid note/);
 const ctx={window:{MeetingTools:{unpackBackup:async()=>({note,settings:'{"presets":[]}'})}},file:{},validateProject,validatePropertySettings};
 const result=await api.readZIP(ctx);assert.equal(result.data.screens[0].id,'a');assert.equal(result.settings.presets.length,0);
 ctx.window.MeetingTools.unpackBackup=async()=>({note});assert.equal((await api.readZIP(ctx)).settings,null);
 ctx.window.MeetingTools.unpackBackup=async()=>({note,settings:'{}'});await assert.rejects(api.readZIP(ctx),/invalid settings/);
 await assert.rejects(api.readZIP({...ctx,window:{}}),/配布版/);
});

test('standalone build embeds every editor script in source order',async()=>{
 const result=await inlineEditorScripts(html);
 let previous=-1;
 for(const name of editorScripts){
  const source=readFileSync(new URL('../src/editor/'+name+'.js',import.meta.url),'utf8');
  const offset=result.indexOf('<script>'+source+'</script>');
  assert.ok(offset>previous,name);previous=offset;
 }
 assert.doesNotMatch(result,/<script src="src\/editor\//);
 const first='<script src="src/editor/'+editorScripts[0]+'.js"></script>';
 const second='<script src="src/editor/'+editorScripts[1]+'.js"></script>';
 await assert.rejects(inlineEditorScripts(html.replace(first,'')),/list\/order/);
 await assert.rejects(inlineEditorScripts(html.replace(first,first+first)),/list\/order/);
 await assert.rejects(inlineEditorScripts(html.replace(first,'__SWAP__').replace(second,first).replace('__SWAP__',second)),/list\/order/);
});
