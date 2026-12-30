// Host plumbing only. Popost owns the task, tool sequence, number of pages and editor.
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import {randomBytes} from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {spawn} from 'node:child_process';
import {Readable} from 'node:stream';
import {pipeline} from 'node:stream/promises';
import http from 'node:http';
import {InputError,officialActions,mediaSignature,hostSelection,mediaEnvironment,mediaRelay,cancelMedia,approveMedia} from './models.mjs';

const dir=import.meta.dirname;
const dataRoot=process.env.STUDIO_PROFILE || path.join(os.homedir(),'Library','Application Support','Popost与映场');
export const sessions=dataRoot+'/sessions';
const home=dataRoot+'/runtime';
const bin=path.dirname(process.execPath);
const ownBin=path.resolve(dir,'../node_modules/.bin');
const existing=async paths=>{
  for (const file of paths.filter(Boolean)) {
    try {await fs.access(file);return file;} catch {}
  }
  throw Error('找不到 '+path.basename(paths.at(-1)));
};
const opencode=await existing([process.env.OPENCODE_BIN,ownBin+'/opencode',bin+'/opencode',os.homedir()+'/.local/bin/opencode']);
const cli=await existing([process.env.POPOST_BIN,ownBin+'/popost',bin+'/popost']);
const pkg=path.resolve(path.dirname(await fs.realpath(cli)),'..');
const skill=await existing([process.env.POPOST_SKILL,os.homedir()+'/.agents/skills/popost',pkg]);
const content=await fs.readFile(skill+'/SKILL.md','utf8');
const version=JSON.parse(await fs.readFile(pkg+'/package.json','utf8')).version;
if (!content.includes(version)) throw Error('Popost 的 Skill 和 CLI 版本不同，请使用同一版本。');
const skillsDir=home+'/.config/opencode/skills';
await fs.mkdir(sessions,{recursive:true,mode:0o700});
await fs.mkdir(skillsDir,{recursive:true,mode:0o700});
const link=skillsDir+'/popost';
const lastTarget=await fs.readlink(link).catch(()=>null);
if(lastTarget && lastTarget!==skill && lastTarget.endsWith('/运行组件/popost')) await fs.unlink(link);
try {await fs.symlink(skill,skillsDir+'/popost','dir');}
catch(e) { if (e.code!=='EEXIST'||await fs.realpath(skillsDir+'/popost')!==await fs.realpath(skill)) throw e; }
export const info={skill:'popost',version,host:'OpenCode',source:'bundle/popost/SKILL.md'};
const secret=()=>randomBytes(32).toString('hex');

export const modelActions=officialActions({cli:await fs.realpath(cli),env:{HOME:home,XDG_CONFIG_HOME:home+'/.config',LANG:'en_US.UTF-8',PATH:[path.dirname(cli),bin,'/usr/bin','/bin'].join(':'),POPOST_NO_AUTO_UPDATE:'1',POPOST_NO_UPDATE_CHECK:'1'}});

// Keep the user's key in this process only. The tool subprocess sees only a short-lived local relay.
async function relayFor(state) {
  const token=secret();
  const relay=http.createServer(async(req,res)=>{
    if(!['/v1/chat/completions','/v1/images/generations','/v1/video'].includes(req.url)||req.method!=='POST'||req.headers.authorization!=='Bearer '+token||!state.model){
      return res.writeHead(403).end();
    }
    const stop=new AbortController();
    res.on('close',()=>stop.abort());
    if(req.url!=='/v1/chat/completions')return mediaRelay(state,req,res,stop.signal);
    try{
      const chunks=[];
      for await (const chunk of req)chunks.push(chunk);
      const payload=JSON.parse(Buffer.concat(chunks).toString());
      const {key,model,url}=state.model;
      payload.model=model;
      const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json',...(key?{authorization:'Bearer '+key}:{})},
        body:JSON.stringify(payload),signal:stop.signal,redirect:'error'});
      const headers={'content-type':response.headers.get('content-type')||'text/event-stream','cache-control':'no-store'};
      if(!response.ok) {
        const status=response.status;
        await response.body?.cancel();
        state.problem='模型接口返回 HTTP '+status+'。请检查地址、权限和工具调用支持。';
        return res.writeHead(400,{'content-type':'application/json'}).end(JSON.stringify({error:{message:state.problem}}));
      }
      res.writeHead(200,headers);
      await pipeline(Readable.fromWeb(response.body),res);
    }catch {
      if(!stop.signal.aborted) state.problem='模型接口连接中断，请检查设置后再试。';
      if(!res.headersSent)res.writeHead(400,{'content-type':'application/json'});
      res.end(JSON.stringify({error:{message:'模型接口未连接'}}));
    }
  });
  await new Promise((ok,fail)=>relay.once('error',fail).listen(0,'127.0.0.1',ok));
  state.relay=relay;
  return {apiKey:token,baseURL:'http://127.0.0.1:'+relay.address().port+'/v1'};
}

