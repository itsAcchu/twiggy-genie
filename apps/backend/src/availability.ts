import type {GenieLanguage} from '../../../packages/guide/languages';

export function wantsMenuPreview(message:string,justClosed:boolean){
 const text=message.toLowerCase().replace(/[’]/g,"'");
 const browse=/\b(?:browse|show|see|view|list|look at|look through)\b/.test(text);
 if(!browse||/\b(?:available now|open now|order now|add|buy|checkout|confirm|place (?:my |the |an )?order)\b/.test(text))return false;
 const explicitMenu=/\b(?:browse|(?:menu|catalogue|catalog) (?:only|for later)|(?:show|view|see|look at) (?:me )?(?:the |a )?(?:menu|catalogue|catalog))\b/.test(text);
 const planningLater=/\b(?:order(?:ing)? (?:after|later|when)|(?:for|until) later|after (?:they |restaurants )?(?:open|reopen)|(?:just|only) (?:look|browse))\b/.test(text);
 return explicitMenu||planningLater||justClosed&&/\b(?:menu|list|options|dishes)\b/.test(text);
}

export function asksOrderableNow(message:string){
 const text=message.trim().replace(/[.?!\s]+$/,'');
 return /^(?:any (?:available|orderable) (?:dishes|food|options)(?: (?:are )?there)?|(?:are there|do you have) any (?:available|orderable) (?:dishes|food|options)|what (?:is|can i order) (?:available )?now)$/i.test(text);
}

export function menuPreviewText(data:unknown,lang:GenieLanguage,hasOptions:boolean){
 const v=(data as {availability?:{reason?:string;next_opening_ist?:string}}|null)?.availability;
 const time=v?.reason==='city_closed'&&/^\d{2}:\d{2}$/.test(v.next_opening_ist??'')?v.next_opening_ist+' IST':null;
 const copy=hasOptions
  ?['Here are menu options you can browse for later.','बाद के लिए आप ये मेनू विकल्प देख सकते हैं।','ನಂತರಕ್ಕಾಗಿ ಈ ಮೆನು ಆಯ್ಕೆಗಳನ್ನು ನೋಡಬಹುದು.','Baad ke liye aap ye menu options dekh sakte hain.']
  :['I couldn’t find any menu options that match your current filters.','आपकी मौजूदा पसंद के मुताबिक कोई मेनू विकल्प नहीं मिला।','ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಆಯ್ಕೆಗಳಿಗೆ ಹೊಂದುವ ಮೆನು ತಿನಿಸು ಸಿಗಲಿಲ್ಲ.','Aapke current filters ke hisaab se koi menu option nahi mila.'];
 const opening=time?[' The next scheduled opening is '+time+'.',' ऑर्डर '+time+' से शुरू होंगे।',' ಆರ್ಡರ್ '+time+' ಗೆ ಮತ್ತೆ ಆರಂಭವಾಗುತ್ತದೆ.',' Ordering '+time+' par phir shuru hogi.']:['','','',''];
 const index=lang==='hi'?1:lang==='kn'?2:lang==='hinglish'?3:0;
 return copy[index]+opening[index];
}

// Only render a closure explanation when the commerce tool has verified it.
export function closureText(data:unknown,lang:GenieLanguage):string|null{
 const v=(data as {availability?:{reason?:string;next_opening_ist?:string}}|null)?.availability;
 if(v?.reason!=='city_closed'||!v.next_opening_ist||!/^\d{2}:\d{2}$/.test(v.next_opening_ist))return null;
 const time=v.next_opening_ist+' IST';
 const copy=[
  `Ordering is currently unavailable: all active Twiggy restaurants in your saved city are closed. The next scheduled opening is ${time}. Ask me to show the menu for later, or browse on Home. Ordering resumes when restaurants reopen.`,
  `अभी ऑर्डर उपलब्ध नहीं है: आपके शहर के सभी सक्रिय Twiggy रेस्तरां बंद हैं। अगला निर्धारित खुलने का समय ${time} है। Home पर मेनू देख सकते हैं, लेकिन खुलने से पहले भोजन जोड़ या ऑर्डर नहीं कर सकते। कार्ट में कुछ नहीं जोड़ा गया।`,
  `ಈಗ ಆರ್ಡರ್ ಲಭ್ಯವಿಲ್ಲ: ನಿಮ್ಮ ನಗರದ ಎಲ್ಲಾ ಸಕ್ರಿಯ Twiggy ರೆಸ್ಟೋರೆಂಟ್‌ಗಳು ಮುಚ್ಚಿವೆ. ಮುಂದಿನ ನಿಗದಿತ ತೆರೆಯುವ ಸಮಯ ${time}. Home ನಲ್ಲಿ ಮೆನು ನೋಡಬಹುದು, ಆದರೆ ತೆರೆಯುವ ಮೊದಲು ಆಹಾರ ಸೇರಿಸಲು ಅಥವಾ ಆರ್ಡರ್ ಮಾಡಲು ಸಾಧ್ಯವಿಲ್ಲ. ಕಾರ್ಟ್‌ಗೆ ಏನೂ ಸೇರಿಸಿಲ್ಲ.`,
  `Abhi ordering available nahi hai: aapke city ke sabhi active Twiggy restaurants band hain. Agla scheduled opening ${time} hai. Home par menu dekh sakte hain; khulne se pehle add ya order nahi kar sakte. Cart mein kuch add nahi hua.`];
 return copy[lang==='hi'?1:lang==='kn'?2:lang==='hinglish'?3:0];
}
