import http from 'node:http';
import {readFile} from 'node:fs/promises';
import {makeShared} from './shared.mjs';
import {InputError} from '../Popost/demo/aihub.mjs';
export const shared=makeShared();
export const voicePort=18826;
const files={
 '/bed.m4a':['./bed.m4a','audio/mp4'],
 '/create':['./create.html','text/html; charset=utf-8'],
 '/create.js':['./create.js','text/javascript; charset=utf-8'],
 '/create.css':['./create.css','text/css'],
 '/favicon.ico':['./mark.svg','image/svg+xml'],
 '/remake':['../映场/面试视频/映场-视频导播台.html','text/html; charset=utf-8'],
 '/':['./home.html','text/html; charset=utf-8'],
 '/studio.css':['./studio.css','text/css'],
 '/studio.js':['./studio.js','text/javascript'],
 '/demo.mp4':['../映场/数字人口型/小映 · 商品场景试播.mp4','video/mp4'],
 '/guide':['../映场/映场-数字人直播操作图解.html','text/html; charset=utf-8'],
 '/host.png':['../运行组件/portrait.png','image/png']
};
export async function route(p,req,res,json){
 if(req.method==='GET'&&Object.hasOwn(files,p)){
   const [file,type]=files[p];
   const data=await readFile(new URL(file,import.meta.url));
   res.writeHead(200,{'Content-Type':type,'Content-Length':data.length});res.end(data);return true;
 }
 if(req.method==='GET'&&p==='/api/shared'){json(200,shared.brief());return true;}
 if(req.method==='POST'&&['/api/shared','/api/disconnect','/api/script'].includes(p)){
   if(!req.headers['content-type']?.startsWith('application/json'))throw new InputError('请求格式不正确。');
   let raw='';
   req.setEncoding('utf8');
   for await(const part of req){raw+=part;if(raw.length>9000)throw new InputError('内容过长。');}
   const body=JSON.parse(raw);
   const data=p==='/api/script'?await shared.draft(body.text):p==='/api/disconnect'?await shared.forget():await shared.configure({key:body.key,save:body.save===true});
   json(200,data);return true;
 }
 if((req.method==='GET'&&(p==='/live'||p.startsWith('/%E7%AB%96%E5%B1%8F%E7%9F%AD%E7%89%87/'))) || (req.method==='POST'&&p==='/api/speak')){
   const headers={origin:'http://127.0.0.1:'+voicePort};
   for(const name of ['range','content-type','content-length'])if(req.headers[name])headers[name]=req.headers[name];
   const proxy=http.request({hostname:'127.0.0.1',port:voicePort,path:p,method:req.method,headers},response=>{
     const {connection,'transfer-encoding':unused,...other}=response.headers;
     res.writeHead(response.statusCode,other);
     response.pipe(res);
   });
   proxy.on('error',()=>{if(!res.headersSent)json(503,{error:'语音服务正在准备中，请稍后重试。'});else res.destroy()});
   res.once('close',()=>{if(!res.writableEnded)proxy.destroy()});
   req.pipe(proxy);return true;
 }
 return false;
}
