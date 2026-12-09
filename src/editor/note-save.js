// File output operations; editor retains ownership of current project and file handle.
(function(global){
'use strict';
async function saveJSON({window,data,saveAs,noteSaveHandle,namedDownload,download}){
 if(window.showSaveFilePicker){const handle=(!saveAs&&noteSaveHandle)||await window.showSaveFilePicker({suggestedName:namedDownload('会議ノート.json'),types:[{description:'ノートデータ',accept:{'application/json':['.json']}}]});const writable=await handle.createWritable();try{await writable.write(data);await writable.close();return handle}catch(error){await writable.abort().catch(()=>{});throw error}}
 download('会議ノート.json',data,'application/json');return noteSaveHandle;
}
async function backupNote({window,tell,action,getProject,getPropertySettings,download}){
 if(!window.MeetingTools?.packageBackup){tell('ZIPバックアップにはビルド済みの配布版を使用してください');return false}
 return action(async()=>{const blob=await window.MeetingTools.packageBackup(JSON.stringify(getProject(),null,2),JSON.stringify(getPropertySettings(),null,2));download('会議ノート-バックアップ.zip',blob,'application/zip');tell('ノート全ページ・背景資料・スタンプ・プロパティ設定をZIPに保存しました');return true});
}
global.KaigiNoteSave=Object.freeze({saveJSON,backupNote});
})(window);
