const $=s=>document.querySelector(s),all=s=>Array.from(document.querySelectorAll(s));
const viewer=$('.viewer'),art=$('#art'),ctx=art.getContext('2d'),speed=$('#speed'),strength=$('#strength'),file=$('#file'),save=$('#save');
let pic,source,frames=[],mode=1,bg='',index=0,original=false,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches,stamp=0,name='',revision=0,timer,queued,w,h;
const jitter=$('#jitter');
const thumbs=Array.from({length:9},(_,i)=>{
 const btn=document.createElement('button'),c=document.createElement('canvas');
 btn.setAttribute('aria-label',(i+1)+'번째 프레임');btn.append(c);$('#frames').append(btn);
 btn.onclick=()=>{playing=false;original=false;index=i;paint()};return c
});
function icon(btn,id,title){
 btn.querySelector('use').setAttribute('href','#i-'+id);
 btn.setAttribute('aria-label',title);btn.title=title
}
function notice(msg){clearTimeout(timer);$('#message').textContent=msg;timer=setTimeout(()=>$('#message').textContent='',3400)}
function pixels(width,height){
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const c=canvas.getContext('2d',{willReadFrequently:true});
 if(bg){c.fillStyle=bg;c.fillRect(0,0,width,height)}
 c.imageSmoothingQuality='high';c.drawImage(pic,0,0,width,height);
 return c.getImageData(0,0,width,height)
}
function paint(){
 if(!frames.length)return;
 const compare=$('#compare');
 compare.setAttribute('aria-pressed',original);compare.querySelector('span').textContent=original?'효과 보기':'원본 보기';
 compare.title=original?'효과 보기':'원본 보기';compare.setAttribute('aria-label',compare.title);
 icon($('#play'),playing&&!original?'pause':'play',playing&&!original?'일시정지':'재생');
 ctx.putImageData(original?source:frames[index],0,0);
 thumbs.forEach((c,i)=>c.parentNode.setAttribute('aria-pressed',!original&&index===i))
}
function update(){
 if(!pic)return;
 cancelAnimationFrame(queued);
 queued=requestAnimationFrame(()=>{
  const x=source.width,y=source.height;
  const count=frameCount(mode);
  $('#size').textContent=w+' × '+h+' px  ·  '+count+' 프레임';
  $('#frames').classList.toggle('nine',count===9);
  thumbs.forEach((c,i)=>c.parentNode.hidden=i>=count);
  index%=count;
  frames=thumbs.slice(0,count).map((c,i)=>{
   const data=new ImageData(warp(source.data,x,y,mode,+strength.value,i,bg,jitter.checked),x,y);
   ctx.putImageData(data,0,0);
   c.width=Math.max(1,Math.round(x*120/Math.max(x,y)));c.height=Math.max(1,Math.round(y*120/Math.max(x,y)));
   const t=c.getContext('2d');t.imageSmoothingQuality='high';t.drawImage(art,0,0,c.width,c.height);
   return data
  });paint()
 })
}
function refresh(){
 if(!pic)return;
 const scale=Math.min(1,(document.body.classList.contains('expanded')?1200:740)/Math.max(w,h));
 art.width=Math.max(1,Math.round(w*scale));art.height=Math.max(1,Math.round(h*scale));
 source=pixels(art.width,art.height);update()
}
function run(time){
 if(playing&&!original&&frames.length&&time-stamp>=1000/speed.value){
  stamp=time-(time-stamp)%(1000/speed.value);thumbs[index].parentNode.setAttribute("aria-pressed",false);index=(index+1)%frames.length;ctx.putImageData(frames[index],0,0);thumbs[index].parentNode.setAttribute("aria-pressed",true)
 }
 requestAnimationFrame(run)
}
requestAnimationFrame(run);
function loadPicture(blob){
 if(blob&&(!blob.type.startsWith('image/')||blob.type==='image/svg+xml')){notice('PNG, JPG 또는 WebP 이미지를 선택해 주세요.');return}
 const img=new Image(),key=++revision,url=blob?URL.createObjectURL(blob):'tiger.png';
 img.onload=()=>{
  if(blob)URL.revokeObjectURL(url);
  if(key!==revision)return;
  const scale=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));
  w=Math.max(1,Math.round(img.naturalWidth*scale));h=Math.max(1,Math.round(img.naturalHeight*scale));
  pic=img;name=blob?blob.name:'예시 이미지';index=0;original=false;
  playing=blob?true:!matchMedia('(prefers-reduced-motion: reduce)').matches;
  viewer.classList.toggle('sample',!blob);
  $('#filename').textContent=name;
  if(scale<1)notice('긴 변을 1,600px로 맞췄어요.');
  refresh()
 };
 img.onerror=()=>{if(blob)URL.revokeObjectURL(url);if(key===revision)notice('그림을 읽을 수 없어요. 다른 이미지를 골라 주세요.')};
 img.src=url
}
$('#upload').onclick=()=>file.click();
file.onchange=()=>{if(file.files.length)loadPicture(file.files[0]);file.value=''};
window.addEventListener('paste',e=>{if(e.clipboardData.files.length)loadPicture(e.clipboardData.files[0])});
window.addEventListener('dragover',e=>{e.preventDefault();viewer.classList.add('dropping')});
window.addEventListener('dragleave',e=>{if(!e.relatedTarget)viewer.classList.remove('dropping')});
window.addEventListener('drop',e=>{e.preventDefault();viewer.classList.remove('dropping');if(e.dataTransfer.files.length)loadPicture(e.dataTransfer.files[0])});
$('#play').onclick=()=>{playing=original||!playing;original=false;stamp=performance.now();paint()};
$('#compare').onclick=()=>{original=!original;paint()};
$('#full').onclick=()=>{
 const big=document.body.classList.toggle('expanded');
 icon($('#full'),big?'exit':'full',big?'작게 보기':'크게 보기');
 for(const el of all('header,.config,footer'))el.inert=big;
 refresh()
};
document.addEventListener('keydown',e=>{
 if($('#how').open)return;
 if(e.key==='Escape'&&document.body.classList.contains('expanded'))$('#full').click();
 if(e.code==='Space'&&e.target===document.body){e.preventDefault();$('#play').click()}
});
function sliders(){
 $('#power').textContent=strength.value+'%';$('#rate').textContent=speed.value+' FPS';
 for(const el of [speed,strength])el.style.setProperty('--value',100*(el.value-el.min)/(el.max-el.min)+'%')
}
function styleMode(n){
 mode=n;original=false;
 $('#mix').hidden=n!==3;
 $('label[for=strength]').textContent=n===3?'탄성 강도':'떨림 강도';
 all('[data-mode]').forEach(b=>b.setAttribute('aria-pressed',+b.dataset.mode===mode));update()
}
all('[data-mode]').forEach(b=>b.onclick=()=>styleMode(+b.dataset.mode));
jitter.onchange=()=>{original=false;update()};
strength.oninput=()=>{original=false;sliders();update()};speed.oninput=()=>{sliders();original=false;playing=true;paint()};
function background(color,custom=false){
 bg=color;
 for(const b of all('[data-color]')){
  const selected=!custom&&b.dataset.color===bg;
  b.setAttribute('aria-pressed',selected);
  if(selected)$('#bgName').textContent=b.title
 }
 $('.custom').classList.toggle('active',custom);
 if(custom)$('#bgName').textContent=color.toUpperCase();
 $('.stage').style.background=bg;refresh()
}
all('[data-color]').forEach(b=>{b.style.backgroundColor=b.dataset.color;b.onclick=()=>background(b.dataset.color)});
$('#picker').oninput=e=>background(e.target.value,true);
$('#reset').onclick=()=>{speed.value=8;strength.value=40;jitter.checked=false;sliders();styleMode(1);background('');index=0;playing=true;notice('효과 설정을 초기화했어요.')};
$('#help').onclick=()=>$('#how').showModal();
$('#close').onclick=()=>$('#how').close();
$('#demo').onclick=()=>{$('#how').close();loadPicture()};
save.onclick=()=>{
 if(!pic||save.disabled)return;
 save.disabled=true;const title=save.querySelector('span');title.textContent='GIF 만드는 중…';
 let worker;
 const finish=()=>{worker?.terminate();save.disabled=false;title.textContent='GIF 저장하기'};
 const fail=()=>{finish();notice('저장에 실패했어요. 작은 이미지로 다시 시도해 주세요.')};
 try{
  const count=frameCount(mode);
  const filename=(name==='예시 이미지'?'호랑이':name.replace(/\.[^.]+$/,''))+'_'+['살랑살랑','자글자글','부들부들',jitter.checked?'됴잉됴잉_자글자글':'됴잉됴잉'][mode]+'.gif';
  worker=new Worker('encode.js');worker.onerror=fail;
  worker.onmessage=({data})=>{
   if(data.error){fail();return}
   if(data.progress){title.textContent='GIF 만드는 중 '+data.progress+' / '+count;return}
   const a=document.createElement('a'),url=URL.createObjectURL(data.blob);
   a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),60000);finish();notice('GIF를 만들었어요. 다운로드를 확인해 주세요.')
  };
  const src=pixels(w,h).data;
  worker.postMessage({src,w,h,mode,bg,jitter:jitter.checked,power:+strength.value,fps:+speed.value},[src.buffer])
 }catch{fail()}
};
sliders();background("");loadPicture();
