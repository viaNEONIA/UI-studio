import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createHash} from 'node:crypto';
import JSZip from 'jszip';

const hash=data=>createHash('sha256').update(data).digest('hex');
export async function packageValidationKit({input='validation-input',dist='dist',docs='docs',output='validation-output',commit=process.env.GITHUB_SHA||'local'}={}){
 const files=new Map();
 for(const [root,names] of [[input,['test-a1.pdf','test-note.json','endurance-metrics.json']],[dist,['index.html','THIRD_PARTY_NOTICES.txt']],[docs,['WINDOWS_VALIDATION.txt','WINDOWS_TEST_LOG.txt']]]){
  for(const name of names){const data=await readFile(resolve(root,name));if(!data.length)throw Error(name+' is empty');files.set(name,data)}
 }
 const report=JSON.parse(files.get('endurance-metrics.json')),note=JSON.parse(files.get('test-note.json')),pdf=files.get('test-a1.pdf');
 const sources=Object.values(note.pdfSources||{});
 if(report.completed!==true||report.minutes!==0||report.cycles!==2||report.annotations!==500||report.pdfMiB!==26||report.pageErrors?.length!==0||report.networkRequests?.length!==0)throw Error('Short endurance test did not pass');
 if(pdf.length!==26*1024*1024||sources.length!==1||hash(Buffer.from(sources[0],'base64'))!==hash(pdf)||note.screens?.length!==2||note.screens.some((p,i)=>p.elements?.length!==250||p.background?.pdf?.pageNumber!==i+1||p.background.pdf.sourceId!==Object.keys(note.pdfSources)[0]))throw Error('Validation fixture does not match the tested PDF and note');
 const manifest={commit,kind:'Windows manual test kit (not a formal release)',pdfMiB:26,screens:2,annotations:500,files:Object.fromEntries([...files].map(([name,data])=>[name,{sha256:hash(data),bytes:data.length}]))};
 files.set('manifest.json',Buffer.from(JSON.stringify(manifest,null,2)+'\n'));
 files.set('SHA256SUMS.txt',Buffer.from([...files].map(([name,data])=>hash(data)+'  '+name).join('\n')+'\n'));
 const zip=new JSZip();for(const [name,data]of files)zip.file(name,data,{date:new Date('1980-01-01T00:00:00Z')});
 await mkdir(output,{recursive:true});
 const path=resolve(output,'kaigi-note-validation-kit.zip');
 await writeFile(path,await zip.generateAsync({type:'nodebuffer',compression:'DEFLATE',compressionOptions:{level:6}}));
 return path;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(resolve(process.argv[1])).href)console.log('Packaged tested fixtures: '+await packageValidationKit());
