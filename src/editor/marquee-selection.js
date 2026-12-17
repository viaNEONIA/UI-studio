// Marquee selection: editor state is read at each pointer event.
(function(global){
'use strict';
function setupMarqueeSelection({$,document,window,getState,screen,drawingPoint,clearNavigationHighlight,render,tell,setSelected}){
 const device=$('device');let gesture=null;
 const cancel=()=>{if(!gesture)return;const {id,box}=gesture;gesture=null;box.remove();if(device.hasPointerCapture(id))device.releasePointerCapture(id)};
 device.addEventListener('pointerdown',ev=>{
  const {viewOnly,meetingBusy,drawing,laserEnabled,middlePan,panning,screenId}=getState();
  if(ev.button!==0||ev.isPrimary===false||viewOnly||meetingBusy||drawing||laserEnabled||middlePan||panning||$('workspace').classList.contains('hand-tool')||ev.target.closest('.element,.stamp-region'))return;
  if(ev.target!==device&&!ev.target.classList.contains('document-background'))return;
  // Unlocked background images own their drag gesture; only empty canvas starts marquee.
  if(ev.target.classList.contains('document-background')&&screen().background?.locked===false)return;
  ev.preventDefault();ev.stopImmediatePropagation();
  const box=document.createElement('div');box.className='marquee-selection';device.append(box);
  gesture={id:ev.pointerId,page:screenId,zoom:Number($('zoom').value),start:drawingPoint(ev),client:[ev.clientX,ev.clientY],extend:ev.ctrlKey||ev.metaKey||ev.shiftKey,box};device.setPointerCapture(ev.pointerId);
 },true);
 device.addEventListener('pointermove',ev=>{if(!gesture||ev.pointerId!==gesture.id)return;const {screenId,viewOnly,meetingBusy,drawing}=getState();if(gesture.page!==screenId||gesture.zoom!==Number($('zoom').value)||viewOnly||meetingBusy||drawing){cancel();return}const [x,y]=drawingPoint(ev),[a,b]=gesture.start;Object.assign(gesture.box.style,{left:Math.min(x,a)+'px',top:Math.min(y,b)+'px',width:Math.abs(x-a)+'px',height:Math.abs(y-b)+'px'})});
 device.addEventListener('pointerup',ev=>{
  if(!gesture||ev.pointerId!==gesture.id)return;const g=gesture;cancel();const {screenId,viewOnly,meetingBusy,drawing,multi}=getState();if(g.page!==screenId||g.zoom!==Number($('zoom').value)||viewOnly||meetingBusy||drawing)return;
  const [x,y]=drawingPoint(ev),[a,b]=g.start,dragged=Math.hypot(ev.clientX-g.client[0],ev.clientY-g.client[1])>=3;
  if(!g.extend)multi.clear();clearNavigationHighlight();
  if(dragged){const left=Math.min(x,a),right=Math.max(x,a),top=Math.min(y,b),bottom=Math.max(y,b);
   const nodes=new Map([...device.children].filter(n=>n.classList.contains('element')).map(n=>[n.dataset.id,n])),rect=device.getBoundingClientRect(),z=g.zoom,inside=e=>{const node=nodes.get(e.id);if(!node)return false;const parts=e.callout?[...node.querySelectorAll(".callout-text-hit,.callout-line-hit")]:[node];return parts.every(part=>{const r=part.getBoundingClientRect();return r.left>=rect.left+(left+2)*z-.5&&r.right<=rect.left+(right+2)*z+.5&&r.top>=rect.top+(top+2)*z-.5&&r.bottom<=rect.top+(bottom+2)*z+.5})};
   const elements=screen().elements,groups=new Map(),expanded=new Set();for(const e of elements)if(e.group&&!e.locked){if(!groups.has(e.group))groups.set(e.group,[]);groups.get(e.group).push(e.id)}
   const matches=elements.filter(e=>!e.locked&&inside(e));for(const e of matches){multi.add(e.id);if(e.group&&!expanded.has(e.group)){expanded.add(e.group);for(const id of groups.get(e.group)||[])multi.add(id)}}
  }
  setSelected([...multi].at(-1)||null);render();if(dragged)tell(multi.size+' 個のオブジェクトを選択');
 });
 for(const event of ['pointercancel','lostpointercapture'])device.addEventListener(event,cancel);
 window.addEventListener('blur',cancel);window.addEventListener('keydown',ev=>{if(ev.key==='Escape')cancel()},true);
}
global.KaigiNoteMarquee=Object.freeze({setupMarqueeSelection});
})(window);
