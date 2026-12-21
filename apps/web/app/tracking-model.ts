export type Point={x:number;y:number};
export const route:Point[]=[{x:128,y:235},{x:248,y:235},{x:248,y:142},{x:400,y:142},{x:400,y:218},{x:556,y:218},{x:556,y:90},{x:661,y:90}];
export function routePoint(progress:number,points=route):Point{
 const lengths=points.slice(1).map((p,i)=>Math.hypot(p.x-points[i].x,p.y-points[i].y));
 let distance=Math.min(1,Math.max(0,Number.isFinite(progress)?progress:0))*lengths.reduce((a,b)=>a+b,0);
 for(let i=0;i<lengths.length;i++){if(distance<=lengths[i]){const t=lengths[i]?distance/lengths[i]:0;return {x:points[i].x+(points[i+1].x-points[i].x)*t,y:points[i].y+(points[i+1].y-points[i].y)*t}}distance-=lengths[i]}
 return points[points.length-1];
}
export type Simulation={observed_at:string;route_progress:number;remaining_seconds:number;route_duration_seconds:number;simulated:boolean};
export function displayProgress(status:string,simulation:Simulation|undefined,live:boolean,elapsedSeconds:number){
 if(status==='DELIVERED')return 1;
 if(status!=='OUT_FOR_DELIVERY')return 0;
 const base=simulation?.route_progress??0;
 return Math.min(.99,Math.max(0,base+(live?Math.min(3,Math.max(0,elapsedSeconds))/(simulation?.route_duration_seconds||35):0)));
}
