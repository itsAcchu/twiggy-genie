import {readFileSync} from 'node:fs';
const root=new URL('../',import.meta.url);
const read=n=>JSON.parse(readFileSync(new URL('official/'+n+'.json',root),'utf8'));
export function normalizeOfficial(){
const restaurants=read('restaurants'),dishes=read('dishes'),intents=read('intents');
const byId=new Map(restaurants.map(r=>[r.id,r]));
// The organizer supplies allergens, not full ingredients, individual dish cuisines or fees.
// Keep the supplied taxonomy and do not invent ingredient lists.
const normalizedRestaurants=restaurants.map(r=>({id:r.id,name:r.name,city:r.city,locality:r.city,latitude:r.lat,longitude:r.lng,cuisines:[r.cuisine],rating:r.rating,rating_count:0,opening_time:r.open_hours.split('-')[0],closing_time:r.open_hours.split('-')[1],delivery_radius_km:10,delivery_fee_paise:2000,is_active:r.is_open,description:r.description,price_band:r.price_band}));
const spice=['mild','mild','medium','medium','hot','extra_hot'];
const normalizedDishes=dishes.map(d=>({id:d.id,restaurant_id:d.restaurant_id,name:d.name,cuisine:byId.get(d.restaurant_id).cuisine,diet:d.veg_type==='egg'?'eggetarian':d.veg_type,jain_friendly:d.jain_friendly,spice_level:spice[d.spice_level],official_spice_level:d.spice_level,ingredients:[],allergens:d.allergens,allergen_data_complete:Array.isArray(d.allergens),price_paise:d.price*100,prep_time_minutes:d.prep_minutes,rating:d.rating,is_available:true,description:''}));
return {restaurants:normalizedRestaurants,dishes:normalizedDishes,evaluation_intents:intents};
}
