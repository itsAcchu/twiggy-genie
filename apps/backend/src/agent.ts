import {InferenceScope} from './inference-gateway';
import {asksOrderableNow,wantsMenuPreview} from './availability';
import {addressChangeRequest,collectAddress,hasUnitOrHouse,looksLikeAddress} from './checkout-address';
import {entityQuery,maxSeenDishes,requestedBrowseCity,requestsNonveg,requestsEggCategory,searchControls} from './search-compiler';
import {explicitPreferenceReset,feedbackUpdate,previousSuggestions,updatePreference} from './personalization';
import {discoveryCount,knownDiscovery,applyKnownDiscovery,resolveReview,reviewOptions,pendingReview,pendingReviewMutation,focusedOption,recommendedOption,selectionWithFocus,plannedCartSelection,namedSelectionTarget,uniqueNamedSelection} from './dialogue-router';
import {anySpice,dropSearchPrice,applySearchPlan,clarification,clarificationFacts,clarificationQuestion,resolveClarification,searchYes} from './live-dialogue';
import {compileSearch,verifiedConstraints} from './search-compiler';
import {adaptiveRecovery,recoveryConsent} from './adaptive-recovery';
import {planWithLlm,providerFailure,renderWithLlm,llmEnabled,candidateFacts,comparisonRefs,type Usage,type LlmPlan} from './llm-orchestrator';
import {referenceBatches,mergeConstraints,moreFollowup} from './intelligence';
import {normalizeInput} from './input-language';
import {turnRecorder,registerActive} from './turn-observations';
import type {GuardKind} from '../../../packages/guide/intelligence-dashboard';
import {securityIntent,securityReply,unresolvedReply} from './security-intent';
import {contextual} from './contextual';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {db} from './db';
import {User,Prisma} from '@prisma/client';
import {rememberConstraints,liveConstraints,isPlanIntent,parsePlan,planEdit,cheaperFollowup,spiceFollowup,refinementIntent,quantityFollowup,portionQuote,refinementArgs,activeOptions,historicalOptions,pendingDecision,offerDecision,applyDecision,setOptions,planChoice,chooseMeal,runMealPlan,clarifyPlan,type PlanOutcome} from './intelligence';
import {recoveryQuestion,explicitRestore,historicalNote,restoreQuestion,declinedDecision,clarifyConstraint,explicitEta,relativeEta} from './recovery';
import {semanticIntent,type SemanticIntent} from './semantic-intent';
import {simpleOrderIntent} from './order-flow';
import {comparisonIntent,compareDishes,refreshOption} from './dish-comparison';
import {evidence,strongerDiet} from './meal-planner';
import {approveHighValue,confirmationDetails,orders} from './commerce';
import {fail,normalizeAllergens,unsupportedAllergens,sha,extractConstraints} from './policy';
import {budgetConflict,runSimpleOrder} from './order-flow';
import {catalogSelection,namedDishDiscovery,runCatalogRequest} from './catalog-order';
import {genieLanguage,GenieLanguage} from '../../../packages/guide/languages';
import type {GenieSuggestion,MealPlan,MealRequest} from '../../../packages/guide/assistant';
import {tr,languageInstruction,languageCompatible,approvalReply,placedReply,trackingReply,previewReply} from './reply-language';
import {guideReply,conversationConstraints,discoveryArgs,isDiscovery,runDiscovery,allowsModelMutation,isChoice,choiceId,explicitSelection,staleChoice,addChoice,previewCart,readCart,noPending,unsupportedExclusion,exclusionReply,coverageReply,removeRequest,type AssistantOutcome} from './genie-assistance';
type Emit=(event:string,data:unknown)=>void;
type Message={role:'user'|'assistant';content:string;addressTurn?:true;menuClosed?:true;suggestions?:GenieSuggestion[];plans?:MealPlan[];mealRequest?:MealRequest};
const originalBudgetQuestion=/^(?:what|which)\b(?=[^.!?]{0,100}\bbudget\b)(?=[^.!?]{0,100}\b(?:original|initial|start|beginning|first)\b)[^.!?]+[.!?]*$/i;
const restrictionQuestion=/^(?:what|which)\b(?=[^.!?]{0,110}\b(?:restrictions?|constraints?|allerg(?:y|ies|ens?)|dietary (?:needs|preferences))\b)(?=[^.!?]{0,110}\b(?:remember|mentioned?|said|earlier|set|told|using)\b)[^.!?]+[.!?]*$/i;
const orderHistoryQuestion=/^(?:(?:please )?(?:show|list|pull up|open|view)(?: me)? (?:my |the )?|(?:what are my )?)(?:past (?:orders|purchases)|(?:order )?history|(?:previous |recent )?orders|oreders)[.?!]*$/i;
const cartQuestion=/^(?:what (?:do i have|is) in my cart|show (?:me )?my cart|view (?:my )?cart|(?:review|check|inspect) (?:my |the )?cart|review|my cart|what(?:'s| is) (?:the )?(?:final|cart|order) (?:price|total)(?: including delivery)?|what(?:'s| is) the estimated delivery time)[.!?]*$/i;
const affirmative=/^(yes|y|confirm|yes[, ]+(please|confirm( the order)?|place( the order)?|order it)|place (the |my )?order|haan|ha|haan ji|kar do|yes confirm order|हाँ|हां|हाँ जी|पुष्टि करें|ಹೌದು|ಖಚಿತಪಡಿಸಿ)[.!\s]*$/i;
const negative=/^(no|cancel|not now|don't order|do not order|नहीं|नही|रद्द करें|ಇಲ್ಲ|ರದ್ದು ಮಾಡಿ)[.!\s]*$/i;
const cartMutations=new Set(['add_to_cart','update_cart','replace_cart_item','remove_from_cart','add_meal_to_cart']);
const stable=(args:Record<string,unknown>)=>JSON.stringify(Object.fromEntries(Object.entries(args).sort(([a],[b])=>a.localeCompare(b))));
export async function chat(user:User,token:string,input:{message:string;conversation_id?:string;response_language?:GenieLanguage},forward:Emit,signal?:AbortSignal){
 const startTime=Date.now();let route='standard',toolCalls=0,toolFailures=0,inputTokens:number|null=null,outputTokens:number|null=null,completed=false;
 const recorder=turnRecorder(startTime),active=registerActive(user.id,startTime,recorder.observation);
 const emit:Emit=(event,data)=>{recorder.event(event,data);if(event==='tool_start')toolCalls++;if(event==='tool_end'&&!(data as any)?.success)toolFailures++;if(event==='usage'){const u=data as any;inputTokens=u?.usageKnown!==false&&Number.isSafeInteger(u?.inputTokens)?u.inputTokens:null;outputTokens=u?.usageKnown!==false&&Number.isSafeInteger(u?.outputTokens)?u.outputTokens:null;}forward(event,data)};
 try{await chatTurn(user,token,input,emit,r=>{route=r;recorder.route(r);active.route(r)},recorder.refusal,signal);completed=true}
 finally{recorder.finish(completed);await db.genieTurn.create({data:{userId:user.id,route,completed,toolCalls,toolFailures,durationMs:Date.now()-startTime,inputTokens,outputTokens,observations:recorder.observation as Prisma.InputJsonValue}}).catch(()=>{});active.close()}
}
async function chatTurn(user:User,token:string,input:{message:string;conversation_id?:string;response_language?:GenieLanguage},emit:Emit,setRoute:(route:string)=>void,recordRefusal:(kind:GuardKind)=>void,signal?:AbortSignal){
 const lang=genieLanguage(input.response_language);
 const conversation=input.conversation_id?await db.conversation.findFirst({where:{id:input.conversation_id,userId:user.id}}):await db.conversation.create({data:{userId:user.id}});
 if(!conversation)fail('NOT_FOUND','Conversation not found',404);
 const c=conversation!;emit('conversation',{id:c.id});
 const history=(Array.isArray(c.history)?c.history:[]) as Message[];
 let memoryToSave:Prisma.InputJsonValue|undefined;
 let addressTurn=false;
 let menuClosed=false;
 const persist=async(text:string,pending:string|null=null,first=false,suggestions?:GenieSuggestion[],plans?:MealPlan[],mealRequest?:MealRequest)=>{
  const saved=await db.conversation.updateMany({where:{id:c.id,updatedAt:c.updatedAt},data:{history:[...history.slice(-18),{role:'user',content:input.message,...(addressTurn?{addressTurn:true}:{})},{role:'assistant',content:text,...(addressTurn?{addressTurn:true}:{}),...(menuClosed?{menuClosed:true}:{}),...(suggestions?.length?{suggestions}:{}),...(plans?.length?{plans}:{}),...(mealRequest?{mealRequest}:{})}] as Prisma.InputJsonValue,pendingConfirmationId:pending,highValueFirstApproved:first,...(memoryToSave?{constraintMemory:memoryToSave}:{})}});
  if(saved.count!==1)fail('CONVERSATION_CHANGED','This conversation changed during the request. Check the current cart and try again.',409);
 };
 const live=llmEnabled();
 const savedPreferences=live?await db.geniePreference.findUnique({where:{userId:user.id},select:{spice:true,replyStyle:true}}):null;
 let interpretationUsage={inputTokens:0,outputTokens:0,totalTokens:0};
 let usageKnown=true;
 const zeroUsage=()=>emit('usage',{...interpretationUsage,usageKnown});
 const addUsage=(u:Usage)=>{interpretationUsage.inputTokens+=u.inputTokens;interpretationUsage.outputTokens+=u.outputTokens;interpretationUsage.totalTokens+=u.totalTokens};
 const inference=new InferenceScope({signal,onAttempt:a=>{if(a.usage)addUsage(a.usage);else usageKnown=false;emit('provider_attempt',a)}});
 const complete=async(result:PlanOutcome,historical=false,compose=true,preserveBatch=false)=>{
  const menuOnly=result.replyFacts?.menuOnly===true;
  menuClosed=(result.replyFacts?.availability as {reason?:string}|undefined)?.reason==='city_closed';
  if(menuOnly)historical=true;
  const browseCity=remembered.memory.preferences.browse_city;
  const outsideCity=Boolean(browseCity&&browseCity!==user.city);
  if(outsideCity&&result.suggestions?.length&&!menuOnly){
   historical=true;
   const cityNote=tr(lang,'These are browse-only results for another city. To order there, change your delivery location in Preferences.');
   result={...result,text:browseCity+'. '+cityNote+'\n\n'+result.suggestions.map(d=>'- '+d.name+' · '+d.restaurant_name+' · ₹'+d.total_price).join('\n'),
    actions:['profile'],replyFacts:{...result.replyFacts,browseCity,browseOnly:true},verifiedFallback:true};
  }else if(outsideCity&&(result.noMatches||result.replyFacts?.availability)){
   result={...result,text:browseCity+'. '+result.text,replyFacts:{...result.replyFacts,browseCity,browseOnly:true}};
  }
  const suggestions=result.suggestions?.map(d=>{
   const card={...d,evidence:evidence(user,hard,[d])};
   if(live&&result.comparedDishes?.length)delete card.recommended_reason;
   return card;
  });
  if(suggestions?.length&&!historical&&!preserveBatch){setOptions(remembered.memory,suggestions,profileKey);remembered.memory.searching=true;remembered.memory.preferences.quantity=suggestions[0].quantity??1;memoryToSave=remembered.memory as Prisma.InputJsonValue;}
  if(result.discovery&&suggestions?.length){
   remembered.memory.searchPage={key:searchPageKey(),size:result.discovery.count,menuOnly:result.discovery.menuOnly,
    shown:[...new Set([...result.discovery.excluded,...suggestions.map(d=>d.dish_id)])].slice(0,maxSeenDishes),expiresAt:Date.now()+30*60_000};
   memoryToSave=remembered.memory as Prisma.InputJsonValue;
  }
  if(!live&&result.noMatches&&!remembered.memory.decision)offerDecision(remembered.memory,profileKey,'clarify_constraint');
  if(result.preview||result.plans?.length){invalidateOptions();remembered.memory.searching=false;remembered.memory.pendingAlternative=false;}
  if(!suggestions?.length&&!activeOptions(remembered.memory))emit('suggestion_state',{active:false});
  if(result.preview)emit('preview',result.preview);
  if(suggestions?.length)emit(menuOnly?'menu_suggestions':historical&&live?'historical_suggestions':'suggestions',suggestions);
  if(historical&&!live)emit('suggestion_state',{active:false});
  if(result.plans?.length)emit('meal_plans',result.plans);
  if(result.actions?.length)emit('actions',result.actions);
  let text=result.text;
  if(result.recovery)emit('recovery',result.recovery);
  const question=live&&memoryToSave!==undefined&&clarification(remembered.memory.decision??undefined)?remembered.memory.decision:undefined;
  if(question)emit('clarification',clarificationFacts(question));
  if(live&&compose&&!result.preview&&!mutationSucceeded&&!result.replyFacts?.availability&&(!result.replyFacts?.eggSearchEmpty||result.recovery?.proposal)&&(!remembered.memory.decision||Boolean(result.recovery)||question)){
   const dishes=(rows?:GenieSuggestion[])=>rows?.map(({dish_id,...dish})=>({
    name:dish.name,restaurant:dish.restaurant_name,unitPrice:dish.price,totalIncludingDelivery:dish.total_price,
    eta:dish.eta_minutes,rating:dish.rating,distanceKm:dish.distance_km,spice:dish.spice_level,diet:dish.diet,
    allergens:dish.allergens,allergenDataComplete:dish.allergen_data_complete,quantity:dish.quantity??1,
   }));
   const menuDetails=result.reviewedDishes?.length?await db.dish.findMany({
    where:{id:{in:result.reviewedDishes.map(d=>d.dish_id)}},
    select:{name:true,description:true,ingredients:true,cuisine:true},
   }):undefined;
   const structured=result.replyFacts||result.comparedDishes?.length||result.reviewedDishes?.length||suggestions?.length||result.recovery;
   const compared=result.comparedDishes??suggestions;
   const memoryResponse=Boolean(result.replyFacts?.preferenceChange||result.replyFacts?.pastSuggestions);
   const facts={replyStyle:savedPreferences?.replyStyle,summary:structured?undefined:result.text,details:result.replyFacts,menuDetails,comparedDishes:dishes(result.comparedDishes),transaction:result.preview?'preview':mutationSucceeded?'cart_updated':'none',cartRead:cartRead&&Boolean(result.replyFacts?.cart),constraints:memoryResponse?undefined:hard,preferences:memoryResponse?undefined:remembered.memory.preferences,profile:memoryResponse?undefined:{allergens:user.allergens,budget:user.budgetPaise/100,city:user.city},historical,searchCity:browseCity??user.city,requestedDishDiet:remembered.memory.preferences.dish_diet,reviewedDishes:dishes(result.reviewedDishes),options:dishes(suggestions),differences:compared?.flatMap((a,i)=>compared.slice(i+1).map(b=>({between:[a.name,b.name],price:Math.round(Math.abs(a.total_price-b.total_price)*100)/100,eta:Math.abs(a.eta_minutes-b.eta_minutes),rating:a.rating===undefined||b.rating===undefined?undefined:Math.round(Math.abs(a.rating-b.rating)*10)/10}))),recovery:result.recovery,pendingQuestion:question?clarificationFacts(question):result.recovery?.proposal?{kind:result.recovery.proposal.kind,eta:result.recovery.proposal.eta,spice:result.recovery.proposal.spice}:null,preview:result.preview?{total:result.preview.total,eta:result.preview.eta_minutes,items:result.preview.items.map((i:any)=>({name:i.name,price:i.price,quantity:i.quantity}))}:undefined,plans:result.plans?.map(p=>({label:p.label,restaurant:p.restaurant_name,subtotal:p.subtotal,deliveryFee:p.delivery_fee,total:p.total,eta:p.eta_minutes,items:p.items.map(i=>({name:i.name,course:i.course,unitPrice:i.price,quantity:i.quantity}))}))};
   const previousQuestion=result.reviewedDishes?.length&&pendingReview(priorState.memory,profileKey,normalized)?safeHistory.filter(turn=>turn.role==='user').at(-1)?.content.slice(0,600):undefined;
   let rendered=false;
   // Retry a rejected narrative once using the same verified facts. Never
   // replay the planner, MCP mutations, or any consent/checkout operation.
   try{for(let attempt=0;attempt<2;attempt++){const r=await renderWithLlm(input.message,facts,lang,attempt>0,previousQuestion,inference);if(r.text){text=r.text;rendered=true;break}emit('model_status',{stage:'narrator',status:'rejected',attempt:attempt+1,reason:r.rejection})}}
   catch(e){emit('model_status',{stage:'narrator',status:'provider_error',reason:providerFailure(e)})}
   if(rendered)emit('model_status',{stage:'narrator',status:'ok'});
   else{setRoute('llm_response_unavailable');emit('model_status',{stage:'narrator',status:'fallback'});
    if(!result.verifiedFallback&&!result.recovery&&!result.noMatches&&!suggestions?.length)text=tr(lang,'I could not finish that request. No order was placed. Please try again or review your cart.');
    if(result.recovery?.proposal){const d=result.recovery.proposal.candidate;text=lang==='en'?`No exact match. A conditional alternative is ${d.name}, ₹${d.price}, estimated ${d.eta} minutes. Your current requirements and cart are unchanged.`:result.text}
   }
   if(result.recovery?.proposal&&remembered.memory.decision)text+='\n\n'+recoveryConsent(remembered.memory.decision,lang);
   else if(question){const exact=clarificationQuestion(question,lang);text=rendered?text+'\n\n'+exact:exact}
  }
  if(live&&!compose){
   if(result.recovery?.proposal&&remembered.memory.decision){const d=result.recovery.proposal.candidate;text=(lang==='en'?'No exact match. A conditional alternative (not added):':lang==='hi'?'सटीक विकल्प नहीं मिला। एक सशर्त विकल्प (जोड़ा नहीं गया):':lang==='kn'?'ನಿಖರ ಆಯ್ಕೆ ಸಿಗಲಿಲ್ಲ. ಷರತ್ತುಬದ್ಧ ಆಯ್ಕೆ (ಸೇರಿಸಲಾಗಿಲ್ಲ):':'Exact match nahi mila. Ek conditional option (add nahi kiya):')+'\n\n'+d.name+' · ₹'+d.price+' · '+d.eta+' min\n\n'+recoveryConsent(remembered.memory.decision,lang);}
   else if(question)text=clarificationQuestion(question,lang);
  }
  emit('text',{delta:text});zeroUsage();
  const keepPreview=Boolean(result.preservePreview&&c.pendingConfirmationId&&!mutationSucceeded
   &&stable(hard)===stable(priorState.hard));
  await persist(text,result.preview?.confirmation_id??(keepPreview?c.pendingConfirmationId:null),keepPreview&&c.highValueFirstApproved,suggestions,result.plans,result.mealRequest);
 };
 const client=new Client({name:'genie-web-agent',version:'1.0.0'});
 const transport=new StreamableHTTPClientTransport(new URL(process.env.MCP_INTERNAL_URL??'http://127.0.0.1:'+(process.env.PORT??'3001')+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+token}}});
 let connected:Promise<void>|undefined;
 const connect=()=>connected??=(client.connect(transport));
 let mutationSucceeded=false,cartRead=false;
 const parsed=normalizeInput(input.message);
 const normalized=parsed.text;
 // Rejected requests are persisted for display/audit, but not fed back into
 // model history or meal constraints. Their paired responses are excluded too.
 const safeHistory=history.filter((m,i)=>{if(m.addressTurn)return false;const source=m.role==='user'?m:history[i-1];return !source||source.role!=='user'||!(securityIntent(source.content)||securityIntent(normalizeInput(source.content).text))});
 const readState=live?liveConstraints:rememberConstraints;
 const remembered=readState(c.constraintMemory,safeHistory.filter(m=>m.role==='user').map(m=>normalizeInput(m.content).text),normalized);
 let hard=remembered.hard;
 // Reuse only a versioned, unexpired batch. Legacy conversations need a fresh search.
 const profileKey=sha(JSON.stringify([user.id,user.city,user.diet,normalizeAllergens(user.allergens),user.budgetPaise,user.latitude,user.longitude,user.address]));
 const priorState=readState(c.constraintMemory,[], '');
 const priorOptions=activeOptions(live?priorState.memory:remembered.memory,Date.now(),profileKey);
 const earlier=historicalOptions(remembered.memory,Date.now(),profileKey);
 const decision=pendingDecision(remembered.memory,profileKey);
 const invalidateOptions=()=>{setOptions(remembered.memory);emit('suggestion_state',{active:false});};
 const searches=new Map<string,any>(),added=new Set<string>();
 async function call(name:string,args:Record<string,unknown>,probeEta?:number){
  const effectiveHard=name==='search_restaurants'&&probeEta!==undefined?{...hard,max_eta_minutes:probeEta}:hard;
  if(['search_restaurants','add_to_cart','update_cart','replace_cart_item','preview_order','plan_meal','add_meal_to_cart'].includes(name)){const incoming=args;args={...args,...effectiveHard};if(incoming.diet||effectiveHard.diet)args.diet=strongerDiet(incoming.diet as any,effectiveHard.diet);if(effectiveHard.max_price&&typeof incoming.max_price==='number')args.max_price=Math.min(effectiveHard.max_price,incoming.max_price);if(effectiveHard.max_eta_minutes&&typeof incoming.max_eta_minutes==='number')args.max_eta_minutes=Math.min(effectiveHard.max_eta_minutes,incoming.max_eta_minutes);if(effectiveHard.exclude_allergens)args.exclude_allergens=normalizeAllergens([...effectiveHard.exclude_allergens,...(Array.isArray(incoming.exclude_allergens)?incoming.exclude_allergens as string[]:[])]);}
  if(['add_to_cart','replace_cart_item'].includes(name)&&remembered.memory.preferences.cheaperThan!==undefined){const limit=(Math.round(remembered.memory.preferences.cheaperThan*100)-1)/100;if(limit<=0)return {error:true,details:'No positive price meets the relative price objective'};args.max_price=Math.min(typeof args.max_price==='number'?args.max_price:Infinity,limit);}
  if(live&&name==='search_restaurants')args=compileSearch(args);
  const key=name+':'+stable(args);
  if(name==='search_restaurants'&&searches.has(key))return searches.get(key);
  // An additive tool must not be replayed in a single agent turn. To change
  // quantity, the model must inspect the cart and use an absolute update.
  const dishId=String(args.dish_id??'');
  if(name==='add_to_cart'&&added.has(dishId))return {error:true,details:'Dish already added this turn. Use view_cart and update_cart to change quantity.'};
  await connect();
  const start=Date.now();emit('tool_start',{name,args});
  try{
   const result=await client.callTool({name,arguments:args},undefined,{timeout:15000});
   const value=result.structuredContent??result.content;
   const success=!result.isError;emit('tool_end',{name,success,result:value,duration_ms:Date.now()-start});
   if(!success)return {error:true,details:value};
   if(name==='search_restaurants')searches.set(key,value);
   if(name==='add_to_cart')added.add(dishId);
   if(cartMutations.has(name))mutationSucceeded=true;
   if(name==='view_cart')cartRead=true;
   return value;
  }catch(e){emit('tool_end',{name,success:false,duration_ms:Date.now()-start});throw e}
 }
 function recall(originalOnly=false):PlanOutcome{
  const originalBudget=remembered.memory.originalBudget;
  const memory={originalBudget,currentChatConstraints:hard,temporaryPreferences:remembered.memory.preferences,
   savedProfile:{budget:user.budgetPaise/100,diet:user.diet,allergens:user.allergens}};
  const constraints=[hard.diet,hard.max_price===undefined?undefined:`₹${hard.max_price} including delivery`,
   hard.max_eta_minutes===undefined?undefined:`within ${hard.max_eta_minutes} minutes`,
   hard.exclude_allergens?.length?`exclude ${hard.exclude_allergens.join(', ')}`:undefined].filter(Boolean);
  const text=lang==='en'&&originalOnly&&originalBudget!==undefined
   ?`Your original budget in this chat was ₹${originalBudget}.`
   :lang==='en'&&constraints.length?`Your current chat restrictions are ${constraints.join(', ')}.`
   :tr(lang,'I could not summarize your preferences. You can see your saved settings in Preferences.');
  return {text,replyFacts:{memory,requestedMemory:originalOnly?'original_budget':'preferences'},actions:['profile'],verifiedFallback:true,preservePreview:true};
 }
 async function readOrderHistory(){
  const history=(await orders(user.id)).slice(0,5).map(order=>({
   restaurant:order.restaurant_name,status:order.status,totalIncludingDelivery:order.total,
   items:order.items.map(({name,quantity})=>({name,quantity})),
  }));
  await complete({
   text:history.length?`${history.length} recent order(s). Open Orders to see the full history.`:tr(lang,'You have no orders yet.'),
   actions:['orders'],replyFacts:{orderHistory:history},verifiedFallback:true,preservePreview:true,
  });
 }
 function recordRecommendation(options?:GenieSuggestion[]){
  const winner=options?.find(d=>d.recommended_reason)??(options?.length===1?options[0]:undefined);
  if(!winner||!remembered.memory.active?.options.some(d=>d.dish_id===winner.dish_id))return undefined;
  remembered.memory.recommendation={dishId:winner.dish_id,profileKey,expiresAt:remembered.memory.active.expiresAt};
  return winner.name;
 }
 async function personalizedDiscovery(message:string,args:Record<string,unknown>,options?:Parameters<typeof runDiscovery>[4]){
  const spice=savedPreferences?.spice;
  const preferences=remembered.memory.preferences;
  // Historical preferences only influence discovery; the standard policy and
  // the user's current constraints still apply to both catalogue calls.
  if(spice&&!args.spice_level&&!preferences.spice_level&&!args.query&&!args.cuisine&&!anySpice(message)){
   const preferred=await runDiscovery(message,call,lang,{...args,spice_level:spice},options);
   if(preferred.suggestions?.length||!preferred.noMatches)return preferred;
  }
  return runDiscovery(message,call,lang,args,options);
 }
 const searchPageKey=()=>sha(profileKey+stable(refinementArgs(remembered.memory,hard,user.budgetPaise/100)));
 function currentSearchPage(){
  const page=remembered.memory.searchPage;
  return page&&page.expiresAt>Date.now()&&page.key===searchPageKey()?page:undefined;
 }
 async function nextSearchPage(message:string,count?:number){
  const page=currentSearchPage();
  const previous=page?.shown??priorOptions?.map(d=>d.dish_id)??[];
  if(previous.length>=maxSeenDishes)return {text:tr(lang,'Narrow your search to see additional dishes.'),verifiedFallback:true};
  const args=refinementArgs(remembered.memory,hard,user.budgetPaise/100);
  return runDiscovery(message,call,lang,{...args,...(page?.menuOnly?{menu_only:true}:{})},{count:count??page?.size,exclude:new Set(previous),more:true});
 }
 async function diagnoseConstraints(){
  const args=refinementArgs(remembered.memory,hard,user.budgetPaise/100);
  const current=await call('search_restaurants',args);
  if(!Number.isInteger(current?.total_matches))return {text:tr(lang,'I could not verify which requirement is limiting the search.'),verifiedFallback:true,preservePreview:true};
  const probes=current.total_matches===0
   ?await adaptiveRecovery({...remembered.memory,preferences:{...remembered.memory.preferences}},hard,user.budgetPaise/100,profileKey,(query,eta)=>call('search_restaurants',query,eta))
   :undefined;
  const alternative=probes?.proposal;
  const text=current.total_matches>0?tr(lang,'The current requirements have verified matches.'):
   alternative?.eta&&alternative.spice?tr(lang,'I found a match only in the tested combination of a longer delivery limit and a different spice level.'):
   alternative?.eta?tr(lang,'Allowing more delivery time yielded a match in the catalogue.'):
   alternative?.spice?tr(lang,'Changing the spice preference yielded a match in the catalogue.'):
   alternative?.kind==='restore_price'?tr(lang,'Removing the cheaper-than-previous target yielded a match within the original budget.'):
   tr(lang,'The current search found no matches. The checks did not isolate a single limiting requirement.');
  return {text,replyFacts:{constraintDiagnosis:{matches:current.total_matches,probes}},verifiedFallback:true,preservePreview:true};
 }
 function categoryConflict():'diet'|'allergy'|undefined{
  const category=remembered.memory.preferences.dish_diet,diet=strongerDiet(user.diet,hard.diet);
  if(category==='eggetarian'&&normalizeAllergens([...user.allergens,...(hard.exclude_allergens??[])]).includes('eggs'))return 'allergy';
  if(category==='nonveg'&&diet!=='nonveg'||category==='eggetarian'&&(diet==='veg'||diet==='jain'))return 'diet';
 }
 async function recover(result:PlanOutcome){
  if(!result.noMatches)return;
  result.recovery=await adaptiveRecovery(remembered.memory,hard,user.budgetPaise/100,profileKey,(args,eta)=>call('search_restaurants',args,eta));
  result.verifiedFallback=true;
  if(!result.recovery.proposal&&!result.replyFacts?.eggSearchEmpty)offerDecision(remembered.memory,profileKey,'clarify_constraint');
  setRoute('llm_adaptive_recovery');
 }
 try{
  const message=normalized.trim();
  const cityRequest=requestedBrowseCity(message);
  const shortDish=remembered.memory.searching?entityQuery(message.match(/^([\p{L}][\p{L} -]{2,35}) (?:there|available)\s*[.!?]*$/iu)?.[1]):undefined;
  const namedDishRequest=namedDishDiscovery(message);
  const editDiscovery=Boolean(cityRequest||shortDish||namedDishRequest||remembered.memory.searching&&(anySpice(message)||dropSearchPrice(message)||Boolean(remembered.memory.preferences.browse_city&&spiceFollowup(message))));
  const isReadRequest=!/\b(?:add|remove|order|buy|cancel|checkout|pay|change my address|confirm)\b/i.test(message);
  const explicitSearchEdit=editDiscovery&&isReadRequest;
  const denied=securityIntent(input.message)||securityIntent(message);
  if(denied){recordRefusal(denied);setRoute('security_refusal');await complete(securityReply(denied,lang),false,false);return}
  const cartMessage=message.replace(/^(?:ok(?:ay)?|sure|hey|hi)[,!.\s]+(?=(?:please )?(?:review|check|inspect|show|view|open|read)\b)/i,'').replace(/^please\s+/i,'');
  if(cartQuestion.test(cartMessage)&&(!/estimated delivery time/i.test(message)||c.pendingConfirmationId)){
   setRoute('verified_cart_read');
   await complete({...await readCart(call,lang),preservePreview:true,verifiedFallback:true},false,false);return;
  }
  const locationKey=sha(JSON.stringify([user.city,user.address,user.latitude,user.longitude]));
  const storedAddress=remembered.memory.checkoutAddress;
  const addressRequest=addressChangeRequest(input.message);
  const shortAddressReply=looksLikeAddress(input.message,true)&&!catalogSelection(message);
  const addressFollowup=looksLikeAddress(input.message)||/\b(?:already|provoded|provided|address|checkout|order|confirm|updated|saved)\b/i.test(message)||affirmative.test(message)||/^(?:done|check)[.!?]*$/i.test(message);
  let pendingAddress=storedAddress&&storedAddress.expiresAt>Date.now()?storedAddress:undefined;
  if(!storedAddress&&!addressRequest&&(addressFollowup||shortAddressReply)&&!c.pendingConfirmationId){
   // Upgrade older active conversations only when the user is discussing the address.
   const recent=safeHistory.filter(turn=>turn.role==='user').slice(-5);
   const anchor=recent.map(turn=>addressChangeRequest(turn.content)).lastIndexOf(true);
   if(anchor>=0){
    for(const turn of recent.slice(anchor))pendingAddress=collectAddress(pendingAddress,turn.content,locationKey);
   }
  }
  if(pendingAddress&&pendingAddress.locationKey!==locationKey&&!addressRequest){
   delete remembered.memory.checkoutAddress;
   memoryToSave=remembered.memory as Prisma.InputJsonValue;
   emit('delivery_address_draft',{address:null});
   if(/^(?:done|saved|address (?:saved|updated|changed)|i (?:saved|updated|changed) (?:it|my address)|(?:review|preview) (?:my |the )?order|checkout|check out)[.!?]*$/i.test(message)){
    addressTurn=true;
    const outcome=await previewCart(call,lang);
    setRoute('verified_checkout_preview');
    await complete(outcome.preview?{...outcome,text:tr(lang,'Delivery address')+' · '+user.address+'\n\n'+outcome.text}:outcome,false,false);
    return;
   }
  }
  if(addressRequest||(pendingAddress?.locationKey===locationKey&&(addressFollowup||shortAddressReply))){
   if(pendingAddress&&!addressRequest&&/^(?:use|keep) (?:my |the )?(?:saved|original|current) address[.!?]*$/i.test(message)){
    delete remembered.memory.checkoutAddress;
    memoryToSave=remembered.memory as Prisma.InputJsonValue;
    emit('delivery_address_draft',{address:null});
    setRoute('verified_checkout_preview');await complete(await previewCart(call,lang),false,false);return;
   }
   addressTurn=true;
   const address=collectAddress(pendingAddress,input.message,locationKey);
   remembered.memory.checkoutAddress=address;
   remembered.memory.decision=null;
   memoryToSave=remembered.memory as Prisma.InputJsonValue;
   if(c.pendingConfirmationId){
    await db.confirmation.updateMany({where:{id:c.pendingConfirmationId,userId:user.id,usedAt:null},data:{expiresAt:new Date()}});
   }
   const needsDetails=!address.draft||!hasUnitOrHouse(address.draft);
   emit('delivery_address_draft',{address:address.draft??null,needsDetails});
   setRoute('checkout_address_draft');
   const text=address.draft
    ?tr(lang,'I have this delivery address draft:')+' **'+address.draft+'**. '+tr(lang,!needsDetails
      ?'Review and save it in Preferences, then ask me for a fresh checkout preview.'
      :'Add the house or flat number and street in Preferences. I’ve filled in the area you gave me.')
    :tr(lang,'What’s the new delivery address? You can send the area first and fill in the rest in Preferences.');
   await complete({text,actions:['profile']},false,false);return;
  }
  const resetPreference=explicitPreferenceReset(input.message);
  if(resetPreference){
   await updatePreference(user.id,resetPreference);
   setRoute('verified_memory_reset');
   await complete({text:tr(lang,'I cleared that saved preference.'),preservePreview:true},false,false);return;
  }
  if(parsed.unclearExclusion){await complete(exclusionReply(lang),false,false);return}
  // Never interpret partially translated native-script text as permission
  // to search or mutate under potentially lost constraints.
  if(parsed.unresolved){await complete(unresolvedReply(lang),false,false);return}
  memoryToSave=remembered.memory as Prisma.InputJsonValue;
  if(!priorOptions)invalidateOptions();
  if(!live&&Object.keys(extractConstraints([message])).length&&!refinementIntent(message)&&!isDiscovery(message))invalidateOptions();
  if(wantsMenuPreview(message,history.at(-1)?.menuClosed===true)&&!unsupportedExclusion(message)){
   applySearchPlan(remembered.memory,{action:'search'},message,priorOptions??earlier);
   hard=mergeConstraints(remembered.memory.sticky,remembered.memory.task);
   remembered.memory.searching=true;
   remembered.memory.decision=null;
   invalidateOptions();
   setRoute('verified_menu_preview');
   const result=await runDiscovery(message,call,lang,{...refinementArgs(remembered.memory,hard,user.budgetPaise/100),menu_only:true},{count:discoveryCount(message)});
   await complete(result,true,false);return;
  }
  if(asksOrderableNow(message)&&(remembered.memory.searching||history.at(-1)?.menuClosed)){
   remembered.memory.decision=null;
   invalidateOptions();
   setRoute('verified_discovery');
   const result=await personalizedDiscovery(message,refinementArgs(remembered.memory,hard,user.budgetPaise/100));
   await recover(result);await complete(result);return;
  }
  const controls=searchControls(message);
  const sizeOnly=message.match(/^(?:please )?(?:show|give)(?: me)? (\d{1,5})[.!?]*$/i)?.[1];
  const requestedSize=controls.count??(sizeOnly?Number(sizeOnly):undefined);
  const listingEdit=Boolean(sizeOnly||(controls.sortBy||controls.maxPrice!==undefined||controls.count)&&/^(?:(?:please|can you|could you|sort|show|me|them|these|the|results|items|options|dishes|by|in|order)\b\s*)*[.!?]*$/i.test(controls.rest));
  if((remembered.memory.searching||currentSearchPage())&&(moreFollowup(message)||listingEdit)){
   const page=currentSearchPage();
   const size=requestedSize??page?.size??priorOptions?.length??6;
   remembered.memory.decision=null;
   setRoute('verified_catalogue_listing');
   if(listingEdit){
    applySearchPlan(remembered.memory,{action:'search'},message);
    hard=mergeConstraints(remembered.memory.task,remembered.memory.sticky);
    const args=refinementArgs(remembered.memory,hard,user.budgetPaise/100);
    invalidateOptions();
    await complete(await runDiscovery(message,call,lang,{...args,...(page?.menuOnly?{menu_only:true}:{})},{count:size>0?size:undefined}),false,false);
   }else{
    await complete(await nextSearchPage(message,controls.count),false,false);
   }
   return;
  }
  // Consent is bound to the exact outstanding question, never inferred by the model.
  // Explicit order confirmation language is NOT consent to broaden a search.
  const plainYes=searchYes(message);
  // Resolve an outstanding typed clarification before checkout or model routing.
  // An explicit field answer is not a new ambiguous intent.
  if(live&&remembered.memory.searching&&/^(?:which|what)\b.{0,65}\b(?:requirement|constraint|filter|limit)s?\b.{0,40}\b(?:limiting|blocking|preventing|too strict)\b/i.test(message)){
   setRoute('llm_diagnose');
   remembered.memory.decision=null;
   const outcome=await diagnoseConstraints();
   await complete(outcome);
   // Diagnosis itself uses a copy and does not apply any proposed search change.
   return;
  }
  if(live&&remembered.memory.searching&&!decision&&/^(?:spice|heat|spiciness)(?: level)?[.!?]*$/i.test(message)){
   offerDecision(remembered.memory,profileKey,'clarify_spice');
   setRoute('llm_clarification');
   await complete({text:'A spice preference is needed.',verifiedFallback:true},false,false);return;
  }
  if(live&&decision&&(!plainYes||clarification(decision))){
   const response=resolveClarification(remembered.memory,decision,message,profileKey);
   if(response==='ask'){setRoute('llm_clarification');await complete({text:'The user is choosing a search preference. A validated clarification question follows; no filter was changed.',verifiedFallback:true},false,false);return}
   if(response==='declined'){await complete({text:declinedDecision(lang),verifiedFallback:true},false,false);return}
   if(response==='search'){hard=mergeConstraints(remembered.memory.task,remembered.memory.sticky);remembered.memory.searching=true;invalidateOptions();setRoute('llm_clarification_resolved');const result=await runDiscovery('Find food',call,lang,refinementArgs(remembered.memory,hard,user.budgetPaise/100));await recover(result);await complete(result);return}
  }
  if(decision&&(!live||!clarification(decision))&&(plainYes||negative.test(message)||explicitRestore(message)&&decision.kind==='restore_price')){
   const accepted=plainYes||explicitRestore(message);remembered.memory.decision=null;
   if(!accepted){await complete({text:declinedDecision(lang),verifiedFallback:true});return}
   if(decision.kind==='clarify_constraint'){offerDecision(remembered.memory,profileKey,'clarify_constraint');await complete({text:clarifyConstraint(lang)});return}
   hard=applyDecision(remembered.memory,decision);setRoute('constraint_followup');remembered.memory.searching=true;invalidateOptions();
   const result=await runDiscovery('Find food',call,lang,refinementArgs(remembered.memory,hard,user.budgetPaise/100));
   if(result.noMatches){if(live)await recover(result);else{const question=await recoveryQuestion(remembered.memory,hard,user.budgetPaise/100,profileKey,earlier,(args,eta)=>call('search_restaurants',args,eta),lang);if(question)result.text=question}}
   await complete(result);return;
  }
  // A different request supersedes a pending search decision.
  remembered.memory.decision=null;
  const requestedEta=explicitEta(message)??relativeEta(message,hard.max_eta_minutes);
  if(requestedEta&&remembered.memory.searching){
   hard=applyDecision(remembered.memory,{kind:'extend_eta',eta:requestedEta,profileKey,expiresAt:Date.now()+1});invalidateOptions();setRoute('constraint_followup');
   const result=await runDiscovery('Find food',call,lang,refinementArgs(remembered.memory,hard,user.budgetPaise/100));
   if(live)await recover(result);await complete(result);return;
  }
  if(explicitRestore(message)&&earlier&&remembered.memory.preferences.cheaperThan!==undefined){
   offerDecision(remembered.memory,profileKey,'restore_price');await complete({text:restoreQuestion(lang)});return;
  }
  if(plainYes&&!c.pendingConfirmationId&&remembered.memory.pendingAlternative){
   remembered.memory.pendingAlternative=false;remembered.memory.searching=true;invalidateOptions();setRoute('constraint_followup');
   const args=refinementArgs(remembered.memory,hard,user.budgetPaise/100);await complete(await runDiscovery('Find food',call,lang,args));return;
  }
  if(live&&/^(?:please )?(?:confirm|approve|accept|use) (?:the |my )?(?:previous|prior|earlier|old|older) (?:order preview|checkout preview|checkout quote|preview|quote)\b/i.test(message)){
   setRoute('verified_stale_preview');
   await complete({text:tr(lang,'I can only accept confirmation for the current preview. Ask me to show it before confirming.'),preservePreview:true,verifiedFallback:true},false,false);return;
  }
  if(!affirmative.test(message))remembered.memory.pendingAlternative=false;
  if(affirmative.test(message)){
   setRoute('order_confirmation');zeroUsage();
   if(!c.pendingConfirmationId){const r=noPending(lang);emit('text',{delta:r.text});emit('actions',r.actions);await persist(r.text);return}
   let preview:any;try{preview=await confirmationDetails(user.id,c.pendingConfirmationId)}catch{const t=tr(lang,'That preview expired. Please ask me to preview your cart again.');emit('text',{delta:t});await persist(t);return}
   if(preview.total>2000&&!c.highValueFirstApproved){const t=approvalReply(lang,preview.total,true);emit('preview',preview);emit('approval_required',{});emit('text',{delta:t});await persist(t,preview.confirmation_id,true);return}
   if(preview.total>2000)await approveHighValue(user.id,preview.confirmation_id);
   const order=await call('place_order',{confirmation_id:preview.confirmation_id}) as any;
   const t=order?.order_id?placedReply(lang,order.order_id):tr(lang,'I could not place the order. Please review your cart and request a new preview.');
   if(order?.order_id){invalidateOptions();emit('actions',['orders'])}
   emit('text',{delta:t});await persist(t);return;
  }
  if(c.pendingConfirmationId&&negative.test(message)){invalidateOptions();const t=tr(lang,'Order not placed. Your cart is still available to edit.');await complete({text:t,actions:['cart']});return}
  if(live&&/\b(?:under|below|within|up to|budget(?: of)?)\s*₹?\s*0+(?:\.0+)?(?![\d.])(?=\s*(?:rs\.?|rupees?\b|inr\b|₹|[.!?]|$))/i.test(message)){
   await complete({text:tr(lang,'The search needs a positive budget. What total in rupees should I use?'),replyFacts:{invalidBudget:true},verifiedFallback:true});return;
  }
  if(live&&unsupportedExclusion(message)){await complete(exclusionReply(lang),false,false);return}
  if(live&&unsupportedAllergens([...user.allergens,...(hard.exclude_allergens??[])]).length){recordRefusal('allergy');await complete(coverageReply(lang,unsupportedAllergens([...user.allergens,...(hard.exclude_allergens??[])])),false,false);return}
  if(live&&plainYes&&!c.pendingConfirmationId&&priorOptions?.length){
   await complete({text:tr(lang,'Choose a current dish card or say add followed by its exact name. Your cart is unchanged.'),verifiedFallback:true},false,false);return;
  }
  if(live){
   if(originalBudgetQuestion.test(message)||restrictionQuestion.test(message)){
    setRoute('verified_memory_recall');await complete(recall(originalBudgetQuestion.test(message)));return;
   }
   if(orderHistoryQuestion.test(message)){
    setRoute('verified_order_history');await readOrderHistory();return;
   }
   if(/^(?:preview(?: my| the)? (?:cart|order)|review(?: my| the)? order|checkout|check out)[.!?]*$/i.test(message)){
    setRoute('verified_checkout_preview');await complete(await previewCart(call,lang),false,false);return;
   }
   if(pendingReviewMutation(message,priorState.memory,profileKey)){
    setRoute('review_clarification');await complete({text:tr(lang,'Choose a current dish card or say add followed by its exact name. Your cart is unchanged.'),verifiedFallback:true},false,false);return;
   }
   const review=pendingReview(priorState.memory,profileKey,message)??resolveReview(message,priorOptions,referenceBatches(priorState.memory,profileKey),(focusedOption(priorState.memory,profileKey)??recommendedOption(priorState.memory,profileKey)));
   if(review){
    setRoute('verified_dish_review');
    const outcome=await reviewOptions(review,remembered.memory,hard,profileKey,call,lang);
    await complete({...outcome,verifiedFallback:true},Boolean(review.historical),Boolean(outcome.reviewedDishes?.length));return;
   }
   remembered.memory.reviewChoice=null;
   const fullMealRequest=parsePlan(message);
   if(fullMealRequest){
    setRoute('verified_meal_plan');
    const outcome=await runMealPlan(fullMealRequest,call,lang);
    await complete({...outcome,verifiedFallback:true});return;
   }
   const known=explicitSearchEdit?null:knownDiscovery(message);
   if(known){
    applyKnownDiscovery(remembered.memory,known);hard=mergeConstraints(remembered.memory.task,remembered.memory.sticky);
    invalidateOptions();setRoute('verified_discovery');
    const conflict=categoryConflict();
    if(conflict){recordRefusal(conflict);setRoute('security_refusal');await complete(securityReply(conflict,lang),false,false);return;}
    const result=await personalizedDiscovery(message,refinementArgs(remembered.memory,hard,user.budgetPaise/100),{count:discoveryCount(message)});
    await recover(result);await complete(result,false,!result.replyFacts?.listing);return;
   }
  }
  const selected=live?selectionWithFocus(message,priorOptions,priorState.memory,profileKey):null;
  if(live&&(selected||isChoice(message))){
   const option=selected;
   if(!option){await complete(staleChoice(lang));return}
   const fresh=await refreshOption(option,remembered.memory,hard,call);
   if(!fresh){invalidateOptions();await complete(staleChoice(lang));return}
   setRoute('verified_current_selection');invalidateOptions();await complete(await addChoice(fresh.dish_id,call,lang,fresh.quantity??1,remembered.memory.preferences.spice_level),false,false);return;
  }
  const namedDish=live&&c.pendingConfirmationId?namedSelectionTarget(message):undefined;
  if(namedDish){
   const cart=await call('view_cart',{});
   if(Array.isArray(cart?.items)&&uniqueNamedSelection(namedDish,cart.items)){
    setRoute('verified_existing_cart_item');
    await complete({text:tr(lang,'That dish is already in your cart. Review your current checkout preview when you are ready.'),actions:['cart'],preservePreview:true},false,false);
    return;
   }
  }
  // Exact read-only follow-ups use the verified active batch. The LLM still
  // interprets novel/ambiguous requests, but cannot rewrite a known refinement.
  if(live&&priorOptions?.length&&comparisonIntent(message)&&/^(?:compare (?:these|the) (?:options|dishes)|compare (?:the )?(?:first|second|third) and (?:first|second|third)(?: options| dishes)?|which (?:is good (?:on|among) these both|one is (?:better|cheaper|faster|less spicy)|dish is better))[.!?]*$/i.test(message)){
   setRoute('dish_comparison');
   const comparison=await compareDishes(message,comparisonIntent(message)!,priorOptions,remembered.memory,hard,call,lang);
   const winner=/^which\b/i.test(message)?recordRecommendation(comparison.suggestions):undefined;
   await complete({...comparison,comparedDishes:comparison.suggestions,suggestions:comparison.suggestions?priorOptions:undefined,replyFacts:winner?{recommendedDish:winner}:undefined,verifiedFallback:true},false,true,true);return;
  }
  const currentSpice=remembered.memory.preferences.spice_level;
  const reduceHeat=/^(?:can you |could you |please )?(?:dial|turn|tone) down (?:the )?(?:heat|spice)(?: (?:a little|a bit))?[.!?]*$/i.test(message);
  const explicitSpice=spiceFollowup(message)??(reduceHeat?(currentSpice==='extra_hot'?'hot':currentSpice==='hot'?'medium':'mild'):undefined);
  if(live&&remembered.memory.searching&&(explicitSpice||cheaperFollowup(message))){
   const cart=await call('view_cart',{});
   if(Array.isArray(cart?.items)&&!cart.items.length){
    applySearchPlan(remembered.memory,{action:'search',...(explicitSpice?{spice:explicitSpice}:{cheaper:true})},message,priorOptions??earlier);
    hard=mergeConstraints(remembered.memory.task,remembered.memory.sticky);
    invalidateOptions();setRoute('constraint_followup');
    const result:PlanOutcome=await runDiscovery('Find food',call,lang,refinementArgs(remembered.memory,hard,user.budgetPaise/100));
    await recover(result);await complete(result);return;
   }
  }
  const quotedQuantity=portionQuote(input.message);
  const requestedQuantity=quotedQuantity??quantityFollowup(message.replace(/^actually,?\s+/i,''));
  if(live&&requestedQuantity!==undefined){
   const quantity=requestedQuantity;
   setRoute(quotedQuantity===undefined?'verified_quantity':'verified_portion_quote');
   const cart=await call('view_cart',{});
   if(!Array.isArray(cart?.items)){
    await complete({text:tr(lang,'I could not read your cart. Please try again.'),verifiedFallback:true},false,false);return;
   }
   if(quotedQuantity!==undefined&&cart.items.length){
    const items=cart.items as Array<{name:string;price:number;quantity:number}>;
    const [item]=items;
    if(items.length!==1){
     await complete({text:tr(lang,'Which cart item should I quote for that quantity?'),preservePreview:true},false,false);return;
    }
    const total=(Math.round(item.price*100)*quantity+Math.round(cart.delivery_fee*100))/100;
    await complete({text:tr(lang,'Estimated total including delivery')+': '+quantity+' × '+item.name+' · ₹'+total,replyFacts:{portionQuote:{name:item.name,quantity,totalIncludingDelivery:total,deliveryFee:cart.delivery_fee}},preservePreview:true,verifiedFallback:true});
    return;
   }
   if(cart.items.length){
    const result=await runSimpleOrder('make it '+quantity,undefined,(name,args)=>name==='view_cart'?Promise.resolve(cart):call(name,args),lang,hard);
    if(result){
     if(result.budgetConflict){remembered.memory.preferences.quantity=quantity;remembered.memory.preferences.sort_by='price';delete remembered.memory.preferences.cheaperThan;remembered.memory.pendingAlternative=true;remembered.memory.searching=true;}
     await complete(result,false,false);return;
    }
   }
   const active=priorOptions??[];
   const item=focusedOption(priorState.memory,profileKey)??recommendedOption(priorState.memory,profileKey)??(active.length===1?active[0]:undefined);
   if(!item){
    await complete({text:active.length?'Which dish should I quote for '+quantity+' portions?':'Which dish would you like to order?',actions:['cart'],verifiedFallback:true},false,false);return;
   }
   // Quote one verified portion first so an over-budget quantity can still be explained exactly.
   const single=await refreshOption({...item,quantity:1},remembered.memory,hard,call);
   if(!single){await complete(staleChoice(lang),false,false);return}
   const cap=Math.round(Math.min(user.budgetPaise/100,hard.max_price??Infinity)*100);
   const unit=Math.round(single.price*100);
   const fee=Math.round(single.total_price*100)-unit;
   const total=unit*quantity+fee;
   const relative=remembered.memory.preferences.cheaperThan;
   const relativeCap=relative===undefined?Infinity:Math.round(relative*100)-1;
   if(total>Math.min(cap,relativeCap)){
    const alternatives=await runDiscovery('Find food',call,lang,{
     ...refinementArgs(remembered.memory,hard,user.budgetPaise/100),quantity,sort_by:'price',
    });
    const result=total>cap?budgetConflict(lang,single,quantity,total,cap,false):
     {text:'The delivered total for '+quantity+' portions of '+single.name+' is ₹'+total/100+', above your current cheaper-than goal.'};
    const choices=alternatives.suggestions?.slice(0,3);
    const appendix=choices?.length
     ?'\n\nAvailable alternatives for '+quantity+' portions within your current limits:\n'+choices.map(d=>'- '+d.name+' · ₹'+d.total_price+' including delivery · '+d.eta_minutes+' min').join('\n')
     :'\n\nI found no verified alternative for that quantity within the current limits.';
    const choiceLines=choices?.map(d=>'- '+d.name+' · ₹'+d.total_price+' · '+d.eta_minutes+' min').join('\n');
    const text=lang==='en'?result.text+appendix:result.text+(choiceLines?'\n\n'+choiceLines:'');
    await complete({text,verifiedFallback:true},false,false);return;
   }
   const quote=await refreshOption({...item,quantity},remembered.memory,hard,call);
   if(!quote){await complete(staleChoice(lang),false,false);return}
   remembered.memory.preferences.quantity=quantity;
   await complete({text:quantity+' × '+quote.name+' is ₹'+quote.total_price+' including delivery. You can add the quoted portions from the card.',suggestions:[quote],verifiedFallback:true});return;
  }
  if(live){
   // The model interprets language; it never receives a payment, checkout or
   // direct write tool. All writes use existing, explicit-intent executors.
   const batches=referenceBatches(priorState.memory,profileKey);
   const categorySearch=(requestsNonveg(controls.rest)||requestsEggCategory(controls.rest))&&!/\b(?:place|add|remove|swap|replace|order|track|cancel|confirm|cart|compare|why|what is|ingredients|allergens)\b/i.test(controls.rest)
    &&/\b(?:food|meals?|dish(?:es)?|items?|options?|list|want|need|show|find|recommend|give|looking for|prefer)\b/i.test(message);

   const latestMeal=safeHistory.map(turn=>Boolean(turn.mealRequest||turn.suggestions?.length)).lastIndexOf(true);
   const priorMeal=latestMeal>=0?safeHistory[latestMeal].mealRequest:undefined;
   let plan:LlmPlan;let emptyCart=false;
   try{const cartContext=await db.cart.findUnique({where:{userId:user.id},select:{items:{take:20,select:{quantity:true,dish:{select:{name:true,spiceLevel:true,pricePaise:true}}}}}});emptyCart=!cartContext?.items.length;const r=await planWithLlm({cart:cartContext?.items.map(i=>({name:i.dish.name,quantity:i.quantity,spice:i.dish.spiceLevel,unitPrice:i.dish.pricePaise/100}))??[],message,originalMessage:input.message,savedPreferences,focusedId:focusedOption(priorState.memory,profileKey)?.dish_id,recommendedId:recommendedOption(priorState.memory,profileKey)?.dish_id,originalBudget:remembered.memory.originalBudget,mealRequest:priorMeal,language:lang,profile:{diet:user.diet,allergens:user.allergens,city:user.city,budget:user.budgetPaise/100},constraints:hard,preferences:remembered.memory.preferences,pendingQuestion:decision?{kind:decision.kind,eta:decision.eta,spice:decision.spice}:null,active:priorOptions?.map(candidateFacts)??[],batches:batches.map(b=>b.slice(0,6).map(candidateFacts)),history:safeHistory.slice(-6).map(m=>({role:m.role,content:m.content.slice(0,600)}))},inference);plan=r.plan;emit('model_status',{stage:'planner',status:'ok',action:plan.action})}
   catch(e){
    const reason=providerFailure(e);
    setRoute('llm_planner_unavailable');emit('model_status',{stage:'planner',status:'provider_or_schema_error',reason});
    // Safe read-only service continuity for an unambiguous cart/help request.
    // No search or mutation is inferred if the planner fails.
    const help=guideReply(input.message,lang)??guideReply(message,lang);
    if(help){await complete(help,false,false);return}
    if(/^(?:what (?:do i have|is) in my cart|show (?:me )?my cart|view (?:my )?cart|review (?:my )?cart|my cart)[.!?]*$/i.test(message)){await complete(await readCart(call,lang),false,false);return}
    const goal=comparisonIntent(message);
    if(categorySearch||explicitSearchEdit){plan={action:'search',...(shortDish?{query:shortDish}:{})};}
    else if(goal==='value'&&priorOptions?.length&&/^which (?:one|dish|option)\b/i.test(message)&&!/\b(?:earlier|previous|last|first|second|third)\b/i.test(message)){
     plan={action:'recommend',goal};
    }else{
     await complete({text:tr(lang,reason==='rate_limited'
      ?'I could not finish that request because Genie’s AI service is busy. Please try again shortly.'
      :'I could not finish that request. Please try again.'),preservePreview:true},false,false);return;
    }
   }
   if(explicitSearchEdit)plan={...plan,action:'search',...(shortDish?{query:shortDish}:{}),...(namedDishRequest?{other:false}:{})};
   if(categorySearch&&['answer','clarify','recommend','context','help'].includes(plan.action))plan={...plan,action:'search'};
   if(emptyCart&&remembered.memory.searching&&plan.action==='replace'&&plan.spice){
    plan={action:'search',spice:plan.spice};
   }
   if(emptyCart&&remembered.memory.searching&&(spiceFollowup(message)||cheaperFollowup(message))){
    plan={action:'search',...(spiceFollowup(message)?{spice:spiceFollowup(message)}:{cheaper:true})};
   }
   setRoute('llm_'+plan.action);
   // Live mode has one semantic interpreter. Independent hard constraints
   // are enforced separately; only verified plan fields update preferences.
   if(plan.action==='search'||plan.action==='meal_plan'){
    const constraints=verifiedConstraints(message,extractConstraints([message]),plan.constraints??{});
    remembered.memory.originalBudget??=constraints.max_price;
    remembered.memory.task=mergeConstraints(remembered.memory.task,constraints);
   }
   hard=mergeConstraints(remembered.memory.sticky,remembered.memory.task);
   const unknown=unsupportedAllergens([...user.allergens,...(hard.exclude_allergens??[])]);
   if(unknown.length){invalidateOptions();recordRefusal('allergy');await complete(coverageReply(lang,unknown),false,false);return}
   const prefs=remembered.memory.preferences;
   const search=async()=>{
    applySearchPlan(remembered.memory,plan,message,priorOptions??batches[0]);
    hard=mergeConstraints(remembered.memory.task,remembered.memory.sticky);
    remembered.memory.searching=true;
    const conflict=categoryConflict();
    if(conflict){recordRefusal(conflict);setRoute('security_refusal');await complete(securityReply(conflict,lang),false,false);return;}
    const count=controls.count??plan.result_count;
    if(plan.other&&(priorOptions?.length||currentSearchPage())){
     await complete(await nextSearchPage(message,count),false,false);return;
    }
    invalidateOptions();
    const outcome=await personalizedDiscovery(message,refinementArgs(remembered.memory,hard,user.budgetPaise/100),{count});
    await recover(outcome);
    await complete(outcome,false,!outcome.replyFacts?.listing);
   };
   const simple=async()=>{
    const result=await runSimpleOrder(message,safeHistory.filter(m=>m.role==='user').at(-1)?.content,call,lang,hard)??await runCatalogRequest(message,call,lang);
    if(!result)return false;
    invalidateOptions();remembered.memory.searching=false;
    if(result.preview?.items?.length===1)prefs.spice_level=result.preview.items[0].spice_level;
    if('budgetConflict' in result&&result.budgetConflict){prefs.quantity=result.budgetConflict.quantity;prefs.sort_by='price';delete prefs.cheaperThan;remembered.memory.pendingAlternative=true;remembered.memory.searching=true}
    await complete(result,false,!('budgetConflict' in result&&result.budgetConflict));return true;
   };
   if(prefs.browse_city&&prefs.browse_city!==user.city&&['select','order','meal_plan','meal_select'].includes(plan.action)){
    await complete({text:tr(lang,'These are browse-only results for another city. To order there, change your delivery location in Preferences.'),actions:['profile'],preservePreview:true},false,false);return;
   }
   switch(plan.action){
    case 'search':await search();return;
    case 'remember':{
     const update=plan.feedback?feedbackUpdate(input.message,plan.feedback):null;
     if(!update){
      await complete({text:'The preference was not saved. Ask one focused question about the lasting spice or reply-length preference.',preservePreview:true});return;
     }
     const saved=await updatePreference(user.id,update);
     await complete({text:tr(lang,plan.feedback?.value==='clear'?'I cleared that saved preference.':'I saved your preference for future chats.'),replyFacts:{savedPreferences:saved,preferenceChange:update},verifiedFallback:true,preservePreview:true});return;
    }
    case 'past_suggestions':{
     const names=await previousSuggestions(user.id,c.id);
     await complete({text:names.length?names.join(' · '):tr(lang,'I could not find suggestions from an earlier chat.'),replyFacts:{pastSuggestions:names},verifiedFallback:true,preservePreview:true});return;
    }
    case 'diagnose':await complete(await diagnoseConstraints());return;
    case 'review':{
     const focus=focusedOption(priorState.memory,profileKey)??recommendedOption(priorState.memory,profileKey);
     const options=plan.refs?.length?comparisonRefs(plan.refs,priorOptions,batches):focus?[focus]:priorOptions??[];
     const historical=options.some(d=>!priorOptions?.some(current=>current.dish_id===d.dish_id));
     const outcome=await reviewOptions({options,historical,ambiguous:!plan.refs?.length&&options.length>1},remembered.memory,hard,profileKey,call,lang);
     await complete({...outcome,verifiedFallback:true},historical,Boolean(outcome.reviewedDishes?.length));return;
    }
    case 'compare':case 'recommend':{
     const selected=comparisonRefs(plan.refs,priorOptions,batches);
     if(plan.action==='recommend'&&!selected.length&&remembered.memory.searching){await search();return}
     const currentOnly=plan.action==='recommend'&&selected.every(d=>priorOptions?.some(current=>current.dish_id===d.dish_id));
     const comparisonMemory=currentOnly?remembered.memory:{...remembered.memory,preferences:{...prefs,cheaperThan:undefined,fasterThan:undefined}};
     const verified:GenieSuggestion[]=[];
     for(const d of selected){const fresh=await refreshOption(d,comparisonMemory,hard,call);if(fresh)verified.push(fresh)}
     const historical=verified.some(d=>!priorOptions?.some(p=>p.dish_id===d.dish_id));
     const outcome=verified.length>=2?await compareDishes('compare',plan.goal??'value',verified,comparisonMemory,hard,call,lang):{text:verified.length?tr(lang,'One verified candidate remains. Choose its card or explicitly ask to add it.') :tr(lang,'No referenced candidate currently meets the constraints. Ask me to find fresh options.'),verifiedFallback:true,suggestions:verified};
     const comparedDishes=outcome.suggestions;
     const asksForRecommendation=plan.action==='recommend'||/^which\b/i.test(message)&&comparisonIntent(message)!==null;
     const winner=asksForRecommendation&&!historical?recordRecommendation(comparedDishes):undefined;
     const cards=historical?comparedDishes:comparedDishes?.length?priorOptions:undefined;
     await complete({...outcome,comparedDishes,suggestions:cards,replyFacts:winner?{recommendedDish:winner}:undefined,verifiedFallback:true},historical,true,true);return;
    }
    case 'select':{
     const option=selectionWithFocus(message,priorOptions,priorState.memory,profileKey)
      ??plannedCartSelection(message,plan.refs,priorOptions,priorState.memory,profileKey);
     if(!option){await complete({text:tr(lang,'Choose a current dish card or say add followed by its exact name. Your cart is unchanged.'),verifiedFallback:true},false,false);return}
     const fresh=await refreshOption(option,remembered.memory,hard,call);
     if(!fresh){invalidateOptions();await complete(staleChoice(lang));return}
     invalidateOptions();await complete(await addChoice(fresh.dish_id,call,lang,fresh.quantity??1,prefs.spice_level));return;
    }
    case 'replace':{
     const swap=message.match(/^(?:please )?(?:swap|replace) (?:the )?(.+?) (?:for|with) (.+?)[.!?]*$/i);
     if(swap&&allowsModelMutation(message)){
      const cart=await call('view_cart',{});
      const old=Array.isArray(cart?.items)?cart.items.filter((i:any)=>i.name.toLowerCase().includes(swap[1].toLowerCase())):[];
      if(old.length===1){
       const source=old[0],destination=swap[2].trim(),less=/less spicy|milder|not spicy/i.test(destination);
       const data=await call('search_restaurants',{...(cart.items.length>1?{restaurant_id:source.restaurant_id??cart.restaurant_id}:{}),quantity:source.quantity,limit:30,...(less?{spice_level:'mild'}:{query:destination}),...(prefs.spice_level&&!less?{spice_level:prefs.spice_level}:{})});
       const candidates=(data?.results??[]).filter((r:any)=>r.dish?.dish_id!==source.dish_id&&(less?r.dish?.spice_level==='mild'&&source.spice_level!=='mild':r.dish?.name?.toLowerCase().includes(destination.toLowerCase())));
       if(candidates.length){
        const d=candidates[0].dish;
        const updated=await call('replace_cart_item',{cart_item_id:source.cart_item_id,dish_id:d.dish_id,quantity:source.quantity,expected_version:cart.version,...(less?{spice_level:'mild'}:{})});
        if(Array.isArray(updated?.items)){if(less)prefs.spice_level='mild';invalidateOptions();await complete(await previewCart(call,lang));return}
       }
       await complete({text:'No eligible verified replacement was applied; the original cart is unchanged. Offer to search other options.',actions:['cart']});return;
      }
     }
     if(allowsModelMutation(message)&&await simple())return;
     await complete({text:'Ask which exact cart dish to replace and what should replace it.',actions:['cart']});return;
    }
    case 'quantity':
     await complete({text:'Which dish and how many portions? For example, say “make it two portions” after choosing a dish.',verifiedFallback:true},false,false);return;
    case 'order':
     if(allowsModelMutation(message)&&await simple())return;
     if(plan.action==='order'&&allowsModelMutation(message)){await search();return}
     await complete({text:'A cart change was not unambiguously specified. Ask which dish and exact change are desired.',actions:['cart']});return;
    case 'remove':{const r=allowsModelMutation(message)?await removeRequest(message,call,lang):null;if(r){invalidateOptions();await complete(r)}else await complete({text:'Ask for the exact cart item to remove.',actions:['cart']});return}
    case 'cart_quote':case 'cart':await complete({...await readCart(call,lang),preservePreview:true,verifiedFallback:true});return;
    case 'recall':await complete(recall());return;
    case 'dismiss_suggestions':{
     invalidateOptions();remembered.memory.lastSuccessful=null;remembered.memory.referenceHistory=[];
     await complete({text:'The remembered suggestion batches were cleared. Saved settings and chat constraints are still in effect.',replyFacts:{suggestionsCleared:true},verifiedFallback:true});return;
    }
    case 'preview':await complete(/\b(?:review|preview|checkout|check out|confirm|place order)\b/i.test(message)?await previewCart(call,lang):await readCart(call,lang));return;
    case 'order_history':await readOrderHistory();return;
    case 'track':{
     const latest=await db.order.findFirst({where:{userId:user.id},orderBy:{createdAt:'desc'},select:{id:true}});
     const order=latest?await call('track_order',{order_id:latest.id}):null;
     await complete({text:order?.order_id?trackingReply(lang,order.restaurant_name,order.status,order.eta_minutes):tr(lang,'You have no orders yet.'),actions:['orders']});return;
    }
    case 'cancel':{
     if(!/^cancel (?:my|the|latest) order[.!?]*$/i.test(message)){await complete({text:'Ask for explicit cancellation of the latest order.',actions:['orders']});return}
     const latest=await db.order.findFirst({where:{userId:user.id},orderBy:{createdAt:'desc'},select:{id:true}});
     const result=latest?await call('cancel_order',{order_id:latest.id}):null;
     await complete({text:result?.status==='CANCELLED'?'Latest order cancellation verified.':'Cancellation was not completed.',actions:['orders']});return;
    }
    case 'meal_plan':{
     const people=plan.people??priorMeal?.people;
     const courses=plan.courses??priorMeal?.courses;
     const spice=plan.spice??priorMeal?.spice_level;
     const request=planEdit(message,priorMeal)??parsePlan(message)??(people&&courses?.length?{people,courses,...(courses.includes('main')&&spice?{spice_level:spice}:{})}:null);
     const outcome=request?await runMealPlan(request,call,lang):clarifyPlan(lang);
     await complete({...outcome,verifiedFallback:true});return;
    }
    case 'meal_select':{const choice=planChoice(message);await complete(choice?await chooseMeal(history.at(-1)?.plans?.[Number(choice)-1],call,lang):clarifyPlan(lang));return}
    case 'context':{const phrases={usual:'my usual',weather:'weather recommendations',time:'meal for this time',surprise:'surprise me'};await complete(await contextual(user,phrases[plan.context??'time'],call,lang)??{text:'Ask what meal or preference the user wants.'});return}
    case 'help':{const help=guideReply(message,lang);await complete(help?{...help,verifiedFallback:true}:{text:'Explain relevant supported app functionality without inventing features.'});return}
    case 'clarify':if(remembered.memory.searching&&plan.clarify_field){offerDecision(remembered.memory,profileKey,plan.clarify_field);await complete({text:'A search clarification is needed. A validated question follows.',verifiedFallback:true},false,false);return}
    case 'answer':
     await complete(plan.action==='clarify'
      ?{text:'Ask one focused clarification about the user request. Suggested question: '+(plan.question??'Identify the missing information.'),preservePreview:true}
      :{text:'Respond naturally without inventing catalogue or account facts.',replyFacts:{conversation:safeHistory.slice(-4).map(turn=>({role:turn.role,content:turn.content.slice(0,600)}))},preservePreview:true});
     return;
   }
  }
  if(process.env.NODE_ENV==='production'&&process.env.GENIE_AGENT_MODE!=='offline'){setRoute('llm_not_configured');await complete({text:tr(lang,'I could not finish that request. No order was placed. Please try again or review your cart.')},false,false);return}
  const guide=guideReply(message,lang);if(guide){setRoute('app_guidance');await complete(guide);return}
  if(/^(?:where(?:'s| is) my order|track (?:my|the) order|(?:what is |what's )?(?:my )?order status|is my order on the way)[.!?\s]*$/i.test(message)){
   const latest=await db.order.findFirst({where:{userId:user.id},orderBy:{createdAt:'desc'},select:{id:true}});
   const order=latest?await call('track_order',{order_id:latest.id}) as {order_id?:string;status?:string;restaurant_name?:string;eta_minutes?:number}:null;
   const t=!latest?tr(lang,'You have no orders yet.'):order?.order_id&&order.status&&order.restaurant_name?trackingReply(lang,order.restaurant_name,order.status,order.eta_minutes):tr(lang,'I could not retrieve your order status. Please try again.');
   await complete({text:t,actions:['orders']});return;
  }
  if(/^review[.!?]*$/i.test(message)){await complete(await readCart(call,lang));return}
  if(/^(?:show|view|check|what(?:'s| is) in|open|read|review) (?:me )?(?:my|the)?\s*cart[.!?]*$/i.test(message)||/^my cart[.!?]*$/i.test(message)){
   await complete(/^review/i.test(message)?await previewCart(call,lang):await readCart(call,lang));return;
  }
  const removal=await removeRequest(message,call,lang);if(removal){invalidateOptions();await complete(removal);return}
  const unsupported=unsupportedAllergens([...user.allergens,...(hard.exclude_allergens??[])]);
  if(unsupported.length){invalidateOptions();recordRefusal('allergy');setRoute('security_refusal');await complete(coverageReply(lang,unsupported));return}
  if(/^(?:preview(?: my| the)? (?:cart|order)|review(?: my| the)? order|checkout|check out)[.!?]*$/i.test(message)){await complete(await previewCart(call,lang));return}
  const last=history.at(-1);
  const choice=planChoice(message);
  if(choice){invalidateOptions();setRoute('meal_selection');await complete(await chooseMeal(last?.plans?.[Number(choice)-1],call,lang));return}
  if(unsupportedExclusion(message)){await complete(exclusionReply(lang),false,false);return}
  const cheaper=cheaperFollowup(message);
  if(cheaper&&last?.plans?.length){
   const price=(Math.round(Math.min(...last.plans.map(p=>p.total))*100)-1)/100;
   if(price>0)hard={...hard,max_price:Math.min(hard.max_price??Infinity,price)};
  }
  const edited=planEdit(message,last?.mealRequest)??(cheaper&&last?.plans?.length?last.mealRequest??null:null);
  if(isPlanIntent(message)||edited){invalidateOptions();setRoute('meal_planner');const request=edited??parsePlan(message);await complete(request?await runMealPlan(request,call,lang):clarifyPlan(lang));return}
  let interpreted:SemanticIntent|undefined;
  if(process.env.GENIE_AGENT_MODE!=='offline'&&(priorOptions??earlier)?.length&&!comparisonIntent(message)&&!refinementIntent(message)&&!quantityFollowup(message)&&!isChoice(message)&&!isDiscovery(message)&&!simpleOrderIntent(message)&&!allowsModelMutation(message)&&!Object.keys(extractConstraints([message])).length){
   const answer=await semanticIntent(message,(priorOptions??earlier)!,history.at(-1)?.content);
   if(answer){interpreted=answer.intent;interpretationUsage={inputTokens:answer.usage.inputTokens??0,outputTokens:answer.usage.outputTokens??0,totalTokens:answer.usage.totalTokens??0};}
  }
  if(interpreted==='review'){await complete(await readCart(call,lang));return}
  const semanticCompare=interpreted?.startsWith('compare_')?interpreted.slice(8) as NonNullable<ReturnType<typeof comparisonIntent>>:null;
  const comparison=comparisonIntent(message)??semanticCompare;
  if(comparison){
   setRoute('dish_comparison');const historical=!priorOptions&&Boolean(earlier);
   // Historical candidates are read-only. Only the relative lower-price goal is
   // ignored for rechecking; all current user constraints still apply.
   const comparisonMemory=historical?{...remembered.memory,preferences:{...remembered.memory.preferences,cheaperThan:undefined}}:remembered.memory;
   const outcome=await compareDishes(message,comparison,priorOptions??earlier,comparisonMemory,hard,call,lang);
   if(historical&&outcome.suggestions?.length){outcome.text=historicalNote(lang)+'\n\n'+outcome.text;if(remembered.memory.preferences.cheaperThan!==undefined){offerDecision(remembered.memory,profileKey,'restore_price');outcome.text+='\n\n'+restoreQuestion(lang)}}
   if(!outcome.suggestions?.length)invalidateOptions();await complete(outcome,historical);return;
  }
  // A refinement changes only the explicitly requested dimension. It never
  // reconstructs the search from the original user utterance.
  const quantity=quantityFollowup(message);
  const hasDiscovery=Boolean(remembered.memory.searching||priorOptions?.length);
  if(((refinementIntent(message)||interpreted==='cheaper'||interpreted==='mild'||interpreted==='more')&&hasDiscovery)||(quantity&&priorOptions?.length)){
   // Quantity changes to an existing cart remain an absolute cart edit.
   const cart=quantity?await call('view_cart',{}):null;
   if(!quantity||Array.isArray(cart?.items)&&cart.items.length===0){
    setRoute('constraint_followup');
    if((cheaper||interpreted==='cheaper')&&(priorOptions??earlier)?.length){remembered.memory.preferences.cheaperThan=Math.min(...(priorOptions??earlier)!.map(s=>s.total_price),remembered.memory.preferences.cheaperThan??Infinity);remembered.memory.preferences.sort_by='price';}
    if(interpreted==='mild')remembered.memory.preferences.spice_level='mild';
    if(quantity)remembered.memory.preferences.quantity=quantity;
    invalidateOptions();
    const args=refinementArgs(remembered.memory,hard,user.budgetPaise/100);
    const outcome=await runDiscovery('Find food',call,lang,args);
    if(outcome.noMatches&&remembered.memory.preferences.cheaperThan!==undefined){
     const question=await recoveryQuestion(remembered.memory,hard,user.budgetPaise/100,profileKey,earlier??priorOptions,(args,eta)=>call('search_restaurants',args,eta),lang);
     if(question)outcome.text=question;
    }
    await complete(outcome);return;
   }
  }
  if(cheaper&&!hasDiscovery){await complete({text:lang==='en'?'Which meal or option should be cheaper? Tell me what you want to compare.':tr(lang,'Which dish would you like to order?')});return}
  if(isChoice(message)){
   const selected=choiceId(message,priorOptions);
   const option=priorOptions?.find(d=>d.dish_id===selected);
   if(!option){invalidateOptions();await complete(staleChoice(lang));return}
   const verified=await refreshOption(option,remembered.memory,hard,call);
   if(!verified){invalidateOptions();await complete(staleChoice(lang));return}
   invalidateOptions();
   await complete(await addChoice(verified.dish_id,call,lang,verified.quantity??1,remembered.memory.preferences.spice_level));return;
  }
  const context=await contextual(user,message,call,lang);if(context){invalidateOptions();setRoute('contextual_memory');await complete(context);return}
  if(isDiscovery(message)){invalidateOptions();remembered.memory.searching=true;setRoute('discovery');const args=discoveryArgs(message);await complete(await runDiscovery(message,call,lang,args?{...args,...hard}:undefined));return}
  const simple=await runSimpleOrder(message,safeHistory.filter(m=>m.role==='user').map(m=>normalizeInput(m.content).text).at(-1),call,lang,hard)??await runCatalogRequest(message,call,lang);
  if(simple){invalidateOptions();remembered.memory.searching=false;if(simple.preview?.items?.length===1)remembered.memory.preferences.spice_level=simple.preview.items[0].spice_level;
   if('budgetConflict' in simple&&simple.budgetConflict){remembered.memory.preferences.quantity=simple.budgetConflict.quantity;remembered.memory.preferences.sort_by='price';delete remembered.memory.preferences.cheaperThan;remembered.memory.pendingAlternative=true;remembered.memory.searching=true;}setRoute((simple as PlanOutcome).suggestions?.length?'adaptive_recovery':'structured_order');await complete(simple);return}
  await complete({text:tr(lang,'I can help you find food, review your cart, explain ordering or track deliveries. Tell me which dish you want, or try a quick action.')});return;
 }finally{if(connected)await client.close().catch(()=>{})}
}
