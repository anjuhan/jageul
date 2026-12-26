// Displace pixels on two seeded noise grids. The same coordinates are used in export and preview.
function warp(src,w,h,mode,power,f,bg="",jitter=false,start=0,end=h){
 if(!power)return typeof src==='function'?src(start,end):src.subarray(start*w*4,end*w*4);
 if(mode===3)return bounce(src,w,h,power,f,bg,jitter,start,end);
 const scale=Math.max(w,h)/640;
 let seed=(19397+f*7311)|0;
 const random=()=>{seed^=seed<<13;seed^=seed>>>17;seed^=seed<<5;return (seed>>>0)/2147483648-1};
 function grid(size){
  const step=Math.max(1,size*scale),cols=Math.ceil(w/step)+2;
  const field=Float32Array.from({length:cols*(Math.ceil(h/step)+2)*2},random);
  const xx=new Int32Array(w),t=new Float32Array(w);
  for(let x=0;x<w;x++){const z=x/step,i=Math.floor(z),a=z-i;xx[x]=i*2;t[x]=a*a*(3-2*a)}
  return (y,row,amount)=>{
   const v=y/step,j=Math.floor(v),b=v-j,dy=b*b*(3-2*b),top=j*2*cols;
   for(let x=0;x<w;x++){
    const p=top+xx[x],q=p+2*cols,d=t[x];
    for(let k=0;k<2;k++){
     const a=field[p+k]*(1-d)+field[p+2+k]*d;
     const b=field[q+k]*(1-d)+field[q+2+k]*d;
     row[2*x+k]+=amount*(a+(b-a)*dy)
    }
   }
  }
 }
 const coarse=grid(mode===1?23:74),fine=grid(mode===1?6:35),row=new Float32Array(w*2);
 const out=new Uint8ClampedArray((end-start)*w*4);
 const a=power/40*scale,phase=2*Math.PI*f/6;
 const shakes=[[1,-.35],[-.85,.42],[.68,.85],[-1,-.62],[.74,-.8],[-.6,.2]];
 // Include every sample touched by displacement and bilinear interpolation.
 let origin=0;
 if(typeof src==='function'){
  const pad=Math.ceil(a*6)+2;
  origin=Math.max(0,start-pad);
  src=src(origin,Math.min(h,end+pad))
 }
 const last=w*4;
 for(let y=start;y<end;y++){
  row.fill(0);
  if(mode===1){coarse(y,row,a*2.35);fine(y,row,a*1.15)}
  else if(mode===0){const sx=Math.sin(y/(110*scale)+phase)*4.8*a;for(let x=0;x<w;x++){row[2*x]=sx;row[2*x+1]=Math.cos(x/(104*scale)+phase)*3.2*a}}
  else{coarse(y,row,a*1.8);for(let x=0;x<w;x++){row[2*x]+=shakes[f][0]*a*5;row[2*x+1]+=shakes[f][1]*a*3.8}}
  for(let x=0;x<w;x++){
   const u=Math.max(0,Math.min(w-1,x+row[2*x])),v=Math.max(0,Math.min(h-1,y+row[2*x+1]));
   const i=u|0,j=v|0,dx=u-i,dy=v-j;
   const p=((j-origin)*w+i)*4,q=p+(i+1<w?4:0),r=p+(j+1<h?last:0),s=r+q-p,o=((y-start)*w+x)*4;
   const A=(1-dx)*(1-dy)*src[p+3],B=dx*(1-dy)*src[q+3],C=(1-dx)*dy*src[r+3],D=dx*dy*src[s+3],alpha=A+B+C+D;
   if(alpha<.5)continue;
   out[o+3]=alpha;
   for(let k=0;k<3;k++)out[o+k]=(src[p+k]*A+src[q+k]*B+src[r+k]*C+src[s+k]*D)/alpha;
  }
 }
 return out
}

// Rest, anticipation, takeoff, flight, landing and recoil. Keep the feet anchored during compression.
const springKeys=[
 [0,0,0],[.115,-.156,0],[-.077,.124,.016],[-.033,.052,.128],
 [.03,-.031,.182],[.027,-.028,.147],[-.064,.103,.044],[.089,-.12,0],[-.02,.029,0]
];
function frameCount(mode){return mode===3?springKeys.length:6}
function bounce(src,w,h,power,f,bg,jitter,start,end){
 const k=power/40, [wide,tall,lift]=springKeys[f];
 const fit=1/(1+.195*k);
 const sx=fit*(1+k*wide),sy=fit*(1+k*tall);
 const left=(w-w*sx)/2,top=h*fit*k*(.187-lift-tall);
 const out=new Uint8ClampedArray((end-start)*w*4);
 if(bg){
  const color=parseInt(bg.slice(1),16);
  const base=new Uint8ClampedArray([color>>16,(color>>8)&255,color&255,255]);
  new Uint32Array(out.buffer).fill(new Uint32Array(base.buffer)[0])
 }
 const low=Math.max(0,Math.floor((start+.5-top)/sy-.5));
 const high=Math.min(h,Math.ceil((end-.5-top)/sy-.5)+2);
 if(high<=low)return out;
 let origin=0;
 if(jitter){origin=low;src=warp(src,w,h,1,Math.min(60,power*.8),f,'',false,low,high)}
 else if(typeof src==='function'){origin=low;src=src(low,high)}
 for(let y=start;y<end;y++){
  const v=(y+.5-top)/sy-.5;
  if(v<-.5||v>=h-.5)continue;
  const j=Math.max(0,Math.floor(v)),dy=Math.max(0,v-j);
  for(let x=0;x<w;x++){
   const u=(x+.5-left)/sx-.5;
   if(u<-.5||u>=w-.5)continue;
   const i=Math.max(0,Math.floor(u)),dx=Math.max(0,u-i);
   const p=((j-origin)*w+i)*4,q=p+(i+1<w?4:0),r=p+(j+1<h?w*4:0),s=r+q-p,o=((y-start)*w+x)*4;
   const A=(1-dx)*(1-dy)*src[p+3],B=dx*(1-dy)*src[q+3],C=(1-dx)*dy*src[r+3],D=dx*dy*src[s+3],alpha=A+B+C+D;
   if(alpha<.5)continue;
   out[o+3]=alpha;
   for(let c=0;c<3;c++)out[o+c]=(src[p+c]*A+src[q+c]*B+src[r+c]*C+src[s+c]*D)/alpha
  }
 }
 return out
}
