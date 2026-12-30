import test from 'node:test';
import assert from 'node:assert/strict';
import {makeShared} from '../app/shared.mjs';

const fake='fixture-only';
function fixture(){
 let saved='';
 const vault=async(op,k)=>{if(op==='save')saved=k;if(op==='forget')saved='';return saved};
 const catalog=async k=>{assert.equal(k,fake);return {models:{chat:['gpt-4o'],image:['gpt-image-1'],video:['seedance-2.0']}}};
 const request=async(url,props)=>{
   assert.equal(url,'https://api.aihubmax.com/v1/chat/completions');
   assert.equal(props.headers.authorization,'Bearer '+fake);
   assert(!props.body.includes(fake));
   return Response.json({choices:[{message:{content:'本周末欢迎到店。'}}]});
 };
 return ()=>makeShared(vault,catalog,request);
}
test('一把密钥同时用于三个创作通道和播稿，状态响应中不含密钥',async()=>{
 const restart=fixture(),s=restart();
 assert.equal(s.brief().connected,false);
 const meta=await s.configure({key:fake,save:true});
 assert(!JSON.stringify(meta).includes(fake));
 const routes=s.selection();
 assert.deepEqual([routes.key,routes.image.key,routes.video.key],[fake,fake,fake]);
 const next=restart();await next.restore();
 assert.deepEqual(next.brief(),meta);
 assert.deepEqual(await next.draft('周末到店'),{text:'本周末欢迎到店。'});
 await next.forget();assert.throws(()=>next.selection());
 const after=restart();await after.restore();assert.equal(after.brief().connected,false);
});
test('会话模式不留密钥，缺少图像或视频权限时明确停用',async()=>{
 const restart=fixture();const session=restart();
 await session.configure({key:fake});const fresh=restart();await fresh.restore();
 assert.equal(fresh.brief().connected,false);
 const s=makeShared(async()=>'',async()=>({models:{chat:['gpt-4o'],video:[],image:[]}}));
 await s.configure({key:fake});assert.equal(s.selection().image.route,'off');
 assert.equal(s.selection().video.route,'off');
 await assert.rejects(s.draft(' '.repeat(100)));
});
test('不接受空密钥、未知模型和没有对话能力的账户',async()=>{
 const s=makeShared(async()=>'',async()=>({models:{chat:[],image:[],video:[]}}));
 await assert.rejects(s.configure({key:''}));
 await assert.rejects(s.configure({key:'invalid'}));
 assert.equal(s.brief().connected,false);
});
