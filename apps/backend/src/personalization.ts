import {z} from 'zod';
import {db} from './db';

export const preferenceFields=['spice','replyStyle'] as const;
export const preferenceValues=['mild','medium','hot','extra_hot','brief','detailed','clear'] as const;
export const feedbackSchema=z.object({field:z.enum(preferenceFields),value:z.enum(preferenceValues),evidence:z.string().trim().min(3).max(180)}).strict();
type Feedback=z.infer<typeof feedbackSchema>;
type PreferenceUpdate=Partial<Record<Feedback['field'],Exclude<Feedback['value'],'clear'>|null>>;
const evidencePatterns:Record<Feedback['value'],RegExp>={
 mild:/\b(?:mild|less spicy|not too spicy|low heat|kam (?:spicy|teekha))\b|हल्का|कम तीखा|ಸೌಮ್ಯ/iu,
 medium:/\b(?:medium|moderate)\b|मध्यम|ಮಧ್ಯಮ/iu,
 hot:/\b(?:hot|spicy|teekha)\b|तीखा|ಖಾರ/iu,
 extra_hot:/\b(?:extra hot|very spicy|extra spicy)\b|बहुत तीखा|ತುಂಬಾ ಖಾರ/iu,
 brief:/\b(?:brief|short|concise|succinct|fewer words)\b|संक्षिप्त|ಸಂಕ್ಷಿಪ್ತ/iu,
 detailed:/\b(?:detail(?:ed|s)?|thorough|in depth|explain more)\b|विस्तार|ವಿವರ/iu,
 clear:/\b(?:forget|clear|remove|reset|stop remembering)\b|भूल|ಮರೆ/iu,
};
const normalize=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
export function feedbackUpdate(message:string,feedback:Feedback):PreferenceUpdate|null{
 const text=normalize(message),evidence=normalize(feedback.evidence);
 if(!text.includes(evidence)||!evidencePatterns[feedback.value].test(evidence))return null;
 // A model-proposed note needs a durable preference signal in the current turn.
 if(!/\b(?:remember|from now on|going forward|in (?:the )?future|always|usually|i prefer|my (?:usual|default|preference)|forget|clear|reset|saves?|yaad|hamesha|pasand)\b|याद|हमेशा|पसंद|ನೆನಪ|ಯಾವಾಗಲೂ/iu.test(text))return null;
 if(/\b(?:if|unless|hypothetically|what if|my friend|my guest|my partner|this time|today|don['’]t (?:remember|prefer|save)|do not (?:remember|prefer|save))\b/i.test(text))return null;
 const isStyle=feedback.value==='brief'||feedback.value==='detailed';
 if(feedback.value!=='clear'&&(feedback.field==='replyStyle')!==isStyle)return null;
 if(feedback.value==='clear'&&!(feedback.field==='spice'?/\b(?:spice|mild|heat|spicy)\b/i:/\b(?:repl(?:y|ies)|responses?|length|brief|detail(?:ed)?)\b/i).test(evidence))return null;
 if(feedback.value==='hot'&&/\b(?:less|not|avoid|extra|very)\s+(?:too\s+)?(?:hot|spicy|teekha)\b/i.test(evidence))return null;
 return {[feedback.field]:feedback.value==='clear'?null:feedback.value};
}
// Explicit memory controls must remain available during a provider outage.
export function explicitPreferenceReset(message:string):PreferenceUpdate|null{
 const match=normalize(message).match(/^(?:please )?(?:forget|clear|reset) my (?:saved )?(spice|reply length|reply style) preference[.!?]*$/);
 if(!match)return null;
 return match[1]==='spice'?{spice:null}:{replyStyle:null};
}
export async function updatePreference(userId:string,update:PreferenceUpdate){
 return db.geniePreference.upsert({where:{userId},create:{userId,...update},update,select:{spice:true,replyStyle:true}});
}

export async function previousSuggestions(userId:string,conversationId:string){
 const recent=await db.conversation.findMany({where:{userId,id:{not:conversationId}},orderBy:[{updatedAt:'desc'},{id:'desc'}],take:6,select:{history:true}});
 for(const conversation of recent){
  if(!Array.isArray(conversation.history))continue;
  for(const entry of [...conversation.history].reverse()){
   const batch=lastBatch.safeParse(entry);
   if(batch.success)return batch.data.suggestions.map(dish=>dish.name);
  }
 }
 return [];
}
const lastBatch=z.object({role:z.literal('assistant'),suggestions:z.array(z.object({name:z.string().min(1).max(120)})).min(1).max(30).transform(dishes=>dishes.slice(0,6))});
