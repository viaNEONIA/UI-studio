// All dimensions are canvas CSS pixels except PDF pageWidth/pageHeight (PDF points).
export function planPDFRegion(meta, background, bounds, pixelRatio=1, limits={}) {
 const {pageWidth:pw,pageHeight:ph}=meta, b=background;
 if([pw,ph,b.w,b.h,bounds.width,bounds.height,pixelRatio].some(n=>!Number.isFinite(n)||n<=0)||[b.x,b.y,bounds.x,bounds.y].some(n=>!Number.isFinite(n)))return null;
 const fit=Math.min(b.w/pw,b.h/ph),fullWidth=pw*fit,fullHeight=ph*fit;
 const pageX=b.x+(b.w-fullWidth)/2,pageY=b.y+(b.h-fullHeight)/2;
 const left=Math.max(pageX,bounds.x),top=Math.max(pageY,bounds.y),right=Math.min(pageX+fullWidth,bounds.x+bounds.width),bottom=Math.min(pageY+fullHeight,bounds.y+bounds.height);
 if(![left,top,right,bottom,fit].every(Number.isFinite)||fit<=0||right<=left||bottom<=top)return null;
 const width=right-left,height=bottom-top,maxEdge=Math.floor(limits.maxEdge??8192),maxPixels=Math.floor(limits.maxPixels??8388608);
 if(![width,height,maxEdge,maxPixels].every(Number.isFinite)||maxEdge<1||maxPixels<1)return null;
 let ratio=Math.min(pixelRatio,maxEdge/width,maxEdge/height,Math.sqrt(maxPixels/width/height));
 if(!Number.isFinite(ratio)||ratio<=0)return null;
 const dimensions=r=>[Math.max(1,Math.ceil(width*r)),Math.max(1,Math.ceil(height*r))];
 const fits=([w,h])=>w<=maxEdge&&h<=maxEdge&&w*h<=maxPixels;
 // The continuous area bound alone is insufficient: integer canvas dimensions
 // are rounded up, so a single proportional correction can still exceed the cap.
 // Find the largest safe uniform scale without clipping or changing the aspect.
 if(!fits(dimensions(ratio))){
  let low=0,high=ratio;
  for(let i=0;i<40;i++){const mid=(low+high)/2;if(fits(dimensions(mid)))low=mid;else high=mid}
  ratio=low;
  if(ratio<=0)return null;
 }
 const [pixelWidth,pixelHeight]=dimensions(ratio);
 return {left,top,width,height,fullWidth,fullHeight,cropX:left-pageX,cropY:top-pageY,pixelRatio:ratio,pixelWidth,pixelHeight,scale:fit*ratio,limited:ratio<pixelRatio*.999};
}
