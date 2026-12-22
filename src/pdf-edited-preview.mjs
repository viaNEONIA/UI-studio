// Keep one page preview and at most one running replay/render. New requests
// supersede queued requests, and a cleared/obsolete result cannot be installed.
export function createEditedPreviewCache(render){
 let current=null,queue=Promise.resolve();
 function request({source,saved,pageNumber}){
  const key=JSON.stringify(saved);
  if(current?.source===source&&current.key===key&&current.pageNumber===pageNumber)return current;
  const entry={source,key,pageNumber,promise:null};
  current=entry;
  entry.promise=queue.then(async()=>{
   if(current!==entry)return null;
   const result=await render({source,saved,pageNumber,isCurrent:()=>current===entry});
   return current===entry?result:null;
  });
  queue=entry.promise.catch(()=>{});
  return entry;
 }
 return {request,clear(){current=null},isCurrent:entry=>current===entry};
}
