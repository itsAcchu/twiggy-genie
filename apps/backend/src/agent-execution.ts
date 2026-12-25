// A bounded, per-turn execution graph. The language model proposes an intent,
// never a tool name, argument payload, confirmation or execution capability.
import type {LlmPlan} from './llm-orchestrator';
import type {ResolvedIntent} from './intent-resolver';
type Tool='search_restaurants'|'get_menu'|'get_user_profile'|'view_cart'|'plan_meal'|'track_order'|'add_to_cart'|'update_cart'|'replace_cart_item'|'remove_from_cart'|'add_meal_to_cart'|'preview_order'|'place_order'|'cancel_order';
const reads:Tool[]=['search_restaurants','get_menu','get_user_profile','view_cart','plan_meal','track_order'];
const writes:Tool[]=['add_to_cart','update_cart','replace_cart_item','remove_from_cart','add_meal_to_cart','preview_order','place_order','cancel_order'];
const all=new Set<string>([...reads,...writes]);
const cartWrites=new Set<string>(['add_to_cart','update_cart','replace_cart_item','remove_from_cart','add_meal_to_cart']);
const allowed:Partial<Record<LlmPlan['action'],readonly Tool[]>>={
 search:['search_restaurants'],diagnose:['search_restaurants'],review:['search_restaurants'],
 compare:['search_restaurants'],recommend:['search_restaurants'],context:['search_restaurants'],
 select:['search_restaurants','view_cart','add_to_cart','preview_order'],
 order:['search_restaurants','view_cart','add_to_cart','update_cart','replace_cart_item','preview_order'],
 replace:['search_restaurants','view_cart','add_to_cart','update_cart','replace_cart_item','preview_order'],
 quantity:['view_cart','update_cart','preview_order'],remove:['view_cart','remove_from_cart'],
 cart:['view_cart'],cart_quote:['view_cart'],preview:['view_cart','preview_order'],
 track:['track_order'],cancel:['cancel_order'],meal_plan:['plan_meal'],meal_select:['add_meal_to_cart','preview_order'],
};
type Phase='resolve'|'execute'|'observe'|'compose'|'commit'|'done';
type Trace=(phase:Phase,label?:string)=>void;
type Args=Record<string,unknown>;
type Receipt={version:number;items:{cart_item_id:string;dish_id:string;quantity:number}[]};
const isId=(v:unknown):v is string=>typeof v==='string'&&v.length>0&&v.length<=120;
const integer=(v:unknown):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=0;
const validMoney=(v:unknown)=>typeof v==='number'&&Number.isFinite(v)&&v>=0;
export class ExecutionViolation extends Error{constructor(reason:string){super(reason);this.name='ExecutionViolation'}}
export class TurnExecution {
 private phase:Phase='resolve';
 private action?:LlmPlan['action'];
 private calls=0;
 private orderConsent?:string;
 private cart?:Receipt;
 private dishes=new Set<string>();
 private attemptedWrites=new Set<string>();
 constructor(private signal?:AbortSignal,private trace:Trace=()=>{},private limit=40){this.trace('resolve')}
 private move(phase:Phase,label?:string){this.phase=phase;this.trace(phase,label)}
 resolve(plan:ResolvedIntent){if(this.phase!=='resolve'&&this.phase!=='observe')throw new ExecutionViolation('invalid resolve transition');this.action=plan.action;this.move('resolve',plan.action)}
 // Called only by the deterministic confirmation handler after consent and
 // user-scoped preview validation; not part of the model plan schema.
 confirm(id:string){if(this.action||!isId(id))throw new ExecutionViolation('invalid consent');this.orderConsent=id}
 prepare(name:string,args:Args):Args {
  this.signal?.throwIfAborted();
  if(!all.has(name)||!['resolve','observe'].includes(this.phase))throw new ExecutionViolation('invalid tool transition');
  if(this.action&&!(allowed[this.action]??[]).includes(name as Tool))throw new ExecutionViolation('tool outside resolved action');
  if(name==='place_order'&&(!this.orderConsent||args.confirmation_id!==this.orderConsent))throw new ExecutionViolation('missing explicit confirmation');
  if(this.calls>=this.limit)throw new ExecutionViolation('tool budget exhausted');
  const a={...args};
  if(cartWrites.has(name)){
   if(name!=='add_meal_to_cart'){
    if(!this.cart)throw new ExecutionViolation('cart must be read first');
    if(a.expected_version!==undefined&&a.expected_version!==this.cart.version)throw new ExecutionViolation('stale cart version');
    a.expected_version=this.cart.version;
    if(name!=='add_to_cart'&&!this.cart.items.some(i=>i.cart_item_id===a.cart_item_id))throw new ExecutionViolation('unknown cart item');
    if((name==='add_to_cart'||name==='replace_cart_item')&&!this.dishes.has(String(a.dish_id)))throw new ExecutionViolation('dish not verified this turn');
   }else if(!integer(a.expected_version))throw new ExecutionViolation('missing meal quote version');
  }
  if(writes.includes(name as Tool)){
   // An uncertain transport result is never safe to replay.
   const key=JSON.stringify([name,a.dish_id,a.cart_item_id,a.confirmation_id]);
   if(this.attemptedWrites.has(key))throw new ExecutionViolation('write replay blocked');
   this.attemptedWrites.add(key);
  }
  this.calls++;
  this.move('execute',name);
  return a;
 }
 observe(name:string,args:Args,value:unknown,success:boolean){
  if(this.phase!=='execute')throw new ExecutionViolation('invalid observation transition');
  this.move('observe',name);
  if(!success)return;
  if(!value||typeof value!=='object'||Array.isArray(value))throw new ExecutionViolation('invalid structured tool receipt');
  const v=value as Record<string,any>;
  if(name==='search_restaurants'){
   if(!Array.isArray(v.results)||!integer(v.total_matches)||v.total_matches<v.results.length||v.results.some((r:any)=>!isId(r?.dish?.dish_id)||!validMoney(r.dish.total_price)))throw new ExecutionViolation('invalid search receipt');
   if(!args.menu_only&&!args.browse_city)for(const r of v.results)this.dishes.add(r.dish.dish_id);
  }
  if(name==='view_cart'||name==='preview_order'||cartWrites.has(name)){
   if(!integer(v.version)||!Array.isArray(v.items)||!validMoney(v.total)||v.items.some((i:any)=>!isId(i?.cart_item_id)||!isId(i?.dish_id)||!integer(i.quantity)||i.quantity<1))throw new ExecutionViolation('invalid cart receipt');
   if(cartWrites.has(name)&&integer(args.expected_version)&&v.version<=args.expected_version)throw new ExecutionViolation('unverified cart mutation');
   if(name==='preview_order'&&!isId(v.confirmation_id))throw new ExecutionViolation('invalid preview receipt');
   if(name==='add_to_cart'||name==='replace_cart_item'){
    if(!v.items.some((i:any)=>i.dish_id===args.dish_id))throw new ExecutionViolation('dish absent from mutation receipt');
   }
   if(name==='update_cart'&&!v.items.some((i:any)=>i.cart_item_id===args.cart_item_id&&i.quantity===args.quantity))throw new ExecutionViolation('quantity not verified');
   if(name==='remove_from_cart'&&v.items.some((i:any)=>i.cart_item_id===args.cart_item_id))throw new ExecutionViolation('removal not verified');
   this.cart={version:v.version,items:v.items};
  }
  if(['place_order','track_order','cancel_order'].includes(name)&&!isId(v.order_id))throw new ExecutionViolation('invalid order receipt');
 }
 failed(name:string){if(this.phase==='execute')this.move('observe',name)}
 compose(){if(!['resolve','observe'].includes(this.phase))throw new ExecutionViolation('invalid compose transition');this.move('compose')}
 commit(){if(['resolve','observe'].includes(this.phase))this.compose();if(this.phase!=='compose')throw new ExecutionViolation('invalid commit transition');this.move('commit')}
 done(){if(this.phase!=='commit')throw new ExecutionViolation('invalid completion transition');this.move('done')}
}
