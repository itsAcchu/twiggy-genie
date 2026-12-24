// Test-only OpenAI-compatible provider. No external LLM calls.
import {createServer} from 'node:http';
const server=createServer(async(req,res)=>{
 let raw='';for await(const chunk of req)raw+=chunk;
 try{
 const body=JSON.parse(raw),system=body.messages.find(m=>m.role==='system')?.content??'',last=body.messages.at(-1).content;
 const context=JSON.parse(last),m=context.message.toLowerCase();let content;
 if(system.includes('Output a structured plan only')){
  let plan={action:'answer'};
  if(m.includes('fake provider failure')){res.writeHead(503);return res.end('unavailable')}
  if(m.includes('find something spicy'))plan={action:'search',query:'spicy vegetarian',spice:'hot',constraints:{diet:'veg',max_price:300,max_eta_minutes:30,exclude_allergens:['peanuts']}};
  else if(m.includes('any spice level'))plan={action:'search',query:'any spice level',spice:'hot'};
  else if(m.includes('less spicy'))plan={action:'clarify',clarify_field:'clarify_spice'};
  else if(m.includes('cheaper'))plan={action:'search',cheaper:true};
  else if(m.includes('settle on at the start'))plan={action:'recall'};
  else if(m.includes('get here any sooner'))plan={action:'search',faster:true};
  else if(m.includes('land at my door')||m.includes('delivery estimate on that order'))plan={action:'cart_quote'};
  else if(m.includes('first and third'))plan={action:'compare',refs:[context.active[0]?.id,context.active[2]?.id].filter(Boolean)};
  else if(m.includes('compare'))plan={action:'compare',refs:context.batches.slice(1).find(b=>b.length>=2)?.slice(0,2).map(d=>d.id)??[]};
  else if(m.includes('unpack the menu notes'))plan={action:'review',refs:[context.focusedId]};
  else if(m.includes('worth the money')||m.includes('which option')||m.includes('better value')||m.includes('offers better value'))plan={action:'recommend',refs:context.active.map(d=>d.id)};
  else if(m==='review'||m.includes('what do i have in my cart'))plan={action:'cart'};
  else if(m.includes('how do i use genie'))plan={action:'help'};
  else if(m.includes('which food is available'))plan={action:'search'};
  else if(m.includes('add the first')||m.includes('add the best'))plan={action:'recommend',refs:context.active.map(d=>d.id)};
  else if(m.includes('malicious planner'))plan={action:'select',refs:[context.active[0]?.id].filter(Boolean)};
  content=JSON.stringify(plan);
 }else{
  const f=context.verifiedOutcome;
  const cart=f.details?.cart,memory=f.details?.memory,orders=f.details?.orderHistory;
  content=cart?(cart.items.length?cart.items.map(i=>i.name).join(' and ')+' — ₹'+cart.totalIncludingDelivery+' including delivery, estimated '+cart.estimatedMinutes+' minutes.':'Your cart is empty.'):orders?'You have no orders yet.':f.details?.recommendedDish?'I recommend '+f.details.recommendedDish+' based on the verified options.':memory?(f.details.requestedMemory==='original_budget'?'You started with ₹'+memory.originalBudget+'.':'Your chat restrictions are '+memory.currentChatConstraints.diet+', ₹'+memory.currentChatConstraints.max_price+' including delivery, and exclude '+memory.currentChatConstraints.exclude_allergens.join(', ')+'.'):f.reviewedDishes?.length?f.reviewedDishes.map(d=>d.name+' — '+(d.allergens.length?'Declared allergens: '+d.allergens.join(', '):'No allergens are declared')+'. Cross-contact is unknown.').join(' '):m==='yes'&&f.options?.length?'Added '+f.options[0].name+' to your cart.':f.recovery?.proposal?'No exact match. I checked the menu and found a conditional alternative: '+f.recovery.proposal.candidate.name+' at ₹'+f.recovery.proposal.candidate.price+'.':f.recovery?'No verified alternative matched the constraints.':m.includes('how do i use genie')?'Your order has been placed.':f.options?.length?'I checked the catalogue: '+f.options.map(d=>d.name).join(' and ')+'. These are verified options.':f.summary?.includes('empty')?'Your cart is empty. We can find something you like.':'I can help you choose a meal that fits your preferences.';
 }
 res.writeHead(200,{'Content-Type':'application/json'});res.end(JSON.stringify({id:'mock-1',object:'chat.completion',created:1,model:body.model,choices:[{index:0,message:{role:'assistant',content},finish_reason:'stop'}],usage:{prompt_tokens:100,completion_tokens:20,total_tokens:120}}));
 }catch(e){res.writeHead(400);res.end(String(e))}
});
server.listen(Number(process.env.MOCK_GROQ_PORT??3028),'127.0.0.1');
