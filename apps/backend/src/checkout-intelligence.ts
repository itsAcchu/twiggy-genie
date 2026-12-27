// Exact, bounded checkout phrases. Model output cannot grant placement consent.
// A request with no active preview is a request to review, never to place.
const clean=(s:string)=>s.normalize('NFKC').toLowerCase().replace(/[’‘]/g,"'").trim().replace(/[.!?]+$/,'').trim().replace(/\s+/g,' ');
export function explicitConfirmation(message:string):boolean{
 return !message.includes('?')&&/^(?:(?:yes[, ]+|ok(?:ay)?[, ]+)?(?:now |please |go ahead and )*(?:confirm|place|submit) (?:my|the|this) order(?: now| please)?|(?:now |please )?confirm (?:my|the|this) checkout(?: now)?|go ahead and (?:confirm|place) (?:my|the|this) order)$/.test(clean(message));
}
export function declineCheckout(message:string):boolean{
 const t=clean(message).replace(/^(?:wait|hold on)[, ]+(?=(?:please )?(?:dont|don't|do not)\b)/,'').replace(/^dont\b/,"don't").replace(/^please dont\b/,"please don't").replace(/^i (?:have not|haven't|did not|didn't) (?:approved|approve|confirmed|confirm|authorized|authorize) (?:this|it|the order|my order)[.!;,]\s+(?=(?:please )?(?:do not|don't)\b)/,'');
 return /^(?:(?:please )?(?:don't|do not|don't yet|do not yet) (?:place|confirm|submit|process) (?:my |the |this )?order(?: yet| now| right now| please)?|(?:please )?(?:hold|pause|stop) (?:my |the |this )?(?:checkout|order)(?: for now)?|(?:please )?cancel (?:my |the |this )?(?:checkout|order preview)|(?:not yet|hold off|wait)(?: please)?)$/.test(t);
}
export function stalePreviewRequest(message:string):boolean{
 return /^(?:please )?(?:confirm|approve|accept|use) (?:the |my )?(?:previous|prior|earlier|old|older) (?:order preview|checkout preview|checkout quote|preview|quote)$/.test(clean(message));
}
export function latestOrderQuestion(message:string):boolean{
 return /^(?:(?:what (?:was|is)|what's) (?:my |the )?(?:last|latest|most recent) order|(?:show|view|tell me about|check|list) (?:me )?(?:my |the )?(?:last|latest|most recent) order|what did i order last(?: time)?)$/.test(clean(message));
}
export function trackingScope(message:string):'session'|'account'|'context'|null{
 const t=clean(message);
 if(/^(?:track|where(?:'s| is)|what(?:'s| is) the status of) (?:my |the )?(?:last|latest|previous|most recent) order$/.test(t))return 'account';
 if(/^(?:track|where(?:'s| is)|what(?:'s| is) the status of) (?:my |the )?order (?:from|in) this (?:chat|conversation|session)$/.test(t)||/^track this order$/.test(t))return 'session';
 if(/^(?:where(?:'s| is) my order|track (?:my|the) order|(?:what is |what's )?(?:my )?order status|is my order on the way)$/.test(t))return 'context';
 return null;
}
export function quantityAlternativeRequest(message:string):boolean{
 return /^(?:(?:yes[, ]+|okay[, ]+|please )?(?:show|find|suggest|give) (?:me )?(?:some )?cheaper (?:alternatives|options|dishes)|(?:yes[, ]+)?cheaper (?:alternatives|options))$/.test(clean(message));
}
