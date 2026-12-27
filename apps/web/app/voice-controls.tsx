'use client';
import {useEffect,useRef,useState} from 'react';
import {spokenText,speechChunks,voiceScore,speechPreferences,defaultSpeechPreferences,naturalVoices,playbackProfile,analyzeSpeech,type SpeechPreferences,type NaturalVoice,type VoiceTone} from '../../../packages/guide/speech';
import type {GenieLanguage} from '../../../packages/guide/languages';
type Recognizer={lang:string;continuous:boolean;interimResults:boolean;onresult:((e:any)=>void)|null;onerror:((e:any)=>void)|null;onend:(()=>void)|null;start:()=>void;abort:()=>void;stop:()=>void};
const locale=(lang:GenieLanguage)=>lang==='kn'?'kn-IN':lang==='hi'||lang==='hinglish'?'hi-IN':'en-IN';
export default function VoiceControls({language,disabled,onDraft}:{language:GenieLanguage;disabled:boolean;onDraft:(v:string)=>void}){
 const [available,setAvailable]=useState(false),[recording,setRecording]=useState(false),[notice,setNotice]=useState('');
 const recognition=useRef<Recognizer|null>(null);
 useEffect(()=>{setAvailable(!!((window as any).SpeechRecognition||(window as any).webkitSpeechRecognition));return()=>{recognition.current?.abort();recognition.current=null}},[]);
 useEffect(()=>{if(disabled){setNotice('');if(recognition.current){recognition.current.abort();recognition.current=null;setRecording(false)}}},[disabled]);
 useEffect(()=>{if(!notice)return;const timer=setTimeout(()=>setNotice(''),5000);return()=>clearTimeout(timer)},[notice]);
 function start(){
  if(recording){recognition.current?.stop();return}
  const C=(window as any).SpeechRecognition||(window as any).webkitSpeechRecognition;if(!C)return;
  const r:Recognizer=new C();recognition.current=r;r.lang=locale(language);r.continuous=false;r.interimResults=false;
  r.onresult=e=>{if(recognition.current!==r)return;const value=Array.from(e.results as any[]).map((x:any)=>x[0].transcript).join(' ').slice(0,1500);onDraft(value);setNotice('Voice captured. Review the text, then press Send.')};
  r.onerror=e=>{if(recognition.current!==r)return;setNotice(e.error==='not-allowed'?'Microphone permission was denied. Type instead.':'Voice capture unavailable. Try typing.');setRecording(false)};
  r.onend=()=>{if(recognition.current===r){setRecording(false);recognition.current=null}};setNotice('');
  try{r.start();setRecording(true)}catch{setNotice('Could not start the microphone. Type instead.');setRecording(false);recognition.current=null}
 }
 return <span className="voice-control"><button type="button" className={'voice-button '+(recording?'recording':'')} onClick={start} disabled={disabled||!available} title={available?'Speak a message; review before sending':'Speech recognition not supported in this browser'} aria-label={recording?'Stop recording':'Speak message'} aria-pressed={recording}>{recording?'■':'🎙'}</button>{notice&&<small role="status" className="voice-notice">{notice}</small>}</span>
}
type VoiceSession={stop:()=>void};
let activeVoice:VoiceSession|null=null;
const origin=process.env.NEXT_PUBLIC_API_URL??'';
const voicePrefsKey='twiggy-voice-preferences';
function getPrefs():SpeechPreferences{try{return speechPreferences(JSON.parse(localStorage.getItem(voicePrefsKey)??'null'))}catch{return defaultSpeechPreferences}}
const personLabels:Record<NaturalVoice,string>={daniel:'Daniel · male',austin:'Austin · male',troy:'Troy · male',hannah:'Hannah · female',diana:'Diana · female',autumn:'Autumn · female'};
export function VoiceSettings(){
 const [prefs,setPrefs]=useState<SpeechPreferences>(defaultSpeechPreferences);
 useEffect(()=>{setPrefs(getPrefs())},[]);
 function update(next:SpeechPreferences){setPrefs(next);try{localStorage.setItem(voicePrefsKey,JSON.stringify(next))}catch{}}
 return <details className="voice-settings"><summary>Voice settings</summary><div className="voice-settings-panel"><label>English fallback voice<select aria-label="English fallback voice" value={prefs.voice} onChange={e=>update({...prefs,voice:e.target.value as NaturalVoice})}>{naturalVoices.map(v=><option key={v} value={v}>{personLabels[v]}</option>)}</select></label><label>Tone<select aria-label="Voice tone" value={prefs.tone} onChange={e=>update({...prefs,tone:e.target.value as VoiceTone})}><option value="warm">Warm · softer</option><option value="original">Original · normal</option><option value="deeper">Deeper · slower</option></select></label><small>Genie uses Inworld when configured. Tone applies to the next Listen; fallback voice applies only to English. Other languages use the device if cloud speech is unavailable.</small></div></details>
}

