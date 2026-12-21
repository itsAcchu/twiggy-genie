import {z} from 'zod';
import {countAuthAttempt} from './auth-rate';
import {fail,sha} from './policy';
import {naturalVoices,defaultSpeechPreferences,voiceTones} from '../../../packages/guide/speech';
import {genieLanguages,type GenieLanguage} from '../../../packages/guide/languages';

export const speechInput=z.object({text:z.string().trim().min(1).max(190),language:z.enum(genieLanguages),voice:z.enum(naturalVoices).optional(),tone:z.enum(voiceTones).optional()}).strict();
const groqModel='canopylabs/orpheus-v1-english';
const enabled=()=>process.env.GENIE_TTS_ENABLED!=='0';
const inworldKey=()=>process.env.INWORLD_API_KEY?.trim();
const groqKey=()=>process.env.GROQ_API_KEY?.trim();
const inworldModel=()=>process.env.INWORLD_TTS_MODEL==='inworld-tts-2-flash'?'inworld-tts-2-flash':'inworld-tts-2';
const inworldVoice=()=>process.env.INWORLD_TTS_VOICE?.trim()||'Ashley';
export const speechEnabled=()=>enabled()&&Boolean(inworldKey()||groqKey());
export function speechConfig(){
 const inworld=enabled()&&Boolean(inworldKey()),groq=enabled()&&Boolean(groqKey());
 return {natural_english:inworld||groq,provider:inworld?'inworld':groq?'groq':'device',languages:inworld?[...genieLanguages]:groq?['en']:[],model:inworld?inworldModel():groq?groqModel:null};
}
function selectedVoice(){const v=process.env.GENIE_TTS_VOICE;return naturalVoices.includes(v as typeof naturalVoices[number])?v!:defaultSpeechPreferences.voice}
const languages:Record<GenieLanguage,string|undefined>={en:'en-IN',hi:'hi-IN',kn:'kn-IN',hinglish:undefined};
const steering={warm:'[Speak warmly and naturally, at a relaxed conversational pace, with clear pronunciation. Read the text accurately.] ',original:'',deeper:'[Speak in a gentle, lower register at a relaxed pace. Read the text accurately.] '} as const;
type SpeechInput=z.infer<typeof speechInput>;
type SpeechResult={bytes:Buffer;provider:'inworld'|'groq'};
class InvalidAudio extends Error{}
function validatedWav(bytes:Buffer){
 if(bytes.length<44||bytes.length>3_000_000||bytes.toString('ascii',0,4)!=='RIFF'||bytes.toString('ascii',8,12)!=='WAVE')throw new InvalidAudio();
 return bytes;
}
// Bound provider response reads even when content-length is absent.
async function boundedBody(response:Response,max:number){
 if(!response.ok){await response.body?.cancel().catch(()=>{});throw new Error('Provider failed')}
 if(Number(response.headers.get('content-length'))>max){await response.body?.cancel().catch(()=>{});throw new InvalidAudio()}
 const reader=response.body?.getReader();if(!reader)throw new InvalidAudio();
 const chunks:Buffer[]=[];let size=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>max)throw new InvalidAudio();chunks.push(Buffer.from(value))}}
 finally{await reader.cancel().catch(()=>{});reader.releaseLock()}
 return Buffer.concat(chunks,size);
}
function plainText(text:string){return text.replace(/[\[\]<>]/g,'').trim()}
async function inworld(x:SpeechInput,text:string,fetcher:typeof fetch):Promise<Buffer>{
 const modelId=inworldModel();
 const body={text:(modelId==='inworld-tts-2'?steering[x.tone??'warm']:'')+text,voiceId:inworldVoice(),modelId,language:languages[x.language],
  audioConfig:{audioEncoding:'LINEAR16',sampleRateHertz:24000},...(modelId==='inworld-tts-2'?{deliveryMode:'STABLE'}:{})};
 const response=await fetcher('https://api.inworld.ai/tts/v1/voice',{method:'POST',headers:{Authorization:'Basic '+inworldKey(),'Content-Type':'application/json',Accept:'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
 const json=JSON.parse((await boundedBody(response,4_100_000)).toString('utf8')) as {audioContent?:unknown};
 if(typeof json.audioContent!=='string'||json.audioContent.length>4_000_000||!/^[A-Za-z0-9+/]+={0,2}$/.test(json.audioContent))throw new InvalidAudio();
 return validatedWav(Buffer.from(json.audioContent,'base64'));
}
async function groq(x:SpeechInput,text:string,fetcher:typeof fetch):Promise<Buffer>{
 const response=await fetcher('https://api.groq.com/openai/v1/audio/speech',{method:'POST',headers:{Authorization:'Bearer '+groqKey(),'Content-Type':'application/json',Accept:'audio/wav'},body:JSON.stringify({model:groqModel,voice:x.voice??selectedVoice(),input:text,response_format:'wav'}),signal:AbortSignal.timeout(12000)});
 return validatedWav(await boundedBody(response,3_000_000));
}
// Speech only: no tools, profile changes or order mutation. Quota covers primary + fallback.
export async function synthesizeSpeechDetailed(userId:string,input:unknown,fetcher:typeof fetch=fetch):Promise<SpeechResult>{
 const x=speechInput.parse(input),text=plainText(x.text);
 if(!text)fail('SPEECH_INVALID','No readable speech text.');
 if(!speechEnabled()||(!inworldKey()&&x.language!=='en'))fail('SPEECH_UNAVAILABLE','Natural voice unavailable; use device voice.',503);
 const user=await countAuthAttempt(sha('tts-user-minute|'+userId),60000);
 if(user.count>8)fail('SPEECH_LIMIT','Natural voice limit reached; use device voice.',429);
 const globalMinute=await countAuthAttempt(sha('tts-global-minute'),60000);
 if(globalMinute.count>9)fail('SPEECH_LIMIT','Natural voice capacity reached.',429);
 const globalDay=await countAuthAttempt(sha('tts-global-day'),86400000);
 if(globalDay.count>90)fail('SPEECH_LIMIT','Natural voice daily limit reached.',429);
 let invalid=false;
 if(inworldKey()){try{return {bytes:await inworld(x,text,fetcher),provider:'inworld'}}catch(e){invalid=e instanceof InvalidAudio}}
 if(groqKey()&&x.language==='en'){try{return {bytes:await groq(x,text,fetcher),provider:'groq'}}catch(e){invalid=invalid||e instanceof InvalidAudio}}
 return fail(invalid?'SPEECH_INVALID':'SPEECH_UNAVAILABLE',invalid?'Natural voice returned invalid audio.':'Natural voice temporarily unavailable.',503);
}
export async function synthesizeSpeech(userId:string,input:unknown,fetcher:typeof fetch=fetch){return (await synthesizeSpeechDetailed(userId,input,fetcher)).bytes}
