import type {LlmPlan} from './llm-orchestrator';
// The provider wire schema stays flat for compatibility with structured output
// implementations. At dispatch, project it into a discriminated action contract.
// Irrelevant model fields cannot flow through a different handler.
const searchFields=['query','cuisine','spice','sort','cheaper','faster','other','result_count','quantity','constraints'] as const;
const actionFields={
 search:searchFields,remember:['feedback'],past_suggestions:[],diagnose:[],
 review:['refs'],compare:['refs','goal'],recommend:[...searchFields,'refs','goal'],
 select:['refs'],order:searchFields,quantity:['quantity','refs'],replace:['spice','refs'],
 remove:['refs'],cart:[],preview:[],track:[],cancel:[],
 meal_plan:['people','courses','spice','constraints'],meal_select:[],context:['context'],
 recall:[],dismiss_suggestions:[],cart_quote:[],order_history:[],help:[],
 clarify:['clarify_field','question'],answer:[],
} as const satisfies Record<LlmPlan['action'],readonly (keyof LlmPlan)[]>;
type Action=LlmPlan['action'];
export type ResolvedIntent={ [A in Action]:{action:A}&Pick<LlmPlan,(typeof actionFields)[A][number]> }[Action];
export function actionContract(plan:LlmPlan):ResolvedIntent{
 const fields=actionFields[plan.action];
 return Object.fromEntries([['action',plan.action],...fields.filter(key=>plan[key]!==undefined).map(key=>[key,plan[key]])]) as ResolvedIntent;
}
// Deterministic corrections are applied once, before action dispatch. Only
// evidence from the user or current state may override the model's proposal.
export type ResolutionEvidence={
 explicitSearchEdit:boolean;shortDish?:string;namedDishRequest:boolean;
 categorySearch:boolean;emptyCart:boolean;searching:boolean;
 explicitSpice?:LlmPlan['spice'];cheaper:boolean;
};
export function resolveIntent(proposal:LlmPlan,e:ResolutionEvidence):ResolvedIntent{
 if(e.explicitSearchEdit)return actionContract({...proposal,action:'search',...(e.shortDish?{query:e.shortDish}:{}),...(e.namedDishRequest?{other:false}:{})});
 if(e.categorySearch&&['answer','clarify','recommend','context','help'].includes(proposal.action))return actionContract({...proposal,action:'search'});
 if(e.emptyCart&&e.searching){
  if(e.explicitSpice||e.cheaper)return actionContract({action:'search',...(e.explicitSpice?{spice:e.explicitSpice}:{}),...(e.cheaper?{cheaper:true}:{})});
  if(proposal.action==='replace'&&proposal.spice)return actionContract({action:'search',spice:proposal.spice});
 }
 return actionContract(proposal);
}
