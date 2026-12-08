import { readFile } from 'node:fs/promises';

// Preserve the original cascade and style element attributes in the standalone HTML.
export async function inlineEditorStyles(source){
 for(const name of ['editor-base','editor-revised']){
  const marker='/* INLINE_CSS:'+name+' */';
  if(source.split(marker).length!==2)throw new Error('Expected one CSS placeholder: '+name);
  const css=await readFile(new URL('../src/styles/'+name+'.css',import.meta.url),'utf8');
  if(/<\/style/i.test(css))throw new Error('Unexpected closing style tag in '+name);
  source=source.replace(marker,()=>css);
 }
 return source;
}
