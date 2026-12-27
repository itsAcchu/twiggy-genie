// Phase 1/2 candidate. No runtime dependencies, model calls, tool access or
// authority to mutate user data. Only the existing verified dispatcher uses it.
import type {ConstraintMemory} from './intelligence';
import type {SemanticRefinement} from './semantic-refinement';
import type {GenieSuggestion} from '../../../packages/guide/assistant';

export function intelligenceCandidateEnabled(env:Record<string,string|undefined>){
 // Promotion to production is a separate reviewed change.
 return env.NODE_ENV==='test'&&env.GENIE_INTELLIGENCE_V2==='1';
}
const clean=(text:string)=>text.normalize('NFKC').toLowerCase().trim()
 .replace(/[.!?।]+$/u,'').replace(/\s+/g,' ').trim();
type Goal=SemanticRefinement extends ReadonlySet<infer G>?G:never;
// Additional test-only instructions for free-form requests that do not fit
// the conservative parser. Reuse the existing planner schema and model.
export const candidatePlannerGuidance=`For novel wording, infer the speech act and contextual reference before choosing an action. Distinguish a new search from an edit of the existing search: on an edit, preserve every unrelated field. Interpret each independent comparison separately; mixed-language or indirect expressions may convey price, heat or delivery preferences, not dish names. Use cheaper/faster together when both are requested. Distinguish a preference from a numeric hard limit: never invent an amount or deadline. If a comparison has no clear baseline, ask a focused clarification. An unclear request, hypothetical question, or reference to a dish never grants cart or checkout permission. Do not manufacture facts about food, ingredients or availability.`;
const words:readonly [Goal,RegExp][]=[
 ['cheaper',/^(?:cheaper|less (?:expensive|costly)|more (?:affordable|economical|budget friendly)|lower (?:total |delivered )?(?:price|cost)|easier on (?:my|the) (?:wallet|budget)|(?:costs?|costing|spend) less|kam daam(?: wala)?|sasta|sasti)$/],
 ['faster',/^(?:faster|quicker|earlier|sooner|(?:shorter|lower|faster|quicker) delivery(?: time)?|(?:arrives?|arriving|gets here|getting here|delivered) (?:earlier|sooner|faster|quicker)|less (?:delivery |waiting )?time(?: to arrive)?|jaldi)$/],
 ['lessHeat',/^(?:milder|less (?:spicy|hot|heat)|not (?:quite )?as (?:spicy|hot)|(?:lighter on (?:the )?spice|gentler on (?:the )?heat)|lower (?:spice|heat) level|(?:kam) (?:teekha|tikha|spicy|mirch))$/],
 ['moreHeat',/^(?:spicier|hotter|more (?:spicy|heat|kick)|higher (?:spice|heat) level|stronger heat|(?:zyada|jada) (?:teekha|tikha|spicy))$/],
 ['filling',/^(?:(?:equally|just as|still|more) filling|(?:a )?(?:filling|substantial) meal)$/],
];
// Full consumption is essential: arbitrary trailing constraints, disjunctions,
// negations and write requests must remain with the unchanged planner/guards.
export function interpretRefinement(raw:string):SemanticRefinement|undefined{
 if(raw.length>280)return;
 let t=clean(raw)
  .replace(/^(?:(?:actually|okay|ok|please|bhai|yaar)[, ]+)+/,'')
  .replace(/^(?:(?:can|could|would) you (?:please )?|i (?:would like|want|need) )/,'')
  .replace(/^(?:please )?/,'')
  .replace(/^(?:(?:show(?: me)?|find|give me|suggest|recommend|look for) )/,'')
  // The head noun can be followed by a comparative adjective, relative
  // clause or an explicit property phrase ("with lower cost"). Only a
  // recognized comparative may consume the rest of the utterance.
  .replace(/^(?:something|anything|(?:an?|the) (?:option|alternative|dish|meal|choice))(?: that)?(?: is| will be| with)? /,'')
  .replace(/^(?:make it|make them) /,'')
  .replace(/,? please$/,'')
  .replace(/ (?:dikhao|dikha do|batao|dikhana)$/,'');
 const parts=t.split(/\s*,\s*(?:(?:and|but|aur|while)\s+)?|\s+(?:and|but|while|aur)\s+/);
 if(parts.length>4)return;
 const result=new Set<Goal>();
 for(let part of parts){
  part=part.replace(/^(?:that is|is|with|also|still want|i still want|aur) /,'')
   .replace(/^(?:a (?:little|bit) |slightly |much |thoda |zara |a )/,'');
  // Also support attributive comparatives ("a cheaper choice") while
  // retaining full consumption: an arbitrary dish name, new requirement
  // or transactional suffix cannot be discarded.
  const attributive=part.replace(/ (?:options?|alternatives?|dish(?:es)?|meals?|choices?)$/,'');
  const match=words.find(([,pattern])=>pattern.test(part)||attributive!==part&&pattern.test(attributive));
  if(!match)return;
  result.add(match[0]);
 }
 if(!result.size||result.has('lessHeat')&&result.has('moreHeat')||result.size===1&&result.has('filling'))return;
 return result;
}

