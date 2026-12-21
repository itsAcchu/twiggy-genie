'use client';
import {useEffect,useRef,useState} from 'react';
import {displayProgress,routePoint,route,Simulation,Point} from './tracking-model';

type Order={order_id:string;status:string;restaurant_name:string;eta_minutes:number;tracking_simulation?:Simulation};
type Connection='connecting'|'live'|'retrying'|'complete';
const statusCopy:Record<string,{title:string;message:string}>={
 PLACED:{title:'Order received',message:'Your order is waiting for restaurant confirmation.'},
 ACCEPTED:{title:'Restaurant confirmed',message:'The restaurant has accepted your order.'},
 PREPARING:{title:'Your food is being prepared',message:'The delivery begins after preparation is complete.'},
 OUT_FOR_DELIVERY:{title:'On the way to you',message:'Watch the simulated rider move toward your delivery location.'},
 DELIVERED:{title:'Delivered!',message:'Your simulated delivery is complete.'},
 CANCELLED:{title:'Order cancelled',message:'The delivery simulation has stopped.'}
};
const W=760,H=340;
function drawMap(ctx:CanvasRenderingContext2D,width:number,height:number,progress:number,zoom:number,status:string){
 const dpr=Math.min(window.devicePixelRatio||1,2);
 ctx.setTransform(dpr,0,0,dpr,0,0);ctx.clearRect(0,0,width,height);
 // An intentionally fictional map, drawn locally: no real coordinates or third-party tiles.
 const scale=Math.min(width/W,height/H)*zoom;
 const rider=routePoint(progress);
 const focus=zoom>1?{x:Math.max(200,Math.min(560,rider.x)),y:Math.max(110,Math.min(230,rider.y))}:{x:W/2,y:H/2};
 ctx.fillStyle='#edf0e9';ctx.fillRect(0,0,width,height);
 ctx.save();ctx.translate(width/2,height/2);ctx.scale(scale,scale);ctx.translate(-focus.x,-focus.y);
 ctx.fillStyle='#e8ece3';ctx.fillRect(-W,-H,W*3,H*3);
 // Blocks/parks and small building footprints.
 const xs=[-40,28,128,248,400,556,661,800],ys=[-35,32,90,142,218,285,380];
 for(let i=0;i<xs.length-1;i++)for(let j=0;j<ys.length-1;j++){
  const x=xs[i]+8,y=ys[j]+8,w=xs[i+1]-xs[i]-16,h=ys[j+1]-ys[j]-16;
  if(w<=0||h<=0)continue;
  const park=(i+j*2)%7===0;
  ctx.fillStyle=park?'#cce1c8':'#e1e5dc';ctx.fillRect(x,y,w,h);
  if(park){ctx.fillStyle='#adcfaa';for(let k=0;k<6;k++){ctx.beginPath();ctx.arc(x+10+(k*19)%(Math.max(15,w-15)),y+10+(k*11)%(Math.max(15,h-14)),4,0,Math.PI*2);ctx.fill()}}
  else{ctx.fillStyle='#d3d9d0';for(let a=x+5;a<x+w-13;a+=23)for(let b=y+5;b<y+h-9;b+=18)ctx.fillRect(a,b,Math.min(13,x+w-a),Math.min(8,y+h-b))}
 }
 const road=(pts:Point[],size=13)=>{ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.lineCap='round';ctx.lineJoin='round';ctx.strokeStyle='#d6dcd2';ctx.lineWidth=size+2;ctx.stroke();ctx.strokeStyle='#fff';ctx.lineWidth=size;ctx.stroke()};
 for(const x of xs)road([{x,y:-60},{x,y:400}],x===248||x===556?18:10);
 for(const y of ys)road([{x:-60,y},{x:820,y}],y===142||y===218?17:10);
 road([{x:28,y:285},{x:128,y:235},{x:248,y:235}],12);
 ctx.fillStyle='#738276';ctx.font='11px Arial';ctx.textAlign='center';
 ctx.fillText('Garden Lane',322,82);ctx.fillText('Market Road',470,135);ctx.fillText('Park Avenue',475,248);ctx.fillText('Lake View Road',610,280);
 // Route casing and a dim completed segment.
 const path=(pts:Point[],color:string,lineWidth:number)=>{ctx.beginPath();pts.forEach((p,i)=>i?ctx.lineTo(p.x,p.y):ctx.moveTo(p.x,p.y));ctx.strokeStyle=color;ctx.lineWidth=lineWidth;ctx.lineJoin='round';ctx.lineCap='round';ctx.stroke()};
 path(route,'#fff',13);path(route,status==='CANCELLED'?'#a3aaa5':'#376d53',8);
 if(progress>0){let remaining=progress*route.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p.x-route[i].x,p.y-route[i].y),0);const done=[route[0]];for(let i=1;i<route.length;i++){const len=Math.hypot(route[i].x-route[i-1].x,route[i].y-route[i-1].y);if(remaining<len){done.push(rider);break}done.push(route[i]);remaining-=len}path(done,'#86b69c',7)}
 const pin=(p:Point,color:string,label:string,symbol:string)=>{
  ctx.shadowColor='#253b3540';ctx.shadowBlur=6;ctx.fillStyle=color;ctx.beginPath();ctx.arc(p.x,p.y,18,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.stroke();
  ctx.fillStyle='#fff';ctx.font='bold 18px Arial';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(symbol,p.x,p.y+1);
  ctx.font='bold 12px Arial';const tw=ctx.measureText(label).width+16;ctx.fillStyle='#fff';ctx.fillRect(p.x-tw/2,p.y+24,tw,22);ctx.fillStyle='#263c30';ctx.fillText(label,p.x,p.y+35);
 };
 pin(route[0],'#d66c3c','Restaurant','R');pin(route[route.length-1],'#254c39','Delivery','⌂');
 if(status==='OUT_FOR_DELIVERY'){
  ctx.fillStyle='#df713d35';ctx.beginPath();ctx.arc(rider.x,rider.y,26,0,Math.PI*2);ctx.fill();
  ctx.shadowColor='#183f4050';ctx.shadowBlur=8;ctx.fillStyle='#df6532';ctx.beginPath();ctx.arc(rider.x,rider.y,17,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;ctx.strokeStyle='#fff';ctx.lineWidth=3;ctx.stroke();
  // Simple two-wheel courier symbol rather than a proprietary marker.
  ctx.strokeStyle='#fff';ctx.lineWidth=2;for(const dx of [-7,7]){ctx.beginPath();ctx.arc(rider.x+dx,rider.y+5,4,0,Math.PI*2);ctx.stroke()}ctx.beginPath();ctx.moveTo(rider.x-7,rider.y+5);ctx.lineTo(rider.x-1,rider.y-3);ctx.lineTo(rider.x+7,rider.y+5);ctx.moveTo(rider.x-1,rider.y-3);ctx.lineTo(rider.x+3,rider.y-6);ctx.stroke();
 }
 ctx.restore();
}
export default function DeliveryMap({order,connection,compact=false}:{order:Order;connection:Connection;compact?:boolean}){
 const canvas=useRef<HTMLCanvasElement>(null),frame=useRef<number|null>(null);
 const [zoom,setZoom]=useState(1),[clock,setClock]=useState({stamp:'',elapsed:0});
 const live=connection==='live',terminal=order.status==='DELIVERED'||order.status==='CANCELLED';
 const simulation=order.tracking_simulation,stamp=simulation?.observed_at??order.order_id,elapsed=clock.stamp===stamp?clock.elapsed:0,progress=displayProgress(order.status,simulation,live,elapsed);
 useEffect(()=>{
  setClock({stamp,elapsed:0});if(!live||terminal)return;
  const now=performance.now(),interval=window.matchMedia('(prefers-reduced-motion: reduce)').matches?1000:100,timer=setInterval(()=>setClock({stamp,elapsed:(performance.now()-now)/1000}),interval);
  return()=>clearInterval(timer);
 },[order.order_id,stamp,live,terminal]);
 useEffect(()=>{setZoom(1)},[order.order_id]);
 useEffect(()=>{
  const el=canvas.current;if(!el)return;
  const render=()=>{const box=el.getBoundingClientRect();if(!box.width||!box.height)return;const dpr=Math.min(window.devicePixelRatio||1,2);const w=Math.round(box.width*dpr),h=Math.round(box.height*dpr);if(el.width!==w||el.height!==h){el.width=w;el.height=h}const ctx=el.getContext('2d');if(ctx)drawMap(ctx,box.width,box.height,progress,zoom,order.status)};
  frame.current=requestAnimationFrame(render);const ob=new ResizeObserver(render);ob.observe(el);
  return()=>{if(frame.current!==null)cancelAnimationFrame(frame.current);ob.disconnect()};
 },[progress,zoom,order.status]);
 const copy=statusCopy[order.status]??{title:order.status,message:''};
 const remaining=Math.max(0,(simulation?.remaining_seconds??0)-(live?Math.min(3,Math.floor(elapsed)):0));
 return <section className={'delivery-map-card'+(compact?' compact':'')}>
  <div className="delivery-map-header"><div><span className="map-kicker">Simulated delivery</span><h3>{copy.title}</h3></div><span className={'map-status '+(live&&!terminal?'map-live':'')}>{terminal?'Final status':live?'● Live':connection==='retrying'?'Reconnecting':'Connecting'}</span></div>
  {!compact&&<p className="map-description">{copy.message}</p>}
  <div className="delivery-map-viewport"><canvas ref={canvas} role="img" aria-label={'Fictional delivery route from restaurant to home. '+copy.title+'. Not GPS tracking.'}/>
   {!compact&&<div className="map-controls"><button aria-label="Zoom in" disabled={zoom>=1.8} onClick={()=>setZoom(z=>Math.min(1.8,z+.25))}>＋</button><button aria-label="Zoom out" disabled={zoom<=1} onClick={()=>setZoom(z=>Math.max(1,z-.25))}>−</button><button aria-label="Reset map view" onClick={()=>setZoom(1)}>⌖</button></div>}
   <span className="map-watermark">Illustrative map · not GPS</span>
  </div>
  <div className="delivery-map-legend"><span><i className="map-dot restaurant-dot"/>Restaurant</span><span><i className="map-dot home-dot"/>Delivery</span>{order.status==='OUT_FOR_DELIVERY'&&<span><i className="map-dot rider-dot"/>Courier</span>}</div>
  {order.status==='OUT_FOR_DELIVERY'&&<div className="delivery-route-progress"><div><span>Route progress</span><b>{Math.floor(progress*100)}%</b></div><progress value={progress} max={1}/></div>}
  {!terminal&&<div className="delivery-map-footer"><div><small>Original ETA</small><strong>{order.eta_minutes} min</strong></div>{simulation&&<div><small>Demo countdown</small><strong>{remaining}s</strong></div>}</div>}
 </section>
}
