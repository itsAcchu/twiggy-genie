// Authoritative simulator timing. Exposed through REST/SSE, not a real GPS feed.
export const deliveryThresholds=[0,15,35,65,100] as const;
export function trackingSimulation(status:string,createdAt:Date,now=new Date()){
 const elapsed=Math.max(0,(now.getTime()-createdAt.getTime())/1000);
 const [,,,pickup,finish]=deliveryThresholds;
 const terminal=status==='DELIVERED'||status==='CANCELLED';
 return {observed_at:now.toISOString(),route_progress:status==='DELIVERED'?1:status==='OUT_FOR_DELIVERY'?Math.min(.99,Math.max(0,(elapsed-pickup)/(finish-pickup))):0,
  remaining_seconds:terminal?0:Math.max(0,Math.ceil(finish-elapsed)),route_duration_seconds:finish-pickup,simulated:true};
}

// Terminal or not-yet-due orders need no write transaction.
export function needsProgress(status:string,createdAt:Date,now=Date.now()){
 const states=['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY'];
 const index=states.indexOf(status);
 return index>=0&&now-createdAt.getTime()>=deliveryThresholds[index+1]*1000;
}