export type LimitPatch={budget?:number;eta?:number};
// Parse one or two explicit chat-level limits. Bare numbers, relative time,
// quantity, profile changes and unsupported clauses cannot become a patch.
export function interpretLimitPatch(raw:string):LimitPatch|undefined{
 if(raw.length>280)return;
 const t=clean(raw).replace(/^(?:(?:actually|please|now|instead)[, ]+)+/,'')
  .replace(/^(?:(?:can|could|would) you (?:please )?)/,'')
  .replace(/(?:[,;.] | and | but )(?:keep|retain|leave) (?:all )?(?:the )?(?:other|remaining) (?:constraints|restrictions|requirements) (?:unchanged|the same)$/,'')
  .replace(/,? please$/,'');
 const segments=t.split(/\s*[,;]\s*(?:(?:and|but)\s+)?(?!\d)|\s+(?:and|but)\s+/);
 if(!segments.length||segments.length>2)return;
 const patch:LimitPatch={};
 for(const s of segments){
  const money=s.match(/^(?:(?:(?:set|cap|limit|lower|raise|increase|reduce|change|adjust|revise|update) (?:my |the )?(?:chat )?budget (?:to|at)|(?:my |the )?(?:chat )?budget (?:is|should be|must be|of)|i can (?:only )?spend|keep (?:it|the total) (?:under|within))\s*(?:₹\s*|rs\.?\s*|inr\s*)?)(?:(\d+(?:,\d{3})*(?:\.\d{1,2})?))(?:\s*(?:rupees?|rs\.?|inr))?(?: including delivery)?$/);
  const explicit=s.match(/^(?:make it|change it to|set it to)\s*(?:₹\s*|rs\.?\s*|inr\s*)(\d+(?:,\d{3})*(?:\.\d{1,2})?)$/);
  const time=s.match(/^(?:(?:set|cap|limit|reduce|extend|change|adjust|revise) (?:my |the )?(?:delivery (?:time|limit|window)|eta) (?:to|at)|(?:delivery(?: (?:time|limit|window))?|deliver(?: it)?|arrival|eta) (?:within|in|under|at most|no more than|to|at)|(?:search|look|try|find food) again (?:within|in|under|up to|at most)|(?:within|under|at most|up to))\s*(\d{1,3})\s*(?:minutes?|mins?)$/);
  if(money||explicit){
   const value=Number((money??explicit)![1].replaceAll(',',''));
   if(patch.budget!==undefined||!Number.isFinite(value)||value<=0||value>100000)return;
   patch.budget=value;
  }else if(time){
   const value=Number(time[1]);
   if(patch.eta!==undefined||!Number.isInteger(value)||value<1||value>180)return;
   patch.eta=value;
  }else return;
 }
 return patch;
}

