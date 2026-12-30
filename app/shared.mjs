import {spawn} from 'node:child_process';
import {hubCatalog,hubConnections,InputError} from '../Popost/demo/aihub.mjs';
import {join} from 'node:path';
const tool=join(import.meta.dirname,'../运行组件/bin/keychain');
function vault(action,input=''){
  return new Promise((resolve,reject)=>{
    const child=spawn(tool,[action],{stdio:['pipe','pipe','ignore']});
    let body='';
    child.stdout.setEncoding('utf8').on('data',v=>body+=v);
    child.on('error',reject);
    child.stdin.on('error',()=>{});
    child.on('close',code=>code===0?resolve(body):code===2&&action==='read'?resolve(''):reject(new InputError('未能访问 macOS 钥匙串。请授权或取消勾选记住密钥。')));
    child.stdin.end(input);
  });
}
const kinds=['chat','image','video'];
export function makeShared(storage=vault,catalog=hubCatalog,request=fetch){
 let record=null,remember=false,warning='',lock=false;
 const brief=()=>({connected:!!record,remember,warning,models:Object.fromEntries(kinds.map(k=>[k,record?.picks[k]?.model||'']))});
 const selection=(input={})=>{
   if(!record)throw new InputError('请在映作首页连接 AI Hub Max。');
   return hubConnections({keys:[record.key],picks:record.picks});
 };
 async function configure({key,save=false,restore=false}){
   if(lock)throw new InputError('正在验证，请稍候。');
   lock=true;
   try{
     if(restore){key=await storage('read');if(!key)return brief();}
     key=String(key||'').trim();
     if(!key||key.length>4096)throw new InputError('请填写有效的 AI Hub Max API Key。');
     const {models}=await catalog(key);
     const picks={};
     for(const k of kinds)if(models[k]?.[0])picks[k]={model:models[k][0],keyIndex:0};
     if(!picks.chat)throw new InputError('未匹配到支持工具调用的对话模型，请检查 Key 权限。');
     hubConnections({keys:[key],picks});
     if(!restore){
       if(save)await storage('save',key);
       else if(remember)await storage('forget');
     }
     record={key,picks};remember=save||restore;warning='';
     return brief();
   } finally{lock=false;}
 }
 return {
   brief,selection,configure,
   async restore(){
     try{await configure({restore:true});}
     catch{warning='未能恢复上次的连接。请检查网络或重新连接密钥。';}
   },
   async forget(){
     if(lock)throw new InputError('请等验证结束后重试。');
     lock=true;
     try{record=null;await storage('forget');remember=false;warning='';return brief();}
     finally{lock=false;}
   },
   async draft(text){
     const c=selection();
     if(typeof text!=='string'||!text.trim()||text.length>200)throw new InputError('先输入 1 至 200 字商品要点。');
     const body={model:c.model,messages:[{role:'system',content:'你为商场团购主播写口播。把用户提供的已核实要点改成一段自然、口语化的简体中文，80 字以内。保留原文数字、门店、限制与有效期。禁止编造优惠、承诺、绝对化用语。只输出可朗读的正文。'},{role:'user',content:text.trim()}],stream:false};
     let result;
     try{
       const r=await request(c.url,{method:'POST',headers:{authorization:'Bearer '+c.key,'content-type':'application/json'},body:JSON.stringify(body),redirect:'error',signal:AbortSignal.timeout(30000)});
       if(r.ok)result=(await r.json()).choices?.[0]?.message?.content;
     }catch{}
     if(typeof result!=='string'||!result.trim()||result.length>200)throw new InputError('未取得可用短稿，请检查模型权限或稍后重试。原稿已保留。');
     return {text:result.trim()};
   }
 };
}
