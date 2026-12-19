// Phase 6-A research only. PDF.js' display list is not a reversible content stream.
// Return approximate read-only selection candidates; never mutate the source PDF.
const identity=[1,0,0,1,0,0];
const finite=(v,n)=>v?.length===n&&Array.from(v).every(Number.isFinite);
function multiply(a,b){return [a[0]*b[0]+a[2]*b[1],a[1]*b[0]+a[3]*b[1],a[0]*b[2]+a[2]*b[3],a[1]*b[2]+a[3]*b[3],a[0]*b[4]+a[2]*b[5]+a[4],a[1]*b[4]+a[3]*b[5]+a[5]]}
function bounds(matrix,points){
 const xy=points.map(([x,y])=>[matrix[0]*x+matrix[2]*y+matrix[4],matrix[1]*x+matrix[3]*y+matrix[5]]);
 if(!xy.flat().every(Number.isFinite))return null;
 return [Math.min(...xy.map(p=>p[0])),Math.min(...xy.map(p=>p[1])),Math.max(...xy.map(p=>p[0])),Math.max(...xy.map(p=>p[1]))];
}
const corners=([x1,y1,x2,y2])=>[[x1,y1],[x1,y2],[x2,y1],[x2,y2]];
// Candidates use scale-1 viewport points, top-left origin, after crop/rotation.
// No ID is a stable source-stream address; IDs are valid only for this inspection.
export async function inspectPDFPage(page,{ops,annotationMode=0,maxOperators=100000,maxCandidates=20000}={}){
 if(!ops||!Number.isSafeInteger(maxOperators)||maxOperators<1||!Number.isSafeInteger(maxCandidates)||maxCandidates<1)throw Error('Invalid inspection options');
 const view=page.getViewport({scale:1}),list=await page.getOperatorList({annotationMode});
 const warnings=new Set(),candidates=[];let truncated=false;
 if(list.fnArray.length>maxOperators)return {width:view.width,height:view.height,candidates,warnings:['operator-limit'],truncated:true};
 const paints=new Map([[ops.stroke,'stroke'],[ops.closeStroke,'stroke'],[ops.fill,'fill'],[ops.eoFill,'fill'],[ops.fillStroke,'fill-stroke'],[ops.eoFillStroke,'fill-stroke'],[ops.closeFillStroke,'fill-stroke'],[ops.closeEOFillStroke,'fill-stroke']]);
 let ctm=identity,stack=[],opaque=[];
 function add(candidate,box){
  if(!box){warnings.add('invalid-geometry');return}
  if(box[2]<0||box[3]<0||box[0]>view.width||box[1]>view.height)return;
  if(candidates.length>=maxCandidates){truncated=true;warnings.add('candidate-limit');return}
  candidates.push({...candidate,bounds:box,readOnly:true,approximate:true});
 }
 for(let i=0;i<list.fnArray.length;i++){
  const op=list.fnArray[i],args=list.argsArray[i]||[];
  // Form XObjects and transparency groups can be shared/nested. Don't pretend
  // their internal operations are independent page objects.
  if(op===ops.paintFormXObjectBegin||op===ops.beginGroup||op===ops.beginAnnotation){
   opaque.push(op===ops.paintFormXObjectBegin?ops.paintFormXObjectEnd:op===ops.beginGroup?ops.endGroup:ops.endAnnotation);
   warnings.add('nested-content');continue;
  }
  if(opaque.length){if(op===opaque.at(-1))opaque.pop();continue}
  if(op===ops.save)stack.push(ctm);
  else if(op===ops.restore){if(!stack.length){warnings.add('unbalanced-state');break}ctm=stack.pop()}
  else if(op===ops.transform){if(!finite(args,6)){warnings.add('invalid-transform');break}ctm=multiply(ctm,args)}
  else if(op===ops.clip||op===ops.eoClip||op===ops.setGState)warnings.add('appearance-not-resolved');
  else if(op===ops.constructPath){
   // PDF.js 6 packs the paint opcode, path data, and geometric min/max.
   // Stroke thickness, clipping, holes, and occlusion are not part of this box.
   const paint=paints.get(args[0]),box=args[2];
   if(paint&&finite(box,4)&&box[0]<=box[2]&&box[1]<=box[3])add({id:'op-'+i,kind:'path',paint},bounds(multiply(view.transform,ctm),corners(box)));
   else warnings.add('unsupported-path');
  }else if(op===ops.paintImageXObject||op===ops.paintInlineImageXObject){
   add({id:'op-'+i,kind:'image'},bounds(multiply(view.transform,ctm),corners([0,0,1,1])));
  }else if([ops.paintImageMaskXObject,ops.paintImageMaskXObjectGroup,ops.paintInlineImageXObjectGroup,ops.paintImageXObjectRepeat,ops.paintImageMaskXObjectRepeat,ops.paintSolidColorImageMask,ops.shadingFill,ops.rawFillPath,ops.paintXObject].includes(op)){
   warnings.add('unsupported-paint');
  }
 }
 if(stack.length||opaque.length)warnings.add('unbalanced-state');
 // Text extraction yields logical runs, not individual editable PDF Tj/TJ
 // commands. Vertical writing and text without a measurable box are skipped.
 const text=await page.getTextContent();
 for(let i=0;i<text.items.length;i++){
  const item=text.items[i];if(typeof item.str!=='string'||!item.str.trim())continue;
  const t=item.transform,style=text.styles[item.fontName]||{};
  if(style.vertical||!finite(t,6)||!Number.isFinite(item.width)||!Number.isFinite(item.height)||item.width<=0||item.height<=0){warnings.add('unsupported-text');continue}
  const x=Math.hypot(t[0],t[1]),y=Math.hypot(t[2],t[3]);
  if(!x||!y){warnings.add('unsupported-text');continue}
  const ascent=Number.isFinite(style.ascent)?style.ascent:.8,descent=Number.isFinite(style.descent)?style.descent:-.2;
  const basis=[t[0]/x,t[1]/x,t[2]/y,t[3]/y,t[4],t[5]];
  add({id:'text-'+i,kind:'text',text:item.str},bounds(multiply(view.transform,basis),corners([0,item.height*descent,item.width,item.height*ascent])));
 }
 return {width:view.width,height:view.height,candidates,warnings:[...warnings],truncated};
}
// Return ALL overlapping candidates. Bounding boxes are not exact painted hits,
// and text extraction order cannot be safely merged with operator paint order.
export function hitPDFCandidates(inspection,x,y,tolerance=2){
 if(![x,y,tolerance].every(Number.isFinite)||tolerance<0||x<0||y<0||x>inspection.width||y>inspection.height)return [];
 return inspection.candidates.filter(({bounds:[l,t,r,b]})=>x>=l-tolerance&&x<=r+tolerance&&y>=t-tolerance&&y<=b+tolerance);
}