export function candidateContextAllowed(input:{searching:boolean;hasBoundOptions:boolean;pendingCheckout:boolean;browsingOtherCity:boolean;pendingDecision:boolean;pendingMeal:boolean;pendingAddress:boolean}){
 return input.searching&&input.hasBoundOptions&&!input.pendingCheckout&&!input.browsingOtherCity&&!input.pendingDecision&&!input.pendingMeal&&!input.pendingAddress;
}

// Atomic patch; preserve all other task/sticky fields, preferences, original
// budget, conversation identity and confirmation metadata. The caller will
// re-run normal verified search and invalidate the old selection.
export function applyLimitPatch(memory:ConstraintMemory,patch:LimitPatch):boolean{
 if(patch.budget===undefined&&patch.eta===undefined)return false;
 if(patch.budget!==undefined&&(!Number.isFinite(patch.budget)||patch.budget<=0||patch.budget>100000||Math.abs(patch.budget*100-Math.round(patch.budget*100))>1e-7))return false;
 if(patch.eta!==undefined&&(!Number.isInteger(patch.eta)||patch.eta<1||patch.eta>180))return false;
 const task={...memory.task},preferences={...memory.preferences};
 if(patch.budget!==undefined){memory.originalBudget??=task.max_price??patch.budget;task.max_price=patch.budget;delete preferences.cheaperThan;}
 if(patch.eta!==undefined){task.max_eta_minutes=patch.eta;delete preferences.fasterThan;}
 memory.task=task;memory.preferences=preferences;memory.decision=null;memory.searchPage=undefined;memory.pendingAlternative=false;memory.searching=true;
 return true;
}

// For a mixed-spice list, "less spicy" means select the lowest observed
// heat if it is cooler than another option. A uniform list must move one
// level down. An explicit existing spice preference always takes precedence.
// Keep price/ETA and every other preference atomic if any goal is impossible.
const heat=['mild','medium','hot','extra_hot'] as const;
type RelativeResult={kind:'applied';filling:boolean}|{kind:'missing'|'impossible';field:'price'|'eta'|'spice'};
export function applyCandidateRefinement(memory:ConstraintMemory,goals:SemanticRefinement,previous:readonly GenieSuggestion[]|undefined):RelativeResult{
 if(!previous?.length)return {kind:'missing',field:goals.has('cheaper')?'price':goals.has('faster')?'eta':'spice'};
 const prefs={...memory.preferences};
 if(goals.has('cheaper')){
  const values=previous.map(d=>d.total_price);
  if(values.some(v=>!Number.isFinite(v)||v<=0))return {kind:'missing',field:'price'};
  const price=Math.min(prefs.cheaperThan??Infinity,...values);
  if(price<=0.01)return {kind:'impossible',field:'price'};
  prefs.cheaperThan=price;prefs.sort_by='price';delete prefs.sort_direction;
 }
 if(goals.has('faster')){
  const values=previous.map(d=>d.eta_minutes);
  if(values.some(v=>!Number.isInteger(v)||v<1))return {kind:'missing',field:'eta'};
  const eta=Math.min(prefs.fasterThan??Infinity,...values);
  if(eta<=1)return {kind:'impossible',field:'eta'};
  prefs.fasterThan=eta;
  if(!goals.has('cheaper')){prefs.sort_by='eta';delete prefs.sort_direction;}
 }
 if(goals.has('lessHeat')||goals.has('moreHeat')){
  const less=goals.has('lessHeat');
  const levels=previous.map(d=>heat.indexOf(d.spice_level as typeof heat[number]));
  if(levels.some(i=>i<0))return {kind:'missing',field:'spice'};
  const lo=Math.min(...levels),hi=Math.max(...levels);
  const next=prefs.spice_level?heat.indexOf(prefs.spice_level)+(less?-1:1):lo!==hi?(less?lo:hi):lo+(less?-1:1);
  if(next<0||next>=heat.length)return {kind:'impossible',field:'spice'};
  prefs.spice_level=heat[next];
 }
 memory.preferences=prefs;
 return {kind:'applied',filling:goals.has('filling')};
}
