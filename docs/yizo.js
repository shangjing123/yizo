const $=s=>document.querySelector(s);
const bg=$('#reel'),video=$('#viewer video'),viewer=$('#viewer');
for(let i=0;i<28;i++){
 const bar=document.createElement('i');
 bar.style.height=5+Math.round(21*Math.abs(Math.sin(i*.53)*Math.cos(i*.22+1.7)))+'px';
 $('#wave').append(bar);
}
const toggle=()=>{
 $('#pause').textContent=bg.paused?'▷':'Ⅱ';
 $('#pause').setAttribute('aria-label',bg.paused?'播放静音预览':'暂停静音预览');
};
bg.addEventListener('pause',toggle);
bg.addEventListener('play',toggle);
if(!matchMedia('(prefers-reduced-motion: reduce)').matches)bg.play().catch(toggle);
else toggle();
$('#pause').onclick=()=>bg.paused?bg.play().catch(toggle):bg.pause();
let resume;
$('#watch').onclick=()=>{
 resume=!bg.paused;bg.pause();viewer.showModal();
 video.currentTime=0;video.play().catch(()=>{});
};
viewer.onclose=()=>{video.pause();if(resume)bg.play().catch(toggle)};
$('#close').onclick=()=>viewer.close();
viewer.onclick=e=>{if(e.target===viewer)viewer.close()};
const items=[
 ['studio','映作首页','在本机连接一次 API Key。可用模型会按对话、图片和视频分别显示。'],
 ['create','映作内容创作','导入 TXT 或粘贴稿件，估算时长。将稿件送到导播台，也可带回创作页编辑。'],
 ['live','映作数字人试播','选择商品场景，设置价格、图片和配乐。播报途中可插入助播录音，结束后导出介入记录。']
];
const tabs=[...document.querySelectorAll('.tabs button')];
for(const [i,b] of tabs.entries()) b.onclick=()=>{
 const [image,alt,caption]=items[i];
 $('#preview').src='assets/'+image+'.png';$('#preview').alt=alt;
 $('#desc').textContent=caption;$('#index').textContent='0'+(i+1)+'　/　03';
 for(const t of tabs)t.setAttribute('aria-pressed',String(b===t));
};
