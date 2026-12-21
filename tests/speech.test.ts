import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spokenText,speechChunks,voiceScore,speechPreferences,playbackProfile,analyzeSpeech} from '../packages/guide/speech';
import {speechInput,synthesizeSpeech,synthesizeSpeechDetailed,speechConfig} from '../apps/backend/src/speech';
import {randomUUID} from 'node:crypto';
test('spoken replies retain exact prices, quantities, allergen information and confirmation while omitting visual IDs',()=>{
 const s=spokenText('**Your cart**\n- 2 × Masala Dosa · ₹250.50\n[Contains gluten]\nETA 20 min. Shall I place the order? Order ID: 12345678-1234-1234-1234-123456789abc');
 for(const x of ['2 portions of Masala Dosa','250.50 rupees','Contains gluten','20 minutes','Shall I place the order?','shown on your screen'])assert(s.includes(x),s);
 assert(!s.includes('12345678'));assert(!s.includes('**'));
});
test('speech chunks preserve words and respect provider limit',()=>{
 const input=('This is a sentence with a price of 250 rupees. Order confirmation stays in your control. ').repeat(20).trim();
 const chunks=speechChunks(input);assert(chunks.every(c=>c.length<=190));assert.equal(chunks.join(' '),input);assert(speechChunks('x'.repeat(500)).every(c=>c.length<=190));
 assert(voiceScore({name:'Natural Hindi',lang:'hi-IN'},'hi-IN')>voiceScore({name:'Basic',lang:'hi-IN'},'hi-IN'));assert(voiceScore({name:'English',lang:'en-US'},'kn-IN')<0);
 assert(!speechInput.safeParse({text:'x'.repeat(191),language:'en'}).success);assert(speechInput.safeParse({text:'hello',language:'hi'}).success);assert(!speechInput.safeParse({text:'hello',language:'unsupported'}).success);
});
test('selectable tone profiles use bounded pitch and speed adjustments',()=>{
 assert.deepEqual(speechPreferences(null),{voice:'daniel',tone:'warm'});
 assert.deepEqual(speechPreferences({voice:'autumn',tone:'original'}),{voice:'autumn',tone:'original'});
 assert.deepEqual(speechPreferences({voice:'invalid',tone:'bad'}),{voice:'daniel',tone:'warm'});
 assert(playbackProfile('deeper').rate<playbackProfile('warm').rate);assert.equal(playbackProfile('original').rate,1);
 assert(speechInput.safeParse({text:'Hello!',language:'en',voice:'diana'}).success);assert(!speechInput.safeParse({text:'Hello!',language:'en',voice:'other'}).success);
});
test('speech conditioning retains pauses, trims only external padding, and bounds gain without clipping',()=>{
 const sr=8000,samples=new Float32Array(sr*3);for(let i=sr/2;i<sr*2.5;i++)if(i<sr*1.4||i>sr*1.6)samples[i]=.5*Math.sin(2*Math.PI*170*i/sr);
 const x=analyzeSpeech(samples,sr);assert(x.start>=sr*.3&&x.start<sr*.5);assert(x.end>sr*2.5&&x.end<=sr*2.8);assert(x.gain>0&&x.gain*.5<=.88);
 const silent=new Float32Array(sr);assert.deepEqual(analyzeSpeech(silent,sr),{start:0,end:sr,gain:1});
 const quiet=new Float32Array(sr).fill(.008);assert.equal(analyzeSpeech(quiet,sr).gain,2);
});
test('natural voice adapter uses allowlisted model/voice and validates audio response',{skip:!process.env.TEST_BASE_URL||!process.env.DATABASE_URL},async()=>{
 const old=process.env.GROQ_API_KEY,flag=process.env.GENIE_TTS_ENABLED,voice=process.env.GENIE_TTS_VOICE,inworld=process.env.INWORLD_API_KEY;
 delete process.env.INWORLD_API_KEY;process.env.GROQ_API_KEY='unit-test-only';process.env.GENIE_TTS_ENABLED='1';process.env.GENIE_TTS_VOICE='untrusted';
 try{
  const wav=Buffer.alloc(44);wav.write('RIFF',0);wav.write('WAVE',8);
  const uid=randomUUID();const result=await synthesizeSpeech(uid,{text:'Your total is 250 rupees.',language:'en'},async(url,init)=>{
   assert.equal(url,'https://api.groq.com/openai/v1/audio/speech');const body=JSON.parse(String(init?.body));assert.equal(body.model,'canopylabs/orpheus-v1-english');assert.equal(body.voice,'daniel');assert.equal(body.response_format,'wav');assert.equal(body.input,'Your total is 250 rupees.');
   return new Response(wav,{status:200,headers:{'Content-Type':'audio/wav'}});
  });assert.deepEqual(result,wav);
  await synthesizeSpeech(uid,{text:'hello',language:'en',voice:'diana'},async(_url,init)=>{assert.equal(JSON.parse(String(init?.body)).voice,'diana');return new Response(wav)});
  await assert.rejects(()=>synthesizeSpeech(uid,{text:'hello',language:'en'},async()=>new Response('not WAV')),/invalid audio/);
 }finally{for(const [k,v] of [['GROQ_API_KEY',old],['GENIE_TTS_ENABLED',flag],['GENIE_TTS_VOICE',voice],['INWORLD_API_KEY',inworld]]){if(v===undefined)delete process.env[k!];else process.env[k!]=v}}
});
test('speech endpoints require authenticated user and unavailable cloud voice is safe',{skip:!process.env.TEST_BASE_URL},async()=>{
 const base=process.env.TEST_BASE_URL;const r=await fetch(base+'/api/speech',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({text:'hello',language:'en'})});assert.equal(r.status,401);
 const created=await fetch(base+'/api/eval/token',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({city:'Bengaluru',diet:'veg',allergens:[],budget:500})});assert(created.ok);const {token}=await created.json();
 const config=await fetch(base+'/api/speech/config',{headers:{Authorization:'Bearer '+token}});assert(config.ok);const settings=await config.json();assert.equal(typeof settings.natural_english,'boolean');assert(['device','groq','inworld'].includes(settings.provider));
 const disabled=await fetch(base+'/api/speech',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify({text:'hello',language:settings.provider==='inworld'?'invalid':settings.natural_english?'hi':'en'})});assert.equal(disabled.status,settings.provider==='inworld'?400:503);
});

