import {readFile} from 'node:fs/promises';

// Ordered classic scripts: source HTML loads them directly; distribution embeds them.
export const editorScripts=Object.freeze(['settings-ui','marquee-selection','rotation-ui','drawing-overlays','guidelines','layer-ui','property-ui','recovery-storage','note-save','note-load','history-storage']);

export async function inlineEditorScripts(source){
 const paths=editorScripts.map(name=>'src/editor/'+name+'.js');
 const actual=[...source.matchAll(/<script src="(src\/editor\/[^"]+)"><\/script>/g)].map(m=>m[1]);
 if(actual.length!==paths.length||actual.some((path,i)=>path!==paths[i]))throw Error('Editor script list/order does not match manifest');
 for(const path of paths){
  const tag='<script src="'+path+'"></script>';
  const script=await readFile(new URL('../'+path,import.meta.url),'utf8');
  if(/<\/script/i.test(script))throw Error('Unexpected closing script tag in '+path);
  source=source.replace(tag,()=>'<script>'+script+'</script>');
 }
 return source;
}
