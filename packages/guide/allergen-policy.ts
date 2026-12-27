const norm=(x:string)=>x.normalize('NFKC').trim().toLowerCase().replace(/[\s-]+/g,'_');
export const allergenAliases:Record<string,string>={peanut:'peanuts',penut:'peanuts',penuts:'peanuts',peanutes:'peanuts',peanutz:'peanuts',peantus:'peanuts',groundnut:'peanuts',groundnuts:'peanuts',milk_products:'milk',dairy:'milk',egg:'eggs',wheat:'gluten',tree_nut:'tree_nuts',shellfish:'crustaceans',nuts:'tree_nuts',cashew:'tree_nuts',cashews:'tree_nuts',almond:'tree_nuts',almonds:'tree_nuts',shrimp:'crustaceans',prawn:'crustaceans',prawns:'crustaceans',soya:'soy',curd:'milk',yogurt:'milk',yoghurt:'milk',paneer:'milk',cheese:'milk',butter:'milk',ghee:'milk',buttermilk:'milk',cream:'milk',whey:'milk',casein:'milk',dahi:'milk',doodh:'milk',mosaru:'milk',haalu:'milk',moongfali:'peanuts',moongphali:'peanuts',mungfali:'peanuts',mungphali:'peanuts',kadalekayi:'peanuts',anda:'eggs',ande:'eggs',kaju:'tree_nuts',badam:'tree_nuts',til:'sesame',ellu:'sesame',machhli:'fish',machli:'fish',meenu:'fish',nariyal:'coconut',sarson:'mustard',sasive:'mustard','दही':'milk','दूध':'milk','डेयरी':'milk','पनीर':'milk','मूंगफली':'peanuts','मूँगफली':'peanuts','अंडा':'eggs','अंडे':'eggs','काजू':'tree_nuts','बादाम':'tree_nuts','गेहूं':'gluten','ग्लूटेन':'gluten','सोया':'soy','तिल':'sesame','सरसों':'mustard','मछली':'fish','नारियल':'coconut','ಮೊಸರು':'milk','ಹಾಲು':'milk','ಡೈರಿ':'milk','ಪನೀರ್':'milk','ಕಡಲೆಕಾಯಿ':'peanuts','ಮೊಟ್ಟೆ':'eggs','ಗೋಡಂಬಿ':'tree_nuts','ಬಾದಾಮಿ':'tree_nuts','ಗೋಧಿ':'gluten','ಗ್ಲೂಟನ್':'gluten','ಸೋಯಾ':'soy','ಎಳ್ಳು':'sesame','ಸಾಸಿವೆ':'mustard','ಮೀನು':'fish','ತೆಂಗಿನಕಾಯಿ':'coconut'};
export const normalizeAllergens=(a:string[])=>[...new Set(a.flatMap(x=>['nuts','nut','all_nuts'].includes(norm(x))?['peanuts','tree_nuts']:[(Object.hasOwn(allergenAliases,norm(x))?allergenAliases[norm(x)]:norm(x))]).filter(Boolean))].sort();
// Only these seven categories are declared by the official v1 dataset.
export const catalogueAllergenCoverage=['crustaceans','eggs','gluten','milk','peanuts','soy','tree_nuts'] as const;
const coveredAllergens=new Set<string>(catalogueAllergenCoverage);
export const unsupportedAllergens=(a:string[])=>normalizeAllergens(a).filter(x=>!coveredAllergens.has(x));

// English/roman phrases are shared by the deterministic search and constraint parser.
// Coconut is intentionally left to the unknown-ingredient clarification in discovery.
export function exclusionPattern(includeCoconut=false){
 const keys=[...Object.keys(allergenAliases),...catalogueAllergenCoverage,'nuts','nut','all_nuts','fish','sesame','mustard',...(includeCoconut?['coconut']:[])];
 return [...new Set(keys.filter(k=>/^[a-z_]+$/.test(k)&&(includeCoconut||allergenAliases[k]!=='coconut')))].sort((a,b)=>b.length-a.length).map(k=>k.replaceAll('_','[ _-]+')).join('|');
}
export const allergenLabel=(value:string)=>value.replaceAll('_',' ');
export function allergenBlock(exclusions:string[],declared:string[],complete:boolean):string|null{
 const a=normalizeAllergens(exclusions),unsupported=unsupportedAllergens(a),matches=a.filter(x=>normalizeAllergens(declared).includes(x));
 if(unsupported.length)return 'Catalogue cannot verify: '+unsupported.map(allergenLabel).join(', ')+'. Ordering blocked.';
 if(matches.length)return 'Contains excluded allergen: '+matches.map(allergenLabel).join(', ')+'.';
 if(a.length&&!complete)return 'Allergen data incomplete; cannot verify your exclusions.';
 return null;
}
