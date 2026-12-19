// Viewport coordinates are displayed PDF points, not canvas pixels.
export function sourcePathBounds(bounds,transform){
 const [l,b,r,t]=bounds,[a,b1,c,d,e,f]=transform;
 const points=[[l,b],[l,t],[r,b],[r,t]].map(([x,y])=>[a*x+c*y+e,b1*x+d*y+f]);
 return [Math.min(...points.map(p=>p[0])),Math.min(...points.map(p=>p[1])),Math.max(...points.map(p=>p[0])),Math.max(...points.map(p=>p[1]))];
}
export function nativeDisplacement(transform,x,y){
 const [a,b,c,d]=transform,det=a*d-b*c;
 if(![a,b,c,d,x,y,det].every(Number.isFinite)||!det)throw Error('PDFの座標変換が無効です');
 const round=n=>Math.round(n*1e6)/1e6;
 return {dx:round((d*x-c*y)/det),dy:round((-b*x+a*y)/det)};
}
export function hitSourcePaths(paths,x,y,tolerance){
 return paths.filter(({viewBounds:[l,t,r,b]})=>x>=l-tolerance&&x<=r+tolerance&&y>=t-tolerance&&y<=b+tolerance);
}
