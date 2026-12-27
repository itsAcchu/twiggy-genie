'use client';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {FoodImage} from './food-image';
import {genieQuickPrompts,type GenieAction,type GenieSuggestion,type MealPlan,type DecisionEvidence} from '../../../packages/guide/assistant';
export type GenieMessage={role:'user'|'assistant';text:string;suggestions?:GenieSuggestion[];suggestionActive?:boolean;menuOnly?:boolean;actions?:GenieAction[];plans?:MealPlan[]};
export type GenieTool={name:string;success?:boolean;duration_ms?:number};
export type GenieSend=(value:string,display?:string)=>Promise<void>;
const routeLabels:Record<GenieAction,string>={home:'Browse food',cart:'Open cart',orders:'My orders',profile:'Preferences',mcp:'MCP integration'};
const money=(n:number)=>'₹'+Number(n).toLocaleString('en-IN',{maximumFractionDigits:2});
export function GenieQuickActions({onSend,disabled=false,compact=false}:{onSend:GenieSend;disabled?:boolean;compact?:boolean}){
 return <div className={'genie-quick'+(compact?' compact':'')} aria-label="Quick suggestions">{genieQuickPrompts.map(p=><button type="button" key={p.message} disabled={disabled} onClick={()=>void onSend(p.message)}><span aria-hidden="true">{p.icon}</span>{p.label}</button>)}</div>
}
function Decision({data,total,eta}:{data:DecisionEvidence;total:number;eta:number}){
 return <details className="genie-decision"><summary>Why this matches</summary><div><span>{data.dietVerified?'✓':'!'} {data.diet==='veg'?'Vegetarian':data.diet==='jain'?'Jain-friendly':data.diet==='eggetarian'?'Egg or vegetarian':'Saved diet'} requirement</span><span>{total<=data.budget?'✓':'!'} {money(total)} / {money(data.budget)} budget</span>{data.etaLimit!==undefined&&<span>{eta<=data.etaLimit?'✓':'!'} {eta} / {data.etaLimit} min limit</span>}{data.excluded.length>0&&data.exclusionsVerified?<span>✓ Declared catalogue tags checked: {data.excluded.join(', ')}</span>:<span>{data.catalogueAllergensChecked?'Declared allergen metadata only':'Allergen data incomplete'}</span>}<small>Catalogue checks are not a real-world allergy safety guarantee. Revalidated at checkout.</small></div></details>
}
function MealPlans({plans,active,disabled,onSend}:{plans:MealPlan[];active:boolean;disabled:boolean;onSend:GenieSend}){
 return <div className="genie-plans" aria-label="Optimized meal plans">{plans.map((plan,i)=><article className="genie-plan" key={i}><div className="genie-plan-top"><span>{plan.label==='value'?'Best value':plan.label==='fastest'?'Fastest':'Highest rated'}</span><strong>{money(plan.total)}</strong></div><h4>{plan.restaurant_name}</h4><small>◷ {plan.eta_minutes} min · ★ {plan.rating.toFixed(1)} average dish rating</small>{plan.items.map(item=><div key={item.dish_id} className="genie-plan-item"><div className="genie-plan-photo"><FoodImage name={item.name}/></div><div><strong>{item.quantity} × {item.name}</strong><small>{item.course} · {item.spice_level.replaceAll('_',' ')}</small><small>{item.allergen_data_complete?(item.allergens.length?'Listed: '+item.allergens.join(', '):'No declared allergens · not a safety guarantee'):'Allergen data incomplete'}</small></div><b>{money(item.price*(item.quantity??1))}</b></div>)}<div className="genie-plan-fee"><span>Delivery fee</span><span>{money(plan.delivery_fee)}</span></div><Decision data={plan.evidence} total={plan.total} eta={plan.eta_minutes}/><button className="genie-meal-add" disabled={disabled||!active} onClick={()=>void onSend('Add meal plan '+(i+1)+' to my cart','Add '+plan.restaurant_name+' meal plan')}>{active?'Add meal to cart':'Past meal plan'}</button></article>)}</div>
}
export function GenieMessageContent({message,active,disabled,onSend,onNavigate}:{message:GenieMessage;active:boolean;disabled:boolean;onSend:GenieSend;onNavigate:(action:GenieAction)=>void}){
 if(message.role==='user')return <p>{message.text}</p>;
 const text=message.suggestions?.length?message.text.split('\n\n').filter(block=>!/^1\.\s/.test(block)).join('\n\n'):message.text;
 const animating=active&&Boolean(text.trim()||message.suggestions?.length||message.plans?.length);
 return <div className={animating?"genie-reply-enter":undefined}><div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={{table:({node,...props})=><div className="genie-table-scroll" role="region" aria-label="Scrollable response table" tabIndex={0}><table {...props}/></div>}} allowedElements={['p','strong','em','ul','ol','li','table','thead','tbody','tr','th','td','blockquote','code','pre','br','h1','h2','h3','h4','del','hr']} unwrapDisallowed>{text||(!message.suggestions?.length?'…':'')}</ReactMarkdown></div>
 {!!message.plans?.length&&<MealPlans plans={message.plans} active={active} disabled={disabled} onSend={onSend}/>}
 {!!message.suggestions?.length&&<div className="genie-recommendations" aria-label="Food recommendations"><div className="genie-batch-heading"><strong>{message.menuOnly?'Menu for later':message.suggestionActive?'Current options':'Past suggestions'}</strong>{message.suggestionActive&&message.suggestions.length>1&&<button type="button" disabled={disabled} onClick={()=>void onSend('Compare these options')}>Compare options ↗</button>}</div>{message.suggestions.map((d,index)=><article key={d.dish_id} className="genie-meal">
  {d.recommended_reason&&<div className="genie-comparison-badge">✓ {d.recommended_reason}</div>}
  <div className="genie-meal-top"><div className="genie-meal-photo"><FoodImage name={d.name}/>{message.suggestionActive&&<span className="genie-option-number" aria-label={'Option '+(index+1)}>{index+1}</span>}</div><div className="genie-meal-info"><strong>{d.name}</strong><small>{d.restaurant_name}{d.distance_km!==undefined&&<span className="genie-distance"> · {d.distance_km.toFixed(2)} km away</span>}</small><div className="genie-meal-tags"><span className="genie-diet-tag" data-diet={d.jain_friendly?'jain':d.diet}>{d.jain_friendly?'Jain-friendly':d.diet==='veg'?'Vegetarian':d.diet==='eggetarian'?'Egg':'Non-veg'}</span><span className="genie-spice-tag" data-spice={d.spice_level}>{d.spice_level.replaceAll('_',' ')}</span>{d.rating!==undefined&&<span className="genie-rating-tag">★ {d.rating.toFixed(1)}</span>}</div></div></div>
  <div className="genie-meal-price"><b>{money(d.total_price)} <small>{d.quantity&&d.quantity>1?d.quantity+' portions · ':''}incl. delivery</small></b>{!message.menuOnly&&<span>◷ {d.eta_minutes} min</span>}</div>
  <small className="genie-meal-allergens">{!d.allergen_data_complete?'Allergen data incomplete':d.allergens.length?'Listed allergens: '+d.allergens.join(', '):'No declared allergens · not a safety guarantee'}</small>
  {!message.menuOnly&&d.evidence&&<Decision data={d.evidence} total={d.total_price} eta={d.eta_minutes}/>}
  {message.suggestionActive?<button type="button" className="genie-meal-add" disabled={disabled} onClick={()=>void onSend('Add dish '+d.dish_id+' to my cart','Add '+(d.quantity&&d.quantity>1?d.quantity+' × ':'')+d.name+' to my cart')}>{d.quantity&&d.quantity>1?'＋ Add '+d.quantity+' portions':'＋ Add to cart'}</button>:<span className="genie-past-option">{message.menuOnly?'Browse only':'Past suggestion'}</span>}
 </article>)}</div>}
 {!!message.actions?.length&&<div className="genie-route-actions">{message.actions.filter(a=>Object.hasOwn(routeLabels,a)).map(a=><button type="button" key={a} onClick={()=>onNavigate(a)}>{routeLabels[a]} ↗</button>)}</div>}
 </div>
}
export function GenieTrace({traces}:{traces:GenieTool[]}){
 if(!traces.length)return null;const failed=traces.filter(t=>t.success===false).length,running=traces.some(t=>t.success===undefined);
 return <details className="genie-trace" open={running||undefined}><summary><span>Tool activity</span><small>{traces.length} {traces.length===1?'call':'calls'}{failed?' · '+failed+' failed':''}{running?' · running':''}</small></summary><div>{traces.map((t,i)=><div className="genie-trace-row" key={i}><span aria-label={t.success===undefined?'Running':t.success?'Succeeded':'Failed'}>{t.success===undefined?'◌':t.success?'✓':'!'}</span><code>{t.name}</code><small>{t.duration_ms!==undefined?t.duration_ms+' ms':'Running'}</small></div>)}</div></details>
}
export function GenieCartPreview({preview,high,busy,blocked,onReview,onConfirm}:{preview:any;high:boolean;busy:boolean;blocked:boolean;onReview:()=>void;onConfirm:()=>void}){
 if(!preview||!Array.isArray(preview.items))return null;
 return <section className="genie-preview" aria-label="Order preview"><div className="genie-preview-top"><strong>{high?'Additional confirmation required':'Review your order'}</strong><span>Not placed</span></div>
 {preview.items.map((i:any)=><div className="genie-preview-line" key={i.cart_item_id}><span>{i.quantity} × {i.name}</span><b>{money(i.price*i.quantity)}</b></div>)}
 <div className="genie-preview-line"><span>Delivery fee</span><span>{money(preview.delivery_fee)}</span></div><div className="genie-preview-total"><b>Total {money(preview.total)}</b><span>◷ {preview.eta_minutes} min</span></div>
 {preview.requires_high_value_approval&&<small className="genie-preview-warning">Above ₹2,000 — an additional confirmation is required.</small>}
 <div className="genie-preview-buttons"><button type="button" onClick={onReview} disabled={busy}>{blocked?'Resume checkout':'Review order in live cart'} ↗</button><button type="button" disabled={busy||blocked} onClick={onConfirm}>{high?'Confirm again':'Confirm simulated order'}</button></div>
 <small>No real charge. You can use test payment from Cart if configured.</small>
 </section>
}
