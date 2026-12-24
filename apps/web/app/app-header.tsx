'use client';
import type {ReactNode} from 'react';

type Profile={city?:string;address?:string;budget?:number;diet?:string};
type Cart={items?:{quantity:number}[];total?:number};
type Props={tab:string;profile:Profile|null;cart:Cart|null;activeOrder:boolean;onTrack:()=>void;onNavigate:(tab:string)=>void;languageControl?:ReactNode};
const titles:Record<string,string>={home:'Discover food',chat:'Genie',orders:'My orders',cart:'Cart & checkout',group:'Group order',profile:'Preferences',mcp:'Connect an assistant',intelligence:'Genie Intelligence'};
const money=(amount:number)=>'₹'+amount.toLocaleString('en-IN',{maximumFractionDigits:2});
export default function AppHeader({tab,profile,cart,activeOrder,onTrack,onNavigate,languageControl}:Props){
 const count=cart?.items?.reduce((total,item)=>total+item.quantity,0)??0;
 const city=profile?.city??'Loading location';
 const address=profile?.address?.trim();
 return <header className="customer-header">
  <div className="customer-header-info">
   <h1>{titles[tab]??'Twiggy Genie'}</h1>
   {tab!=='home'&&<div className="customer-header-context">
    <button type="button" className="customer-context-button" onClick={()=>onNavigate('profile')} title={address?'Edit delivery address: '+address:'Set delivery address'} aria-label={'Delivery location: '+city+'. Edit address'}>
     <span className="customer-location-icon" aria-hidden="true">⌖</span><span className="customer-location-text">{city}{address&&<span className="customer-address"> · {address}</span>}</span><span className="customer-chevron" aria-hidden="true">⌄</span>
    </button>
    {typeof profile?.budget==='number'&&<button type="button" className="customer-context-button customer-budget" onClick={()=>onNavigate('profile')} aria-label={'Default budget '+money(profile.budget)+'. Edit preferences'}><span>Budget {money(profile.budget)}</span><span className="customer-chevron" aria-hidden="true">⌄</span></button>}
   </div>}
  </div>
  <div className="customer-header-actions">
   {tab==='chat'?languageControl:<button type="button" className="customer-header-button customer-genie" onClick={()=>onNavigate('chat')}><span aria-hidden="true">✳</span><span>Ask Genie</span></button>}
   {activeOrder&&tab!=='orders'&&<button className="customer-header-button customer-track" type="button" onClick={onTrack}><i aria-hidden="true"/><span>Track order</span></button>}
   {tab==='cart'?<button className="customer-header-button customer-cart" type="button" onClick={()=>onNavigate('home')}>Browse food <span aria-hidden="true">→</span></button>:<button className="customer-header-button customer-cart" type="button" onClick={()=>onNavigate('cart')} aria-label={'Open cart, '+count+' '+(count===1?'item':'items')}><span>Cart</span><span className="customer-cart-count">{count}</span>{count>0&&typeof cart?.total==='number'&&<span className="customer-cart-total">{money(cart.total)}</span>}</button>}
  </div>
 </header>
}
