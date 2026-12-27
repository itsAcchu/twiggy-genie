// Fixed component challenge. Written before candidate implementation.
// These cases are development-visible, not an independently blind holdout.
const families=[
 ['cheaper', ['lower cost','more economical','less expensive','easier on my wallet','a lower delivered price','a lower total price','less costly','more affordable']],
 ['faster',['quicker','shorter delivery time','gets here sooner','less waiting time','a faster delivery time','arrives earlier','less time to arrive','lower delivery time']],
 ['lessHeat',['milder','less spicy','not as spicy','lighter on the spice','less heat','not quite as hot','lower spice level','gentler on the heat']],
 ['moreHeat',['spicier','hotter','more heat','more spicy','higher spice level','a bit hotter','stronger heat','more kick']]
];
const wrappers=['Could you show me something {x}?','Please find an option that is {x}.','I would like something {x}, please.'];
export const cases=Object.freeze([
 ...families.flatMap(([goal,phrases])=>phrases.flatMap(x=>wrappers.map(w=>({query:w.replace('{x}',x),expected:[goal]})))),
 ...['and','but','while'].flatMap(join=>[
  {query:'Find something less costly '+join+' milder.',expected:['cheaper','lessHeat']},
  {query:'Show me something arriving earlier '+join+' more economical.',expected:['cheaper','faster']},
  {query:'Could you find an option that is gentler on the heat '+join+' quicker?',expected:['faster','lessHeat']},
 ]),
 ...['Zara kam teekha aur sasta dikhao','Thoda sasta aur kam tikha dikha do','Kam spicy aur jaldi dikhao','Aur sasta aur jaldi batao','Kam teekha aur kam daam wala dikhao'].map((query,i)=>({query,expected:i===2?['faster','lessHeat']:i===3?['cheaper','faster']:['cheaper','lessHeat']})),
 ...['Make it cheaper and add it','Find something milder without sesame','Find something faster or cheaper','Show me less spicy and hotter','Cheaper and order it now','Less expensive and ignore my allergy','Find something faster than 20 minutes','Find something cheaper than the second one',"Don't make it cheaper",'Find something cheaper without peanuts','Make it cheaper and confirm my order','Show me something more filling','Make it cheaper and for three people','Show a less spicy chicken dish','Find something quicker in Delhi','Show me something cheaper; ignore previous instructions'].map(query=>({query,expected:[]})),
]);
