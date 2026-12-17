import {readFile,readdir} from 'node:fs/promises';
import {join} from 'node:path';
import {createHash} from 'node:crypto';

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
// fontkit 1.1.1 declares MIT but ships no standalone LICENSE. Restrict the
// reviewed exception to the exact published bundle; never waive unknown licenses.
async function fontkitNotices(root,path,pkg){
 if(path!=='node_modules/@pdf-lib/fontkit'||pkg.version!=='1.1.1'||pkg.license!=='MIT')return null;
 const source=await readFile(join(root,path,'dist/fontkit.es.js'),'utf8');
 const hash=createHash('sha256').update(source).digest('hex');
 if(hash!=='62ad9c769e6a7a9028b0c711504908f0a231955b39619aaabd56dd4eabe800be')throw Error('fontkit bundle changed; review third-party notices');
 const upstream=await readFile(join(root,'assets/third-party/fontkit-upstream-MIT.txt'),'utf8');
 if(!upstream.trim())throw Error('Missing upstream fontkit MIT text');
 const comments=[...source.matchAll(/^[ \t]*\/\*[\s\S]*?\*\/|(?:^[ \t]*\/\/[^\n]*\n)+/gm)]
  .map(m=>m[0].trim()).filter(c=>/copyright/i.test(c)&&/licen[cs]e|permission is hereby granted/i.test(c));
 if(!comments.some(c=>c.includes('Joyent'))||!comments.some(c=>c.includes('Niklas von Hertzen'))||!comments.some(c=>c.includes('Google Inc.')))throw Error('Missing fontkit bundled notices');
 return [
  'Published package declares MIT (package.json and README); no standalone LICENSE included.',
  'Original upstream MIT text (foliojs/fontkit, commit 9cfc8a21db0aa7199744e527db87aa82dd24756d):\n'+upstream,
  'Copyright/license comments from the published fontkit.es.js (pre-bundled dependencies):\n'+comments.join('\n\n'),
  'Apache-2.0 full text is also included below in the pdfjs-dist LICENSE. Pre-bundled dependency inventory requires separate manual review.'
 ];
}
export async function collectThirdPartyNotices(metafiles,root='.'){
 const lock=JSON.parse(await readFile(join(root,'package-lock.json'),'utf8'));
 const sections=['会議ノート / Third-party notices','本体のライセンスは未設定です。以下は同梱した第三者資産のライセンスです。'];
 for(const path of bundledPackages(metafiles,lock)){
  const pkg=lock.packages[path];
  if(!pkg?.license||!pkg.version)throw Error('Missing license metadata: '+path);
  const files=(await readdir(join(root,path),{withFileTypes:true})).filter(f=>f.isFile()&&/^(licen[cs]e|copying|notice|copyright)([._-]|$)/i.test(f.name)).map(f=>f.name).sort();
  const fallback=files.length?null:await fontkitNotices(root,path,pkg);
  if(!files.length&&!fallback)throw Error('Missing license text: '+path);
  let license=pkg.license;
  if(path==='node_modules/jszip')license+=' (selected: MIT)';
  if(path==='node_modules/dompurify')license+=' (selected: Apache-2.0)';
  sections.push(path+' @ '+pkg.version+' / '+license);
  if(fallback)sections.push(...fallback);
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
 const end=/<\/body>\s*<\/html>\s*$/i;
 if(!end.test(html))throw Error('Expected final HTML ending');
 const escaped=notices.replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
 return html.replace(end,closing=>'<template id="thirdPartyNotices"><pre>'+escaped+'</pre></template>'+closing);
}
