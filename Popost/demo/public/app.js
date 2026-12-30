const $=id=>document.getElementById(id);
const box=$('prompt'),composer=$('composer'),turns=$('turns');
const store='popstudio.skill.sessions.v2', wide=matchMedia('(min-width:1100px)');
let chat={turns:[]},archive=[],settings=null,files=[],busy=false,opening=null,follow=true;
try {archive=JSON.parse(localStorage.getItem(store)||'[]');} catch {}
const node=(tag,css='',text='')=>{
  const n=document.createElement(tag);n.className=css;n.textContent=text;return n;
};
const button=(name,fn,cls='')=>{
  const b=node('button',cls,name);b.type='button';b.onclick=fn;return b;
};
function link(name,url) {
  const a=node('a','',name);a.href=url;a.target='_blank';a.rel='noopener noreferrer';return a;
}
function notify(text=''){$('alert').textContent=text;$('alert').hidden=!text;}
function remember(){
  archive=[chat,...archive.filter(record=>record.id!==chat.id)];
  try{localStorage.setItem(store,JSON.stringify(archive));}catch{notify('浏览器历史存储空间已满，当前对话仍可继续。');}
}
async function api(action,payload) {
  const form=payload instanceof FormData;
  const response=await fetch('/api/'+action,{method:'POST',headers:form?{}:{'Content-Type':'application/json'},body:form?payload:JSON.stringify(payload)});
  const data=await response.json();
  if(!response.ok)throw Error(data.error||'请求未完成，请检查本机服务。');
  return data;
}
function scrollEnd(){
  if(follow)requestAnimationFrame(()=>scrollTo(0,document.body.scrollHeight));
}
function size(){
  box.style.height='';
  if(box.value)box.style.height=Math.min(184,Math.max(box.clientHeight,box.scrollHeight))+'px';
}
function setBusy(wait){
  busy=wait;
  for(const el of document.querySelectorAll('header button,#mode,#attach,#preview button,#prompt'))el.disabled=busy;
  $('send').setAttribute('aria-label',busy?'停止':'发送');
  $('send').classList.toggle('stopping',busy);
}
function showCanvas(url){
  const frame=$('panel').querySelector('iframe');
  const visible=Boolean(url&&wide.matches);
  document.body.classList.toggle('split',visible);$('panel').hidden=!visible;
  if(!visible)return;
  if(frame.getAttribute('src')!==url)frame.src=url;
  $('fullCanvas').href=url;
}
$('hideCanvas').onclick=()=>showCanvas();
wide.onchange=()=>{if(!wide.matches)showCanvas();};

const modelKinds=['chat','image','video'];
const choices={
  chat:[['chat','Chat Completions 兼容接口']],
  image:[['official','Popost 官方'],['images','Images API · 生图与编辑'],['ark','火山方舟 · Seedream'],['json','兼容 JSON · 参考图数组']],
  video:[['official','Popost 官方'],['ark','火山方舟 · Seedance']]
};
const notes={
  chat:'请选择支持流式工具调用的对话模型。要分析图片，还需支持视觉输入。发送时模型将收到对话、图片和工具结果。',
  images:'无参考图时调用 images/generations。带图时调用 images/edits，模型需支持所选数量的图片。',
  json:'使用 images/generations，参考图以 data URI 数组传入 image 字段。',
  ark:'使用方舟图片接口。具体画幅和参考图数量取决于所选模型。',
  video:'通过 Popost 提交视频任务，支持文字、参考图或首尾帧。实际限制以所选模型为准。'
};
const controls={};
let account=null;
function configError(message=''){
  $('configError').hidden=!message;$('configError').textContent=message;
}
function tab(kind){
  configError();
  for(const k of modelKinds)controls[k].section.hidden=k!==kind;
  for(const b of $('tabs').children)b.setAttribute('aria-pressed',String(b.dataset.kind===kind));
}
for(const b of $('tabs').children)b.onclick=()=>tab(b.dataset.kind);

