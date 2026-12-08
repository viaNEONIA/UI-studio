// Settings modal and revised toolbar layout. Dependencies are provided by the editor.
(function(global){
'use strict';
function setupRevisedUI($,document){
 const primary=$('primaryToolbar'),secondary=$('secondaryToolbar'),nav=$('pageNavigation'),settings=$('screenSettings'),button=$('quickSettingsPanel');
 primary.insertBefore($('modeLabel'),$('exportActions'));
 const fileControls=document.createElement('div');fileControls.id='noteToolbar';
 fileControls.append($('newNote'),$('openNote'),$('undo'),$('redo'),nav,button);
 secondary.prepend(fileControls);$('noteActions').remove();
 button.textContent='⚙ 画面設定';button.setAttribute('aria-haspopup','dialog');
 const dialog=document.createElement('dialog');dialog.id='screenSettingsDialog';dialog.setAttribute('aria-labelledby','screenSettingsTitle');
 const heading=document.createElement('header');heading.innerHTML='<strong id="screenSettingsTitle">画面設定</strong><button type="button" id="closeScreenSettings">閉じる</button>';
 settings.open=true;settings.querySelector(':scope > summary').hidden=true;dialog.append(heading,settings);document.body.append(dialog);
 const pdfMode=$('pdfExportMode').closest('label');$('pdfExportOptions').querySelector(':scope > summary').after(pdfMode);
 button.onclick=()=>{settings.open=true;dialog.showModal();button.setAttribute('aria-expanded','true');button.setAttribute('aria-pressed','true')};
 $('closeScreenSettings').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{button.setAttribute('aria-expanded','false');button.setAttribute('aria-pressed','false');button.focus()});
 button.setAttribute('aria-controls',dialog.id);button.setAttribute('aria-expanded','false');button.setAttribute('aria-pressed','false');
}
global.KaigiNoteEditorUI=Object.freeze({setupRevisedUI});
})(window);
