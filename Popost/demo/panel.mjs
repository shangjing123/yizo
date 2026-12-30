// Small MCP bridge for Popost's generic host. No content generation or editing.
import {createInterface} from 'node:readline';
import fs from 'node:fs/promises';
import path from 'node:path';
const tools=[
  {name:'open_url_in_panel',description:'Open the exact Popost present open.url or video preview Studio URL in the workbench sidebar.',inputSchema:{type:'object',properties:{url:{type:'string'}},required:['url']}},
  {name:'deliver_file',description:'Show an existing workspace file as a downloadable attachment in the conversation.',inputSchema:{type:'object',properties:{path:{type:'string'}},required:['path']}}
];
async function invoke({name,arguments:args}){
  if(name==='open_url_in_panel'){
    const url=new URL(args.url);
    if(url.username||url.password||!(url.protocol==='http:'&&['127.0.0.1','localhost'].includes(url.hostname)&&url.port||url.protocol==='https:'&&/^(?:[\w-]+\.)?popost\.ai$/.test(url.hostname)))throw Error('Expected Popost editor URL');
    if(url.protocol==='http:'){
      const r=await fetch(url,{redirect:'error',signal:AbortSignal.timeout(5000)});
      if(!r.ok||!r.headers.get('content-type')?.includes('text/html'))throw Error('Editor not ready');
      await r.body?.cancel();
    }
    return {panel:url.href};
  }
  if(name!=='deliver_file')throw Error('Unknown tool');
  const file=await fs.realpath(path.resolve(args.path));
  if(!file.startsWith(process.cwd()+'/')||!(await fs.stat(file)).isFile())throw Error('File must be in this workspace');
  return {file:path.relative(process.cwd(),file)};
}
for await (const line of createInterface({input:process.stdin})) {
  const {id,method,params}=JSON.parse(line);
  if(id==null)continue;
  const answer={jsonrpc:'2.0',id};
  if(method==='initialize')answer.result={protocolVersion:params.protocolVersion,capabilities:{tools:{}},serverInfo:{name:'workbench',version:'1.0'}};
  else if(method==='tools/list')answer.result={tools};
  else if(method==='tools/call'){
    try{answer.result={content:[{type:'text',text:JSON.stringify(await invoke(params))}]};}
    catch{answer.result={isError:true,content:[{type:'text',text:'Could not open the URL or file. Check the Popost handoff or workspace path.'}]};}
  }else if(method==='ping')answer.result={};
  else answer.error={code:-32601,message:'Method not found'};
  console.log(JSON.stringify(answer));
}