function showAccount(value){
  account=value;
  for(const k of ['image','video']){
    const c=controls[k];
    c.accountText.textContent=value?.connected?'Popost 账号已连接':value?.code?'在浏览器输入 '+value.code+'，授权后点击「检查授权」。':'官方服务按需连接';
    if(value?.code&&value.verificationUrl){
      const link=node('a','','打开授权页');
      link.href=value.verificationUrl;link.target='_blank';link.rel='noopener noreferrer';
      c.accountText.append(link);
    }
    c.login.textContent=value?.connected?'刷新状态':value?.code?'检查授权':'连接 Popost';
  }
}
async function accountCheck(login=false){
  for(const k of ['image','video'])controls[k].login.disabled=true;
  try{
    const result=await api('models',{action:login?'login':'status'});
    if(!login&&account?.code&&!result.connected)return;
    showAccount(result);
  }catch(e){configError(e.message);}
  finally{for(const k of ['image','video'])controls[k].login.disabled=false;}
}
function input(label,parent,type='text'){
  const row=node('label','',label),el=node('input');el.type=type;el.autocomplete='off';
  row.append(el);parent.append(row);return el;
}
function fields(kind){
  const section=node('fieldset'),route=node('select');
  const title=node('label','','服务');
  for(const [id,name] of choices[kind])route.add(new Option(name,id));
  title.append(route);section.append(title);title.hidden=kind==='chat';
  const auth=node('div','auth'),accountText=node('span','','检查连接中…');
  const login=button('连接 Popost',()=>accountCheck(!account?.connected));
  auth.append(accountText,login);section.append(auth);
  const base=input('接口地址',section,'url'),key=input('API Key',section,'password');
  key.placeholder='仅本次打开页面有效';
  const model=input('模型 ID',section);
  const picker=node('select');picker.hidden=true;picker.setAttribute('aria-label','可用模型');
  const row=node('div','modelRow'),listBtn=button('读取列表',async()=>{
    configError();
    const source=values(kind);
    listBtn.disabled=true;listBtn.textContent='读取中…';
    try{
      const result=await api('models',{action:'models',kind,source});
      if(JSON.stringify(values(kind))!==JSON.stringify(source))return;
      picker.replaceChildren(new Option('请选择模型',''));
      for(const id of result.models)picker.add(new Option(id+(result.defaultModel===id?' · 平台默认':''),id));
      picker.hidden=false;picker.focus();
    }catch(e){configError(e.message);}
    finally{listBtn.disabled=false;listBtn.textContent='读取列表';}
  });
  const label=model.parentElement;
  model.id=kind+'ID';label.htmlFor=model.id;
  label.after(row);row.append(model,listBtn);section.append(picker);
  picker.onchange=()=>{if(picker.value)model.value=picker.value;picker.hidden=true;};
  const note=node('p','modelNote');section.append(note);
  const setRoute=()=>{
    const official=route.value==='official';
    auth.hidden=!official;base.parentElement.hidden=key.parentElement.hidden=official;
    picker.hidden=true;
    model.placeholder=official?'留空使用平台默认模型':'输入 ID，或从列表选择';
    base.placeholder=route.value==='ark'?'https://ark.cn-beijing.volces.com/api/v3':'https://服务商地址/v1';
    note.textContent=official?'沿用 Popost 的账号、报价与确认流程。'+(kind==='video'?'只有你指定时才切换视频模型。':'生图与改图共用此选择。'):
      (kind==='video'?notes.video:notes[route.value])+(kind==='chat'?'':' 生成前会单独确认费用。');
  };
  route.onchange=()=>{base.value=route.value==='ark'?'https://ark.cn-beijing.volces.com/api/v3':'';
    model.value='';key.value='';setRoute();configError();};
  base.oninput=()=>{picker.hidden=true;key.value='';};
  key.oninput=()=>{picker.hidden=true;};
  $('models').append(section);
  controls[kind]={section,route,model,base,key,login,accountText,setRoute};
}
for(const kind of modelKinds)fields(kind);
function values(kind){
  const c=controls[kind],route=c.route.value,model=c.model.value.trim();
  return route==='official'?{route,model}:{route,model,base:c.base.value.trim(),key:c.key.value.trim()};
}
// Only the model IDs are displayed. Credentials stay in the page's live settings.
const hubLabels={chat:'对话',image:'生图',video:'视频'};
const isHub=()=>$('provider').value==='aihubmax';
let groups=[],savedGroups=[],revision=0;
const hubPickers={};
for(const kind of modelKinds){
  const label=node('label','',hubLabels[kind]+'模型');
  const select=node('select');
  select.setAttribute('aria-label',hubLabels[kind]+'模型');
  label.append(select);$('hubChoices').append(label);hubPickers[kind]=select;
}
function renderHub(preferred={}){
  const verified=groups.length>0,missing=[];
  $('hubMatches').hidden=!verified;$('hubHint').hidden=verified;
  $('groupRow').hidden=true;$('groupKey').value='';
  for(const kind of modelKinds){
    const picker=hubPickers[kind];
    const ids=new Set(groups.flatMap(g=>g.models[kind]));
    picker.replaceChildren();
    for(const id of ids)picker.add(new Option(id,id));
    picker.disabled=!ids.size;
    if(!ids.size){
      missing.push(hubLabels[kind]);
      picker.add(new Option('未匹配到可用模型',''));
    }else if(ids.has(preferred[kind]?.model))picker.value=preferred[kind].model;
  }
  $('hubStatus').classList.toggle('partial',!!missing.length);
  $('hubStatus').textContent=missing.length?
    '已匹配 '+(3-missing.length)+'/3。'+missing.join('、')+'缺少兼容模型，可检查令牌分组或补充 Key。'+
    (hubPickers.chat.value?'未匹配的功能将停用。':'需要对话模型才能开始使用。'):
    '已匹配 3 个模型，可在下方更换。';
  $('addGroup').hidden=!missing.length;
  $('saveModels').hidden=isHub()&&!verified;
  $('saveModels').disabled=isHub()&&!hubPickers.chat.value;
}
function picks(){
  const result={};
  for(const kind of modelKinds){
    const model=hubPickers[kind].value;
    const keyIndex=groups.findIndex(g=>g.models[kind].includes(model));
    if(model&&keyIndex!==-1)result[kind]={keyIndex,model};
  }
  return result;
}
function resetHubRequest(){
  revision++;
  for(const id of ['hubVerify','groupVerify','saveModels'])$(id).disabled=false;
  $('hubVerify').textContent='验证并连接';$('groupVerify').textContent='验证并补充';
  configError();
}
async function verifyHub(extra){
  const key=$(extra?'groupKey':'hubKey').value.trim();
  if(!key)return configError('请先填写 AI Hub Max 的 API Key。');
  if(extra&&groups.some(g=>g.key===key))return configError('这把 Key 已经连接，请使用其他分组的 Key。');
  const turn=++revision;
  configError();
  const current=picks();
  for(const id of ['hubVerify','groupVerify','saveModels'])$(id).disabled=true;
  $(extra?'groupVerify':'hubVerify').textContent='验证中…';
  try{
    const {models}=await api('models',{action:'aihubmax',key});
    if(turn!==revision)return;
    if(extra&&!modelKinds.some(k=>models[k].some(id=>!groups.some(g=>g.models[k].includes(id)))))
      return configError('此分组没有新增的兼容模型，请检查 Key 的模型权限。');
    groups=extra?[...groups,{key,models}]:[{key,models},...groups.slice(1)];
    renderHub(current);
  }catch(e){if(turn===revision)configError(e.message);}
  finally{
    if(turn===revision){
      $('hubVerify').disabled=$('groupVerify').disabled=false;
      $('hubVerify').textContent='验证并连接';$('groupVerify').textContent='验证并补充';
      $('saveModels').disabled=!hubPickers.chat.value;
    }
  }
}
$('hubKey').oninput=()=>{resetHubRequest();groups=[];renderHub();};
$('groupKey').oninput=()=>{resetHubRequest();$('saveModels').disabled=!hubPickers.chat.value;};
$('hubVerify').onclick=()=>verifyHub(false);
$('groupVerify').onclick=()=>verifyHub(true);
$('addGroup').onclick=()=>{$('groupRow').hidden=false;$('addGroup').hidden=true;$('groupKey').focus();};
for(const id of ['hubKey','groupKey'])$(id).onkeydown=e=>{
  if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$(id==='hubKey'?'hubVerify':'groupVerify').click();}
};
function switchProvider(){
  resetHubRequest();
  $('hub').hidden=!isHub();
  $('tabs').hidden=$('models').hidden=isHub();
  if(isHub())renderHub(picks());
  else{$('saveModels').hidden=false;accountCheck();}
}
$('provider').onchange=switchProvider;
function promptSettings(){
  const manual=settings&& !['aihubmax','yizo'].includes(settings.provider)?settings:null;
  $('provider').value=manual?'manual':'aihubmax';
  groups=[...savedGroups];
  $('hubKey').value=groups[0]?.key||'';
  renderHub(settings?.picks);
  for(const kind of modelKinds){
    const c=controls[kind],source=(kind==='chat'?manual:manual?.[kind])||{};
    c.route.value=source.route||choices[kind][0][0];
    for(const field of ['base','model','key'])c[field].value=source[field]||'';
    c.setRoute();
  }
  tab('chat');switchProvider();$('prefs').showModal();
}
$('mode').onclick=$('set').onclick=promptSettings;
$('prefs').onclose=()=>{
  resetHubRequest();groups=[];$('hubKey').value=$('groupKey').value='';
  for(const c of Object.values(controls))c.key.value='';
};
function finishSettings(){
  $('modeText').textContent=settings.model||'连接模型';
  $('prefs').close();notify();box.focus();
}
$('configure').onsubmit=e=>{
  e.preventDefault();
  if(isHub()){
    if(!groups.length)return $('hubVerify').click();
    const selected=picks();
    if(!selected.chat)return configError('需要支持工具调用的对话模型，请补充对应分组的 Key。');
    savedGroups=[...groups];
    settings={provider:'aihubmax',model:selected.chat.model,keys:groups.map(g=>g.key),picks:selected};
    return finishSettings();
  }
  const chatModel=values('chat');
  for(const kind of modelKinds){
    const v=values(kind);
    if(v.route==='official')continue;
    if(kind==='chat'&&!v.base&&!v.model&&!v.key)continue;
    let host;try{host=new URL(v.base);}catch{}
    const local=host&&['127.0.0.1','localhost','[::1]'].includes(host.hostname);
    if(!host||host.username||host.password||host.hash||host.search||
       (host.protocol!=='https:'&&!(local&&host.protocol==='http:'))||!v.model||(!local&&!v.key)){
      tab(kind);configError('请填完整的 HTTPS 地址、模型 ID 和密钥。本机接口可不填密钥。');return;
    }
  }
  settings={...chatModel,image:values('image'),video:values('video')};
  savedGroups=[];
  finishSettings();
};
for(const b of document.querySelectorAll('[data-close]'))b.onclick=()=>b.closest('dialog').close();

