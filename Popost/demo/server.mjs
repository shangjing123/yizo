import http from 'node:http';
import path from 'node:path';
import fs from 'node:fs/promises';
import {createReadStream} from 'node:fs';
import {pipeline} from 'node:stream/promises';
import {randomUUID} from 'node:crypto';
import {getHost,closeAll,send,status,answer,modelActions,info,sessions} from './host.mjs';
import {InputError,connections} from './models.mjs';

import {route,shared} from '../../app/router.mjs';
await shared.restore();
const port=Number(process.env.POPSTUDIO_PORT||14317),host='127.0.0.1:'+port,origin='http://'+host;
const assets={'/popost':'index.html','/app.js':'app.js','/style.css':'style.css','/intro.svg':'intro.svg','/logo.svg':'logo.svg'};
const types={html:'text/html; charset=utf-8',css:'text/css',js:'text/javascript',svg:'image/svg+xml',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',gif:'image/gif',mp4:'video/mp4',webm:'video/webm',zip:'application/zip'};
const validID=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
async function deliver(id,relative,res){
  const base=sessions+'/'+id+'/files';
  const file=await fs.realpath(path.resolve(base,relative));
  if(!file.startsWith(base+'/')||!(await fs.stat(file)).isFile())throw new InputError('文件不在本次对话中。');
  const ext=path.extname(file).slice(1).toLowerCase();
  const inline=['jpg','jpeg','png','webp','gif','mp4','webm'].includes(ext);
  res.writeHead(200,{'Content-Type':inline?types[ext]:'application/octet-stream',
    'Content-Disposition':(inline?'inline':'attachment')+"; filename*=UTF-8''"+encodeURIComponent(path.basename(file))});
  await pipeline(createReadStream(file),res);
}
const server=http.createServer(async(req,res)=>{
  const json=(code,data)=>res.writeHead(code,{'Content-Type':'application/json;charset=utf-8'}).end(JSON.stringify(data));
  res.setHeader('Cache-Control','no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' blob:; style-src 'self'; frame-src http://127.0.0.1:* http://localhost:* https://popost.ai https://*.popost.ai; media-src 'self' blob: data:; frame-ancestors 'none'; base-uri 'none'");
  try{
    if(req.headers.host!==host||req.headers.origin&&req.headers.origin!==origin)return json(403,{});
    const url=new URL(req.url,origin),p=url.pathname;
    if(req.method==='POST'&&req.headers.origin!==origin)return json(403,{});
    if(p==='/live'||p==='/remake'||p==='/guide')res.setHeader('Content-Security-Policy',"default-src 'self'; img-src 'self' blob: data:; media-src 'self' data: blob:; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'");
    if(req.method==='POST'&&p==='/api/disconnect')closeAll();
    if(await route(p,req,res,json))return;
    if(req.method==='GET'&&p==='/health')return json(200,{name:'PopStudio',suite:'Yizo',...info});
    if(req.method==='GET'&&Object.hasOwn(assets,p)){
      const file=assets[p];
      const bytes=await fs.readFile(import.meta.dirname+'/public/'+file);
      return res.writeHead(200,{'Content-Type':types[file.split('.').pop()]}).end(bytes);
    }
    const [,action,id]=p.split('/');
    if(action==='artifact'&&validID.test(id)&&req.method==='GET')return await deliver(id,url.searchParams.get('file'),res);
    if(req.method!=='POST'||req.headers.origin!==origin)return json(403,{});
    if(p==='/api/create')return json(409,{error:'工作台已切换至原版 Popost。请刷新页面再发送。'});
    const request=new Request(origin+p,{method:'POST',headers:req.headers,body:req,duplex:'half'});
    if(p==='/api/models')return json(200,await modelActions(await request.json()));
    if(p==='/api/send'){
      const form=await request.formData();
      const text=String(form.get('text')||'').trim(),files=form.getAll('file');
      if(!text&&!files.length)throw new InputError('请输入需求或添加附件。');
      const selected=JSON.parse(form.get('model')||'{}');
      const model=selected.provider==='yizo'?shared.selection():connections(selected);
      const chatId=form.get('id')||randomUUID();
      if(!validID.test(chatId))return json(400,{});
      const state=await getHost(chatId,model);
      await send(state,text,files,model);
      return json(200,{id:chatId});
    }
    if(['/api/status','/api/answer'].includes(p)){
      const body=await request.json();
      if(!validID.test(body.chat))return json(400,{});
      await fs.access(sessions+'/'+body.chat+'/session.json');
      const state=await getHost(body.chat);
      if(p==='/api/answer')await answer(state,body);
      return json(200,await status(state));
    }
    return json(404,{});
  }catch(e){
    if(res.headersSent)return res.destroy();
    if(e instanceof InputError)return json(400,{error:e.message});
    console.error('Host error',e.name,e.code||'');
    return json(500,{error:'与本机 Skill 宿主的连接失败。请检查服务状态或重新启动工作台。'});
  }
});
server.listen(port,'127.0.0.1',()=>console.log('PopStudio · Popost '+info.version+'   '+origin));
for(const sig of ['SIGTERM','SIGINT'])process.on(sig,()=>{closeAll();server.close();server.closeAllConnections();});
