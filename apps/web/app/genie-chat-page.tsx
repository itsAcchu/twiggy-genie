'use client';
import VoiceControls,{SpeakReply,VoiceSettings} from './voice-controls';
import {useEffect,useRef,useState} from 'react';
import {GenieQuickActions,GenieMessageContent,GenieTrace,GenieCartPreview,type GenieMessage,type GenieTool,type GenieSend} from './genie-content';
import type {GenieAction} from '../../../packages/guide/assistant';

import type {GenieLanguage} from '../../../packages/guide/languages';
type Props={language:GenieLanguage;notices:{id:string;text:string}[];city:string;messages:GenieMessage[];traces:GenieTool[];draft:string;onDraft:(value:string)=>void;onSend:GenieSend;busy:boolean;blocked:boolean;preview:any;high:boolean;onConfirm:()=>void;onReview:()=>void;onNavigate:(action:GenieAction)=>void;onReset:()=>void};
export default function GenieChatPage({language,notices,city,messages,traces,draft,onDraft,onSend,busy,blocked,preview,high,onConfirm,onReview,onNavigate,onReset}:Props){
 const [quick,setQuick]=useState(false);
 const scroll=useRef<HTMLDivElement>(null),input=useRef<HTMLInputElement>(null),follow=useRef(true),previousBusy=useRef(false);
 useEffect(()=>{
  const el=scroll.current;if(!el)return;
  if(!messages.length){el.scrollTop=0;follow.current=true}
  else if(follow.current){
   const last=el.querySelector('.gc-row.assistant:last-child');
   if(previousBusy.current&&!busy&&!preview&&last&&last.getBoundingClientRect().height>el.clientHeight*.85){el.scrollTop+=last.getBoundingClientRect().top-el.getBoundingClientRect().top-16}
   else el.scrollTop=el.scrollHeight;
  }
  previousBusy.current=busy;
 },[messages,traces,busy,preview,notices]);
 async function send(value:string,display?:string){follow.current=true;setQuick(false);await onSend(value,display)}
 function reset(){if(busy||blocked)return;onReset();follow.current=true;setQuick(false);input.current?.focus()}
 return <>
  <div className="gc-toolbar"><div><span className="gc-status-dot"/><span>Food & ordering assistant</span></div><VoiceSettings/><button type="button" className="gc-reset" onClick={reset} disabled={busy||blocked||(!messages.length&&!draft&&!preview)}>New chat</button></div>
  <section ref={scroll} className="messages gc-scroll" aria-label="Genie conversation" onScroll={e=>{const el=e.currentTarget;follow.current=el.scrollHeight-el.scrollTop-el.clientHeight<120}}>
   <div className="gc-thread">
    {!messages.length?<div className="gc-welcome"><div className="gc-orb" aria-hidden="true">✳</div><h1>What are you craving?</h1><p>Discover food in {city||'your city'}, find nearby restaurants, and order with your preferences in mind.</p><GenieQuickActions onSend={send} disabled={busy||blocked}/></div>:<div className="gc-conversation" role="log" aria-live="polite">{messages.map((m,i)=><div key={i} className={'gc-row '+m.role}><div className="gc-avatar" aria-hidden="true">{m.role==='assistant'?'✳':'Y'}</div><article className={'message gc-bubble '+m.role}><span className="who">{m.role==='assistant'?'Genie':'You'}</span><GenieMessageContent message={m} active={i===messages.length-1} disabled={busy||blocked} onSend={send} onNavigate={onNavigate}/>{m.role==='assistant'&&(!busy||i!==messages.length-1)&&<SpeakReply text={m.text} language={language}/>}</article></div>)}</div>}
    <div className="gc-activity"><div role="log" aria-live="polite" className="chat-order-notices">{notices.map(n=><div key={n.id} className="chat-order-notice">📍 {n.text}</div>)}</div><GenieTrace traces={traces}/>{busy&&<p className="gc-working" role="status"><span className="gc-thinking-dots" aria-hidden="true"><i/><i/><i/></span> Genie is working…</p>}{preview&&<GenieCartPreview preview={preview} high={high} busy={busy} blocked={blocked} onReview={onReview} onConfirm={onConfirm}/>}</div>
   </div>
  </section>
  <div className="gc-compose-area"><div className="gc-compose-inner">
   {messages.length>0&&quick&&<div className="gc-quick-panel"><GenieQuickActions onSend={send} disabled={busy||blocked}/></div>}
   {messages.length>0&&<button type="button" className="gc-quick-toggle" aria-expanded={quick} onClick={()=>setQuick(v=>!v)}>{quick?'Hide':'Show'} quick actions</button>}
   <form className="composer gc-composer" onSubmit={e=>{e.preventDefault();if(draft.trim()&&!busy&&!blocked)void send(draft)}}><input ref={input} placeholder="Ask Genie anything about food…" aria-label="Your message to Genie" value={draft} onChange={e=>onDraft(e.target.value)} disabled={busy||blocked} maxLength={1500}/><VoiceControls language={language} disabled={busy||blocked} onDraft={onDraft}/><button className="primary gc-send" type="submit" disabled={busy||blocked||!draft.trim()}>{busy?'Working…':'Send ↑'}</button></form>
   <p className="gc-footer">Review before placing an order · Simulated delivery</p>
  </div></div>
 </>
}
