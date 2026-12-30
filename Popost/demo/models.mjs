import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import {randomUUID,createHash} from 'node:crypto';
import {setTimeout as delay} from 'node:timers/promises';
import {InputError,hubCatalog,hubConnections,hubInput,hubResult} from './aihub.mjs';
export {InputError};

const run=promisify(execFile);
const providers={chat:['chat'],image:['official','images','ark','json'],video:['official','ark']};
const local=url=>['127.0.0.1','localhost','[::1]'].includes(url.hostname);
export function connection(kind,source={},catalog=false){
  const route=kind==='chat'?'chat':source?.route||'official';
  if(!providers[kind]?.includes(route))throw new InputError('不支持这个服务协议。');
  const model=String(source?.model||'').trim();
  if(model.length>200||/[\r\n\0]/.test(model))throw new InputError('请检查模型 ID。');
  if(route==='official')return {route,model};
  const key=String(source?.key||'').trim();
  let url;
  try{url=new URL(source.base.trim());}catch{throw new InputError('请填写服务商提供的完整 API 地址。');}
  if((!local(url)&&!key)||url.search||url.hash||url.username||url.password||/[\r\n]/.test(key)||
    (url.protocol!=='https:'&&!(local(url)&&url.protocol==='http:')))
    throw new InputError('请检查 HTTPS 地址与密钥。本机接口可使用 HTTP 并留空密钥。');
  if(!model&&!catalog)throw new InputError('请填写模型 ID 或从服务商列表里选择。');
  const base=url.href.replace(/\/+$/,'').replace(/\/(?:chat\/completions|images\/(?:edits|generations)|contents\/generations\/tasks|models)$/,'');
  return {route,model,base,key,url:base+'/chat/completions'};
}
export const connections=input=>input?.provider==='aihubmax'?hubConnections(input):({ ...connection('chat',input),
  image:connection('image',input?.image),video:connection('video',input?.video)});
const headers=c=>c.key?{Authorization:'Bearer '+c.key}:{};
async function packet(url,options={}){
  let r;
  try{r=await fetch(url,{signal:AbortSignal.timeout(90000),...options,redirect:'error'});}
  catch{throw new InputError('服务连接失败或已超时。提交结果未知，请先核对供应商记录。');}
  if(!r.ok){
    await r.body?.cancel();
    throw new InputError('服务商返回 HTTP '+r.status+([401,403].includes(r.status)?'，请检查密钥与模型权限。':'，请核对接口、模型和素材限制。'));
  }
  return r;
}
async function request(c,suffix,body){
  const form=body instanceof FormData;
  const r=await packet(c.base+suffix,{method:body?'POST':'GET',
    headers:{...headers(c),...(!form&&body?{'Content-Type':'application/json'}:{})},
    body:form?body:JSON.stringify(body)});
  try{return await r.json();}catch{throw new InputError('服务响应格式不匹配，请核对服务商协议。');}
}

