import {objectTree} from './compound-objects.mjs';
export const actions=['review','modify','move','resize','add','remove','replace'];
const finite=v=>typeof v==='number'&&Number.isFinite(v);
const rect=b=>b&&['x','y','width','height'].every(k=>finite(b[k]))&&b.width>=0&&b.height>=0;
const text=(s,max=10000)=>typeof s==='string'&&s.length<=max;
const own=(o,k)=>o&&Object.hasOwn(o,k);
export async function htmlHash(html){const bytes=new TextEncoder().encode(html),digest=await crypto.subtle.digest('SHA-256',bytes);return [...new Uint8Array(digest)].map(b=>b.toString(16).padStart(2,'0')).join('')}
export async function verifyHTMLSource(source){if(await htmlHash(source.html)!==source.sourceHash)throw Error('元HTMLのハッシュが一致しません。原本を再取り込みしてください');return source}
export function validateHTMLProject(p){
 const fail=()=>{throw Error('HTML資料・AI指示の形式が正しくありません')};
 if(p.htmlSources!=null){if(typeof p.htmlSources!=='object'||Array.isArray(p.htmlSources)||Object.keys(p.htmlSources).length>50)fail();for(const [id,s]of Object.entries(p.htmlSources)){if(!id||!s||!text(s.name,300)||!s.name||!text(s.html,10*1024*1024)||!s.html||!text(s.sourceHash,64)||!/^([a-f0-9]{64})$/.test(s.sourceHash)||!s.viewport||!['width','height'].every(k=>Number.isInteger(s.viewport[k])&&s.viewport[k]>0&&s.viewport[k]<=4096))fail()}}
 for(const sc of p.screens){const h=sc.background?.html;if(h){if(!own(p.htmlSources,h.sourceId)||sc.background.pdf||!Number.isInteger(h.slideIndex)||h.slideIndex<0||!text(h.selector,4000)||!['width','height'].every(k=>finite(h[k])&&h[k]>0&&h[k]<=4096)||!Array.isArray(h.targets)||h.targets.length>5000)fail();for(const t of h.targets)if(!t||!text(t.selector,4000)||!t.selector||!text(t.textHint,300)||t.elementId!=null&&!text(t.elementId,1000)||!rect(t.bounds))fail()}
 for(const e of objectTree(sc.elements)){const a=e.aiInstruction;if(a!=null&&(!a||typeof a!=='object'||Array.isArray(a)||!text(a.text)||!actions.includes(a.action)||a.targetSelector!=null&&!text(a.targetSelector,4000)||a.sourceId!=null&&!text(a.sourceId,200)||a.slideIndex!=null&&(!Number.isInteger(a.slideIndex)||a.slideIndex<0)))fail()}}
 return p;
}
export function pruneHTMLSources(p){if(p.htmlSources){const used=new Set(p.screens.map(s=>s.background?.html?.sourceId));p.htmlSources=Object.fromEntries(Object.entries(p.htmlSources).filter(([id])=>used.has(id)));if(!Object.keys(p.htmlSources).length)delete p.htmlSources}}
