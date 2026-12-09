// IndexedDB recovery storage; preserve existing database and record format.
(function(global){
'use strict';
async function openRecovery(indexedDB){return new Promise((resolve,reject)=>{const request=indexedDB.open('ui-studio-recovery',1);request.onupgradeneeded=()=>request.result.createObjectStore('projects');request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error)})}
async function readLatest(recoveryDB){return new Promise((resolve,reject)=>{const r=recoveryDB.transaction('projects').objectStore('projects').get('latest');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)})}
async function writeLatest(recoveryDB,data){const tx=recoveryDB.transaction('projects','readwrite');tx.objectStore('projects').put(data,'latest');await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error)});}
global.KaigiNoteRecovery=Object.freeze({openRecovery,readLatest,writeLatest});
})(window);
