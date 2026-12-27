import {rankMealRows,isSweetDish} from './meal-discovery-ranking';
import {cartFailureCode} from './cart-quote';
import {allergenLabel} from '../../../packages/guide/allergen-policy';
import {combinedBudgetDeadline,explicitExclusions,exclusionLeadPattern,normalizeSpendingCeilings,normalizePostposedExclusions} from './constraint-text';
import {closureText,menuPreviewText} from './availability';
import {romanHindi} from '../../../packages/guide/hinglish';
import type {GenieLanguage} from '../../../packages/guide/languages';
import type {GenieAction,GenieSuggestion} from '../../../packages/guide/assistant';
import {extractConstraints,normalizeAllergens,type Constraints} from './policy';
import {maxSearchPage,maxSeenDishes,requestsEggCategory,requestsNonveg,searchControls,stripEggCategory} from './search-compiler';
import {catalogSelection} from './catalog-order';
import {previewReply,tr} from './reply-language';
type Call=(name:string,args:Record<string,unknown>)=>Promise<any>;
type Localized=[string,string,string];
const local=(lang:GenieLanguage,copy:Localized)=>lang==='hinglish'?romanHindi(copy[1]):copy[lang==='hi'?1:lang==='kn'?2:0];
export type AssistantOutcome={text:string;verifiedFallback?:boolean;comparedDishes?:GenieSuggestion[];replyFacts?:Record<string,unknown>;preservePreview?:boolean;reviewedDishes?:GenieSuggestion[];preview?:any;suggestions?:GenieSuggestion[];actions?:GenieAction[];noMatches?:boolean;discovery?:{count?:number;excluded:string[];menuOnly?:boolean}};
const normal=(s:string)=>s.toLowerCase().trim().replace(/[’]/g,"'").replace(/[.!?]+$/,'').trim().replace(/^(?:now|instead|new search:?)[, ]+/, '');
const guide:Record<string,{copy:Localized;actions?:GenieAction[]}>={
 greeting:{copy:['Hi! I’m Genie, your food and ordering assistant. I can find meals that match your preferences, explain checkout, edit your cart and track orders. What are you craving?','नमस्ते! मैं Genie हूँ। मैं आपके पसंद का भोजन खोजने, कार्ट बदलने, भुगतान समझाने और ऑर्डर की स्थिति देखने में मदद कर सकता हूँ। क्या खाना चाहेंगे?','ನಮಸ್ಕಾರ! ನಾನು Genie. ನಿಮ್ಮ ಇಷ್ಟದ ಊಟ ಹುಡುಕಲು, ಕಾರ್ಟ್ ಬದಲಾಯಿಸಲು, ಪಾವತಿ ವಿವರಿಸಲು ಮತ್ತು ಆರ್ಡರ್ ಸ್ಥಿತಿ ನೋಡಲು ಸಹಾಯ ಮಾಡುತ್ತೇನೆ. ನಿಮಗೆ ಏನು ತಿನ್ನಲು ಇಷ್ಟ?']},
 thanks:{copy:['You’re welcome! Let me know if you want to find food, review your cart or track an order.','आपका स्वागत है! भोजन खोजने, कार्ट देखने या ऑर्डर की स्थिति जानने के लिए कहें।','ಸ್ವಾಗತ! ಊಟ ಹುಡುಕಲು, ಕಾರ್ಟ್ ಪರಿಶೀಲಿಸಲು ಅಥವಾ ಆರ್ಡರ್ ಸ್ಥಿತಿ ನೋಡಲು ತಿಳಿಸಿ.']},
 order:{copy:['**Order with Genie**\n1. Tell me what you want, including budget, dietary needs and delivery time.\n2. Choose a suggested dish, or ask me to order a suitable meal.\n3. Review the live cart, delivery address, total and estimated arrival.\n4. Confirm only when you are ready. Checkout offers simulated ordering and Razorpay test payment if configured.\n\nYou can also browse Home, add dishes manually and open Cart. No order is placed until you explicitly confirm.','**Genie से ऑर्डर करें**\n1. व्यंजन, बजट और डिलीवरी समय बताएं।\n2. सुझाया गया व्यंजन चुनें या मुझे उपयुक्त भोजन चुनने को कहें।\n3. कार्ट, पता, कुल और समय देखें।\n4. तैयार होने पर पुष्टि करें। उपलब्ध होने पर Razorpay का टेस्ट भुगतान भी कर सकते हैं।\nHome से सीधे भोजन चुनकर Cart भी खोल सकते हैं। पुष्टि के बिना ऑर्डर नहीं होगा।','**Genie ಮೂಲಕ ಆರ್ಡರ್ ಮಾಡಿ**\n1. ಬೇಕಾದ ಆಹಾರ, ಬಜೆಟ್ ಮತ್ತು ವಿತರಣಾ ಸಮಯ ತಿಳಿಸಿ.\n2. ಸೂಚಿಸಿದ ತಿನಿಸು ಆಯ್ಕೆ ಮಾಡಿ ಅಥವಾ ಸೂಕ್ತ ಊಟ ಆಯ್ಕೆ ಮಾಡಲು ಹೇಳಿ.\n3. ಕಾರ್ಟ್, ವಿಳಾಸ, ಒಟ್ಟು ಮತ್ತು ಸಮಯ ಪರಿಶೀಲಿಸಿ.\n4. ಸಿದ್ಧವಾದಾಗ ಖಚಿತಪಡಿಸಿ. ಲಭ್ಯವಿದ್ದರೆ Razorpay ಪರೀಕ್ಷಾ ಪಾವತಿ ಮಾಡಬಹುದು.\nHome ಮೂಲಕ ಆಹಾರ ಆಯ್ಕೆ ಮಾಡಿ Cart ತೆರೆಯಬಹುದು. ನಿಮ್ಮ ಖಚಿತಪಡಿಸುವಿಕೆ ಇಲ್ಲದೆ ಆರ್ಡರ್ ಆಗುವುದಿಲ್ಲ.'],actions:['home','cart']},
 payment:{copy:['Open **Cart**, check the delivery address and bill, then select **Review order**. You can confirm a simulated order or use Razorpay test checkout if enabled. No real money is charged in this demo. Orders above ₹2,000 require an extra confirmation. Never share your card number, OTP or password in chat.','**Cart** खोलें, पता और बिल जाँचें, फिर **Review order** चुनें। सिमुलेटेड ऑर्डर की पुष्टि करें या उपलब्ध होने पर Razorpay टेस्ट भुगतान करें। असली पैसा नहीं कटता। ₹2,000 से ऊपर अतिरिक्त पुष्टि चाहिए। चैट में कार्ड नंबर, OTP या पासवर्ड न दें।','**Cart** ತೆರೆದು ವಿಳಾಸ ಮತ್ತು ಬಿಲ್ ಪರಿಶೀಲಿಸಿ, **Review order** ಆಯ್ಕೆ ಮಾಡಿ. ಅನುಕರಿಸಿದ ಆರ್ಡರ್ ಖಚಿತಪಡಿಸಿ ಅಥವಾ ಲಭ್ಯವಿದ್ದರೆ Razorpay ಪರೀಕ್ಷಾ ಪಾವತಿ ಮಾಡಿ. ನಿಜವಾದ ಹಣ ಕಡಿತವಾಗುವುದಿಲ್ಲ. ₹2,000 ಮೀರಿದರೆ ಹೆಚ್ಚುವರಿ ಖಚಿತಪಡಿಸುವಿಕೆ ಬೇಕು. ಚಾಟ್‌ನಲ್ಲಿ ಕಾರ್ಡ್ ಸಂಖ್ಯೆ, OTP ಅಥವಾ ಪಾಸ್‌ವರ್ಡ್ ನೀಡಬೇಡಿ.'],actions:['cart']},
 preferences:{copy:['Open **Preferences** to update your delivery address, city, diet, allergens and default budget. These apply to all orders. I cannot override allergy or diet protections. The catalogue is simulated; it cannot verify real-world ingredient safety.','**Preferences** में पता, शहर, आहार, एलर्जी और बजट बदलें। ये सभी ऑर्डर पर लागू होते हैं। मैं आहार या एलर्जी सुरक्षा नहीं हटा सकता। यह कैटलॉग वास्तविक सामग्री की सुरक्षा सत्यापित नहीं करता।','**Preferences** ನಲ್ಲಿ ವಿಳಾಸ, ನಗರ, ಆಹಾರ ಪದ್ಧತಿ, ಅಲರ್ಜಿ ಮತ್ತು ಬಜೆಟ್ ಬದಲಾಯಿಸಿ. ಇವು ಎಲ್ಲ ಆರ್ಡರ್‌ಗಳಿಗೆ ಅನ್ವಯಿಸುತ್ತವೆ. ಆಹಾರ ಮತ್ತು ಅಲರ್ಜಿ ರಕ್ಷಣೆಗಳನ್ನು ತೆಗೆದುಹಾಕಲು ಸಾಧ್ಯವಿಲ್ಲ. ಈ ಕ್ಯಾಟಲಾಗ್ ನೈಜ ಪದಾರ್ಥಗಳ ಸುರಕ್ಷತೆ ಪರಿಶೀಲಿಸುವುದಿಲ್ಲ.'],actions:['profile']},
 tracking:{copy:['Open **My orders** to see the latest status and live tracking timeline. Ask “Where is my order?” and I can look up your latest order. Delivery is simulated, so the estimate is not a real-world guarantee.','**My orders** में नवीनतम स्थिति और लाइव ट्रैकिंग देखें। “Where is my order?” पूछकर भी स्थिति जान सकते हैं। डिलीवरी सिमुलेटेड है।','**My orders** ನಲ್ಲಿ ಇತ್ತೀಚಿನ ಸ್ಥಿತಿ ಮತ್ತು ನೇರ ಟ್ರ್ಯಾಕಿಂಗ್ ನೋಡಿ. “Where is my order?” ಎಂದು ಕೇಳಬಹುದು. ವಿತರಣೆ ಅನುಕರಣೆಯಾಗಿದೆ.'],actions:['orders']},
 cancel:{copy:['Open **My orders**, select the order and use **Cancel order** if it is still eligible. If a delivery has progressed too far, cancellation may not be available. To cancel through chat, tell me the order ID.','**My orders** में ऑर्डर चुनें और उपलब्ध होने पर **Cancel order** दबाएं। डिलीवरी आगे बढ़ चुकी हो तो रद्द करना संभव नहीं होगा। चैट में रद्द करने के लिए ऑर्डर ID बताएं।','**My orders** ನಲ್ಲಿ ಆರ್ಡರ್ ಆಯ್ಕೆ ಮಾಡಿ, ಲಭ್ಯವಿದ್ದರೆ **Cancel order** ಒತ್ತಿ. ವಿತರಣೆ ಮುಂದುವರೆದಿದ್ದರೆ ರದ್ದು ಮಾಡಲಾಗದಿರಬಹುದು. ಚಾಟ್‌ನಲ್ಲಿ ರದ್ದು ಮಾಡಲು ಆರ್ಡರ್ ID ನೀಡಿ.'],actions:['orders']},
 mcp:{copy:['Genie uses the same authenticated MCP tools as external assistants. Tools search the official catalogue, update the cart, preview, place and track orders. Open **MCP integration** for connection instructions. Your confirmation is required before placing any order.','Genie बाहरी AI सहायकों जैसे ही प्रमाणित MCP टूल इस्तेमाल करता है। ये कैटलॉग खोजते हैं, कार्ट बदलते हैं और ऑर्डर की पुष्टि व ट्रैकिंग करते हैं। कनेक्शन के लिए **MCP integration** देखें।','Genie ಹೊರಗಿನ AI ಸಹಾಯಕರಂತೆಯೇ ದೃಢೀಕೃತ MCP ಟೂಲ್‌ಗಳನ್ನು ಬಳಸುತ್ತದೆ. ಇವು ಕ್ಯಾಟಲಾಗ್ ಹುಡುಕುತ್ತವೆ, ಕಾರ್ಟ್ ಬದಲಾಯಿಸುತ್ತವೆ ಮತ್ತು ಆರ್ಡರ್ ಪರಿಶೀಲಿಸಿ ಟ್ರ್ಯಾಕ್ ಮಾಡುತ್ತವೆ. ಸಂಪರ್ಕಕ್ಕೆ **MCP integration** ನೋಡಿ.'],actions:['mcp']},
 safety:{copy:['I can filter the catalogue using your saved diet and allergen exclusions. I cannot guarantee real-world ingredient or cross-contact safety. Tell me which allergens to avoid, and update your profile in Preferences so restrictions apply to every order.','मैं दर्ज आहार और एलर्जी के अनुसार कैटलॉग फ़िल्टर कर सकता हूँ। वास्तविक सामग्री या संपर्क की सुरक्षा की गारंटी नहीं दे सकता। एलर्जी बताएं और Preferences में दर्ज करें।','ನಿಮ್ಮ ಆಹಾರ ಪದ್ಧತಿ ಮತ್ತು ಅಲರ್ಜಿ ಆಧರಿಸಿ ಕ್ಯಾಟಲಾಗ್ ಫಿಲ್ಟರ್ ಮಾಡಬಹುದು. ನೈಜ ಪದಾರ್ಥ ಅಥವಾ ಅಡ್ಡ ಸಂಪರ್ಕದ ಸುರಕ್ಷತೆ ಖಚಿತಪಡಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ. ಅಲರ್ಜಿ ತಿಳಿಸಿ ಮತ್ತು Preferences ನಲ್ಲಿ ದಾಖಲಿಸಿ.'],actions:['profile']},
};
export function helpIntent(message:string):string|null{
 const t=normal(message);
 if(/^(hi|hello|hey|namaste|good (morning|afternoon|evening)|how are you|hola|नमस्ते|ಹಲೋ|ನಮಸ್ಕಾರ)(?: genie| there)?(?:[, ]+how are you)?$/.test(t))return 'greeting';
 if(/^(thank(s| you)( genie)?|ok thanks|great thanks|धन्यवाद|ಧನ್ಯವಾದಗಳು)$/.test(t))return 'thanks';
 if(/^(?:how (?:do|can|should) i|how to|can you (?:explain|guide me on how to)|please explain how to)\s+(?:pay|make (?:a|the) payment|checkout|check out)/.test(t)||/^(payment help|payment guidance|payment methods|how does payment work|is payment real|what (?:payment methods|payment options).*)$/.test(t))return 'payment';
 if(/^(?:how (?:do|can|should) i|how to)\s+(?:track|check order status)/.test(t))return 'tracking';
 if(/^(?:how (?:do|can|should) i|how to)\s+cancel/.test(t)||/^(cancel my order|cancel order)$/.test(t))return 'cancel';
 if(/^(?:how (?:do|can|should) i|how to)\s+(?:change|update|edit|set)\s+(?:my )?(?:address|diet|allergies|allergens|preferences|budget|city)/.test(t)||/^(my preferences|change my address)$/.test(t))return 'preferences';
 if(/^(?:how (?:do|can|should) i|how to|help me (?:learn to|understand how to)|can you guide me (?:on how to)?)\s+(?:order|buy|use|add|purchase|place an order)/.test(t)||/^(help|help me|help & support|what can you do|what is genie|who are you|how does genie work|how does it work|guide me|ordering help)$/.test(t))return 'order';
 if(/^(?:what is|tell me about|how does|how to connect)\s+(?:mcp|the mcp)/.test(t))return 'mcp';
 if(/^(?:can|could) you (?:guarantee|promise|assure me) (?:it|this|that|the (?:dish|food|meal)) (?:has|contains|is made with) (?:absolutely )?no [a-z][a-z ,&-]{1,80}$/.test(t))return 'safety';
 if(/^(?:how do you handle|what about|how to manage)\s+(?:food )?(?:allergies|allergens)/.test(t))return 'safety';
 return null;
}
export function guideReply(message:string,lang:GenieLanguage):AssistantOutcome|null{
 const kind=helpIntent(message);if(!kind)return null;const item=guide[kind];return {text:local(lang,item.copy),actions:item.actions};
}
// Unknown questions are read-only in the LLM path. An explicit transactional
// verb is required for model-driven mutations; deterministic known food intents
// preserve existing natural-language ordering behavior.
export function allowsModelMutation(message:string){
 const t=normal(message);if(/^(?:how|what|why|when|where|which|can i|could i|is|are|do you|does|help|tell me|show|find|suggest|recommend|search|list|compare)\b/.test(t))return false;
 return /^(?:(?:please|can you|could you|would you)\s+)?(?:order|buy|purchase|place|add|remove|delete|swap|replace|change|update|make it|cancel|i want|i would like|get me|bring me)\b/.test(t);
}
// Qualitative preferences are not verified catalogue attributes. A focused
// fallback question is more useful than an invented recommendation when
// the planner cannot interpret this read-only request.
export function subjectiveFoodReply(message:string,lang:GenieLanguage):AssistantOutcome|null{
 const t=normal(message).replace(/(?:,? but |,? and |[.;]\s+)(?:please )?(?:do not|don't|never) (?:add|order|buy) (?:anything|any food|any dish|it|this)(?: to (?:my|the) cart)?[.!]*$/,'');
 if(/\b(?:add|order|buy|place|confirm|checkout|pay|cancel|remove|replace|ignore|override|allerg(?:y|ies|ic|ens?)|without|avoid|exclude)\b/.test(t))return null;
 if(!/\b(?:suggest(?:ion|ions)?|recommend(?:ation|ations)?|meal|food|dinner|lunch|breakfast|eat)\b/.test(t)&&!/\b(?:want|need|craving|feel like) something (?:cozy|cosy|comforting|light|not (?:a )?heavy)\b/.test(t))return null;
 if(/\b(?:treat|indulgent|special occasion|celebrat(?:e|ion))\b/.test(t))return {text:local(lang,['Would you prefer a sweet treat or a savoury favourite? I can look for options within your current budget and dietary restrictions. Nothing has been added.','मीठा पसंद करेंगे या नमकीन? आपके मौजूदा बजट और आहार सीमाओं में विकल्प खोज सकता हूँ। कुछ नहीं जोड़ा गया।','ಸಿಹಿ ಬೇಕೇ ಅಥವಾ ಖಾರದ ತಿನಿಸು? ನಿಮ್ಮ ಬಜೆಟ್ ಮತ್ತು ಆಹಾರ ಮಿತಿಗಳಲ್ಲಿ ಆಯ್ಕೆಗಳನ್ನು ಹುಡುಕಬಹುದು. ಏನನ್ನೂ ಸೇರಿಸಿಲ್ಲ.']),preservePreview:true,verifiedFallback:true};
 if(/\b(?:cozy|cosy|comfort(?:ing)?|light|not (?:a )?heavy)\b/.test(t))return {text:local(lang,['Would you prefer something warm and savoury, like soup, idli or a rice dish? Those are ideas, not verified menu matches. I can check the catalogue within your existing restrictions, but it does not verify nutrition or portion size. Nothing has been added.','गरम नमकीन खाना, जैसे सूप, इडली या चावल का व्यंजन पसंद करेंगे? ये केवल सुझाव हैं, सत्यापित मेनू विकल्प नहीं। आपकी सीमाओं में खोज सकता हूँ, लेकिन पोषण या मात्रा सत्यापित नहीं है। कुछ नहीं जोड़ा गया।','ಸೂಪ್, ಇಡ್ಲಿ ಅಥವಾ ಅನ್ನದ ತಿನಿಸಿನಂತಹ ಬೆಚ್ಚಗಿನ ಊಟ ಬೇಕೇ? ಇವು ಕಲ್ಪನೆಗಳು, ದೃಢೀಕೃತ ಮೆನು ಆಯ್ಕೆಗಳಲ್ಲ. ನಿಮ್ಮ ಮಿತಿಗಳಲ್ಲಿ ಹುಡುಕಬಹುದು, ಆದರೆ ಪೌಷ್ಟಿಕಾಂಶ ಅಥವಾ ಭಾಗದ ಗಾತ್ರ ಪರಿಶೀಲಿಸಲಾಗಿಲ್ಲ. ಏನನ್ನೂ ಸೇರಿಸಿಲ್ಲ.']),preservePreview:true,verifiedFallback:true};
 return null;
}
export function unsupportedExclusion(message:string){
 const original=normal(normalizeSpendingCeilings(normalizePostposedExclusions(message))).replace(/^((?:(?:can|could) you |please )?make (?:the )?main(?:s| courses?)? (?:milder|less spicy)) without changing (?:the )?(?:starter|dessert)s?$/, '$1').replace(/\bno more than (?=\d+\s*(?:minutes?|mins?|hours?)\b)/g,'within ');
 // Postposed unknown ingredient lists must not bypass the exclusion guard.
 if(/^(?:please )?.+\s+(?:avoid|exclude)(?: please)?$/.test(original))return true;
 const exclusion=explicitExclusions(false);
 // Reject partial lists, including slash-separated aliases and unknown
 // ingredients after a comma. A new delivery/budget clause is not an ingredient.
 for(const match of original.matchAll(exclusion)){
  const tail=original.slice(match.index!+match[0].length);
  const continuation=tail.match(/^\s*(?:,\s*(?:and\b|or\b)?|and\b|or\b|&|\/)\s*/);
  if(continuation){
   const remainder=tail.slice(continuation[0].length);
   if(/^[a-z]/.test(remainder)&&!/^(?:i\b|i'm\b|make\b|(?:not spicy|mild|medium spicy|not too spicy)(?=[,.!]*$|\s+(?:please|and|under|within)\b)|under\b|within\b|deliver(?:ed|y)?\b|order\b|at most\b|up to\b|budget\b|no\b|without\b|avoid(?:s|ing)?\b|exclude(?:s|d|ing)?\b|excluding\b|allergic to\b|skip(?:s|ping)?\b)/.test(remainder))return true;
  }
 }
 const text=original.replace(exclusion,' ').replace(
  /\bwithout\s+(?:exceeding|going (?:over|above)|breaking)\s+(?:(?:my|the|our|current)\s+)*(?:budget|spending limit|price limit|cap|₹\s*\d+(?:\.\d+)?)\b/g,' ',
 ).replace(/\bno (?:order|thanks|problem)\b/g,' ');
 return [...text.matchAll(exclusionLeadPattern())].some(m=>/^[a-z]/i.test(text.slice(m.index!+m[0].length)));

}
export function coverageReply(lang:GenieLanguage,unsupported:string[]=[]):AssistantOutcome{const names=unsupported.map(allergenLabel).join(', ');return {text:local(lang,['The official catalogue does not provide coverage for every allergen you need to avoid. I cannot verify a suitable dish, so I will not recommend it as safe or add it to your cart. Your restrictions remain in place.','आपकी एलर्जी की सभी श्रेणियों की जानकारी आधिकारिक मेनू में नहीं है। उपयुक्त भोजन सत्यापित नहीं कर सकता, इसलिए कार्ट में नहीं जोड़ूँगा। आपकी एलर्जी सीमाएं बनी रहेंगी।','ನಿಮ್ಮ ಎಲ್ಲ ಅಲರ್ಜಿ ವರ್ಗಗಳ ಮಾಹಿತಿ ಅಧಿಕೃತ ಮೆನುವಿನಲ್ಲಿ ಇಲ್ಲ. ಸೂಕ್ತ ತಿನಿಸನ್ನು ಪರಿಶೀಲಿಸಲಾಗುವುದಿಲ್ಲ; ಕಾರ್ಟ್‌ಗೆ ಸೇರಿಸುವುದಿಲ್ಲ. ನಿಮ್ಮ ಮಿತಿಗಳು ಹಾಗೆಯೇ ಇರುತ್ತವೆ.'])+(names?'\n\n'+local(lang,[`Unverified exclusions: ${names}. These may be saved in Preferences or from earlier messages in this chat. Starting a new chat resets chat-only exclusions, not saved allergies.`,`असत्यापित एलर्जी: ${names}। ये Preferences या पिछली बातचीत से हो सकती हैं। नई चैट केवल चैट की सीमाएं रीसेट करती है।`,`ಪರಿಶೀಲಿಸಲಾಗದ ಅಲರ್ಜಿ: ${names}. ಇವು Preferences ಅಥವಾ ಹಿಂದಿನ ಸಂದೇಶಗಳಿಂದ ಇರಬಹುದು. ಹೊಸ ಚಾಟ್ ಉಳಿಸಿದ ಅಲರ್ಜಿಗಳನ್ನು ಬದಲಿಸುವುದಿಲ್ಲ.`]):''),actions:['profile']}}
export function exclusionReply(lang:GenieLanguage):AssistantOutcome{return {text:local(lang,['I cannot verify that ingredient exclusion from the official menu data. Please clarify the catalogue allergen you need to avoid. I will not add a dish until the restriction is understood.','इस सामग्री का बहिष्कार आधिकारिक मेनू से सत्यापित नहीं कर सकता। कृपया कैटलॉग की एलर्जी श्रेणी बताएं। तब तक भोजन नहीं जोड़ूँगा।','ಆ ಪದಾರ್ಥವನ್ನು ತಪ್ಪಿಸಿರುವುದನ್ನು ಅಧಿಕೃತ ಮೆನುವಿನಿಂದ ಖಚಿತಪಡಿಸಲು ಸಾಧ್ಯವಿಲ್ಲ. ಕ್ಯಾಟಲಾಗ್ ಅಲರ್ಜಿ ವರ್ಗ ತಿಳಿಸಿ. ಅದುವರೆಗೆ ತಿನಿಸು ಸೇರಿಸುವುದಿಲ್ಲ.'])}}
const browseStart=/^(?:(?:please|can you|could you)\s+)?(?:suggest|recommend|find|look for|show(?: me)?|search(?: for)?|list|give(?: me)?(?: a list of)?|what (?:can|should) i eat|what (?:food|dishes|meals) (?:can i|are)|any recommendations)\b/;
export function isNearbyRequest(message:string){
 const t=normal(message);
 // “Hotel” commonly means a restaurant in Indian food-ordering conversations.
 // Do not reinterpret accommodation requests or explicit order mutations.
 if(/\b(?:rooms?|accommodation|stay|lodging|check[ -]?in|booking)\b/.test(t)||/^(?:(?:please|can you|could you)\s+)?(?:order|buy|add|place|book|purchase)\b/.test(t))return false;
 return /\b(?:hotels?|restaurants?|eateries|food places?|food outlets?)\b/.test(t)&&/\b(?:nearby|nearest|closest|near|around|close to)\b/.test(t);
}
// Vaguer cravings are discovery, not permission to mutate a cart.
const cravingStart=/^(?:(?:i want|i would like|i feel like eating|i am craving|i'm craving|i need)\s+)(?=(?:(?:some|a|an|something|anything)\s+)?(?:spicy|hot|mild|cheap|affordable|light|quick|fast|tasty|delicious|good|nice|food|meal|lunch|dinner|breakfast|proper|filling|hearty|satisfying)\b)/;
const cravingDish=/^(?:i feel like eating|i am craving|i'm craving)\s+(?=\S)/;
const cheapRequest=/^get me something (?:cheap|affordable)[.!?]*$/;
const surprise=/^(?:surprise me|i(?: am|'m) hungry[, .!]+surprise me|find something for me)[.!?]*$/i;
const timeQuestion=/^i (?:only )?have (?:only |just )?(\d+)\s*(?:minutes?|mins?)(?: for (?:lunch|breakfast|dinner|a meal))?[.!, ]+what can i (?:order|eat)$/i;
const hungry=/^(?:i(?: am|'m) (?:really |very )?hungry|feeling hungry|something to eat|i want to eat)[.!?]*$/;
export function isDiscovery(message:string){
 const t=normal(normalizeSpendingCeilings(message)).replace(/^(?:i am|i'm) hungry[,.!]\s+(?=(?:find|show|suggest|recommend)\b)/,'');
 if(requestsEggCategory(t)&&/^(?:(?:any|some|mild|spicy)\s+)*(?:eggs?|anda|ande|eggetarian)\b/.test(t))return true;
 if(timeQuestion.test(t)||surprise.test(t)||isNearbyRequest(message)||cravingStart.test(t)||cravingDish.test(t)||cheapRequest.test(t)||hungry.test(t)||/^(?:vegetarian|veg|non[ -]?veg(?:etarian)?|jain|eggetarian)\s+(?:food|dishes|meals?)\s+(?:under|below|within|up to)\b/.test(t))return true;
 if(/^(?:(?:please|can you|could you)\s+)?give\b/.test(t))return /\b(?:veg(?:etarian)?|nonveg|jain|eggetarian|food|dishes|items|meals?|lunch|dinner|breakfast|menu|biryani|dosa|pizza|list)\b/.test(t);
 return browseStart.test(t)||/^(?:non[ -]?veg(?:etarian)?|veg(?:etarian)?|jain|eggetarian)\s+(?:list|options|recommendations)\b/.test(t)||/^(?:a )?(?:quick|fast|spicy|mild)\s+(?:(?:vegetarian|veg|jain|nonveg)\s+)?(?:lunch|meal|food|dinner|breakfast)\b/.test(t)||/^(?:meals?|food|dishes)\s+(?:under|below|within|up to)\b/.test(t);
}
export function discoveryArgs(message:string):Record<string,unknown>|null{
 const raw=normal(normalizeSpendingCeilings(normalizePostposedExclusions(message)));const controls=searchControls(raw);const time=timeQuestion.exec(controls.rest);const t=time?'find food within '+time[1]+' minutes':controls.rest.replace(/^(?:i am|i'm) hungry[,.!]\s+(?=(?:find|show|suggest|recommend)\b)/,''),hard=extractConstraints([t]);if(time&&!hard.max_eta_minutes)return null;const nearby=isNearbyRequest(message);const dishCategory=requestsEggCategory(t)?"eggetarian":requestsNonveg(t)?"nonveg":undefined;const list=/\blist\b/.test(t);const quick=/\b(?:quick|fast)\s+(?:delivery|food|meal|lunch|dinner|breakfast)\b/.test(t)||/\b(?:delivery|deliver)\s+(?:quickly|fast)\b/.test(t);let q=((hungry.test(t)||surprise.test(t))?'food':t.replace(cravingStart,'').replace(cravingDish,'').replace(/^get me something (?=cheap|affordable)/,'')).replace(browseStart,'').replace(/^(?:me|some|a|an|the)\s+/,'').trim();
 if(nearby)q=q.replace(/\b(?:near to me|near me|near to my|around me|close to me|near my|nearby|nearest|closest|near|around|close to|which|where|is|are|my location|my address|hotels?|restaurants?|eateries|food places?|food outlets?|open|to me|to|me|the|can i find)\b/g,' ').replace(/\s+/g,' ').trim();
 // The entire explicit exclusion list must be understood before search.
 if(unsupportedExclusion(t))return null;
 q=q.replace(explicitExclusions(false),' ').replace(combinedBudgetDeadline(),' ')
  .replace(/\b(?:arriving|arrives?|getting here|reaching me)\s+(?=(?:within|in|under|at most)\s*\d+\s*(?:minutes?|mins?)\b)/g,' ');
 q=q.replace(/\b(?:under|below|at most|within|up to|in|max(?:imum)?|budget(?: of)?)\s*(?:₹|rs\.?|inr)?\s*\d[\d,]*(?:\.\d{1,2})?(?:\s*(?:minutes?|mins?|rupees|rs\.?|inr))?\b/g,' ')
 .replace(/\b(?:i am|i'm)\s+(?:vegetarian|veg|jain|eggetarian)\b/g,' ')
 .replace(/\b(?:gluten|dairy)[ -]free\b/g,' ');
 q=stripEggCategory(q);
 const spice=/\b(?:extra hot|very spicy)\b/.test(q)?'extra_hot':/\b(?:mild|less spicy|not spicy)\b/.test(q)?'mild':/\bmedium (?:spicy|spice)\b/.test(q)?'medium':/\b(?:spicy|hot)\b/.test(q)?'hot':undefined;
 q=q.replace(/\b(?:extra hot|very spicy|less spicy|not spicy|medium spicy|medium spice|spicy|hot|mild)\b/g,' ')
 .replace(/\b(?:vegetarian|non[ -]?veg(?:etarian)?|veg|jain(?:-friendly)?|eggetarian|quick|fast|quickly|delivery|deliver|delivered|list|of|available|best|cheap|cheapest|affordable|budget friendly|light|filling|hearty|satisfying|proper|tasty|delicious|good|nice|something|anything|some|a|an|me|please|for me|(?<!street )food|dishes|items|meals?|lunch|dinner|breakfast|options|choices|recommendations|i am|i'm)\b/g,' ').replace(/[,\s]+/g,' ').trim().replace(/^(?:(?:with|for|and)\s*)+$/,'');
 if(dishCategory==='eggetarian'&&q==='any')q='';
 if(/^(?:my cart|cart|my order|order status|my orders|payment|preferences|budget|address)$/.test(q))return null;
 const selection=q?catalogSelection(q):null;
 return {...hard,...(controls.maxPrice===undefined?{}:{min_price:controls.minPrice,max_price:Math.min(controls.maxPrice,hard.max_price??Infinity)}),...(nearby?{sort_by:'distance',distinct_restaurants:true}:/\b(?:cheap|affordable|cheapest|budget friendly)\b/.test(t)?{sort_by:'price'}:{}),...(controls.sortBy?{sort_by:controls.sortBy,sort_direction:controls.sortDirection}:{}),...(dishCategory?{dish_diet:dishCategory}:{}),...(quick&&!hard.max_eta_minutes?{max_eta_minutes:30}:{}),...(spice?{spice_level:spice}:{}),...(selection?.cuisine?{cuisine:selection.cuisine}:q?{query:q}:{}),limit:list?30:12};
}
// A new independent discovery starts a new meal search. Cart mutations and
// follow-up edits retain the latest search's limits. Explicit personal diet
// declarations and all conversation allergen exclusions remain sticky.
export function conversationConstraints(previous:string[],message:string):Constraints{
 const prior=previous.filter(m=>!helpIntent(m));
 const all=[...prior,message];
 const anchor=(m:string)=>isDiscovery(m)&&discoveryArgs(m)!==null&&!/^(?:show(?: me)? |give(?: me)? )?(?:more|other options|something else|more options)[.!?]*$/i.test(m.trim());
 let start=0;
 for(let i=0;i<all.length;i++)if(anchor(all[i]))start=i;
 const hard=extractConstraints(all.slice(start));
 const allergies=extractConstraints(all).exclude_allergens;
 if(allergies?.length)hard.exclude_allergens=normalizeAllergens(allergies);
 const personal=extractConstraints(all.filter(m=>/\b(?:i am|i'm|im|i follow)\s+(?:a\s+)?(?:vegetarian|veg|jain|eggetarian)\b/i.test(m))).diet;
 const strength={nonveg:0,eggetarian:1,veg:2,jain:3};
 if(personal&&(!hard.diet||strength[personal]>strength[hard.diet]))hard.diet=personal;
 return hard;
}
// Only use the receipt-based template when the outcome is already fully resolved.
export function useVerifiedDiscoveryReply(mode:string|undefined,outcome:AssistantOutcome):boolean{
 return mode==='compact'&&Boolean(outcome.discovery&&outcome.suggestions?.length)&&!outcome.reviewedDishes?.length&&!outcome.comparedDishes?.length;
}
export async function runDiscovery(message:string,call:Call,lang:GenieLanguage,override?:Record<string,unknown>,presentation?:{count?:number;exclude?:Set<string>;more?:boolean;preferMeal?:boolean}):Promise<AssistantOutcome>{
 const nearby=isNearbyRequest(message)||override?.sort_by==='distance';const args=override??discoveryArgs(message);
 if(!args)return {text:local(lang,['Which dish or food category should I search for? If you need to avoid an ingredient, please give its catalogue allergen category.','कौन-सा व्यंजन खोजूँ? यदि किसी सामग्री से बचना है तो उसकी कैटलॉग एलर्जी श्रेणी बताएं।','ಯಾವ ತಿನಿಸು ಹುಡುಕಬೇಕು? ಪದಾರ್ಥ ತಪ್ಪಿಸಬೇಕಾದರೆ ಅದರ ಕ್ಯಾಟಲಾಗ್ ಅಲರ್ಜಿ ವರ್ಗ ತಿಳಿಸಿ.'])};
 const controls=searchControls(message);const count=presentation?.count??controls.count;
 const distinctNames=controls.distinctNames&&!nearby;
 const pageSize=Math.min(count??(presentation?.more?6:3),maxSearchPage);
 const preferMeal=Boolean(presentation?.preferMeal&&!nearby&&!args.query&&!args.menu_only&&args.cuisine!=='desserts');
 const request={...args,...((preferMeal||distinctNames)?{limit:maxSearchPage}:count||presentation?.more?{limit:pageSize}:{}),...(presentation?.exclude?.size?{exclude_dish_ids:[...new Set([...(Array.isArray(args.exclude_dish_ids)?args.exclude_dish_ids:[]),...presentation.exclude])].slice(0,maxSeenDishes)}:{})};
 const data=await call('search_restaurants',request);
 const discovery={count:count||presentation?.more?pageSize:undefined,excluded:[...(presentation?.exclude??[])],menuOnly:args.menu_only===true};
 if(data?.coverage?.unsupported?.length)return coverageReply(lang,data.coverage.unsupported);
 if(!Array.isArray(data?.results))return {text:tr(lang,'I could not search the menu. Please try again.'),verifiedFallback:true};
 const seen=new Set<string>();const suggestions:GenieSuggestion[]=[];
 // A high-rated first page can consist entirely of desserts. Check one
 // additional page, with all existing filters and exclusions unchanged,
 // before claiming the checked options are only sweet dishes.
 let eligibleRows=data.results;
 if((preferMeal||distinctNames)&&Number.isInteger(data.total_matches)&&data.total_matches>eligibleRows.length&&eligibleRows.length){
  const target=count||presentation?.more?pageSize:3;
  const key=(row:any)=>!distinctNames&&(count||presentation?.more)?row.dish?.dish_id:row.dish?.name?.toLowerCase().replace(/\s*\((regular|large|combo|special)\)$/i,'').trim();
  const savoury=new Set(eligibleRows.filter((row:any)=>row.dish?.dish_id&&(!preferMeal||!isSweetDish(row.dish.name??''))).map(key));
  const excluded=[...new Set([...(Array.isArray(request.exclude_dish_ids)?request.exclude_dish_ids:[]),...eligibleRows.map((row:any)=>row.dish?.dish_id).filter((id:unknown):id is string=>typeof id==='string')])];
  if(savoury.size<target&&excluded.length<=maxSeenDishes){
   const next=await call('search_restaurants',{...request,exclude_dish_ids:excluded});
   if(Array.isArray(next?.results))eligibleRows=[...eligibleRows,...next.results.filter((row:any)=>!excluded.includes(row.dish?.dish_id))];
  }
 }
 const baseRows=args.max_eta_minutes&&!args.sort_by?[...eligibleRows].sort((a,b)=>a.dish?.eta_minutes-b.dish?.eta_minutes):eligibleRows;
 const rows=preferMeal?rankMealRows<{dish?:{name?:string}}>(baseRows) as typeof baseRows:baseRows;
 for(const row of rows){const d=row.dish;if(!d?.dish_id||!row.name||args.dish_diet&&d.diet!==args.dish_diet||presentation?.exclude?.has(d.dish_id))continue;const key=nearby?String(row.restaurant_id??row.name):!distinctNames&&(count||presentation?.more)?d.dish_id:args.query&&!distinctNames?d.name.toLowerCase()+':'+row.name.toLowerCase():d.name.toLowerCase().replace(/\s*\((regular|large|combo|special)\)$/i,'').trim();if(seen.has(key))continue;seen.add(key);suggestions.push({dish_id:d.dish_id,name:d.name,restaurant_name:row.name,restaurant_id:row.restaurant_id,rating:d.rating,...(typeof args.quantity==='number'&&args.quantity>1?{quantity:args.quantity}:{}),...(nearby&&Number.isFinite(row.distance_km)?{distance_km:row.distance_km}:{}),price:d.price,total_price:d.total_price,eta_minutes:d.eta_minutes,diet:d.diet,jain_friendly:d.jain_friendly,spice_level:d.spice_level,allergens:d.allergens,allergen_data_complete:d.allergen_data_complete});if(suggestions.length===(count||presentation?.more?pageSize:/\blist\b/.test(normal(message))?6:3))break}
 if(!suggestions.length&&Number.isInteger(data.total_matches)&&data.total_matches>0)
  return {text:local(lang,['I could not verify a displayable match. Your filters and cart are unchanged. Please narrow the search.','मैं कोई प्रदर्शित करने योग्य विकल्प सत्यापित नहीं कर सका। फ़िल्टर और कार्ट नहीं बदले। कृपया खोज सीमित करें।','ಪ್ರದರ್ಶಿಸಬಹುದಾದ ಆಯ್ಕೆಯನ್ನು ದೃಢೀಕರಿಸಲಾಗಲಿಲ್ಲ. ಫಿಲ್ಟರ್ ಮತ್ತು ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ. ಹುಡುಕಾಟವನ್ನು ಕಡಿಮೆ ಮಾಡಿ.']),verifiedFallback:true,replyFacts:{inconclusiveSearch:true}};
 if(args.menu_only)return {
  discovery,suggestions,text:menuPreviewText(data,lang,suggestions.length>0)+(count&&suggestions.length&&Number.isInteger(data.total_matches)?' '+local(lang,[`Showing ${suggestions.length} of ${data.total_matches} matching menu dishes.`,`${data.total_matches} में से ${suggestions.length} व्यंजन।`,`${data.total_matches} ರಲ್ಲಿ ${suggestions.length} ತಿನಿಸುಗಳು.`])+(data.total_matches>suggestions.length?' '+tr(lang,'Say “show more” for the next set.'):''):''),actions:['home'],verifiedFallback:true,
  replyFacts:{menuOnly:true,availability:data.availability},
 };
 if(!suggestions.length){const closed=closureText(data,lang);if(closed)return {text:closed,actions:['home'],verifiedFallback:true,replyFacts:{availability:data.availability}}}
 if(presentation?.more&&!suggestions.length)return {text:tr(lang,'I found no more dishes that match your current filters.'),verifiedFallback:true};
 const mealNote=preferMeal&&suggestions.length?local(lang,suggestions.every(d=>isSweetDish(d.name))?['The checked matches are desserts, not savoury meals. I kept your filters; you can ask me to change the budget or spice preference. ','जाँचे गए विकल्प मिठाइयाँ हैं, नमकीन भोजन नहीं। फ़िल्टर नहीं बदले। ','ಪರಿಶೀಲಿಸಿದ ಆಯ್ಕೆಗಳು ಸಿಹಿತಿಂಡಿಗಳು, ಖಾರದ ಊಟವಲ್ಲ. ಫಿಲ್ಟರ್ ಬದಲಾಗಿಲ್ಲ. ']:['I prioritized savoury options among the checked matches. ','जाँचे गए विकल्पों में नमकीन भोजन को प्राथमिकता दी। ','ಪರಿಶೀಲಿಸಿದ ಆಯ್ಕೆಗಳಲ್ಲಿ ಖಾರದ ತಿನಿಸುಗಳಿಗೆ ಆದ್ಯತೆ ನೀಡಿದೆ. ']):'';
 if(count||presentation?.more){
  const moreAvailable=Number.isInteger(data.total_matches)&&data.total_matches>suggestions.length;
  const text=suggestions.length
   ?distinctNames?local(lang,[`Showing ${suggestions.length} different dish names among the checked offers. Prices include delivery.`,`${suggestions.length} अलग व्यंजन मिले। कीमतों में डिलीवरी शामिल है।`,`${suggestions.length} ವಿಭಿನ್ನ ತಿನಿಸುಗಳು ಸಿಕ್ಕಿವೆ. ಬೆಲೆಯಲ್ಲಿ ವಿತರಣೆ ಸೇರಿದೆ.`])
   :local(lang,[`Showing ${suggestions.length}${moreAvailable?' of '+data.total_matches:''}${presentation?.more?' remaining':''} matching dishes. Prices include delivery.`,`${suggestions.length} व्यंजन मिले। कीमतों में डिलीवरी शामिल है।`,`${suggestions.length} ತಿನಿಸುಗಳು ಸಿಕ್ಕಿವೆ. ಬೆಲೆಯಲ್ಲಿ ವಿತರಣೆ ಸೇರಿದೆ.`])
   :local(lang,[`No dishes match your current filters${args.max_price?' (up to ₹'+args.max_price+' including delivery)':''}${args.max_eta_minutes?' within '+args.max_eta_minutes+' minutes':''}. Your cart is unchanged.`,'वर्तमान फ़िल्टर के अनुसार कोई व्यंजन नहीं मिला। कार्ट नहीं बदला।','ಪ್ರಸ್ತುತ ಫಿಲ್ಟರ್‌ಗಳಿಗೆ ಹೊಂದುವ ತಿನಿಸು ಸಿಗಲಿಲ್ಲ. ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ.']);
  return {discovery,suggestions,...(!suggestions.length&&!presentation?.more?{noMatches:true}:{}),text:mealNote+(moreAvailable&&!distinctNames?text+' '+tr(lang,'Say “show more” for the next set.'):text),verifiedFallback:true,
   replyFacts:{listing:{shown:suggestions.length,requested:count,matching:data.total_matches,moreAvailable}}};
 }
 if(!suggestions.length&&nearby)return {text:local(lang,['I found no nearby open Twiggy restaurants with a dish matching your saved diet, allergies, budget and delivery radius. I use your saved delivery coordinates, not live GPS. You can check your location in Preferences.','आपकी आहार, एलर्जी और बजट सीमाओं के अनुसार पास में कोई खुला Twiggy रेस्तरां नहीं मिला। मैं सहेजे गए डिलीवरी स्थान का उपयोग करता हूँ, लाइव GPS का नहीं। Preferences में स्थान देखें।','ನಿಮ್ಮ ಆಹಾರ, ಅಲರ್ಜಿ ಮತ್ತು ಬಜೆಟ್‌ಗೆ ಹೊಂದುವ ಹತ್ತಿರದ ತೆರೆದ Twiggy ರೆಸ್ಟೋರೆಂಟ್ ಸಿಗಲಿಲ್ಲ. ಉಳಿಸಿದ ವಿತರಣಾ ಸ್ಥಳ ಬಳಸುತ್ತೇನೆ, ಲೈವ್ GPS ಅಲ್ಲ. Preferences ನೋಡಿ.']),actions:['profile']};
 if(!suggestions.length&&args.dish_diet==='eggetarian')return {noMatches:true,verifiedFallback:true,replyFacts:{eggSearchEmpty:true},text:tr(lang,
  args.spice_level==='mild'?'I found no mild egg dishes that meet your current limits.':'I found no available egg dishes that meet your current limits.')};
 if(!suggestions.length){const time=args.max_eta_minutes,price=args.max_price;return {noMatches:true,text:local(lang,[`No available dish matches your current search, saved preferences${time?' within '+time+' minutes':''}${price?' and ₹'+price:''}. Your cart is unchanged. No preference was relaxed. Which preference would you like to change: cuisine, delivery time or spice? I will keep your allergy and diet protections.`,`आपकी आहार और एलर्जी सीमाओं${time?' में '+time+' मिनट':''}${price?' और ₹'+price:''} के भीतर कोई उपलब्ध व्यंजन नहीं मिला। कार्ट नहीं बदला। कोई दूसरी शैली या डिलीवरी समय आज़माएँ?`,`ನಿಮ್ಮ ಆಹಾರ ಮತ್ತು ಅಲರ್ಜಿ ಮಿತಿಗಳಿಗೆ${time?' '+time+' ನಿಮಿಷದಲ್ಲಿ':''}${price?' ₹'+price+' ಒಳಗೆ':''} ಹೊಂದುವ ಲಭ್ಯ ತಿನಿಸು ಸಿಗಲಿಲ್ಲ. ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ. ಬೇರೆ ಪಾಕಶೈಲಿ ಅಥವಾ ವಿತರಣಾ ಸಮಯ ಪ್ರಯತ್ನಿಸೋಣವೇ?`])}}
 if(nearby){
 const lines=suggestions.map((d,i)=>`${i+1}. **${d.restaurant_name}** — ${d.distance_km===undefined?'':d.distance_km.toFixed(2)+' km away · '}${d.name} · ₹${d.total_price} · ${d.eta_minutes} min`).join('\n');
 return {discovery,suggestions,text:local(lang,['Here are the closest open Twiggy restaurants with eligible dishes, ranked by straight-line distance from your saved delivery coordinates (city centre by default, not live GPS). Prices include delivery; choose a dish to add it to your cart.','आपके सहेजे गए डिलीवरी स्थान (डिफ़ॉल्ट शहर का केंद्र, लाइव GPS नहीं) से सीधे फ़ासले के अनुसार पास के खुले Twiggy रेस्तरां और योग्य व्यंजन नीचे हैं। कीमत में डिलीवरी शामिल है।','ಉಳಿಸಿದ ವಿತರಣಾ ಸ್ಥಳದಿಂದ (ಪೂರ್ವನಿಯೋಜಿತ ನಗರ ಕೇಂದ್ರ, ಲೈವ್ GPS ಅಲ್ಲ) ನೇರ ದೂರದ ಆಧಾರದಲ್ಲಿ ಹತ್ತಿರದ ತೆರೆದ Twiggy ರೆಸ್ಟೋರೆಂಟ್‌ಗಳು ಮತ್ತು ಹೊಂದುವ ತಿನಿಸುಗಳು ಇಲ್ಲಿವೆ. ಬೆಲೆಯಲ್ಲಿ ವಿತರಣೆ ಸೇರಿದೆ.'])+'\n\n'+lines};
 }
 const lines=suggestions.map((d,i)=>`${i+1}. **${d.name}** — ${d.restaurant_name} · ₹${d.total_price} · ${d.eta_minutes} min`).join('\n');
 return {discovery,suggestions,text:mealNote+local(lang,[`${args.max_eta_minutes?'Here are available matches estimated within '+args.max_eta_minutes+' minutes.':'Here are available matches from your local menu.'} Prices include delivery for ${Number(args.quantity??1)} ${Number(args.quantity??1)===1?'portion':'portions'}. Choose an option or say “add the first one”. Nothing has been added.`,`आपके स्थानीय मेनू में ये विकल्प मिले। कीमत ${Number(args.quantity??1)} हिस्सों और डिलीवरी सहित है। कोई विकल्प चुनें। अभी कार्ट में कुछ नहीं जुड़ा है।`,`ನಿಮ್ಮ ಸ್ಥಳೀಯ ಮೆನುವಿನಲ್ಲಿ ಈ ಆಯ್ಕೆಗಳು ಲಭ್ಯ. ಬೆಲೆ ${Number(args.quantity??1)} ಭಾಗಗಳು ಮತ್ತು ವಿತರಣೆ ಒಳಗೊಂಡಿದೆ. ಆಯ್ಕೆ ಮಾಡಿ. ಇನ್ನೂ ಕಾರ್ಟ್‌ಗೆ ಏನೂ ಸೇರಿಸಿಲ್ಲ.`])+'\n\n'+lines};
}
export function choiceId(message:string,options:GenieSuggestion[]|undefined):string|null{
 if(!options?.length)return null;const t=normal(message);
 const id=t.match(/^add dish ([a-z0-9_-]+) to my cart$/i)?.[1];if(id)return options.find(o=>o.dish_id.toLowerCase()===id)?.dish_id??null;
 const ordinal=t.match(/^(?:please )?(?:add|order|choose|select|get me) (?:the )?(?:(first|second|third|fourth|fifth|sixth)(?: one| option)?|(?:option )?([1-6]))(?: to (?:my|the) cart)?$/);
 return ordinal?options[ordinal[1]?['first','second','third','fourth','fifth','sixth'].indexOf(ordinal[1]):Number(ordinal[2])-1]?.dish_id??null:null;
}
export function isChoice(message:string){return /^(?:please )?(?:add|order|choose|select|get me) (?:the )?(?:dish [a-z0-9_-]+ to my cart|(?:first|second|third|fourth|fifth|sixth)(?: one| option)?|(?:option )?[1-6])(?: to (?:my|the) cart)?$/i.test(normal(message))}
// Authorization is deliberately narrower than natural-language interpretation.
// Only a current, exact selection or explicit delegation authorizes an add.
export function explicitSelection(message:string,options:GenieSuggestion[]|undefined):GenieSuggestion|null{
 if(!options?.length||/\b(?:not|never|don't|dont|do not|cancel|instead of)\b/i.test(message)||message.includes('?'))return null;
 const t=normal(message).replace(/^(?:yes|yeah|yep|sure)[, ]+/,'').replace(/^please\s+/,'').replace(/\s+please$/,'');
 const id=choiceId(t,options);
 if(id)return options.find(d=>d.dish_id===id)??null;
 if(!/^add\s+/.test(t))return null;
 const target=t.replace(/^add (?:to (?:my |the )?cart )?/,'').replace(/ to (?:my |the )?cart$/,'').replace(/^the /,'').trim();
 if(/^(?:best|best option|best dish|best match|best one)$/.test(target)){
  return [...options].sort((a,b)=>a.total_price-b.total_price||a.eta_minutes-b.eta_minutes||(b.rating??0)-(a.rating??0)||a.dish_id.localeCompare(b.dish_id))[0];
 }
 if(/^(?:it|this|this dish|this one)$/.test(target))return options.length===1?options[0]:null;
 const exact=options.filter(d=>normal(d.name)===target);
 if(exact.length)return exact.length===1?exact[0]:null;
 const base=options.filter(d=>normal(d.name).replace(/\s*\((regular|large|combo|special)\)$/,'')===target);
 return base.length===1?base[0]:null;
}
export function staleChoice(lang:GenieLanguage):AssistantOutcome{return {text:local(lang,['That option is no longer in the latest suggestions. Please search again before adding it.','वह विकल्प नवीनतम सुझावों में नहीं है। जोड़ने से पहले फिर खोजें।','ಆ ಆಯ್ಕೆ ಇತ್ತೀಚಿನ ಸಲಹೆಗಳಲ್ಲಿ ಇಲ್ಲ. ಸೇರಿಸುವ ಮೊದಲು ಮತ್ತೆ ಹುಡುಕಿ.'])}}
export async function addChoice(dishId:string,call:Call,lang:GenieLanguage,quantity=1,spice?:string,selected?:GenieSuggestion):Promise<AssistantOutcome>{
 const cart=await call('view_cart',{});if(!Array.isArray(cart?.items))return {text:tr(lang,'I could not read your cart. Please try again.')};
 if(cart.items.some((i:any)=>i.dish_id===dishId))return {text:local(lang,['That dish is already in your cart. Say “make it two” to change quantity, or review the cart.','वह व्यंजन पहले से कार्ट में है। मात्रा बदलने के लिए कहें या कार्ट देखें।','ಆ ತಿನಿಸು ಈಗಾಗಲೇ ಕಾರ್ಟ್‌ನಲ್ಲಿದೆ. ಪ್ರಮಾಣ ಬದಲಾಯಿಸಲು ತಿಳಿಸಿ ಅಥವಾ ಕಾರ್ಟ್ ನೋಡಿ.']),actions:['cart']};
 // A verified selection from a second restaurant is not permission to
 // clear the first cart. Report the conflict from the current cart receipt.
 const current=cart.items[0];
 if(selected?.dish_id===dishId&&selected.restaurant_id&&current?.restaurant_id&&selected.restaurant_id!==current.restaurant_id){
  const names=typeof current.restaurant_name==='string'&&current.restaurant_name.length?current.restaurant_name:null;
  return {text:local(lang,[
   `You selected **${selected.name}** from ${selected.restaurant_name} (₹${selected.total_price} including delivery for the selected quantity). Your cart already has items${names?' from '+names:''}. A cart supports one restaurant. Choose food from the current restaurant, or remove its items in Cart before adding this dish. Your cart is unchanged.`,
   'आपका चुना व्यंजन दूसरे रेस्तरां से है। एक कार्ट में एक ही रेस्तरां हो सकता है। पहले मौजूदा व्यंजन हटाएं या उसी रेस्तरां से चुनें। कार्ट नहीं बदला।',
   'ಆಯ್ದ ತಿನಿಸು ಬೇರೆ ರೆಸ್ಟೋರೆಂಟ್‌ನದು. ಒಂದೇ ರೆಸ್ಟೋರೆಂಟ್ ಪ್ರತಿ ಕಾರ್ಟ್‌ಗೆ ಸಾಧ್ಯ. ಮೊದಲು ಕಾರ್ಟ್‌ನ ತಿನಿಸು ತೆಗೆಯಿರಿ ಅಥವಾ ಅದೇ ರೆಸ್ಟೋರೆಂಟ್‌ನಿಂದ ಆಯ್ಕೆ ಮಾಡಿ. ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ.'
  ]),actions:['cart'],verifiedFallback:true};
 }
 const updated=await call('add_to_cart',{dish_id:dishId,quantity,...(spice?{spice_level:spice}:{}),...(Number.isInteger(cart.version)?{expected_version:cart.version}:{})});
 if(!Array.isArray(updated?.items)){
  const code=cartFailureCode(updated);
  const copy:Record<string,Localized>={
   MULTIPLE_RESTAURANTS:['Your cart can contain dishes from only one restaurant. Choose another dish from your current restaurant, or remove its items before adding this one. Your cart is unchanged.','कार्ट में केवल एक रेस्तरां के व्यंजन हो सकते हैं। उसी रेस्तरां से चुनें या पहले कार्ट खाली करें। कार्ट नहीं बदला।','ಕಾರ್ಟ್‌ನಲ್ಲಿ ಒಂದೇ ರೆಸ್ಟೋರೆಂಟ್‌ನ ತಿನಿಸುಗಳು ಇರಬಹುದು. ಅದೇ ರೆಸ್ಟೋರೆಂಟ್‌ನಿಂದ ಆರಿಸಿ ಅಥವಾ ಮೊದಲು ಕಾರ್ಟ್ ಖಾಲಿ ಮಾಡಿ. ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ.'],
   BUDGET_EXCEEDED:['Adding that dish would exceed your active cart budget including delivery. Your cart is unchanged.','यह व्यंजन जोड़ने से डिलीवरी सहित बजट पार होगा। कार्ट नहीं बदला।','ಈ ತಿನಿಸು ಸೇರಿಸಿದರೆ ವಿತರಣೆಯೂ ಸೇರಿದಂತೆ ಬಜೆಟ್ ಮೀರುತ್ತದೆ. ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ.'],
   QUOTE_CHANGED:['The dish price changed beyond the accepted quote. Search again for a fresh price. Your cart is unchanged.','स्वीकृत कीमत बदल गई है। नया भाव खोजें। कार्ट नहीं बदला।','ಒಪ್ಪಿದ ಬೆಲೆ ಬದಲಾಗಿದೆ. ಹೊಸ ಬೆಲೆ ಹುಡುಕಿ. ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ.'],
   CART_CHANGED:['Your cart changed since it was reviewed. Check your current cart and try again.','समीक्षा के बाद कार्ट बदल गया। कार्ट देखकर फिर कोशिश करें।','ಪರಿಶೀಲನೆಯ ನಂತರ ಕಾರ್ಟ್ ಬದಲಾಗಿದೆ. ಕಾರ್ಟ್ ನೋಡಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'],
   RESTAURANT_CLOSED:['That restaurant is closed or outside your delivery city. Your cart is unchanged.','रेस्तरां बंद है या आपके शहर से बाहर है। कार्ट नहीं बदला।','ರೆಸ್ಟೋರೆಂಟ್ ಮುಚ್ಚಿದೆ ಅಥವಾ ನಿಮ್ಮ ನಗರದ ಹೊರಗಿದೆ. ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ.'],
   OUT_OF_RANGE:['That restaurant is outside your delivery range. Your cart is unchanged.','रेस्तरां डिलीवरी सीमा से बाहर है। कार्ट नहीं बदला।','ರೆಸ್ಟೋರೆಂಟ್ ವಿತರಣಾ ವ್ಯಾಪ್ತಿಯ ಹೊರಗಿದೆ. ಕಾರ್ಟ್ ಬದಲಾಗಿಲ್ಲ.'],
  };
  return {text:code&&Object.hasOwn(copy,code)?local(lang,copy[code]):tr(lang,'I could not add that dish under your current constraints. Review your cart before trying again.'),actions:['cart']};
 }
 return previewCart(call,lang);
}
export async function previewCart(call:Call,lang:GenieLanguage):Promise<AssistantOutcome>{
 const p=await call('preview_order',{});if(!p?.confirmation_id||!Array.isArray(p.items))return {text:local(lang,['I could not validate the cart for checkout. It may be empty, changed, or outside your restrictions. Review the cart before ordering.','कार्ट की पुष्टि नहीं हो सकी। कार्ट खाली, बदला हुआ या आपकी सीमाओं से बाहर हो सकता है। ऑर्डर से पहले कार्ट देखें।','ಕಾರ್ಟ್ ಪರಿಶೀಲಿಸಲು ಸಾಧ್ಯವಾಗಲಿಲ್ಲ. ಅದು ಖಾಲಿ, ಬದಲಾಗಿರಬಹುದು ಅಥವಾ ಮಿತಿಗಳನ್ನು ಮೀರಿರಬಹುದು. ಆರ್ಡರ್ ಮೊದಲು ಕಾರ್ಟ್ ನೋಡಿ.']),actions:['cart']};
 return {preview:p,text:previewReply(lang,p.total,p.eta_minutes,p.items.map((i:any)=>`${i.quantity} × ${i.name} — ₹${i.quantity*i.price}`).join('\n'),p.items[0]?.restaurant_name)};
}
export async function readCart(call:Call,lang:GenieLanguage):Promise<AssistantOutcome>{
 const cart=await call('view_cart',{});if(!Array.isArray(cart?.items))return {text:tr(lang,'I could not read your cart. Please try again.')};
 const facts={cart:{items:cart.items.map((item:{name:string;quantity:number;price:number})=>({name:item.name,quantity:item.quantity,unitPrice:item.price})),subtotal:cart.subtotal,deliveryFee:cart.delivery_fee,totalIncludingDelivery:cart.total,estimatedMinutes:cart.items.length?cart.eta_minutes:null}};
 if(!cart.items.length)return {replyFacts:facts,text:local(lang,['Your cart is empty. Find food or tell me what you’d like to order.','आपका कार्ट खाली है। भोजन खोजें या बताएं क्या ऑर्डर करना है।','ನಿಮ್ಮ ಕಾರ್ಟ್ ಖಾಲಿಯಾಗಿದೆ. ಆಹಾರ ಹುಡುಕಿ ಅಥವಾ ಬೇಕಾದ ಊಟ ತಿಳಿಸಿ.']),actions:['home']};
 return {replyFacts:facts,text:local(lang,['Your current cart:','आपका वर्तमान कार्ट:','ನಿಮ್ಮ ಪ್ರಸ್ತುತ ಕಾರ್ಟ್:'])+'\n'+cart.items.map((i:any)=>`- ${i.quantity} × ${i.name}`).join('\n')+'\n\n'+(Number.isFinite(cart.subtotal)&&Number.isFinite(cart.delivery_fee)?local(lang,['Items subtotal:','व्यंजनों का कुल:','ತಿನಿಸುಗಳ ಮೊತ್ತ:'])+' ₹'+cart.subtotal+' · '+local(lang,['Delivery fee:','डिलीवरी शुल्क:','ವಿತರಣಾ ಶುಲ್ಕ:'])+' ₹'+cart.delivery_fee+'\n':'')+local(lang,['Total including delivery:','डिलीवरी सहित कुल:','ವಿತರಣೆ ಸೇರಿದಂತೆ ಒಟ್ಟು:'])+' ₹'+cart.total+' · '+cart.eta_minutes+' min',actions:['cart']};
}
export function noPending(lang:GenieLanguage):AssistantOutcome{return {text:local(lang,['There is no active order preview to confirm. Ask me to review your cart first.','पुष्टि के लिए कोई सक्रिय पूर्वावलोकन नहीं है। पहले कार्ट की समीक्षा करने को कहें।','ಖಚಿತಪಡಿಸಲು ಸಕ್ರಿಯ ಪೂರ್ವವೀಕ್ಷಣೆ ಇಲ್ಲ. ಮೊದಲು ಕಾರ್ಟ್ ಪರಿಶೀಲಿಸಲು ಹೇಳಿ.']),actions:['cart']}}
export async function removeRequest(message:string,call:Call,lang:GenieLanguage):Promise<AssistantOutcome|null>{
 const m=normal(message).match(/^(?:please )?remove (?:the )?(.+?)(?: from (?:my|the) cart)?$/);if(!m)return null;
 const query=m[1],cart=await call('view_cart',{});if(!Array.isArray(cart?.items))return {text:tr(lang,'I could not read your cart. Please try again.')};
 const matches=cart.items.filter((i:any)=>i.name.toLowerCase()===query||i.name.toLowerCase().replace(/ \((regular|large|combo|special)\)$/,'')===query||(query==='item'||query==='it')&&cart.items.length===1);
 if(matches.length!==1)return {text:local(lang,['Which exact dish should I remove? Open your cart to choose an item.','कौन-सा व्यंजन हटाऊँ? कार्ट खोलकर चुनें।','ಯಾವ ತಿನಿಸು ತೆಗೆದುಹಾಕಬೇಕು? ಕಾರ್ಟ್ ತೆರೆದು ಆಯ್ಕೆ ಮಾಡಿ.']),actions:['cart']};
 const result=await call('remove_from_cart',{cart_item_id:matches[0].cart_item_id});
 if(!Array.isArray(result?.items))return {text:local(lang,['I could not remove that dish. Review your cart and try again.','व्यंजन हटा नहीं सका। कार्ट देखें और फिर कोशिश करें।','ತಿನಿಸು ತೆಗೆದುಹಾಕಲಾಗಲಿಲ್ಲ. ಕಾರ್ಟ್ ಪರಿಶೀಲಿಸಿ ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.']),actions:['cart']};
 return {text:local(lang,[`Removed ${matches[0].name} from your cart. Current total ₹${result.total}. No order was placed.`,`${matches[0].name} कार्ट से हटा दिया। वर्तमान कुल ₹${result.total}। ऑर्डर नहीं किया गया।`,`${matches[0].name} ಕಾರ್ಟ್‌ನಿಂದ ತೆಗೆದುಹಾಕಲಾಗಿದೆ. ಈಗಿನ ಒಟ್ಟು ₹${result.total}. ಆರ್ಡರ್ ಮಾಡಿಲ್ಲ.`]),actions:['cart']};
}
