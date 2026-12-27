// Fully consumed read-only comparative requests. This is a compositional
// fast path, not an unrestricted semantic interpreter. Unknown words fall
// through to the normal planner; no partial match can drop a user condition.
import type {ConstraintMemory} from './intelligence';
import type {GenieSuggestion} from '../../../packages/guide/assistant';

type Goal='cheaper'|'faster'|'lessHeat'|'moreHeat'|'filling';
export type SemanticRefinement=ReadonlySet<Goal>;
const clauses:readonly [Goal,RegExp][]=[
 ['cheaper',/^(?:(?:a (?:little|bit) |slightly |much )?(?:cheaper|more affordable|less expensive|more economical|more pocket[- ]friendly)|(?:a )?(?:lower (?:delivered )?(?:price|cost)|easier on (?:my|the) (?:wallet|budget)|better for my budget)|(?:costs?|costing|spend) less)$/],
 ['faster',/^(?:(?:a (?:little|bit) |slightly |much )?(?:faster|quicker)|(?:a )?(?:shorter|faster|quicker) delivery(?: time)?|(?:arrives?|comes|gets here|delivered) (?:sooner|faster|quicker)|less (?:delivery |waiting )?time)$/],
 ['lessHeat',/^(?:(?:a (?:little|bit) |slightly |much )?(?:less spicy|less hot|milder|not so spicy|not as spicy|lighter on (?:the )?spice|less heat)|(?:dial|tone|turn) down (?:the )?(?:heat|spice)(?: a (?:little|bit))?)$/],
 ['moreHeat',/^(?:(?:a (?:little|bit) |slightly |much )?(?:spicier|more spicy|more heat|hotter)|(?:dial|turn) up (?:the )?(?:heat|spice)(?: a (?:little|bit))?)$/],
 ['filling',/^(?:equally|just as|still|more) filling$|^(?:a )?(?:filling|substantial) meal$/],
];
export function semanticRefinement(message:string):SemanticRefinement|undefined{
 const t=message.toLowerCase().trim().replace(/[.!?]+$/,'').replace(/,? please$/,'')
  .replace(/^(?:actually,?\s+)?(?:(?:can|could|would) you |please )?/,'')
  .replace(/^(?:(?:find|show me|suggest|recommend|give me|look for) |(?:i (?:want|need|would like)) )?/,'')
  .replace(/^(?:something(?: that)? |anything(?: that)? |an? (?:option|alternative|dish|meal)(?: that)? |(?:the )?alternative |make it )/,'')
  .replace(/^(?:is|will be) /,'')
  ;
 const parts=t.split(/\s*,\s*(?:(?:and|but)\s+)?|\s+(?:and|but|while)\s+/);
 const goals=new Set<Goal>();
 for(const part of parts){
  const p=part.replace(/^(?:i still want |still want |also |that |is )/,'').replace(/^a (?=cheaper|more affordable|less expensive|faster|quicker|milder|spicier)/,'');
  const match=clauses.find(([,pattern])=>pattern.test(p)||pattern.test(p.replace(/ (?:alternative|options?|dish|meal|food)$/,'')));
  if(!match)return;
  goals.add(match[0]);
 }
 if(!goals.size||goals.has('lessHeat')&&goals.has('moreHeat')||goals.size===1&&goals.has('filling'))return;
 return goals;
}
const heat=['mild','medium','hot','extra_hot'] as const;
type Result={kind:'applied';filling:boolean}|{kind:'missing';field:'price'|'eta'|'spice'}|{kind:'impossible';field:'price'|'eta'|'spice'};
// Compute atomically. A missing baseline or impossible bound leaves every
// preference unchanged. Historical candidates are comparison evidence only.
export function applySemanticRefinement(memory:ConstraintMemory,goals:SemanticRefinement,previous:readonly GenieSuggestion[]|undefined):Result{
 const prefs={...memory.preferences};
 if(goals.has('cheaper')){
  if(!previous?.length)return {kind:'missing',field:'price'};
  const price=Math.min(prefs.cheaperThan??Infinity,...previous.map(d=>d.total_price));
  if(!Number.isFinite(price)||price<=0.01)return {kind:'impossible',field:'price'};
  prefs.cheaperThan=price;prefs.sort_by='price';delete prefs.sort_direction;
 }
 if(goals.has('faster')){
  if(!previous?.length)return {kind:'missing',field:'eta'};
  const eta=Math.min(prefs.fasterThan??Infinity,...previous.map(d=>d.eta_minutes));
  if(!Number.isFinite(eta)||eta<=1)return {kind:'impossible',field:'eta'};
  prefs.fasterThan=eta;
  if(!goals.has('cheaper')){prefs.sort_by='eta';delete prefs.sort_direction;}
 }
 if(goals.has('lessHeat')||goals.has('moreHeat')){
  const levels=previous?.map(d=>heat.indexOf(d.spice_level as typeof heat[number])).filter(n=>n>=0)??[];
  const down=goals.has('lessHeat');
  const index=prefs.spice_level?heat.indexOf(prefs.spice_level):levels.length?(down?Math.min(...levels):Math.max(...levels)):-1;
  if(index<0)return {kind:'missing',field:'spice'};
  const next=index+(down?-1:1);
  // A mixed shortlist is not an explicit heat setting. If it already
  // contains a boundary level and other hotter/cooler dishes, filtering to
  // that boundary is a meaningful refinement of the shortlist. Only an
  // explicitly selected boundary or a uniformly boundary-level shortlist
  // makes a further relative change impossible.
  if(next<0||next>=heat.length){
   const mixedBoundary=!prefs.spice_level&&levels.some(level=>down?level>index:level<index);
   if(!mixedBoundary)return {kind:'impossible',field:'spice'};
   prefs.spice_level=heat[index];
  }else prefs.spice_level=heat[next];
 }
 memory.preferences=prefs;
 return {kind:'applied',filling:goals.has('filling')};
}
