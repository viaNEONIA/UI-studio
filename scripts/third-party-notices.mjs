import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';

// Include only packages with bytes in a bundled output, not build-only dependencies.
export function bundledPackages(metafiles,lock){
 const roots=Object.keys(lock.packages).filter(p=>p.startsWith('node_modules/')).sort((a,b)=>b.length-a.length);
 const selected=new Set(['node_modules/pdfjs-dist']); // separately embedded PDF assets
 for(const meta of metafiles)for(const output of Object.values(meta.outputs))for(const [input,info] of Object.entries(output.inputs)){
  if(!info.bytesInOutput||!input.startsWith('node_modules/'))continue;
  const root=roots.find(p=>input.startsWith(p+'/'));
  if(!root)throw Error('Missing package-lock entry for '+input);
  selected.add(root);
 }
 return [...selected].sort();
}
export async function collectThirdPartyNotices(metafiles,root='.'){
 const lock=JSON.parse(await readFile(join(root,'package-lock.json'),'utf8'));
 const sections=['会議ノート / Third-party notices','本体のライセンスは未設定です。以下は同梱した第三者資産のライセンスです。'];
 for(const path of bundledPackages(metafiles,lock)){
  const pkg=lock.packages[path];
  if(!pkg?.license||!pkg.version)throw Error('Missing license metadata: '+path);
  const files=(await readdir(join(root,path),{withFileTypes:true})).filter(f=>f.isFile()&&/^(licen[cs]e|copying|notice|copyright)([._-]|$)/i.test(f.name)).map(f=>f.name).sort();
  if(!files.length)throw Error('Missing license text: '+path);
  let license=pkg.license;
  if(path==='node_modules/jszip')license+=' (selected: MIT)';
  if(path==='node_modules/dompurify')license+=' (selected: Apache-2.0)';
  sections.push(path+' @ '+pkg.version+' / '+license);
  for(const file of files)sections.push(file+'\n'+await readFile(join(root,path,file),'utf8'));
 }
 for(const dir of ['standard_fonts','wasm','cmaps']){
  const path='node_modules/pdfjs-dist/'+dir;
  for(const name of (await readdir(join(root,path))).filter(n=>/LICENSE|NOTICE|COPYING/i.test(n)).sort())sections.push(path+'/'+name+'\n'+await readFile(join(root,path,name),'utf8'));
 }
 sections.push(await readFile(join(root,'assets/FONT_LICENSE.txt'),'utf8'));
 return sections.join('\n\n')+'\n';
}
export function embedThirdPartyNotices(html,notices){
 const end='</body></html>';
 if(html.split(end).length!==2)throw Error('Expected one HTML ending');
 const escaped=notices.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 return html.replace(end,()=>'<template id="thirdPartyNotices"><pre>'+escaped+'</pre></template>'+end);
}
