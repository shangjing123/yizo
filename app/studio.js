const $=id=>document.getElementById(id);
const dialog=$('modal');
let state;
const request=async(path,data)=>{
  const r=await fetch('/api/'+path,data?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)}:{});
  const json=await r.json();
  if(!r.ok)throw Error(json.error||'操作失败，请稍后重试。');
  return json;
};
function show(s){
 state=s;
 const summary=Object.entries({chat:'对话',image:'生图',video:'视频'}).map(([id,label])=>label+' · '+(s.models[id]||'未授权或未匹配')).join('　');
 $('popStatus').textContent=s.connected?'共享模型已连接':'需要连接模型';
 $('stateTitle').textContent=s.connected?'AI Hub Max 已连接':'一把密钥，两个工作台';
 $('state').textContent=s.connected?summary:s.warning||'连接 AI Hub Max，同一份配置用于 Popost 创作与映场写稿。可用功能取决于模型权限。';
 $('current').textContent=s.connected?summary:'';
 $('setup').textContent=s.connected?'管理连接':'连接 API Key';
 $('forget').hidden=!s.connected&&!s.warning;
 $('remember').checked=!s.connected||s.remember;
}
async function refresh(){try{show(await request('shared'))}catch{$('state').textContent='请检查映作启动窗口。'}}
function open(){dialog.showModal();$('key').focus()}
$('config').onclick=$('setup').onclick=open;
$('close').onclick=()=>dialog.close();
dialog.onclose=()=>{$('key').value='';$('msg').textContent='';history.replaceState(null,'','/')};
async function action(path,data){
 $('submit').disabled=$('forget').disabled=true;$('msg').textContent='正在处理…';
 try{show(await request(path,data));dialog.close()}
 catch(e){$('msg').textContent=e.message}
 finally{$('submit').disabled=$('forget').disabled=false;$('key').value=''}
}
$('form').onsubmit=e=>{e.preventDefault();action('shared',{key:$('key').value,save:$('remember').checked})};
$('forget').onclick=()=>{if(confirm('停止当前共享模型会话并删除本机保存的映作密钥？'))action('disconnect',{})};
refresh().then(()=>{if(location.hash==='#connect')open()});
window.addEventListener('focus',()=>{if(!dialog.open)refresh()});