export function SpeakReply({text,language}:{text:string;language:GenieLanguage}){
 const [available,setAvailable]=useState(false),[state,setState]=useState<'idle'|'loading'|'natural'|'device'>('idle'),[notice,setNotice]=useState(''),[lastEngine,setLastEngine]=useState('');
 const own=useRef<VoiceSession|null>(null);
 useEffect(()=>{setAvailable(Boolean(window.AudioContext||('speechSynthesis' in window&&'SpeechSynthesisUtterance' in window)));return()=>own.current?.stop()},[]);
 useEffect(()=>{own.current?.stop();setNotice('')},[text,language]);
 const speak=async()=>{
  if(state!=='idle'){own.current?.stop();return}
  activeVoice?.stop();setNotice('');setLastEngine('');
  const prefs=getPrefs(),profile=playbackProfile(prefs.tone);
  const clean=spokenText(text,language).slice(0,3000);if(!clean)return;
  const ctl=new AbortController();let ctx:AudioContext|null=null,source:AudioBufferSourceNode|null=null,utterance:SpeechSynthesisUtterance|null=null;
  const session:VoiceSession={stop:()=>{
   ctl.abort();if(source){try{source.stop()}catch{}source=null}if(ctx){void ctx.close().catch(()=>{});ctx=null}
   if(utterance){utterance.onend=null;utterance.onerror=null;window.speechSynthesis.cancel();utterance=null}
   if(activeVoice===session)activeVoice=null;if(own.current===session){own.current=null;setState('idle')}
  }};
  own.current=session;activeVoice=session;
  const valid=()=>!ctl.signal.aborted&&own.current===session;
  const device=async(remainder:string)=>{
   if(!valid())return;
   if(!('speechSynthesis' in window)||!('SpeechSynthesisUtterance' in window)){setNotice('Voice is unavailable on this device.');return}
   setState('device');setLastEngine('Device voice');setNotice(language==='en'?'Using your device voice.':'Using your device language voice.');
   const lang=locale(language),voices=window.speechSynthesis.getVoices().map(v=>({voice:v,score:voiceScore(v,lang)})).filter(v=>v.score>=0).sort((a,b)=>b.score-a.score);
   for(const part of speechChunks(remainder,260)){
    if(!valid())return;
    await new Promise<void>(resolve=>{
     const u=new SpeechSynthesisUtterance(part);utterance=u;u.lang=lang;if(voices[0])u.voice=voices[0].voice;
     u.rate=profile.deviceRate;u.pitch=profile.devicePitch;u.volume=1;
     const done=()=>{if(utterance===u)utterance=null;resolve()};u.onend=done;u.onerror=done;
     ctl.signal.addEventListener('abort',done,{once:true});window.speechSynthesis.speak(u);
    });
   }
  };
  try{
   const token=sessionStorage.getItem('twiggy-token');
   if(!token||!window.AudioContext){await device(clean);return}
   // Resume inside the explicit Listen gesture to satisfy browser autoplay policies.
   ctx=new AudioContext();setState('loading');
   await ctx.resume();if(!valid())return;
   const chunks=speechChunks(clean);
   const generate=async(part:string)=>{
    try{const res=await fetch(origin+'/api/speech',{method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json',Accept:'audio/wav'},body:JSON.stringify({text:part,language,voice:prefs.voice,tone:prefs.tone}),signal:ctl.signal});if(!res.ok||!ctx||!valid())return null;return {buffer:await ctx.decodeAudioData(await res.arrayBuffer()),provider:res.headers.get('X-TTS-Provider')}}catch{return null}
   };
   let next=generate(chunks[0]);
   for(let i=0;i<chunks.length;i++){
    const generated=await next;if(!valid())return;
    if(!generated||!ctx){await device(chunks.slice(i).join(' '));return}
    // Preload only one upcoming chunk while the current chunk plays.
    if(i+1<chunks.length)next=generate(chunks[i+1]);
    const {buffer,provider}=generated;
    const rate=provider==='inworld'?1:profile.rate; // Preserve Inworld's native prosody and pitch.
    const audio=ctx.createBufferSource();source=audio;audio.buffer=buffer;
    const clip=analyzeSpeech(buffer.getChannelData(0),buffer.sampleRate),start=clip.start/buffer.sampleRate,duration=(clip.end-clip.start)/buffer.sampleRate;
    audio.playbackRate.value=rate;
    const gain=ctx.createGain(),now=ctx.currentTime,playTime=duration/rate,fade=Math.min(.008,playTime/4);
    gain.gain.setValueAtTime(0,now);gain.gain.linearRampToValueAtTime(clip.gain,now+fade);gain.gain.setValueAtTime(clip.gain,now+Math.max(fade,playTime-fade));gain.gain.linearRampToValueAtTime(0,now+playTime);
    audio.connect(gain);gain.connect(ctx.destination);setState('natural');setLastEngine(provider==='inworld'?'Inworld · natural voice':'Groq · English fallback');
    await new Promise<void>((resolve,reject)=>{audio.onended=()=>{if(source===audio)source=null;try{audio.disconnect();gain.disconnect()}catch{}resolve()};ctl.signal.addEventListener('abort',()=>resolve(),{once:true});try{audio.start(now,start,duration)}catch(e){reject(e)}});
    if(valid()&&i+1<chunks.length)setState('loading');
   }
  }catch{if(valid()){setNotice('Natural voice could not start. Using device voice.');await device(clean)}}finally{if(own.current===session)session.stop()}
 };
 return available&&text?<span className="voice-playback"><button className="voice-read" type="button" onClick={()=>void speak()} aria-label={state!=='idle'?'Stop spoken reply':'Read reply aloud'} title="Listen to Genie’s voice" aria-pressed={state!=='idle'}><span className={'voice-read-icon '+(state==='loading'?'is-loading':state!=='idle'?'is-playing':'')} aria-hidden="true">{state==='loading'?<span className="voice-spinner"/>:state!=='idle'?<svg viewBox="0 0 24 24" fill="currentColor"><rect x="7" y="7" width="10" height="10" rx="2"/></svg>:<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d="M4 9v6h4l5 4V5L8 9H4Z"/><path d="M16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12"/></svg>}</span><span>{state==='loading'?'Preparing voice…':state!=='idle'?'Stop':'Listen'}</span>{(state==='natural'||state==='device')&&<span className="voice-wave" aria-hidden="true"><i/><i/><i/><i/></span>}</button>{lastEngine&&<small className="voice-quality" role="status">{lastEngine}</small>}{notice&&<small role="status" className="voice-quality">{notice}</small>}</span>:null
}
