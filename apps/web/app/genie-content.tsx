'use client';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {FoodImage} from './food-image';
import {genieQuickPrompts,type GenieAction,type GenieSuggestion} from '../../../packages/guide/assistant';
export type GenieMessage={role:'user'|'assistant';text:string;suggestions?:GenieSuggestion[];actions?:GenieAction[]};
export type GenieTool={name:string;success?:boolean;duration_ms?:number};
export type GenieSend=(value:string,display?:string)=>Promise<void>;
const routeLabels:Record<GenieAction,string>={home:'Browse food',cart:'Open cart',orders:'My orders',profile:'Preferences',mcp:'MCP integration'};
const money=(n:number)=>'₹'+Number(n).toLocaleString('en-IN',{maximumFractionDigits:2});
export function GenieQuickActions({onSend,disabled=false,compact=false}:{onSend:GenieSend;disabled?:boolean;compact?:boolean}){
 return <div className={'genie-quick'+(compact?' compact':'')} aria-label="Quick suggestions">{genieQuickPrompts.map(p=><button type="button" key={p.message} disabled={disabled} onClick={()=>void onSend(p.message)}><span aria-hidden="true">{p.icon}</span>{p.label}</button>)}</div>
}
export function GenieMessageContent({message,active,disabled,onSend,onNavigate}:{message:GenieMessage;active:boolean;disabled:boolean;onSend:GenieSend;onNavigate:(action:GenieAction)=>void}){
 if(message.role==='user')return <p>{message.text}</p>;
 const text=message.suggestions?.length?message.text.split('\n\n').filter(block=>!/^1\.\s/.test(block)).join('\n\n'):message.text;
 return <><div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml components={{table:({node,...props})=><div className="genie-table-scroll" role="region" aria-label="Scrollable response table" tabIndex={0}><table {...props}/></div>}} allowedElements={['p','strong','em','ul','ol','li','table','thead','tbody','tr','th','td','blockquote','code','pre','br','h1','h2','h3','h4','del','hr']} unwrapDisallowed>{text||(!message.suggestions?.length?'…':'')}</ReactMarkdown></div>
 {!!message.suggestions?.length&&<div className="genie-recommendations" aria-label="Food recommendations">{message.suggestions.map(d=><article key={d.dish_id} className="genie-meal">
  <div className="genie-meal-top"><div className="genie-meal-photo"><FoodImage name={d.name}/></div><div className="genie-meal-info"><strong>{d.name}</strong><small>{d.restaurant_name}{d.distance_km!==undefined&&<span className="genie-distance"> · {d.distance_km.toFixed(2)} km away</span>}</small><div className="genie-meal-tags"><span>{d.jain_friendly?'Jain-friendly':d.diet==='veg'?'Vegetarian':d.diet==='eggetarian'?'Egg':'Non-veg'}</span><span>{d.spice_level.replaceAll('_',' ')}</span></div></div></div>
  <div className="genie-meal-price"><b>{money(d.total_price)} <small>{d.quantity&&d.quantity>1?d.quantity+' portions · ':''}incl. delivery</small></b><span>◷ {d.eta_minutes} min</span></div>
  <small className="genie-meal-allergens">{!d.allergen_data_complete?'Allergen data incomplete':d.allergens.length?'Listed allergens: '+d.allergens.join(', '):'No listed allergens'}</small>
  <button type="button" className="genie-meal-add" disabled={disabled||!active} onClick={()=>void onSend('Add dish '+d.dish_id+' to my cart','Add '+(d.quantity&&d.quantity>1?d.quantity+' × ':'')+d.name+' to my cart')}>{active?(d.quantity&&d.quantity>1?'＋ Add '+d.quantity+' portions':'＋ Add to cart'):'Past suggestion'}</button>
 </article>)}</div>}
 {!!message.actions?.length&&<div className="genie-route-actions">{message.actions.filter(a=>Object.hasOwn(routeLabels,a)).map(a=><button type="button" key={a} onClick={()=>onNavigate(a)}>{routeLabels[a]} ↗</button>)}</div>}
 </>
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
