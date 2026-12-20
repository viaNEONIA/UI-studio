import {editSimplePath} from './pdf-simple-path-edit.mjs';
import {decodePDFSource} from './pdf-binary.mjs';
export const PDF_EDIT_HISTORY_LIMIT=20;
const sha=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),n=>n.toString(16).padStart(2,'0')).join('');
async function verify(bytes,hash){if(await sha(bytes)!==hash)throw Error('編集履歴の再現結果が一致しません');return bytes}
function compact(command){
  if(!command||typeof command!=='object'||Array.isArray(command))throw Error('編集履歴の操作が無効です');
  const {pageNumber,sourceHash,id,action,dx=0,dy=0,text}=command;
  if(!Number.isSafeInteger(pageNumber)||pageNumber<1||pageNumber>50||typeof sourceHash!=='string'||!/^[a-f0-9]{64}$/.test(sourceHash)||typeof id!=='string'||!/^path-\d{1,6}$/.test(id)||!['move','delete','replaceText'].includes(action)||![dx,dy].every(Number.isFinite)||action==='replaceText'&&(typeof text!=='string'||text.length>500))throw Error('編集履歴の操作が無効です');
  return Object.freeze({pageNumber,sourceHash,id,action,dx,dy,...(action==='replaceText'?{text}:{})});
 }
const validHash=value=>typeof value==='string'&&/^[a-f0-9]{64}$/.test(value);
function parseSaved(value,limit=PDF_EDIT_HISTORY_LIMIT){
 if(!value||typeof value!=='object'||Array.isArray(value)||value.version!==1||!Array.isArray(value.entries)||!value.entries.length||value.entries.length>limit||!Number.isSafeInteger(value.cursor)||value.cursor<0||value.cursor>value.entries.length||!validHash(value.originalHash))throw Error('保存されたPDF編集履歴の形式が無効です');
 let previous=value.originalHash;
 const entries=value.entries.map(entry=>{
  const op=compact(entry);
  if(op.sourceHash!==previous||!validHash(entry.resultHash)||Object.keys(entry).some(key=>!Object.hasOwn(op,key)&&key!=='resultHash'))throw Error('PDF編集履歴の連鎖が無効です');
  previous=entry.resultHash;return Object.freeze({...op,resultHash:previous});
 });
 if(Object.keys(value).some(key=>!['version','cursor','originalHash','entries'].includes(key)))throw Error('保存されたPDF編集履歴の形式が無効です');
 return {entries,cursor:value.cursor};
}
export function validatePDFEditHistories(project){
 if(!Object.hasOwn(project,'pdfEditHistories'))return;
 const histories=project.pdfEditHistories;
 if(!histories||typeof histories!=='object'||Array.isArray(histories)||Object.keys(histories).length>100)throw Error('PDF編集履歴の一覧が無効です');
 const used=new Set(project.screens.map(sc=>sc?.background?.pdf?.sourceId));
 for(const [id,value] of Object.entries(histories)){
  if(!used.has(id)||!Object.hasOwn(project.pdfSources||{},id))throw Error('PDF編集履歴の原本参照が無効です');
  parseSaved(value);
 }
}
// Keep compact operations, not a full PDF buffer per undo step. The caller owns
// the current PDF; the original is supplied lazily as a fresh byte array.
export function createPDFEditJournal({original,edit=editSimplePath,limit=PDF_EDIT_HISTORY_LIMIT}){
 if(typeof original!=='function'||typeof edit!=='function'||!Number.isSafeInteger(limit)||limit<1)throw Error('編集履歴設定が無効です');
 let entries=[],cursor=0,busy=false;
 const state=()=>({cursor,length:entries.length,limit,canUndo:cursor>0,canRedo:cursor<entries.length});
 // Advance history only after the candidate PDF has passed inspection AND
 // the caller successfully rendered/installed it. Failed writes are atomic.
 async function transition(next,nextCursor,produce,install){
  if(busy)throw Error('編集履歴の処理中です');
  busy=true;
  try{
   const bytes=await produce();
   await install(bytes,nextCursor!==0);
   entries=next;cursor=nextCursor;
  }finally{busy=false}
 }
 async function append(current,command,install){
  if(cursor>=limit)throw Error('試験編集の履歴上限（'+limit+'操作）です。PDFを保存してから原本に戻してください。');
  const op=compact(command),next=[...entries.slice(0,cursor),op];
  await transition(next,cursor+1,async()=>{const bytes=await edit(current,op);next[next.length-1]=Object.freeze({...op,resultHash:await sha(bytes)});return bytes},install);
 }
 async function replay(count){
  let bytes=await original();
  for(let i=0;i<count;i++)bytes=await verify(await edit(bytes,entries[i]),entries[i].resultHash);
  return count?bytes:verify(bytes,entries[0].sourceHash);
 }
 async function undo(install){
  if(!cursor)return false;
  const target=cursor-1;await transition(entries,target,()=>replay(target),install);return true;
 }
 async function redo(current,install){
  if(cursor>=entries.length)return false;
  const target=cursor+1,op=entries[cursor];await transition(entries,target,async()=>verify(await edit(current,op),op.resultHash),install);return true;
 }
 async function reset(install){await transition([],0,original,install)}
 function serialize(){return entries.length?{version:1,originalHash:entries[0].sourceHash,cursor,entries:entries.map(op=>({...op}))}:null}
 async function restore(saved,install){
  const next=parseSaved(saved,limit);
  await transition(next.entries,next.cursor,async()=>{
   let bytes=await verify(await original(),saved.originalHash),atCursor=next.cursor===0?bytes:null;
   for(let i=0;i<next.entries.length;i++){
    const op=next.entries[i];bytes=await verify(await edit(bytes,op),op.resultHash);
    if(i+1===next.cursor)atCursor=bytes;
   }
   return atCursor;
  },install);
 }
 return Object.freeze({state,append,undo,redo,reset,serialize,restore});
}

// Resolve a single source at its saved cursor, including verification of the unused
// redo branch. No state from the caller is mutated, and no edited bytes are persisted.
export async function replaySavedPDFSource(source,saved){
 const journal=createPDFEditJournal({original:()=>decodePDFSource(source)});
 let bytes;await journal.restore(saved,candidate=>{bytes=candidate});return bytes;
}
