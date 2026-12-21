import type {GenieLanguage} from '../../../packages/guide/languages';

// Only render a closure explanation when the commerce tool has verified it.
export function closureText(data:unknown,lang:GenieLanguage):string|null{
 const v=(data as {availability?:{reason?:string;next_opening_ist?:string}}|null)?.availability;
 if(v?.reason!=='city_closed'||!v.next_opening_ist||!/^\d{2}:\d{2}$/.test(v.next_opening_ist))return null;
 const time=v.next_opening_ist+' IST';
 const copy=[
  `Ordering is currently unavailable: all active Twiggy restaurants in your saved city are closed. The next scheduled opening is ${time}. You can browse menus on Home now, but cannot add unavailable dishes or place orders until they reopen. Nothing has been added.`,
  `अभी ऑर्डर उपलब्ध नहीं है: आपके शहर के सभी सक्रिय Twiggy रेस्तरां बंद हैं। अगला निर्धारित खुलने का समय ${time} है। Home पर मेनू देख सकते हैं, लेकिन खुलने से पहले भोजन जोड़ या ऑर्डर नहीं कर सकते। कार्ट में कुछ नहीं जोड़ा गया।`,
  `ಈಗ ಆರ್ಡರ್ ಲಭ್ಯವಿಲ್ಲ: ನಿಮ್ಮ ನಗರದ ಎಲ್ಲಾ ಸಕ್ರಿಯ Twiggy ರೆಸ್ಟೋರೆಂಟ್‌ಗಳು ಮುಚ್ಚಿವೆ. ಮುಂದಿನ ನಿಗದಿತ ತೆರೆಯುವ ಸಮಯ ${time}. Home ನಲ್ಲಿ ಮೆನು ನೋಡಬಹುದು, ಆದರೆ ತೆರೆಯುವ ಮೊದಲು ಆಹಾರ ಸೇರಿಸಲು ಅಥವಾ ಆರ್ಡರ್ ಮಾಡಲು ಸಾಧ್ಯವಿಲ್ಲ. ಕಾರ್ಟ್‌ಗೆ ಏನೂ ಸೇರಿಸಿಲ್ಲ.`,
  `Abhi ordering available nahi hai: aapke city ke sabhi active Twiggy restaurants band hain. Agla scheduled opening ${time} hai. Home par menu dekh sakte hain; khulne se pehle add ya order nahi kar sakte. Cart mein kuch add nahi hua.`];
 return copy[lang==='hi'?1:lang==='kn'?2:lang==='hinglish'?3:0];
}
