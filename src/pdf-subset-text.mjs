// Strict Type0/Identity-H TrueType subset research. No font or CMap rewriting.
// Only reuse an unambiguous existing character code from the same font.
import {PDFName,PDFDict,PDFArray,PDFNumber,PDFString,PDFRawStream} from 'pdf-lib';
const name=PDFName.of,fail=reason=>{throw Error('PDF直接編集対象外: '+reason)};
const allowed=(dict,keys)=>dict.keys().every(k=>keys.includes(k.decodeText()));
const named=(dict,key,value)=>dict.lookup(name(key))===name(value);
const number=(dict,key)=>dict.lookupMaybe(name(key),PDFNumber)?.asNumber();
const MAX_CODES=4096;
function cmap(text){
 // Accept only the explicit two-byte bfchar form, not arbitrary CMap programs,
 // inherited maps, bfrange, multi-codepoint mappings or vertical encodings.
 const header=/^\/CIDInit \/ProcSet findresource begin\s+12 dict begin\s+begincmap\s+\/CIDSystemInfo <<\s+\/Registry \(Adobe\)\s+\/Ordering \(UCS\)\s+\/Supplement 0\s+>> def\s+\/CMapName \/Adobe-Identity-UCS def\s+\/CMapType 2 def\s+1 begincodespacerange\s+<0000>\s*<[fF]{4}>\s+endcodespacerange\s+/;
 const tail=/^endcmap\s+CMapName currentdict \/CMap defineresource pop\s+end\s+end\s*$/;
 const start=header.exec(text.trim());if(!start)fail('ToUnicode CMap形式');
 let rest=text.trim().slice(start[0].length),byCode=new Map(),byChar=new Map();
 while(!tail.test(rest)){
  const block=/^(\d{1,4}) beginbfchar\s+([\s\S]*?)\s+endbfchar\s*/.exec(rest);
  if(!block)fail('ToUnicode明示マッピング以外');
  const count=Number(block[1]),entries=[...block[2].matchAll(/<([0-9a-fA-F]{4})>\s*<([0-9a-fA-F]{4})>/g)];
  if(!count||entries.length!==count||block[2].replace(/<([0-9a-fA-F]{4})>\s*<([0-9a-fA-F]{4})>/g,'').trim())fail('ToUnicodeマッピング');
  for(const [,a,b]of entries){
   const code=parseInt(a,16),cp=parseInt(b,16),char=String.fromCharCode(cp);
   if(!code||cp<32||(cp>=127&&cp<=159)||(cp>=0xd800&&cp<=0xdfff)||cp===0xfffe||cp===0xffff||byCode.has(code)||byChar.has(char)||byCode.size>=MAX_CODES)fail('ToUnicode不明・重複マッピング');
   byCode.set(code,char);byChar.set(char,code);
  }
  rest=rest.slice(block[0].length);
 }
 if(!byCode.size)fail('ToUnicode空マッピング');
 return {byCode,byChar};
}
function glyphCount(bytes){
 const v=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
 if(v.byteLength<12||v.getUint32(0)!==0x00010000)fail('TrueTypeフォント形式');
 const tables=v.getUint16(4);if(!tables||12+16*tables>v.byteLength)fail('TrueTypeテーブル');
 let count=null;
 for(let i=0;i<tables;i++){
  const at=12+16*i,tag=v.getUint32(at),offset=v.getUint32(at+8),length=v.getUint32(at+12);
  if(offset+length>v.byteLength)fail('TrueTypeテーブル範囲');
  if(tag===0x6d617870){if(count!==null||length<6||v.getUint32(offset)!==0x00010000)fail('TrueType maxp');count=v.getUint16(offset+4)}
 }
 if(!count)fail('TrueType字形数');return count;
}
export async function resolveSubsetText(font,decodeBytes){
 if(!allowed(font,['Type','Subtype','BaseFont','Encoding','DescendantFonts','ToUnicode'])||!named(font,'Encoding','Identity-H'))fail('CIDフォントの形式');
 const descendants=font.lookupMaybe(name('DescendantFonts'),PDFArray);
 if(descendants?.size()!==1)fail('CIDフォントの構成');
 const cid=descendants.lookup(0,PDFDict);
 if(!allowed(cid,['Type','Subtype','BaseFont','CIDSystemInfo','FontDescriptor','CIDToGIDMap','W','DW'])||!named(cid,'Subtype','CIDFontType2')||!named(cid,'CIDToGIDMap','Identity')||font.lookup(name('BaseFont'))!==cid.lookup(name('BaseFont')))fail('CIDフォントの属性');
 const info=cid.lookupMaybe(name('CIDSystemInfo'),PDFDict);
 if(!info||info.lookupMaybe(name('Registry'),PDFString)?.decodeText()!=='Adobe'||info.lookupMaybe(name('Ordering'),PDFString)?.decodeText()!=='Identity'||number(info,'Supplement')!==0)fail('CIDSystemInfo');
 const descriptor=cid.lookupMaybe(name('FontDescriptor'),PDFDict);
 if(!descriptor||descriptor.lookup(name('FontName'))!==font.lookup(name('BaseFont')))fail('CIDフォント記述子');
 const file=descriptor.lookupMaybe(name('FontFile2'),PDFRawStream);
 if(!file)fail('TrueType埋め込みなし');
 const glyphs=glyphCount(await decodeBytes(file,['Length','Filter','Length1']));
 const unicode=font.lookupMaybe(name('ToUnicode'),PDFRawStream);
 if(!unicode)fail('ToUnicodeなし');
 const {byCode,byChar}=cmap(new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await decodeBytes(unicode,['Length','Filter'])));
 const widths=new Map(),w=cid.lookupMaybe(name('W'),PDFArray);
 if(!w||w.size()%2)fail('CID幅配列');
 for(let i=0;i<w.size();i+=2){
  const first=w.lookup(i,PDFNumber).asNumber(),values=w.lookup(i+1,PDFArray);
  if(!Number.isSafeInteger(first)||first<0||values.size()>MAX_CODES)fail('CID幅範囲');
  for(let j=0;j<values.size();j++){
   const code=first+j,width=values.lookup(j,PDFNumber).asNumber();
   if(code>=glyphs||widths.has(code)||!Number.isFinite(width)||width<0||width>10000||widths.size>=MAX_CODES)fail('CID幅');
   widths.set(code,width);
  }
 }
 for(const code of byCode.keys())if(code>=glyphs||!widths.has(code))fail('未確認字形・CID幅');
 const ascent=number(descriptor,'Ascent'),descent=number(descriptor,'Descent');
 if(![ascent,descent].every(Number.isFinite)||ascent<=0||descent>0||ascent>10000||descent< -10000)fail('CIDフォント高さ');
 const encode=value=>{
  if(typeof value!=='string'||!value.trim()||value.length<1||value.length>500)fail('文字列長');
  return '<'+Array.from(value,ch=>{
   if(!byChar.has(ch))fail('元フォントに未収録の文字: '+ch);
   return byChar.get(ch).toString(16).padStart(4,'0');
  }).join('').toUpperCase()+'>';
 };
 return {mode:'subset',availableCharacters:[...byChar.keys()].join(''),encode,
  decode(hex){
   if(!/^<(?:[0-9a-fA-F]{4}){1,500}>$/.test(hex))fail('CID文字コード');
   const value=hex.slice(1,-1).match(/.{4}/g).map(h=>{
    const code=parseInt(h,16);if(!byCode.has(code))fail('未確認CID文字コード');return byCode.get(code);
   }).join('');
   if(!value.trim())fail('空文字列');return value;
  },
  metrics(value,size){const width=Array.from(value,ch=>widths.get(byChar.get(ch))).reduce((a,b)=>a+b,0);return {width:width*size/1000,ascent:ascent*size/1000,descent:descent*size/1000}}
 };
}
