import createDOMPurify from 'dompurify';
import html2canvas from 'html2canvas';
import {htmlHash} from './html-instructions.mjs';
export const defaultSlideSelector='.slide, [data-slide], .slides > section, .screen, .page';
const forbidden=['script','noscript','iframe','object','embed','applet','base','meta','link','form','canvas','video','audio','source','track','foreignobject','animate','animatemotion','animatetransform','set','feimage'];
function selectorFor(node,idCounts){if(node.id&&idCounts.get(node.id)===1)return '#'+CSS.escape(node.id);const parts=[];for(let e=node;e&&e.nodeType===1;e=e.parentElement){const siblings=e.parentElement?[...e.parentElement.children].filter(s=>s.localName===e.localName):[e];parts.unshift(e.localName+':nth-of-type('+(siblings.indexOf(e)+1)+')')}return parts.join(' > ')}
function cleanCSS(doc){let dropped=false;const clean=rules=>{for(const rule of [...rules]){if(rule.type===3){rule.parentStyleSheet.deleteRule([...rule.parentStyleSheet.cssRules].indexOf(rule));dropped=true;continue}if(rule.style)for(const prop of [...rule.style]){const v=rule.style.getPropertyValue(prop);if(/url\s*\(|image-set\s*\(|paint\s*\(/i.test(v)){rule.style.removeProperty(prop);dropped=true}}if(rule.cssRules)clean(rule.cssRules)}};for(const sheet of doc.styleSheets){try{clean(sheet.cssRules)}catch{sheet.ownerNode?.remove();dropped=true}}for(const e of doc.querySelectorAll('[style]'))for(const prop of [...e.style])if(/url\s*\(|image-set\s*\(|paint\s*\(/i.test(e.style.getPropertyValue(prop))){e.style.removeProperty(prop);dropped=true}return dropped}
function readyFrame(frame,srcdoc){return new Promise((resolve,reject)=>{const timer=setTimeout(()=>reject(Error('HTMLの表示がタイムアウトしました')),15000);frame.onload=()=>{clearTimeout(timer);resolve()};frame.onerror=()=>{clearTimeout(timer);reject(Error('HTMLを表示できません'))};frame.srcdoc=srcdoc;document.body.append(frame)})}
function validateSize(width,height){if(![width,height].every(n=>Number.isInteger(n)&&n>=1&&n<=4096)||width*height>16000000)throw Error('表示サイズは1〜4096px、合計1600万画素以内にしてください')}
export async function importHTMLSlides(file,{width=1440,height=900,autoSize=false,selector=defaultSlideSelector,onProgress=()=>{}}={}){
 if(!file||file.size>10*1024*1024)throw Error('HTMLは10MB以内にしてください');validateSize(width,height);
 let html;try{html=new TextDecoder('utf-8',{fatal:true,ignoreBOM:true}).decode(await file.arrayBuffer())}catch{throw Error('HTMLはUTF-8で保存してください')}if(!html.trim())throw Error('HTMLが空です');const source={name:file.name,html,sourceHash:await htmlHash(html),viewport:{width,height}};
 const purifier=createDOMPurify(window),metadata=new Map();let mapped=false;
 purifier.addHook('beforeSanitizeElements',node=>{if(mapped||node.nodeType!==1)return;mapped=true;const root=node.ownerDocument.documentElement,all=[root,...root.querySelectorAll('*')];if(all.length>20000)throw Error('HTMLの要素数が多すぎます（上限20000）');const idCounts=new Map();for(const e of all)if(e.id)idCounts.set(e.id,(idCounts.get(e.id)||0)+1);all.forEach((e,i)=>{const selector=selectorFor(e,idCounts);if(selector.length>4000)return;e.setAttribute('data-kaigi-node',String(i));metadata.set(String(i),{selector,...(e.id&&e.id.length<=1000?{elementId:e.id}:{})})})});
 purifier.addHook('uponSanitizeAttribute',(node,data)=>{const n=data.attrName.toLowerCase();if(['srcset','href','xlink:href','action','formaction','poster','ping','target','srcdoc','autofocus'].includes(n))data.keepAttr=false;if(n==='src'&&!/^data:image\/(?:png|jpeg|gif|webp);base64,[a-z0-9+/=\s]+$/i.test(data.attrValue))data.keepAttr=false});
 const safe=purifier.sanitize(html,{WHOLE_DOCUMENT:true,FORBID_TAGS:forbidden,FORBID_ATTR:['contenteditable'],KEEP_CONTENT:false,ADD_ATTR:['data-kaigi-node']});
 const warnings=['静的表示として取り込みます。JavaScript・外部CSS・外部画像・Webフォント・CSSのURL参照・動画・埋め込みは使用しません。元HTMLは変更せず保持します。'];
 const policy="default-src 'none'; script-src 'none'; connect-src 'none'; img-src data:; font-src 'none'; style-src 'unsafe-inline'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";
 const frame=document.createElement('iframe');frame.setAttribute('sandbox','allow-same-origin');frame.setAttribute('aria-hidden','true');frame.dataset.htmlImport='true';frame.style.cssText=`position:fixed;left:-20000px;top:0;width:${width}px;height:${height}px;border:0;pointer-events:none`;
 try{
 await readyFrame(frame,safe.replace(/<head[^>]*>/i,head=>head+`<meta http-equiv="Content-Security-Policy" content="${policy}">`));const doc=frame.contentDocument;cleanCSS(doc);
 const reset=doc.createElement('style');reset.textContent='*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}html,body{margin:0!important;'+(autoSize?'':'padding:0!important;')+'overflow:hidden!important;scroll-behavior:auto!important}';doc.head.append(reset);
 let roots;try{roots=[...doc.querySelectorAll(selector.trim()||defaultSlideSelector)]}catch{throw Error('スライドのCSSセレクターが正しくありません')};roots=roots.filter(n=>!roots.some(p=>p!==n&&p.contains(n)));if(!roots.length){if(selector.trim()&&selector!==defaultSlideSelector)throw Error('指定したセレクターに一致するスライドがありません');roots=[doc.body]}if(roots.length>50)throw Error('スライドは50ページ以内にしてください');
 const originals=new Map([...doc.querySelectorAll('*')].map(e=>[e,e.getAttribute('style')]));const pages=[];
 for(let index=0;index<roots.length;index++){
 frame.style.width=width+'px';frame.style.height=height+'px';onProgress(index+1,roots.length);for(const [e,value]of originals){if(value==null)e.removeAttribute('style');else e.setAttribute('style',value)}for(const r of roots)if(r!==roots[index])r.style.setProperty('display','none','important');const root=roots[index];
 for(let child=root,p=root.parentElement;p;child=p,p=p.parentElement){for(const sibling of p.children)if(sibling!==child)sibling.style.setProperty('display','none','important');for(const [k,v]of Object.entries({display:'block',transform:'none',position:'static',margin:'0',padding:'0',width:width+'px',height:height+'px',visibility:'visible',opacity:'1'}))p.style.setProperty(k,v,'important')}
 const display=frame.contentWindow.getComputedStyle(root).display;
 const setRoot=(styles)=>{for(const [k,v]of Object.entries(styles))root.style.setProperty(k.replace(/[A-Z]/g,m=>'-'+m.toLowerCase()),v,'important')};
 setRoot({display:display==='none'?'block':display,position:autoSize&&root===doc.body?'relative':'absolute',left:'0',top:'0',margin:'0',transform:'none',visibility:'visible',opacity:'1'});
 await doc.fonts.ready;await Promise.all([...doc.images].map(img=>img.decode().catch(()=>{img.remove();warnings.push('読み込めない画像を除外しました。')})));
 let pageWidth=width,pageHeight=height;
 if(autoSize){
  // Measure the isolated slide before any forced dimensions or clipping.
  const r=root.getBoundingClientRect();
  pageWidth=Math.ceil(Math.max(r.width,root.scrollWidth))||width;
  pageHeight=Math.ceil(Math.max(r.height,root.scrollHeight))||height;
  validateSize(pageWidth,pageHeight);
  frame.style.width=pageWidth+'px';frame.style.height=pageHeight+'px';
  for(let p=root.parentElement;p;p=p.parentElement){p.style.setProperty('width',pageWidth+'px','important');p.style.setProperty('height',pageHeight+'px','important')}
 }
 setRoot({width:pageWidth+'px',height:pageHeight+'px',overflow:'hidden',boxSizing:'border-box'});

 const targets=[];for(const e of [root,...root.querySelectorAll('*')]){const m=metadata.get(e.getAttribute('data-kaigi-node'));if(!m||['html','body','head','style'].includes(e.localName))continue;const c=frame.contentWindow.getComputedStyle(e),r=e.getBoundingClientRect();if(c.visibility==='hidden'||c.display==='none'||Number(c.opacity)===0||r.width<=0||r.height<=0||r.right<=0||r.bottom<=0||r.left>=pageWidth||r.top>=pageHeight)continue;if(targets.length>=5000){warnings.push('対象要素は各ページ先頭5000件まで記録します。');break}targets.push({...m,textHint:(e.textContent||'').replace(/\s+/g,' ').trim().slice(0,300),bounds:{x:r.x,y:r.y,width:r.width,height:r.height}})}
 const canvas=await html2canvas(doc.body,{width:pageWidth,height:pageHeight,windowWidth:pageWidth,windowHeight:pageHeight,scrollX:0,scrollY:0,scale:Math.min(2,2400/Math.max(pageWidth,pageHeight)),backgroundColor:'#ffffff',logging:false,allowTaint:false,imageTimeout:3000});
 pages.push({src:canvas.toDataURL('image/png'),name:(root.getAttribute('data-title')||root.querySelector('h1,h2,h3')?.textContent||'スライド '+(index+1)).trim().slice(0,160),html:{slideIndex:index,selector:root===doc.body?'body':metadata.get(root.getAttribute('data-kaigi-node'))?.selector||'body',width:pageWidth,height:pageHeight,targets}});canvas.width=canvas.height=0;
 }
 if(autoSize&&pages.length===1)source.viewport={width:pages[0].html.width,height:pages[0].html.height};
 return {source,pages,warnings:[...new Set(warnings)]};
 }finally{purifier.removeAllHooks();frame.remove()}
}
