importScripts('encode.js?v=4');
// Compose corresponding frames in order, with no extra motion effect.
self.onmessage=({data})=>{
 try{
  if(!Array.isArray(data.buffers)||data.buffers.length<2||data.buffers.length>20)throw Error('GIF를 2~20장 선택해 주세요.');
  const gifs=data.buffers.map(readGIF),n=gifs[0].items.length;
  if(gifs.some(g=>g.items.length!==n))throw Error('GIF의 프레임 수가 달라요. 모두 같은 프레임 수로 내보내 주세요.');
  const gap=Math.max(0,Math.min(500,Math.round(Number(data.gap)||0)));
  const cols=Math.max(1,Math.min(gifs.length,Math.round(Number(data.cols)||gifs.length)));
  const groups=[];
  for(let i=0;i<gifs.length;i+=cols){
   const items=gifs.slice(i,i+cols);
   groups.push({items,start:i,w:items.reduce((s,g)=>s+g.width,0)+gap*(items.length-1),h:Math.max(...items.map(g=>g.height))});
  }
  const w=Math.max(...groups.map(g=>g.w)),h=groups.reduce((s,g)=>s+g.h,0)+gap*(groups.length-1);
  if(w>65535||h>65535||w*h>64000000||w*h*n>450000000)throw Error('합본 크기가 너무 커요. 줄당 인원을 조절하거나 원본 GIF 크기를 줄여 주세요.');
  const delays=gifs[0].items.map(v=>v.delay),same=gifs.every(g=>delays.every((v,i)=>v===g.items[i].delay));
  const timing=same?delays:delays.map((_,i)=>Math.round(100*(i+1)/12)-Math.round(100*i/12));
  const layout=[];let top=0;
  for(const row of groups){
   let x=Math.floor((w-row.w)/2);
   row.items.forEach((g,j)=>{layout.push({idx:row.start+j,x,y:top+Math.floor((row.h-g.height)/2),w:g.width,h:g.height});x+=g.width+gap});
   top+=row.h+gap;
  }
  const iter=gifs.map(g=>composite(g)),parts=[],le=x=>[x&255,x>>8],add=(...bytes)=>parts.push(Uint8Array.from(bytes));
  parts.push('GIF89a');add(...le(w),...le(h),240,0,0,0,0,0,255,255,255);
  add(33,255,11);parts.push('NETSCAPE2.0');add(3,1,0,0,0);
  const rows=Math.max(1,Math.floor(524288/w));
  for(let i=0;i<n;i++){
   const pixels=iter.map(it=>it.next().value);
   function* strips(){
    for(let y=0;y<h;y+=rows){
     const end=Math.min(h,y+rows),out=new Uint8ClampedArray((end-y)*w*4);
     for(const rect of layout){
      const src=pixels[rect.idx];
      for(let j=Math.max(y,rect.y);j<Math.min(end,rect.y+rect.h);j++){
       const offset=(j-y)*w*4+rect.x*4,at=(j-rect.y)*rect.w*4;
       out.set(src.subarray(at,at+rect.w*4),offset);
      }
     }
     yield out;
    }
   }
   const palette=quantize(strips());
   add(33,249,4,9,...le(timing[i]),0,0,44,0,0,0,0,...le(w),...le(h),135);
   parts.push(palette.pal);add(8);compress(strips(),palette,parts);
   postMessage({percent:Math.round(100*(i+1)/n)});
  }
  add(59);
  postMessage({blob:new Blob(parts,{type:'image/gif'}),w,h,n,same,count:gifs.length,duration:timing.reduce((x,y)=>x+y,0)/100});
 }catch(e){postMessage({error:e.message||'GIF를 합치지 못했어요.'})}
};
