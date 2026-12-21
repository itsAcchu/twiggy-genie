'use client';
import type {ReactNode} from 'react';
import {FoodImage,dishPhoto} from './food-image';
import {formatMoney as money} from './order-history';
import {cartDisplay,type LiveCart,type LiveCartItem} from './live-cart-model';
type OrderSummary={order_id:string;status:string;restaurant_name:string};
type Props={cart:LiveCart|null;profile:{address?:string;city?:string}|null;busy:boolean;blocked:boolean;paymentPending:boolean;preview:boolean;checkoutActive:boolean;tracked:OrderSummary|null;tracking:ReactNode;onEdit:(item:LiveCartItem,delta:number)=>void;onBrowse:()=>void;onAsk:()=>void;onAddress:()=>void;onCheckout:()=>void;onRefresh:()=>void;onTrack:()=>void;onCancel:()=>void};
const statusLabel=(status:string)=>status.replaceAll('_',' ').toLowerCase().replace(/^./,c=>c.toUpperCase());
export default function LiveCartPanel({cart,profile,busy,blocked,paymentPending,preview,checkoutActive,tracked,tracking,onEdit,onBrowse,onAsk,onAddress,onCheckout,onRefresh,onTrack,onCancel}:Props){
 const items=cart?.items??[],{count,remaining,overBudget,budgetPercent}=cartDisplay(cart),hasItems=items.length>0,editable=!busy&&!blocked&&!paymentPending;
 const activeOrder=Boolean(tracked&&!['CANCELLED','DELIVERED'].includes(tracked.status));
 return <aside className="cart live-cart-panel" aria-label="Live cart">
  <div className="lc-header">
   <div className="lc-title"><span className="lc-bag" aria-hidden="true">▣</span><div><h2>Live cart</h2><p aria-live="polite">{count} {count===1?'item':'items'}{hasItems?' in your cart':''}</p></div></div>
   <button className="lc-refresh" type="button" title="Refresh cart" aria-label="Refresh cart from Twiggy" disabled={!editable} onClick={onRefresh}>↻</button>
  </div>
  <div className="lc-body">
   {profile&&<div className="lc-address"><span className="lc-address-icon" aria-hidden="true">⌖</span><div><small>Deliver to</small><strong>{profile.address||profile.city||'Set delivery address'}</strong>{profile.address&&profile.city&&<span>{profile.city}</span>}</div><button className="lc-text-action" disabled={!editable} onClick={onAddress}>Edit</button></div>}
   {!cart?<div className="lc-empty" role="status"><p>Loading your cart…</p></div>:!hasItems?<div className="lc-empty"><div className="lc-empty-icon" aria-hidden="true">▣</div><h3>Your cart is empty</h3><p>Discover a meal or let Genie help you find one.</p><button className="primary" onClick={onBrowse}>Browse food</button><button className="secondary" onClick={onAsk}>✳ Ask Genie</button></div>:<>
    <div className="lc-restaurant"><div><span>Ordering from</span><strong>{items[0].restaurant_name}</strong></div><span className="lc-eta" title="Estimated delivery time">◷ {cart.eta_minutes} min</span></div>
    <div className="lc-items" aria-label="Items in cart">{items.map(i=><article key={i.cart_item_id} className="lc-item">
     <div className="lc-item-photo">{dishPhoto(i.name)?<FoodImage name={i.name}/>:<span className="lc-no-photo" aria-label="No food photograph available">🍽</span>}</div>
     <div className="lc-item-main"><div className="lc-item-heading"><h3>{i.name}</h3><button className="lc-remove" disabled={!editable} aria-label={'Remove all '+i.name+' from cart'} title={'Remove '+i.name} onClick={()=>onEdit(i,-i.quantity)}>×</button></div>
      <small><span className={'lc-diet '+i.diet} aria-hidden="true">●</span> {i.diet==='nonveg'?'Non-veg':i.diet==='eggetarian'?'Egg':i.jain_friendly?'Jain-friendly':'Veg'} · {money(i.price)} each</small>
      <div className="lc-item-bottom"><div className="lc-stepper" aria-label={'Quantity of '+i.name}><button disabled={!editable} aria-label={'Decrease '+i.name} onClick={()=>onEdit(i,-1)}>−</button><span>{i.quantity}</span><button disabled={!editable||i.quantity>=100} aria-label={'Increase '+i.name} onClick={()=>onEdit(i,1)}>+</button></div><strong>{money(i.price*i.quantity)}</strong></div>
     </div>
    </article>)}</div>
    <button type="button" className="lc-more" onClick={onBrowse}>＋ Add more food</button>
   </>}
   {tracked&&<section aria-label="Order tracking" className="lc-order">
    <div className="lc-order-heading"><h3>{activeOrder?'Live order':'Latest order'}</h3><span className={'lc-order-status '+(activeOrder?'active':'')}>{activeOrder&&<i/>}{statusLabel(tracked.status)}</span></div>
    <p>{tracked.restaurant_name}</p>
    {activeOrder&&<details className="lc-tracking-details"><summary>Delivery progress</summary><div className="tracking">{tracking}</div></details>}
    <button className="secondary lc-track-link" onClick={onTrack}>{activeOrder?'Track order':'View order details'} →</button>
    {['PLACED','ACCEPTED'].includes(tracked.status)&&<button className="lc-text-action lc-cancel" disabled={busy||paymentPending||blocked} onClick={onCancel}>Cancel order</button>}
   </section>}
  </div>
  {(hasItems||paymentPending)&&<div className="lc-checkout">
   {hasItems&&cart&&<>
    <div className={'lc-budget '+(overBudget?'over':'')}><div><span>Budget</span><strong>{money(cart.total)} / {money(cart.budget)}</strong></div><div className="lc-budget-track" role="progressbar" aria-label="Cart budget used" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(budgetPercent)}><div style={{width:budgetPercent+'%'}}/></div><small>{overBudget?money(-remaining)+' over budget':money(remaining)+' remaining'}</small></div>
    <div className="lc-bill"><div><span>Item subtotal</span><strong>{money(cart.subtotal)}</strong></div><div><span>Delivery fee</span><strong>{money(cart.delivery_fee)}</strong></div></div>
    <div className="lc-total"><span>Total to pay</span><strong>{money(cart.total)}</strong></div>
    {cart.requires_high_value_approval&&<p className="lc-warning">Extra approval required above ₹2,000.</p>}
   </>}
   <button className="primary lc-checkout-button" onClick={onCheckout}><span>{paymentPending?'Resume payment verification':checkoutActive?'Go to order review':preview?'Review & confirm order':'View cart & checkout'}</span><span aria-hidden="true">→</span></button>
   <small className="lc-checkout-note">Review before placing your order · Simulated delivery</small>
  </div>}
 </aside>
}
