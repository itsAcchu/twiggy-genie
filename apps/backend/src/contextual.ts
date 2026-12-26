import {contextualIntent} from './action-language';
import {catalogueNow} from './policy';
import {closureText} from './availability';
import {User} from '@prisma/client';
import {db} from './db';
import cities from '../../../packages/guide/cities.json';
import {romanHindi} from '../../../packages/guide/hinglish';
import {runDiscovery,type AssistantOutcome} from './genie-assistance';
import type {GenieLanguage} from '../../../packages/guide/languages';
type Call=(name:string,args:Record<string,unknown>)=>Promise<any>;
export function mealPeriod(now=new Date()){const h=Number(new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Kolkata',hour:'2-digit',hourCycle:'h23'}).format(now));return h<5?'late-night':h<11?'breakfast':h<16?'lunch':h<19?'snack':'dinner'}
type Weather={temp:number;rain:boolean};
const local=(lang:GenieLanguage,text:[string,string,string,string?])=>lang==='hinglish'?(text[3]??romanHindi(text[1])):text[lang==='hi'?1:lang==='kn'?2:0];
const periods:Record<string,[string,string,string]>={breakfast:['breakfast','नाश्ता','ಉಪಾಹಾರ'],lunch:['lunch','दोपहर का भोजन','ಮಧ್ಯಾಹ್ನದ ಊಟ'],snack:['snack','नाश्ता','ತಿಂಡಿ'],dinner:['dinner','रात का भोजन','ರಾತ್ರಿ ಊಟ'],'late-night':['late-night','देर रात','ತಡರಾತ್ರಿ']};
const cache=new Map<string,{expires:number;weather:Weather|null}>();
const inflight=new Map<string,Promise<Weather|null>>();
export async function cityWeather(city:string):Promise<Weather|null>{
 const saved=cache.get(city);if(saved&&saved.expires>Date.now())return saved.weather;
 const location=cities.find(c=>c.city===city);if(!location||process.env.WEATHER_ENABLED==='0'||process.env.NODE_ENV==='test')return null;
 if(inflight.has(city))return inflight.get(city)!;
 const request=(async()=>{let weather:Weather|null=null;try{
  const q=new URLSearchParams({latitude:String(location.latitude),longitude:String(location.longitude),current:'temperature_2m,precipitation,weather_code',timezone:'Asia/Kolkata'});
  const r=await fetch('https://api.open-meteo.com/v1/forecast?'+q,{signal:AbortSignal.timeout(3500)});if(!r.ok)throw Error('Weather unavailable');const j=await r.json() as any;
  const c=j.current;if(Number.isFinite(c?.temperature_2m)&&Number.isFinite(c?.precipitation)&&Number.isFinite(c?.weather_code))weather={temp:c.temperature_2m,rain:c.precipitation>0||[51,53,55,61,63,65,80,81,82,95,96,99].includes(c.weather_code)};
 }catch{}cache.set(city,{expires:Date.now()+(weather?600000:60000),weather});return weather})().finally(()=>inflight.delete(city));inflight.set(city,request);return request;
}
export function contextPattern(period:string,weather:Weather|null){
 if(weather?.rain||weather&&weather.temp<17)return /soup|tea|chutney|pakora|samosa|curry|dal/i;
 if(weather&&weather.temp>=32)return /lassi|juice|salad|curd|raita|ice cream|buttermilk/i;
 return period==='breakfast'?/dosa|idli|vada|poha|upma|paratha/i:period==='snack'?/samosa|pakora|chaat|sandwich|roll|vada/i:period==='late-night'?/sandwich|soup|idli|rice/i:/biryani|rice|thali|dal|curry|roti|pulao/i;
}
export async function contextual(user:User,message:string,call:Call,lang:GenieLanguage):Promise<AssistantOutcome|null>{
 const intent=contextualIntent(message);
 if(!intent)return null;
 const usual=intent==='usual',weather=intent==='weather',surprise=intent==='surprise';
 if(usual){
  const past=await db.order.findMany({where:{userId:user.id,status:'DELIVERED'},orderBy:{createdAt:'desc'},take:30,include:{items:true}});
  const frequency=new Map<string,{name:string;count:number;restaurantId:string;restaurantName:string;portions:number}>();for(const order of past)for(const item of order.items){const f=frequency.get(item.dishId);frequency.set(item.dishId,{name:item.name,count:(f?.count??0)+1,restaurantId:order.restaurantId,restaurantName:order.restaurantName,portions:(f?.portions??0)+item.quantity})}
  const favorites=[...frequency].sort((a,b)=>b[1].count-a[1].count).slice(0,5);
  if(!favorites.length)return {text:local(lang,['I don’t have any delivered-order history for you yet. Try asking for a meal for this time.','आपके डिलीवर हुए ऑर्डर का इतिहास अभी नहीं है। इस समय के लिए भोजन का सुझाव पूछें।','ನಿಮ್ಮ ವಿತರಿಸಿದ ಆರ್ಡರ್‌ಗಳ ಇತಿಹಾಸ ಇನ್ನೂ ಇಲ್ಲ. ಈ ಸಮಯಕ್ಕೆ ಊಟದ ಸಲಹೆ ಕೇಳಿ.','Abhi aapki delivered order history nahi hai. Is time ke liye meal suggestion maangiye.']),actions:['home']};
  const favorite=favorites[0][1];
  const history=local(lang,[`Your most frequently ordered recent delivered dish is ${favorite.name} from ${favorite.restaurantName} (${favorite.count} order(s), ${favorite.portions} portion(s)). `,`आपके हाल के डिलीवर हुए ऑर्डर में ${favorite.restaurantName} का ${favorite.name} सबसे अधिक मंगाया गया (${favorite.count} ऑर्डर, ${favorite.portions} हिस्से)। `,`ನಿಮ್ಮ ಇತ್ತೀಚಿನ ವಿತರಿಸಿದ ಆರ್ಡರ್‌ಗಳಲ್ಲಿ ${favorite.restaurantName} ನ ${favorite.name} ಹೆಚ್ಚು ಆರ್ಡರ್ ಮಾಡಲಾಗಿದೆ (${favorite.count} ಆರ್ಡರ್, ${favorite.portions} ಭಾಗ). `,`Aapke recent delivered orders mein ${favorite.restaurantName} ka ${favorite.name} sabse zyada order hua (${favorite.count} order, ${favorite.portions} portions). `]);
  let closed:string|null=null,searchFailed=false;
  for(const [id,f] of favorites){const result=await runDiscovery('Find '+f.name,async(n,a)=>{const data=await call(n,{...a,restaurant_id:f.restaurantId,limit:30});closed=closureText(data,lang);if(!Array.isArray(data?.results)){searchFailed=true;return data}return {...data,results:data.results.filter((x:any)=>x.dish?.dish_id===id)}},lang);
   if(closed)return {text:history+'\n\n'+closed,actions:['home']};
   if(result.suggestions?.length)return {...result,text:history+'\n\n'+local(lang,['From your delivered orders: this favorite is available and matches your current preferences. Nothing has been added.','आपके डिलीवर हुए ऑर्डर से पसंदीदा व्यंजन अभी उपलब्ध है और आपकी वर्तमान पसंद के अनुरूप है। कार्ट में कुछ नहीं जोड़ा गया।','ನಿಮ್ಮ ವಿತರಿಸಿದ ಆರ್ಡರ್‌ಗಳ ನೆಚ್ಚಿನ ತಿನಿಸು ಈಗ ಲಭ್ಯವಿದೆ ಮತ್ತು ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಆದ್ಯತೆಗಳಿಗೆ ಹೊಂದುತ್ತದೆ. ಕಾರ್ಟ್‌ಗೆ ಏನೂ ಸೇರಿಸಿಲ್ಲ.','Aapke past delivered orders ki pasandida dish aaj available hai aur preferences se match karti hai. Cart mein kuch add nahi hua.'])+'\n\n'+result.text};}
  if(searchFailed)return {text:history+local(lang,['I could not verify current availability. Please try again.','मौजूदा उपलब्धता की पुष्टि नहीं हो सकी। फिर कोशिश करें।','ಪ್ರಸ್ತುತ ಲಭ್ಯತೆಯನ್ನು ಪರಿಶೀಲಿಸಲಾಗಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.','Abhi availability verify nahi ho payi. Dobara try karein.']),verifiedFallback:true,actions:['home']};
  return {text:history+local(lang,['Your previous favorites are not currently available within your saved preferences. Would you like a new suggestion?','आपकी पसंद के पुराने व्यंजन अभी उपलब्ध नहीं हैं। क्या नया सुझाव चाहेंगे?','ನಿಮ್ಮ ಹಿಂದಿನ ನೆಚ್ಚಿನ ತಿನಿಸುಗಳು ಈಗ ನಿಮ್ಮ ಆದ್ಯತೆಗಳಿಗೆ ತಕ್ಕಂತೆ ಲಭ್ಯವಿಲ್ಲ. ಹೊಸ ಸಲಹೆ ಬೇಕೇ?','Aapke purane favorites abhi saved preferences ke andar available nahi hain. Kya naya suggestion chahiye?']),actions:['home']};
 }
 // Affordability uses actual delivered price; mild is an exact catalogue
 // label. Do not infer taste, nutrition, or portion size from dish names.
 if(intent==='value'||intent==='mild'){
  const value=intent==='value';
  const result=await runDiscovery('Find food',call,lang,{
   limit:30,...(value?{sort_by:'price',sort_direction:'asc'}:{spice_level:'mild'}),
  });
  const note=value
   ?local(lang,['Here are lower-cost options by delivered price. Taste and portion value are not verified by the catalogue.','डिलीवरी सहित कम कीमत वाले विकल्प ये हैं। स्वाद और हिस्से के मूल्य की पुष्टि कैटलॉग नहीं करता।','ವಿತರಣೆ ಸೇರಿದ ಕಡಿಮೆ ಬೆಲೆಯ ಆಯ್ಕೆಗಳು ಇಲ್ಲಿವೆ. ರುಚಿ ಮತ್ತು ಭಾಗದ ಮೌಲ್ಯವನ್ನು ಕ್ಯಾಟಲಾಗ್ ದೃಢಪಡಿಸುವುದಿಲ್ಲ.','Delivery ke saath kam price wale options. Taste aur portion value catalogue verify nahi karta.'])
   :local(lang,['These dishes are labelled mild. The catalogue does not verify how filling a portion is.','इन व्यंजनों का मसाला स्तर हल्का है। एक हिस्सा कितना पेट भरेगा, यह कैटलॉग सत्यापित नहीं करता।','ಇವು ಸೌಮ್ಯ ಖಾರದ ತಿನಿಸುಗಳು. ಒಂದು ಭಾಗ ಎಷ್ಟು ಹೊಟ್ಟೆ ತುಂಬಿಸುತ್ತದೆ ಎಂಬುದನ್ನು ಕ್ಯಾಟಲಾಗ್ ದೃಢಪಡಿಸುವುದಿಲ್ಲ.','Ye dishes mild listed hain. Ek portion kitna filling hai, catalogue verify nahi karta.']);
  return {...result,text:(result.suggestions?.length?note+'\n\n':'')+result.text,verifiedFallback:true};
 }
 const w=weather?await cityWeather(user.city):null,period=mealPeriod(catalogueNow()),pattern=contextPattern(period,w);
 const recent=surprise?await db.order.findMany({where:{userId:user.id,status:'DELIVERED'},orderBy:{createdAt:'desc'},take:10,include:{items:true}}):[];
 const pastNames=new Set(recent.flatMap(order=>order.items.map(item=>item.name.toLowerCase().replace(/\s*\((regular|large|combo|special)\)$/i,''))));
 let matched=false;const result=await runDiscovery('Find food',async(n,a)=>{const data=await call(n,{...a,limit:30});if(!Array.isArray(data?.results))return data;const rows=data.results,preferred=rows.filter((x:any)=>pattern.test(x.dish?.name??''));matched=preferred.length>0;return {...data,results:surprise?[...(matched?preferred:rows)].sort((a,b)=>Number(pattern.test(b.dish?.name??''))-Number(pattern.test(a.dish?.name??''))||Number(pastNames.has((a.dish?.name??'').toLowerCase().replace(/\s*\((regular|large|combo|special)\)$/i,'')))-Number(pastNames.has((b.dish?.name??'').toLowerCase().replace(/\s*\((regular|large|combo|special)\)$/i,'')))):matched?preferred:rows}},lang);
 const context=weather?(w?local(lang,[`Open-Meteo city weather estimate: ${w.temp}°C (${w.rain?'precipitation':'no precipitation'}). `,`Open-Meteo शहर का मौसम अनुमान: ${w.temp}°C (${w.rain?'वर्षा':'वर्षा नहीं'})। `,`Open-Meteo ನಗರದ ಹವಾಮಾನ ಅಂದಾಜು: ${w.temp}°C (${w.rain?'ಮಳೆ':'ಮಳೆ ಇಲ್ಲ'}). `,`Open-Meteo city weather estimate: ${w.temp}°C (${w.rain?'baarish':'baarish nahi'}). `]):local(lang,['Live weather unavailable; using local time instead. ','लाइव मौसम उपलब्ध नहीं है; स्थानीय समय के आधार पर सुझाव हैं। ','ನೇರ ಹವಾಮಾನ ಲಭ್ಯವಿಲ್ಲ; ಸ್ಥಳೀಯ ಸಮಯವನ್ನು ಬಳಸುತ್ತಿದ್ದೇನೆ. ','Live weather abhi available nahi hai; local time ke hisaab se suggestions hain. '])):'';
 const p=periods[period]??periods.dinner;
 const theme=matched?local(lang,[`Suggested for ${p[0]} (India time). `,`भारत के समय के अनुसार ${p[1]} का सुझाव। `,`ಭಾರತೀಯ ಸಮಯದ ಪ್ರಕಾರ ${p[2]}ದ ಸಲಹೆ. `,`India time ke hisaab se ${p[0]} ka suggestion. `]):local(lang,['No matching themed dish; here are available alternatives. ','इस समय के लिए खास व्यंजन नहीं मिला; ये उपलब्ध विकल्प हैं। ','ಈ ಸಮಯಕ್ಕೆ ವಿಶೇಷ ತಿನಿಸು ಸಿಗಲಿಲ್ಲ; ಇವು ಲಭ್ಯ ಆಯ್ಕೆಗಳು. ','Is time ke liye khaas dish nahi mili; ye available alternatives hain. ']);
 // Keep no-result messages accurate; do not claim alternatives when none exist.
 return {...result,text:context+(result.suggestions?.length?theme:'')+local(lang,['Nothing has been added.','कार्ट में कुछ नहीं जोड़ा गया।','ಕಾರ್ಟ್‌ಗೆ ಏನೂ ಸೇರಿಸಿಲ್ಲ.','Cart mein kuch add nahi hua.'])+'\n\n'+result.text};
}
