// Avoid Uint8Array.from(string, fn), which materializes the entire iterable
// before allocating a typed array. Large retained PDFs need only two buffers.
export function decodePDFSource(source){
 const binary=atob(source),bytes=new Uint8Array(binary.length);
 for(let i=0;i<binary.length;i++)bytes[i]=binary.charCodeAt(i);
 return bytes;
}
