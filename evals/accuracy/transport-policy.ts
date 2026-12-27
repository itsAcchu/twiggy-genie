// Isolated evaluation client only. Production server middleware and limits
// deliberately remain unchanged. Do not retry chat, token creation, cart or
// any other write: the server may have applied a request before disconnecting.
export function evaluationPause(mode:string,suite:string,raw:string|undefined):number{
 const requested=Number(raw??(mode==='live'?45000:0));
 if(!Number.isSafeInteger(requested)||requested<0||requested>300000)throw Error('Invalid evaluation pacing');
 // Each novelty account makes one payment-config preflight; 4 turns/account.
 // One second per turn keeps the 50-account run well below 30 preflights/min.
 return mode==='offline'&&suite==='novelty'?Math.max(1000,requested):requested;
}
export function paymentConfigRetryMs(path:string,method:string,status:number,retryAfter:string|null):number|undefined{
 if(path!=='/api/payments/config'||method!=='GET'||status!==429)return;
 // A missing Retry-After is handled with one full 60-second limiter window.
 // Excessive or malformed server hints fail closed, rather than loop.
 if(retryAfter===null)return 61000;
 if(!/^\d+$/.test(retryAfter))return;
 const seconds=Number(retryAfter);
 if(!Number.isSafeInteger(seconds)||seconds>60)return;
 return Math.max(1000,(seconds+1)*1000);
}
export class EvaluationHttpError extends Error{
 readonly status:number;
 readonly endpoint:string;
 constructor(status:number,path:string){
  // Only static known paths; no query strings, IDs, tokens or payloads.
  const endpoint=/^\/api\/(?:eval\/token|profile|payments\/config|cart|orders|chat)$/.test(path)?path:'unknown endpoint';
  super('Evaluation HTTP '+status+' '+endpoint);
  this.status=status;this.endpoint=endpoint;
 }
}
