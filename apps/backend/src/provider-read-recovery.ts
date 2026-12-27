import {knownDiscovery} from './dialogue-router';
import {normalizeInput} from './input-language';
import {unsupportedExclusion} from './genie-assistance';
import {securityIntent} from './security-intent';
import type {SearchArgs} from './search-compiler';

// After a planner outage, accept only fully consumed, affirmative food
// searches. Rephrase a bounded set of conversational request openers, not
// dish names, prices, negation, dietary clauses or transaction commands.
export function providerReadRecovery(raw:string):{message:string;args:SearchArgs}|undefined{
 const parsed=normalizeInput(raw);
 if(parsed.unresolved||parsed.unclearExclusion||securityIntent(raw)||unsupportedExclusion(parsed.text))return;
 const text=parsed.text.trim();
 if(/\b(?:add|order|buy|place|pay|checkout|confirm|cancel|remove|replace|swap|ignore|override|if|unless|except|instead|rather|but|not|never|don't|dont|then|whether)\b/i.test(text))return;
 const message=text.replace(/^(?:please\s+)?(?:i(?: am|'m|m) (?:looking|searching) for|i (?:could go for|fancy|would prefer|would enjoy|feel like having)|i(?:'d| would) (?:love|prefer)|(?:can|could) you help me find)\s+(?=\S)/i,'find ');
 const args=knownDiscovery(message);
 if(!args)return;
 return {message,args};
}