function preview(){
  const list=$('preview');
  for(const img of list.querySelectorAll('img'))URL.revokeObjectURL(img.src);
  list.hidden=!files.length;list.replaceChildren();
  files.forEach((f,i)=>{
    const tile=node('div','attachment');tile.title=f.name;
    if(/^image\/(png|jpeg|gif|webp)$/.test(f.type)){
      const img=node('img');img.src=URL.createObjectURL(f);img.alt=f.name;tile.append(img);
    }else tile.append(node('span','filename',f.name));
    const remove=button('×',()=>{files.splice(i,1);preview();box.focus();});
    remove.setAttribute('aria-label','移除 '+(i+1)+' '+f.name);
    tile.append(node('small','',String(i+1)),remove);list.append(tile);
  });
}
function attach(list){
  if(busy||!list?.length)return;
  files.push(...Array.from(list));$('file').value='';preview();notify();box.focus();
}
$('attach').onclick=()=>$('file').click();
$('file').onchange=e=>attach(e.target.files);
composer.ondragover=e=>{e.preventDefault();composer.classList.add('dragging');};
composer.ondragleave=()=>composer.classList.remove('dragging');
composer.ondrop=e=>{e.preventDefault();composer.classList.remove('dragging');attach(e.dataTransfer.files);};
box.onpaste=e=>{if(e.clipboardData.files.length){e.preventDefault();attach(e.clipboardData.files);}};
box.oninput=size;
box.onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();composer.requestSubmit();}
};
for(const b of document.querySelectorAll('[data-example]'))b.onclick=()=>{box.value=b.dataset.example;size();box.focus();};

