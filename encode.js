importScripts('motion.js?v=4','gif.js?v=4');
// A shared adaptive palette avoids color flicker between frames.
function quantize(bands){
 const bins=new Uint32Array(32768),sums=new Float64Array(32768*3);
 for(const src of bands)for(let i=0;i<src.length;i+=4){
  if(src[i+3]<128)continue;
  const k=((src[i]>>3)<<10)|((src[i+1]>>3)<<5)|(src[i+2]>>3);
  bins[k]++;for(let j=0;j<3;j++)sums[k*3+j]+=src[i+j]
 }
 const colors=[];
 bins.forEach((n,k)=>{if(n)colors.push([sums[3*k]/n,sums[3*k+1]/n,sums[3*k+2]/n,n])});
 function box(list){
  const lo=[256,256,256],hi=[0,0,0];let count=0;
  for(const c of list){for(let j=0;j<3;j++){lo[j]=Math.min(lo[j],c[j]);hi[j]=Math.max(hi[j],c[j])}count+=c[3]}
  const range=hi.map((x,i)=>(x-lo[i])*[1,1.12,.93][i]),width=Math.max(...range);
  return {list,count,axis:range.indexOf(width),score:width*Math.pow(count,.32)}
 }
 const boxes=colors.length?[box(colors)]:[];
 while(boxes.length&&boxes.length<255){
  let idx=0;for(let i=1;i<boxes.length;i++)if(boxes[i].score>boxes[idx].score)idx=i;
  const {list,count,axis,score}=boxes[idx];if(score<=0)break;
  list.sort((x,y)=>x[axis]-y[axis]);let sum=0,i=0;
  while(i<list.length-1&&sum<count*.5)sum+=list[i++][3];
  boxes[idx]=box(list.slice(0,i));boxes.push(box(list.slice(i)))
 }
 const pal=new Uint8Array(768),map=new Uint8Array(32768);
 boxes.forEach(({list,count},i)=>{for(let j=0;j<3;j++)pal[(i+1)*3+j]=Math.round(list.reduce((s,c)=>s+c[j]*c[3],0)/count)});
 function indices(data){
  const pixels=new Uint8Array(data.length/4);
  for(let i=0;i<data.length;i+=4){
   if(data[i+3]<128)continue;
   const k=((data[i]>>3)<<10)|((data[i+1]>>3)<<5)|(data[i+2]>>3);
   if(!map[k]){
    let best=Infinity;
    const r=(data[i]&248)+4,g=(data[i+1]&248)+4,b=(data[i+2]&248)+4;
    for(let j=3;j<=boxes.length*3;j+=3){
     const d=(r-pal[j])**2+(g-pal[j+1])**2+(b-pal[j+2])**2;
     if(d<best){best=d;map[k]=j/3}
    }
   }
   pixels[i/4]=map[k]
  }return pixels
 }
 return {pal,indices}
}
function preview(gif){
 if(gif.items.length===1){postMessage({single:true});return}
 const delays=gif.items.map(f=>f.delay);
 schedule(delays,3,1,1);

 const ratio=Math.min(1,600/Math.max(gif.width,gif.height),Math.sqrt(11000000/(delays.length*gif.width*gif.height)));
 const w=Math.max(1,Math.round(gif.width*ratio)),h=Math.max(1,Math.round(gif.height*ratio)),images=[];
 for(const pixels of gifPixels(gif,w,h))images.push(pixels.slice());
 postMessage({images,delays,w,h,width:gif.width,height:gif.height},images.map(x=>x.buffer))
}
// Keep the dictionary across row bands. Emit GIF blocks directly into bounded buffers.
function compress(bands,palette,parts){
 const table=new Map();
 let width=9,next=258,bits=0,buffer=0,prefix=-1;
 let out=new Uint8Array(256*1024),pos=1,header=0;
 function flush(){
  parts.push(new Blob([out.subarray(0,pos)]));
  pos=1;header=0
 }
 function emit(n){
  buffer|=n<<bits;bits+=width;
  while(bits>=8){
   out[pos++]=buffer&255;buffer>>>=8;bits-=8;
   if(pos-header===256){
    out[header]=255;
    if(pos===out.length)flush();else header=pos++
   }
  }
  if(next===(1<<width)&&width<12)width++
 }
 emit(256);
 for(const band of bands){
  const data=palette.indices(band);
  for(let i=0;i<data.length;i++){
   const value=data[i];
   if(prefix<0){prefix=value;continue}
   const key=prefix*256+value,found=table.get(key);
   if(found!==undefined){prefix=found;continue}
   emit(prefix);
   if(next<4096)table.set(key,next++);
   else{emit(256);table.clear();next=258;width=9}
   prefix=value
  }
 }
 emit(prefix);emit(257);
 if(bits)out[pos++]=buffer&255;
 out[header]=pos-header-1;
 if(out[header]){flush();parts.push(Uint8Array.of(0))}
 else flush()
}
// Read narrow strips from the original bitmap, avoiding a full-size canvas.
function bitmapSource(bitmap,w,h,bg){
 const canvas=new OffscreenCanvas(w,1);
 const ctx=canvas.getContext('2d',{willReadFrequently:true});
 if(!ctx)throw Error('이 기기에서는 저장 크기를 조금 줄여 주세요.');
 return (start,end)=>{
  const rows=end-start;
  if(canvas.height<rows)canvas.height=rows;
  if(bg){ctx.fillStyle=bg;ctx.fillRect(0,0,w,rows)}
  else ctx.clearRect(0,0,w,rows);
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(bitmap,0,-start,w,h);
  return ctx.getImageData(0,0,w,rows).data
 }
}
function encode({src,bitmap,buffer,w,h,mode,power,fps,bg,jitter}){
 const parts=[],le=n=>[n&255,n>>8],add=(...bytes)=>parts.push(Uint8Array.from(bytes));
 const gif=buffer?readGIF(buffer):null;
 const plan=gif?schedule(gif.items.map(f=>f.delay),mode,fps,power):
  Array.from({length:frameCount(mode)},(_,f)=>({src:0,fx:f,delay:Math.round(100*(f+1)/fps)-Math.round(100*f/fps)}));
 const iter=gif&&gifPixels(gif,w,h);
 const rows=Math.max(1,Math.floor(524288/w));
 let read=bitmap?bitmapSource(bitmap,w,h,bg):null;
 let last=-1,palette,progress=-1;
 function* strips(fx,frame){
  for(let y=0;y<h;y+=rows){
   const end=Math.min(h,y+rows);
   yield fx<0?read(y,end):warp(read,w,h,mode,power,fx,bg,jitter,y,end);
   if(frame>=0){
    const percent=Math.floor(100*(frame+end/h)/plan.length);
    if(percent!==progress){progress=percent;postMessage({percent})}
   }
  }
 }
 parts.push('GIF89a');add(...le(w),...le(h),240,0,0,0,0,0,255,255,255);
 add(33,255,11);parts.push('NETSCAPE2.0');add(3,1,0,0,0);
 for(let k=0;k<plan.length;k++){
  const {src:i,fx,delay}=plan[k];
  if(i!==last){
   if(iter)src=iter.next().value;
   if(!bitmap)read=(a,b)=>solid(src.subarray(a*w*4,b*w*4),gif?bg:'');
   palette=quantize(strips(mode===3&&bg?fx:-1,-1));last=i
  }
  add(33,249,4,9,...le(delay),0,0,44,0,0,0,0,...le(w),...le(h),135);
  parts.push(palette.pal);add(8);
  compress(strips(fx,k),palette,parts)
 }
 add(59);return new Blob(parts,{type:'image/gif'})
}
self.onmessage=({data})=>{
 try{
  if(data.preview){preview(readGIF(data.buffer));return}
  postMessage({blob:encode(data)})
 }catch(e){postMessage({error:e.message})}
 finally{data.bitmap?.close()}
}
