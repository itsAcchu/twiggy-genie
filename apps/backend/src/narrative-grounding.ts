// Narrow factual assertions must be bound to the verified outcome. This is
// deliberately conservative: rejected prose falls back to the receipt-based
// reply, never to a new model action, search, or cart operation.
type NamedFact={name?:string;totalIncludingDelivery?:number;unitPrice?:number;price?:number;eta?:number};
type NarrativeFacts={options?:NamedFact[];reviewedDishes?:NamedFact[];comparedDishes?:NamedFact[];plans?:{items?:NamedFact[]}[];recovery?:{proposal?:{candidate?:NamedFact}};details?:{recommendedDish?:string}};
const normalize=(v:string)=>v.normalize('NFKC').toLowerCase().replace(/[*_]/g,'').replace(/\s+/g,' ').trim();
const base=(v:string)=>normalize(v).replace(/\s*\((?:regular|large|combo|special)\)$/,'');
const generic=/^(?:(?:the|this|that|these|those|your|my|an?|some|all|both)\s+)*(?:options?|dishes?|meals?|food|matches|results|choices|alternatives?|recommendations?|items?|cart|order|delivery|price|total|subtotal|it|they|we|you|there)(?:\s+(?:in the (?:menu|catalogue|list)|above|below|listed|shown|here))?$/i;
export function groundedCatalogueWording(text:string,facts:unknown):boolean{
 const f=facts as NarrativeFacts;
 const rows=[...(f.options??[]),...(f.reviewedDishes??[]),...(f.comparedDishes??[]),...(f.plans??[]).flatMap(p=>p.items??[]),...(f.recovery?.proposal?.candidate?[f.recovery.proposal.candidate]:[])];
 const named=rows.filter((d):d is NamedFact&{name:string}=>typeof d.name==='string'&&!!d.name);
 if(f.details?.recommendedDish)named.push({name:f.details.recommendedDish});
 // ETAs are estimates, not a promise. Reject certainty language regardless
 // of whether its numeric value happened to occur in a verified receipt.
 if(/\b(?:definitely|certainly|guaranteed|for sure|without fail|exactly|promise(?:d)?)\b[^.!?\n]{0,80}\b(?:arriv(?:e|es|al)|deliver(?:y|ed)?|reach(?:es)?|minutes?|mins?)\b|\b(?:arriv(?:e|es|al)|deliver(?:y|ed)?|reach(?:es)?)\b[^.!?\n]{0,80}\b(?:definitely|certainly|guaranteed|for sure|without fail|exactly)\b/i.test(text))return false;
 if(/(?:पक्का|पक्की|ज़रूर|जरूर|गारंटी|ಖಚಿತವಾಗಿ|ಖಂಡಿತವಾಗಿ|ಗ್ಯಾರಂಟಿ)[^.!?।\n]{0,60}(?:मिनट|डिलीवरी|पहुँच|पहुंच|ನಿಮಿಷ|ವಿತರಣೆ|ತಲುಪ)|(?:मिनट|डिलीवरी|पहुँच|पहुंच|ನಿಮಿಷ|ವಿತರಣೆ|ತಲುಪ)[^.!?।\n]{0,60}(?:पक्का|पक्की|ज़रूर|जरूर|गारंटी|ಖಚಿತವಾಗಿ|ಖಂಡಿತವಾಗಿ|ಗ್ಯಾರಂಟಿ)/u.test(text))return false;
 if(!named.length&&!f.options&&!f.reviewedDishes&&!f.comparedDishes&&!f.plans&&!f.recovery)return true; // general food conversation
 const norm=text.normalize('NFKC').toLowerCase().replace(/[*_]/g,'');
 const hasName=(subject:string)=>named.some(d=>normalize(subject)===normalize(d.name)||normalize(subject)===base(d.name));
 const validSubject=(subject:string)=>{
  const s=normalize(subject).replace(/^\d+[.)]\s*/,'').replace(/^(?:yes,? |great,? |good news[:,]? )/,'').trim();
  return hasName(s)||generic.test(s)||/^(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|several|a few|some) (?:(?:verified|matching|available|great|good|eligible|vegetarian|jain|savoury|savory) ){0,3}(?:options|dishes|meals|matches|results|choices)$/.test(s)||s.split(/\s+(?:and|or)\s+|,\s*/).every(hasName);
 };
 // Bind simple positive availability/price assertions to a current verified
 // dish or a generic reference. Do not trust an unknown name just because
 // another sentence mentions a real option.
 for(const sentence of norm.split(/(?:[!?\n]|\.(?!\d)|;)+/)){
  const claim=sentence.trim().match(/^(.{1,100}?)\s+(?:is|are)\s+(?:currently\s+|also\s+|now\s+)?(?:available|in stock|on the menu)\b/);
  if(claim&&(!validSubject(claim[1])||!rows.length))return false;
  const price=sentence.trim().match(/^(.{1,100}?)\s+(?:costs?|is priced at)\s+₹/);
  if(price&&!validSubject(price[1]))return false;
  const rec=sentence.trim().match(/^(?:i (?:would |personally )?(?:recommend|suggest|pick)|you can try|try)\s+(.{1,100}?)(?=\s+(?:for\s+₹|at\s+₹|because|as (?:it|a)|from |which|is |with )|$)/);
  if(rec&&!validSubject(rec[1]))return false;
  const found=sentence.trim().match(/^(?:i found|we have|we found|i have found)\s+(.{1,100}?)(?=\s+(?:for\s+₹|at\s+₹|from |which|that |with |under |within |below )|$)/);
  const counted=found?.[1].match(/^(\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:(?:verified|matching|available|great|good|eligible|vegetarian|jain|savoury|savory) ){0,3}(?:options|dishes|meals|matches|results|choices)$/);
  if(counted&&f.options){
   const count=Number(counted[1])||['','one','two','three','four','five','six','seven','eight','nine','ten'].indexOf(counted[1]);
   if(count!==f.options.length)return false;
  }
  if(found&&!validSubject(found[1])&&!/^(?:(?:no|zero) (?:exact |matching |verified )?(?:options?|matches|dishes)|(?:an?|one) (?:conditional|verified|matching) (?:alternative|option|dish))\b/.test(found[1]))return false;
  // Single-subject price or ETA assertions: permit neither another dish's
  // value nor an unrelated budget/rating as that dish's delivered total.
  const subject=claim?.[1]??price?.[1];
  const row=subject?named.find(d=>normalize(subject)===normalize(d.name)||normalize(subject)===base(d.name)):undefined;
  if(row){
   const delivered=sentence.match(/₹\s*([\d,]+(?:\.\d+)?)\s*(?:total\s+)?(?:including|incl\.?|with)\s+delivery\b/);
   if(delivered&&row.totalIncludingDelivery!==undefined&&Number(delivered[1].replaceAll(',',''))!==row.totalIncludingDelivery)return false;
   const eta=sentence.match(/\b(?:estimated(?: delivery)?(?: time)?(?: of| is)?|arrives? in|takes? about)\s+(\d+)\s*(?:minutes?|mins?)\b/);
   if(eta&&row.eta!==undefined&&Number(eta[1])!==row.eta)return false;
  }
 }
 return true;
}
