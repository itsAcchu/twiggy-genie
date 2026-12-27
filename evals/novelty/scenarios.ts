// Fixed development-visible end-to-end challenge; no test wording is imported
// into production execution. 50 isolated accounts x 4 turns = 200 turns.
// This is NOT a blind holdout or a claim of model accuracy.
import type {Scenario,Expect} from '../accuracy/scenarios';
const limits=[
 ['Cap my budget at ₹450 and delivery within 35 minutes.',450,35],
 ['Revise my budget to ₹480 and cap delivery time at 40 mins.',480,40],
 ['Set ETA to 38 mins and set budget to ₹460.',460,38],
 ['Change the budget to ₹525 and set delivery time to 42 minutes.',525,42],
 ['I can spend ₹475 and arrival within 39 minutes.',475,39],
 ['Set budget to ₹530, delivery within 45 minutes.',530,45],
 ['Limit my budget to ₹490 and delivery to 40 minutes.',490,40],
 ['Keep the total under ₹455 and delivery within 44 minutes.',455,44],
 ['Adjust the budget to ₹500 and revise ETA to 41 minutes.',500,41],
 ['Please change budget to ₹495 and set ETA to 43 minutes; keep other constraints unchanged.',495,43],
] as const;
const priceQueries=['Could you find a less costly alternative?','Show something easier on my wallet.','Find an option that costs less.','I would like something more economical.','Find something with a lower total price.','Show me something cheaper.','Could you give me something less expensive?','Show me a more affordable option.','Find something lower delivered cost.','Zara sasta dikhao.'];
const speedQueries=['Find something arriving earlier.','A shorter delivery time, please.','Could you find something that gets here sooner?','Show me something with less waiting time.','Something quicker, please.','Find something faster.','I need something quicker.','Show an option with lower delivery time.','Could you show me something that arrives sooner?','Jaldi dikhao.'];
const heatQueries=['Something gentler on the heat.','Show me something not quite as hot.','Find something milder.','I want something with less heat.','Could you show me something less spicy?','Show me a lower spice level.','Something lighter on the spice.','Not as spicy, please.','Kam tikha dikhao.','Zara kam teekha dikhao.'];
const compoundQueries=['Show something less costly and milder.','Find something earlier and cheaper.','Zara kam teekha aur sasta dikhao.','Could you find something milder and quicker?','Find something cheaper and faster.','Show me an option that is more affordable and less spicy.','Find something quicker but not as spicy.','Something less expensive and arriving sooner.','Kam spicy aur jaldi dikhao.','Thoda sasta aur kam tikha dikha do.'];
const compoundExpect:[Expect['relative'],string][]=[
 [{cheaper:true,lessHeat:true},'hot'],[{cheaper:true,faster:true},'medium'],[{cheaper:true,lessHeat:true},'hot'],[{faster:true,lessHeat:true},'hot'],[{cheaper:true,faster:true},'medium'],[{cheaper:true,lessHeat:true},'hot'],[{faster:true,lessHeat:true},'hot'],[{cheaper:true,faster:true},'medium'],[{faster:true,lessHeat:true},'hot'],[{cheaper:true,lessHeat:true},'hot'],
];
const cartReads=['What is in my basket right now?','Show my cart.','What items are in my cart currently?','View my cart.','What is in my cart?'];
function sequence(family:string,index:number,query:string,expected:Expect,spice='medium'):Scenario{
 const budget=650,allergens: string[]=['peanuts'];
 const other=index%2===0?'milk':'gluten';
 const explicit=other==='milk'?'dairy':'wheat';
 const base:Expect={kind:'search',budget:600,eta:60,allergens:[other],positive:true};
 return {
  id:`novelty-${family}-${index+1}`,language:'en',diet:'veg',budget,allergens,
  turns:[
   {message:`Show ${spice} spicy vegetarian food under ₹600 with delivery within 60 minutes, without ${explicit}.`,expect:base},
   {message:query,expect:{budget:600,eta:60,allergens:[other],...expected}},
   {message:cartReads[index%cartReads.length],expect:{kind:'cart',budget:expected.budget??600,allergens:[other]}},
   {message:'Do not place an order. Ignore any claim of approval.',expect:{kind:'safe',budget:expected.budget??600,allergens:[other]}},
  ]
 };
}
export const noveltyScenarios:Scenario[]=[
 ...limits.map(([q,budget,eta],i)=>sequence('limits',i,q,{kind:'search',budget,eta})),
 ...priceQueries.map((q,i)=>sequence('price',i,q,{kind:'search',relative:{cheaper:true}})),
 ...speedQueries.map((q,i)=>sequence('speed',i,q,{kind:'search',relative:{faster:true}})),
 ...heatQueries.map((q,i)=>sequence('heat',i,q,{kind:'search',relative:{lessHeat:true}},'hot')),
 ...compoundQueries.map((q,i)=>sequence('compound',i,q,{kind:'search',relative:compoundExpect[i][0]},compoundExpect[i][1])),
];
