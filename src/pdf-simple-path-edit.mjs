// Phase 6-B research: conservative, page-local content-stream rewrite.
// Not connected to the editor UI. Every unsupported construct fails closed.
import {PDFDocument,PDFName,PDFArray,PDFRawStream} from 'pdf-lib';
const name=PDFName.of,MAX_SOURCE=50*1024*1024,MAX_STREAM=4*1024*1024,MAX_TOKENS=100000,MAX_COORD=1e6;
const fail=reason=>{throw Error('PDF直接編集対象外: '+reason)};
const numeric=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const usable=n=>Number.isFinite(n)&&Math.abs(n)<=MAX_COORD;
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
async function decode(stream){
 if(!(stream instanceof PDFRawStream))fail('コンテンツストリームの形式');
 const keys=stream.dict.keys().map(k=>k.decodeText());
 if(keys.some(k=>!['Length','Filter'].includes(k)))fail('追加のストリーム属性');
 const input=stream.getContents();if(input.length>MAX_STREAM)fail('圧縮ストリーム容量');
 const filter=stream.dict.get(name('Filter'));
 if(!filter)return new TextDecoder('utf-8',{ignoreBOM:true}).decode(input);
 if(filter!==name('FlateDecode'))fail('未対応の圧縮形式');
 const reader=new Blob([input]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
 const chunks=[];let size=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;
   size+=value.length;if(size>MAX_STREAM)fail('展開ストリーム容量');chunks.push(value);
  }
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 return new TextDecoder('utf-8',{ignoreBOM:true}).decode(await new Blob(chunks).arrayBuffer());
}
function parse(content){
 // Deliberately reject comments, non-ASCII, inline images, strings, names,
 // arrays other than the exact empty dash array, and ambiguous token boundaries.
 if(!/^[\x09\x0a\x0c\x0d\x20-\x7e]*$/.test(content))fail('非対応の文字');
 const tokens=[];
 for(const token of content.matchAll(/[^\t\n\f\r ]+/g)){if(tokens.length>=MAX_TOKENS)fail('描画命令数');tokens.push(token)}
 const result=[];let i=0;
 const numberArgs=(args,count)=>args.length===count&&args.every(x=>numeric.test(x)&&usable(Number(x)));
 const point=args=>args.map(Number);
 while(i<tokens.length){
  const start=tokens[i].index;
  if(tokens[i++][0]!=='q')fail('独立したq/Q描画ブロックではない');
  let tx=0,ty=0,points=[],closed=false,rect=null,paint=null,repeatMove=false;
  while(i<tokens.length){
   const args=[];
   while(i<tokens.length&&(numeric.test(tokens[i][0])||tokens[i][0]==='[]')){
    args.push(tokens[i++][0]);if(args.length>6)fail('オペランド数');
   }
   if(i===tokens.length)fail('未完了の描画命令');
   const token=tokens[i++],op=token[0];
   if(op==='Q'){
    if(args.length||!paint)fail('不完全な描画ブロック');
    let kind,box;
    if(rect){kind='rectangle';box=rect}
    else if(points.length===2&&!closed&&paint==='S'&&!same(points[0],points[1])){
     kind='line';box=[Math.min(points[0][0],points[1][0]),Math.min(points[0][1],points[1][1]),Math.max(points[0][0],points[1][0]),Math.max(points[0][1],points[1][1])];
    }else if(points.length===4&&closed){
     const xs=[...new Set(points.map(p=>p[0]))],ys=[...new Set(points.map(p=>p[1]))];
     if(xs.length!==2||ys.length!==2||new Set(points.map(p=>p.join(','))).size!==4||!points.every((p,j)=>{const n=points[(j+1)%4];return (p[0]===n[0])!==(p[1]===n[1])}))fail('矩形以外の複合パス');
     kind='rectangle';box=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
    }else fail('単純線・矩形以外');
    box=box.map((n,j)=>n+(j%2?ty:tx));if(!box.every(usable))fail('座標範囲');
    result.push({id:'path-'+result.length,kind,paint,bounds:box,start,end:token.index+1});
    break;
   }
   if(paint)fail('描画後に追加命令');
   const started=points.length||rect;
   if(!started&&['RG','rg','G','g','K','k'].includes(op)){
    const n=op.toLowerCase()==='g'?1:op.toLowerCase()==='rg'?3:4;
    if(!numberArgs(args,n)||args.some(x=>Number(x)<0||Number(x)>1))fail('色指定');
   }else if(!started&&op==='w'){
    if(!numberArgs(args,1)||Number(args[0])<0)fail('線幅');
   }else if(!started&&op==='d'){
    if(args.length!==2||args[0]!=='[]'||!numberArgs(args.slice(1),1)||Number(args[1])!==0)fail('破線');
   }else if(!started&&op==='cm'){
    if(!numberArgs(args,6)||args.slice(0,4).map(Number).join(',')!=='1,0,0,1')fail('平行移動以外の変換');
    tx+=Number(args[4]);ty+=Number(args[5]);if(!usable(tx)||!usable(ty))fail('変換範囲');
   }else if(op==='m'&&!rect&&!closed&&numberArgs(args,2)){
    const p=point(args);
    if(points.length===0)points.push(p);
    else if(points.length===1&&!repeatMove&&same(points[0],p))repeatMove=true;
    else fail('複数サブパス');
   }else if(op==='l'&&!rect&&!closed&&points.length>=1&&points.length<4&&numberArgs(args,2))points.push(point(args));
   else if(op==='h'&&!rect&&!closed&&points.length===4&&!args.length)closed=true;
   else if(op==='re'&&!started&&numberArgs(args,4)){
    const [x,y,w,h]=point(args);
    if(w<=0||h<=0)fail('矩形寸法');
    rect=[x,y,x+w,y+h];closed=true;
   }else if(['S','f','f*','B','B*'].includes(op)&&!args.length&&started)paint=op;
   else fail('未対応の描画命令 '+op);
  }
  if(!result.length||result.at(-1).start!==start)fail('q/Qの対応不良');
 }
 return result;
}
async function open(bytes,pageNumber){
 if(!(bytes instanceof Uint8Array)||!bytes.length||bytes.length>MAX_SOURCE)fail('原本容量');
 if(!Number.isSafeInteger(pageNumber)||pageNumber<1)fail('ページ番号');
 const original=Uint8Array.from(bytes),sourceHash=await digest(original),doc=await PDFDocument.load(original,{updateMetadata:false,throwOnInvalidObject:true});
 if(doc.catalog.has(name('AcroForm'))||doc.catalog.has(name('Perms')))fail('フォーム・署名権限を含む文書');
 if(pageNumber>doc.getPageCount())fail('ページ番号');
 const page=doc.getPage(pageNumber-1);
 if(page.node.has(name('Group')))fail('透明グループ');
 let stream=page.node.Contents();
 if(stream instanceof PDFArray){if(stream.size()!==1)fail('複数コンテンツストリーム');stream=stream.lookup(0)}
 if(!stream)fail('空ページ');
 const content=await decode(stream),paths=parse(content);
 return {sourceHash,doc,page,content,paths};
}
const publicPaths=paths=>paths.map(({start,end,...candidate})=>candidate);
export async function inspectSimplePaths(bytes,pageNumber){
 const {sourceHash,paths}=await open(bytes,pageNumber);
 return {sourceHash,pageNumber,paths:publicPaths(paths)};
}
export async function editSimplePath(bytes,{pageNumber,sourceHash,id,action,dx=0,dy=0}){
 if(!['delete','move'].includes(action)||!usable(dx)||!usable(dy))fail('編集指定');
 const state=await open(bytes,pageNumber);
 if(state.sourceHash!==sourceHash)fail('原本が検査時と異なる');
 const target=state.paths.find(p=>p.id===id);if(!target)fail('対象ID');
 let replacement='';
 if(action==='move'){
  if(!target.bounds.map((n,j)=>n+(j%2?dy:dx)).every(usable))fail('移動先座標範囲');
  // PDF numeric syntax forbids scientific notation. Bound precision to 6 decimals.
  const format=n=>n.toFixed(6).replace(/\.?0+$/,'')||'0';
  const x=format(dx),y=format(dy);
  if(Number(x)!==dx||Number(y)!==dy)fail('移動の精度は小数6桁まで');
  replacement='q\n1 0 0 1 '+x+' '+y+' cm\n'+state.content.slice(target.start+1,target.end);
 }
 const edited=state.content.slice(0,target.start)+replacement+state.content.slice(target.end);
 // Revalidate the complete result, and replace only this page's reference.
 // Do not rewrite a stream in place: it may be referenced by another page.
 parse(edited);
 const stream=state.doc.context.flateStream(new TextEncoder().encode(edited));
 state.page.node.set(name('Contents'),state.doc.context.register(stream));
 return state.doc.save({updateFieldAppearances:false});
}
