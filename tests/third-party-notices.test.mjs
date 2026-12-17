import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,mkdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {bundledPackages,collectThirdPartyNotices,embedThirdPartyNotices} from '../scripts/third-party-notices.mjs';

const lock={packages:{
 'node_modules/pdfjs-dist':{version:'1',license:'Apache-2.0'},
 'node_modules/example':{version:'2',license:'MIT'},
 'node_modules/example/node_modules/child':{version:'3',license:'BSD-3-Clause'},
 'node_modules/unused':{version:'4',license:'MIT'}
}};
const meta={outputs:{bundle:{inputs:{
 'node_modules/example/index.js':{bytesInOutput:10},
 'node_modules/example/node_modules/child/index.js':{bytesInOutput:2},
 'node_modules/unused/index.js':{bytesInOutput:0},
 'src/editor.js':{bytesInOutput:8}
}}}};
test('bundled package detection includes nested packages and excludes unused inputs',()=>{
 assert.deepEqual(bundledPackages([meta],lock),['node_modules/example','node_modules/example/node_modules/child','node_modules/pdfjs-dist']);
 assert.throws(()=>bundledPackages([{outputs:{x:{inputs:{'node_modules/missing/index.js':{bytesInOutput:1}}}}}],lock),/Missing package-lock/);
});
test('notice collection preserves license texts and rejects missing licenses',async()=>{
 const root=await mkdtemp(join(tmpdir(),'kaigi-notice-'));
 try{
  await writeFile(join(root,'package-lock.json'),JSON.stringify(lock));
  for(const path of ['node_modules/example','node_modules/example/node_modules/child','node_modules/pdfjs-dist','node_modules/pdfjs-dist/standard_fonts','node_modules/pdfjs-dist/wasm','node_modules/pdfjs-dist/cmaps','assets'])await mkdir(join(root,path),{recursive:true});
  for(const [path,text] of [['node_modules/example/LICENSE','example license'],['node_modules/example/node_modules/child/LICENSE.md','child license'],['node_modules/pdfjs-dist/LICENSE','PDF license'],['node_modules/pdfjs-dist/wasm/LICENSE','wasm license'],['assets/FONT_LICENSE.txt','font license']])await writeFile(join(root,path),text);
  const notices=await collectThirdPartyNotices([meta],root);
  for(const text of ['example license','child license','PDF license','wasm license','font license','BSD-3-Clause'])assert.ok(notices.includes(text));
  assert.ok(!notices.includes('node_modules/unused'));
  await rm(join(root,'node_modules/example/LICENSE'));
  await assert.rejects(collectThirdPartyNotices([meta],root),/Missing license text/);
 }finally{await rm(root,{recursive:true,force:true})}
});
test('standalone HTML embeds notices as inert escaped text',()=>{
 const html=embedThirdPartyNotices('<html><body></body></html>','A & B <script>danger</script>');
 assert.match(html,/<template id="thirdPartyNotices"><pre>A &amp; B &lt;script&gt;danger&lt;\/script&gt;<\/pre><\/template>/);
 assert.throws(()=>embedThirdPartyNotices('<html>','text'),/Expected final HTML ending/);
});

test('notice insertion targets the outer document, not exported HTML strings',()=>{
 const html='<html><body><script>const saved=\`<html><body></body></html>\`;</script></body>\n</html>\n';
 const result=embedThirdPartyNotices(html,'license');
 assert.ok(result.includes('<script>const saved=\`<html><body></body></html>\`;</script>'));
 assert.ok(result.endsWith('<template id="thirdPartyNotices"><pre>license</pre></template></body>\n</html>\n'));
});
test('actual installed fontkit notices include upstream text and bundled attributions',async()=>{
 const meta={outputs:{bundle:{inputs:{'node_modules/@pdf-lib/fontkit/dist/fontkit.es.js':{bytesInOutput:1}}}}};
 const text=await collectThirdPartyNotices([meta]);
 for(const marker of ['Original upstream MIT text','Devon Govett','Joyent','Niklas von Hertzen','Google Inc.','Pre-bundled dependency inventory requires separate manual review'])assert.ok(text.includes(marker),marker);
});
