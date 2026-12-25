import {guardKinds,type GuardKind,type Observation,type TurnObservation} from '../../../packages/guide/intelligence-dashboard';
const tools=new Set(['search_restaurants','get_menu','get_user_profile','add_to_cart','view_cart','update_cart','replace_cart_item','remove_from_cart','preview_order','place_order','track_order','cancel_order','plan_meal','add_meal_to_cart']);
const codes:Record<string,GuardKind>={ALLERGEN_CONFLICT:'allergy',DIET_CONFLICT:'diet',BUDGET_EXCEEDED:'budget',INVALID_CONFIRMATION:'confirmation',HIGH_VALUE_APPROVAL_REQUIRED:'confirmation',RESTAURANT_CLOSED:'closed',ETA_EXCEEDED:'eta'};
export const guardForError=(data:unknown):GuardKind|undefined=>{
 // MCP errors have a structured, server-issued code in text content.
 // Never persist the message, arguments, IDs, or arbitrary model text.
 if(!Array.isArray(data))return undefined;
 for(const block of data){if(block?.type!=='text'||typeof block.text!=='string')continue;try{const parsed=JSON.parse(block.text);if(typeof parsed.code==='string'&&Object.hasOwn(codes,parsed.code))return codes[parsed.code]}catch{}}
 return undefined;
};
export function turnRecorder(start:number,clock=Date.now){
 const observation:TurnObservation={rejections:{},events:[]};
 const push=(kind:Observation['kind'],label?:string,success?:boolean)=>{if(observation.events.length<80)observation.events.push({kind,ms:Math.max(0,clock()-start),...(label?{label}:{}),...(success!==undefined?{success}:{})})};
 push('received');
 return {observation,route:(name:string)=>push('route',name),refusal:(kind:GuardKind)=>{if(guardKinds.includes(kind))observation.refusal=kind},event:(event:string,data:any)=>{
  if(event==='tool_start'||event==='tool_end'){
   if(!tools.has(data?.name))return;
   push(event,data.name,event==='tool_end'?data.success===true:undefined);
   if(event==='tool_end'&&data.success!==true){const kind=guardForError(data.result);if(kind)observation.rejections[kind]=(observation.rejections[kind]??0)+1}
  }else if(event==='agent_transition'){if(['resolve','execute','observe','compose','commit','done'].includes(data?.phase))push('agent_transition',data.phase)}
  else if(event==='usage'){const cost=data?.estimatedCostUSD;observation.estimatedCostUSD=typeof cost==='number'&&Number.isFinite(cost)&&cost>=0?cost:null}
  else if(event==='preview')push('preview');else if(event==='approval_required')push('approval');
 },finish:(success:boolean)=>push('finished',undefined,success)};
}

// Best-effort in-flight visibility for the current API process, not a durable
// distributed trace. Never retains message content; bounded independently of DB.
const active=new Map<symbol,{userId:string;start:number;route:string;observation:TurnObservation}>();
export function registerActive(userId:string,start:number,observation:TurnObservation){
 const key=Symbol();const now=Date.now();
 for(const [k,v] of active)if(now-v.start>600000)active.delete(k);
 if(active.size>=1000)active.delete(active.keys().next().value!);
 const entry={userId,start,route:'standard',observation};active.set(key,entry);
 return {route:(name:string)=>{entry.route=name},close:()=>{active.delete(key)}};
}
export function activeTurn(userId:string){
 const rows=[...active.values()].filter(v=>v.userId===userId&&Date.now()-v.start<=600000).sort((a,b)=>b.start-a.start);
 const latest=rows[0];return latest?{at:new Date(latest.start).toISOString(),route:latest.route,events:latest.observation.events.map(e=>({...e})),count:rows.length}:null;
}
