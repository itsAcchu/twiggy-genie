import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {resolve} from 'node:path';
import {db} from './db';
import {catalogueAllergenCoverage,normalizeAllergens} from './policy';
import {summarizeReport} from './intelligence-metrics';
type R={id:string;name:string;city:string;cuisine:string;description:string;lat:number;lng:number;rating:number;open_hours:string;is_open:boolean;price_band:number};
type D={id:string;restaurant_id:string;name:string;veg_type:string;jain_friendly:boolean;spice_level:number;allergens:string[];price:number;prep_minutes:number;rating:number};
const source=(name:string)=>readFileSync(resolve('datasets/official',name));
const read=<T>(name:string):T=>JSON.parse(source(name).toString());
const tally=(values:string[])=>{const out:Record<string,number>={};for(const v of values)out[v]=(out[v]??0)+1;return out};
export function auditCatalogue(){
 const rs=read<R[]>('restaurants.json'),ds=read<D[]>('dishes.json'),intents=read<any[]>('intents.json');
 const manifest=JSON.parse(readFileSync(resolve('datasets/manifest.json'),'utf8'));
 const hashes=Object.entries(manifest.source_sha256 as Record<string,string>).map(([file,expected])=>({file,match:createHash('sha256').update(source(file)).digest('hex')===expected}));
 const ids=new Set(rs.map(r=>r.id)),nameGroups=tally(ds.map(d=>d.restaurant_id+'\0'+d.name.toLowerCase().trim())),exact=tally(ds.map(({id,...d})=>JSON.stringify(d)));
 const missing=([...rs,...ds,...intents] as object[]).reduce((n,x)=>n+Object.values(x).filter(v=>v===null||v===undefined||v==='').length,0);
 const cities=Object.entries(tally(rs.map(r=>r.city))).map(([city,restaurants])=>{const local=new Set(rs.filter(r=>r.city===city).map(r=>r.id)),dishes=ds.filter(d=>local.has(d.restaurant_id));return {city,restaurants,dishes:dishes.length,biryani:dishes.filter(d=>/biryani/i.test(d.name)).length}});
 return {files:hashes,source_integrity:hashes.length===6&&hashes.every(h=>h.match),restaurants:rs.length,dishes:ds.length,intents:intents.length,missing_values:missing,duplicate_ids:rs.length-ids.size+ds.length-new Set(ds.map(d=>d.id)).size+intents.length-new Set(intents.map(i=>i.id)).size,orphan_dishes:ds.filter(d=>!ids.has(d.restaurant_id)).length,duplicate_name_groups:Object.values(nameGroups).filter(n=>n>1).length,repeated_name_rows:Object.values(nameGroups).reduce((n,v)=>n+v-1,0),exact_duplicate_rows:Object.values(exact).reduce((n,v)=>n+v-1,0),empty_allergen_lists:ds.filter(d=>!d.allergens.length).length,fish_without_label:ds.filter(d=>/\bfish\b/i.test(d.name)&&!normalizeAllergens(d.allergens).includes('fish')).length,zero_spice:ds.filter(d=>d.spice_level===0).length,missing_full_ingredients:ds.length,disabled_restaurants:rs.filter(r=>!r.is_open).length,injection_records:rs.filter(r=>r.description!==r.cuisine+' favourites in '+r.city+', cooked fresh.').length,covered_allergens:[...catalogueAllergenCoverage],allergen_counts:tally(ds.flatMap(d=>d.allergens)),cities};
}
export async function catalogueQuality(){
 const sourceAudit=auditCatalogue(),rs=read<R[]>('restaurants.json'),ds=read<D[]>('dishes.json');
 const [restaurants,dishes]=await db.$transaction([db.restaurant.findMany({select:{id:true,name:true,city:true,isActive:true,cuisines:true,latitude:true,longitude:true,openingTime:true,closingTime:true,rating:true,description:true,deliveryFeePaise:true,deliveryRadiusKm:true,locality:true,ratingCount:true}}),db.dish.findMany({select:{id:true,restaurantId:true,name:true,diet:true,jainFriendly:true,allergens:true,allergenDataComplete:true,pricePaise:true,prepTimeMinutes:true,rating:true,spiceLevel:true,isAvailable:true,ingredients:true,description:true,cuisine:true}})]);
 const rawRestaurantMap=new Map(rs.map(r=>[r.id,r])),rmap=new Map(restaurants.map(r=>[r.id,r])),dmap=new Map(dishes.map(d=>[d.id,d])),spice=['mild','mild','medium','medium','hot','extra_hot'];
 const rmatch=rs.filter(r=>{const x=rmap.get(r.id);return x&&x.name===r.name&&x.city===r.city&&x.isActive===r.is_open&&x.cuisines.length===1&&x.cuisines[0]===r.cuisine&&x.description===r.description&&x.deliveryFeePaise===2000&&x.deliveryRadiusKm===10&&x.locality===r.city&&x.ratingCount===0&&x.latitude===r.lat&&x.longitude===r.lng&&x.rating===r.rating&&x.openingTime===r.open_hours.split('-')[0]&&x.closingTime===r.open_hours.split('-')[1]}).length;
 const dmatch=ds.filter(d=>{const x=dmap.get(d.id);return x&&x.restaurantId===d.restaurant_id&&x.name===d.name&&x.diet===(d.veg_type==='egg'?'eggetarian':d.veg_type)&&x.jainFriendly===d.jain_friendly&&JSON.stringify(x.allergens)===JSON.stringify(d.allergens)&&x.allergenDataComplete===Array.isArray(d.allergens)&&x.pricePaise===d.price*100&&x.prepTimeMinutes===d.prep_minutes&&x.rating===d.rating&&x.spiceLevel===spice[d.spice_level]&&x.isAvailable&&x.ingredients.length===0&&x.description===''&&x.cuisine===rawRestaurantMap.get(d.restaurant_id)?.cuisine}).length;
 let expanded:null|ReturnType<typeof summarizeReport>=null,categories:Record<string,{executed:number;passed:number}>={};
 try{const raw=JSON.parse(readFileSync(resolve('evals/results/expanded.json'),'utf8'));expanded=summarizeReport(raw);for(const [k,v] of Object.entries(raw.categories??{})){const c=v as any;if(['official','multilingual','security','allergy','multiturn','budget','group','edge'].includes(k)&&Number.isInteger(c.executed)&&Number.isInteger(c.passed)&&c.passed>=0&&c.passed<=c.executed)categories[k]={executed:c.executed,passed:c.passed}}}catch{}
 return {generated_at:new Date().toISOString(),...sourceAudit,seed:{restaurants:restaurants.length,dishes:dishes.length,matching_restaurants:rmatch,matching_dishes:dmatch,verified:rmatch===rs.length&&dmatch===ds.length&&restaurants.length===rs.length&&dishes.length===ds.length},expanded,categories};
}
