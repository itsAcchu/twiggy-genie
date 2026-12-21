'use client';
import {useState,ReactNode} from 'react';
import {FoodImage} from './food-image';
export const formatMoney=(v:number)=>'₹'+Number(v??0).toLocaleString('en-IN',{maximumFractionDigits:2});
const label=(v:string)=>v.toLowerCase().replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
const active=(s:string)=>!['DELIVERED','CANCELLED'].includes(s);
const date=(v:string)=>new Date(v).toLocaleString('en-IN',{day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit'});
export default function OrderHistory({orders,tracked,open,busy,onTrack,onReorder,onCancel,onBrowse,tracking}:{orders:any[];tracked:any;open:string|null;busy:boolean;onTrack:(order:any)=>void;onReorder:(order:any)=>void;onCancel:(order:any)=>void;onBrowse:()=>void;tracking:(order:any)=>ReactNode}){
 const [filter,setFilter]=useState('all');
 const unique=[...new Map(orders.map(o=>[o.order_id,o.order_id===tracked?.order_id?tracked:o])).values()];
 const filtered=unique.filter(o=>filter==='all'||(filter==='active'?active(o.status):filter==='delivered'?o.status==='DELIVERED':o.status==='CANCELLED'));
 return <section className="commerce-page orders-page"><div className="commerce-intro"><div><h1>Your orders</h1><p>Track a delivery, review your past meals or order your favourites again.</p></div><button className="commerce-outline" onClick={onBrowse}>Explore food →</button></div>
 <div className="order-filters" aria-label="Filter orders">{[['all','All orders'],['active','In progress'],['delivered','Delivered'],['cancelled','Cancelled']].map(([v,t])=><button key={v} aria-pressed={filter===v} className={filter===v?'current':''} onClick={()=>setFilter(v)}>{t}{v==='active'&&unique.some(o=>active(o.status))?<span>{unique.filter(o=>active(o.status)).length}</span>:null}</button>)}</div>
 {!filtered.length?<div className="commerce-empty"><div className="empty-icon">▤</div><h2>{unique.length?'No '+(filter==='active'?'active':filter)+' orders':'Your first order is waiting'}</h2><p>{unique.length?'Choose another filter to see your orders.':'Discover a meal you love and it will appear here.'}</p><button className="primary" onClick={unique.length?()=>setFilter('all'):onBrowse}>{unique.length?'Show all orders':'Browse food'}</button></div>:<div className="history-list">{filtered.map(o=>{const expanded=open===o.order_id;return <article className="history-card" key={o.order_id}>
 <div className="history-top"><div className="history-image"><FoodImage name={o.items?.[0]?.name??''}/></div><div className="history-title"><h2>{o.restaurant_name}</h2><p>{date(o.created_at)}</p><small>Order #{o.order_id.slice(0,8).toUpperCase()}</small></div><span className={'order-status '+(o.status==='DELIVERED'?'delivered':o.status==='CANCELLED'?'cancelled':'in-progress')}>{o.status==='DELIVERED'?'✓ ':o.status==='CANCELLED'?'× ':'● '}{label(o.status)}</span></div>
 <div className="history-items">{o.items?.map((i:any,index:number)=><div key={i.dish_id+'-'+index}><span>{i.quantity} × {i.name}</span><strong>{formatMoney(i.price*i.quantity)}</strong></div>)}</div>
 <div className="history-total"><span>{o.payment_method==='RAZORPAY_TEST'?'Razorpay · test payment':'Simulated order'}</span><div><small>Order total</small><strong>{formatMoney(o.total)}</strong></div></div>
 <div className="history-actions"><button className="commerce-outline" aria-expanded={expanded} onClick={()=>onTrack(o)}>{expanded?'Hide tracking':active(o.status)?'Track order':'View tracking history'}</button>{!active(o.status)&&<button className="primary" disabled={busy} onClick={()=>onReorder(o)}>Order again</button>}{['PLACED','ACCEPTED'].includes(o.status)&&<button className="commerce-outline danger" disabled={busy} onClick={()=>onCancel(o)}>Cancel order</button>}</div>
 {expanded&&<section className="history-tracking">{tracking(o)}<small className="order-id">Order ID: {o.order_id}</small></section>}</article>})}</div>}
 </section>
}
