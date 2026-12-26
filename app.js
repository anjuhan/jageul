const $=s=>document.querySelector(s),all=s=>Array.from(document.querySelectorAll(s));
const viewer=$('.viewer'),art=$('#art'),ctx=art.getContext('2d'),speed=$('#speed'),strength=$('#strength'),file=$('#file'),save=$('#save');
let pic,source,frames=[],mode=1,bg='',index=0,original=false,playing=!matchMedia('(prefers-reduced-motion: reduce)').matches,stamp=0,name='',revision=0,timer,queued,w,h;
const jitter=$('#jitter');
let movie=null,reader=null,plan=[],timeBase=0,cache=new Map();
const seek=$('#seek');
function toggleMovie(data){
 movie=data;cache.clear();plan=[];frames=[];index=0;original=false;
 $('#frames').hidden=!!movie;
 $('#timeline').hidden=$('#gifNote').hidden=!movie;
 $('label[for=speed]').textContent=movie?'효과 속도':'재생 속도';
}
function showMovie(){
 if(!movie||!plan.length)return;
 const {src,fx}=plan[index],key=src+':'+(original?'raw':fx);
 if(!cache.has(key)){
  let pixels=solid(movie.images[src],bg);
  if(!original)pixels=warp(pixels,movie.w,movie.h,mode,+strength.value,fx,bg,jitter.checked);
  if(cache.size>=14)cache.delete(cache.keys().next().value);
  cache.set(key,new ImageData(pixels,movie.w,movie.h))
 }
 ctx.putImageData(cache.get(key),0,0);
 seek.value=index;
 seek.style.setProperty('--value',100*index/(plan.length-1)+'%');
 $('#position').textContent=(index+1)+' / '+plan.length;
}
function changePlan(){
 const t=plan[index]?.time||0;
 try{plan=schedule(movie.delays,mode,+speed.value,+strength.value)}
 catch(e){
  notice(e.message);speed.value=1;sliders();plan=schedule(movie.delays,mode,1,+strength.value)
 }
 index=0;while(index+1<plan.length&&plan[index+1].time<=t)index++;
 seek.max=plan.length-1;cache.clear();
 timeBase=performance.now()-plan[index].time*10;
 $('#size').textContent=w+' × '+h+' px · '+(movie.total/100).toFixed(2)+'초 · '+plan.length+' 프레임';
 paint()
}
seek.oninput=()=>{if(!movie)return;index=+seek.value;playing=false;paint()};
async function openGif(blob,key){
 const error=msg=>{
  if(key!==revision)return;
  reader?.terminate();reader=null;
  $('#filename').textContent=name;notice(msg||'GIF를 열지 못했어요. 다른 파일을 골라 주세요.')
 };
 try{
  if(blob.size>256*1024*1024){error('256MB 이하의 GIF를 골라 주세요.');return}
  $('#filename').textContent='GIF 읽는 중…';
  const buffer=await blob.arrayBuffer();
  if(key!==revision)return;
  reader=new Worker('encode.js?v=4');
  reader.onerror=()=>error();
  reader.onmessage=({data})=>{
   if(key!==revision)return;
   reader.terminate();reader=null;
   if(data.error){error(data.error);return}
   if(data.single){loadPicture(blob,true);return}
   data.blob=blob;data.total=data.delays.reduce((a,b)=>a+b,0);
   toggleMovie(data);pic=blob;w=data.width;h=data.height;
   name=blob.name;playing=true;viewer.classList.remove('sample');
   $('#filename').textContent=name;
   setSizes();
   refresh()
  };
  reader.postMessage({preview:true,buffer},[buffer])
 }catch{error()}
}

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
 const data=c.getImageData(0,0,width,height);canvas.width=canvas.height=1;return data
}
function paint(){
 if(!movie&&!frames.length)return;
 const compare=$('#compare');
 compare.setAttribute('aria-pressed',original);compare.querySelector('span').textContent=original?'효과 보기':'원본 보기';
 compare.title=original?'효과 보기':'원본 보기';compare.setAttribute('aria-label',compare.title);
 const active=playing&&(movie||!original);
 icon($('#play'),active?'pause':'play',active?'일시정지':'재생');
 if(movie){showMovie();return}
 ctx.putImageData(original?source:frames[index],0,0);
 thumbs.forEach((c,i)=>c.parentNode.setAttribute('aria-pressed',!original&&index===i))
}
function update(){
 if(!pic)return;
 cancelAnimationFrame(queued);
 if(movie){changePlan();return}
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
 if(movie){art.width=movie.w;art.height=movie.h;update();return}
 const scale=Math.min(1,(document.body.classList.contains('expanded')?1200:740)/Math.max(w,h));
 art.width=Math.max(1,Math.round(w*scale));art.height=Math.max(1,Math.round(h*scale));
 source=pixels(art.width,art.height);update()
}
function run(time){
 if(movie&&playing&&plan.length){
  const t=Math.max(0,time-timeBase)/10%movie.total;
  let next=index;
  if(t<plan[next].time)next=0;
  while(next+1<plan.length&&plan[next+1].time<=t)next++;
  if(index!==next){index=next;showMovie()}
 }
 if(!movie&&playing&&!original&&frames.length&&time-stamp>=1000/speed.value){
  stamp=time-(time-stamp)%(1000/speed.value);thumbs[index].parentNode.setAttribute("aria-pressed",false);index=(index+1)%frames.length;ctx.putImageData(frames[index],0,0);thumbs[index].parentNode.setAttribute("aria-pressed",true)
 }
 requestAnimationFrame(run)
}
requestAnimationFrame(run);
function loadPicture(blob,single=false){
 reader?.terminate();reader=null;
 if(!single&&blob&&(blob.type==='image/gif'||/\.gif$/i.test(blob.name))){
  openGif(blob,++revision);return
 }
 if(blob&&!single&&(!blob.type.startsWith('image/')||blob.type==='image/svg+xml')){notice('PNG, JPG 또는 WebP 이미지를 선택해 주세요.');return}
 const img=new Image(),key=++revision,url=blob?URL.createObjectURL(blob):'tiger.png';
 img.onload=()=>{
  if(blob)URL.revokeObjectURL(url);
  if(key!==revision)return;
  w=img.naturalWidth;h=img.naturalHeight;
  toggleMovie(null);pic=img;name=blob?blob.name:'예시 이미지';index=0;original=false;
  playing=blob?true:!matchMedia('(prefers-reduced-motion: reduce)').matches;
  viewer.classList.toggle('sample',!blob);
  $('#filename').textContent=name;
  setSizes();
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
$('#play').onclick=()=>{if(movie){playing=!playing;timeBase=performance.now()-plan[index].time*10;paint();return}playing=original||!playing;original=false;stamp=performance.now();paint()};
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
strength.oninput=()=>{original=false;sliders();update()};speed.oninput=()=>{sliders();original=false;playing=true;if(movie)update();else paint()};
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
$('#reset').onclick=()=>{speed.value=8;strength.value=40;jitter.checked=false;sliders();index=0;styleMode(1);background('');playing=true;notice('효과 설정을 초기화했어요.')};
$('#help').onclick=()=>$('#how').showModal();
$('#close').onclick=()=>$('#how').close();
$('#demo').onclick=()=>{$('#how').close();loadPicture()};
const resolution=$('#resolution'),cancel=$('#cancel');
function setSizes(){
 resolution.replaceChildren();
 const sizes=[[1,'원본'],[.75,'75%'],[.5,'50%'],[.25,'25%']];
 const longest=Math.max(w,h);
 if(longest>1600)sizes.push([1600/longest,'축소']);
 const seen=new Set();
 for(const [scale,label] of sizes.sort((a,b)=>b[0]-a[0])){
  const x=Math.max(1,Math.round(w*scale)),y=Math.max(1,Math.round(h*scale));
  const id=x+'x'+y;
  if(seen.has(id)||Math.max(x,y)>65535)continue;
  resolution.add(new Option(label+' · '+x+' × '+y+' px',id));seen.add(id)
 }
 if(longest>65535)notice('GIF 한 변의 최대 길이는 65,535px이에요. 저장 크기를 확인해 주세요.')
}
save.onclick=async()=>{
 if(!pic||save.disabled||!resolution.value)return;
 if(reader){notice('움짤을 다 읽은 뒤 저장해 주세요.');return}
 const [width,height]=resolution.value.split('x').map(Number);
 const options={w:width,h:height,mode,bg,jitter:jitter.checked,power:+strength.value,fps:+speed.value};
 const filename=(name==='예시 이미지'?'호랑이':name.replace(/.[^.]+$/,''))+'_'+['살랑살랑','자글자글','부들부들',jitter.checked?'됴잉됴잉_자글자글':'됴잉됴잉'][mode]+'.gif';
 let worker,done=false;
 const title=save.querySelector('span');
 save.disabled=resolution.disabled=true;cancel.hidden=false;title.textContent='저장 준비 중…';
 const finish=()=>{
  done=true;worker?.terminate();save.disabled=resolution.disabled=false;
  title.textContent='GIF 저장하기';cancel.hidden=true;cancel.onclick=null
 };
 cancel.onclick=()=>{finish();notice('저장을 취소했어요.')};
 const fail=()=>{if(!done){finish();notice('저장하지 못했어요. 저장 크기를 줄여 다시 시도해 주세요.')}};
 try{
  worker=new Worker('encode.js?v=4');worker.onerror=fail;
  worker.onmessage=({data})=>{
   if(done)return;
   if(data.error){fail();return}
   if(data.percent!==undefined){title.textContent='GIF 만드는 중 '+data.percent+'%';return}
   const a=document.createElement('a'),url=URL.createObjectURL(data.blob);
   a.href=url;a.download=filename;document.body.append(a);a.click();a.remove();
   setTimeout(()=>URL.revokeObjectURL(url),60000);finish();notice(width+' × '+height+' px GIF를 만들었어요.')
  };
  if(movie){
   const buffer=await movie.blob.arrayBuffer();
   if(!done)worker.postMessage({...options,buffer},[buffer]);return
  }
  const input=pic;
  if(typeof createImageBitmap==='function'&&typeof OffscreenCanvas!=='undefined'){
   try{
    const bitmap=await createImageBitmap(input);
    if(done){bitmap.close();return}
    worker.postMessage({...options,bitmap},[bitmap]);return
   }catch(e){if(input!==pic||done){fail();return}}
  }
  const src=pixels(width,height).data;
  worker.postMessage({...options,src},[src.buffer])
 }catch{fail()}
};
sliders();background("");loadPicture();
