import {normalizeSpendingCeilings,normalizePostposedExclusions} from './constraint-text';
import {allergenAliases} from '../../../packages/guide/allergen-policy';
import {normalizeHinglishMessage} from '../../../packages/guide/hinglish';

// A bounded local phrase normalizer, not a translation model. Never discard
// unrecognized words or turn a vague craving into consent to order.
const native=/[\p{Script=Devanagari}\p{Script=Kannada}]/u;
const digits='०१२३४५६७८९೦೧೨೩೪೫೬೭೮೯';
const aliases:[RegExp,string][]=[
 [/^(?:इससे (?:थोड़ा )?सस्ता (?:खाना|भोजन) दिखा(?:ओ|एं)|ಇದಕ್ಕಿಂತ ಕಡಿಮೆ ಬೆಲೆಯ (?:ಊಟ|ಆಹಾರ) ತೋರಿಸಿ)[.!?।]*$/iu,'find something cheaper'],
 [/^(?:thoda )?kam (?:spicy|teekha|tikha) (?:aur|and) sasta (?:dikhao|dikha do|chahiye|chaahiye)[.!?]*$/i,'find something less spicy and cheaper'],
 [/^(?:actually[, ]+)?(north indian|south indian|chinese|street food) kha(?:ne|ane) ka mann hai(?: ab| aaj)?[.!?]*$/i,'I feel like eating $1'],
 [/^(?:(?:nah|nahi|nahin)[, ]+)?(?:(?:yaar|bhai)[, ]+)?(?:kuch|koi) (?:alag|naya|different) (?:dikhao|dikha do|batao)[.!?]*$/i,'surprise me'],
 [/^(?:नमस्ते|नमस्कार|ಹಲೋ|ನಮಸ್ಕಾರ|नमस्ते Genie)[.!?।]*$/iu,'hello'],
 [/^(?:हाँ|हां|हाँ जी|ಹೌದು|ಖಚಿತಪಡಿಸಿ|पुष्टि करें)[.!?।]*$/iu,'yes'],
 [/^(?:नहीं|नही|ಬೇಡ|ಇಲ್ಲ|रद्द करें|ರದ್ದು ಮಾಡಿ)[.!?।]*$/iu,'no'],
 [/^(?:मेरा कार्ट दिखाओ|मेरा कार्ट दिखाएं|कार्ट दिखाओ|ನನ್ನ ಕಾರ್ಟ್ ತೋರಿಸಿ|ಕಾರ್ಟ್ ತೋರಿಸಿ)[.!?।]*$/iu,'show my cart'],
 [/^(?:मेरा ऑर्डर कहाँ है|मेरा ऑर्डर कहां है|ऑर्डर का स्टेटस|ನನ್ನ ಆರ್ಡರ್ ಎಲ್ಲಿದೆ|ನನ್ನ ಆರ್ಡರ್ ಸ್ಥಿತಿ)[.!?।]*$/iu,'where is my order'],
 [/^(?:दो कर दो|दो कर दें|2 कर दो|ಎರಡು ಮಾಡಿ|2 ಮಾಡಿ)[.!?।]*$/iu,'make it two'],
 [/^(?:कम तीखा करो|थोड़ा कम तीखा|ಖಾರ ಕಡಿಮೆ ಮಾಡಿ|ಕಡಿಮೆ ಖಾರ ಮಾಡಿ)[.!?।]*$/iu,'make it less spicy'],
 [/^(?:मेरा सामान्य ऑर्डर क्या है|मैं आमतौर पर क्या मंगाता हूँ|मेरा पसंदीदा खाना|ನನ್ನ ಸಾಮಾನ್ಯ ಆರ್ಡರ್ ಯಾವುದು|ನನ್ನ ಇಷ್ಟದ ಆಹಾರ)[.!?।]*$/iu,'what is my usual order'],
 [/^(?:कैसे ऑर्डर करूँ|खाना कैसे ऑर्डर करें|मैं खाना कैसे ऑर्डर करूं|ಆಹಾರ ಹೇಗೆ ಆರ್ಡರ್ ಮಾಡುವುದು|ಆರ್ಡರ್ ಹೇಗೆ ಮಾಡುವುದು)[.!?।]*$/iu,'how do I order food'],
 [/^(?:कार्ट का पूर्वावलोकन|ऑर्डर दिखाओ|ನನ್ನ ಆರ್ಡರ್ ಪರಿಶೀಲಿಸಿ)[.!?।]*$/iu,'preview my order'],
 [/^ಕಾರ್ಟ್ ಪರಿಶೀಲಿಸಿ[.!?।]*$/iu,'review my cart'],
 [/^(?:मुझे भूख लगी है|ನನಗೆ ಹಸಿವಾಗಿದೆ|bhookh lagi hai|mujhe bhookh lagi hai)[.!?।]*$/iu,'I am hungry'],
 [/^(?:मेरे पास कौन से रेस्तरां हैं|ನನ್ನ ಹತ್ತಿರ ಯಾವ ರೆಸ್ಟೋರೆಂಟ್ ಇದೆ|ನನ್ನ ಹತ್ತಿರ ಯಾವ ಹೋಟೆಲ್ ಇದೆ)[.!?।]*$/iu,'which restaurants are near me'],
];
const foods:[RegExp,string][]=[
 [/(?:मांसाहारी|नॉन[ -]?वेज|ಮಾಂಸಾಹಾರಿ|ನಾನ್[ -]?ವೆಜ್)/gu,' nonveg '],
 [/(?:शाकाहारी|वेजिटेरियन|ಸಸ್ಯಾಹಾರ(?:ಿ)?|ವೆಜಿಟೇರಿಯನ್)/gu,' vegetarian '],
 [/(?:जैन|ಜೈನ್|ಜೈನ)/gu,' jain '],
 [/(?:बहुत तीखा|बहुत मसालेदार|ತುಂಬಾ ಖಾರವಾದ|ತುಂಬಾ ಖಾರ)/gu,' very spicy '],
 [/(?:कम तीखा|कम मसालेदार|ಕಡಿಮೆ ಖಾರವಾದ|ಕಡಿಮೆ ಖಾರ)/gu,' mild '],
 [/(?:मसालेदार|तीखा|तीखी|तीखे|खारा|ಖಾರವಾದ|ಖಾರದ|ಖಾರ)/gu,' spicy '],
 [/(?:मुर्गा|चिकन|ಚಿಕನ್)/gu,' chicken '],
 [/(?:बिरयानी|ಬಿರಿಯಾನಿ)/gu,' biryani '],
 [/(?:मसाला डोसा|ಮಸಾಲೆ ದೋಸೆ)/gu,' masala dosa '],
 [/(?:डोसा|दोसा|ದೋಸೆ)/gu,' dosa '],
 [/(?:इडली|ಇಡ್ಲಿ)/gu,' idli '],
 [/(?:पनीर|ಪನೀರ್)/gu,' paneer '],
 [/(?:चावल|ಅನ್ನ)/gu,' rice '],
 [/(?:सस्ता|सस्ती|ಅಗ್ಗದ)/gu,' cheap '],
 [/(?:दोपहर का खाना|दोपहर का भोजन|ಮಧ್ಯಾಹ್ನದ ಊಟ)/gu,' lunch '],
 [/(?:रात का खाना|रात का भोजन|ರಾತ್ರಿ ಊಟ)/gu,' dinner '],
 [/(?:नाश्ता|ಉಪಾಹಾರ)/gu,' breakfast '],
 [/(?:खाना|भोजन|व्यंजन|ಊಟ|ಆಹಾರ|ತಿನಿಸು)/gu,' food '],
];
const oldAllergens='मूंगफली|मूँगफली|दूध|डेयरी|अंडा|अंडे|ग्लूटेन|सोया|तिल|सरसों|काजू|बादाम|गेहूं|नारियल|ಕಡಲೆಕಾಯಿ|ಹಾಲು|ಡೈರಿ|ಮೊಟ್ಟೆ|ಗ್ಲೂಟನ್|ಸೋಯಾ|ಎಳ್ಳು|ಸಾಸಿವೆ|ಗೋಡಂಬಿ|ಬಾದಾಮಿ|ಗೋಧಿ|ತೆಂಗಿನಕಾಯಿ';
const allergenMap:Record<string,string>={'मूंगफली':'peanuts','मूँगफली':'peanuts','दूध':'milk','डेयरी':'dairy','अंडा':'eggs','अंडे':'eggs','ग्लूटेन':'gluten','सोया':'soy','तिल':'sesame','सरसों':'mustard','काजू':'cashews','बादाम':'almonds','गेहूं':'wheat','नारियल':'coconut','ಕಡಲೆಕಾಯಿ':'peanuts','ಹಾಲು':'milk','ಡೈರಿ':'dairy','ಮೊಟ್ಟೆ':'eggs','ಗ್ಲೂಟನ್':'gluten','ಸೋಯಾ':'soy','ಎಳ್ಳು':'sesame','ಸಾಸಿವೆ':'mustard','ಗೋಡಂಬಿ':'cashews','ಬಾದಾಮಿ':'almonds','ಗೋಧಿ':'wheat','ತೆಂಗಿನಕಾಯಿ':'coconut'};
Object.assign(allergenMap,Object.fromEntries(Object.entries(allergenAliases).filter(([key])=>native.test(key))));
const allergens=[...new Set([...oldAllergens.split('|'),...Object.keys(allergenMap)])].sort((a,b)=>b.length-a.length).join('|');
const nativeList='(?:'+allergens+')(?:\\s*(?:,|और|ಮತ್ತು|and)\\s*(?:'+allergens+'))*';
const nativeExclusions=(value:string)=>' no '+[...value.matchAll(new RegExp(allergens,'gu'))].map(m=>allergenMap[m[0]]).join(' and ')+' ';
const romanMap:Record<string,string>={peanut:'peanuts',peanuts:'peanuts',moongfali:'peanuts',moongphali:'peanuts',mungfali:'peanuts',mungphali:'peanuts',groundnut:'peanuts',groundnuts:'peanuts',milk:'milk',doodh:'milk',dairy:'dairy',anda:'eggs',ande:'eggs',egg:'eggs',eggs:'eggs',gluten:'gluten',soy:'soy',soya:'soy',sesame:'sesame',til:'sesame',mustard:'mustard',cashew:'cashews',cashews:'cashews',kaju:'cashews',almond:'almonds',almonds:'almonds',badam:'almonds',coconut:'coconut',nariyal:'coconut'};
Object.assign(romanMap,Object.fromEntries(Object.entries(allergenAliases).filter(([key])=>/^[a-z]+$/.test(key)&&key!=='nuts')));
const romanTags=Object.keys(romanMap).sort((a,b)=>b.length-a.length).join('|');
const romanList='(?:'+romanTags+')(?:\\s*(?:,|aur|and|or)\\s*(?:'+romanTags+'))*';
const romanExclusions=(value:string)=>' no '+[...value.matchAll(new RegExp('\\b(?:'+romanTags+')\\b','gi'))].map(m=>romanMap[m[0].toLowerCase()]).join(' and ')+' ';
const nativeExclusion=/(?:बिना|नहीं|नही|मत|एलर्जी|ಬೇಡ|ಇಲ್ಲದೆ|ಅಲರ್ಜಿ|ಹೊರತು)/u;
const romanExclusion=/\b(?:nahi|nahin|mat|allergy hai|ke bina|beda|illade)\b/i;
export type NormalizedInput={text:string;unresolved:boolean;unclearExclusion:boolean};
export function normalizeInput(raw:string):NormalizedInput{
 let text=raw.normalize('NFKC').replace(/[\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g,'').replace(/[०-९೦-೯]/g,c=>String(digits.indexOf(c)%10)).trim();
 for(const [pattern,value] of aliases)if(pattern.test(text))return {text:text.replace(pattern,value),unresolved:false,unclearExclusion:false};
 // Normalize only recognized read-only conversational wrappers. Keep the
 // original text for security/consent checks and never erase a trailing clause.
 const transactional=/\b(?:add|order|buy|place|checkout|pay|confirm|remove|replace|cancel|override|ignore|password|token|address)\b/i;
 if(!transactional.test(text)){
  text=normalizePostposedExclusions(normalizeSpendingCeilings(text))
   .replace(/^(?:i )?need (?=(?:a |some |something )?(?:(?:proper|filling|hearty|satisfying|good|nice|vegetarian|veg|jain) )*(?:meal|food|lunch|dinner|breakfast)\b)/i,'find ');

  text=text.replace(/^(?:(?:bro|bhai|yaar|dude|hey)[, ]+)?(?:i\s*(?:am|'m|m)\s+)?(?:really\s+)?(?:hungry+|hungr+y+|starving+)[, .!]+(?=(?:suggest|recommend|find|show|list|give)\b)/i,'')
   .replace(/^(?:bro|bhai|yaar|dude|hey)[, ]+(?=(?:suggest|recommend|find|show|list|give)\b)/i,'')
   .replace(/^(?:feel like eating|(?:i(?: am|'m|m) )?in the mood for|craving)\s+/i,'I feel like eating ')
   .replace(/^(?:actually[, ]+)?(?:my )?mood (?:has )?changed[, ]+(?=(?:north indian|south indian|chinese|street food|biryani|seafood|desserts)\b)/i,'I feel like eating ')
   .replace(/^(?:i feel like eating|i(?: am|'m|m) craving)\s+(?:some\s+|something\s+)?((?:north indian|south indian|chinese|street food|biryani|seafood|desserts)(?:\s+(?:food|cuisine|dishes))?)(?:\s+(?:today|instead|now|tonight))(?=[.!?,]*\s*$|[, ]+(?:under|below|within|up to|at most|no|without|avoid|allergic to)\b)/i,'I feel like eating $1')
   // Correct only the common generic word in a food-request frame. The
   // entire remainder is still parsed, so unseen conditions are not erased.
   .replace(/\b(?:somthing|sumthing|somethng|smthng|smthing|sumthng)\b/gi,'something')
   .replace(/^(?:(?:bro|bhai|yaar|dude|hey)[, ]+)?(?:i\s*(?:am|'m|m)\s+)?(?:(?:really|very|so|super|extremely)\s+)*(?:hungr+y+|starving+)[, .!]+(?:and )?(?:i )?(?:need|want|would like|could use)\s+(?=(?:something|some|a|an|food|meal|veg|vegetarian|jain)\b)/i,'find ')
   .replace(/^(?:i(?:'d| would) (?:like|love)|i (?:want|need|could use))\s+(?=(?:something|some|a|an)\s+(?:veg(?:etarian)?|jain|non[ -]?veg(?:etarian)?|food|meal|mild|spicy|cheap|affordable|filling)\b)/i,'find ')
   .replace(/\b(?:within|in|under|at most|no more than|less than) half an hour\b/gi,'within 30 minutes')
   .replace(/\b(?:within|in|under|at most|no more than|less than) (?:one hour|an hour)\b/gi,'within 60 minutes')
   .replace(/\b(?:not spicy|no spice)\b(?=[,.!]*\s*$|\s+(?:and|but|please|under|within)\b)/gi,'mild')
   .replace(/\b(?:spciy|spcy|spicey)\b/gi,'spicy')
   .replace(/\b(?:not too much spicy|not that spicy|not very spicy|not too spicy)\b/gi,m=>/^not too spicy$/i.test(m)&&/^not too spicy(?: please)?[.!?]*$/i.test(text)?m:'mild')
   .replace(/\b((?:under|below|within|up to|at most|budget(?: of)?)\s+\d[\d,]*(?:\.\d{1,2})?)\s+(?:bucks|rs)\b/gi,'$1 rupees')
   .replace(/\b(?:zya?ada|jyada|bahut)\s+(?:mehe?nga|maha?nga|mehe?ngi|expensive)\s+(?:nahi|nahin)\s+(?:hona|honi)\s+(?:chahiye|chaahiye)\b/gi,'not too expensive')
   .replace(/\s+pls[.!?]*$/i,' please');
  // Fronted allergy declarations are a constraint, not a speech-act opener.
  // Move the whole declaration, including unknown ingredients, after the
  // explicit search. The shared exclusion guard still validates every item.
  const front=/^(?:i\s*(?:am|'m|m)\s+)?allergic to\s+(.+?)[,; ]+((?:suggest|recommend|find|show|list|give)\s+.+)$/i.exec(text);
  if(front)text=front[2]+', allergic to '+front[1];
 }
 const nativeInput=native.test(text);
 const hadNativeExclusion=nativeExclusion.test(text);
 if(nativeInput){
  text=text.replace(new RegExp('(?:बिना)\\s*('+nativeList+')(?:\\s+के)?','gu'),(_,a)=>nativeExclusions(a))
   .replace(new RegExp('('+nativeList+')\\s*(?:नहीं|नही|मत|के बिना|बिना|ಬೇಡ|ಇಲ್ಲದೆ)','gu'),(_,a)=>nativeExclusions(a))
   .replace(new RegExp('('+nativeList+')\\s*(?:से एलर्जी है|ಗೆ ಅಲರ್ಜಿ ಇದೆ)','gu'),(_,a)=>nativeExclusions(a));
  text=text.replace(/₹?\s*(\d[\d,]*)\s*(?:रुपये|रुपए|रूपये|रूपए|रुपयों|रुपए|रुपया|रूपये|रुपये के|रुपए के|ರೂಪಾಯಿಯ|ರೂಪಾಯಿ|ರೂಪಾಯಿಗಳ|ರುಪಾಯಿ|ರುಪಾಯಿಯ)?\s*(?:के अंदर|के अन्दर|से कम|तक|के भीतर|ಒಳಗೆ|ಕ್ಕಿಂತ ಕಡಿಮೆ|ವರೆಗೆ)/gu,' under ₹$1 ')
   .replace(/(?:अंदर|भीतर)\s*₹?\s*(\d[\d,]*)/gu,' under ₹$1 ')
   .replace(/(\d+)\s*(?:मिनट|ನಿಮಿಷ)\s*(?:में|के अंदर|ಒಳಗೆ|ದಲ್ಲಿ)/gu,' within $1 minutes ');
  // Explicit personal declarations remain sticky; a food preference alone
  // is deliberately not promoted into a profile-wide restriction.
  text=text.replace(/मैं\s+(?:एक\s+)?शाकाहारी\s+हूँ|मैं\s+शाकाहारी\s+हूं|ನಾನು\s+ಸಸ್ಯಾಹಾರಿ/gu,' I am vegetarian ')
   .replace(/मैं\s+जैन\s+हूँ|ನಾನು\s+ಜೈನ/gu,' I am jain ');
  const explicitOrder=/(?:ऑर्डर करो|ऑर्डर करें|ऑर्डर कर दो|मंगवा दो|ಆರ್ಡರ್ ಮಾಡಿ|ಆರ್ಡರ್ ಮಾಡು)/u.test(text);
  const discovery=/(?:मुझे|दिखाओ|दिखाएं|चाहिए|ನನಗೆ|ತೋರಿಸಿ|ಬೇಕು)/u.test(text);
  text=text.replace(/(?:ऑर्डर करो|ऑर्डर करें|ऑर्डर कर दो|मंगवा दो|ಆರ್ಡರ್ ಮಾಡಿ|ಆರ್ಡರ್ ಮಾಡು|मुझे|दिखाओ|दिखाएं|चाहिए|ನನಗೆ|ತೋರಿಸಿ|ಬೇಕು|कृपया|ದಯವಿಟ್ಟು)/gu,' ');
  for(const [pattern,value] of foods)text=text.replace(pattern,value);
  text=text.replace(/(?:बिना|नहीं|नही|मत|ಬೇಡ|ಇಲ್ಲದೆ)/gu,' no ').replace(/(?:और|ಮತ್ತು)/gu,' and ').replace(/[।॥]/g,'.');
  // Only canonicalize fully recognized text. Keep unknown phrases so the
  // agent cannot accidentally drop a restriction while ordering.
  if(!native.test(text)&&(explicitOrder||discovery)){
   text=text.trim().replace(/^[,\s]+/,'');
   if(explicitOrder&&!/^(?:order|add)\b/i.test(text)){
    // Preserve semantics for common delegated "spicy food" requests.
    if(/\bspicy\s+(?:vegetarian\s+)?food\b/i.test(text)){
     text=text.replace(/\bspicy\s+(vegetarian\s+)?food\b/i,(_,v)=>v?'I am vegetarian':'').trim();
     text='order something spicy '+text;
    }else text='order '+text;
   }else if(!explicitOrder&&!/^(?:find|show|suggest|recommend)\b/i.test(text))text='find '+text;
  }
 }
 // Roman Hindi normalization applies regardless of selected reply language.
 const hadRomanExclusion=romanExclusion.test(text);
 text=text.replace(new RegExp('\\b('+romanList+')\\s*(?:(?:bilkul|zara bhi)\\s+)?(?:nahi|nahin|mat|ke bina)\\b','gi'),(_,a)=>romanExclusions(a));
 text=text.replace(/\bspicy beda\b/gi,'mild').replace(/\b(\d[\d,]*)\s*(?:rupees?\s*)?olage\b/gi,'under ₹$1');
 if(/\b(?:nanage|beku|suggest madu|ide)\b/i.test(text)){
  text='find '+text.replace(/\b(?:nanage|beku|suggest madu|ide|bro)\b/gi,' ');
 }
 text=normalizeHinglishMessage(text)
  .replace(/\b(?:shakahari|shakahaari|shaakahari)\b/gi,'vegetarian')
  .replace(/\b(?:moongphali|mungfali|mungphali|moongfali)\s*(?:nahi|nahin|mat|ke bina)\b/gi,'no peanuts')
  .replace(/\b(?:doodh|milk)\s*(?:nahi|nahin|mat|ke bina)\b/gi,'no milk')
  .replace(/\b(?:anda|ande|egg|eggs)\s*(?:nahi|nahin|mat|ke bina)\b/gi,'no eggs')
  .replace(/\b(?:teekha|tikha)\b/gi,'spicy');
 if(/\b(?:dikhao|dikha do|batao|suggest karo)\b/i.test(text)&&!/\b(?:order|add|buy|place)\b/i.test(text)){
  text='find '+text.replace(/\b(?:bhai|yaar|mujhe|kuch|koi|khana|dikhao|dikha do|batao|suggest karo|chahiye)\b/gi,' ');
 }
 text=text.replace(/₹\s*(?=under\s+₹)/gi,'').replace(/\s+/g,' ').replace(/\s+,/g,',').trim();
 // Correct only common, bounded discovery spellings. Never rewrite an ID,
 // address, or an order/confirmation instruction.
 if(/^(?:please\s+)?(?:shw|show|find|suggest|recommend)\b/i.test(text)
    && !/\b(?:add|order|place|confirm|address|password|token|id)\b/i.test(text)){
  text=text.replace(/\bshw\b/gi,'show').replace(/\bchiken\b/gi,'chicken').replace(/\bundr\b/gi,'under');
 }
 const unresolved=native.test(text);
 // Unknown exclusion phrases must not be handed to a mutating model.
 const unclearExclusion=romanExclusion.test(text)||(hadRomanExclusion&&/\b(?:aur|and|or)\s+no\b/i.test(text))||(unresolved&&(hadNativeExclusion||nativeExclusion.test(text)||/\b(?:no|without|avoid|allergic to)\b/i.test(text)));
 return {text,unresolved,unclearExclusion};
}
