importScripts('motion.js');
// A shared adaptive palette avoids color flicker between frames.
function quantize(src){
 const bins=new Uint32Array(32768),sums=new Float64Array(32768*3);
 for(let i=0;i<src.length;i+=4){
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
function lzw(data){
 const table=new Map(),out=new Uint8Array(data.length*2+20);
 let pos=0,width=9,next=258,bits=0,buffer=0;
 function emit(n){
  buffer|=n<<bits;bits+=width;
  while(bits>=8){out[pos++]=buffer&255;buffer>>>=8;bits-=8}
  if(next===(1<<width)&&width<12)width++
 }
 emit(256);let prefix=data[0];
 for(let i=1;i<data.length;i++){
  const value=data[i],key=prefix*256+value,found=table.get(key);
  if(found!==undefined){prefix=found;continue}
  emit(prefix);
  if(next<4096)table.set(key,next++);
  else{emit(256);table.clear();next=258;width=9}
  prefix=value;
 }
 emit(prefix);emit(257);if(bits)out[pos++]=buffer&255;
 return out.subarray(0,pos)
}
function encode({src,w,h,mode,power,fps,bg,jitter}){
 const parts=[],le=n=>[n&255,n>>8],add=(...bytes)=>parts.push(Uint8Array.from(bytes));
 const first=warp(src,w,h,mode,power,0,bg,jitter);
 const {pal,indices}=quantize(mode===3&&bg?first:src);
 parts.push('GIF89a');add(...le(w),...le(h),247,0,0);parts.push(pal);
 add(33,255,11);parts.push('NETSCAPE2.0');add(3,1,0,0,0);
 for(let f=0;f<frameCount(mode);f++){
  const delay=Math.round(100*(f+1)/fps)-Math.round(100*f/fps);
  add(33,249,4,9,...le(delay),0,0,44,0,0,0,0,...le(w),...le(h),0,8);
  const bytes=lzw(indices(f===0?first:warp(src,w,h,mode,power,f,bg,jitter)));
  const chunks=new Uint8Array(bytes.length+Math.ceil(bytes.length/255)+1);
  let at=0;for(let i=0;i<bytes.length;i+=255){const chunk=bytes.subarray(i,i+255);chunks[at++]=chunk.length;chunks.set(chunk,at);at+=chunk.length}
  parts.push(chunks);postMessage({progress:f+1})
 }
 add(59);return new Blob(parts,{type:'image/gif'})
}
self.onmessage=({data})=>{try{postMessage({blob:encode(data)})}catch(e){postMessage({error:e.message})}};
