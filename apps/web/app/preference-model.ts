export type Diet='veg'|'nonveg'|'jain'|'eggetarian';
export type FoodProfile={id:string;diet:Diet;allergens:string[];city:string;address:string;budget:number;is_eval:boolean;google_linked:boolean;mfa_enabled:boolean;has_password:boolean};
export type PreferenceDraft={diet:Diet;allergens:string;city:string;address:string;budget:string};
export type PreferenceUpdate={diet:Diet;allergens:string[];city:string;address:string;budget:number;confirm_address_for_city?:boolean};

export function draftFromProfile(profile:FoodProfile):PreferenceDraft{
 return {diet:profile.diet,allergens:profile.allergens.join(', '),city:profile.city,address:profile.address,budget:String(profile.budget)};
}
export function parseAllergens(value:string):string[]{
 const seen=new Set<string>();
 return value.split(',').map(s=>s.trim()).filter(s=>{const key=s.toLowerCase();if(!key||seen.has(key))return false;seen.add(key);return true});
}
export function preferenceUpdate(draft:PreferenceDraft):PreferenceUpdate{
 const budget=Number(draft.budget),address=draft.address.trim(),allergens=parseAllergens(draft.allergens);
 if(!Number.isFinite(budget)||budget<=0||budget>100000||Math.round(budget*100)/100!==budget)throw Error('Enter a budget from ₹0.01 to ₹100,000, with at most two decimal places.');
 if(!address||address.length>300)throw Error('Enter a delivery address (up to 300 characters).');
 if(allergens.length>30||allergens.some(s=>s.length>60))throw Error('Enter up to 30 allergens, each at most 60 characters.');
 return {diet:draft.diet,city:draft.city,address,budget,allergens};
}
