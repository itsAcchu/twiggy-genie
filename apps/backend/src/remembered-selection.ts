// Conversation references identify a candidate, never a commerce capability.
// Only an explicit, single-item request is handled here. All successful
// resolutions must be independently revalidated by the executor this turn.
import {activeOptions,presentedOptions,lastRecommendedOption,referenceBatches,type ConstraintMemory} from './intelligence';
import type {GenieSuggestion} from '../../../packages/guide/assistant';
import {focusedOption,recommendedOption} from './dialogue-router';
const clean=(s:string)=>s.normalize('NFKC').toLowerCase().trim().replace(/[.!]+$/,'').replace(/\s+/g,' ');
const base=(s:string)=>clean(s).replace(/\s*\((regular|large|combo|special)\)$/,'');
type Resolved={kind:'matched';option:GenieSuggestion;historical:boolean;relativeReference:boolean}|{kind:'clarify';options:GenieSuggestion[]};
const key=(d:GenieSuggestion)=>d.dish_id+':'+(d.quantity??1);
const unique=(ds:GenieSuggestion[])=>{const seen=new Set<string>();return ds.filter(d=>{const id=key(d);if(seen.has(id))return false;seen.add(id);return true})};
const exact=(target:string,ds:GenieSuggestion[])=>{
 const names=unique(ds.filter(d=>clean(d.name)===target));
 return names.length?names:unique(ds.filter(d=>base(d.name)===target));
};
export function rememberedSelection(message:string,memory:ConstraintMemory,profileKey:string,now=Date.now()):Resolved|undefined{
 const t=clean(message);
 if(/[?]/.test(t)||/\b(?:if|unless|whether|maybe|should|not|never|don't|dont|instead of|or|and|then|also|confirm|checkout|pay|cancel|remove|replace|place|two|three|both|all|each)\b/i.test(t))return;
 const prefix='(?:(?:ok(?:ay)?|sure|yes)[, ]+)?(?:(?:please|can you|could you|would you) )?';
 const target=(new RegExp('^'+prefix+'add (?:to (?:(?:my|the) )?(?:cart|basket) )?(.+?)(?: (?:to|into) (?:(?:my|the) )?(?:cart|basket))?(?: please)?$').exec(t)?.[1]
  ??new RegExp('^'+prefix+'put (.+?) (?:in|into) (?:my|the) (?:cart|basket)(?: please)?$').exec(t)?.[1])?.replace(/^the /,'');
 if(!target||/^dish [a-z0-9_-]+$/i.test(target)||/^(?:first|second|third|fourth|fifth|sixth|option \d+|\d+)(?: one| dish| option)?$/.test(target))return;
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
  return {kind:'matched',option:ds[0],historical:!active.some(d=>key(d)===key(ds[0])),relativeReference};
 };
 if(/^(?:it|that|this)(?: one| dish| item| option)?$/.test(target)){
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
 if(current.length)return matched(current);
 const live=exact(target,active);
 if(live.length)return matched(live);
 const old=exact(target,[...(last?[last]:[]),...history.flat()]);
 if(old.length)return matched(old);
 return undefined;
}

export function referenceComparison(message:string){
 const t=message.trim().toLowerCase().replace(/[.!?]+$/,'').trim();
 if(/^(?:which (?:one|dish|option) (?:offers|gives|has|is) (?:the )?best value(?: for money)?|which (?:one|dish|option) (?:is|would be) (?:better value|cheaper|faster)|which (?:one|dish|option) would you (?:personally )?(?:recommend|pick|choose))(?: and why)?$/.test(t))return true;
 return false;
}