const active=new Map();
function shutdown(state){
  if(active.get(state.id)===state)active.delete(state.id);
  cancelMedia(state);
  state.model=null;
  state.child?.kill('SIGTERM');
  state.relay?.closeAllConnections();
  state.relay?.close();
}
export function closeAll(){for(const state of active.values())shutdown(state);}
const idle=setInterval(()=>{
  for(const s of active.values())if(!s.busy&&Date.now()-s.touch>10*60*1000)shutdown(s);
},60000);
idle.unref();

function config(options,selection){
  return {
    enabled_providers:['studio'],model:'studio/connected',small_model:'studio/connected',
    share:'disabled',snapshot:false,autoupdate:false,formatter:false,lsp:false,
    provider:{studio:{npm:'@ai-sdk/openai-compatible',name:'用户的模型接口',options,
      models:{connected:{name:'connected',tool_call:true,attachment:true,modalities:{input:['text','image'],output:['text']},
        limit:{context:128000,output:16000}}}}},
    agent:{popost:{mode:'primary',description:'Popost Skill',
      prompt:'You are the execution host for the installed popost Skill. Follow its loaded instructions. Use the conversation language. This host is generic and has a right sidebar. Use the workspace for files. The popost CLI is on PATH. Use open_url_in_panel for the exact native editor or Studio URL and deliver_file for local downloads. Do not report success for tools you did not run. Never print keys. This host has no built-in image generation tool. '+hostSelection(selection)},
      title:{disable:true},summary:{disable:true}},
    default_agent:'popost',
    permission:{task:'deny',external_directory:{'*':'ask',[skillsDir+'/popost/*']:'allow',[skill+'/*']:'allow'},
      bash:{'*':'ask','popost --profile codex --version':'allow','popost --version':'allow'},
      webfetch:'ask',websearch:'ask',question:'allow',skill:{'*':'deny',popost:'allow'}},
    mcp:{workbench:{type:'local',command:[process.execPath,dir+'/panel.mjs'],enabled:true}}
  };
}
async function boot(state,selection){
  const options=await relayFor(state);
  const env={
    HOME:home, XDG_CONFIG_HOME:home+'/.config',XDG_DATA_HOME:home+'/.local/share',XDG_CACHE_HOME:home+'/.cache',XDG_STATE_HOME:home+'/.local/state',
    LANG:'en_US.UTF-8',TMPDIR:process.env.TMPDIR||'/tmp',SHELL:'/bin/zsh',
    PATH:[path.dirname(cli),bin,home+'/tools/bin',path.resolve(dir,'../node_modules/@ffmpeg-installer/darwin-arm64'),'/opt/homebrew/bin','/usr/local/bin','/usr/bin','/bin','/usr/sbin','/sbin'].join(':'),
    OPENCODE_DISABLE_MODELS_FETCH:'true',OPENCODE_DISABLE_AUTOUPDATE:'true',OPENCODE_DISABLE_EXTERNAL_SKILLS:'true',
    OPENCODE_DISABLE_DEFAULT_PLUGINS:'true',OPENCODE_DISABLE_CLAUDE_CODE:'true',OPENCODE_DISABLE_LSP_DOWNLOAD:'true',
    OPENCODE_DISABLE_PROJECT_CONFIG:'true',POPOST_NO_AUTO_UPDATE:'1',POPOST_NO_UPDATE_CHECK:'1',
    ...await mediaEnvironment(state,options,selection),
    OPENCODE_CONFIG_CONTENT:JSON.stringify(config(options,selection)),OPENCODE_SERVER_PASSWORD:secret()
  };
  const child=spawn(opencode,['serve','--pure','--hostname','127.0.0.1','--port','0','--log-level','ERROR'],
    {cwd:state.root,env,stdio:['ignore','pipe','pipe']});
  state.child=child;
  let diagnostics='';
  child.stderr.on('data',b=>{diagnostics=(diagnostics+b).slice(-1500);});
  child.once('exit',()=>{if(state.child===child){state.child=null;shutdown(state);}});
  const endpoint=await new Promise((ok,fail)=>{
    const timeout=setTimeout(()=>fail(Error('OpenCode startup timeout')),20000);
    const done=fn=>arg=>{clearTimeout(timeout);fn(arg);};
    let output='';
    child.stdout.on('data',b=>{
      output+=b;
      const match=output.match(/http:\/\/127\.0\.0\.1:\d+/);
      if(match)done(ok)(match[0]);
    });
    child.once('error',done(fail));
    child.once('exit',done(()=>fail(Error('OpenCode startup failed: '+diagnostics.replaceAll(options.apiKey,'***')))));
  });
  const auth='Basic '+Buffer.from('opencode:'+env.OPENCODE_SERVER_PASSWORD).toString('base64');
  state.call=async(route,body)=>{
    state.touch=Date.now();
    const response=await fetch(endpoint+route,{method:body===undefined?'GET':'POST',
      signal:body===undefined?AbortSignal.timeout(15000):undefined,
      headers:{authorization:auth,'content-type':'application/json'},body:body===undefined?undefined:JSON.stringify(body)});
    const data=await response.text();
    if(!response.ok)throw Error('OpenCode '+route.split('/')[1]+' '+response.status);
    return data?JSON.parse(data):null;
  };
  const entry=(await state.call('/command')).find(c=>c.name==='popost'&&c.source==='skill');
  const body=content.replace(/^---[\s\S]*?\n---\s*/,'').trim();
  if(!entry?.template.includes(body))throw Error('Installed popost Skill does not match the loaded command');
  const sessionInfo=state.root+'/../session.json';
  let session;
  try {session=JSON.parse(await fs.readFile(sessionInfo,'utf8'));}
  catch(e) {
    if(e.code!=='ENOENT')throw e;
    const created=await state.call('/session',{title:'Popost '+state.id.slice(0,8),agent:'popost'});
    session={id:created.id,started:false};
    await fs.writeFile(sessionInfo,JSON.stringify(session));
  }
  state.session=session;
  state.sessionInfo=sessionInfo;
  state.route='/session/'+session.id;
  return state;
}

