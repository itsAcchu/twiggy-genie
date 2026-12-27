import {normalizeActionLanguage,recommendationRequest} from './action-language';
// Conversation references identify a candidate, never a commerce capability.
// Only an explicit, single-item request is handled here. All successful
// resolutions must be independently revalidated by the executor this turn.
import {activeOptions,presentedOptions,lastRecommendedOption,referenceBatches,type ConstraintMemory} from './intelligence';
import type {GenieSuggestion} from '../../../packages/guide/assistant';
import {focusedOption,recommendedOption} from './dialogue-router';
const clean=(s:string)=>s.normalize('NFKC').replace(/[’‘]/g,"'").toLowerCase().trim().replace(/[.!]+$/,'').replace(/\s+/g,' ');
const base=(s:string)=>clean(s).replace(/\s*\((regular|large|combo|special)\)$/,'');
type Resolved={kind:'matched';option:GenieSuggestion;historical:boolean;relativeReference:boolean;confirmQuote?:boolean;reviewOnly?:boolean}|{kind:'clarify';options:GenieSuggestion[]};
const key=(d:GenieSuggestion)=>d.dish_id+':'+(d.quantity??1);
const unique=(ds:GenieSuggestion[])=>{const seen=new Set<string>();return ds.filter(d=>{const id=key(d);if(seen.has(id))return false;seen.add(id);return true})};
const exact=(target:string,ds:GenieSuggestion[])=>{
 // Restaurant-qualified names are exact catalogue identities, not fuzzy
 // fragments. A restaurant or dish name alone cannot authorize a guessed match.
 const qualified=unique(ds.filter(d=>[clean(d.name),base(d.name)].some(n=>
  target===n+' from '+clean(d.restaurant_name)||target===n+' '+clean(d.restaurant_name))));
 if(qualified.length)return qualified;
 const names=unique(ds.filter(d=>clean(d.name)===target));
 return names.length?names:unique(ds.filter(d=>base(d.name)===target));
};
const ordinalWords=['first','second','third','fourth','fifth','sixth','seventh','eighth','ninth','tenth'];
function ordinal(t:string){
 const m=/^(?:the )?(?:(\d{1,2})(?:st|nd|rd|th)(?: (?:one|(?:food )?item|dish|option))?|(?:option|item|dish) (\d{1,2})|(?:first|second|third|fourth|fifth|sixth|seventh|eighth|ninth|tenth)(?: (?:one|(?:food )?item|dish|option))?)$/.exec(t);
 if(!m)return;
 const index=Number(m[1]??m[2])||ordinalWords.indexOf(t.replace(/^the /,'').split(' ')[0])+1;
 return index>=1&&index<=30?index-1:undefined;
}
function answerPrice(t:string){
 const m=/^(?:the )?(?:₹\s*)?(\d{1,6}(?:\.\d{1,2})?) (?:item|dish|option|one)$/.exec(t)??/^(?:the )?₹\s*(\d{1,6}(?:\.\d{1,2})?)$/.exec(t);
 return m?Math.round(Number(m[1])*100):undefined;
}
export function rememberedSelection(message:string,memory:ConstraintMemory,profileKey:string,now=Date.now()):Resolved|undefined{
 const t=clean(normalizeActionLanguage(message))
  .replace(/^(?:now|okay,? now|ok,? now) +(?=add\b)/,'')
  .replace(/^(?:ok(?:ay)?|yes|sure)[, ]+(?:that's fine|sounds good|that is fine)[, ]+(?=add\b)/,'')
  .replace(/\bin to (?=(?:my |the )?(?:cart|basket)$)/,'into ')
  .replace(/\bin (?=(?:my |the )?(?:cart|basket)$)/,'into ');
 if(/[?]/.test(t)||/\b(?:if|unless|whether|maybe|should|not|never|don't|dont|instead of|or|and|then|also|confirm|checkout|pay|cancel|remove|replace|place|two|three|both|all|each)\b/i.test(t))return;
 const prefix='(?:(?:ok(?:ay)?|sure|yes)[, ]+)?(?:(?:please|can you|could you|would you) )?';
 const trailing=/^(.+?) add (?:this|that|the) (?:item|dish|option) (?:to|into) (?:(?:my|the) )?(?:cart|basket)$/.exec(t);
 const target=(trailing?.[1]??new RegExp('^'+prefix+'add (?:to (?:(?:my|the) )?(?:cart|basket) )?(.+?)(?: (?:to|into) (?:(?:my|the) )?(?:cart|basket))?(?: please)?$').exec(t)?.[1]
  ??new RegExp('^'+prefix+'put (.+?) (?:in|into) (?:my|the) (?:cart|basket)(?: please)?$').exec(t)?.[1])?.replace(/^the /,'');
 if(/^dish [a-z0-9_-]+$/i.test(target??''))return;
 const active=activeOptions(memory,now,profileKey)??[];
 const presentation=presentedOptions(memory,profileKey,now);
 const displayed=presentation?.options??active;
 const history=referenceBatches(memory,profileKey,now);
 const last=lastRecommendedOption(memory,profileKey,now);
 const recommendation=presentation?.winnerId?displayed.find(d=>d.dish_id===presentation.winnerId):undefined;
 const previous=history.find(batch=>!active.length||batch.map(key).join('|')!==active.map(key).join('|'));
 const pending=memory.reviewChoice;
 const ambiguousReview=pending?.profileKey===profileKey&&pending.expiresAt>now;
 const matched=(items:GenieSuggestion[],relativeReference=false):Resolved=>{
  const ds=unique(items);
  if(ds.length!==1)return {kind:'clarify',options:ds.length?ds:displayed};
  return {kind:'matched',option:ds[0],historical:!active.some(d=>key(d)===key(ds[0])),relativeReference,...(presentation?.winnerId===ds[0].dish_id?{confirmQuote:true}:{})};
 };
 // An explicit add ambiguity is an answer slot, not a new inference turn.
 // Bare amounts only select an item while that exact same-profile slot is live.
 const pendingAdd=memory.pendingAdd;
 if(pendingAdd?.profileKey===profileKey&&pendingAdd.expiresAt>now){
  const price=answerPrice(target??t);
  const bare=/^([1-9]|[12]\d|30)$/.exec(t);
  const choice=ordinal(target??t)??(bare?Number(bare[1])-1:undefined);
  if(price!==undefined||choice!==undefined){
   const matches=price!==undefined?pendingAdd.options.filter(d=>Math.round(d.total_price*100)===price):pendingAdd.options.slice(choice!,choice!+1);
   const ds=unique(matches);
   if(ds.length!==1)return {kind:'clarify',options:pendingAdd.options};
   const result=matched(ds);return result.kind==='matched'?{...result,confirmQuote:true}:result;
  }
 }
 // Ordinals identify the displayed list, not historical search batches. A
 // standalone choose/select is read-only; an explicit add is a cart action.
 const reviewTarget=new RegExp('^'+prefix+'(?:choose|select) (.+)$').exec(t)?.[1];
 const index=ordinal(target??reviewTarget??'');
 if(index!==undefined&&ambiguousReview)return {kind:'clarify',options:[]};
 if(index!==undefined){
  const option=displayed[index];
  if(!option)return {kind:'clarify',options:[]};
  const result=matched([option]);return result.kind==='matched'?{...result,confirmQuote:true,reviewOnly:!target}:result;
 }
 if(!target||/^(?:first|second|third|fourth|fifth|sixth|option \d+|\d+)(?: one| dish| option)?$/.test(target))return;
 if(/^(?:it|that|this)(?: one| dish| item| option)?$|^(?:item|dish|option|selected (?:item|dish|option))$/.test(target)){
  if(ambiguousReview)return {kind:'clarify',options:displayed};
  const one=focusedOption(memory,profileKey,now)??recommendation??(!presentation?recommendedOption(memory,profileKey,now):undefined);
  return matched(one?[one]:displayed);
 }
 if(/^(?:your (?:recommendation|pick|choice)|recommended (?:one|dish|option)|best (?:one|dish|option)|better one)$/.test(target)){
  if(ambiguousReview)return {kind:'clarify',options:displayed};
  // The latest explicit comparison supersedes an earlier recommendation,
  // including when its result is a tie. Never infer a winner from a tie.
  const one=recommendation??(!presentation?(recommendedOption(memory,profileKey,now)??last):undefined);
  if(!one&&/^best /.test(target)&&active.length&&!presentation?.winnerId)return undefined; // keep the existing explicit current-batch delegation
  return matched(one?[one]:[]);
 }
 if(/^(?:cheaper|cheapest|less expensive|lower priced) (?:one|dish|option)$/.test(target)){
  if(ambiguousReview||displayed.length<2)return {kind:'clarify',options:displayed};
  const price=Math.min(...displayed.map(d=>d.total_price));
  return matched(displayed.filter(d=>d.total_price===price),true);
 }
 if(/^(?:previous|earlier|original) (?:one|dish|option|recommendation)$/.test(target)){
  if(ambiguousReview)return {kind:'clarify',options:previous??[]};
  if(last&&previous?.some(d=>key(d)===key(last)))return matched([last]);
  return matched(previous??[]);
 }
 // Prefer a uniquely identified dish in the last displayed options, then
 // current options, then bounded same-profile history. Names may be shared
 // by restaurants/portion variants; never choose a fuzzy historical match.
 const current=exact(target,displayed);
 if(current.length){
  // A just-reviewed exact variant resolves a subsequent base-name add. Do
  // not treat a mere recommendation as consent, or override explicit names.
  const focus=focusedOption(memory,profileKey,now);
  if(current.length>1&&!ambiguousReview&&focus&&current.some(d=>key(d)===key(focus)))return matched([focus]);
  return matched(current);
 }
 const live=exact(target,active);
 if(live.length)return matched(live);
 const old=exact(target,[...(last?[last]:[]),...history.flat()]);
 if(old.length)return matched(old);
 return undefined;
}

export function referenceComparison(message:string){
 if(recommendationRequest(message))return true;
 const t=message.trim().toLowerCase().replace(/[.!?]+$/,'').trim();
 if(/^(?:(?:please )?(?:choose|pick|recommend) one|which (?:one|dish|option|food) (?:offers|gives|has|is) (?:the )?(?:best value(?: for money)?|value for money)|which (?:one|dish|option|food) (?:is|would be) (?:better value|cheaper|faster)|which (?:one|dish|option|food) would you (?:personally )?(?:recommend|pick|choose))(?: and why)?$/.test(t))return true;
 return false;
}
