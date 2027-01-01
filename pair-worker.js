importScripts('encode.js?v=4');
// Merge corresponding fully composited GIF frames, without applying motion effects.
self.onmessage=({data})=>{
 try{
  const [a,b]=data.buffers.map(readGIF);
  const n=a.items.length;
  if(n!==b.items.length)throw Error('두 GIF의 프레임 수가 달라요. 같은 프레임 수로 내보낸 뒤 다시 시도해 주세요.');
  const gap=Math.max(0,Math.min(500,Math.round(Number(data.gap)||0)));
  const w=a.width+b.width+gap,h=Math.max(a.height,b.height);
  if(w>65535||h>65535||w*h>64000000||w*h*n>450000000)throw Error('합본 크기가 너무 커요. 원본 GIF 크기를 줄여 주세요.');
  const delays=a.items.map(v=>v.delay),same=delays.every((v,i)=>v===b.items[i].delay);
  const timing=same?delays:delays.map((_,i)=>Math.round(100*(i+1)/12)-Math.round(100*i/12));
  const ai=composite(a),bi=composite(b);
  const parts=[],le=x=>[x&255,x>>8],add=(...bytes)=>parts.push(Uint8Array.from(bytes));
  parts.push('GIF89a');add(...le(w),...le(h),240,0,0,0,0,0,255,255,255);
  add(33,255,11);parts.push('NETSCAPE2.0');add(3,1,0,0,0);
  const ay=Math.floor((h-a.height)/2),by=Math.floor((h-b.height)/2);
  const rows=Math.max(1,Math.floor(524288/w));
  for(let i=0;i<n;i++){
   const left=ai.next().value,right=bi.next().value;
   function* strips(){
    for(let y=0;y<h;y+=rows){
     const end=Math.min(h,y+rows),out=new Uint8ClampedArray((end-y)*w*4);
     for(let j=y;j<end;j++){
      const offset=(j-y)*w*4;
      if(j>=ay&&j<ay+a.height)out.set(left.subarray((j-ay)*a.width*4,(j-ay+1)*a.width*4),offset);
      if(j>=by&&j<by+b.height)out.set(right.subarray((j-by)*b.width*4,(j-by+1)*b.width*4),offset+(a.width+gap)*4);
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
  postMessage({blob:new Blob(parts,{type:'image/gif'}),w,h,n,same,duration:timing.reduce((x,y)=>x+y,0)/100});
 }catch(e){postMessage({error:e.message||'GIF를 합치지 못했어요.'})}
};
