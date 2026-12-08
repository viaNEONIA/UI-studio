import { readFile } from 'node:fs/promises';

// Source HTML can run directly with local stylesheets; distribution embeds them.
export async function inlineEditorStyles(source){
 for(const [name,link,tag] of [
  ['editor-base',"<link rel=\"stylesheet\" href=\"src/styles/editor-base.css\">",'<style>'],
  ['editor-revised',"<link rel=\"stylesheet\" id=\"revised-ui-css\" href=\"src/styles/editor-revised.css\">",'<style id="revised-ui-css">']
 ]){
  if(source.split(link).length!==2)throw new Error('Expected one CSS link: '+name);
  const css=await readFile(new URL('../src/styles/'+name+'.css',import.meta.url),'utf8');
  if(/<\/style/i.test(css))throw new Error('Unexpected closing style tag in '+name);
  source=source.replace(link,()=>tag+css+'</style>');
 }
 return source;
}
