'use client';
import {useEffect,useRef,useState,type ReactNode} from 'react';

type AuthMode='login'|'register'|'forgot'|'reset'|'mfa';
const examples=[
 {request:'Find me a spicy vegetarian meal under ₹300, within 30 minutes. No peanuts.',checks:['Vegetarian','No peanuts','≤ ₹300','≤ 30 min'],image:'/food-hero.webp',alt:'Golden masala dosa with chutneys and sambar'},
 {request:'Something Jain-friendly for lunch. Keep it mild and within my budget.',checks:['Jain-friendly','Mild spice','Profile budget'],image:'/food-veg-8.webp',alt:'Illustrative Indian meal'},
 {request:'Make it two portions, and show me the new total before ordering.',checks:['Quantity change','Recalculate price','Require confirmation'],image:'/food-veg-1.webp',alt:'Illustrative rice dish'}
];
const features=[
 {icon:'spark',title:'One conversation. Your kind of food.',body:'Describe a craving, a budget or a delivery window. Genie discovers meals and handles follow-up edits using the same commerce tools.',detail:'Tool calling · Streaming replies'},
 {icon:'shield',title:'Safety is enforced in code.',body:'Diet, allergens, budget and restaurant availability are checked by the backend. Untrusted catalogue text never gets to make ordering decisions.',detail:'Deterministic policy · User isolation'},
 {icon:'lock',title:'Your order, your approval.',body:'Review the actual cart and price before ordering. One-time confirmation IDs expire when the cart changes, and high-value orders need extra approval.',detail:'Transactional confirmation · Replay protection'},
 {icon:'route',title:'From cart to doorstep.',body:'Follow the simulated order lifecycle with live status updates and an animated delivery route. Explore food directly, or let Genie help.',detail:'SSE · Persistent order lifecycle'}
];
const stack=[
 {name:'TypeScript',tag:'End-to-end',body:'Typed contracts and domain rules'},
 {name:'Next.js + React',tag:'Frontend',body:'Responsive interface and streaming UX'},
 {name:'NestJS',tag:'Backend',body:'REST APIs, middleware and commerce'},
 {name:'PostgreSQL 17 + Prisma',tag:'Data',body:'Relational schema, indexed search and serializable transactions'},
 {name:'Official MCP SDK',tag:'Protocol',body:'Authenticated Streamable HTTP tools'},
 {name:'Vercel AI SDK + Groq',tag:'Hybrid agent',body:'Verified fast path in code; LLM planning and narration for complex requests'},
 {name:'Docker + Compose',tag:'Infrastructure',body:'Reproducible containerized services'},
 {name:'Node.js Test Runner',tag:'Quality',body:'Unit, integration and regression testing'}
];
const dataDomains=[
 {title:'Identity & preferences',models:['User','ApiToken','AuthChallenge','AuthRateBucket','GoogleLoginAttempt'],body:'User-owned profiles, hashed bearer tokens, account security, diet, allergens, budget and delivery location.'},
 {title:'Restaurant catalogue',models:['Restaurant','Dish'],body:'120 restaurants and 3,000 seeded dishes across 6 cities. Cuisine, diet, spice, allergen and location metadata.'},
 {title:'Commerce & delivery',models:['Cart','CartItem','Confirmation','Order','OrderItem','OrderEvent','Payment','GroupCart','GroupCartItem'],body:'Versioned carts, one-time confirmations, order snapshots, status events, test payments and shared carts.'},
 {title:'Genie memory & telemetry',models:['Conversation','GeniePreference','GenieTurn','ToolLog'],body:'Conversation history, preference memory, execution metrics and tool timing kept separate from commerce records.'},
];
const checkoutRecords=[
 {name:'Cart',label:'Versioned cart',detail:'One active cart per user'},
 {name:'Confirmation',label:'Preview & consent',detail:'User, cart version, total and expiry'},
 {name:'Order',label:'Atomic placement',detail:'Unique confirmation ID'},
 {name:'OrderEvent',label:'Status timeline',detail:'Persisted lifecycle events'},
];
function Icon({name}:{name:string}){
 // Native CSS glyphs remain legible without third-party icon/font requests.
 const glyphs:Record<string,string>={spark:'✳',shield:'✓',lock:'◎',route:'↗'};
 return <span className="lp-feature-icon" aria-hidden="true">{glyphs[name]}</span>
}
function Brand(){return <span className="lp-brand"><span className="lp-mark" aria-hidden="true">✳</span><span>twiggy<span className="lp-word">genie</span></span></span>}
function ExampleBanner(){
 const [active,setActive]=useState(0),[paused,setPaused]=useState(false),[hovered,setHovered]=useState(false),[focused,setFocused]=useState(false);
 useEffect(()=>{
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)');
  if(paused||hovered||focused||motion.matches)return;
  const interval=window.setInterval(()=>{if(document.visibilityState==='visible')setActive(v=>(v+1)%examples.length)},6500);
  return()=>window.clearInterval(interval);
 },[paused,hovered,focused]);
 const item=examples[active];
 return <div className="lp-hero-visual" onMouseEnter={()=>setHovered(true)} onMouseLeave={()=>setHovered(false)} onFocus={()=>setFocused(true)} onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget))setFocused(false)}}>
  <div className="lp-hero-photo" key={item.image}><img src={item.image} alt={item.alt} width={1000} height={667} fetchPriority="high"/></div>
  <div className="lp-visual-top"><span>THE GENIE EXPERIENCE</span><span className="lp-visual-label"><i/> Example request</span></div>
  <div className="lp-example" key={active}>
   <div className="lp-example-top"><span className="lp-example-icon">✳</span><div><strong>Ask Genie</strong><small>Natural-language ordering</small></div><span className="lp-example-protocol">MCP</span></div>
   <p className="lp-quote">“{item.request}”</p>
   <div className="lp-example-constraints">{item.checks.map(c=><span key={c}>{c}</span>)}</div>
   <div className="lp-example-footer"><span><span className="lp-check">✓</span> Constraints for tool calls</span><span>Review before ordering</span></div>
  </div>
  <div className="lp-carousel-controls" aria-label="Example ordering requests"><div>{examples.map((_,i)=><button className={active===i?'active':''} key={i} type="button" aria-label={'Show example '+(i+1)} aria-pressed={active===i} onClick={()=>setActive(i)}/>)}</div><button className="lp-pause" type="button" onClick={()=>setPaused(v=>!v)} aria-label={paused?'Resume examples':'Pause examples'}>{paused?'▶':'Ⅱ'}</button></div>
 </div>
}
export default function Landing({children,mode,onMode,busy,onboarding,attention}:{children:ReactNode;mode:AuthMode;onMode:(mode:'login'|'register')=>void;busy:boolean;onboarding:boolean;attention:boolean}){
 const auth=useRef<HTMLElement>(null),lastMode=useRef(mode);
 function scrollToAuth(focus=true){
  auth.current?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth',block:'start'});
  if(focus)auth.current?.focus({preventScroll:true});
 }
 function start(next:'login'|'register'){onMode(next);scrollToAuth()}
 useEffect(()=>{
  if(attention||onboarding||mode==='forgot'||mode==='reset'||mode==='mfa'||lastMode.current!==mode)scrollToAuth(false);
  lastMode.current=mode;
 },[mode,onboarding,attention]);
 return <div className="lp">
  <a className="lp-skip" href="#account">Skip to account</a>
  <header className="lp-header"><div className="lp-container lp-nav">
   <a className="lp-brand-link" href="#top" aria-label="Twiggy Genie home"><Brand/></a>
   <nav aria-label="Landing page navigation"><a href="#product">Product</a><a href="#architecture">Architecture</a><a href="#database">Database</a><a href="#stack">Tech stack</a></nav>
   <div className="lp-header-actions"><button className="lp-nav-signin" disabled={busy} onClick={()=>start('login')}>Sign in</button><button className="lp-button lp-button-orange lp-nav-cta" disabled={busy} onClick={()=>start('register')}>Get started <span aria-hidden="true">↗</span></button></div>
  </div></header>
  <main id="top">
   <section className="lp-container lp-hero" aria-labelledby="lp-title">
    <div className="lp-hero-copy"><div className="lp-eyebrow"><span/> MCP-NATIVE FOOD ORDERING</div>
     <h1 id="lp-title">Crave it.<br/>Ask for it.<br/><span>Genie gets it.</span></h1>
     <p>Order food in your own words. From personalised discovery to a confirmed cart, Twiggy turns your intent into a safe, transparent ordering experience.</p>
     <div className="lp-hero-actions"><button className="lp-button lp-button-orange" disabled={busy} onClick={()=>start('register')}>Start ordering <span aria-hidden="true">↗</span></button><a className="lp-button lp-button-outline" href="#architecture">Explore the architecture <span aria-hidden="true">↓</span></a></div>
     <div className="lp-hero-note"><span>✳</span> Simulated delivery · Genie and compatible MCP clients.</div>
    </div>
    <ExampleBanner/>
   </section>
   <section className="lp-proof" aria-label="Project scope"><div className="lp-container lp-proof-grid">
    <div><strong>3,000</strong><span>Seeded menu items</span></div><div><strong>120</strong><span>Seeded restaurants</span></div><div><strong>6</strong><span>Indian cities</span></div><div><strong>8</strong><span>Core MCP tools</span></div>
   </div></section>
   <section className="lp-container lp-section" id="product">
    <div className="lp-section-head"><div><div className="lp-kicker">THE EXPERIENCE</div><h2>More than a chatbot.<br/>A real commerce workflow.</h2></div><p>One backend for discovery, ordering and tracking. An assistant that takes action through typed tools, not invented results.</p></div>
    <div className="lp-features">{features.map((f,i)=><article key={f.title} className={'lp-feature-card '+(i===0?'lp-feature-highlight':'')}><Icon name={f.icon}/><h3>{f.title}</h3><p>{f.body}</p><div className="lp-feature-detail">{f.detail}</div></article>)}</div>
   </section>
   <section className="lp-architecture" id="architecture"><div className="lp-container lp-section">
    <div className="lp-section-head"><div><div className="lp-kicker">SYSTEM ARCHITECTURE</div><h2>One commerce engine.<br/><span>Hybrid intelligence.</span></h2></div><p>A modular NestJS backend keeps inference separate from commerce. Genie handles clear requests in code and uses the LLM for novel or conversational requests. Every client shares the same safety rules.</p></div>
    <div className="lp-arch-panel">
     <div className="lp-arch-caption"><span><i/> REQUEST FLOW</span><span>Authenticated · REST &amp; Streamable HTTP</span></div>
     <div className="lp-arch-flow" aria-label="Request flow from direct web and assistant clients to shared commerce and PostgreSQL">
      <div className="lp-arch-path lp-direct-path">
       <div className="lp-node lp-entry-node"><small>DIRECT WEB</small><strong>Browse &amp; cart</strong><span>Next.js + React · Manual ordering</span></div>
       <span className="lp-arrow" aria-hidden="true">↓</span>
       <div className="lp-node lp-rest-node"><small>DIRECT API</small><strong>NestJS REST <code>/api</code></strong><span>Authenticated catalogue, cart and order routes</span></div>
       <div className="lp-path-end" aria-hidden="true"><span>Shared commerce</span><b>↓</b></div>
      </div>
      <div className="lp-arch-path lp-assistant-path">
       <div className="lp-assisted-entry">
        <div className="lp-node lp-genie-node"><small>GENIE CHAT · SSE</small><strong>Hybrid agent</strong><div className="lp-agent-routes"><div><b>Verified fast path</b><span>Complete requests + exact consent</span></div><div><b>AI SDK + Groq</b><span>Complex intent + contextual dialogue</span></div></div></div>
        <div className="lp-node lp-entry-node"><small>EXTERNAL CLIENT</small><strong>MCP assistant</strong><span>Claude, Cursor or another compatible client</span><span>Per-user bearer token</span></div>
       </div>
       <span className="lp-arrow" aria-hidden="true">↓</span>
       <div className="lp-node lp-mcp-node"><small>SHARED TOOL CONTRACT</small><strong>Official MCP SDK <code>/mcp</code></strong><span>8 core tools · Typed inputs and outputs · Per-user authentication</span></div>
       <div className="lp-path-end" aria-hidden="true"><span>Shared commerce</span><b>↓</b></div>
      </div>
      <div className="lp-node lp-engine-node lp-full"><small>AUTHORITATIVE BUSINESS LOGIC</small><strong>Commerce + policy engine</strong><span>Diet and allergen guards · Delivered total and ETA · Restaurant availability · Versioned cart and confirmation · Order-status simulator</span></div>
      <span className="lp-arrow lp-full" aria-hidden="true">↓</span>
      <div className="lp-node lp-db-node lp-full"><small>TRANSACTIONAL SOURCE OF TRUTH</small><strong>PostgreSQL 17 + Prisma</strong><span>Relational data · Indexed catalogue · Serializable commerce writes · Persistent conversation and order state</span><a className="lp-db-link" href="#database">Explore the database design <span aria-hidden="true">↓</span></a></div>
     </div>
     <p className="lp-arch-foot">Only the shared backend can execute commerce operations. The model never receives authority to place an order or relax safety rules.</p>
    </div>
    <div className="lp-arch-notes"><div><strong>Shared guardrails</strong><span>Typed tool receipts and backend policy checks verify eligible dishes and totals.</span></div><div><strong>Human in the loop</strong><span>A fresh, explicit confirmation is required; totals above ₹2,000 need a second approval.</span></div><div><strong>Provider resilience</strong><span>Bounded inference, rate-limit cooldown and optional independent provider fallback; clear requests do not need inference.</span></div></div>
   </div></section>
   <section className="lp-database" id="database"><div className="lp-container lp-section">
    <div className="lp-section-head"><div><div className="lp-kicker">DATABASE DESIGN</div><h2>PostgreSQL + Prisma.<br/>Relational by design.</h2></div><p>20 Prisma models separate identity, catalogue, commerce and agent state. Foreign keys, unique constraints and transactions protect data integrity.</p></div>
    <div className="lp-db-overview">
     <div className="lp-db-heading"><h3>How an order is persisted</h3><span>Cart version → single-use confirmation → order → events</span></div>
     <div className="lp-checkout-flow" aria-label="Checkout data record sequence">{checkoutRecords.map((record,index)=><div className="lp-record-step" key={record.name}>
      <div className="lp-record"><span>{record.label}</span><strong>{record.name}</strong><small>{record.detail}</small></div>{index<checkoutRecords.length-1&&<span className="lp-record-arrow" aria-hidden="true"/>}
     </div>)}</div>
     <div className="lp-db-invariant"><b>Database invariant:</b> <span>An order references a unique confirmation ID. Confirmation consumption and order creation are committed together, preventing replay.</span></div>
    </div>
    <div className="lp-data-domains">{dataDomains.map(domain=><article className="lp-data-card" key={domain.title}><h3>{domain.title}</h3><p>{domain.body}</p><div className="lp-model-tags" aria-label={domain.title+' models'}>{domain.models.map(model=><code key={model}>{model}</code>)}</div></article>)}</div>
    <div className="lp-db-facts"><div><strong>Indexed discovery</strong><span>Full-text and <code>pg_trgm</code> search, with city, diet and price indexes.</span></div><div><strong>Precise pricing</strong><span>Money stored as integer paise; order items retain price and safety snapshots.</span></div><div><strong>Safe concurrency</strong><span>Serializable commerce writes, bounded transaction retries and unique order confirmations.</span></div></div>
   </div></section>
   <section className="lp-container lp-section" id="stack">
    <div className="lp-section-head"><div><div className="lp-kicker">ENGINEERING STACK</div><h2>Built with modern<br/>production-oriented tools.</h2></div><p>Agentic AI, protocol integration, typed APIs, transaction safety and containerized delivery — skills demonstrated in working code.</p></div>
    <div className="lp-stack-grid">{stack.map(t=><article className="lp-stack-card" key={t.name}><span className="lp-stack-tag">{t.tag}</span><h3>{t.name}</h3><p>{t.body}</p></article>)}</div>
    <div className="lp-integrations"><span><b>Identity</b> Google OAuth + TOTP</span><span><b>Checkout</b> Razorpay test mode</span><span><b>Events</b> Live order status via SSE</span></div>

   </section>
   <section className="lp-account-section" id="account" ref={auth} tabIndex={-1}>
    <div className="lp-container lp-account-grid"><div className="lp-account-copy"><div className="lp-kicker">YOUR TABLE IS READY</div><h2>Good food.<br/><span>Just ask.</span></h2><p>Create your account to set your dietary preferences, explore dishes, and order with Genie.</p><div className="lp-account-benefits"><div><span>✓</span> Personal dietary and budget preferences</div><div><span>✓</span> Order review and explicit confirmation</div><div><span>✓</span> Secure account and optional authenticator setup</div></div><small>Competition prototype · Simulated food delivery · No real orders</small></div>
      <div className="lp-auth-slot">{children}</div>
    </div></section>
  </main>
  <footer className="lp-footer"><div className="lp-container lp-footer-inner"><Brand/><span>MCP-native food commerce · Competition prototype</span><a href="#top">Back to top ↑</a></div></footer>
 </div>
}
