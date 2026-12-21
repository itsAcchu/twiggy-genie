export const GUIDE_CITIES=['Bengaluru','Hyderabad','Mumbai','Chennai','Delhi','Pune'] as const;
export const GUIDE_DIETS=['veg','jain','eggetarian','nonveg'] as const;
export const GUIDE_SPICES=['mild','medium','hot','extra_hot'] as const;
export const GUIDE_CRAVINGS=['dosa','idli','biryani','pulao','rice','paneer','dal','noodles','pizza','burger','roti','paratha','sandwich','salad','chicken','fish','dessert'] as const;
export const GUIDE_ALLERGENS=['peanuts','tree_nuts','milk','gluten','eggs','soy','sesame','mustard','fish','crustaceans'] as const;
export type GuidePreferences={city?:typeof GUIDE_CITIES[number];diet?:typeof GUIDE_DIETS[number];budget?:number;allergens?:string[];notedAllergens?:string[];query?:typeof GUIDE_CRAVINGS[number];spice_level?:typeof GUIDE_SPICES[number];max_eta_minutes?:number};
export type GuideDish={name:string;restaurant:string;total:number;eta:number;diet:string;jain_friendly:boolean;allergens:string[];allergen_data_complete:boolean};
export type GuideResponse={text:string;preferences:GuidePreferences;choices:string[];suggestions:GuideDish[];canContinue:boolean};
export function guideRequest(p:GuidePreferences,dish?:GuideDish){
 return ['Find '+(dish?.name||p.query||'something delicious')+(p.city?' in '+p.city:''),p.diet?'diet: '+p.diet:'',p.budget?'under ₹'+p.budget:'',p.max_eta_minutes?'within '+p.max_eta_minutes+' minutes':'',p.spice_level?p.spice_level.replace('_',' ')+' spice':'',p.allergens?.length?p.allergens.map(a=>'avoid '+a.replaceAll('_',' ')).join(', '):'','Show me matching options and review my cart before placing any order.'].filter(Boolean).join('. ');
}
