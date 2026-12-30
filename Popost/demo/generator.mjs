// Called only by Popost video materials via POPOST_GEN_CMD.
import fs from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
const [kind,input,out]=process.argv.slice(2);
const env=process.env;
const emit=value=>console.log(JSON.stringify(value));
async function convert(file){
  const mime={'.jpg':'jpeg','.jpeg':'jpeg','.png':'png','.webp':'webp'}[path.extname(file).toLowerCase()];
  if(!mime)throw Error('Only JPG, PNG and WebP local reference images are supported.');
  const bytes=await fs.readFile(file);
  return 'data:image/'+mime+';base64,'+bytes.toString('base64');
}
async function main(){
  if(!['image','video'].includes(kind)||!input||!out)throw Error('Use through popost video materials.');
  const route=kind==='video'?env.POPSTUDIO_VIDEO_ROUTE:env.POPSTUDIO_IMAGE_ROUTE;
  if(route==='official'){
    const result=spawnSync('popost',['--profile','codex','video','generate',kind,input,out],{stdio:'inherit',env});
    process.exitCode=result.status??1;return;
  }
  const request=JSON.parse(await fs.readFile(input,'utf8'));
  if(request.priceOnly)throw Error('External provider price unknown. No job submitted. Request explicit consent before use.');
  if(request.videos?.length||request.audios?.length)throw Error('This adapter cannot send reference audio/video. No job submitted.');
  const images=await Promise.all((request.images||[]).map(convert));
  const task=kind==='image'?{prompt:request.prompt,image:images,size:request.aspect}:{
    target:env.POPOST_GEN_FILE||path.basename(out),project:env.POPOST_GEN_PROJECT||'.',
    prompt:request.prompt,images,seconds:request.seconds,aspect:request.aspect,audio:request.audio,
    firstFrame:request.firstFrame?await convert(request.firstFrame):undefined,
    lastFrame:request.lastFrame?await convert(request.lastFrame):undefined
  };
  const suffix=kind==='image'?'/images/generations':'/video';
  const until=Date.now()+30*60*1000;
  while(true){
    const res=await fetch(env.POPSTUDIO_RELAY+suffix,{method:'POST',redirect:'error',
      headers:{authorization:'Bearer '+env.POPSTUDIO_RELAY_TOKEN,'content-type':'application/json'},body:JSON.stringify(task)});
    const result=await res.json();
    if(!res.ok)throw Error(result.error?.message||'Provider call failed');
    if(result.pending){
      if(env.POPOST_GEN_NO_WAIT==='1'||Date.now()>until){emit(result);process.exitCode=4;return;}
      await delay(5000);continue;
    }
    const base64=kind==='image'?result.data?.[0]?.b64_json:result.base64;
    if(!base64)throw Error('No provider output.');
    await fs.writeFile(out,Buffer.from(base64,'base64'));
    emit(result.task?{task:result.task}:{});return;
  }
}
main().catch(e=>{console.error(e.message);emit({error:{code:'ADAPTER_ERROR',reason:e.message,retryable:false}});process.exitCode=1;});
