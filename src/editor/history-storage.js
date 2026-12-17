// Internal snapshots only. Saved note JSON remains unchanged.
// Large immutable strings (PDF/image/HTML data) are referenced rather than
// repeatedly serialized into each snapshot. Escape the private token prefix.
(function(global){
'use strict';
const prefix='\u0000KNH:',largeThreshold=64*1024;
function capture(project){
 const assets=[],indexes=new Map();
 const json=JSON.stringify(project,(_key,value)=>{
  if(typeof value!=='string')return value;
  if(value.length>=largeThreshold){
   if(!indexes.has(value)){indexes.set(value,assets.length);assets.push(value)}
   return prefix+'a'+indexes.get(value);
  }
  return value.startsWith(prefix)?prefix+'s'+value:value;
 });
 return {json,assets};
}
function restore(entry){
 return JSON.parse(entry.json,(_key,value)=>{
  if(typeof value!=='string'||!value.startsWith(prefix))return value;
  const type=value[prefix.length],rest=value.slice(prefix.length+1);
  if(type==='s')return rest;
  if(type==='a')return entry.assets[Number(rest)];
  throw Error('Invalid internal history snapshot');
 });
}
// Budget metadata separately from unique large payloads. Keep one entry even
// above the thresholds, as before, so at least one undo remains available.
function trim(stack,{maxEntries=80,metadataLimit=32*1024*1024,assetLimit=160*1024*1024}={}){
 let metadata=0,assetChars=0;
 const refs=new Map();
 for(const entry of stack){
  metadata+=entry.json.length;
  for(const asset of entry.assets){
   const count=refs.get(asset)||0;
   if(!count)assetChars+=asset.length;
   refs.set(asset,count+1);
  }
 }
 while(stack.length>1&&(stack.length>maxEntries||metadata>metadataLimit||assetChars>assetLimit)){
  const entry=stack.shift();metadata-=entry.json.length;
  for(const asset of entry.assets){
   const count=refs.get(asset)-1;
   if(count)refs.set(asset,count);else{refs.delete(asset);assetChars-=asset.length}
  }
 }
 return {entries:stack.length,metadataChars:metadata,uniqueAssetChars:assetChars};
}
global.KaigiNoteHistory=Object.freeze({capture,restore,trim});
})(window);
