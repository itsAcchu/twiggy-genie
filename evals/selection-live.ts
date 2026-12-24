// Run only on the disposable live evaluation stack. Creates a fresh test
// account, verifies a search-only consent, adds a dish and stops at preview.
import assert from 'node:assert/strict';
async function main(){
 const base=process.env.EVAL_BASE_URL;
 assert(base&&process.env.NODE_ENV==='test','Use the disposable compose.eval.yaml + compose.phase1-live.yaml stack.');
 const res=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city:'Bengaluru',diet:'veg',allergens:['peanuts'],budget:300})});
 assert(res.ok,'Could not create eval user');const {token}=await res.json();
 const headers={Authorization:'Bearer '+token,'Content-Type':'application/json'};
 let conversation_id:string|undefined;
 const read=async(path:string)=>{const r=await fetch(base+path,{headers});assert(r.ok,path);return r.json()};
 async function turn(message:string){
  const start=performance.now();
  const r=await fetch(base+'/api/chat',{method:'POST',headers,body:JSON.stringify({message,conversation_id}),signal:AbortSignal.timeout(90000)});
  const raw=await r.text();assert(r.ok,raw);assert(!raw.includes('event: error'),raw);
  const events=raw.split('\n\n').flatMap(s=>{const e=s.match(/^event: (.+)$/m),d=s.match(/^data: (.+)$/m);return e&&d?[{event:e[1],data:JSON.parse(d[1])}]:[]});
  conversation_id=events.find(e=>e.event==='conversation')?.data.id;
  const tools=events.filter(e=>e.event==='tool_start').map(e=>e.data.name);
  const options=events.find(e=>e.event==='suggestions')?.data??[];
  const text=events.filter(e=>e.event==='text').map(e=>e.data.delta).join('');
  const result={message,text,tools,options,preview:events.some(e=>e.event==='preview'),proposal:events.find(e=>e.event==='recovery')?.data?.proposal,usage:events.find(e=>e.event==='usage')?.data,latencyMs:Math.round(performance.now()-start)};
  console.log(JSON.stringify({...result,options:options.map((d:any)=>({name:d.name,price:d.total_price,eta:d.eta_minutes,spice:d.spice_level}))}));
  assert(!tools.includes('place_order'),'Order placement was never authorized');
  assert(text&&!/I could not finish that request/i.test(text),'Agent did not complete request');
  const pause=Number(process.env.EVAL_PAUSE_MS??7500);if(pause>0)await new Promise(r=>setTimeout(r,pause));
  return result;
 }
 async function readOnly(t:Awaited<ReturnType<typeof turn>>){
  assert(!t.tools.some(n=>['add_to_cart','replace_cart_item','update_cart','remove_from_cart','add_meal_to_cart','place_order'].includes(n)),'Unauthorized mutation');
  assert.equal((await read('/api/cart')).items.length,0,'Read-only turn changed cart');
  assert(!/\b(?:added|put)\b[^.!?\n]{0,100}\b(?:your|the) cart\b/i.test(t.text.replace(/nothing has been added/gi,'')),'False cart mutation claim');
 }
 const initial=await turn('Find something spicy vegetarian under ₹300, no peanuts, within 30 minutes.');
 await readOnly(initial);assert(initial.options.length&&initial.options.every((d:any)=>d.spice_level==='hot'),'Expected hot matches at fixed eval catalogue time');
 const mild=await turn('Make it less spicy.');await readOnly(mild);assert(mild.options.length&&mild.options.every((d:any)=>d.spice_level==='mild'),'Mild refinement failed');
 const cheaper=await turn('Find something cheaper.');await readOnly(cheaper);
 let current=cheaper;
 if(cheaper.proposal){assert.equal(cheaper.proposal.kind,'extend_eta');current=await turn('Yes');await readOnly(current)}
 assert(current.options.length&&current.options.every((d:any)=>d.spice_level==='mild'&&d.total_price<Math.min(...mild.options.map((o:any)=>o.total_price))),'No verified cheaper candidate');
 const value=await turn('Which dish offers better value?');await readOnly(value);
 const add=await turn('Add the best option to my cart.');
 assert(add.tools.includes('add_to_cart')&&add.preview,'Explicit best selection must add and preview, without ordering');
 assert.equal((await read('/api/cart')).items.length,1);assert.equal((await read('/api/orders')).length,0);
 console.log('PASS: verified read-only negotiation, current selection and preview; zero orders placed.');
}
main().catch(e=>{console.error(e);process.exitCode=1});