test('localized spoken prices retain numeric values',()=>{
 assert.match(spokenText('कुल ₹250.50','hi'),/250\.50 रुपये/);
 assert.match(spokenText('ಒಟ್ಟು ₹250.50','kn'),/250\.50 ರೂಪಾಯಿ/);
});
test('Inworld primary multilingual synthesis, safe steering, validated WAV and English-only failover',{skip:!process.env.TEST_BASE_URL||!process.env.DATABASE_URL},async()=>{
 const keys=['INWORLD_API_KEY','INWORLD_TTS_MODEL','INWORLD_TTS_VOICE','GENIE_TTS_ENABLED','GROQ_API_KEY'];
 const previous=keys.map(k=>process.env[k]);
 Object.assign(process.env,{INWORLD_API_KEY:'base64-test-only',INWORLD_TTS_MODEL:'inworld-tts-2',INWORLD_TTS_VOICE:'Ashley',GENIE_TTS_ENABLED:'1',GROQ_API_KEY:'fallback-test-only'});
 try{
  const uid=randomUUID(),wav=Buffer.alloc(44);wav.write('RIFF');wav.write('WAVE',8);
  assert.equal(speechConfig().provider,'inworld');assert.deepEqual(speechConfig().languages,['en','hi','kn','hinglish']);
  for(const [language,locale] of [['en','en-IN'],['hi','hi-IN'],['kn','kn-IN'],['hinglish',undefined]] as const){
   const result=await synthesizeSpeechDetailed(uid,{text:'[shout] <break/> Hello ₹250',language,tone:'warm'},async(url,init)=>{
    assert.equal(url,'https://api.inworld.ai/tts/v1/voice');assert.equal(new Headers(init?.headers).get('Authorization'),'Basic base64-test-only');
    const body=JSON.parse(String(init?.body));assert.equal(body.language,locale);assert.equal(body.voiceId,'Ashley');assert.equal(body.modelId,'inworld-tts-2');assert.equal(body.deliveryMode,'STABLE');
    assert.equal(body.audioConfig.audioEncoding,'LINEAR16');assert(body.text.startsWith('[Speak warmly'));assert(!body.text.includes('[shout]'));assert(!body.text.includes('<break/>'));
    return Response.json({audioContent:wav.toString('base64')});
   });assert.equal(result.provider,'inworld');assert.deepEqual(result.bytes,wav);
  }
  const urls:string[]=[];
  const fallback=await synthesizeSpeechDetailed(uid,{text:'Hello',language:'en'},async(url)=>{urls.push(String(url));return String(url).includes('inworld')?new Response('unavailable',{status:503}):new Response(wav)});
  assert.equal(fallback.provider,'groq');assert.equal(urls.length,2);
  let attempts=0;
  await assert.rejects(()=>synthesizeSpeechDetailed(uid,{text:'नमस्ते',language:'hi'},async()=>{attempts++;return Response.json({audioContent:'aGVsbG8='})}),/invalid audio/);
  assert.equal(attempts,1);
 }finally{keys.forEach((k,i)=>{if(previous[i]===undefined)delete process.env[k];else process.env[k]=previous[i]})}
});
