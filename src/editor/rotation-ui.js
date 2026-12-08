// Rotation controls and pointer gestures with explicit editor dependencies.
(function(global){
'use strict';
function setupRotationHandle({$,document,chosen,isViewOnly,isDrawing,rotationSelectionBounds,screen,snapshot,render}){
 const eligible=()=>chosen().filter(e=>['box','triangle','circle','image'].includes(e.type));
 const renderHandle=()=>{
  $('device').querySelector('#groupRotationHandle')?.remove();
  const items=eligible();if(!items.length||isViewOnly()||isDrawing())return;
  const z=Number($('zoom').value)||1;
  const {left,top,right}=rotationSelectionBounds(items);
  const handle=document.createElement('button');
  handle.id='groupRotationHandle';handle.type='button';handle.title='ドラッグして選択図形・スタンプを回転';
  handle.setAttribute('aria-label','選択図形・スタンプをドラッグで回転');
  handle.textContent='⟳';
  handle.style.cssText='position:absolute;z-index:10000;left:'+((left+right)/2-14/z)+'px;top:'+(top-40/z)+'px;width:'+(28/z)+'px;height:'+(28/z)+'px;padding:0;border:2px solid #fff;border-radius:50%;background:#2563eb;color:white;cursor:grab;touch-action:none;font-size:'+(20/z)+'px;line-height:1;';
  handle.addEventListener('pointerdown',startRotation);
  $('device').append(handle);
 };
 function startRotation(ev){
  if(ev.button!==0||isViewOnly())return;ev.preventDefault();ev.stopPropagation();
  const items=eligible();if(!items.length)return;
  const original=items.map(e=>({id:e.id,x:e.x,y:e.y,w:e.w,h:e.h,rotation:Number(e.rotation)||0}));
  const {left,top,right,bottom}=rotationSelectionBounds(original);
  const pivot={x:(left+right)/2,y:(top+bottom)/2};
  const point=event=>{const rect=$('device').getBoundingClientRect(),z=Number($('zoom').value)||1;return{x:(event.clientX-rect.left)/z,y:(event.clientY-rect.top)/z}};
  const angle=event=>{const p=point(event);return Math.atan2(p.y-pivot.y,p.x-pivot.x)*180/Math.PI};
  const start=angle(ev);let changed=false;
  const move=event=>{
   const raw=angle(event)-start,step=Number($('rotationStep').value)||45;
   const delta=$('rotationSnap').checked?Math.round(raw/step)*step:raw;
   if(!changed&&Math.abs(delta)<0.01)return;
   if(!changed){snapshot();changed=true;}
   const rad=delta*Math.PI/180,c=Math.cos(rad),sn=Math.sin(rad);
   for(const o of original){const e=screen().elements.find(e=>e.id===o.id);if(!e)continue;const dx=o.x+o.w/2-pivot.x,dy=o.y+o.h/2-pivot.y;e.x=pivot.x+dx*c-dy*sn-o.w/2;e.y=pivot.y+dx*sn+dy*c-o.h/2;e.rotation=((o.rotation+delta)%360+360)%360;}
   render();
  };
  const end=()=>{document.removeEventListener('pointermove',move);document.removeEventListener('pointerup',end);document.removeEventListener('pointercancel',end);if(changed)render();};
  document.addEventListener('pointermove',move);document.addEventListener('pointerup',end);document.addEventListener('pointercancel',end);
 }
 return renderHandle;
}
function setupRotationControls({$,chosen,isViewOnly,rotationSelectionBounds,snapshot,render}){
 const supported=()=>chosen().filter(e=>['box','triangle','circle','image'].includes(e.type));
 const apply=(raw)=>{
  const list=supported(),number=Number(raw);if(!list.length||!Number.isFinite(number)||isViewOnly())return;
  const step=Number($('rotationStep').value),angle=$('rotationSnap').checked?Math.round(number/step)*step:number;
  if(!angle)return;
  const {left,top,right,bottom}=rotationSelectionBounds(list);
  const px=(left+right)/2,py=(top+bottom)/2,rad=angle*Math.PI/180,cos=Math.cos(rad),sin=Math.sin(rad);
  snapshot();
  for(const e of list){const cx=e.x+e.w/2-px,cy=e.y+e.h/2-py;e.x=px+cx*cos-cy*sin-e.w/2;e.y=py+cx*sin+cy*cos-e.h/2;e.rotation=((Number(e.rotation)||0)+angle)%360;}
  render();
 };
 $('rotateApply').onclick=()=>{apply($('rotationDegrees').value);$('rotationDegrees').value=0;};
 $('rotateLeft').onclick=()=>apply(-Number($('rotationStep').value));
 $('rotateRight').onclick=()=>apply(Number($('rotationStep').value));
}
global.KaigiNoteRotationUI=Object.freeze({setupRotationHandle,setupRotationControls});
})(window);
