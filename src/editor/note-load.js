// Decode and validate note data before editor state is replaced.
(function(global){
'use strict';
function parseNote(text,validateProject){return validateProject(JSON.parse(text))}
async function readJSON(file,validateProject){return parseNote(await file.text(),validateProject)}
async function readZIP({window,file,validateProject,validatePropertySettings}){if(!window.MeetingTools?.unpackBackup)throw Error('ZIP読込には配布版を使用してください');const unpacked=await window.MeetingTools.unpackBackup(file),data=validateProject(JSON.parse(unpacked.note)),settings=unpacked.settings?validatePropertySettings(JSON.parse(unpacked.settings)):null;return {data,settings}}
global.KaigiNoteLoad=Object.freeze({parseNote,readJSON,readZIP});
})(window);
