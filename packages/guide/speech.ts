/** Spoken rendering, not a second model-generated answer. Retain the exact prices
 * and confirmations shown in chat; omit visual-only formatting and long IDs. */
import type {GenieLanguage} from "./languages";
export function spokenText(text:string,language:GenieLanguage="en"){
 const words=language==="hi"?{money:"रुपये",portions:"की मात्रा ",minutes:"मिनट",eta:"अनुमानित डिलीवरी"}:language==="kn"?{money:"ರೂಪಾಯಿ",portions:"ಭಾಗ ",minutes:"ನಿಮಿಷಗಳು",eta:"ಅಂದಾಜು ವಿತರಣೆ"}:{money:"rupees",portions:"portions of ",minutes:"minutes",eta:"estimated delivery"};
 return text.replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\b/gi,'shown on your screen')
  .replace(/\[([^\]]+)\]\(https?:\/\/[^)]+\)/g,'$1')
  .replace(/https?:\/\/[^\s<>]+/g,'link on screen')
  .replace(/[\[\]]/g,'') // disable voice directions without dropping spoken information
  .replace(/₹\s*([\d,]+(?:\.\d+)?)/g,'$1 '+words.money)
  .replace(/\b(\d+)\s*×\s*/g,'$1 '+words.portions)
  .replace(/\b(\d+)\s*min\b/gi,'$1 '+words.minutes).replace(/\bETA\b/g,words.eta)
  .replace(/^[\s]*[-*•]\s+/gm,'').replace(/[*#`_~|]/g,'').replace(/·/g,', ')
  .replace(/\n+/g,'. ').replace(/\s+([.!?,])/g,'$1').replace(/([.!?])(?:\s*\.)+/g,'$1')
  .replace(/\s+/g,' ').trim();
}
/** Provider accepts 200 characters; prefer complete sentences, then word boundaries. */
export function speechChunks(text:string,max=190){
 const words=Array.from(text.matchAll(/\S+/g),m=>m[0]);const chunks:string[]=[];let pending='';
 for(const word of words){
  if(word.length>max){if(pending){chunks.push(pending);pending=''}for(let i=0;i<word.length;i+=max)chunks.push(word.slice(i,i+max));continue;}
  if(pending&&pending.length+word.length+1>max){const match=[...pending.matchAll(/[.!?](?=\s)/g)].at(-1);const at=match?match.index!+1:0;if(at>=Math.floor(max/2)){chunks.push(pending.slice(0,at));pending=pending.slice(at).trim()}else{chunks.push(pending);pending=''}}
  if(pending&&pending.length+word.length+1>max){chunks.push(pending);pending=''}
  pending+=(pending?' ':'')+word;
 }
 if(pending)chunks.push(pending);return chunks;
}
export function voiceScore(voice:{lang:string;name:string;localService?:boolean},locale:string){
 const language=locale.split('-')[0].toLowerCase(),v=voice.lang.toLowerCase().replace('_','-');
 if(v.split('-')[0]!==language)return -1000;
 return (v===locale.toLowerCase()?100:0)+(/neural|natural|premium|enhanced|google|microsoft/i.test(voice.name)?30:0)+(!voice.localService?5:0);
}

export const naturalVoices=['daniel','austin','troy','hannah','diana','autumn'] as const;
export type NaturalVoice=typeof naturalVoices[number];
export const voiceTones=['warm','original','deeper'] as const;
export type VoiceTone=typeof voiceTones[number];
export const defaultSpeechPreferences={voice:'daniel',tone:'warm'} as const;
export type SpeechPreferences={voice:NaturalVoice;tone:VoiceTone};
export function speechPreferences(value:unknown):SpeechPreferences{
 const v=value as Partial<SpeechPreferences>|null;
 return {voice:naturalVoices.includes(v?.voice as NaturalVoice)?v!.voice!:defaultSpeechPreferences.voice,tone:voiceTones.includes(v?.tone as VoiceTone)?v!.tone!:defaultSpeechPreferences.tone};
}
/** Mild rate-derived pitch changes only; avoid aggressive shifts or synthetic EQ. */
export function playbackProfile(tone:VoiceTone){
 return tone==='original'?{rate:1,deviceRate:.96,devicePitch:1}:tone==='deeper'?{rate:.90,deviceRate:.91,devicePitch:.78}:{rate:.95,deviceRate:.94,devicePitch:.88};
}
/** Normalize generated speech by peak/active-block RMS. Bounded gain, no clipping,
 * retain quiet speech tails and natural pauses inside the clip. */
export function analyzeSpeech(samples:Float32Array,sampleRate:number){
 const block=Math.max(1,Math.floor(sampleRate*.02));let peak=0,start=samples.length,end=0,squares=0,count=0;
 const blocks:{at:number;rms:number;size:number;sum:number}[]=[];
 for(let i=0;i<samples.length;i+=block){let sum=0;const stop=Math.min(i+block,samples.length);for(let j=i;j<stop;j++){const f=samples[j];sum+=f*f;peak=Math.max(peak,Math.abs(f))}blocks.push({at:i,rms:Math.sqrt(sum/(stop-i)),size:stop-i,sum})}
 // The threshold is relative to the strongest block; it will not trim a quiet clip altogether.
 const maxRms=blocks.reduce((m,b)=>Math.max(m,b.rms),0),threshold=Math.max(.0005,maxRms*.035);
 for(const b of blocks){if(b.rms<threshold)continue;start=Math.min(start,b.at);end=Math.max(end,b.at+b.size);squares+=b.sum;count+=b.size}
 if(!count||peak<=0)return {start:0,end:samples.length,gain:1};
 // Only cut long padding at external boundaries. Keep at least 120 ms of natural lead/tail.
 const keep=Math.floor(sampleRate*.12),long=Math.floor(sampleRate*.32);
 start=start>long?Math.max(0,start-keep):0;end=samples.length-end>long?Math.min(samples.length,end+keep):samples.length;
 const rms=Math.sqrt(squares/count),gain=Math.min(2,Math.pow(10,-18/20)/Math.max(rms,.001),.88/peak);
 return {start,end,gain:Math.max(0,gain)};
}
