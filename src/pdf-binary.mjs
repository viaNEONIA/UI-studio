// The fallback encodes 48 KiB of bytes / decodes 64 KiB of Base64 at a time.
// The byte chunk must be divisible by three so only the final chunk has padding.
const BYTE_CHUNK=48*1024,BASE64_CHUNK=BYTE_CHUNK/3*4;
export function encodeBase64Chunks(bytes){
 const parts=[];
 for(let i=0;i<bytes.length;i+=BYTE_CHUNK)parts.push(btoa(String.fromCharCode(...bytes.subarray(i,i+BYTE_CHUNK))));
 return parts.join('');
}
export function decodeBase64Chunks(source){
 // Match atob's ASCII whitespace handling without copying canonical saved data.
 if(/[\t\n\f\r ]/.test(source))source=source.replace(/[\t\n\f\r ]/g,'');
 if(!source.length)return new Uint8Array(0);
 const tailStart=Math.floor((source.length-1)/BASE64_CHUNK)*BASE64_CHUNK;
 const tail=atob(source.slice(tailStart)),bytes=new Uint8Array(tailStart/4*3+tail.length);
 for(let i=0;i<tailStart;i+=BASE64_CHUNK){
  const chunk=atob(source.slice(i,i+BASE64_CHUNK));
  // Padding is only legal at the end of the complete source.
  if(chunk.length!==BYTE_CHUNK)throw new DOMException('Invalid Base64 padding','InvalidCharacterError');
  const offset=i/4*3;
  for(let j=0;j<chunk.length;j++)bytes[offset+j]=chunk.charCodeAt(j);
 }
 for(let j=0;j<tail.length;j++)bytes[bytes.length-tail.length+j]=tail.charCodeAt(j);
 return bytes;
}
export function encodePDFSource(bytes){
 return typeof bytes.toBase64==='function'?bytes.toBase64():encodeBase64Chunks(bytes);
}
export function decodePDFSource(source){
 return typeof Uint8Array.fromBase64==='function'?Uint8Array.fromBase64(source):decodeBase64Chunks(source);
}
