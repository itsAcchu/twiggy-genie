import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeInput} from '../apps/backend/src/input-language';
import {normalizeActionLanguage,contextualIntent,contextualMealHints} from '../apps/backend/src/action-language';
import {normalizeMealPhrases} from '../apps/backend/src/meal-phrases';
import {resolveMealAction} from '../apps/backend/src/meal-action-routing';
import {mealFollowup} from '../apps/backend/src/meal-dialogue';
import {cartArithmeticRequest} from '../apps/backend/src/cart-quantity';
import {cartReadRequest} from '../apps/backend/src/conversation-routing';
import {declineCheckout,explicitConfirmation} from '../apps/backend/src/checkout-intelligence';
import {unsupportedExclusion,guideReply,subjectiveFoodReply} from '../apps/backend/src/genie-assistance';
import {semanticRefinement} from '../apps/backend/src/semantic-refinement';
import {conversationGoal} from '../apps/backend/src/conversation-goal';
import {mealDiscoveryPreference} from '../apps/backend/src/meal-discovery-ranking';
import {resolveDishName} from '../apps/backend/src/search-compiler';
import type {MealRequest} from '../packages/guide/assistant';
const normalize=(s:string)=>normalizeMealPhrases(normalizeActionLanguage(normalizeInput(s).text));
test('culinary code-switches and comparative Hinglish route without a model',()=>{
 for(const q of ['thoda kam teekha aur sasta chahiye','kam tikha and sasta chaahiye'])assert.deepEqual([...semanticRefinement(normalize(q))!],['lessHeat','cheaper']);
 assert.equal(contextualIntent(normalize('actually north indian khane ka mann hai ab')),'cuisine');
 assert.equal(contextualIntent(normalize('south indian khaane ka mann hai aaj')),'cuisine');
 assert.equal(contextualIntent(normalize('nah yaar kuch alag dikhao')),'surprise');
 assert.equal(contextualIntent(normalize('bhai kuch naya batao')),'surprise');
 assert(!contextualIntent(normalize('bhai kuch naya batao and add it')));
});
test('counted meal slang and preserving edits retain quantities, pinning and read-only quote',()=>{
 const full=resolveMealAction(normalize('we are 3 ppl, need 3 main courses and 2 starters under 900 including delivery'),[]);
 assert(full?.kind==='new');assert.equal(full.request.people,3);assert.deepEqual(full.request.course_quantities,{main:3,starter:2});
 const old:MealRequest=full.request;
 const edit=mealFollowup('actually make it 1 starter and keep everything else same',old);
 assert.equal(edit?.kind,'edit');assert.deepEqual(edit?.request.course_quantities,{main:3,starter:1});
 const heat='can you make the mains less spicy without changing the starter?';
 assert(!unsupportedExclusion(heat));assert.equal(mealFollowup(heat,edit?.request)?.kind,'locked_main');
 assert.equal(mealFollowup('tell me the complete bill with delivery',old)?.kind,'quote');
 assert(cartReadRequest('tell me the complete bill with delivery'));
 assert(unsupportedExclusion('make the mains less spicy without changing the starter and no ajwain'));
 assert.equal(mealFollowup('make the mains less spicy without changing the starter and place the order',old),null);
 assert.equal(mealFollowup('make the mains less spicy without changing the starter',{...old,courses:['starter','main','dessert']}),null);
});
test('remaining budget and negative checkout never become write authority',()=>{
 assert.equal(cartArithmeticRequest('how much money is left in my budget?')?.kind,'balance');
 for(const q of ['wait dont place the order yet','Hold on, do not confirm my order now.','please dont submit the order']){assert(declineCheckout(q),q);assert(!explicitConfirmation(q));}
 assert(!declineCheckout('wait dont place the order yet and add food'));
 assert(!cartArithmeticRequest('how much money is left in my budget and order it?'));
});
test('novelty, relative delivery, value and location are scoped read-only requests',()=>{
 assert.equal(conversationGoal('something similar but faster delivery')?.kind,'similar_faster');
 assert.equal(contextualIntent('anything good closer to my place?'),'nearby');
 assert.equal(contextualIntent("show me something you haven't suggested before"),'surprise');
 assert.equal(contextualIntent('surprise me with something that feels worth the money'),'surprise');
 assert(contextualMealHints('surprise me with something that feels worth the money').affordable);
 assert(!contextualIntent('surprise me with something worth the money and add it'));
});
test('subjective fallback, guarantee refusal and hunger typo stay honest',()=>{
 const r=subjectiveFoodReply("salary hasn't come yet, had a long day and want something comforting but not too heavy",'en');
 assert(r?.preservePreview);assert(!r?.suggestions);
 assert.match(guideReply('can you guarantee it has absolutely no peanuts?','en')!.text,/cannot guarantee/);
 assert( mealDiscoveryPreference(['bro im starvingg need smthng veg under 280 bucks','not too spcy and no penuts pls']));
 assert(!mealDiscoveryPreference(['im starvingg','show me desserts']));
});

test('full transliteration alias requires exact catalogue evidence and cannot override a literal dish',()=>{
 const names=['Pav Bhaji (Large)','Masala Dosa','Dal Makhani'];
 assert(resolveDishName('pav bajji',names)?.matches(names[0]));
 assert(!resolveDishName('pav bajji',names.slice(1)));
 assert(resolveDishName('pav bajji',[...names,'Pav Bajji'])?.matches('Pav Bajji'));
 assert(!resolveDishName('bajji',names));
});
