'use client';
import VoiceControls,{SpeakReply,VoiceSettings} from './voice-controls';
import {useEffect,useRef,useState} from 'react';
import GenieLanguageSelector from './genie-language-selector';
import {GenieQuickActions,GenieMessageContent,GenieTrace,GenieCartPreview,type GenieMessage,type GenieTool,type GenieSend} from './genie-content';
import type {GenieAction} from '../../../packages/guide/assistant';
import type {GenieLanguage} from '../../../packages/guide/languages';
type Props={
 notices:{id:string;text:string}[];language:GenieLanguage;onLanguage:(value:GenieLanguage)=>void;
 messages:GenieMessage[];traces:GenieTool[];draft:string;onDraft:(value:string)=>void;
 onSend:GenieSend;busy:boolean;blocked:boolean;error:string;preview:any;high:boolean;
 hasCart:boolean;onReset:()=>void;onFullChat:()=>void;onReview:()=>void;onConfirm:()=>void;onNavigate:(action:GenieAction)=>void;
};
export default function FloatingGenie({notices,language,onLanguage,messages,traces,draft,onDraft,onSend,busy,blocked,error,preview,high,hasCart,onReset,onFullChat,onReview,onConfirm,onNavigate}:Props){
 const [open,setOpen]=useState(false),[quick,setQuick]=useState(false);
 const follow=useRef(true),previousBusy=useRef(false);
 const launcher=useRef<HTMLButtonElement>(null),input=useRef<HTMLInputElement>(null),body=useRef<HTMLDivElement>(null);
 useEffect(()=>{if(open)input.current?.focus()},[open]);
 useEffect(()=>{if(!open||!body.current)return;const el=body.current;if(!messages.length){follow.current=true;el.scrollTop=0}else if(follow.current){if(previousBusy.current&&!busy&&!preview){const last=el.querySelector('.gg-message.assistant:last-child');if(last&&last.getBoundingClientRect().height>el.clientHeight*.75){el.scrollTop+=last.getBoundingClientRect().top-el.getBoundingClientRect().top-12}else el.scrollTop=el.scrollHeight}else el.scrollTop=el.scrollHeight}previousBusy.current=busy},[open,messages,traces,preview,error,busy,notices]);
 function reset(){if(busy||blocked)return;onReset();setQuick(false);follow.current=true;input.current?.focus()}
 function close(){setOpen(false);launcher.current?.focus()}
 function navigate(action:GenieAction){setOpen(false);onNavigate(action)}
 function review(){setOpen(false);onReview()}
 function fullChat(){setOpen(false);onFullChat()}
 const welcome=language==='hi'?'नमस्ते! मैं Genie हूँ। भोजन खोजने, ऑर्डर करने का तरीका समझने, कार्ट बदलने और डिलीवरी ट्रैक करने में मदद कर सकता हूँ।':language==='kn'?'ನಮಸ್ಕಾರ! ನಾನು Genie. ಆಹಾರ ಹುಡುಕಲು, ಆರ್ಡರ್ ಮಾಡುವ ವಿಧಾನ ತಿಳಿಸಲು, ಕಾರ್ಟ್ ಬದಲಾಯಿಸಲು ಮತ್ತು ವಿತರಣೆ ಟ್ರ್ಯಾಕ್ ಮಾಡಲು ಸಹಾಯ ಮಾಡುತ್ತೇನೆ.':'Hi! I’m Genie. I can find your next meal, guide you through ordering, help with checkout and track deliveries. What would you like to do?';
 return <div className="floating-genie">
  {open&&<section id="floating-genie-panel" className="gg-panel" role="region" aria-label="Ask Genie" onKeyDown={e=>{if(e.key==='Escape'){e.stopPropagation();close()}}}>
   <header className="gg-header"><span className="gg-avatar" aria-hidden="true">✳</span><div><strong>Genie</strong><span><i className="gg-online"/> Food & ordering assistant</span></div><button type="button" className="gg-reset" onClick={reset} disabled={busy||blocked||(!messages.length&&!draft&&!preview)} title="Start a new conversation; keep your cart" aria-label="Reset chat">New chat</button><button type="button" className="gg-icon" onClick={fullChat} aria-label="Open full Genie chat" title="Open full chat">↗</button><button type="button" className="gg-icon" onClick={close} aria-label="Close Genie">×</button></header>
   <div className="gg-language"><GenieLanguageSelector value={language} onChange={onLanguage} disabled={busy}/><VoiceSettings/>{!!messages.length&&<button className="gg-shortcut" type="button" aria-expanded={quick} onClick={()=>setQuick(v=>!v)}>Quick actions {quick?'−':'+'}</button>}</div>
   <div className="gg-body" ref={body} onScroll={e=>{const el=e.currentTarget;follow.current=el.scrollHeight-el.scrollTop-el.clientHeight<100}}>
    <div className="gg-log" role="log" aria-live="polite" aria-relevant="additions text">
     {!messages.length&&<><div className="gg-welcome"><span className="gg-welcome-icon">✳</span><h3>{language==='en'?'How can I help?':'Genie'}</h3><p>{welcome}</p></div><GenieQuickActions onSend={async(...args)=>{follow.current=true;await onSend(...args)}} disabled={blocked||busy} compact/></>}
     {messages.map((m,i)=><div key={i} className={'gg-message '+m.role}><span className="gg-speaker">{m.role==='assistant'?'Genie':'You'}</span><GenieMessageContent message={m} active={i===messages.length-1} disabled={busy||blocked} onSend={async(...args)=>{follow.current=true;await onSend(...args)}} onNavigate={navigate}/>{m.role==='assistant'&&(!busy||i!==messages.length-1)&&<SpeakReply text={m.text} language={language}/>}</div>)}
    </div>
    {!!messages.length&&quick&&<GenieQuickActions onSend={async(v)=>{setQuick(false);follow.current=true;await onSend(v)}} disabled={blocked||busy} compact/>}
    <GenieTrace traces={traces}/>
    {busy&&<p className="gg-thinking" role="status"><span/> Genie is working…</p>}
    {error&&<p className="gg-error" role="alert">{error}</p>}
    {preview?<GenieCartPreview preview={preview} high={high} busy={busy} blocked={blocked} onReview={review} onConfirm={onConfirm}/>:((hasCart||blocked)&&<div className="gg-continue"><button type="button" onClick={review}>{blocked?'Resume checkout':'View live cart'} ↗</button></div>)}
   </div>
   <div role="log" aria-live="polite" className="chat-order-notices">{notices.slice(-4).map(n=><div key={n.id} className="chat-order-notice">📍 {n.text}</div>)}</div><form className="gg-form" onSubmit={e=>{e.preventDefault();if(draft.trim()&&!busy&&!blocked)void (follow.current=true,onSend(draft))}}>
    <input ref={input} value={draft} onChange={e=>onDraft(e.target.value)} placeholder="Ask about food, ordering or delivery…" aria-label="Your message to Genie" maxLength={1500} disabled={busy||blocked}/>
    <VoiceControls language={language} disabled={busy||blocked} onDraft={onDraft}/><button type="submit" disabled={busy||blocked||!draft.trim()} aria-label="Send message">↑</button>
   </form>
   <small className="gg-footer">Your preferences are connected · Simulated delivery</small>
  </section>}
  <button ref={launcher} type="button" className={'gg-launch '+(open?'gg-open':'')} aria-expanded={open} aria-controls="floating-genie-panel" onClick={()=>open?close():setOpen(true)}><span aria-hidden="true">{open?'×':'✳'}</span><strong>{open?'Close Genie':'Ask Genie'}</strong>{!open&&<small>Food & help</small>}</button>
 </div>
}