export async function getHost(id,selection) {
  let state=active.get(id);
  if(selection&&state&&state.signature!==mediaSignature(selection)){
    if(state.busy)throw new InputError('请等待当前调用结束后再更换模型。');
    shutdown(state);state=null;
  }
  selection??={image:{route:'official'},video:{route:'official'}};
  if(!state){
    const root=sessions+'/'+id+'/files';
    await fs.mkdir(root,{recursive:true,mode:0o700});
    state=active.get(id);
    if(!state) {
      state={root,id,touch:Date.now(),busy:false,signature:mediaSignature(selection)};
      active.set(id,state);
      state.ready=boot(state,selection).catch(e=>{shutdown(state);throw e;});
    }
  }
  state.touch=Date.now();
  return state.ready;
}

export async function send(state,text,files,model){
  if(state.busy)throw new InputError('这轮还在进行中。');
  state.busy=true;state.problem=null;state.mediaError=null;state.model=model;
  try{
    const parts=[],paths=[];
    if(files.length) {
      const relative='inputs/'+randomBytes(6).toString('hex');
      await fs.mkdir(state.root+'/'+relative,{recursive:true});
      for(const [i,file] of files.entries()) {
        const name=path.basename(file.name).replace(/[^\p{L}\p{N}._-]/gu,'_').slice(-116)||'file';
        const location=relative+'/'+(i+1)+'-'+name;
        const abs=state.root+'/'+location;
        await fs.writeFile(abs,new Uint8Array(await file.arrayBuffer()),{mode:0o600});
        paths.push(location);
        if(/^image\/(png|jpeg|webp|gif)$/.test(file.type))
          parts.push({type:'file',mime:file.type,filename:name,url:pathToFileURL(abs).href});
      }
    }
    const message=text+(paths.length?'\n\n'+paths.map((p,i)=>'附件 '+(i+1)+'  '+p).join('\n'):'');
    const start=!state.session.started;
    // Invoke the registered /popost command once. Subsequent messages retain the same native session.
    const action=start?'/command':'/message';
    const payload=start?{command:'popost',arguments:message,agent:'popost',model:'studio/connected',parts}:
      {model:{providerID:'studio',modelID:'connected'},agent:'popost',parts:[{type:'text',text:message},...parts]};
    state.startedAt=Date.now();
    const task=state.call(state.route+action,payload);
    state.done=task.then(async result=>{
      if(result?.info?.error){state.problem ||= '模型调用失败，请检查 API 设置和工具支持。';return;}
      if(start){
        state.session.started=true;
        await fs.writeFile(state.sessionInfo,JSON.stringify(state.session));
      }
    }).catch(e=>{state.problem||='本轮未完成，原始输入已保留。';console.warn(e.message);})
      .finally(()=>{cancelMedia(state);state.busy=false;state.model=null;});
  }catch(e){state.busy=false;state.model=null;throw e;}
}

