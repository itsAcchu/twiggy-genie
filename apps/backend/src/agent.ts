import {providerReadRecovery} from './provider-read-recovery';
import {mealDiscoveryPreference,pendingAlternativeAdd} from './meal-discovery-ranking';
import {dishQuoteCeiling} from './cart-quote';
import {selectedDishAttribute,selectedAttributeOption,replacementSearchConstraints} from './cart-reliability';
import {normalizeActionLanguage,contextualIntent,contextualMealHints,casualCatalogueIntent,mealPreservation,explicitNamedAdd,exactNamedReceipt} from './action-language';
import {parseCartQuantityEdit,conversationalQuantityEdit,executeCartQuantityEdit,cartArithmeticRequest,readCartArithmetic} from './cart-quantity';
import {normalizeMealPhrases,explicitCourseCounts} from './meal-phrases';
import {groupClarification} from './group-clarification';
import {semanticRefinement,applySemanticRefinement} from './semantic-refinement';
import {rememberedSelection,referenceComparison} from './remembered-selection';
import {rememberPresentation,presentedOptions} from './intelligence';
import {explicitConfirmation,declineCheckout,stalePreviewRequest,latestOrderQuestion,trackingScope,quantityAlternativeRequest} from './checkout-intelligence';
import {budgetEditNote,budgetEdit,contextualBudgetEdit,deliveryEdit,betterRating,applyBudgetEdit,applyDeliveryEdit,sessionOrderQuestion,validSearchReceipt,localCopy} from './constraint-refinement';
import {verifiedRecall,publicSearchPreferences} from './memory-recall';
import {conversationGoal,applyConversationGoal,baseDish,rankGoal,goalNote,inferredCrispness,selectionReason,similarFaster,alternativeText} from './conversation-goal';
import {resolveIntent} from './intent-resolver';
import {TurnExecution} from './agent-execution';
import {InferenceScope,InferenceError} from './inference-gateway';
import {asksOrderableNow,wantsMenuPreview} from './availability';
import {addressChangeRequest,collectAddress,hasUnitOrHouse,looksLikeAddress} from './checkout-address';
import {entityQuery,maxSeenDishes,requestedBrowseCity,requestsNonveg,requestsEggCategory,searchControls} from './search-compiler';
import {explicitPreferenceReset,feedbackUpdate,previousSuggestions,updatePreference} from './personalization';
import {menuBrowseCount,discoveryCount,knownDiscovery,constraintOnlyDiscovery,applyKnownDiscovery,resolveReview,reviewOptions,pendingReview,pendingReviewMutation,focusedOption,recommendedOption,selectionWithFocus,plannedCartSelection,namedSelectionTarget,uniqueNamedSelection} from './dialogue-router';
import {anySpice,dropSearchPrice,applySearchPlan,clarification,clarificationFacts,clarificationQuestion,resolveClarification,searchYes} from './live-dialogue';
import {compileSearch,verifiedConstraints} from './search-compiler';
import {adaptiveRecovery,recoveryConsent} from './adaptive-recovery';
import {planWithLlm,providerFailure,renderWithLlm,llmEnabled,candidateFacts,comparisonRefs,comparisonDeltas,type Usage,type LlmPlan} from './llm-orchestrator';
import {referenceBatches,mergeConstraints,moreFollowup} from './intelligence';
import {normalizeInput} from './input-language';
import {verifiedRoutingEnabled,cartReadRequest,checkoutPreviewRequest,activeMealTurn,memoryRecallRequest,originalBudgetQuestion,mealRoutingEnabled} from './conversation-routing';
import {resolveMealAction,executeMealAction,mealContext as resolveMealContext} from './meal-action-routing';
import {turnRecorder,registerActive} from './turn-observations';
import type {GuardKind} from '../../../packages/guide/intelligence-dashboard';
import {securityIntent,securityReply,unresolvedReply} from './security-intent';
import {contextual} from './contextual';
import {Client} from '@modelcontextprotocol/sdk/client/index.js';
import {StreamableHTTPClientTransport} from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import {atomic,db} from './db';
import {User,Prisma} from '@prisma/client';
import {rememberConstraints,liveConstraints,isPlanIntent,parsePlan,planEdit,cheaperFollowup,spiceFollowup,relativeHeatFollowup,refinementIntent,quantityFollowup,portionQuote,refinementArgs,activeOptions,historicalOptions,pendingDecision,offerDecision,applyDecision,setOptions,planChoice,chooseMeal,runMealPlan,clarifyPlan,type PlanOutcome} from './intelligence';
import {recoveryQuestion,explicitRestore,historicalNote,restoreQuestion,declinedDecision,clarifyConstraint,explicitEta,relativeEta} from './recovery';
import {semanticIntent,type SemanticIntent} from './semantic-intent';
import {simpleOrderIntent} from './order-flow';
import {comparisonIntent,compareDishes,refreshOption,explicitPairComparison,pairRecommendation,comparisonReplacement} from './dish-comparison';
import {rememberComparison,comparedPair,comparedReplacement} from './intelligence';
import {evidence,strongerDiet} from './meal-planner';
import {approveHighValue,confirmationDetails,orders,track} from './commerce';
import {fail,normalizeAllergens,unsupportedAllergens,sha,extractConstraints} from './policy';
import {budgetConflict,runSimpleOrder} from './order-flow';
import {catalogSelection,namedDishDiscovery,runCatalogRequest} from './catalog-order';
import {structuredCatalogueIntent,namedAllergyConflict} from './structured-catalogue';
import {genieLanguage,GenieLanguage} from '../../../packages/guide/languages';
import type {GenieSuggestion,MealPlan,MealRequest} from '../../../packages/guide/assistant';
import {tr,languageInstruction,languageCompatible,approvalReply,placedReply,trackingReply,previewReply,spiceReply} from './reply-language';
import {guideReply,helpIntent,subjectiveFoodReply,conversationConstraints,discoveryArgs,isDiscovery,runDiscovery,useVerifiedDiscoveryReply,allowsModelMutation,isChoice,choiceId,explicitSelection,staleChoice,addChoice,previewCart,readCart,noPending,unsupportedExclusion,exclusionReply,coverageReply,removeRequest,type AssistantOutcome} from './genie-assistance';
type Emit=(event:string,data:unknown)=>void;
type Message={role:'user'|'assistant';content:string;addressTurn?:true;menuClosed?:true;suggestions?:GenieSuggestion[];plans?:MealPlan[];mealRequest?:MealRequest;mealOrigin?:MealRequest};
const orderHistoryQuestion=/^(?:(?:please )?(?:show|list|pull up|open|view)(?: me)? (?:my |the )?|(?:what are my )?)(?:past (?:orders|purchases)|(?:order )?history|(?:previous |recent )?orders|oreders)[.?!]*$/i;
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
 const execution=new TurnExecution(signal,(phase,label)=>emit('agent_transition',{phase,label}));
 const conversation=input.conversation_id?await db.conversation.findFirst({where:{id:input.conversation_id,userId:user.id}}):await db.conversation.create({data:{userId:user.id}});
 if(!conversation)fail('NOT_FOUND','Conversation not found',404);
 const c=conversation!;emit('conversation',{id:c.id});
 const history=(Array.isArray(c.history)?c.history:[]) as Message[];
 let memoryToSave:Prisma.InputJsonValue|undefined;
 let addressTurn=false;
 let menuClosed=false;
 const persist=async(text:string,pending:string|null=null,first=false,suggestions?:GenieSuggestion[],plans?:MealPlan[],mealRequest?:MealRequest,mealOrigin?:MealRequest)=>{
  execution.commit();
  await atomic(async tx=>{const saved=await tx.conversation.updateMany({where:{id:c.id,updatedAt:c.updatedAt},data:{history:[...history.slice(-18),{role:'user',content:input.message,...(addressTurn?{addressTurn:true}:{})},{role:'assistant',content:text,...(addressTurn?{addressTurn:true}:{}),...(menuClosed?{menuClosed:true}:{}),...(suggestions?.length?{suggestions}:{}),...(plans?.length?{plans}:{}),...(mealRequest?{mealRequest}:{}),...(mealOrigin?{mealOrigin}:{})}] as Prisma.InputJsonValue,pendingConfirmationId:pending,highValueFirstApproved:first,...(memoryToSave?{constraintMemory:memoryToSave}:{})}});
  if(saved.count!==1)fail('CONVERSATION_CHANGED','This conversation changed during the request. Check the current cart and try again.',409);
   if(c.pendingConfirmationId&&pending!==c.pendingConfirmationId){
    await tx.confirmation.updateMany({where:{id:c.pendingConfirmationId,userId:user.id,usedAt:null,expiresAt:{gt:new Date()},payment:null},data:{expiresAt:new Date()}});
   }
  });
  if(!pending)emit('checkout_state',{active:false});
  execution.done();
 };
 const live=llmEnabled();
 const verified=verifiedRoutingEnabled(live,process.env);
 const savedPreferences=verified?await db.geniePreference.findUnique({where:{userId:user.id},select:{spice:true,replyStyle:true}}):null;
 let interpretationUsage={inputTokens:0,outputTokens:0,totalTokens:0};
 let usageKnown=true,estimatedCostUSD:number|null=0;
 const zeroUsage=()=>emit('usage',{...interpretationUsage,usageKnown,estimatedCostUSD});
 const addUsage=(u:Usage)=>{interpretationUsage.inputTokens+=u.inputTokens;interpretationUsage.outputTokens+=u.outputTokens;interpretationUsage.totalTokens+=u.totalTokens};
 const inference=new InferenceScope({signal,onAttempt:a=>{if(a.usage)addUsage(a.usage);else usageKnown=false;estimatedCostUSD=estimatedCostUSD===null||a.estimatedCostUSD==null?null:estimatedCostUSD+a.estimatedCostUSD;emit('provider_attempt',a)}});
 const complete=async(result:PlanOutcome,historical=false,compose=true,preserveBatch=false)=>{
  execution.compose();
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
   if(verified&&result.comparedDishes?.length)delete card.recommended_reason;
   return card;
  });
  if(suggestions?.length&&!historical&&!preserveBatch){setOptions(remembered.memory,suggestions,profileKey);if(suggestions.some(d=>d.recommended_reason))recordRecommendation(suggestions);remembered.memory.searching=true;remembered.memory.preferences.quantity=suggestions[0].quantity??1;memoryToSave=remembered.memory as Prisma.InputJsonValue;}
  // Comparisons freshly verify their own candidates, including historical
  // ones. Preserve exactly the options the assistant discussed without
  // reactivating old cards or silently changing current search preferences.
  if(verified&&result.comparedDishes?.length&&!menuOnly&&!outsideCity&&!browseCity){
   rememberPresentation(remembered.memory,result.comparedDishes,profileKey,Date.now(),true);
   memoryToSave=remembered.memory as Prisma.InputJsonValue;
  }
  if(result.discovery&&suggestions?.length){
   remembered.memory.searchPage={key:searchPageKey(),size:result.discovery.count,menuOnly:result.discovery.menuOnly,
    shown:[...new Set([...result.discovery.excluded,...suggestions.map(d=>d.dish_id)])].slice(0,maxSeenDishes),expiresAt:Date.now()+30*60_000};
   memoryToSave=remembered.memory as Prisma.InputJsonValue;
  }
  if(!verified&&result.noMatches&&!remembered.memory.decision)offerDecision(remembered.memory,profileKey,'clarify_constraint');
  if(result.preview||result.mealRequest||result.plans?.length){invalidateOptions();remembered.memory.searching=false;remembered.memory.pendingAlternative=false;}
  if(result.mealRequest){remembered.memory.comparison=null;remembered.memory.decision=null;remembered.memory.searchPage=undefined;}
  if(result.noMatches)remembered.memory.comparison=null;
  const pendingEvents:Array<[string,unknown]>=[];
  const outcomeEvent:Emit=(event,data)=>{pendingEvents.push([event,data])};
  if(!suggestions?.length&&!activeOptions(remembered.memory))outcomeEvent('suggestion_state',{active:false});
  if(result.preview)outcomeEvent('preview',result.preview);
  if(suggestions?.length)outcomeEvent(menuOnly?'menu_suggestions':historical&&verified?'historical_suggestions':'suggestions',suggestions);
  if(historical&&!verified)outcomeEvent('suggestion_state',{active:false});
  if(result.plans?.length)outcomeEvent('meal_plans',result.plans);
  if(result.actions?.length)outcomeEvent('actions',result.actions);
  let text=result.text;
  if(live&&compose&&useVerifiedDiscoveryReply(process.env.GENIE_REPLY_MODE,result)){compose=false;emit('reply_mode',{mode:'verified_template'});}
  if((verified&&!live)||result.replyFacts?.inconclusiveSearch)compose=false;
  if(result.recovery)outcomeEvent('recovery',result.recovery);
  const question=!result.replyFacts?.verifiedRecall&&!result.replyFacts?.transparentRead&&verified&&memoryToSave!==undefined&&clarification(remembered.memory.decision??undefined)?remembered.memory.decision:undefined;
  if(question)outcomeEvent('clarification',clarificationFacts(question));
  if(live&&compose&&!result.preview&&!mutationSucceeded&&!result.replyFacts?.availability&&(!result.replyFacts?.eggSearchEmpty||result.recovery?.proposal)&&(!remembered.memory.decision||Boolean(result.recovery)||question)){
   const dishes=(rows?:GenieSuggestion[])=>rows?.map(({dish_id,...dish})=>({
    name:dish.name,restaurant:dish.restaurant_name,unitPrice:dish.price,totalIncludingDelivery:dish.total_price,
    eta:dish.eta_minutes,rating:dish.rating,distanceKm:dish.distance_km,spice:dish.spice_level,diet:dish.diet,
    allergens:dish.allergens,allergenDataComplete:dish.allergen_data_complete,quantity:dish.quantity??1,
   }));
   const menuDetails=result.reviewedDishes?.length?await db.dish.findMany({
    where:{id:{in:result.reviewedDishes.map(d=>d.dish_id)}},
    select:{name:true,ingredients:true,cuisine:true},
   }):undefined;
   const structured=result.replyFacts||result.comparedDishes?.length||result.reviewedDishes?.length||suggestions?.length||result.recovery;
   const memoryResponse=Boolean(result.replyFacts?.preferenceChange||result.replyFacts?.pastSuggestions);
   const facts={replyStyle:savedPreferences?.replyStyle,summary:structured?undefined:result.text,details:result.replyFacts,menuDetails,comparedDishes:dishes(result.comparedDishes),transaction:result.preview?'preview':mutationSucceeded?'cart_updated':'none',cartRead:cartRead&&Boolean(result.replyFacts?.cart),constraints:memoryResponse?undefined:hard,preferences:memoryResponse?undefined:publicSearchPreferences(remembered.memory.preferences),profile:memoryResponse?undefined:{allergens:user.allergens,budget:user.budgetPaise/100,city:user.city},historical,searchCity:browseCity??user.city,requestedDishDiet:remembered.memory.preferences.dish_diet,reviewedDishes:dishes(result.reviewedDishes),options:dishes(suggestions),differences:comparisonDeltas(result.comparedDishes),recovery:result.recovery,pendingQuestion:question?clarificationFacts(question):result.recovery?.proposal?{kind:result.recovery.proposal.kind,eta:result.recovery.proposal.eta,spice:result.recovery.proposal.spice}:null,preview:result.preview?{total:result.preview.total,eta:result.preview.eta_minutes,items:result.preview.items.map((i:any)=>({name:i.name,price:i.price,quantity:i.quantity}))}:undefined,plans:result.plans?.map(p=>({label:p.label,restaurant:p.restaurant_name,subtotal:p.subtotal,deliveryFee:p.delivery_fee,total:p.total,eta:p.eta_minutes,items:p.items.map(i=>({name:i.name,course:i.course,unitPrice:i.price,quantity:i.quantity}))}))};
   const previousQuestion=result.reviewedDishes?.length&&pendingReview(priorState.memory,profileKey,normalized)?safeHistory.filter(turn=>turn.role==='user').at(-1)?.content.slice(0,600):undefined;
   let rendered=false;
   // Retry a rejected narrative once using the same verified facts. Never
   // replay the planner, MCP mutations, or any consent/checkout operation.
   try{for(let attempt=0;attempt<2;attempt++){const r=await renderWithLlm(input.message,facts,lang,attempt>0,previousQuestion,inference);if(r.text){text=r.text;rendered=true;break}emit('model_status',{stage:'narrator',status:'rejected',attempt:attempt+1,reason:r.rejection})}}
   catch(e){emit('model_status',{stage:'narrator',status:'provider_error',reason:providerFailure(e),...(e instanceof InferenceError&&e.retryAfterMs!==undefined?{retryAfterMs:e.retryAfterMs}:{})})}
   if(rendered)emit('model_status',{stage:'narrator',status:'ok'});
   else{setRoute('llm_response_unavailable');emit('model_status',{stage:'narrator',status:'fallback'});
    if(!result.verifiedFallback&&!result.recovery&&!result.noMatches&&!suggestions?.length&&!result.reviewedDishes?.length&&!result.comparedDishes?.length&&!result.plans?.length)text=tr(lang,'I could not finish that request. No order was placed. Please try again or review your cart.');
    if(result.recovery?.proposal){const d=result.recovery.proposal.candidate;text=lang==='en'?`No exact match. A conditional alternative is ${d.name}, ₹${d.price}, estimated ${d.eta} minutes. Your current requirements and cart are unchanged.`:result.text}
   }
   if(result.recovery?.proposal&&remembered.memory.decision)text+='\n\n'+recoveryConsent(remembered.memory.decision,lang);
   else if(question){const exact=clarificationQuestion(question,lang);text=rendered?text+'\n\n'+exact:exact}
  }
  if(verified&&!compose&&!result.replyFacts?.verifiedRecall){
   if(result.recovery?.proposal&&remembered.memory.decision){const d=result.recovery.proposal.candidate;text=(lang==='en'?'No exact match. A conditional alternative (not added):':lang==='hi'?'सटीक विकल्प नहीं मिला। एक सशर्त विकल्प (जोड़ा नहीं गया):':lang==='kn'?'ನಿಖರ ಆಯ್ಕೆ ಸಿಗಲಿಲ್ಲ. ಷರತ್ತುಬದ್ಧ ಆಯ್ಕೆ (ಸೇರಿಸಲಾಗಿಲ್ಲ):':'Exact match nahi mila. Ek conditional option (add nahi kiya):')+'\n\n'+d.name+' · ₹'+d.price+' · '+d.eta+' min · '+spiceReply(lang,d.spice)+'\n\n'+recoveryConsent(remembered.memory.decision,lang);}
   else if(question)text=(result.noMatches?result.text+'\n\n':'')+clarificationQuestion(question,lang);
  }
  const keepPreview=Boolean(result.preservePreview&&c.pendingConfirmationId&&!mutationSucceeded
   &&stable(hard)===stable(priorState.hard));
  await persist(text,result.preview?.confirmation_id??(keepPreview?c.pendingConfirmationId:null),keepPreview&&c.highValueFirstApproved,suggestions,result.plans,result.mealRequest,result.mealOrigin);
  for(const [event,data] of pendingEvents)emit(event,data);
  emit('text',{delta:text});zeroUsage();
 };
 const client=new Client({name:'genie-web-agent',version:'1.0.0'});
 const transport=new StreamableHTTPClientTransport(new URL(process.env.MCP_INTERNAL_URL??'http://127.0.0.1:'+(process.env.PORT??'3001')+'/mcp'),{requestInit:{headers:{Authorization:'Bearer '+token}}});
 let connected:Promise<void>|undefined;
 const connect=()=>connected??=(client.connect(transport));
 let mutationSucceeded=false,cartRead=false;
 const parsed=normalizeInput(input.message);
 const normalized=normalizeMealPhrases(normalizeActionLanguage(parsed.text));
 // Rejected requests are persisted for display/audit, but not fed back into
 // model history or meal constraints. Their paired responses are excluded too.
 const safeHistory=history.filter((m,i)=>{if(m.addressTurn)return false;const source=m.role==='user'?m:history[i-1];return !source||source.role!=='user'||!(securityIntent(source.content)||securityIntent(normalizeInput(source.content).text))});
 const routedMeal=mealRoutingEnabled(verified,process.env)?resolveMealAction(normalized,history):null;
 const readState=verified||routedMeal?liveConstraints:rememberConstraints;
 const remembered=readState(c.constraintMemory,safeHistory.filter(m=>m.role==='user').map(m=>normalizeMealPhrases(normalizeInput(m.content).text)),normalized+(routedMeal?.kind==='followup'?mealPreservation(normalized).constraints:''));
 let hard=remembered.hard;
 // Reuse only a versioned, unexpired batch. Legacy conversations need a fresh search.
 const profileKey=sha(JSON.stringify([user.id,user.city,user.diet,normalizeAllergens(user.allergens),user.budgetPaise,user.latitude,user.longitude,user.address]));
 const priorState=readState(c.constraintMemory,[], '');
 // Suggestions from this account's retained chat transcript and verified
 // reference batches are read-only novelty hints, never purchase receipts.
 const shownNames=()=>[...new Set([
  ...safeHistory.filter(m=>m.role==='assistant').flatMap(m=>Array.isArray(m.suggestions)?m.suggestions.map(d=>d?.name):[]),
  ...referenceBatches(priorState.memory,profileKey).flatMap(batch=>batch.map(d=>d.name)),
 ].filter((name):name is string=>typeof name==='string'&&name.trim().length>0))];

 const preferMeal=verified&&mealDiscoveryPreference([...safeHistory.filter(m=>m.role==='user').map(m=>m.content),input.message]);
 const priorOptions=activeOptions(verified?priorState.memory:remembered.memory,Date.now(),profileKey);
 const earlier=historicalOptions(remembered.memory,Date.now(),profileKey);
 const decision=pendingDecision(remembered.memory,profileKey);
 const invalidateOptions=()=>{setOptions(remembered.memory);emit('suggestion_state',{active:false});};
 const searches=new Map<string,any>(),added=new Set<string>();
 // Pass the account cap into the verified meal quote as well as enforcing it
 // in commerce. A tighter tool-specific cap (e.g. a hypothetical drop) wins.
 const mealCall=async(name:string,args:Record<string,unknown>)=>call(name,{...args,max_price:Math.min(user.budgetPaise/100,hard.max_price??Infinity,typeof args.max_price==='number'?args.max_price:Infinity)});
 async function call(name:string,args:Record<string,unknown>,probeEta?:number){
  const effectiveHard=name==='search_restaurants'&&probeEta!==undefined?{...hard,max_eta_minutes:probeEta}:hard;
  if(['search_restaurants','add_to_cart','update_cart','replace_cart_item','preview_order','plan_meal','add_meal_to_cart'].includes(name)){const incoming=args;args={...args,...effectiveHard};if(incoming.diet||effectiveHard.diet)args.diet=strongerDiet(incoming.diet as any,effectiveHard.diet);if(effectiveHard.max_price&&typeof incoming.max_price==='number')args.max_price=Math.min(effectiveHard.max_price,incoming.max_price);if(effectiveHard.max_eta_minutes&&typeof incoming.max_eta_minutes==='number')args.max_eta_minutes=Math.min(effectiveHard.max_eta_minutes,incoming.max_eta_minutes);if(effectiveHard.exclude_allergens)args.exclude_allergens=normalizeAllergens([...effectiveHard.exclude_allergens,...(Array.isArray(incoming.exclude_allergens)?incoming.exclude_allergens as string[]:[])]);}
  if(['add_to_cart','replace_cart_item'].includes(name)){const limit=dishQuoteCeiling(remembered.memory.preferences.cheaperThan,typeof args.max_dish_total_paise==='number'?args.max_dish_total_paise:undefined);if(limit!==undefined){if(limit<0)return {error:true,details:'No positive price meets the relative price objective'};args.max_dish_total_paise=limit;}}
  if(verified&&name==='search_restaurants')args=compileSearch(args);
  const key=name+':'+stable(args);
  if(name==='search_restaurants'&&searches.has(key))return searches.get(key);
  // An additive tool must not be replayed in a single agent turn. To change
  // quantity, the model must inspect the cart and use an absolute update.
  const dishId=String(args.dish_id??'');
  if(name==='add_to_cart'&&added.has(dishId))return {error:true,details:'Dish already added this turn. Use view_cart and update_cart to change quantity.'};
  await connect();
  args=execution.prepare(name,args);
  const start=Date.now();emit('tool_start',{name,args});
  try{
   const result=await client.callTool({name,arguments:args},undefined,{timeout:15000});
   const value=result.structuredContent??result.content;
   const success=!result.isError;
   if(success&&name==='search_restaurants'&&!validSearchReceipt(value,args,user)){
    execution.observe(name,args,value,false);emit('tool_end',{name,success:false,duration_ms:Date.now()-start});return {error:true,details:'Search receipt failed independent constraint validation'};
   }
   execution.observe(name,args,value,success);emit('tool_end',{name,success,result:value,duration_ms:Date.now()-start});
   if(!success)return {error:true,details:value};
   if(name==='search_restaurants')searches.set(key,value);
   if(name==='add_to_cart')added.add(dishId);
   if(cartMutations.has(name))mutationSucceeded=true;
   if(name==='view_cart')cartRead=true;
   return value;
  }catch(e){execution.failed(name);emit('tool_end',{name,success:false,duration_ms:Date.now()-start});throw e}
 }
 function recall(originalOnly=false):PlanOutcome{
  return {text:verifiedRecall(remembered.memory,hard,{budget:user.budgetPaise/100,diet:user.diet,allergens:user.allergens},lang,originalOnly),replyFacts:{verifiedRecall:true},actions:['profile'],verifiedFallback:true,preservePreview:true};
 }
 async function readOrderHistory(latestOnly=false){
  const latest=latestOnly?await db.order.findFirst({where:{userId:user.id},orderBy:[{createdAt:'desc'},{id:'desc'}],select:{id:true}}):null;
  const rows=latestOnly?(latest?[await track(user.id,latest.id)]:[]):(await orders(user.id)).slice(0,5);
  const history=rows.map(order=>({
   id:order.order_id,restaurant:order.restaurant_name,status:order.status,totalIncludingDelivery:order.total,createdAt:order.created_at,
   items:order.items.map(({name,quantity})=>({name,quantity})),
  }));
  const label=latestOnly?localCopy(lang,'Your latest account order:','आपके खाते का सबसे हाल का ऑर्डर:','ನಿಮ್ಮ ಖಾತೆಯ ಇತ್ತೀಚಿನ ಆರ್ಡರ್:'):localCopy(lang,'Recent orders on your account (not necessarily from this chat):','आपके खाते के हाल के ऑर्डर (ज़रूरी नहीं कि इस चैट के हों):','ನಿಮ್ಮ ಖಾತೆಯ ಇತ್ತೀಚಿನ ಆರ್ಡರ್‌ಗಳು (ಈ ಚಾಟ್‌ನಿಂದಲೇ ಆಗಿರಬೇಕಿಲ್ಲ):');
  await complete({
   text:history.length?label+'\n\n'+history.map(o=>'- '+o.items.map(i=>i.quantity+' × '+i.name).join(', ')+' — '+o.restaurant+' · ₹'+o.totalIncludingDelivery+' · '+o.status+(latestOnly?' · '+o.id:'')).join('\n'):tr(lang,'You have no orders yet.'),
   actions:['orders'],replyFacts:{orderHistory:history},verifiedFallback:true,preservePreview:true,
  },false,false,true);
 }
 async function trackScoped(scope:'session'|'account'|'context'){
  const ids=priorState.memory.sessionOrderIds??[];
  const session=scope!=='account'&&ids.length?await db.order.findFirst({where:{userId:user.id,id:{in:ids}},orderBy:[{createdAt:'desc'},{id:'desc'}],select:{id:true}}):null;
  const cart=scope==='context'?await db.cart.findUnique({where:{userId:user.id},select:{_count:{select:{items:true}}}}):null;
  if(!session&&(scope==='session'||scope==='context'&&Boolean(cart?._count.items))){
   await complete({text:localCopy(lang,'No verified order from this chat is available to track. Your cart is not a placed order. Review and confirm checkout, or ask “Track my latest order” for account history.','इस चैट का कोई सत्यापित ऑर्डर ट्रैक करने के लिए नहीं है। कार्ट ऑर्डर नहीं है। चेकआउट की पुष्टि करें या पिछला ऑर्डर ट्रैक करने को कहें।','ಈ ಚಾಟ್‌ನ ಪರಿಶೀಲಿತ ಆರ್ಡರ್ ಟ್ರ್ಯಾಕ್ ಮಾಡಲು ಇಲ್ಲ. ಕಾರ್ಟ್ ಆರ್ಡರ್ ಅಲ್ಲ. ಚೆಕ್‌ಔಟ್ ಖಚಿತಪಡಿಸಿ ಅಥವಾ ಹಿಂದಿನ ಆರ್ಡರ್ ಟ್ರ್ಯಾಕ್ ಮಾಡಲು ಕೇಳಿ.'),actions:['cart','orders'],verifiedFallback:true,preservePreview:true},false,false,true);return;
  }
  const latest=session??await db.order.findFirst({where:{userId:user.id},orderBy:[{createdAt:'desc'},{id:'desc'}],select:{id:true}});
  const order=latest?await call('track_order',{order_id:latest.id}):null;
  const label=session?localCopy(lang,'Verified order from this chat:','इस चैट का सत्यापित ऑर्डर:','ಈ ಚಾಟ್‌ನ ಪರಿಶೀಲಿತ ಆರ್ಡರ್:'):localCopy(lang,'Latest order on your account (may be from an earlier chat):','आपके खाते का नवीनतम ऑर्डर (पुरानी चैट का हो सकता है):','ನಿಮ್ಮ ಖಾತೆಯ ಇತ್ತೀಚಿನ ಆರ್ಡರ್ (ಹಿಂದಿನ ಚಾಟ್‌ನದ್ದಾಗಿರಬಹುದು):');
  const note=cart?._count.items?localCopy(lang,' Your current cart has not been placed.',' आपका वर्तमान कार्ट ऑर्डर नहीं हुआ है।',' ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಕಾರ್ಟ್ ಆರ್ಡರ್ ಆಗಿಲ್ಲ.'): '';
  const text=!latest?tr(lang,'You have no orders yet.'):order?.order_id&&order.status&&order.restaurant_name?label+'\n\n'+trackingReply(lang,order.restaurant_name,order.status,order.eta_minutes)+ '\n'+order.order_id+note:tr(lang,'I could not retrieve your order status. Please try again.');
  await complete({text,actions:['orders'],verifiedFallback:true,preservePreview:true},false,false,true);
 }
 async function readSessionOrders(){
  const ids=priorState.memory.sessionOrderIds??[];
  const rows=ids.length?await db.order.findMany({where:{userId:user.id,id:{in:ids}},select:{id:true,restaurantName:true,totalPaise:true,status:true},orderBy:{createdAt:'desc'},take:100}):[];
  const text=rows.length?localCopy(lang,'Verified order receipts from this chat:','इस चैट के सत्यापित ऑर्डर:','ಈ ಚಾಟ್‌ನ ಪರಿಶೀಲಿತ ಆರ್ಡರ್‌ಗಳು:')+'\n\n'+rows.map(o=>'- '+o.restaurantName+' · ₹'+o.totalPaise/100+' · '+o.status+' · '+o.id).join('\n'):
   localCopy(lang,'No verified order receipt is recorded in this chat. Your earlier account orders are separate. You can check My orders for all order history.','इस चैट में कोई सत्यापित ऑर्डर रसीद दर्ज नहीं है। आपके पुराने ऑर्डर अलग हैं। सभी ऑर्डर My orders में देखें।','ಈ ಚಾಟ್‌ನಲ್ಲಿ ಪರಿಶೀಲಿತ ಆರ್ಡರ್ ರಸೀದಿ ದಾಖಲಾಗಿಲ್ಲ. ಹಿಂದಿನ ಆರ್ಡರ್‌ಗಳು ಪ್ರತ್ಯೇಕ. ಎಲ್ಲಾ ಆರ್ಡರ್‌ಗಳನ್ನು My orders ನಲ್ಲಿ ನೋಡಿ.');
  await complete({text,actions:['orders'],verifiedFallback:true,preservePreview:true,replyFacts:{sessionOrderCount:rows.length}},false,false,true);
 }
 function recordRecommendation(options?:GenieSuggestion[]){
  const marked=options?.filter(d=>d.recommended_reason)??[];
  const winner=marked.length===1?marked[0]:marked.length===0&&options?.length===1?options[0]:undefined;
  if(!winner||remembered.memory.preferences.browse_city)return undefined;
  if(remembered.memory.active?.options.some(d=>d.dish_id===winner.dish_id))
   remembered.memory.recommendation={dishId:winner.dish_id,profileKey,expiresAt:remembered.memory.active.expiresAt};
  // A historical recommendation is persisted by complete() only after the
  // comparison's exact candidates have been verified and actually presented.
  return winner.name;
 }
 async function personalizedDiscovery(message:string,args:Record<string,unknown>,options?:Parameters<typeof runDiscovery>[4]){
  const spice=savedPreferences?.spice;
  const preferences=remembered.memory.preferences;
  options={...options,preferMeal:preferMeal&&!searchControls(message).sortBy};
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
  return runDiscovery(message,call,lang,{...args,...(page?.menuOnly?{menu_only:true}:{})},{count:count??page?.size,exclude:new Set(previous),more:true,preferMeal});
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
   alternative?.kind==='change_scope'?'Other dishes matched when the named dish or cuisine was removed, without changing the other search limits.':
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
  result.recovery=await adaptiveRecovery(remembered.memory,hard,user.budgetPaise/100,profileKey,(args,eta)=>call('search_restaurants',args,eta),preferMeal);
  result.verifiedFallback=true;
  if(lang==='en'&&!result.recovery.proposal){
   const attempts=result.recovery.attempts;
   result.text=result.text.replace(/ Which preference would you like to change: cuisine, delivery time or spice\? I will keep your allergy and diet protections\./,'');
   if(attempts.length)result.text+=' '+(attempts.some(a=>a.matches===null)?'Some alternative checks could not be verified.':'The bounded alternative checks did not identify a verified candidate.');
  }
  if(!result.recovery.proposal&&!result.replyFacts?.eggSearchEmpty)offerDecision(remembered.memory,profileKey,'clarify_constraint');
  setRoute('llm_adaptive_recovery');
 }
 try{
  const message=normalized.trim();
  const casualQuantity=verified&&!remembered.memory.preferences.browse_city?conversationalQuantityEdit(input.message,priorState.memory.pendingAlternative?priorState.memory.preferences.quantity:undefined):undefined;
  const reference=verified&&!casualQuantity&&!remembered.memory.preferences.browse_city?(rememberedSelection(input.message,priorState.memory,profileKey)??rememberedSelection(message,priorState.memory,profileKey)):undefined;
  const recommends=verified&&!remembered.memory.preferences.browse_city&&referenceComparison(message);
  const cityRequest=requestedBrowseCity(message);
  const shortDish=remembered.memory.searching?entityQuery(message.match(/^([\p{L}][\p{L} -]{2,35}) (?:there|available)\s*[.!?]*$/iu)?.[1]):undefined;
  const namedDishRequest=namedDishDiscovery(message);
  const editDiscovery=Boolean(cityRequest||shortDish||namedDishRequest||remembered.memory.searching&&(anySpice(message)||dropSearchPrice(message)||Boolean(remembered.memory.preferences.browse_city&&spiceFollowup(message))));
  const isReadRequest=!/\b(?:add|remove|order|buy|cancel|checkout|pay|change my address|confirm)\b/i.test(message);
  const explicitSearchEdit=editDiscovery&&isReadRequest;
  const denied=securityIntent(input.message)||securityIntent(message);
  if(denied){if(verified&&priorState.memory.pendingAdd)memoryToSave={...priorState.memory,pendingAdd:null} as Prisma.InputJsonValue;recordRefusal(denied);setRoute('security_refusal');await complete(securityReply(denied,lang),false,false);return}
  // An allergen guarantee is a safety question, not a new exclusion or a
  // request to submit the cart. Do not require a provider or preserve consent.
  if(helpIntent(message)==='safety'){
   setRoute('verified_safety_guidance');execution.resolve({action:'clarify'});
   await complete({...guideReply(message,lang)!,verifiedFallback:true},false,false);return;
  }
  // Consume the ambiguity slot; only a recognized answer can reopen it.
  if(verified&&priorState.memory.pendingAdd){remembered.memory.pendingAdd=null;memoryToSave=remembered.memory as Prisma.InputJsonValue;}
  if(!routedMeal&&cartReadRequest(message)&&(!/estimated delivery time/i.test(message)||c.pendingConfirmationId)){
   setRoute('verified_cart_read');
   const outcome=await readCart(call,lang);await complete({...outcome,replyFacts:{...outcome.replyFacts,transparentRead:true},preservePreview:true,verifiedFallback:true},false,false);return;
  }
  const arithmetic=cartArithmeticRequest(message);
  if(arithmetic){
   setRoute(arithmetic.kind==='balance'?'verified_cart_balance':'verified_portion_quote');
   execution.resolve({action:'cart'});
   const result=await readCartArithmetic(arithmetic,call,Math.min(user.budgetPaise,Math.round((hard.max_price??Infinity)*100)));
   let text:string;
   if(result.kind==='balance'){
    const b=result.budgetPaise/100,t=result.totalPaise/100,r=result.remainingPaise/100;
    text=localCopy(lang,`Active budget: ₹${b}. Cart including delivery: ₹${t}. Remaining budget: **₹${r}**.`,`बजट: ₹${b}। डिलीवरी सहित कार्ट: ₹${t}। बाकी बजट: ₹${r}।`,`ಬಜೆಟ್: ₹${b}. ವಿತರಣೆ ಸೇರಿದಂತೆ ಕಾರ್ಟ್: ₹${t}. ಉಳಿದ ಬಜೆಟ್: ₹${r}.`);
   }else if(result.kind==='hypothetical'){
    const {item,quantity,totalPaise,budgetPaise,deliveryPaise}=result;
    const total=totalPaise/100,budget=budgetPaise/100,fee=deliveryPaise/100,subtotal=(totalPaise-deliveryPaise)/100;
    const diff=Math.abs(budgetPaise-totalPaise)/100;
    text=localCopy(lang,`${quantity} × ${item.name} would cost ₹${subtotal} + ₹${fee} delivery = **₹${total}**. ${totalPaise>budgetPaise?`That exceeds your ₹${budget} budget by ₹${diff}.`:`That fits your ₹${budget} budget, leaving ₹${diff}.`} Your cart is unchanged.`,`${quantity} × ${item.name}: डिलीवरी सहित ₹${total}। बजट ₹${budget}। कार्ट नहीं बदला।`,`${quantity} × ${item.name}: ವಿತರಣೆ ಸೇರಿದಂತೆ ₹${total}. ಬಜೆಟ್ ₹${budget}. ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ.`);
   }else text=result.kind==='empty'?tr(lang,'Your cart is empty. Choose a dish first.'):result.kind==='ambiguous'?tr(lang,'Which cart item should I quote for that quantity?'):tr(lang,'I could not read your cart. Please try again.');
   await complete({text,actions:['cart'],preservePreview:true,verifiedFallback:true,replyFacts:{transparentRead:true}},false,false,true);return;
  }
  const attribute=verified?selectedDishAttribute(message):undefined;
  if(attribute){
   if(unsupportedAllergens([...user.allergens,...(hard.exclude_allergens??[])]).length){recordRefusal('allergy');await complete(coverageReply(lang,unsupportedAllergens([...user.allergens,...(hard.exclude_allergens??[])])),false,false);return;}
   setRoute('verified_dish_attribute');execution.resolve({action:'review'});
   const option=selectedAttributeOption(priorState.memory,profileKey);
   if(!option||remembered.memory.preferences.browse_city){
    await complete({text:localCopy(lang,'Which dish do you mean? Choose a current option or search again.','कौन सा व्यंजन? वर्तमान विकल्प चुनें या फिर खोजें।','ಯಾವ ತಿನಿಸು? ಪ್ರಸ್ತುತ ಆಯ್ಕೆಯನ್ನು ಆರಿಸಿ ಅಥವಾ ಮತ್ತೆ ಹುಡುಕಿ.'),preservePreview:true,verifiedFallback:true,replyFacts:{transparentRead:true}},false,false,true);return;
   }
   const fresh=await refreshOption(option,remembered.memory,hard,call);
   if(!fresh){await complete({...staleChoice(lang),preservePreview:true,verifiedFallback:true,replyFacts:{transparentRead:true}},false,false,true);return;}
   const detail=attribute==='spice'?localCopy(lang,'Listed spice level:','दर्ज तीखापन:','ದಾಖಲಾದ ಖಾರ:')+' '+spiceReply(lang,fresh.spice_level)
    :attribute==='price'?localCopy(lang,'Total including delivery:','डिलीवरी सहित कुल:','ವಿತರಣೆ ಸೇರಿದಂತೆ ಒಟ್ಟು:')+' ₹'+fresh.total_price
    :attribute==='eta'?localCopy(lang,'Estimated delivery:','अनुमानित डिलीवरी:','ಅಂದಾಜು ವಿತರಣೆ:')+' '+fresh.eta_minutes+' min'
    :localCopy(lang,'Catalogue rating:','कैटलॉग रेटिंग:','ಕ್ಯಾಟಲಾಗ್ ರೇಟಿಂಗ್:')+' '+(fresh.rating===undefined?tr(lang,'Not available'):fresh.rating+'/5');
   await complete({text:fresh.name+' — '+detail+'.',preservePreview:true,verifiedFallback:true,replyFacts:{transparentRead:true}},false,false,true);return;
  }
  if(declineCheckout(message)||(c.pendingConfirmationId&&negative.test(message))){
   memoryToSave=remembered.memory as Prisma.InputJsonValue;remembered.memory.decision=null;remembered.memory.pendingAlternative=false;invalidateOptions();
   setRoute('verified_checkout_declined');
   await complete({text:localCopy(lang,'I will not submit an order from this request. Your checkout preview is closed; your cart is unchanged. Ask me to review it when you are ready.','मैं इस अनुरोध से ऑर्डर नहीं करूँगा। चेकआउट पूर्वावलोकन बंद है; कार्ट नहीं बदला। तैयार होने पर समीक्षा करने को कहें।','ಈ ವಿನಂತಿಯಿಂದ ಆರ್ಡರ್ ಮಾಡುವುದಿಲ್ಲ. ಚೆಕ್‌ಔಟ್ ಪೂರ್ವವೀಕ್ಷಣೆ ಮುಚ್ಚಲಾಗಿದೆ; ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ. ಸಿದ್ಧವಾದಾಗ ಪರಿಶೀಲಿಸಲು ಕೇಳಿ.'),actions:['cart'],verifiedFallback:true},false,false);return;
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
  const checkoutConfirm=!input.message.includes('?')&&explicitConfirmation(message);
  async function confirmCurrentCheckout(checkoutConfirm:boolean){
   setRoute('order_confirmation');zeroUsage();
   if(!c.pendingConfirmationId){const r=noPending(lang);emit('text',{delta:r.text});emit('actions',r.actions);await persist(r.text);return}
   let preview:any;try{preview=await confirmationDetails(user.id,c.pendingConfirmationId)}catch{
    if(checkoutConfirm){setRoute('verified_checkout_repreview');execution.resolve({action:'preview'});await complete(await previewCart(call,lang),false,false);return}
    const t=tr(lang,'That preview expired. Please ask me to preview your cart again.');emit('text',{delta:t});await persist(t);return
   }
   if(preview.total>2000&&!c.highValueFirstApproved){const t=approvalReply(lang,preview.total,true);emit('preview',preview);emit('approval_required',{});emit('text',{delta:t});await persist(t,preview.confirmation_id,true);return}
   if(preview.total>2000)await approveHighValue(user.id,preview.confirmation_id);
   execution.confirm(preview.confirmation_id);
   const order=await call('place_order',{confirmation_id:preview.confirmation_id}) as any;
   const t=order?.order_id?placedReply(lang,order.order_id):tr(lang,'I could not place the order. Please review your cart and request a new preview.');
   if(order?.order_id){remembered.memory.sessionOrderIds=[...new Set([...(remembered.memory.sessionOrderIds??[]),order.order_id])].slice(-100);memoryToSave=remembered.memory as Prisma.InputJsonValue;invalidateOptions();emit('actions',['orders'])}
   emit('text',{delta:t});await persist(t);return;
  }
  if(stalePreviewRequest(message)){
   setRoute('verified_stale_preview');
   await complete({text:tr(lang,'I can only accept confirmation for the current preview. Ask me to show it before confirming.'),preservePreview:true,verifiedFallback:true},false,false);return;
  }
  if(latestOrderQuestion(message)){setRoute('verified_latest_order');await readOrderHistory(true);return}
  if(orderHistoryQuestion.test(message)){setRoute('verified_order_history');await readOrderHistory();return}
  const tracking=trackingScope(message);
  if(tracking){setRoute('verified_order_tracking');await trackScoped(tracking);return}
  if(checkoutConfirm||checkoutPreviewRequest(message)&&/^(?:please )?(?:make|prepare|conform)\b/i.test(message)){
   if(unsupportedAllergens([...user.allergens,...(hard.exclude_allergens??[])]).length){recordRefusal('allergy');await complete(coverageReply(lang,unsupportedAllergens([...user.allergens,...(hard.exclude_allergens??[])])),false,false);return;}
   remembered.memory.decision=null;remembered.memory.pendingAlternative=false;
   if(checkoutConfirm&&c.pendingConfirmationId){await confirmCurrentCheckout(true);return}
   setRoute('verified_checkout_repreview');execution.resolve({action:'preview'});
   await complete(await previewCart(call,lang),false,false);return;
  }
  if(verified&&decision&&!c.pendingConfirmationId&&pendingAlternativeAdd(message)&&!priorOptions?.length){
   // Keep the pending search decision scoped to the search, never a write.
   setRoute('verified_pending_search_selection');execution.resolve({action:'clarify'});
   const note=localCopy(lang,'No current dish is ready to add. Resolve the pending search preference first, then select a verified dish. Your cart is unchanged.','यह सशर्त विकल्प है। पहले खोज में बदलाव स्वीकार करें, फिर सत्यापित व्यंजन चुनें। कार्ट नहीं बदला।','ಇದು ಷರತ್ತುಬದ್ಧ ಆಯ್ಕೆ. ಮೊದಲು ಹುಡುಕಾಟದ ಬದಲಾವಣೆಯನ್ನು ಒಪ್ಪಿ, ನಂತರ ಪರಿಶೀಲಿಸಿದ ತಿನಿಸು ಆರಿಸಿ. ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ.');
   await complete({text:note+(!clarification(decision)?'\n\n'+recoveryConsent(decision,lang):''),replyFacts:{transparentRead:true},verifiedFallback:true},false,false);return;
  }
  // Group slots are evaluated before generic budget/quantity/confirmation
  // handling. A pending group question does not authorize cart operations.
  if(verified){
   const groupPending=decision?.kind==='clarify_group'?decision:undefined;
   const groupBudget=groupPending?(budgetEdit(message)??contextualBudgetEdit(message)):undefined;
   const groupEta=groupPending?deliveryEdit(message):undefined;
   if(groupPending&&(groupBudget!==undefined||groupEta!==undefined)){
    if(groupBudget!==undefined)applyBudgetEdit(remembered.memory,groupBudget);
    else applyDeliveryEdit(remembered.memory,groupEta!);
    remembered.memory.decision={...groupPending,expiresAt:Date.now()+5*60_000};
    hard=mergeConstraints(remembered.memory.task,remembered.memory.sticky);
    invalidateOptions();execution.resolve({action:'clarify'});setRoute('verified_group_clarification');
    await complete({text:'The explicit search limit was updated; group information is still needed.',verifiedFallback:true},false,false);return;
   }
   const group=groupClarification(remembered.memory,message,profileKey);
   if(group){
    hard=mergeConstraints(remembered.memory.task,remembered.memory.sticky);
    invalidateOptions();
    if(group==='declined'){
     execution.resolve({action:'clarify'});setRoute('verified_group_clarification');
     await complete({text:localCopy(lang,'Group search cancelled. Your cart, saved profile and existing dietary restrictions are unchanged.','समूह खोज रद्द हुई। कार्ट, सहेजी प्रोफ़ाइल और मौजूदा आहार सीमाएँ नहीं बदलीं।','ಗುಂಪಿನ ಹುಡುಕಾಟ ರದ್ದಾಗಿದೆ. ಕಾರ್ಟ್, ಉಳಿಸಿದ ಪ್ರೊಫೈಲ್ ಮತ್ತು ಆಹಾರ ನಿರ್ಬಂಧಗಳು ಬದಲಾಗಿಲ್ಲ.'),verifiedFallback:true},false,false);return;
    }
    if(group==='ask'){
     execution.resolve({action:'clarify'});setRoute('verified_group_clarification');
     await complete({text:'Group information is needed.',verifiedFallback:true},false,false);return;
    }
    const unknown=unsupportedAllergens([...user.allergens,...(hard.exclude_allergens??[])]);
    if(unknown.length){recordRefusal('allergy');await complete(coverageReply(lang,unknown),false,false);return;}
    const conflict=categoryConflict();
    if(conflict){recordRefusal(conflict);await complete(securityReply(conflict,lang),false,false);return;}
    execution.resolve({action:'search'});setRoute('verified_group_search');
    const result=await runDiscovery('Find food',call,lang,refinementArgs(remembered.memory,hard,user.budgetPaise/100));
    await recover(result);
    result.text=localCopy(lang,'Each option is a quote for one portion per person of the same dish, including delivery. No cart items were added.','हर विकल्प में एक ही व्यंजन का प्रति व्यक्ति एक हिस्सा और डिलीवरी शामिल है। कार्ट में कुछ नहीं जोड़ा।','ಪ್ರತಿ ಆಯ್ಕೆಯಲ್ಲಿ ಒಂದೇ ತಿನಿಸಿನ ಪ್ರತಿ ವ್ಯಕ್ತಿಗೆ ಒಂದು ಭಾಗ ಮತ್ತು ವಿತರಣೆ ಸೇರಿದೆ. ಕಾರ್ಟ್‌ಗೆ ಏನೂ ಸೇರಿಸಿಲ್ಲ.')+'\n\n'+result.text;
    await complete(result,false,false);return;
   }
  }
  const mealAction=routedMeal?.kind==='missing'&&routedMeal.reason==='choice'&&c.pendingConfirmationId?null:routedMeal;
  if(mealAction){
   // No read-only meal route may consume checkout authority, foreign-city
   // browsing, or an unrecognized allergen. Do not reuse an old quote.
   if(c.pendingConfirmationId||remembered.memory.preferences.browse_city){
    execution.resolve({action:'clarify'});setRoute('verified_meal_context_blocked');
    await complete({text:localCopy(lang,'Finish or decline the current checkout, or return to your delivery city, before requesting a new meal quote. No order was placed.','नई भोजन कीमत से पहले मौजूदा चेकआउट पूरा या रद्द करें, या अपने शहर पर लौटें। कोई ऑर्डर नहीं किया गया।','ಹೊಸ ಊಟದ ದರ ಕೇಳುವ ಮೊದಲು ಚೆಕ್‌ಔಟ್ ಮುಗಿಸಿ ಅಥವಾ ನಿರಾಕರಿಸಿ, ಅಥವಾ ನಿಮ್ಮ ವಿತರಣಾ ನಗರಕ್ಕೆ ಮರಳಿ. ಆರ್ಡರ್ ಮಾಡಿಲ್ಲ.'),verifiedFallback:true,preservePreview:true},false,false,true);return;
   }
   if(unsupportedExclusion(message)){await complete(exclusionReply(lang),false,false);return}
   const unknown=unsupportedAllergens([...user.allergens,...(hard.exclude_allergens??[])]);
   if(unknown.length){recordRefusal('allergy');await complete(coverageReply(lang,unknown),false,false);return}
   remembered.memory.decision=null;remembered.memory.pendingAlternative=false;
   if(mealAction.kind==='missing'){
    execution.resolve({action:'clarify'});setRoute('verified_meal_context_missing');
    await complete({text:localCopy(lang,mealAction.reason==='choice'?'Would you prefer fewer courses or fewer portions? Tell me which course to remove or how many portions to keep. Your budget and dietary restrictions remain unchanged. Nothing was added.':mealAction.reason==='ambiguous'?'I can recalculate the saved meal or apply a specific change, but I cannot safely interpret all parts of that request together. Tell me which course, quantity or limit to change, or ask me to recalculate unchanged. Nothing was added.':mealAction.reason==='original'?'The original course request is no longer available in this conversation. Please restate the people and courses; your current restrictions remain.':'I need the meal you want to recalculate. Tell me the people and courses; your current restrictions remain.','मूल भोजन की जानकारी उपलब्ध नहीं है। लोग और कोर्स फिर से बताएं; मौजूदा सीमाएँ बनी रहेंगी।','ಹಿಂದಿನ ಊಟದ ಕೋರಿಕೆ ಲಭ್ಯವಿಲ್ಲ. ಜನರ ಸಂಖ್ಯೆ ಮತ್ತು ಕೋರ್ಸ್‌ಗಳನ್ನು ಮತ್ತೆ ತಿಳಿಸಿ; ಪ್ರಸ್ತುತ ಮಿತಿಗಳು ಉಳಿಯುತ್ತವೆ.'),...(mealAction.context?{mealRequest:mealAction.context.request,mealOrigin:mealAction.context.origin}:{}),verifiedFallback:true},false,false,true);return;
   }
   if(mealAction.kind==='limits'){
    if(mealAction.budget!==undefined)applyBudgetEdit(remembered.memory,mealAction.budget);
    if(mealAction.eta!==undefined)applyDeliveryEdit(remembered.memory,mealAction.eta);
   }
   if(mealAction.kind==='followup'&&/\bwithin (?:my|the) original budget[.!?]*$/i.test(message)&&remembered.memory.originalBudget!==undefined){
    remembered.memory.task.max_price=Math.min(remembered.memory.task.max_price??Infinity,remembered.memory.originalBudget);
   }
   hard=mergeConstraints(remembered.memory.task,remembered.memory.sticky);
   execution.resolve({action:'meal_plan'});setRoute('verified_meal_plan');invalidateOptions();
   const outcome=await executeMealAction(mealAction,mealCall,lang);
   const requested=mealAction.kind==='limits'?mealAction.budget:hard.max_price;
   if(requested!==undefined&&(mealAction.kind==='limits'||requested>user.budgetPaise/100))outcome.text=budgetEditNote(requested,user.budgetPaise/100,lang)+'\n\n'+outcome.text;
   await complete(outcome,false,false);return;
  }
  if((quantityAlternativeRequest(message)||searchYes(message)&&!decision)&&!c.pendingConfirmationId&&priorState.memory.pendingAlternative){
   // Keep the preceding task even if offline discovery identifies this follow-up as a new search.
   remembered.memory.task=priorState.memory.task;remembered.memory.preferences={...priorState.memory.preferences};hard=mergeConstraints(remembered.memory.sticky,priorState.hard);
   remembered.memory.decision=null;remembered.memory.pendingAlternative=false;remembered.memory.searching=false;invalidateOptions();setRoute('verified_quantity_alternatives');
   const qty=remembered.memory.preferences.quantity;
   // These are read-only replacement quotes, not additive suggestions.
   execution.resolve({action:'cart'});
   const cart=await call('view_cart',{});
   const persisted=cart?.cart_id&&await db.cart.findFirst({where:{id:cart.cart_id,userId:user.id,version:cart.version},select:{maxEtaMinutes:true,requestDiet:true,excludedAllergens:true}});
   const unchanged=localCopy(lang,'These are replacement quotes, not additions. Your existing cart is unchanged. Open your cart to replace the item and review a new total.','ये बदलने के विकल्प हैं, जोड़ने के नहीं। आपका कार्ट नहीं बदला। नया कुल देखने के लिए कार्ट खोलें।','ಇವು ಬದಲಿ ಆಯ್ಕೆಗಳು, ಸೇರ್ಪಡೆಗಳಲ್ಲ. ನಿಮ್ಮ ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ. ಹೊಸ ಒಟ್ಟು ಪರಿಶೀಲಿಸಲು ಕಾರ್ಟ್ ತೆರೆಯಿರಿ.');
   let text=localCopy(lang,'I could not verify a single-item cart and requested quantity. Review your cart before searching for alternatives.','कार्ट और मांगी गई मात्रा सत्यापित नहीं हुई। विकल्प ढूँढने से पहले कार्ट देखें।','ಕಾರ್ಟ್ ಮತ್ತು ಕೋರಿದ ಪ್ರಮಾಣ ಪರಿಶೀಲಿಸಲಾಗಲಿಲ್ಲ. ಪರ್ಯಾಯ ಹುಡುಕುವ ಮೊದಲು ಕಾರ್ಟ್ ನೋಡಿ.');
   if(qty&&qty>1&&cart?.items?.length===1&&persisted){
    const restrictions=replacementSearchConstraints(hard,user,persisted,cart.budget);
    const args=refinementArgs(remembered.memory,restrictions,user.budgetPaise/100);
    delete args.query;delete args.dish_name_only;delete args.browse_city;delete args.menu_only;
    execution.resolve({action:'search'});
    const result=await runDiscovery('Find food',call,lang,{...args,quantity:qty,sort_by:'price',sort_direction:'asc'});
    const quotes=result.suggestions??[];
    text=quotes.length?localCopy(lang,'Verified alternatives for '+qty+' portions (total including delivery):',qty+' हिस्सों के सत्यापित विकल्प (डिलीवरी सहित):',qty+' ಭಾಗಗಳಿಗೆ ಪರಿಶೀಲಿಸಿದ ಪರ್ಯಾಯಗಳು (ವಿತರಣೆ ಸೇರಿ):')+'\n\n'+quotes.map((d,i)=>(i+1)+'. '+qty+' × '+d.name+' — '+d.restaurant_name+' · ₹'+d.total_price+' · '+d.eta_minutes+' min').join('\n')+'\n\n'+unchanged:
     localCopy(lang,'No verified replacement fits the requested quantity and active limits. Your cart is unchanged; no restrictions were relaxed.','मांगी गई मात्रा और सीमाओं में कोई सत्यापित विकल्प नहीं मिला। कार्ट और सीमाएं नहीं बदलीं।','ಕೋರಿದ ಪ್ರಮಾಣ ಮತ್ತು ಮಿತಿಗಳಿಗೆ ಹೊಂದುವ ಪರಿಶೀಲಿತ ಬದಲಿ ಸಿಗಲಿಲ್ಲ. ಕಾರ್ಟ್ ಮತ್ತು ಮಿತಿಗಳು ಬದಲಾಗಿಲ್ಲ.');
   }
   await complete({text,actions:['cart'],verifiedFallback:true},false,false,true);return;
  }
  if(!priorOptions)invalidateOptions();
  if(!verified&&Object.keys(extractConstraints([message])).length&&!refinementIntent(message)&&!isDiscovery(message))invalidateOptions();
  const browseCount=verified?menuBrowseCount(message):undefined;
  if(browseCount&&!unsupportedExclusion(message)&&!wantsMenuPreview(message,history.at(-1)?.menuClosed===true)){
   // Preserve the current catalogue scope and all hard constraints. New
   // browse requests restart pagination; show more uses the existing key.
   remembered.memory.searching=true;remembered.memory.decision=null;remembered.memory.pendingAlternative=false;
   invalidateOptions();setRoute('verified_catalogue_listing');execution.resolve({action:'search'});
   const args=refinementArgs(remembered.memory,hard,user.budgetPaise/100);
   await complete(await runDiscovery(message,call,lang,args,{count:browseCount}),false,false);return;
  }
  if(wantsMenuPreview(message,history.at(-1)?.menuClosed===true)&&!unsupportedExclusion(message)){
   applySearchPlan(remembered.memory,{action:'search'},message,priorOptions??earlier);
   hard=mergeConstraints(remembered.memory.sticky,remembered.memory.task);
   remembered.memory.searching=true;
   remembered.memory.decision=null;
   invalidateOptions();
   setRoute('verified_menu_preview');
   const result=await runDiscovery(message,call,lang,{...refinementArgs(remembered.memory,hard,user.budgetPaise/100),menu_only:true},{count:browseCount??discoveryCount(message)});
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
  if((remembered.memory.searching||currentSearchPage())&&(moreFollowup(message)||listingEdit)&&conversationGoal(message)?.kind!=='similar_faster'){
   const page=currentSearchPage();
   const size=requestedSize??page?.size??priorOptions?.length??6;
   remembered.memory.decision=null;
   setRoute('verified_catalogue_listing');
   if(listingEdit){
    applySearchPlan(remembered.memory,{action:'search'},message);
    hard=mergeConstraints(remembered.memory.task,remembered.memory.sticky);
    const args=refinementArgs(remembered.memory,hard,user.budgetPaise/100);
    invalidateOptions();
    await complete(await runDiscovery(message,call,lang,{...args,...(page?.menuOnly?{menu_only:true}:{})},{count:size>0?size:undefined,preferMeal:preferMeal&&!controls.sortBy}),false,false);
   }else{
    await complete(await nextSearchPage(message,controls.count),false,false);
   }
   return;
  }
  // Consent is bound to the exact outstanding question, never inferred by the model.
  // Explicit order confirmation language is NOT consent to broaden a search.
  const plainYes=searchYes(message);
  if(sessionOrderQuestion(message)){
   setRoute('verified_session_order_receipts');await readSessionOrders();return;
  }
  if(verified&&memoryRecallRequest(message)){
   setRoute('verified_memory_recall');await complete(recall(originalBudgetQuestion.test(message)),false,false);return;
  }

  const activeMeal=verified&&!c.pendingConfirmationId&&!remembered.memory.preferences.browse_city?activeMealTurn(history):undefined;
  const recoveredMeal=verified&&!c.pendingConfirmationId&&!remembered.memory.preferences.browse_city?resolveMealContext(history):undefined;
  const priorBundleRequest=recoveredMeal?.request;
  const revisedBudget=verified?(budgetEdit(message)??(priorBundleRequest||remembered.memory.searching||decision?.kind==='clarify_budget'?contextualBudgetEdit(message,decision?.kind==='clarify_budget'):undefined)):undefined;
  const revisedEta=verified?deliveryEdit(message,Boolean(decision?.kind==='clarify_eta'||decision?.kind==='clarify_constraint')):undefined;
  if(revisedBudget!==undefined||revisedEta!==undefined){
   // Explicit edits replace this chat's corresponding limit, not its other
   // restrictions or the saved account cap. Never run an ordering action here.
   if(revisedBudget!==undefined)applyBudgetEdit(remembered.memory,revisedBudget);
   else applyDeliveryEdit(remembered.memory,revisedEta!);
   hard=mergeConstraints(remembered.memory.task,remembered.memory.sticky);
   if(priorBundleRequest){
    execution.resolve({action:'meal_plan'});setRoute('verified_meal_plan');invalidateOptions();
    const outcome=await executeMealAction({kind:'limits',request:priorBundleRequest,origin:recoveredMeal?.origin,budget:revisedBudget,eta:revisedEta},mealCall,lang);
    if(revisedBudget!==undefined)outcome.text=budgetEditNote(revisedBudget,user.budgetPaise/100,lang)+'\n\n'+outcome.text;
    await complete({...outcome,mealRequest:priorBundleRequest,verifiedFallback:true},false,false);return;
   }
   execution.resolve({action:'search'});setRoute('verified_constraint_edit');invalidateOptions();
   const args=refinementArgs(remembered.memory,hard,user.budgetPaise/100);
   const outcome=await runDiscovery('Find food',call,lang,args);
   await recover(outcome);
   const note=revisedBudget!==undefined?budgetEditNote(revisedBudget,user.budgetPaise/100,lang):localCopy(lang,`Delivery limit updated to ${revisedEta} minutes. Other restrictions are unchanged.`,`डिलीवरी सीमा ${revisedEta} मिनट कर दी गई। अन्य सीमाएँ नहीं बदलीं।`,`ವಿತರಣಾ ಮಿತಿ ${revisedEta} ನಿಮಿಷಕ್ಕೆ ಬದಲಿಸಲಾಗಿದೆ. ಇತರ ಮಿತಿಗಳು ಬದಲಾಗಿಲ್ಲ.`);
   outcome.text=note+'\n\n'+outcome.text;
   await complete(outcome,false,false);return;
  }

  // An ambiguous change of mind is never permission to change a filter,
  // modify a cart, or confirm an outstanding checkout.
  if(verified&&/^(?:actually[, ]+)?(?:i (?:have )?changed my mind|i've changed my mind|i want to change something|can we change something)[.!?]*$/i.test(message)){
   remembered.memory.pendingAlternative=false;offerDecision(remembered.memory,profileKey,'clarify_change');
   invalidateOptions();execution.resolve({action:'clarify'});setRoute('verified_context_clarification');
   await complete({text:'Please choose what to change.',verifiedFallback:true},false,false);return;
  }
  if(verified&&/^(?:(?:find|show me|suggest|recommend|i want|i need) )?(?:something|food|a meal) (?:healthy and tasty|tasty and healthy|healthy)[.!?]*$/i.test(message)){
   execution.resolve({action:'clarify'});setRoute('verified_context_clarification');
   remembered.memory.decision=null;
   await complete({text:localCopy(lang,'The catalogue does not verify nutrition or healthiness. I can check dietary labels, allergens, price and spice. Which preference matters to you most?','कैटलॉग पोषण या स्वास्थ्य लाभ की पुष्टि नहीं करता। आहार, एलर्जी, कीमत और तीखापन जाँच सकता हूँ। कौन सी पसंद सबसे ज़रूरी है?','ಕ್ಯಾಟಲಾಗ್ ಪೌಷ್ಟಿಕತೆ ಅಥವಾ ಆರೋಗ್ಯಕರತೆಯನ್ನು ಖಚಿತಪಡಿಸುವುದಿಲ್ಲ. ಆಹಾರ, ಅಲರ್ಜಿ, ಬೆಲೆ ಮತ್ತು ಖಾರವನ್ನು ಪರಿಶೀಲಿಸಬಹುದು. ಯಾವ ಆದ್ಯತೆ ನಿಮಗೆ ಮುಖ್ಯ?'),verifiedFallback:true},false,false);return;
  }
  // Resolve an outstanding typed clarification before checkout or model routing.
  // An explicit field answer is not a new ambiguous intent.
  if(verified&&remembered.memory.searching&&/^(?:which|what)\b.{0,65}\b(?:requirement|constraint|filter|limit)s?\b.{0,40}\b(?:limiting|blocking|preventing|too strict)\b/i.test(message)){
   setRoute('llm_diagnose');
   remembered.memory.decision=null;
   const outcome=await diagnoseConstraints();
   await complete(outcome);
   // Diagnosis itself uses a copy and does not apply any proposed search change.
   return;
  }
  if(verified&&remembered.memory.searching&&!decision&&/^(?:spice|heat|spiciness)(?: level)?[.!?]*$/i.test(message)){
   offerDecision(remembered.memory,profileKey,'clarify_spice');
   setRoute('llm_clarification');
   await complete({text:'A spice preference is needed.',verifiedFallback:true},false,false);return;
  }
  if(verified&&decision&&clarification(decision)&&!checkoutConfirm&&!reference&&!recommends){
   const response=resolveClarification(remembered.memory,decision,message,profileKey);
   if(response==='ask'){setRoute('llm_clarification');await complete({text:'The user is choosing a search preference. A validated clarification question follows; no filter was changed.',verifiedFallback:true},false,false);return}
   if(response==='declined'){await complete({text:declinedDecision(lang),verifiedFallback:true},false,false);return}
   if(response==='search'){hard=mergeConstraints(remembered.memory.task,remembered.memory.sticky);remembered.memory.searching=true;invalidateOptions();setRoute('llm_clarification_resolved');execution.resolve({action:'search'});const result=await runDiscovery('Find food',call,lang,refinementArgs(remembered.memory,hard,user.budgetPaise/100),{preferMeal});await recover(result);await complete(result,false,false);return}
  }
  if(decision&&!checkoutConfirm&&(!verified||!clarification(decision))&&(plainYes||negative.test(message)||explicitRestore(message)&&decision.kind==='restore_price')){
   const accepted=plainYes||explicitRestore(message);remembered.memory.decision=null;
   if(!accepted){await complete({text:declinedDecision(lang),verifiedFallback:true});return}
   if(decision.kind==='clarify_constraint'){offerDecision(remembered.memory,profileKey,'clarify_constraint');await complete({text:clarifyConstraint(lang)});return}
   hard=applyDecision(remembered.memory,decision);setRoute('constraint_followup');remembered.memory.searching=true;invalidateOptions();
   const result=await runDiscovery('Find food',call,lang,refinementArgs(remembered.memory,hard,user.budgetPaise/100),{preferMeal});
   if(result.noMatches){if(verified)await recover(result);else{const question=await recoveryQuestion(remembered.memory,hard,user.budgetPaise/100,profileKey,earlier,(args,eta)=>call('search_restaurants',args,eta),lang);if(question)result.text=question}}
   await complete(result);return;
  }
  // A different request supersedes a pending search decision.
  remembered.memory.decision=null;
  const requestedEta=explicitEta(message)??relativeEta(message,hard.max_eta_minutes);
  if(requestedEta&&remembered.memory.searching){
   hard=applyDecision(remembered.memory,{kind:'extend_eta',eta:requestedEta,profileKey,expiresAt:Date.now()+1});invalidateOptions();setRoute('constraint_followup');
   const result=await runDiscovery('Find food',call,lang,refinementArgs(remembered.memory,hard,user.budgetPaise/100),{preferMeal});
   if(verified)await recover(result);await complete(result);return;
  }
  if(explicitRestore(message)&&earlier&&remembered.memory.preferences.cheaperThan!==undefined){
   offerDecision(remembered.memory,profileKey,'restore_price');await complete({text:restoreQuestion(lang)});return;
  }
  if(!affirmative.test(message)&&!checkoutConfirm)remembered.memory.pendingAlternative=false;
  if(affirmative.test(message)||checkoutConfirm){await confirmCurrentCheckout(checkoutConfirm);return}
  if(verified&&/\b(?:under|below|within|up to|budget(?: of)?)\s*₹?\s*0+(?:\.0+)?(?![\d.])(?=\s*(?:rs\.?|rupees?\b|inr\b|₹|[.!?]|$))/i.test(message)){
   await complete({text:tr(lang,'The search needs a positive budget. What total in rupees should I use?'),replyFacts:{invalidBudget:true},verifiedFallback:true});return;
  }
  if(verified&&unsupportedExclusion(message)){await complete(exclusionReply(lang),false,false);return}
  if(verified&&unsupportedAllergens([...user.allergens,...(hard.exclude_allergens??[])]).length){recordRefusal('allergy');await complete(coverageReply(lang,unsupportedAllergens([...user.allergens,...(hard.exclude_allergens??[])])),false,false);return}
  const filterEdit=verified&&!remembered.memory.preferences.browse_city?constraintOnlyDiscovery(message):undefined;
  if(filterEdit){
   execution.resolve({action:'search'});setRoute('verified_constraint_followup');
   const p=remembered.memory.preferences;
   if(filterEdit.spice)p.spice_level=filterEdit.spice;
   if(filterEdit.affordable){p.sort_by='price';p.sort_direction='asc';}
   remembered.memory.searching=true;remembered.memory.decision=null;remembered.memory.pendingAlternative=false;remembered.memory.searchPage=undefined;
   invalidateOptions();
   const conflict=categoryConflict();
   if(conflict){recordRefusal(conflict);setRoute('security_refusal');await complete(securityReply(conflict,lang),false,false);return;}
   const result=await personalizedDiscovery('Find food',refinementArgs(remembered.memory,hard,user.budgetPaise/100));
   await recover(result);await complete(result,false,false);return;
  }
  if(verified&&contextualIntent(message)&&!remembered.memory.preferences.browse_city&&!c.pendingConfirmationId){
   execution.resolve({action:'context'});setRoute('verified_contextual');
   remembered.memory.decision=null;remembered.memory.pendingAlternative=false;
   const intent=contextualIntent(message);
   const preferences=remembered.memory.preferences;
   if(intent==='mild')preferences.spice_level='mild';
   // A value request ranks within the existing budget; it does not invent a
   // cheaper-than-previous ceiling. Preserve genuinely explicit relative limits.
   const hints=contextualMealHints(message,safeHistory.filter(turn=>turn.role==='user').map(turn=>normalizeInput(turn.content).text));
   const max_price=preferences.cheaperThan===undefined?undefined:Math.round(preferences.cheaperThan*100-1)/100;
   const max_eta_minutes=preferences.fasterThan===undefined?undefined:Math.max(1,preferences.fasterThan-1);
   if(max_price!==undefined&&max_price<=0){invalidateOptions();await complete({text:tr(lang,'No positive price meets your current cheaper-than-previous target. Your cart is unchanged.'),verifiedFallback:true},false,false);return;}
   const catalogue=casualCatalogueIntent(message);
   // Persist the actual new catalogue scope for follow-up pagination and
   // reference validation. Hard limits and explicit relative targets survive.
   if(catalogue){
    delete preferences.query;delete preferences.dish_name_only;delete preferences.novelty_excluded;remembered.memory.searchPage=undefined;
    if(catalogue.kind==='cuisine'){preferences.cuisine=catalogue.cuisine;delete preferences.sort_by;delete preferences.sort_direction;delete preferences.distinct_restaurants;}
    if(catalogue.kind==='nearby'){preferences.sort_by='distance';preferences.distinct_restaurants=true;delete preferences.sort_direction;}
    if(catalogue.kind==='meal'){preferences.sort_by='recommended';delete preferences.sort_direction;delete preferences.distinct_restaurants;}
   }
   const outcome=await contextual(user,message,call,lang,intent==='surprise'?shownNames():[],{spice_level:preferences.spice_level,dish_diet:preferences.dish_diet,max_price,max_eta_minutes,...(catalogue?{cuisine:preferences.cuisine,min_price:preferences.min_price}:{})},hints);
   if(outcome){invalidateOptions();await complete({...outcome,verifiedFallback:true},false,false);return;}
  }
  // Resolve explicit natural-language references before asking a provider.
  // Historical references do not reactivate a card or confer write authority.
  if(reference){
   remembered.memory.decision=null;remembered.memory.pendingAlternative=false;
   if(reference.kind==='clarify'){
    setRoute('review_clarification');
    const choices=reference.options.slice(0,6);
    remembered.memory.pendingAdd=choices.length?{options:choices,profileKey,expiresAt:Date.now()+5*60_000}:null;
    const names=choices.map((d,i)=>(i+1)+'. '+d.name+' — '+d.restaurant_name+' · ₹'+d.total_price);
    await complete({text:localCopy(lang,'Which exact dish do you want to add? Your cart is unchanged.','कौन सा व्यंजन जोड़ना है? कार्ट नहीं बदला।','ಯಾವ ತಿನಿಸನ್ನು ಸೇರಿಸಬೇಕು? ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ.')+(names.length?'\n\n'+names.join('\n')+'\n\n'+tr(lang,'Reply with the option number (for example, option 2) or its exact displayed price.'):''),verifiedFallback:true},false,false,true);return;
   }
   const {option,historical,relativeReference,confirmQuote,reviewOnly}=reference;
   execution.resolve({action:reviewOnly?'recommend':'select'});setRoute(reviewOnly?'verified_reference_recommendation':historical?'verified_historical_selection':'verified_current_selection');
   // Choosing an explicitly identified earlier dish supersedes a relative
   // cheaper/faster *search objective*, but never a numerical user limit,
   // profile cap, spice, dish diet, or allergy. "The cheaper one" still
   // requires the active relative price target.
   const supersede=historical&&!relativeReference;
   const preferences=remembered.memory.preferences;
   const freshMemory=supersede?{...remembered.memory,preferences:{...preferences,cheaperThan:undefined,fasterThan:undefined}}:remembered.memory;
   const fresh=await refreshOption(option,freshMemory,hard,call);
   if(!fresh){
    await complete({text:localCopy(lang,'I found your reference to '+option.name+', but it is no longer verified under your current restrictions or availability. Your cart is unchanged. Ask for fresh options.','वह विकल्प वर्तमान सीमाओं या उपलब्धता में सत्यापित नहीं हुआ। कार्ट नहीं बदला।','ಆ ಆಯ್ಕೆ ಪ್ರಸ್ತುತ ಮಿತಿಗಳು ಅಥವಾ ಲಭ್ಯತೆಯಲ್ಲಿ ಪರಿಶೀಲಿಸಲಿಲ್ಲ. ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ.') ,verifiedFallback:true,preservePreview:true},false,false,true);return;
   }
   if(reviewOnly){
    const displayed=presentedOptions(priorState.memory,profileKey)??priorState.memory.active;
    // Only the chosen dish was refreshed. Keep the original list order and
    // expiration; do not extend the lifetime of unverified alternatives.
    if(displayed){
     remembered.memory.presentation={options:displayed.options.map(d=>d.dish_id===fresh.dish_id?fresh:d),profileKey,expiresAt:displayed.expiresAt,winnerId:fresh.dish_id};
     remembered.memory.focus=null;remembered.memory.reviewChoice=null;remembered.memory.recommendation=null;
    }
    await complete({text:tr(lang,'Your selected option:')+' '+fresh.name+' — '+fresh.restaurant_name+' · ₹'+fresh.total_price+' · '+fresh.eta_minutes+' min. '+tr(lang,'Nothing was added. Say add that one if you want it in your cart.'),verifiedFallback:true},false,false,true);return;
   }
   if((confirmQuote&&fresh.total_price!==option.total_price)||((historical||confirmQuote)&&(fresh.total_price>option.total_price||fresh.eta_minutes>option.eta_minutes))){
    // Require a new explicit choice when an earlier quote worsens.
    rememberPresentation(remembered.memory,[fresh],profileKey);
    await complete({text:localCopy(lang,'The earlier quote changed: '+fresh.name+' now costs ₹'+fresh.total_price+' including delivery, estimated '+fresh.eta_minutes+' minutes. Ask me to add it again if that works for you. Nothing was added.','पहले का भाव बदल गया है। स्वीकार हो तो फिर जोड़ने को कहें।','ಹಿಂದಿನ ದರ ಬದಲಾಗಿದೆ. ಒಪ್ಪಿದರೆ ಮತ್ತೆ ಸೇರಿಸಲು ಕೇಳಿ.')+'\n\n'+fresh.name+' · ₹'+fresh.total_price+' · '+fresh.eta_minutes+' min',suggestions:[fresh],verifiedFallback:true},true,false,true);return;
   }
   const keep=preferences.cheaperThan,keepFaster=preferences.fasterThan;
   if(supersede){delete preferences.cheaperThan;delete preferences.fasterThan;}
   try{
    // The existing addChoice requires a cart read and the execution graph
    // requires a fresh search receipt and optimistic version. Checkout is
    // preview-only; no path here can place an order.
    const selectionCall=async(name:string,args:Record<string,unknown>)=>call(name,(historical||confirmQuote)&&name==='add_to_cart'
     ?{...args,max_dish_total_paise:Math.round(fresh.total_price*100)}:args);
    const result=await addChoice(fresh.dish_id,selectionCall,lang,fresh.quantity??1,preferences.spice_level,fresh);
    if(mutationSucceeded){
     invalidateOptions();
     if(supersede&&(keep!==undefined||keepFaster!==undefined)){
      result.text=localCopy(lang,'You chose the earlier verified option; the relative search target was cleared. Your original restrictions remain.','आपने पहले का सत्यापित विकल्प चुना; मूल सीमाएँ बनी हैं।','ಹಿಂದಿನ ಪರಿಶೀಲಿಸಿದ ಆಯ್ಕೆ ಆರಿಸಲಾಗಿದೆ; ಮೂಲ ಮಿತಿಗಳು ಉಳಿದಿವೆ.')+'\n\n'+result.text;
     }
    }
    if(supersede&&!mutationSucceeded){if(keep!==undefined)preferences.cheaperThan=keep;if(keepFaster!==undefined)preferences.fasterThan=keepFaster;}
    await complete(result,false,false,true);
   }finally{
    if(supersede&&!mutationSucceeded){if(keep!==undefined)preferences.cheaperThan=keep;if(keepFaster!==undefined)preferences.fasterThan=keepFaster;}
   }
   return;
  }
  if(verified&&plainYes&&!c.pendingConfirmationId&&priorOptions?.length){
   await complete({text:tr(lang,'Choose a current dish card or say add followed by its exact name. Your cart is unchanged.'),verifiedFallback:true},false,false);return;
  }
  // Prefer bounded, complete catalogue requests to an unnecessary provider
  // round trip. Only fresh turns qualify: active references, cart changes and
  // pending decisions must keep their existing context-aware handlers.
  const structured=verified&&!history.length&&!cityRequest&&!c.pendingConfirmationId&&!input.message.includes('?')?structuredCatalogueIntent(message):null;
  if(structured){
   if(namedAllergyConflict(structured,[...user.allergens,...(hard.exclude_allergens??[])])){
    recordRefusal('allergy');setRoute('verified_named_allergen_refusal');
    await complete(securityReply('allergy',lang),false,false);return;
   }
   execution.resolve({action:structured.action});
   if(structured.action==='order'){
    setRoute('verified_catalogue_order');
    const outcome=await runCatalogRequest(message,call,lang);
    if(outcome){
     if(structured.light&&outcome.preview)outcome.text=localCopy(lang,'The catalogue has no verified nutrition or portion-size data for a light meal. Please review this option before confirming.','कैटलॉग में हल्के भोजन के लिए सत्यापित पोषण या मात्रा की जानकारी नहीं है। पुष्टि से पहले इस विकल्प को देखें।','ಹಗುರವಾದ ಊಟಕ್ಕಾಗಿ ಕ್ಯಾಟಲಾಗ್‌ನಲ್ಲಿ ದೃಢೀಕೃತ ಪೌಷ್ಟಿಕಾಂಶ ಅಥವಾ ಭಾಗದ ಗಾತ್ರದ ಮಾಹಿತಿ ಇಲ್ಲ. ದೃಢಪಡಿಸುವ ಮೊದಲು ಈ ಆಯ್ಕೆಯನ್ನು ಪರಿಶೀಲಿಸಿ.')+'\n\n'+outcome.text;
     await complete({...outcome,verifiedFallback:true},false,false);return;
    }
   }else{
    setRoute('verified_catalogue_search');
    const args={...structured.args,...hard};
    invalidateOptions();applyKnownDiscovery(remembered.memory,args);
    if(args.query)remembered.memory.preferences.query=args.query;
    if(args.dish_name_only)remembered.memory.preferences.dish_name_only=true;
    remembered.memory.preferences.quantity=args.quantity??1;
    const outcome=await runDiscovery('Find food',call,lang,args,{preferMeal});
    // Verified cards and exact no-result messages need no model narration.
    // Nothing in a search response authorizes a cart mutation or checkout.
    await complete({...outcome,verifiedFallback:true},false,false);return;
   }
  }
  if(recommends&&!activeMeal?.mealRequest&&!activeMeal?.plans?.length){
   remembered.memory.decision=null;remembered.memory.pendingAlternative=false;
   const options=presentedOptions(priorState.memory,profileKey)?.options??priorOptions??earlier;
   if(options?.length){
    const comparisonGoal=comparisonIntent(message)??'value';
    const historical=options.some(d=>!priorOptions?.some(p=>p.dish_id===d.dish_id&&(p.quantity??1)===(d.quantity??1)));
    // A historical comparison is read-only; remove only relative search
    // objectives on a copy, never the explicit budget, ETA or food restrictions.
    const scope=historical?{...remembered.memory,preferences:{...remembered.memory.preferences,cheaperThan:undefined,fasterThan:undefined}}:remembered.memory;
    const recommend=comparisonGoal==='value';
    execution.resolve({action:recommend?'recommend':'compare'});setRoute(recommend?'verified_reference_recommendation':'verified_reference_comparison');
    const outcome=options.length===1
     ?await (async()=>{const fresh=await refreshOption(options[0],scope,hard,call);return fresh?{suggestions:[{...fresh,recommended_reason:'Only verified option'}],text:tr(lang,'I recommend this verified option:')+' '+fresh.name+' — ₹'+fresh.total_price+' · '+fresh.eta_minutes+' min. '+tr(lang,'Nothing was added or ordered.')}:{text:staleChoice(lang).text}})()
     :await compareDishes(message,comparisonGoal,options,scope,hard,call,lang);
    const winner=recordRecommendation(outcome.suggestions);
    if(!outcome.suggestions?.length){remembered.memory.presentation=null;remembered.memory.lastRecommendation=null;remembered.memory.recommendation=null}
    const note=historical&&outcome.suggestions?.length?localCopy(lang,'These are rechecked earlier options, not new cheaper results. If you choose one, I will verify it again before adding.','ये पहले के दोबारा जाँचे गए विकल्प हैं, नए सस्ते परिणाम नहीं। चुनने पर जोड़ने से पहले फिर जाँचूँगा।','ಇವು ಮತ್ತೆ ಪರಿಶೀಲಿಸಿದ ಹಿಂದಿನ ಆಯ್ಕೆಗಳು, ಹೊಸ ಕಡಿಮೆ ಬೆಲೆಯ ಫಲಿತಾಂಶಗಳಲ್ಲ. ಆರಿಸಿದರೆ ಸೇರಿಸುವ ಮೊದಲು ಮತ್ತೆ ಪರಿಶೀಲಿಸುತ್ತೇನೆ.')+'\n\n':'';
    await complete({...outcome,text:note+outcome.text,comparedDishes:outcome.suggestions,suggestions:historical?outcome.suggestions:undefined,replyFacts:winner?{recommendedDish:winner}:undefined,verifiedFallback:true,preservePreview:true},historical,false,true);return;
   }
   if(/^(?:which (?:food|meal|dish) (?:is|would be) (?:good|best|right) for me)[.?!]*$/i.test(message)){
    execution.resolve({action:'context'});setRoute('verified_contextual');
    const outcome=await contextual(user,'what should i eat right now',call,lang);
    if(outcome){invalidateOptions();await complete({...outcome,verifiedFallback:true},false,false);return;}
   }
   await complete({text:tr(lang,'I need current verified options to make a recommendation. Tell me what food you want, and I will search within your restrictions.'),verifiedFallback:true},false,false);return;
  }
  if(verified){
   // Meal dialogue has priority over generic dish refinement/review. A failed
   // complete meal quote is still a meal request, never an empty cart quote.
   const preceding=activeMeal??history.at(-1);
   const selectedBundle=planChoice(message);
   if(selectedBundle&&!c.pendingConfirmationId&&!remembered.memory.preferences.browse_city){
    setRoute('meal_selection');execution.resolve({action:'meal_select'});invalidateOptions();
    await complete(await chooseMeal(preceding?.plans?.[Number(selectedBundle)-1],call,lang),false,false);return;
   }
   // A counted course cannot be silently reduced to a one-portion-per-person
   // model plan if the full grammar is unrecognized.
   if((isPlanIntent(message)||Boolean(preceding?.mealRequest&&/^(?:please |can you |could you )?(?:make it|use|change (?:the )?quantity to)\b/i.test(message)))&&explicitCourseCounts(message)&&!c.pendingConfirmationId&&!remembered.memory.preferences.browse_city){
    setRoute('verified_meal_plan');execution.resolve({action:'clarify'});
    await complete({...clarifyPlan(lang),verifiedFallback:true},false,false);return;
   }

   const semantic=semanticRefinement(message);
   if(semantic&&remembered.memory.searching&&!c.pendingConfirmationId&&!remembered.memory.preferences.browse_city){
    const cart=await call('view_cart',{});
    if(Array.isArray(cart?.items)&&!cart.items.length){
     const revised=applySemanticRefinement(remembered.memory,semantic,priorOptions??earlier);
     if(revised.kind!=='applied'){
      setRoute('verified_semantic_clarification');execution.resolve({action:'clarify'});
      const field=revised.field==='eta'?localCopy(lang,'delivery time','डिलीवरी समय','ವಿತರಣಾ ಸಮಯ'):revised.field==='price'?localCopy(lang,'delivered price','डिलीवरी सहित कीमत','ವಿತರಣೆ ಸೇರಿದಂತೆ ಬೆಲೆ'):localCopy(lang,'spice level','तीखापन','ಖಾರ');
      const prompt=revised.kind==='missing'
       ?localCopy(lang,'I need a previous verified option to compare '+field+'. Which dish or absolute limit should I use?',field+' की तुलना के लिए पहले सत्यापित विकल्प की जरूरत है। कौन-सा व्यंजन या सीमा रखें?',field+' ಹೋಲಿಸಲು ಹಿಂದಿನ ಪರಿಶೀಲಿಸಿದ ಆಯ್ಕೆ ಬೇಕು. ಯಾವ ತಿನಿಸು ಅಥವಾ ಮಿತಿ ಬಳಸಲಿ?')
       :localCopy(lang,'The requested '+field+' cannot be reduced or increased further within the available comparison range. What target would you prefer?',field+' को तुलना की सीमा में और नहीं बदल सकता। आप कौन-सी सीमा चाहेंगे?',field+' ಅನ್ನು ಹೋಲಿಕೆಯ ಮಿತಿಯಲ್ಲಿ ಇನ್ನಷ್ಟು ಬದಲಾಯಿಸಲಾಗುವುದಿಲ್ಲ. ಯಾವ ಮಿತಿ ಬೇಕು?');
      await complete({text:tr(lang,prompt),verifiedFallback:true,preservePreview:true},false,false);return;
     }
     setRoute('verified_semantic_refinement');execution.resolve({action:'search'});
     hard=mergeConstraints(remembered.memory.task,remembered.memory.sticky);
     const conflict=categoryConflict();
     if(conflict){recordRefusal(conflict);await complete(securityReply(conflict,lang),false,false);return;}
     remembered.memory.decision=null;remembered.memory.pendingAlternative=false;
     invalidateOptions();
     const outcome=await runDiscovery('Find food',call,lang,refinementArgs(remembered.memory,hard,user.budgetPaise/100),{preferMeal});
     await recover(outcome);
     if(revised.filling)outcome.text=localCopy(lang,'The catalogue can verify spice, price and ETA, but does not verify how filling a dish is.','कैटलॉग तीखापन, कीमत और डिलीवरी समय सत्यापित करता है, लेकिन पेट भरने की पुष्टि नहीं करता।','ಕ್ಯಾಟಲಾಗ್ ಖಾರ, ಬೆಲೆ ಮತ್ತು ವಿತರಣಾ ಸಮಯವನ್ನು ಪರಿಶೀಲಿಸುತ್ತದೆ, ಆದರೆ ಎಷ್ಟು ಹೊಟ್ಟೆ ತುಂಬುತ್ತದೆ ಎಂಬುದನ್ನು ಅಲ್ಲ.')+'\n\n'+outcome.text;
     await complete({...outcome,verifiedFallback:true},false,false);return;
    }
   }

   const pairRequest=explicitPairComparison(message),pairPick=pairRecommendation(message);
   if(pairRequest||pairPick){
    setRoute(pairPick?'verified_pair_recommendation':'verified_pair_comparison');execution.resolve({action:pairPick?'recommend':'compare'});
    const pair=comparedPair(priorState.memory,profileKey);
    const options=remembered.memory.preferences.browse_city?undefined:pairRequest?priorOptions:pair?.options;
    const outcome=await compareDishes(pairRequest?message:'compare','value',options,remembered.memory,hard,call,lang);
    rememberComparison(remembered.memory,outcome.suggestions,profileKey);
    const winner=pairPick?recordRecommendation(outcome.suggestions):undefined;
    await complete({...outcome,comparedDishes:outcome.suggestions,suggestions:undefined,replyFacts:winner?{recommendedDish:winner}:undefined,verifiedFallback:true,preservePreview:true},false,false,true);return;
   }
   const replacePair=!input.message.includes('?')?comparisonReplacement(message):null;
   if(replacePair&&!remembered.memory.preferences.browse_city){
    setRoute('verified_comparison_replace');execution.resolve({action:'replace'});
    const cart=await call('view_cart',{});
    const source=Array.isArray(cart?.items)&&cart.items.length===1?cart.items[0]:undefined;
    const target=source?comparedReplacement(priorState.memory,profileKey,source.dish_id,replacePair.runnerUp):undefined;
    const fresh=target&&source?await refreshOption({...target,quantity:source.quantity},remembered.memory,hard,call):null;
    if(fresh&&source){
     const updated=await call('replace_cart_item',{cart_item_id:source.cart_item_id,dish_id:fresh.dish_id,quantity:source.quantity,expected_version:cart.version,...(remembered.memory.preferences.spice_level?{spice_level:remembered.memory.preferences.spice_level}:{})});
     if(Array.isArray(updated?.items)){
      remembered.memory.comparison=null;invalidateOptions();await complete(await previewCart(call,lang),false,false);return;
     }
    }
    await complete({text:localCopy(lang,'I could not verify the requested comparison replacement for the current single-item cart. The cart is unchanged. Choose a current dish or ask for a new comparison.','वर्तमान एक-वस्तु कार्ट के लिए तुलना का बदली व्यंजन सत्यापित नहीं हुआ। कार्ट नहीं बदला। नई तुलना या व्यंजन चुनें।','ಪ್ರಸ್ತುತ ಒಂದು ತಿನಿಸಿನ ಕಾರ್ಟ್‌ಗೆ ಹೋಲಿಕೆಯ ಬದಲಿ ಪರಿಶೀಲಿಸಲಾಗಲಿಲ್ಲ. ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ. ಹೊಸ ಹೋಲಿಕೆ ಅಥವಾ ತಿನಿಸನ್ನು ಆರಿಸಿ.'),actions:['cart'],verifiedFallback:true,preservePreview:true},false,false,true);return;
   }
   if(betterRating(message)){
    execution.resolve({action:'search'});setRoute('verified_rating_refinement');
    const anchor=focusedOption(priorState.memory,profileKey)??recommendedOption(priorState.memory,profileKey);
    const previousRatings=(priorOptions??[]).flatMap(d=>d.rating===undefined?[]:[d.rating]);
    const baseline=/\b(?:highest|top)[- ]rated\b/i.test(message)?undefined:anchor?.rating??(previousRatings.length?Math.max(...previousRatings):undefined);
    const args=refinementArgs(remembered.memory,hard,user.budgetPaise/100);
    if(baseline!==undefined&&baseline>=5){
     await complete({text:localCopy(lang,'The reference is already rated 5/5. No higher catalogue rating is possible. Your cart is unchanged.','संदर्भ की रेटिंग पहले ही 5/5 है। इससे ऊँची रेटिंग नहीं है। कार्ट नहीं बदला।','ಉಲ್ಲೇಖದ ರೇಟಿಂಗ್ ಈಗಾಗಲೇ 5/5. ಇದಕ್ಕಿಂತ ಹೆಚ್ಚಿನ ರೇಟಿಂಗ್ ಸಾಧ್ಯವಿಲ್ಲ. ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ.'),verifiedFallback:true,preservePreview:true},false,false,true);return;
    }
    const outcome=await runDiscovery('Find food',call,lang,{...args,sort_by:'recommended',sort_direction:'desc',...(baseline===undefined?{}:{min_rating:Math.round((baseline+0.01)*100)/100})});
    delete outcome.discovery;
    if(outcome.noMatches&&baseline!==undefined){
     await complete({text:localCopy(lang,`No available dish is rated higher than ${baseline}/5 within your current restrictions. I did not relax your budget, diet, allergens or delivery limit.`,`वर्तमान सीमाओं में ${baseline}/5 से ऊँची रेटिंग वाला व्यंजन नहीं मिला। आपकी सीमाएँ नहीं बदलीं।`,`ಪ್ರಸ್ತುತ ಮಿತಿಗಳಲ್ಲಿ ${baseline}/5 ಗಿಂತ ಹೆಚ್ಚಿನ ರೇಟಿಂಗ್ ತಿನಿಸು ಸಿಗಲಿಲ್ಲ. ನಿಮ್ಮ ಮಿತಿಗಳು ಬದಲಾಗಿಲ್ಲ.`),verifiedFallback:true,preservePreview:true},false,false,true);return;
    }
    if(outcome.suggestions?.length){
     remembered.memory.preferences.sort_by='recommended';remembered.memory.preferences.sort_direction='desc';remembered.memory.searchPage=undefined;
     invalidateOptions();
     if(lang==='en')outcome.suggestions[0].recommended_reason='Highest-rated verified match';
     outcome.text=localCopy(lang,baseline===undefined?'Highest-rated eligible options, with your current restrictions unchanged.':`These eligible options are rated higher than ${baseline}/5.`,'वर्तमान सीमाओं में ऊँची रेटिंग वाले विकल्प।','ಪ್ರಸ್ತುತ ಮಿತಿಗಳಲ್ಲಿ ಹೆಚ್ಚಿನ ರೇಟಿಂಗ್ ಹೊಂದಿರುವ ಆಯ್ಕೆಗಳು.')+'\n\n'+outcome.text;
    }
    await complete(outcome,false,false,!outcome.suggestions?.length);return;
   }
   const goal=conversationGoal(message,namedDishRequest);
   if(goal){
    const anchor=goal.kind==='similar_faster'?(focusedOption(priorState.memory,profileKey)??recommendedOption(priorState.memory,profileKey)??(priorOptions?.length===1?priorOptions[0]:undefined)):undefined;
    // Similarity must have a live, unambiguous referent. Do not widen the search
    // or choose a random historical dish when the user has not selected one.
    if(goal.kind==='similar_faster'&&!anchor){
     await complete({text:alternativeText(lang),preservePreview:true,verifiedFallback:true},false,false,true);return;
    }
    // Explicit new named budget replaces the previous search budget, never
    // the user's saved spending cap or any existing cart restrictions.
    if(goal.kind==='named'){
     const cap=extractConstraints([message]).max_price;
     if(cap!==undefined)remembered.memory.task.max_price=cap;
    }
    applyConversationGoal(remembered.memory,goal);
    if(anchor)remembered.memory.preferences.fasterThan=Math.min(remembered.memory.preferences.fasterThan??Infinity,anchor.eta_minutes);
    hard=mergeConstraints(remembered.memory.task,remembered.memory.sticky);
    invalidateOptions();execution.resolve({action:'search'});setRoute('verified_conversation_goal');
    const conflict=categoryConflict();
    if(conflict){recordRefusal(conflict);await complete(securityReply(conflict,lang),false,false);return;}
    const args=refinementArgs(remembered.memory,hard,user.budgetPaise/100);
    if(goal.kind==='novelty'){
     const recent=await db.order.findMany({where:{userId:user.id,status:'DELIVERED'},orderBy:{createdAt:'desc'},take:30,include:{items:true}});
     const past=new Set(recent.flatMap(o=>o.items.map(i=>baseDish(i.name))));
     const city=remembered.memory.preferences.browse_city??user.city;
     // Exclude exact catalogue IDs for every known variant of a previously
     // delivered dish, not merely the first page of candidates.
     const catalogue=past.size?await db.dish.findMany({where:{restaurant:{city}},select:{id:true,name:true}}):[];
     const excluded=catalogue.filter(d=>past.has(baseDish(d.name))).map(d=>d.id);
     if(excluded.length>maxSeenDishes){await complete({text:tr(lang,'Too many past dish variants to verify a fresh search. Please narrow the search.'),verifiedFallback:true},false,false);return;}
     remembered.memory.preferences.novelty_excluded=excluded;
     const previouslyShown=new Set(referenceBatches(priorState.memory,profileKey).flatMap(batch=>batch.map(d=>baseDish(d.name))));
     const result=await runDiscovery('Find food',async(name,query)=>{
      const data=await call(name,query);
      if(!Array.isArray(data?.results))return data;
      const byId=new Map(data.results.map((r:any)=>[r.dish.dish_id,r]));
      return {...data,results:rankGoal(data.results.map((r:any)=>r.dish),'novelty',past,false,previouslyShown).map(d=>byId.get(d.dish_id))};
     },lang,{...refinementArgs(remembered.memory,hard,user.budgetPaise/100),sort_by:'recommended'});
     await recover(result);
     if(result.suggestions?.length)result.text=goalNote(goal.kind,lang,past.size>0)+'\n\n'+result.text;
     await complete(result,false,false);return;
    }
    if(goal.kind==='value'||goal.kind==='texture'||goal.kind==='affordable'||goal.kind==='similar_faster'){
     const outcome=await runDiscovery('Find food',async(name,query)=>{
      // Sample multiple catalogue rankings; every call carries the same
      // hard constraints. Never treat a failed or closed search as candidates.
      const sorts=goal.kind==='affordable'?['price']:['recommended','price','eta'];
      const byId=new Map<string,any>();
      let first:any;
      for(const sort of sorts){
       const data=await call(name,{...query,sort_by:sort,sort_direction:sort==='recommended'?'desc':'asc',limit:30});
       if(!Array.isArray(data?.results)||data.coverage?.unsupported?.length||data.availability)return data;
       first??=data;
       for(const row of data.results)if(row.dish?.dish_id)byId.set(row.dish.dish_id,row);
      }
      const rows=[...byId.values()].map(r=>r.dish);
      const ranked=anchor?similarFaster(rows,anchor):rankGoal(rows,goal.kind,new Set(),goal.affordable);
      // A similar-dish shortlist has its own count, not the broad catalogue count.
      return {...first,...(anchor?{total_matches:ranked.length}:{}),results:ranked.map(d=>byId.get(d.dish_id))};
     },lang,{...args,sort_by:'recommended'});
     delete outcome.discovery;
     if(anchor&&outcome.noMatches){
      await complete({text:alternativeText(lang,anchor),verifiedFallback:true},false,false);return;
     }
     if(!anchor)await recover(outcome);
     if(outcome.suggestions?.length){
      const note=goalNote(goal.kind,lang,false);
      if(note)outcome.text=note+'\n\n'+outcome.text;
      if(anchor)outcome.text=alternativeText(lang,anchor,true)+'\n\n'+outcome.text;
      if(lang==='en'&&goal.affordable)outcome.text='I prioritized lower delivered prices'+(goal.kind==='texture'?' within each texture-confidence group':'')+' without changing your budget. '+outcome.text;
      if(lang==='en'&&goal.kind==='value'){
       outcome.suggestions[0].recommended_reason='Best value in this sample';
       outcome.text=selectionReason(outcome.suggestions,'value')+'\n\n'+outcome.text;
      }
      if(lang==='en'&&goal.kind==='texture'){
       const likely=outcome.suggestions.filter(d=>inferredCrispness(d.name));
       outcome.text+=(likely.length?'\n\nTypically crisp by dish name (inferred, not verified): '+likely.map(d=>d.name).join(', ')+'.':'\n\nNo likely crisp match was found in the checked shortlist.');
      }
     }
     await complete(outcome,false,false);return;
    }
    const result=await personalizedDiscovery('Find food',args,goal.kind==='named'?{count:discoveryCount(message)}:undefined);
    await recover(result);
    if(goal.kind==='pick'&&result.suggestions?.length){
     const pick=result.suggestions[0];
     if(lang==='en'){pick.recommended_reason='My pick from this menu';result.text='My pick is **'+pick.name+'** (₹'+pick.total_price+' including delivery, estimated '+pick.eta_minutes+' minutes).\n\n'+selectionReason(result.suggestions,'pick')+'\n\n'+result.text;}
    }
    await complete(result,false,false);return;
   }
   if(lang==='en'&&/^(?:which (?:one|dish|option) would you (?:personally )?recommend(?: and why)?|which one do you recommend and why)[.!?]*$/i.test(message)&&priorOptions?.length){
    setRoute('verified_personal_recommendation');execution.resolve({action:'recommend'});
    const outcome=await compareDishes(message,'value',priorOptions,remembered.memory,hard,call,lang);
    const winner=recordRecommendation(outcome.suggestions);
    await complete({...outcome,comparedDishes:outcome.suggestions,suggestions:undefined,replyFacts:winner?{recommendedDish:winner}:undefined,verifiedFallback:true,preservePreview:true},false,false,true);return;
   }
   if(checkoutPreviewRequest(message)){
    setRoute('verified_checkout_preview');await complete(await previewCart(call,lang),false,false);return;
   }
   if(pendingReviewMutation(message,priorState.memory,profileKey)){
    setRoute('review_clarification');await complete({text:tr(lang,'Choose a current dish card or say add followed by its exact name. Your cart is unchanged.'),verifiedFallback:true},false,false);return;
   }
   const review=pendingReview(priorState.memory,profileKey,message)??resolveReview(message,priorOptions,referenceBatches(priorState.memory,profileKey),(focusedOption(priorState.memory,profileKey)??recommendedOption(priorState.memory,profileKey)));
   if(review){
    setRoute('verified_dish_review');
    const outcome=await reviewOptions(review,remembered.memory,hard,profileKey,call,lang);
    const why=/^(?:why did you recommend (?:this|that) (?:dish|option)|why this (?:dish|option))[.!?]*$/i.test(message);
    if(why&&outcome.reviewedDishes?.length===1){
     const d=outcome.reviewedDishes[0];
     outcome.text=localCopy(lang,`I suggested ${d.name} because it matches the active catalogue restrictions: ₹${d.total_price} including delivery, estimated ${d.eta_minutes} minutes, ${d.spice_level} spice${d.rating===undefined?'':', rated '+d.rating+'/5'}. Here are the verified details:`,'यह विकल्प वर्तमान कैटलॉग सीमाओं से मेल खाता है। सत्यापित विवरण:','ಈ ಆಯ್ಕೆ ಪ್ರಸ್ತುತ ಕ್ಯಾಟಲಾಗ್ ಮಿತಿಗಳಿಗೆ ಹೊಂದಿದೆ. ಪರಿಶೀಲಿತ ವಿವರಗಳು:')+'\n\n'+outcome.text;
    }
    await complete({...outcome,verifiedFallback:true},Boolean(review.historical),!why&&Boolean(outcome.reviewedDishes?.length));return;
   }
   remembered.memory.reviewChoice=null;
   const known=explicitSearchEdit||casualQuantity?null:knownDiscovery(message);
   if(known){
    applyKnownDiscovery(remembered.memory,known);hard=mergeConstraints(remembered.memory.task,remembered.memory.sticky);
    invalidateOptions();execution.resolve({action:'search'});setRoute('verified_discovery');
    const conflict=categoryConflict();
    if(conflict){recordRefusal(conflict);setRoute('security_refusal');await complete(securityReply(conflict,lang),false,false);return;}
    const result=await personalizedDiscovery(message,refinementArgs(remembered.memory,hard,user.budgetPaise/100),{count:discoveryCount(message)});
    await recover(result);await complete(result,false,parsed.text===input.message.trim()&&!result.replyFacts?.listing);return;
   }
  }
  const selected=verified?selectionWithFocus(message,priorOptions,priorState.memory,profileKey):null;
  if(verified&&(selected||isChoice(message))){
   const option=selected;
   if(!option){await complete(staleChoice(lang));return}
   const fresh=await refreshOption(option,remembered.memory,hard,call);
   if(!fresh){invalidateOptions();await complete(staleChoice(lang));return}
   setRoute('verified_current_selection');invalidateOptions();await complete(await addChoice(fresh.dish_id,call,lang,fresh.quantity??1,remembered.memory.preferences.spice_level),false,false);return;
  }
  const directName=verified&&!c.pendingConfirmationId&&!remembered.memory.preferences.browse_city?explicitNamedAdd(message):undefined;
  if(directName){
   execution.resolve({action:'select'});setRoute('verified_named_selection');
   const args=refinementArgs(remembered.memory,hard,user.budgetPaise/100);
   delete args.query;delete args.browse_city;delete args.menu_only;
   const outcome=await runDiscovery('Find food',async(name,a)=>{
    const receipt=await call(name,{...a,limit:30});
    return exactNamedReceipt(directName,receipt);
   },lang,{...args,query:directName,dish_name_only:true,quantity:1},{count:6});
   const options=outcome.suggestions??[];
   if(options.length===1&&outcome.replyFacts?.listing&&(outcome.replyFacts.listing as {matching?:number}).matching===1){
    invalidateOptions();await complete(await addChoice(options[0].dish_id,call,lang,1,remembered.memory.preferences.spice_level),false,false);return;
   }
   if(options.length){
    setOptions(remembered.memory,options,profileKey);remembered.memory.pendingAdd={options,profileKey,expiresAt:Date.now()+5*60_000};memoryToSave=remembered.memory as Prisma.InputJsonValue;
    await complete({...outcome,text:tr(lang,'Choose the exact dish by its option number or displayed price. Your cart is unchanged.')+'\n\n'+options.map((d,i)=>(i+1)+'. '+d.name+' — '+d.restaurant_name+' · ₹'+d.total_price).join('\n'),verifiedFallback:true},false,false,true);return;
   }
   await complete({...outcome,verifiedFallback:true},false,false);return;
  }
  const namedDish=verified&&c.pendingConfirmationId?namedSelectionTarget(message):undefined;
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
  if(verified&&priorOptions?.length&&comparisonIntent(message)&&/^(?:compare (?:these|the) (?:options|dishes)|compare (?:the )?(?:first|second|third) and (?:first|second|third)(?: options| dishes)?|which (?:is good (?:on|among) these both|one is (?:better|cheaper|faster|less spicy)|dish is better))[.!?]*$/i.test(message)){
   setRoute('dish_comparison');
   const comparison=await compareDishes(message,comparisonIntent(message)!,priorOptions,remembered.memory,hard,call,lang);
   rememberComparison(remembered.memory,comparison.suggestions,profileKey);
   const winner=/^which\b/i.test(message)?recordRecommendation(comparison.suggestions):undefined;
   await complete({...comparison,comparedDishes:comparison.suggestions,suggestions:comparison.suggestions?priorOptions:undefined,replyFacts:winner?{recommendedDish:winner}:undefined,verifiedFallback:true},false,false,true);return;
  }
  const currentSpice=priorState.memory.preferences.spice_level;
  const reduceHeat=relativeHeatFollowup(message)??relativeHeatFollowup(input.message);
  const explicitSpice=spiceFollowup(message)??(reduceHeat?(currentSpice==='extra_hot'?'hot':currentSpice==='hot'?'medium':'mild'):undefined);
  if(verified&&remembered.memory.searching&&(explicitSpice||cheaperFollowup(message))){
   const cart=await call('view_cart',{});
   if(Array.isArray(cart?.items)&&!cart.items.length){
    // This fully consumed relative expression changes only one soft
    // preference; generic lexical parsing could mistake "less spicy" for hot.
    if(reduceHeat&&explicitSpice)remembered.memory.preferences.spice_level=explicitSpice;
    else applySearchPlan(remembered.memory,{action:'search',...(explicitSpice?{spice:explicitSpice}:{cheaper:true})},message,priorOptions??earlier);
    hard=mergeConstraints(remembered.memory.task,remembered.memory.sticky);
    invalidateOptions();setRoute('constraint_followup');
    const result:PlanOutcome=await runDiscovery('Find food',call,lang,refinementArgs(remembered.memory,hard,user.budgetPaise/100));
    await recover(result);
    if(reduceHeat?.filling)result.text=localCopy(lang,'The catalogue can verify spice level, but not portion size or how filling a dish will be.','कैटलॉग तीखेपन की पुष्टि कर सकता है, लेकिन परोसने की मात्रा या पेट भरने की नहीं।','ಕ್ಯಾಟಲಾಗ್ ಖಾರದ ಮಟ್ಟವನ್ನು ಪರಿಶೀಲಿಸಬಹುದು, ಆದರೆ ಭಾಗದ ಗಾತ್ರ ಅಥವಾ ಎಷ್ಟು ಹೊಟ್ಟೆ ತುಂಬುತ್ತದೆ ಎಂಬುದನ್ನು ಅಲ್ಲ.')+'\n\n'+result.text;
    await complete(result,false,false);return;
   }
  }
  // A fully consumed budget-conditioned or named quantity edit is an absolute
  // cart change, not a new discovery or approval of a pending checkout.
  const cartQuantity=casualQuantity??(verified?parseCartQuantityEdit(input.message):undefined);
  if(cartQuantity){
   setRoute(cartQuantity.quoteOnly?'verified_portion_quote':'verified_quantity');execution.resolve({action:cartQuantity.quoteOnly?'cart':'quantity'});
   if(cartQuantity.limitPaise!==undefined){
    remembered.memory.task=mergeConstraints(remembered.memory.task,{max_price:cartQuantity.limitPaise/100});
    hard=mergeConstraints(remembered.memory.task,remembered.memory.sticky);
   }
   const cap=Math.min(user.budgetPaise,Math.round((hard.max_price??Infinity)*100));
   const outcome=await executeCartQuantityEdit(cartQuantity,call,cap);
   remembered.memory.decision=null;remembered.memory.pendingAlternative=false;
   if(outcome.kind==='conflict'){
    const {cart,item,totalPaise,budgetPaise}=outcome;
    const single=cart.items.length===1;
    const result:PlanOutcome=single?budgetConflict(lang,item,cartQuantity.quantity,totalPaise,budgetPaise,!cartQuantity.alternatives):
     {text:localCopy(lang,`Changing ${item.name} to ${cartQuantity.quantity} portions would bring the entire cart to ₹${totalPaise/100} including delivery, above your active ₹${budgetPaise/100} limit. Your cart is unchanged.`,`${item.name} की मात्रा बदलने पर डिलीवरी सहित कुल ₹${totalPaise/100} होगा, जो ₹${budgetPaise/100} की सीमा से अधिक है। कार्ट नहीं बदला।`,`${item.name} ಪ್ರಮಾಣ ಬದಲಿಸಿದರೆ ವಿತರಣೆ ಸೇರಿ ಒಟ್ಟು ₹${totalPaise/100} ಆಗುತ್ತದೆ; ₹${budgetPaise/100} ಮಿತಿಗಿಂತ ಹೆಚ್ಚು. ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ.`)};
    if(single){
     // Keep the persisted cart cap and all safety restrictions. A replacement
     // quote includes all portions and delivery; it is not an additive card.
     remembered.memory.preferences.quantity=cartQuantity.quantity;remembered.memory.preferences.sort_by='price';
     remembered.memory.pendingAlternative=!cartQuantity.alternatives;remembered.memory.searching=true;
     if(cartQuantity.alternatives){
      const persisted=await db.cart.findFirst({where:{id:cart.cart_id,userId:user.id,version:cart.version},select:{maxEtaMinutes:true,requestDiet:true,excludedAllergens:true}});
      if(persisted){
       const limits=replacementSearchConstraints(hard,user,persisted,budgetPaise/100);
       const args=refinementArgs(remembered.memory,limits,user.budgetPaise/100);
       delete args.query;delete args.dish_name_only;delete args.browse_city;delete args.menu_only;delete args.novelty_excluded;
       execution.resolve({action:'search'});
       const quotes=await runDiscovery('Find food',call,lang,{...args,quantity:cartQuantity.quantity,sort_by:'price',sort_direction:'asc'});
       result.text+='\n\n'+(quotes.suggestions?.length?
        localCopy(lang,'Verified replacement quotes (not additions):','सत्यापित बदलने के विकल्प (कार्ट में नहीं जोड़े गए):','ಪರಿಶೀಲಿಸಿದ ಬದಲಿ ಆಯ್ಕೆಗಳು (ಕಾರ್ಟ್‌ಗೆ ಸೇರಿಸಿಲ್ಲ):')+'\n'+quotes.suggestions.map(d=>`- ${cartQuantity.quantity} × ${d.name} · ₹${d.total_price} including delivery · ${d.eta_minutes} min`).join('\n'):
        localCopy(lang,'I could not verify a replacement within your current limits.','वर्तमान सीमाओं में कोई सत्यापित विकल्प नहीं मिला।','ಪ್ರಸ್ತುತ ಮಿತಿಗಳಲ್ಲಿ ಬದಲಿ ಆಯ್ಕೆ ಪರಿಶೀಲಿಸಲಾಗಲಿಲ್ಲ.'));
      }else result.text+='\n'+localCopy(lang,'The cart changed or could not be verified for replacement quotes. Please review it.','बदली के विकल्पों के लिए कार्ट सत्यापित नहीं हो सका।','ಬದಲಿ ಆಯ್ಕೆಗಳಿಗೆ ಕಾರ್ಟ್ ಪರಿಶೀಲಿಸಲಾಗಲಿಲ್ಲ.');
     }
    }
    await complete({...result,actions:['cart'],verifiedFallback:true},false,false);return;
   }
   if(outcome.kind==='quoted'){
    const {item,totalPaise,budgetPaise}=outcome;
    await complete({text:localCopy(lang,`${cartQuantity.quantity} total portions of ${item.name} would cost ₹${totalPaise/100} including delivery, within your ₹${budgetPaise/100} budget. Your cart is unchanged. To set that total quantity, say “change ${item.name} to ${cartQuantity.quantity} portions”.`,`${item.name} के कुल ${cartQuantity.quantity} हिस्सों की कीमत डिलीवरी सहित ₹${totalPaise/100} होगी। कार्ट नहीं बदला। मात्रा बदलने के लिए स्पष्ट अनुरोध करें।`,`${item.name} ನ ಒಟ್ಟು ${cartQuantity.quantity} ಭಾಗಗಳಿಗೆ ವಿತರಣೆ ಸೇರಿ ₹${totalPaise/100}. ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ. ಪ್ರಮಾಣ ಬದಲಿಸಲು ಸ್ಪಷ್ಟವಾಗಿ ಕೇಳಿ.`),actions:['cart'],verifiedFallback:true},false,false);return;
   }
   if(outcome.kind==='updated'||outcome.kind==='unchanged'){
    invalidateOptions();
    if(outcome.kind==='updated')await complete(await previewCart(call,lang),false,false);
    else await complete({...await readCart(()=>Promise.resolve(outcome.cart),lang),verifiedFallback:true},false,false);
    return;
   }
   const text=outcome.kind==='empty'?tr(lang,'Your cart is empty. Choose a dish first.'):
    outcome.kind==='ambiguous'?tr(lang,'Which exact dish in your cart should I change? Your cart is unchanged.'):
    tr(lang,'I could not verify the quantity change. Review the current cart before trying again. No order was placed.');
   await complete({text,actions:['cart'],verifiedFallback:true},false,false);return;
  }
  const quotedQuantity=portionQuote(input.message);
  const requestedQuantity=quotedQuantity??quantityFollowup(message.replace(/^actually,?\s+/i,''));
  if(verified&&requestedQuantity!==undefined){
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
    if(/\bquantity of (?:that|this|the) dish\b/i.test(message)){
     const active=priorOptions??[];
     const target=focusedOption(priorState.memory,profileKey)??recommendedOption(priorState.memory,profileKey)??(active.length===1?active[0]:undefined);
     if(active.length&&!target||target&&cart.items[0]?.dish_id!==target.dish_id){
      await complete({text:tr(lang,'Which dish should I change the quantity of?'),preservePreview:true,verifiedFallback:true},false,false);return;
     }
    }
    const result=await runSimpleOrder('make it '+quantity,undefined,(name,args)=>name==='view_cart'?Promise.resolve(cart):call(name,args),lang,hard);
    if(result){
     if(result.budgetConflict){remembered.memory.preferences.quantity=quantity;remembered.memory.preferences.sort_by='price';delete remembered.memory.preferences.cheaperThan;remembered.memory.pendingAlternative=true;remembered.memory.searching=true;}
     await complete(result,false,false);return;
    }
   }
   if(/\b(?:basket|cart) to \w+ portions?\b/i.test(message)&&quotedQuantity===undefined){
    await complete({...await readCart(()=>Promise.resolve(cart),lang),preservePreview:true,verifiedFallback:true},false,false);return;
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
  // The existing strict order grammar consumes the entire request. A clear,
  // explicitly delegated order should not fail merely because a remote model
  // is overloaded. This path can prepare a preview, never place an order.
  // Leave ambiguous/novel requests and cross-city browsing to the planner.
  const delegated=simpleOrderIntent(message);
  if(process.env.GENIE_AGENT_MODE!=='offline'&&delegated?.kind==='select'&&!input.message.includes('?')
   &&!remembered.memory.preferences.browse_city&&!unsupportedExclusion(message)
   &&!unsupportedAllergens([...user.allergens,...(hard.exclude_allergens??[])]).length
   &&(delegated.spice||hard.max_price!==undefined||hard.max_eta_minutes!==undefined||hard.diet||hard.exclude_allergens?.length)){
   execution.resolve({action:'order'});setRoute('verified_delegated_order');
   const outcome=await runSimpleOrder(message,undefined,call,lang,hard);
   if(outcome){
    invalidateOptions();remembered.memory.searching=false;
    const spice=outcome.preview?.items.length===1?outcome.preview.items[0].spice_level:undefined;
    if(spice==='mild'||spice==='medium'||spice==='hot'||spice==='extra_hot')remembered.memory.preferences.spice_level=spice;
    await complete({...outcome,verifiedFallback:true},false,false);return;
   }
  }
  if(process.env.GENIE_AGENT_MODE!=='offline'&&/^(?:something (?:nice|good|tasty)|anything (?:nice|good|tasty))[.!?\s]*$/i.test(message)){
   setRoute('verified_order_clarification');
   const outcome=await runCatalogRequest(message,call,lang);
   if(outcome){await complete({...outcome,verifiedFallback:true},false,false);return}
  }
  if(live){
   // The model interprets language; it never receives a payment, checkout or
   // direct write tool. All writes use existing, explicit-intent executors.
   const batches=referenceBatches(priorState.memory,profileKey);
   const categorySearch=(requestsNonveg(controls.rest)||requestsEggCategory(controls.rest))&&!/\b(?:place|add|remove|swap|replace|order|track|cancel|confirm|cart|compare|why|what is|ingredients|allergens)\b/i.test(controls.rest)
    &&/\b(?:food|meals?|dish(?:es)?|items?|options?|list|want|need|show|find|recommend|give|looking for|prefer)\b/i.test(message);

   const priorMeal=recoveredMeal?.request;
   let plan:LlmPlan;let emptyCart=false;
   try{const cartContext=await db.cart.findUnique({where:{userId:user.id},select:{items:{take:20,select:{quantity:true,dish:{select:{name:true,spiceLevel:true,pricePaise:true}}}}}});emptyCart=!cartContext?.items.length;const r=await planWithLlm({cart:cartContext?.items.map(i=>({name:i.dish.name,quantity:i.quantity,spice:i.dish.spiceLevel,unitPrice:i.dish.pricePaise/100}))??[],message,originalMessage:input.message,savedPreferences,focusedId:focusedOption(priorState.memory,profileKey)?.dish_id,recommendedId:recommendedOption(priorState.memory,profileKey)?.dish_id,originalBudget:remembered.memory.originalBudget,mealRequest:priorMeal,language:lang,profile:{diet:user.diet,allergens:user.allergens,city:user.city,budget:user.budgetPaise/100},constraints:hard,preferences:publicSearchPreferences(remembered.memory.preferences),pendingQuestion:decision?(clarification(decision)?clarificationFacts(decision):{kind:decision.kind,eta:decision.eta,spice:decision.spice}):null,active:priorOptions?.map(candidateFacts)??[],batches:batches.map(b=>b.slice(0,6).map(candidateFacts)),history:safeHistory.slice(-6).map(m=>({role:m.role,content:m.content.slice(0,600)}))},inference);plan=r.plan;emit('model_status',{stage:'planner',status:'ok',action:plan.action})}
   catch(e){
    const reason=providerFailure(e);
    setRoute('llm_planner_unavailable');emit('model_status',{stage:'planner',status:'provider_or_schema_error',reason,...(e instanceof InferenceError&&e.retryAfterMs!==undefined?{retryAfterMs:e.retryAfterMs}:{})});
    // Safe read-only service continuity for an unambiguous cart/help request.
    // No search or mutation is inferred if the planner fails.
    const help=guideReply(input.message,lang)??guideReply(message,lang)??subjectiveFoodReply(message,lang);
    if(help){await complete(help,false,false);return}
    if(/^(?:what (?:do i have|is) in my cart|show (?:me )?my cart|view (?:my )?cart|review (?:my )?cart|my cart)[.!?]*$/i.test(message)){await complete(await readCart(call,lang),false,false);return}
    // Once the planner fails, a second bounded parser may recover a
    // fully specified *read* only. No guessed action, reference or write.
    const recoveredRead=reason!=='cancelled'&&!c.pendingConfirmationId&&!cityRequest&&!routedMeal&&!remembered.memory.preferences.browse_city?providerReadRecovery(input.message):undefined;
    if(recoveredRead){
     execution.resolve({action:'search'});setRoute('verified_discovery');
     applyKnownDiscovery(remembered.memory,recoveredRead.args);hard=mergeConstraints(remembered.memory.task,remembered.memory.sticky);
     invalidateOptions();
     const conflict=categoryConflict();
     if(conflict){recordRefusal(conflict);await complete(securityReply(conflict,lang),false,false);return;}
     const outcome=await personalizedDiscovery(recoveredRead.message,refinementArgs(remembered.memory,hard,user.budgetPaise/100),{count:discoveryCount(recoveredRead.message)});
     // No second inference attempt for narration, and no automatic relaxation.
     await complete({...outcome,verifiedFallback:true},false,false);return;
    }
    const goal=comparisonIntent(message);
    if(categorySearch||explicitSearchEdit){plan={action:'search',...(shortDish?{query:shortDish}:{})};}
    else if(goal==='value'&&priorOptions?.length&&/^which (?:one|dish|option)\b/i.test(message)&&!/\b(?:earlier|previous|last|first|second|third)\b/i.test(message)){
     plan={action:'recommend',goal};
    }else{
     // Unresolved language must not be converted into speculative search
     // or leave an old checkout approval active. Offer a usable next step.
     const note=reason==='rate_limited'
      ?localCopy(lang,'The language service is temporarily rate-limited. I can still search the verified menu directly.','भाषा सेवा की अनुरोध सीमा अभी पूरी है। मैं सीधे सत्यापित मेनू में खोज सकता हूँ।','ಭಾಷಾ ಸೇವೆಯ ವಿನಂತಿ ಮಿತಿ ಈಗ ತಲುಪಿದೆ. ಪರಿಶೀಲಿಸಿದ ಮೆನುವಿನಲ್ಲಿ ನೇರವಾಗಿ ಹುಡುಕಬಹುದು.')
      :localCopy(lang,'The language service cannot interpret this request right now.','भाषा सेवा अभी इस अनुरोध को समझ नहीं पा रही है।','ಭಾಷಾ ಸೇವೆಗೆ ಈಗ ಈ ವಿನಂತಿಯನ್ನು ಅರ್ಥಮಾಡಿಕೊಳ್ಳಲು ಸಾಧ್ಯವಾಗಿಲ್ಲ.');
     await complete({...unresolvedReply(lang),text:note+' '+unresolvedReply(lang).text,verifiedFallback:true},false,false);return;
    }
   }
   const resolved=resolveIntent(plan,{explicitSearchEdit,shortDish,namedDishRequest:Boolean(namedDishRequest),categorySearch,emptyCart,searching:remembered.memory.searching,explicitSpice:spiceFollowup(message),cheaper:cheaperFollowup(message)});
   plan=resolved;
   execution.resolve(resolved);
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
     if(plan.action==='compare')rememberComparison(remembered.memory,comparedDishes,profileKey);
     const asksForRecommendation=plan.action==='recommend'||/^which\b/i.test(message)&&comparisonIntent(message)!==null;
     const winner=asksForRecommendation?recordRecommendation(comparedDishes):undefined;
     const cards=historical?comparedDishes:comparedDishes?.length?priorOptions:undefined;
     await complete({...outcome,comparedDishes,suggestions:cards,replyFacts:winner?{recommendedDish:winner}:undefined,verifiedFallback:true},historical,false,true);return;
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
    case 'recall':await complete(recall(),false,false);return;
    case 'dismiss_suggestions':{
     invalidateOptions();remembered.memory.lastSuccessful=null;remembered.memory.referenceHistory=[];remembered.memory.lastRecommendation=null;remembered.memory.comparison=null;
     await complete({text:'The remembered suggestion batches were cleared. Saved settings and chat constraints are still in effect.',replyFacts:{suggestionsCleared:true},verifiedFallback:true});return;
    }
    case 'preview':await complete(/\b(?:review|preview|checkout|check out|confirm|place order)\b/i.test(message)?await previewCart(call,lang):await readCart(call,lang));return;
    case 'order_history':await readOrderHistory();return;
    case 'track':await trackScoped(trackingScope(message)??'context');return;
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
    case 'context':{const phrases={usual:'my usual',weather:'weather recommendations',time:'meal for this time',surprise:'surprise me'};await complete(await contextual(user,phrases[plan.context??'time'],call,lang,plan.context==='surprise'?shownNames():[])??{text:'Ask what meal or preference the user wants.'});return}
    case 'help':{const help=guideReply(message,lang);await complete(help?{...help,verifiedFallback:true}:{text:'Explain relevant supported app functionality without inventing features.'});return}
    case 'clarify':if(remembered.memory.searching&&plan.clarify_field){offerDecision(remembered.memory,profileKey,plan.clarify_field);await complete({text:'A search clarification is needed. A validated question follows.',verifiedFallback:true},false,false);return}
    case 'answer':
     await complete(plan.action==='clarify'
      ?{text:'Ask one focused clarification about the user request. Suggested question: '+(plan.question??'Identify the missing information.'),preservePreview:true}
      :{text:'Respond naturally without inventing catalogue or account facts.',replyFacts:{conversation:safeHistory.slice(-4).map(turn=>({role:turn.role,content:turn.content.slice(0,600)}))},preservePreview:true});
     return;
   }
  }
  if(verified&&!live){
   if(process.env.NODE_ENV==='production'&&!c.pendingConfirmationId&&!cityRequest&&!routedMeal&&!remembered.memory.preferences.browse_city){
    const recoveredRead=providerReadRecovery(input.message);
    if(recoveredRead){
     execution.resolve({action:'search'});setRoute('verified_discovery');
     applyKnownDiscovery(remembered.memory,recoveredRead.args);hard=mergeConstraints(remembered.memory.task,remembered.memory.sticky);
     invalidateOptions();
     const conflict=categoryConflict();
     if(conflict){recordRefusal(conflict);await complete(securityReply(conflict,lang),false,false);return;}
     await complete({...await personalizedDiscovery(recoveredRead.message,refinementArgs(remembered.memory,hard,user.budgetPaise/100),{count:discoveryCount(recoveredRead.message)}),verifiedFallback:true},false,false);return;
    }
   }
   setRoute('verified_offline_unresolved');const guide=guideReply(message,lang)??subjectiveFoodReply(message,lang);
   await complete(guide??(process.env.NODE_ENV==='production'?{...unresolvedReply(lang),verifiedFallback:true}:{text:tr(lang,'I need more information to safely finish that request. No order was placed.'),preservePreview:true}),false,false);return;
  }
  if(process.env.NODE_ENV==='production'&&process.env.GENIE_AGENT_MODE!=='offline'){setRoute('llm_not_configured');await complete({text:tr(lang,'I could not finish that request. No order was placed. Please try again or review your cart.')},false,false);return}
  const guide=guideReply(message,lang);if(guide){setRoute('app_guidance');await complete(guide);return}
  if(/^review[.!?]*$/i.test(message)){await complete(await readCart(call,lang));return}
  if(/^(?:show|view|check|what(?:'s| is) in|open|read|review) (?:me )?(?:my|the)?\s*cart[.!?]*$/i.test(message)||/^my cart[.!?]*$/i.test(message)){
   await complete(/^review/i.test(message)?await previewCart(call,lang):await readCart(call,lang));return;
  }
  const removal=await removeRequest(message,call,lang);if(removal){invalidateOptions();await complete(removal);return}
  const unsupported=unsupportedAllergens([...user.allergens,...(hard.exclude_allergens??[])]);
  if(unsupported.length){invalidateOptions();recordRefusal('allergy');setRoute('security_refusal');await complete(coverageReply(lang,unsupported));return}
  if(checkoutPreviewRequest(message)){await complete(await previewCart(call,lang));return}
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
  const context=await contextual(user,message,call,lang,contextualIntent(message)==='surprise'?shownNames():[]);if(context){invalidateOptions();setRoute('contextual_memory');await complete(context);return}
  if(isDiscovery(message)){invalidateOptions();remembered.memory.searching=true;setRoute('discovery');const args=discoveryArgs(message);await complete(await runDiscovery(message,call,lang,args?{...args,...hard}:undefined));return}
  const simple=await runSimpleOrder(message,safeHistory.filter(m=>m.role==='user').map(m=>normalizeInput(m.content).text).at(-1),call,lang,hard)??await runCatalogRequest(message,call,lang);
  if(simple){invalidateOptions();remembered.memory.searching=false;if(simple.preview?.items?.length===1)remembered.memory.preferences.spice_level=simple.preview.items[0].spice_level;
   if('budgetConflict' in simple&&simple.budgetConflict){remembered.memory.preferences.quantity=simple.budgetConflict.quantity;remembered.memory.preferences.sort_by='price';delete remembered.memory.preferences.cheaperThan;remembered.memory.pendingAlternative=true;remembered.memory.searching=true;}setRoute((simple as PlanOutcome).suggestions?.length?'adaptive_recovery':'structured_order');await complete(simple);return}
  await complete({text:tr(lang,'I can help you find food, review your cart, explain ordering or track deliveries. Tell me which dish you want, or try a quick action.')});return;
 }finally{if(connected)await client.close().catch(()=>{})}
}