export function officialActions({cli,env}){
  async function invoke(args){
    try{
      const {stdout,stderr}=await run(process.execPath,[cli,'--profile','codex',...args],{env,timeout:45000,maxBuffer:4*1024*1024});
      // A device login may emit both "waiting" and the completed grant.
      for(const raw of [stdout,stderr]){
        const entries=raw.trim().split(/\n(?=\{)/);
        for(const entry of entries.reverse())try{return JSON.parse(entry);}catch{}
      }
    }catch(e){
      if(args[0]==='auth'&&args[1]==='login'){
        for(const s of [e.stdout,e.stderr])try{const j=JSON.parse(s);if(j.status==='waiting')return j;}catch{}
      }
    }
    throw new InputError('Popost 未返回有效结果，请检查网络或重新连接官方账号。');
  }
  async function connected(){
    const r=await invoke(['auth','status']);
    return Boolean(r.ok&&r.source&&r.source!=='none');
  }
  return async ({action,kind,source,key})=>{
    if(action==='aihubmax')return hubCatalog(key);
    if(action==='login'){
      const r=await invoke(['auth','login','--no-wait']);
      if(r.status==='waiting')return {connected:false,code:r.userCode,expires:r.expiresIn,
        verificationUrl:r.verificationUrl==='https://popost.ai/workspace/device'?r.verificationUrl:undefined};
    }
    if(['status','login'].includes(action)){
      return {connected:await connected()};
    }
    if(action!=='models')throw new InputError('不支持此操作。');
    const c=connection(kind,source,true);
    if(c.route==='official'&&!await connected())throw new InputError('请先连接 Popost，再读取官方模型列表。也可以留空，使用平台默认模型。');
    const result=c.route==='official'?
      await invoke(kind==='image'?['provider','cli','--provider','popost','models','--json']:['video','generate','--models']):
      await request(c,'/models');
    const rows=Array.isArray(result)?result:result.data||result.models||result.items||result.rows||[];
    const idOf=row=>typeof row==='string'?row:row?.id||row?.value||row?.model;
    const models=Array.isArray(rows)?rows.map(idOf).filter(id=>typeof id==='string'&&id.length<=200):[];
    if(!models.length)throw new InputError('没有获取到模型列表。可按服务商说明手动填写模型 ID。');
    return {models:[...new Set(models)],defaultModel:result.default||idOf(rows.find(m=>m?.default===true||m?.isDefault===true))};
  };
}

export const mediaSignature=model=>createHash('sha256').update(JSON.stringify([model.image,model.video])).digest('hex');
export function hostSelection({image,video}){
  const pick=c=>c.route==='off'?'Unavailable. Do not generate. Ask the user to connect the missing AI Hub Max group in Settings if needed':
    c.route==='official'?'Popost official, '+(c.model?'user-selected model '+c.model:'platform default model'):
    'custom '+(c.provider||c.route)+', user-selected model '+c.model;
  return 'The current user settings are authoritative. Image service: '+pick(image)+'. Video service: '+pick(video)+'. '+
    'Use the configured POPOST_PROVIDER_CONFIG automatically. In image post setup set settings.channel to '+(image.route==='official'?'official':'custom')+
    (image.model?' and settings.model to '+JSON.stringify(image.model):'')+'. Always keep the original references. '+
    (!['official','off'].includes(image.route)?'For custom image charges explain unknown cost and get consent, then quote and run with --accept-unknown-cost. For video stills use the image job route. ':'')+
    'For clips use popost --profile codex video materials --check then video materials with POPOST_GEN_CMD already set. Do not replace it or export other model settings. '+
    (video.route==='ark'?'The selected Ark adapter supports text, local reference pictures and first/last frames. Do not drop unsupported inputs. Its currency is separate from Popost credits. Unknown fees require explicit authorization. ':'')+
    (video.provider==='aihubmax'?'AI Hub Max accepts text and either reference pictures or first/last frames. Keep all inputs. No video/audio references. External charges need consent. ':'')+
    'For a missing official connection the workbench provides Popost login in Settings. Never ask for keys in chat. Run paid operations only within the user agreement. Do not switch providers on failure.';
}

export async function mediaEnvironment(state,relay,model){
  const {image,video}=model;
  const profile=state.root+'/../providers.json';
  const officialImage=image.route==='official',officialVideo=video.route==='official';
  const selected=officialImage&&image.model;
  const config={defaultProvider:officialImage?'popost':'custom',popost:selected?
    {defaultModel:selected,providerOverrides:[{provider:'popost',model:selected}]}:{}};
  if(!officialImage)config.custom={
    mode:'openai-compatible',baseUrl:relay.baseURL.replace(/\/v1$/,''),model:image.model||'unavailable',
    auth:{envVar:'POPSTUDIO_RELAY_TOKEN'},referenceTransport:'data-uri',skipModelDiscovery:true,
    capabilities:{referenceImages:true,aspects:['1:1','3:4','4:3','2:3','3:2','9:16','16:9','4:5','5:4','21:9']},
    billing:{unit:'provider-units',source:'provider-usage'}};
  await fs.writeFile(profile,JSON.stringify(config,null,2),{mode:0o600});
  return {
    POPOST_PROVIDER_CONFIG:profile,POPOST_LLM_URL:relay.baseURL,POPOST_LLM_MODEL:'connected',POPOST_LLM_KEY:relay.apiKey,
    POPOST_GEN_CMD:officialImage&&officialVideo?'popost --profile codex video generate':'popstudio-generator',
    POPSTUDIO_RELAY:relay.baseURL,POPSTUDIO_RELAY_TOKEN:relay.apiKey,
    POPSTUDIO_IMAGE_ROUTE:image.route,POPSTUDIO_VIDEO_ROUTE:video.route,
    ...(selected?{POPOST_IMAGE_MODEL:selected}:{}),
    ...(officialVideo&&video.model?{POPOST_VIDEO_MODEL:video.model}:{}),
    ...(!officialVideo?{POPOST_GEN_FRAMES:video.route==='off'?'false':'true'}:{})
  };
}

export function cancelMedia(s){
  for(const item of s.approvals?.values()||[])item.reply(false);
}
export function approveMedia(s,id,ok){
  const entry=s.approvals?.get(id);
  if(!entry)throw new InputError('该请求已经结束。');
  entry.reply(ok);
}
async function agreement(s,kind,task,signal){
  const c=s.model[kind],id=randomUUID();
  s.approvals??=new Map();
  const detail={id,kind,model:c.model,origin:new URL(c.base).origin,seconds:task.seconds,
    references:(task.image||task.images||[]).length+Number(!!task.firstFrame)+Number(!!task.lastFrame),
    prompt:task.prompt};
  const ok=await new Promise(resolve=>{
    const reply=answer=>{clearTimeout(expiry);s.approvals.delete(id);signal.removeEventListener('abort',deny);resolve(answer);};
    const deny=()=>reply(false),expiry=setTimeout(deny,85000);
    s.approvals.set(id,{detail,reply});
    signal.addEventListener('abort',deny,{once:true});
    if(signal.aborted)deny();
  });
  if(!ok||signal.aborted||s.model?.[kind]!==c)throw new InputError('本次调用未获确认，未向服务商提交。');
}
const dimensions=aspect=>{
  const [a,b]=String(aspect).split(':').map(Number);
  return a===b?'1024x1024':a>b?'1536x1024':'1024x1536';
};
function decodeURIImage(value){
  const match=/^data:image\/(png|webp|jpeg);base64,/.exec(value);
  if(!match)throw new InputError('参考图必须是本地 JPEG、PNG 或 WebP 文件。');
  return {mime:'image/'+match[1],bytes:Buffer.from(value.slice(match[0].length),'base64'),ext:match[1]};
}
async function download(c,url){
  const u=new URL(url);
  if(u.username||u.password||!(u.protocol==='https:'&&!local(u)||local(u)&&u.origin===new URL(c.base).origin))
    throw new InputError('服务商返回了不支持的文件地址。');
  const r=await packet(u);
  return Buffer.from(await r.arrayBuffer());
}
// Popost's video adapter may exit with a pending task, then start again.
// Keep the receipt outside the project and never store the credential or references in it.
async function hubTask(s,kind,task,signal){
  const c=s.model[kind],input=hubInput(kind,c.model,task);
  const digest=createHash('sha256').update(JSON.stringify([c.base,c.model,kind,task])).digest('hex');
  const receipt=s.root+'/../hub-'+digest+'.json';
  let job,result;
  try{job=JSON.parse(await fs.readFile(receipt,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  if(!job){
    await agreement(s,kind,task,signal);
    await fs.writeFile(receipt,'{}',{flag:'wx',mode:0o600});
    try{
      result=await request(c,'/v3/task/submit',{model:c.model,input});
    }catch(e){
      if(/^服务商返回 HTTP 4(?!08)/.test(e.message))await fs.unlink(receipt);
      throw e;
    }
    const id=result?.task_id||result?.data?.task_id;
    if(typeof id!=='string'||!id){
      if(result?.error||result?.status==='FAILURE')await fs.unlink(receipt);
      throw new InputError('AI Hub Max 未返回任务编号，请核对分组权限和订单记录。');
    }
    job={id};
    await fs.writeFile(receipt,JSON.stringify(job));
    if(!result.status)result=null;
  }
  if(!job.id)throw new InputError('上次提交状态未知，请先核对 AI Hub Max 的订单，避免重复扣费。');
  const limit=Date.now()+8*60*1000;
  while(!signal.aborted){
    result??=await request(c,'/v3/task/'+encodeURIComponent(job.id));
    let url;
    try{url=hubResult(kind,result);}catch(e){
      if(/^(failure|failed|expired|cancelled|canceled|error)$/i.test(result.status))await fs.unlink(receipt);
      throw e;
    }
    if(url){
      const bytes=await download(c,url);
      if(kind==='video'){
        if(bytes.subarray(4,8).toString()!=='ftyp')throw new InputError('AI Hub Max 返回的视频不是 MP4，请核对任务记录。');
        return {task:job.id,base64:bytes.toString('base64')};
      }
      const data=imageResult(bytes);
      await fs.unlink(receipt);
      return data;
    }
    if(kind==='video')return {pending:{task:job.id,status:result.status}};
    if(Date.now()>limit)break;
    await delay(5000,undefined,{signal}).catch(()=>{});
    result=null;
  }
  throw new InputError('AI Hub Max 任务已提交，尚未取得结果。可用相同参数继续查询。');
}
function imageResult(bytes){
  if(!bytes||!(/^(89504e470d0a1a0a|ffd8ff|52494646)/.test(bytes.subarray(0,8).toString('hex'))))
    throw new InputError('服务未返回有效图片，请先检查订单记录。');
  return {data:[{b64_json:bytes.toString('base64')}]};
}
async function imageCall(s,task,signal){
  const c=s.model.image,refs=task.image||[];
  if(c.route==='off')throw new InputError('未匹配到生图模型，请在设置中补充 AI Hub Max 分组 Key。');
  if(c.route==='official'||(task.model&&task.model!==c.model)||Number(task.n||1)!==1||!Array.isArray(refs))throw new InputError('图片请求与当前模型选择不匹配。');
  const images=refs.map(decodeURIImage);
  const aspect=task.size||task.aspect||'1:1';
  if(c.route==='hub-task')return hubTask(s,'image',task,signal);
  if(c.route==='hub-gemini'){
    const parts=images.map(img=>({inlineData:{mimeType:img.mime,data:img.bytes.toString('base64')}}));
    parts.push({text:task.prompt});
    await agreement(s,'image',task,signal);
    const response=await request(c,'/v1beta/models/'+encodeURIComponent(c.model)+':generateContent',{
      contents:[{role:'user',parts}],generationConfig:{responseModalities:['TEXT','IMAGE'],imageConfig:{aspectRatio:aspect}}
    });
    const part=response.candidates?.[0]?.content?.parts?.find(p=>!p.thought&&(p.inlineData||p.inline_data));
    return imageResult(Buffer.from((part?.inlineData||part?.inline_data)?.data||'','base64'));
  }
  let body={prompt:task.prompt,model:c.model,n:1,size:dimensions(aspect)};
  let path='/images/generations';
  if(c.route==='images'&&images.length){
    const form=new FormData();
    for(const [name,item] of Object.entries(body))form.append(name,String(item));
    images.forEach((item,i)=>form.append(images.length>1||c.provider==='aihubmax'?'image[]':'image',new Blob([item.bytes],{type:item.mime}),'input-'+(i+1)+'.'+item.ext));
    body=form;path='/images/edits';
  }else if(c.route==='ark'){
    const [w,h]=String(aspect).split(':').map(Number);
    const scale=Math.sqrt(4194304/(w*h));
    body={model:c.model,prompt:task.prompt,response_format:'b64_json',
      size:scale&&Number.isFinite(scale)?Math.round(w*scale/16)*16+'x'+Math.round(h*scale/16)*16:'2K',
      ...(refs.length?{image:refs}:{})};
  }else if(refs.length)body.image=refs;
  await agreement(s,'image',task,signal);
  const result=await request(c,path,body);
  const first=result.data?.[0];
  const bytes=first?.b64_json?Buffer.from(first.b64_json,'base64'):first?.url?await download(c,first.url):null;
  return imageResult(bytes);
}

async function videoCall(s,task,signal){
  const c=s.model.video;
  if(c.route==='off')throw new InputError('未匹配到视频模型，请在设置中补充 AI Hub Max 分组 Key。');
  if(c.route==='hub-task'){
    for(const value of [...(task.images||[]),task.firstFrame,task.lastFrame].filter(Boolean))decodeURIImage(value);
    return hubTask(s,'video',task,signal);
  }
  if(c.route!=='ark')throw new InputError('视频服务未选择方舟接口。');
  const path='/contents/generations/tasks';
  const fingerprint=createHash('sha256').update(JSON.stringify([c.base,c.model,task])).digest('hex');
  const receipt=s.root+'/../job-'+fingerprint+'.json';
  let job;
  try{job=JSON.parse(await fs.readFile(receipt,'utf8'));}catch(e){if(e.code!=='ENOENT')throw e;}
  if(!job){
    if(task.videos?.length||task.audios?.length)throw new InputError('当前方舟适配器仅接收文字、参考图或首尾帧，不能略过音视频参考。');
    const content=[{type:'text',text:task.prompt}];
    const add=(url,role)=>{decodeURIImage(url);content.push({type:'image_url',role,image_url:{url}});};
    for(const url of task.images||[])add(url,'reference_image');
    if(task.firstFrame)add(task.firstFrame,'first_frame');
    if(task.lastFrame)add(task.lastFrame,'last_frame');
    const body={model:c.model,content,...(task.aspect?{ratio:task.aspect}:{}),...(task.seconds?{duration:task.seconds}:{}),
      ...(task.audio===false?{generate_audio:false}:{})};
    await agreement(s,'video',task,signal);
    await fs.writeFile(receipt,'{}',{flag:'wx',mode:0o600});
    let result;
    try{result=await request(c,path,body);}catch(e){
      if(/^服务商返回 HTTP 4(?!08)/.test(e.message))await fs.unlink(receipt);
      throw e;
    }
    if(!result.id)throw new InputError('创建视频后未收到任务编号。请核查服务商订单，避免重复计费。');
    job={id:result.id};
    await fs.writeFile(receipt,JSON.stringify(job));
  }
  if(!job.id)throw new InputError('上次提交状态未知，禁止自动重复下单，请先查服务商记录。');
  const result=await request(c,path+'/'+encodeURIComponent(job.id));
  if(['failed','expired','cancelled','canceled'].includes(result.status))
    throw new InputError('视频任务 '+job.id+' 未成功，请在供应商处查看原因。');
  if(result.status!=='succeeded')return {pending:{task:job.id,status:result.status}};
  const bytes=await download(c,result.content?.video_url);
  if(bytes.subarray(4,8).toString()!=='ftyp')throw new InputError('服务商返回的视频不是 MP4。');
  return {task:job.id,base64:bytes.toString('base64')};
}

export async function mediaRelay(s,req,res,signal){
  try{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const data=JSON.parse(Buffer.concat(chunks));
    if(!data.prompt||typeof data.prompt!=='string')throw new InputError('缺少生成提示词。');
    const result=req.url==='/v1/images/generations'?await imageCall(s,data,signal):await videoCall(s,data,signal);
    res.writeHead(200,{'content-type':'application/json'}).end(JSON.stringify(result));
  }catch(e){
    const message=e instanceof InputError?e.message:'供应商返回异常，请先核对任务状态。';
    s.mediaError=message;
    const code=/未获确认/.test(message)?403:/订单|超时|状态未知|HTTP 5|格式不匹配/.test(message)?502:400;
    res.writeHead(code,{'content-type':'application/json'}).end(JSON.stringify({error:{message}}));
  }
}