// Forward host events without parsing user intent or manufacturing deliverables.
function panelURL(raw) {
  try {
    const u=new URL(raw);
    if (u.username||u.password)return;
    if (u.protocol==='http:'&&['127.0.0.1','localhost'].includes(u.hostname)&&u.port&&['/editor.html','/','/studio','/studio.html','/index.html'].includes(u.pathname))return u.href;
    if (u.protocol==='https:'&&/^(?:[\w-]+\.)?popost\.ai$/.test(u.hostname))return u.href;
  } catch {}
}
function eventPart(part){
  if(part.type==='text'&&!part.synthetic&&part.text?.trim())return {type:'text',text:part.text};
  if(part.type!=='tool')return;
  const {tool,state:t}=part;
  const event={type:'tool',tool,status:t.status,title:t.input?.description||t.title||tool};
  if(tool==='bash')event.command=t.input?.command;
  if(t.status==='error')event.error=String(t.error||'工具执行失败').slice(0,1200);
  if(t.status!=='completed')return event;
  try{
    const data=JSON.parse(t.output);
    if(tool==='workbench_deliver_file'&&data.file)return {type:'file',path:data.file};
    if(tool==='workbench_open_url_in_panel'&&data.panel)event.panel=panelURL(data.panel);
    if(tool==='bash'&&data.schema==='popost-editor-handoff.v1'&&data.ok)event.panel=panelURL(data.open?.url);
  }catch{}
  return event;
}
export async function status(s) {
  const busy=s.busy;
  const [messages,permissions,questions]=await Promise.all([
    s.call(s.route+'/message'),s.call('/permission'),s.call('/question')
  ]);
  const own=r=>r.sessionID===s.session.id;
  const events=[];
  let current=!s.startedAt;
  for(const msg of messages) {
    if(msg.info.role==='user'){
      events.length=0;
      current=!s.startedAt||msg.info.time.created>=s.startedAt;
    }
    else if(current)for(const p of msg.parts){
      const e=eventPart(p);
      if(e)events.push(e);
    }
  }
  if(s.mediaError)events.push({type:'text',text:s.mediaError});
  return {busy,events,problem:s.problem,approvals:Array.from(s.approvals?.values()||[],v=>v.detail),permissions:permissions.filter(own).map(p=>({
    id:p.id,permission:p.permission,patterns:p.patterns,command:p.metadata?.command
  })),questions:questions.filter(own)};
}
export async function answer(s,{id,kind,answers}){
  if(kind==='media-accept'||kind==='media-deny')return approveMedia(s,id,kind==='media-accept');
  if(kind==='stop'){cancelMedia(s);await s.call(s.route+'/abort',{});return;}
  const type=kind==='question'?'question':'permission';
  const pending=await s.call('/'+type);
  if(!pending.some(p=>p.id===id&&p.sessionID===s.session.id))throw new InputError('该请求已经结束。');
  if(type==='question')await s.call('/question/'+id+(answers?'/reply':'/reject'),answers?{answers}:{});
  else await s.call('/permission/'+id+'/reply',{reply:kind==='accept'?'once':'reject'});
}
