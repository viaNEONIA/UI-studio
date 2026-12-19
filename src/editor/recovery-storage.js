// IndexedDB recovery storage; preserve existing database and record format.
(function(global){
'use strict';
async function openRecovery(indexedDB){return new Promise((resolve,reject)=>{const request=indexedDB.open('ui-studio-recovery',1);request.onupgradeneeded=()=>request.result.createObjectStore('projects');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)})}
async function readLatest(recoveryDB){return new Promise((resolve,reject)=>{const r=recoveryDB.transaction('projects').objectStore('projects').get('latest');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function writeLatest(recoveryDB,data){const tx=recoveryDB.transaction('projects','readwrite');tx.objectStore('projects').put(data,'latest');await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});}
// One in-flight write; waiting revisions retain no serialized project.
// A newer edit invalidates the status of earlier attempts, even if they fail.
function createLatestWriter({snapshot,write,notify,delay=800,setTimer=setTimeout,clearTimer=clearTimeout}){
 let revision=0,committed=0,active=0,timer=null,requested=false,waiters=[];
 function cancelTimer(){if(timer!==null){clearTimer(timer);timer=null}}
 function mark(){
  revision++;notify('pending');cancelTimer();requested=false;
  timer=setTimer(()=>{timer=null;requested=true;run()},delay);
 }
 async function run(){
  if(active||!requested)return;
  requested=false;
  if(committed===revision)return;
  const version=revision;active=version;let ok=false;
  try{
   await write(snapshot());committed=version;ok=true;
   if(version===revision)notify('saved');
  }catch(error){if(version===revision)notify('failed',error)}
  finally{
   active=0;
   const remaining=[];
   for(const waiter of waiters){if(waiter.version<=version)waiter.resolve(ok);else remaining.push(waiter)}
   waiters=remaining;
   if(requested)run();
  }
 }
 function flush({force=false}={}){
  if(force)mark();
  cancelTimer();
  if(committed===revision)return Promise.resolve(true);
  const result=new Promise(resolve=>waiters.push({version:revision,resolve}));
  if(active!==revision){requested=true;run()}
  return result;
 }
 return Object.freeze({mark,flush});
}
global.KaigiNoteRecovery=Object.freeze({openRecovery,readLatest,writeLatest,createLatestWriter});
})(window);
