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
 {name:'PostgreSQL + Prisma',tag:'Data',body:'Transactions, search and migrations'},
 {name:'Official MCP SDK',tag:'Protocol',body:'Authenticated Streamable HTTP tools'},
 {name:'Vercel AI SDK + Groq',tag:'Agentic AI',body:'Tool orchestration and model streaming'},
 {name:'Docker + Compose',tag:'Infrastructure',body:'Reproducible containerized services'},
 {name:'Node.js Test Runner',tag:'Quality',body:'Unit, integration and regression testing'}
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
   <nav aria-label="Landing page navigation"><a href="#product">Product</a><a href="#architecture">Architecture</a><a href="#stack">Tech stack</a></nav>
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
    <div><strong>3,000</strong><span>Synthetic menu items</span></div><div><strong>120</strong><span>Seeded restaurants</span></div><div><strong>6</strong><span>Indian cities</span></div><div><strong>8</strong><span>Core MCP tools</span></div>
   </div></section>
   <section className="lp-container lp-section" id="product">
    <div className="lp-section-head"><div><div className="lp-kicker">THE EXPERIENCE</div><h2>More than a chatbot.<br/>A real commerce workflow.</h2></div><p>One backend for discovery, ordering and tracking. An assistant that takes action through typed tools, not invented results.</p></div>
    <div className="lp-features">{features.map((f,i)=><article key={f.title} className={'lp-feature-card '+(i===0?'lp-feature-highlight':'')}><Icon name={f.icon}/><h3>{f.title}</h3><p>{f.body}</p><div className="lp-feature-detail">{f.detail}</div></article>)}</div>
   </section>
   <section className="lp-architecture" id="architecture"><div className="lp-container lp-section">
    <div className="lp-section-head"><div><div className="lp-kicker">SYSTEM ARCHITECTURE</div><h2>One commerce engine.<br/><span>Multiple assistants.</span></h2></div><p>We chose a modular monolith: fewer moving parts, one authoritative database, real MCP interoperability and strict transaction boundaries.</p></div>
    <div className="lp-arch-panel">
     <div className="lp-arch-caption"><span><i/> REQUEST FLOW</span><span>Authenticated · Streamable HTTP</span></div>
     <div className="lp-arch-flow">
      <div className="lp-arch-lane">
       <div className="lp-node"><small>WEB EXPERIENCE</small><strong>Next.js + React</strong><span>Food discovery · Genie chat</span></div>
       <span className="lp-arrow" aria-hidden="true">↓</span>
       <div className="lp-node"><small>API + AGENT</small><strong>NestJS / Genie</strong><span>REST / SSE · AI SDK + Groq</span></div>
       <span className="lp-arrow" aria-hidden="true">↓</span>
      </div>
      <div className="lp-arch-lane lp-external-lane"><div className="lp-node"><small>EXTERNAL CLIENT</small><strong>MCP assistant</strong><span>Bearer-authenticated client</span></div><span className="lp-arrow" aria-hidden="true">↓</span></div>
      <div className="lp-node lp-mcp-node"><small>SHARED TOOL CONTRACT</small><strong>Official MCP SDK <code>/mcp</code></strong><span>8 core tools · Typed inputs and outputs · Per-user authentication</span></div>
      <span className="lp-arrow lp-full" aria-hidden="true">↓</span>
      <div className="lp-node lp-engine-node lp-full"><small>AUTHORITATIVE BUSINESS LOGIC</small><strong>Commerce + policy engine</strong><span>Allergen and diet guards · Cart revision · Explicit confirmation · Order lifecycle</span></div>
      <span className="lp-arrow lp-full" aria-hidden="true">↓</span>
      <div className="lp-node lp-db-node lp-full"><small>TRANSACTIONAL SOURCE OF TRUTH</small><strong>PostgreSQL + Prisma</strong><span>Indexed catalogue · User-owned records · Serializable order transactions</span></div>
     </div>
     <p className="lp-arch-foot">Manual catalogue and cart requests call the same commerce service through REST. Genie and external assistants use the MCP tools.</p>
    </div>
    <div className="lp-arch-notes"><div><strong>Shared guardrails</strong><span>Policy is enforced regardless of which client calls the tools.</span></div><div><strong>Human in the loop</strong><span>Genie withholds order placement from the model until approval.</span></div><div><strong>Persistent state</strong><span>Confirmation consumption and order state survive process restarts.</span></div></div>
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
