import {spawn} from 'node:child_process';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {homedir,tmpdir} from 'node:os';
const root=dirname(dirname(fileURLToPath(import.meta.url)));
const bin=join(root,'运行组件/bin');
const base='http://127.0.0.1:14317';
const children=[];
let stopping=false;
const wait=t=>new Promise(ok=>setTimeout(ok,t));
async function ping(url){
 try{const r=await fetch(url+'/health',{redirect:'error',signal:AbortSignal.timeout(1100)});return [r.status,await r.text()]}catch{return null}
}
const env={
 HOME:homedir(),PATH:[bin,'/usr/bin','/bin','/usr/sbin','/sbin'].join(':'),LANG:'en_US.UTF-8',
 TMPDIR:process.env.TMPDIR||tmpdir(),SHELL:'/bin/zsh',
 POPSTUDIO_PORT:'14317',OPENCODE_BIN:join(bin,'opencode'),POPOST_BIN:join(root,'运行组件/popost/dist/cli.js'),
 POPOST_SKILL:join(root,'运行组件/popost')
};
function shutdown(code=0){
 if(stopping)return;
 stopping=true;
 for(const child of children)if(child.exitCode===null)child.kill('SIGTERM');
 setTimeout(()=>{for(const c of children)if(c.exitCode===null)c.kill('SIGKILL');process.exit(code)},2200).unref();
 process.exitCode=code;
}
for(const sig of ['SIGINT','SIGHUP','SIGTERM'])process.once(sig,()=>shutdown());
function start(cmd,args){
 const p=spawn(cmd,args,{env,cwd:root,stdio:'inherit'});children.push(p);
 p.once('error',()=>{console.error('未能启动运行组件，请完整解压并使用 Apple 芯片 Mac。');shutdown(1)});
 p.once('exit',()=>{if(!stopping){console.error('组件已退出。若端口被占用请关闭旧工作台后重试。');shutdown(1)}});
}
function open(){
 console.log('映作 Yizo  '+base);
 if(!process.argv.includes('--no-open')){
   if(spawn('open',['-a','Google Chrome',base],{stdio:'ignore'}).once('close',code=>{
     if(code)spawn('open',[base],{stdio:'ignore'});
   }))return;
 }
}
const active=await ping(base);
if(active?.[1].includes('"suite":"Yizo"'))open();
else if(active||await ping('http://127.0.0.1:18826')){console.error('14317 或 18826 已被其他服务占用。');process.exitCode=1;}
else{
 console.log('正在准备 Popost 和映场。初次加载语音词典需要几秒钟。');
 start(join(root,'运行组件/python/bin/python3.12'),['-IBu','-W','ignore::SyntaxWarning','映场/live.py']);
 start(join(bin,'node'),['Popost/demo/server.mjs']);
 for(let n=0;n<150&&!stopping;n++){
   const [a,b]=await Promise.all([ping(base),ping('http://127.0.0.1:18826')]);
   if(a?.[1].includes('"suite":"Yizo"')&&b?.[1]==='yingchang-studio-bundle-1'){
     open();console.log('请保留本窗口。按 Control + C 同时关闭两个工作台。');break;
   }
   await wait(400);
   if(n===149){console.error('启动超时。请检查运行组件是否完整。');shutdown(1)}
 }
}
