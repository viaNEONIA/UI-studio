import {decodePDFSource} from './pdf-binary.mjs';
import {inspectSimplePaths} from './pdf-simple-path-edit.mjs';
import {createPDFEditJournal} from './pdf-source-edit-journal.mjs';
import {renderSourceEditPreview} from './pdf-background.mjs';
import {sourcePathBounds,nativeDisplacement,hitSourcePaths} from './pdf-source-editor-geometry.mjs';
const MAX_CANDIDATES=2000;
const message=error=>error?.message||String(error);
// Separate trial copy. The caller supplies a source string, never its mutable
// project object. No note, background, recovery, history or export state changes.
export function openBasePDFEditor({source,pageNumber}){
 if(document.querySelector('#basePDFEditor[open]'))return;
 const dialog=document.createElement('dialog');dialog.id='basePDFEditor';dialog.className='base-pdf-editor';dialog.setAttribute('aria-labelledby','basePDFEditorTitle');
 dialog.innerHTML=`<header><h2 id="basePDFEditorTitle">ベースPDF編集（試験）</h2><button id="basePDFClose" type="button">閉じる</button></header>
 <p class="base-pdf-notice">原本と会議ノートは変更しません。編集した元PDF全体を別ファイルに保存します。会議ノートの注釈は含みません。文字・画像の編集は元データの完全消去（墨消し）ではありません。</p>
 <div class="base-pdf-layout"><div class="base-pdf-preview"><div id="basePDFStage" class="base-pdf-stage" aria-label="PDFプレビュー"><canvas></canvas><div id="basePDFHighlight" hidden></div></div></div>
 <div class="base-pdf-controls"><label for="basePDFPath">編集対象</label><select id="basePDFPath" disabled><option value="">未選択</option></select>
 <label for="basePDFMoveX">右方向（pt）</label><input id="basePDFMoveX" type="number" value="0" step="any" min="-100000" max="100000" disabled>
 <label for="basePDFMoveY">下方向（pt）</label><input id="basePDFMoveY" type="number" value="0" step="any" min="-100000" max="100000" disabled>
 <button id="basePDFMove" type="button" disabled>移動</button><button id="basePDFDelete" type="button" disabled>選択要素を削除</button>
 <label for="basePDFText">文字内容</label><input id="basePDFText" type="text" maxlength="500" disabled><button id="basePDFReplaceText" type="button" disabled>文字を変更</button><p id="basePDFTextHint" class="hint" hidden></p>
 <hr><button id="basePDFUndo" type="button" disabled>元に戻す</button><button id="basePDFRedo" type="button" disabled>やり直す</button><p id="basePDFHistoryStatus" class="hint"></p>
 <button id="basePDFReset" type="button" disabled>原本に戻す</button><button id="basePDFDownload" type="button" disabled>編集済みPDFを保存</button></div></div>
 <p id="basePDFStatus" role="status" aria-live="polite">検査中…</p>`;
 document.body.append(dialog);
 const $=id=>dialog.querySelector('#'+id),select=$('basePDFPath'),stage=$('basePDFStage'),highlight=$('basePDFHighlight'),xInput=$('basePDFMoveX'),yInput=$('basePDFMoveY'),status=$('basePDFStatus'),textInput=$('basePDFText');
 let current=null,view=null,paths=[],inspection=null,busy=true,dirty=false;
 const journal=createPDFEditJournal({original:()=>decodePDFSource(source)});
 function selected(){return paths.find(p=>p.id===select.value)}
 function update(){
  const p=selected();select.disabled=busy||!paths.length;
  for(const id of ['basePDFMoveX','basePDFMoveY','basePDFMove','basePDFDelete'])$(id).disabled=busy||!p;
  const h=journal.state();$('basePDFUndo').disabled=busy||!h.canUndo;$('basePDFRedo').disabled=busy||!h.canRedo;
  $('basePDFHistoryStatus').textContent='履歴 '+h.cursor+' / '+h.length+'（上限 '+h.limit+'操作）';
  $('basePDFReset').disabled=busy||(!dirty&&!h.canRedo);$('basePDFDownload').disabled=busy||!dirty;$('basePDFClose').disabled=busy;
  textInput.disabled=$('basePDFReplaceText').disabled=busy||p?.kind!=='text';
  const hint=$('basePDFTextHint');hint.hidden=p?.kind!=='text';hint.textContent=p?.textMode==='subset'?'元フォントの収録字形のみ（'+p.availableCharacters.length+'文字）：'+p.availableCharacters.slice(0,80)+(p.availableCharacters.length>80?'…':''):'ASCII印字文字のみ';
  highlight.hidden=!p||!view;
  if(p&&view){const [l,t,r,b]=p.viewBounds;Object.assign(highlight.style,{left:l/view.width*100+'%',top:t/view.height*100+'%',width:(r-l)/view.width*100+'%',height:(b-t)/view.height*100+'%'})}
 }
 async function install(bytes,modified){
  const result=await inspectSimplePaths(bytes,pageNumber);
  if(result.paths.length>MAX_CANDIDATES)throw Error('試験版の候補数上限（2000件）を超えています');
  const canvas=document.createElement('canvas');
  try{
   const metadata=await renderSourceEditPreview(bytes,pageNumber,canvas);
   const options=result.paths.map(p=>({...p,viewBounds:sourcePathBounds(p.bounds,metadata.transform)}));
   // Commit the trial state only after both inspection and preview succeed.
   const old=stage.querySelector('canvas');old.replaceWith(canvas);old.width=old.height=0;
   stage.style.aspectRatio=metadata.width+' / '+metadata.height;
   stage.style.width=Math.min(1000,Math.max(360,metadata.width),Math.max(120,window.innerHeight*.55*metadata.width/metadata.height))+'px';
   current=bytes;view=metadata;inspection=result;paths=options;dirty=modified;
   select.replaceChildren(new Option('未選択',''),...paths.map((p,i)=>new Option((i+1)+'：'+({line:'直線',rectangle:'矩形',image:'画像',text:'文字'}[p.kind]||p.kind)+(p.kind==='text'?'：'+p.text.slice(0,36):''),p.id)));
   xInput.value=yInput.value='0';textInput.value='';
   status.textContent='ページ '+pageNumber+' ／ 編集候補 '+paths.length+' 件'+(dirty?' ／ 試験編集済み':' ／ 原本');
  }catch(error){canvas.width=canvas.height=0;throw error}
 }
 async function run(task){
  if(busy)return;busy=true;update();status.textContent='処理中…';
  try{await task()}catch(error){status.textContent='処理できません: '+message(error)}finally{busy=false;update()}
 }
 function selectChanged(){textInput.value=selected()?.text||'';update()}
 select.onchange=selectChanged;
 stage.onclick=ev=>{
  if(busy||!view)return;
  const rect=stage.getBoundingClientRect(),x=(ev.clientX-rect.left)*view.width/rect.width,y=(ev.clientY-rect.top)*view.height/rect.height;
  const hits=hitSourcePaths(paths,x,y,Math.max(view.width/rect.width,view.height/rect.height)*5);
  if(hits.length===1)select.value=hits[0].id;
  else{select.value='';status.textContent=hits.length?'範囲が重なっています。編集対象の一覧から指定してください。':'選択範囲に編集候補がありません。'}
  selectChanged();
 };
 $('basePDFMove').onclick=()=>run(async()=>{
  const p=selected();const x=Number(xInput.value),y=Number(yInput.value);
  if(!p||!xInput.value||!yInput.value||![x,y].every(n=>Number.isFinite(n)&&Math.abs(n)<=100000))throw Error('移動量を正しく入力してください');
  if(!x&&!y)throw Error('移動量を指定してください');
  const {dx,dy}=nativeDisplacement(view.transform,x,y);
  if(!dx&&!dy)throw Error('移動量が小さすぎます');
  await journal.append(current,{pageNumber,sourceHash:inspection.sourceHash,id:p.id,action:'move',dx,dy},install);
 });
 $('basePDFDelete').onclick=()=>run(async()=>{const p=selected();if(p)await journal.append(current,{pageNumber,sourceHash:inspection.sourceHash,id:p.id,action:'delete'},install)});
 $('basePDFReplaceText').onclick=()=>run(async()=>{
  const p=selected();if(p?.kind==='text')await journal.append(current,{pageNumber,sourceHash:inspection.sourceHash,id:p.id,action:'replaceText',text:textInput.value},install);
 });
 $('basePDFUndo').onclick=()=>run(()=>journal.undo(install));
 $('basePDFRedo').onclick=()=>run(()=>journal.redo(current,install));
 $('basePDFReset').onclick=()=>run(()=>journal.reset(install));
 $('basePDFDownload').onclick=()=>{
  if(busy||!dirty)return;
  const url=URL.createObjectURL(new Blob([current],{type:'application/pdf'})),link=document.createElement('a');
  link.href=url;link.download='ベースPDF-試験編集.pdf';link.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  status.textContent='編集済みPDFのダウンロードを開始しました。原本とノートは変更していません。';
 };
 function close(){if(!busy&&(!dirty||window.confirm('試験編集を終了し、画面内の変更を破棄しますか？')))dialog.close()}
 $('basePDFClose').onclick=close;
 dialog.addEventListener('cancel',ev=>{ev.preventDefault();close()});
 dialog.addEventListener('keydown',ev=>ev.stopPropagation());
 dialog.addEventListener('close',()=>{const canvas=stage.querySelector('canvas');canvas.width=canvas.height=0;current=null;paths=[];view=null;inspection=null;dialog.remove()},{once:true});
 dialog.showModal();update();
 (async()=>{try{await install(decodePDFSource(source),false)}catch(error){status.textContent='試験編集できません: '+message(error)}finally{busy=false;update()}})();
}
