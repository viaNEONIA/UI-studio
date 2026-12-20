// Experimental conservative, page-local content-stream rewrite.
// Every unsupported construct fails closed; trial UI uses a separate copy.
import {PDFDocument,PDFName,PDFArray,PDFRawStream,PDFDict,PDFNumber,PDFBool,StandardFonts,StandardFontEmbedder} from 'pdf-lib';
import {resolveSubsetText} from './pdf-subset-text.mjs';
const name=PDFName.of,MAX_SOURCE=50*1024*1024,MAX_STREAM=4*1024*1024,MAX_TOKENS=100000,MAX_COORD=1e6;
const fail=reason=>{throw Error('PDF直接編集対象外: '+reason)};
const numeric=/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/;
const usable=n=>Number.isFinite(n)&&Math.abs(n)<=MAX_COORD;
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1];
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),x=>x.toString(16).padStart(2,'0')).join('');
async function decodeBytes(stream,allowedKeys=['Length','Filter']){
 if(!(stream instanceof PDFRawStream))fail('コンテンツストリームの形式');
 const keys=stream.dict.keys().map(k=>k.decodeText());
 if(keys.some(k=>!allowedKeys.includes(k)))fail('追加のストリーム属性');
 const input=stream.getContents();if(input.length>MAX_STREAM)fail('圧縮ストリーム容量');
 const filter=stream.dict.get(name('Filter'));
 if(!filter)return input;
 if(filter!==name('FlateDecode'))fail('未対応の圧縮形式');
 const reader=new Blob([input]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
 const chunks=[];let size=0;
 try{
  for(;;){const {done,value}=await reader.read();if(done)break;
   size+=value.length;if(size>MAX_STREAM)fail('展開ストリーム容量');chunks.push(value);
  }
 }finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 return new Uint8Array(await new Blob(chunks).arrayBuffer());
}
const resourceName=/^\/[A-Za-z0-9_.-]+$/;
const asciiText=/^[\x20-\x7e]{1,500}$(?![\s\S])/;
const hexToken=/^<(?:[0-9a-fA-F]{2}){1,500}>$/;
const standardFonts=new Set(Object.values(StandardFonts).filter(f=>!['Symbol','ZapfDingbats'].includes(f)));
async function parse(content,resolveImage,resolveFont){
 // Deliberately reject comments, non-ASCII, inline images, literal strings, arbitrary names,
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
  let tx=0,ty=0,sx=1,sy=1,scaled=false,points=[],closed=false,rect=null,paint=null,repeatMove=false,image=false,text=null;
  while(i<tokens.length){
   const args=[];
   while(i<tokens.length&&(numeric.test(tokens[i][0])||tokens[i][0]==='[]'||resourceName.test(tokens[i][0]))){
    args.push(tokens[i++][0]);if(args.length>6)fail('オペランド数');
   }
   if(i===tokens.length)fail('未完了の描画命令');
   const token=tokens[i++],op=token[0];
   if(op==='Q'){
    if(args.length||!paint)fail('不完全な描画ブロック');
    let kind,box;
    if(image){kind='image';box=[0,0,1,1]}
    else if(text){kind='text';box=text.bounds}
    else if(scaled)fail('ベクターパスの拡大縮小');
    else if(rect){kind='rectangle';box=rect}
    else if(points.length===2&&!closed&&paint==='S'&&!same(points[0],points[1])){
     kind='line';box=[Math.min(points[0][0],points[1][0]),Math.min(points[0][1],points[1][1]),Math.max(points[0][0],points[1][0]),Math.max(points[0][1],points[1][1])];
    }else if(points.length===4&&closed){
     const xs=[...new Set(points.map(p=>p[0]))],ys=[...new Set(points.map(p=>p[1]))];
     if(xs.length!==2||ys.length!==2||new Set(points.map(p=>p.join(','))).size!==4||!points.every((p,j)=>{const n=points[(j+1)%4];return (p[0]===n[0])!==(p[1]===n[1])}))fail('矩形以外の複合パス');
     kind='rectangle';box=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
    }else fail('単純線・矩形以外');
    box=box.map((n,j)=>j%2?n*sy+ty:n*sx+tx);if(!box.every(usable)||image&&(box[2]<=box[0]||box[3]<=box[1]))fail('座標範囲');
    result.push({id:'path-'+result.length,kind,paint,bounds:box,start,end:token.index+1,...(text?{text:text.value,textStart:text.start,textEnd:text.end,fontKey:text.fontKey,textMode:text.mode,availableCharacters:text.availableCharacters}:{})});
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
    if(!numberArgs(args,6))fail('変換指定');
    const [a,b,c,d,e,f]=point(args);
    if(b||c||a<=0||d<=0)fail('回転・反転・せん断変換');
    // PDF post-multiplies CTM: an existing scale also scales later offsets.
    tx+=sx*e;ty+=sy*f;sx*=a;sy*=d;scaled||=a!==1||d!==1;
    if(![tx,ty,sx,sy].every(usable)||sx<=0||sy<=0)fail('変換範囲');
   }else if(op==='BT'&&!started&&!scaled&&!args.length){
    // Exactly one independently drawn text run: no text state inheritance,
    // kerning arrays, custom encodings, clipping, rotated text or font substitution.
    const take=()=>{if(i>=tokens.length)fail('未完了テキスト');return tokens[i++]};
    const expect=word=>{if(take()[0]!==word)fail('未対応のテキスト命令')};
    const numbers=n=>{const a=Array.from({length:n},()=>take()[0]);if(!numberArgs(a,n))fail('テキスト数値');return point(a)};
    const rgb=numbers(3);if(rgb.some(n=>n<0||n>1))fail('テキスト色');expect('rg');
    const key=take()[0];if(!resourceName.test(key))fail('フォント参照');
    const font=await resolveFont(key.slice(1)),[size]=numbers(1);if(size<=0||size>1000)fail('フォントサイズ');expect('Tf');
    numbers(1);expect('TL');
    const [a,b,c,d,x,y]=numbers(6);if(a!==1||b||c||d!==1)fail('文字の回転・変形');expect('Tm');
    const str=take(),hex=str[0],value=font.decode(hex);
    expect('Tj');expect('T*');expect('ET');
    const {width,ascent,descent}=font.metrics(value,size);
    text={value,start:str.index,end:str.index+hex.length,bounds:[x,y+descent,x+width,y+ascent],fontKey:key.slice(1),mode:font.mode,availableCharacters:font.availableCharacters};paint='text';
   }else if(op==='Do'&&!started&&args.length===1&&resourceName.test(args[0])){
    resolveImage(args[0].slice(1));image=true;paint='image';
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
function imageResolver(page){
 return key=>{
  const resources=page.node.Resources(),objects=resources?.lookupMaybe(name('XObject'),PDFDict);
  const image=objects?.lookup(name(key));
  if(!(image instanceof PDFRawStream)||image.dict.lookup(name('Subtype'))!==name('Image'))fail('画像以外のXObjectまたは参照なし');
  const dict=image.dict,w=dict.lookupMaybe(name('Width'),PDFNumber)?.asNumber(),h=dict.lookupMaybe(name('Height'),PDFNumber)?.asNumber();
  if(!Number.isSafeInteger(w)||w<=0||!Number.isSafeInteger(h)||h<=0)fail('画像寸法');
  if(dict.has(name('ImageMask'))&&dict.lookup(name('ImageMask'))!==PDFBool.False)fail('画像マスク');
  if(['OC','Alternates','OPI'].some(k=>dict.has(name(k))))fail('特殊な画像属性');
 };
}
function fontResolver(page){
 const cache=new Map();
 return async key=>{
  const fonts=page.node.Resources()?.lookupMaybe(name('Font'),PDFDict),font=fonts?.lookup(name(key));
  if(!(font instanceof PDFDict)||font.lookup(name('Type'))!==name('Font'))fail('フォント参照');
  if(cache.has(font))return cache.get(font);
  if(font.lookup(name('Subtype'))===name('Type0')){const model=await resolveSubsetText(font,decodeBytes);cache.set(font,model);return model}
  if(font.lookup(name('Subtype'))!==name('Type1')||font.lookup(name('Encoding'))!==name('WinAnsiEncoding'))fail('標準欧文フォント以外');
  if(font.keys().some(k=>!['Type','Subtype','BaseFont','Encoding'].includes(k.decodeText())))fail('カスタムフォント属性');
  const base=font.lookup(name('BaseFont'));if(!(base instanceof PDFName)||!standardFonts.has(base.decodeText()))fail('標準欧文フォント以外');
  const standard=StandardFontEmbedder.for(base.decodeText()),model={mode:'ascii',
   encode(value){if(typeof value!=='string'||!asciiText.test(value)||!value.trim())fail('文字変更はASCII印字文字1〜500文字のみ');return '<'+Array.from(value,c=>c.charCodeAt(0).toString(16).padStart(2,'0')).join('').toUpperCase()+'>'},
   decode(hex){if(!hexToken.test(hex))fail('文字コード');const value=hex.slice(1,-1).match(/../g).map(h=>String.fromCharCode(parseInt(h,16))).join('');if(!asciiText.test(value)||!value.trim())fail('ASCII印字文字のみ');return value},
   metrics(value,size){const width=Array.from(value,c=>standard.widthOfTextAtSize(c,size)).reduce((a,b)=>a+b,0),ascent=standard.heightOfFontAtSize(size,{descender:false}),height=standard.heightOfFontAtSize(size);return {width,ascent,descent:ascent-height}}
  };cache.set(font,model);return model;
 };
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
 const content=new TextDecoder('utf-8',{ignoreBOM:true}).decode(await decodeBytes(stream)),resolveImage=imageResolver(page),resolveFont=fontResolver(page),paths=await parse(content,resolveImage,resolveFont);
 return {sourceHash,doc,page,content,paths,resolveImage,resolveFont};
}
const publicPaths=paths=>paths.map(({start,end,textStart,textEnd,fontKey,...candidate})=>candidate);
export async function inspectSimplePaths(bytes,pageNumber){
 const {sourceHash,paths}=await open(bytes,pageNumber);
 return {sourceHash,pageNumber,paths:publicPaths(paths)};
}
export async function editSimplePath(bytes,{pageNumber,sourceHash,id,action,dx=0,dy=0,text}){
 if(!['delete','move','replaceText'].includes(action)||!usable(dx)||!usable(dy))fail('編集指定');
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
 if(action==='replaceText'){
  if(target.kind!=='text')fail('文字変更はASCIIまたは対応CID文字のみ');
  const hex=(await state.resolveFont(target.fontKey)).encode(text);
  replacement=state.content.slice(target.start,target.textStart)+hex+state.content.slice(target.textEnd,target.end);
 }
 const edited=state.content.slice(0,target.start)+replacement+state.content.slice(target.end);
 // Revalidate the complete result, and replace only this page's reference.
 // Do not rewrite a stream in place: it may be referenced by another page.
 await parse(edited,state.resolveImage,state.resolveFont);
 const stream=state.doc.context.flateStream(new TextEncoder().encode(edited));
 state.page.node.set(name('Contents'),state.doc.context.register(stream));
 return state.doc.save({updateFieldAppearances:false});
}