// Render only messages and tool events returned by the actual host.
function textBody(text){
  const p=node('div','answer');
  const rich=/\[([^\]]{1,160})\]\((https?:\/\/[^\s)]+)\)|\*\*([^*\n]+)\*\*|(https?:\/\/[^\s<>"，。、）]+)/g;
  let start=0;
  for(const m of text.matchAll(rich)){
    p.append(text.slice(start,m.index));
    p.append(m[3]?node('strong','',m[3]):link(m[1]||m[4],m[2]||m[4]));
    start=m.index+m[0].length;
  }
  p.append(text.slice(start));return p;
}
function renderEvent(parent,event){
  if(event.type==='text'){
    parent.append(textBody(event.text));
    if(event.text?.trim())parent.append(button('送回映作编辑',()=>{
      if(event.text.length>20000)return notify('请选取两万字以内的段落。');
      sessionStorage.setItem('yizo-transfer-create',event.text);location.assign('/create');
    }));
    return;
  }
  if(event.type==='file'){
    const url='/artifact/'+chat.id+'?file='+encodeURIComponent(event.path);
    if(/\.(png|jpe?g|webp|gif)$/i.test(event.path)){
      const img=node('img','result');img.src=url;img.alt=event.path;
      img.onclick=()=>{$('zoom').querySelector('img').src=url;$('zoom').showModal();};
      parent.append(img);
    }
    if(/\.(webm|mp4)$/i.test(event.path)){
      const video=node('video','result');video.src=url;video.controls=true;parent.append(video);
    }
    const a=link('下载 '+event.path.split('/').at(-1),url);a.download='';a.className='download';parent.append(a);return;
  }
  const details=node('details','tool');
  const names={running:'执行中',pending:'准备中',completed:'已完成',error:'未完成'};
  const summary=node('summary','',(names[event.status]||event.status)+' · '+event.title);
  details.append(summary,node('pre','',[event.tool,event.command,event.error].filter(Boolean).join('\n')));
  parent.append(details);
  if(event.panel){
    const a=link('打开 Popost 编辑器 ↗',event.panel);a.className='download';
    a.onclick=e=>{if(wide.matches&&!e.metaKey&&!e.ctrlKey){e.preventDefault();showCanvas(event.panel);}};
    parent.append(a);
  }
}
function turnElement(record){
  const wrap=node('article','reply');
  wrap.append(node('div','user',[record.text,...record.files.map((n,i)=>'附件 '+(i+1)+'　'+n)].filter(Boolean).join('\n')));
  const by=node('div','by'),logo=node('img');logo.src='/logo.svg';logo.alt='';
  by.append(logo,node('strong','','Popost'));wrap.append(by);
  for(const e of record.events)renderEvent(wrap,e);
  if(record.problem)wrap.append(node('p','error',record.problem));
  return wrap;
}
function scene(){
  const active=chat.turns.length>0;
  $('new').hidden=!active;document.body.classList.toggle('chat',active);
  box.placeholder=active?'继续对话，或添加附件…':'说说想做什么，或添加图片、视频和参考链接…';
  turns.replaceChildren(...chat.turns.map(turnElement));
  size();follow=true;scrollEnd();
}
function selectChat(record){
  if(busy)return;
  chat=record||{turns:[]};opening=null;
  files=[];preview();box.value='';notify();$('archive').close();
  showCanvas();scene();
  if(chat.pending){setBusy(true);poll();}
}
$('new').onclick=$('home').onclick=()=>selectChat();
$('past').onclick=()=>{
  const list=$('historyList');list.replaceChildren();
  if(!archive.length)list.append(node('p','','发送消息后，可以在这里继续原来的对话。'));
  for(const c of archive)list.append(button(c.turns[0].text||c.turns[0].files.join('、'),()=>selectChat(c)));
  $('archive').showModal();
};

async function syncShared(){
 if(settings&&settings.provider!=='yizo')return;
 try{
   const s=await fetch('/api/shared').then(r=>r.json());
   settings=s.connected?{provider:'yizo',model:s.models.chat}:null;
   $('modeText').textContent=settings?'映作 · '+settings.model:'连接模型';
 }catch{}
}
window.addEventListener('focus',syncShared);
syncShared();
async function respond(body){
  const current=$('requests');
  if(current)current.querySelectorAll('button').forEach(b=>b.disabled=true);
  try{await api('answer',{chat:chat.id,...body});notify();current?.remove();}
  catch(e){notify(e.message);current?.querySelectorAll('button').forEach(b=>b.disabled=false);}
}
function pendingUI(data){
  const approval=data.approvals?.[0],p=data.permissions[0],q=data.questions[0];
  const token=approval?.id||p?.id||q?.id||(data.busy?'working':'');
  let current=$('requests');
  if(current?.dataset.token===token)return;
  current?.remove();if(!token)return;
  current=node('div','request');current.id='requests';current.dataset.token=token;
  const actions=node('div','actions');
  if(approval){
    const info=approval.kind==='video'?'视频 · '+(approval.seconds?approval.seconds+' 秒':'1 段'):'图片 · 1 张';
    current.append(node('strong','','确认调用 '+approval.model),node('p','',info+' · '+approval.references+' 份参考素材'),
      node('pre','',approval.prompt),node('p','',approval.origin+' 将收到以上需求和素材。该接口没有提供报价，实际费用由服务商结算。'));
    actions.append(button('接受未知费用并调用一次',()=>respond({kind:'media-accept',id:approval.id})),button('取消',()=>respond({kind:'media-deny',id:approval.id})));
    current.append(actions);
  }else if(p){
    current.append(node('strong','','Popost 请求执行操作'),node('pre','',p.command||p.patterns.join('\n')));
    actions.append(button('允许这一次',()=>respond({kind:'accept',id:p.id})),button('拒绝',()=>respond({kind:'reject',id:p.id})));current.append(actions);
  }else if(q){
    const answers=[];
    for(const item of q.questions){
      const group=node('fieldset');group.append(node('strong','',item.question));
      const values=[];
      for(const option of item.options){
        const label=node('label'),control=node('input');
        control.type=item.multiple?'checkbox':'radio';control.name='choice'+answers.length;control.value=option.label;
        label.append(control,node('span','',option.label+'　'+(option.description||'')));group.append(label);values.push(control);
      }
      const other=node('input');other.placeholder='输入回答';other.hidden=item.custom===false;group.append(other);
      answers.push(()=>other.value.trim()?[other.value.trim()]:values.filter(v=>v.checked).map(v=>v.value));
      current.append(group);
    }
    actions.append(button('回复',()=>{const a=answers.map(fn=>fn());if(a.every(x=>x.length))respond({kind:'question',id:q.id,answers:a});}),
      button('跳过',()=>respond({kind:'question',id:q.id})));current.append(actions);
  }else{current.className='wait';current.textContent='Popost 正在处理…';}
  turns.append(current);scrollEnd();
}
async function poll(){
  const record=chat.turns.at(-1);
  let last='',failures=0;
  while(busy){
    try {
      const data=await api('status',{chat:chat.id});failures=0;
      const key=JSON.stringify([data.events,data.problem]);
      if(last!==key){
        record.events=data.events;record.problem=data.problem;
        const panel=record.events.findLast(e=>e.panel)?.panel;
        if(panel&&opening!==panel){opening=panel;showCanvas(panel);}
        turns.querySelector('.reply:last-of-type')?.replaceWith(turnElement(record));
        last=key;scrollEnd();
      }
      pendingUI(data);
      if(!data.busy){
        if(!record.problem&&!record.events.length)record.problem='本轮没有收到模型回复，请检查 API 配置。';
        chat.pending=false;setBusy(false);remember();
        $('requests')?.remove();
        if(record.problem){
          box.value=record.text;size();preview();notify(record.problem);
        }else {files=[];preview();notify();}
        break;
      }
    }catch(e){
      if(++failures>=3){setBusy(false);notify(e.message+' 可从历史对话重新连接。');break;}
    }
    await new Promise(resolve=>setTimeout(resolve,650));
  }
}
window.addEventListener('scroll',()=>{follow=window.scrollY+innerHeight>=document.body.scrollHeight-100;},{passive:true});
composer.onsubmit=async e=>{
  e.preventDefault();
  if(busy){if(chat.id)await respond({kind:'stop'});return;}
  const text=box.value.trim();
  if(!text&&!files.length){box.focus();return;}
  await syncShared();
  if(!settings?.model){promptSettings();configError("请先连接对话模型。输入和附件已保留。");return;}
  notify();setBusy(true);
  const payload=new FormData();
  if(chat.id)payload.set('id',chat.id);
  payload.set('model',JSON.stringify(settings));payload.set('text',text);
  for(const file of files)payload.append('file',file,file.name);
  try{
    const record={text,files:files.map(f=>f.name),events:[]};
    const data=await api('send',payload);
    chat.id=data.id;chat.pending=true;chat.turns.push(record);
    remember();box.value='';$('preview').hidden=true;scene();
    pendingUI({busy:true,permissions:[],questions:[]});
    await poll();
  }catch(error){setBusy(false);notify(error.message);}
};
fetch('/health').then(r=>r.json()).then(data=>{$('version').textContent='Popost '+data.version;}).catch(()=>notify('工作台服务尚未启动。'));

if(location.hash==='#draft'){
 const text=sessionStorage.getItem('yizo-native-draft');
 if(text){box.value=text;size();sessionStorage.removeItem('yizo-native-draft');}
 history.replaceState(null,'','/popost');
}
