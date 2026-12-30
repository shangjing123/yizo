// Hub connections always target this provider, including when a user changes presets.
const origin='https://api.aihubmax.com';
export class InputError extends Error {}
const kinds=['chat','image','video'];
const names={chat:'对话',image:'生图',video:'视频'};
const priorities={
  chat:['gpt-5.4','gpt-5.4-mini','claude-sonnet-4-6','claude-sonnet-4-5','gpt-4.1','gpt-4o','gemini-3.1-pro-preview','gemini-2.5-pro'],
  image:['gpt-image-2.6-sunburst','gpt-image-2.6-flare','gpt-image-2.5-sunburst','gpt-image-2.5-flare','gpt-image-2','gpt-image-1.5','gpt-image-1','seedream-5.5','gemini-nano-banana-3','gemini-nano-banana-2.1','gemini-3-pro-image-preview','gemini-3.1-flash-image-preview'],
  video:['seedance-2.5','seedance-2.5-flash','seedance-2.0','seedance-2.0-fast','seedance-2.0-mini','happywan-prime']
};
function classify(id){
  if(typeof id!=='string'||!/^[a-z0-9][a-z0-9_.:/-]{0,159}$/i.test(id))return;
  if(/^gpt-image-\d[\w.-]*$/i.test(id))return ['image','images'];
  if(/^gemini-(?:3\.1-flash|3-pro|2\.5-flash)-image(?:-preview)?$/i.test(id))return ['image','hub-gemini'];
  if(/^(?:seedream-5\.5(?:-eco)?|gemini-nano-banana-(?:2\.1|3))$/i.test(id))return ['image','hub-task'];
  if(/^(?:seedance-2\.(?:0|5)(?:-flash|-fast|-mini|-eco)?|happywan-prime)$/i.test(id))return ['video','hub-task'];
  if(/image|video|audio|speak|embedding|moderation|rerank|search|codex|realtime|tts|transcri|computer-use|deep-research|banana|instruct/i.test(id))return;
  if(/^(?:(?:openai|anthropic|google|qwen|deepseek)\/)?(?:gpt-(?:[5-9]|4o|4\.1)|claude-(?:opus|sonnet|haiku|3|4|5)|gemini-[2-9]|qwen(?:3|[\d.]+-vl)|deepseek-(?:chat|v[3-9])|glm-[45]|kimi-k)/i.test(id))
    return ['chat','chat'];
}
function checkedKey(key){
  if(typeof key!=='string'||!key.trim()||!/^[\x21-\x7E]+$/.test(key.trim()))throw new InputError('请填写有效的 AI Hub Max API Key。');
  return key.trim();
}
export async function hubCatalog(value){
  const key=checkedKey(value);
  let response;
  try{
    response=await fetch(origin+'/v1/models',{headers:{authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(16000)});
  }catch{throw new InputError('暂时连不上 AI Hub Max，请检查网络后重试。');}
  if(!response.ok){
    await response.body?.cancel();
    if([401,403].includes(response.status))throw new InputError('AI Hub Max 拒绝了这把 Key，请检查令牌是否有效、分组是否有权限。');
    throw new InputError('读取 AI Hub Max 模型列表失败（HTTP '+response.status+'），请稍后重试。');
  }
  const data=await response.json().catch(()=>null);
  const rows=Array.isArray(data)?data:data?.data?.models||data?.data||data?.models;
  if(!Array.isArray(rows))throw new InputError('AI Hub Max 没有返回有效的模型列表，请检查令牌与分组。');
  const models={chat:[],image:[],video:[]};
  for(const row of rows){
    const id=typeof row==='string'?row:row?.id||row?.model||row?.model_id;
    const kind=classify(id)?.[0];
    if(!kind||row.available===false||row.enabled===false||row.disabled===true||row.accessible===false)continue;
    if(kind==='chat'&&(row.tool_call===false||row.capabilities?.tools===false||row.capabilities?.function_calling===false))continue;
    if(!models[kind].includes(id))models[kind].push(id);
  }
  for(const kind of kinds){
    const rank=id=>{
      const i=priorities[kind].indexOf(id);
      return i>=0?i:100+(/^(?:gpt-|claude-|gemini-)/i.test(id)?0:10)+(/nano|mini|lite/i.test(id)?1:0);
    };
    models[kind].sort((a,b)=>rank(a)-rank(b)||b.localeCompare(a,'en',{numeric:true}));
  }
  return {models,total:rows.length};
}

export function hubConnections(input){
  const pick=kind=>{
    const selected=input.picks?.[kind];
    if(!selected&&kind!=='chat')return {route:'off',model:''};
    const model=selected?.model;
    const [type,route]=classify(model)||[];
    if(type!==kind||!Number.isInteger(selected.keyIndex))throw new InputError('请先在 AI Hub Max 中匹配'+names[kind]+'模型。');
    const key=checkedKey(input.keys?.[selected.keyIndex]);
    const base=origin+(['chat','images'].includes(route)?'/v1':'');
    return {provider:'aihubmax',route,key,model,base,...(kind==='chat'?{url:base+'/chat/completions'}:{})};
  };
  return {...pick('chat'),image:pick('image'),video:pick('video')};
}

// These v3 model families accept inline images. There is no separate public file upload.
export function hubInput(kind,model,task){
  const input={prompt:task.prompt};
  const aspect=task.aspect||task.size;
  if(aspect)input.aspect_ratio=aspect;
  const refs=task.image||task.images||[];
  if(refs.length)input.image_urls=refs;
  if(kind==='image')return input;
  if(task.videos?.length||task.audios?.length)throw new InputError('此接口暂不接受视频或音频参考，未提交生成。');
  if(task.firstFrame&&refs.length)throw new InputError('此模型不能混用首帧和普通参考图，请选用一种方式。');
  if(task.lastFrame&&!task.firstFrame)throw new InputError('使用尾帧时请同时指定首帧。');
  if(task.firstFrame)input.image_url=task.firstFrame;
  if(task.lastFrame)input.end_image_url=task.lastFrame;
  if(task.seconds)input.duration=task.seconds;
  if(task.audio===false)input[model==='happywan-prime'?'audio':'generate_audio']=false;
  return input;
}
export function hubResult(kind,result){
  const state=String(result?.status||'').toUpperCase();
  if(['FAILURE','FAILED','CANCELED','CANCELLED','EXPIRED','ERROR'].includes(state)||result?.error)
    throw new InputError('AI Hub Max '+names[kind]+'任务未成功。请在控制台查看任务记录，核对分组权限和素材规格。');
  if(!['SUCCESS','SUCCEEDED','COMPLETED'].includes(state)){
    if(!['SUBMITTED','NOT_START','QUEUED','PENDING','RUNNING','IN_PROGRESS','PROCESSING','WAITING'].includes(state))
      throw new InputError('AI Hub Max 任务状态未知，请先核对订单。');
    return null;
  }
  const data=result.data||result.output||result;
  const first=(data[kind+'s']||data.outputs||data.results||data.output||(Array.isArray(data)?data:[]))[0];
  const url=data[kind+'_url']||data[kind]?.url||data.url||data.urls?.[0]||data.result_url||
    (typeof first==='string'?first:first?.url||first?.[kind+'_url'])||result.result_url;
  if(typeof url!=='string'||!url.startsWith('https://'))throw new InputError('AI Hub Max 任务已完成，但缺少可用的下载地址。请先查看订单。');
  return url;
}
