// GIF89a, delays in hundredths of a second. Keep compressed rectangles until needed.
function readGIF(buffer){
 const a=new Uint8Array(buffer);let p=0;
 function check(ok){if(!ok)throw Error('GIF 파일을 읽을 수 없어요.')}
 function take(n){check(n>=0&&p+n<=a.length);p+=n;return a.subarray(p-n,p)}
 const byte=()=>take(1)[0],word=()=>byte()+(byte()<<8);
 const palette=b=>(b&128)?take(6<<(b&7)):null;
 function blocks(){
  const list=[];let length=0;
  for(let n=byte();n;n=byte()){list.push(take(n));length+=n}
  const out=new Uint8Array(length);let at=0;
  for(const part of list){out.set(part,at);at+=part.length}return out
 }
 check(/^GIF8[79]a$/.test(String.fromCharCode(...take(6))));
 const width=word(),height=word(),flags=byte(),background=byte();byte();
 check(width&&height);
 if(width*height>64000000)throw Error('GIF 해상도가 너무 커요. 크기를 줄여 주세요.');
 const global=palette(flags),items=[];let gce={},pixels=0;
 while(p<a.length){
  const type=byte();if(type===59)break;
  if(type===0)continue;
  if(type===33){
   const label=byte();
   if(label===249){
    check(byte()===4);const b=byte(),delay=word(),index=byte();check(byte()===0);
    gce={dispose:(b>>2)&7,delay:delay||10,clear:b&1?index:-1}
   }else blocks();
   continue
  }
  check(type===44);
  const x=word(),y=word(),w=word(),h=word(),bits=byte(),colors=palette(bits)||global,min=byte();
  check(w&&h&&colors&&min>=1&&min<=8&&w*h<=64000000);
  pixels+=w*h;
  if(items.length>=1200||pixels>600000000)throw Error('GIF가 너무 길어요. 길이나 해상도를 줄여 주세요.');
  items.push({x,y,w,h,colors,min,data:blocks(),interlace:bits&64,dispose:0,delay:10,clear:-1,...gce});
  gce={}
 }
 check(items.length);
 return {width,height,items,background,global}
}
function unpack({data,min,w,h}){
 const clear=1<<min,end=clear+1,out=new Uint8Array(w*h);
 const prefix=new Uint16Array(4096),suffix=new Uint8Array(4096),stack=new Uint8Array(4097);
 let size=min+1,next=end+1,previous=-1,first=0,bits=0,bitCount=0,at=0,pos=0;
 const fail=()=>{throw Error('손상된 GIF 프레임이에요.')};
 while(pos<out.length){
  while(bitCount<size){if(at>=data.length)fail();bits|=data[at++]<<bitCount;bitCount+=8}
  const code=bits&((1<<size)-1);bits>>>=size;bitCount-=size;
  if(code===clear){size=min+1;next=end+1;previous=-1;continue}
  if(code===end)break;
  if(code>next||previous<0&&code>=clear)fail();
  let c=code,n=0;
  if(c===next){stack[n++]=first;c=previous}
  while(c>=clear){if(n>=4096||c>=next)fail();stack[n++]=suffix[c];c=prefix[c]}
  first=c;stack[n++]=c;
  while(n&&pos<out.length)out[pos++]=stack[--n];
  if(previous>=0&&next<4096){
   prefix[next]=previous;suffix[next++]=first;
   if(next===(1<<size)&&size<12)size++
  }
  previous=code
 }
 if(pos!==out.length)fail();
 return out
}
// Compose partial frames before effects. Disposal 3 restores the canvas before that frame.
function* composite(gif){
 const {width:W,height:H,items,background,global}=gif;
 const screen=new Uint8ClampedArray(W*H*4);
 function clearRegion(x,y,w,h,transparent){
  const k=3*background;
  const rgba=transparent||!global||k>=global.length?[0,0,0,0]:[global[k],global[k+1],global[k+2],255];
  const row=new Uint32Array(screen.buffer),color=new Uint32Array(new Uint8Array(rgba).buffer)[0];
  for(let j=y;j<Math.min(y+h,H);j++)row.fill(color,j*W+Math.min(x,W),j*W+Math.min(x+w,W))
 }
 if(items[0].clear<0)clearRegion(0,0,W,H,false);
 for(const f of items){
  const {w,h,x,y,colors}=f,save=f.dispose===3?screen.slice():null,indices=unpack(f);
  let offset=0;
  for(const [start,step] of f.interlace?[[0,8],[4,8],[2,4],[1,2]]:[[0,1]]){
   for(let j=start;j<h;j+=step,offset+=w){
    if(y+j>=H)continue;
    for(let i=0;i<w&&x+i<W;i++){
     const c=indices[offset+i];if(c===f.clear)continue;
     const o=((y+j)*W+x+i)*4;
     screen[o]=colors[c*3];screen[o+1]=colors[c*3+1];screen[o+2]=colors[c*3+2];screen[o+3]=255
    }
   }
  }
  yield screen;
  if(f.dispose===2)clearRegion(x,y,w,h,f.clear>=0||items[0].clear>=0);
  if(save)screen.set(save)
 }
}
function* gifPixels(gif,w,h){
 const W=gif.width,H=gif.height;
 let input,output;
 if(W*H<=8000000&&(w!==W||h!==H)&&typeof OffscreenCanvas!=='undefined'){
  input=new OffscreenCanvas(W,H).getContext('2d');
  output=new OffscreenCanvas(w,h).getContext('2d',{willReadFrequently:true});
  output.imageSmoothingQuality='high'
 }
 for(const src of composite(gif)){
  if(w===W&&h===H){yield src;continue}
  if(input){
   input.putImageData(new ImageData(src,W,H),0,0);
   output.clearRect(0,0,w,h);output.drawImage(input.canvas,0,0,w,h);
   yield output.getImageData(0,0,w,h).data
  }else{
   const out=new Uint8ClampedArray(w*h*4),dst=new Uint32Array(out.buffer),raw=new Uint32Array(src.buffer);
   for(let y=0;y<h;y++)for(let x=0;x<w;x++)dst[y*w+x]=raw[Math.floor((y+.5)*H/h)*W+Math.floor((x+.5)*W/w)];
   yield out
  }
 }
}
function solid(src,bg){
 if(!bg)return src;
 const color=parseInt(bg.slice(1),16),out=src.slice();
 for(let p=0;p<src.length;p+=4){
  if(src[p+3]===255)continue;
  const a=src[p+3]/255;
  for(let j=0;j<3;j++)out[p+j]=src[p+j]*a+((color>>(16-8*j))&255)*(1-a);
  out[p+3]=255
 }
 return out
}
// Retain all input boundaries. Split held cels at effect ticks, avoiding sub-20ms output frames.
function schedule(delays,mode,fps,power){
 const total=delays.reduce((s,v)=>s+v,0),steps=frameCount(mode);
 const ticks=mode===3?steps*Math.max(1,Math.round(total*fps/(100*steps))):Math.max(2,Math.round(total*fps/100));
 const plan=[];let start=0;
 for(let i=0;i<delays.length;i++){
  const end=start+delays[i];let t=start;
  while(t<end){
   let tick=Math.floor((t+.5)*ticks/total);
   if(Math.round((tick+1)*total/ticks)-t<2&&tick+1<ticks)tick++;
   let stop=power?Math.min(end,Math.round((tick+1)*total/ticks)):end;
   if(stop-t<2||end-stop<2)stop=end;
   plan.push({src:i,fx:tick%steps,delay:stop-t,time:t});
   if(plan.length>2400)throw Error('프레임이 너무 많아요. 효과 속도를 낮추거나 GIF를 짧게 잘라 주세요.');
   t=stop
  }
  start=end
 }
 return plan
}
