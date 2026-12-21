import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {normalizeOfficial} from './normalize.mjs';
const root=new URL('../',import.meta.url),read=n=>JSON.parse(readFileSync(new URL(n+'.json',root),'utf8')),hash=x=>createHash('sha256').update(x).digest('hex');
const {restaurants:r,dishes:d,evaluation_intents:e}=normalizeOfficial(),m=read('manifest');
for(const [name,rows,count] of [['restaurants',r,120],['dishes',d,3000],['evaluation_intents',e,40]]){assert.equal(rows.length,count);assert.equal(new Set(rows.map(x=>x.id)).size,count);assert.equal(hash(JSON.stringify(rows)),m.sha256[name])}
for(const [name,digest] of Object.entries(m.source_sha256))assert.equal(hash(readFileSync(new URL('official/'+name,root))),digest);
const rawR=read('official/restaurants'),rawD=read('official/dishes');assert.deepEqual(e,read('official/intents'));
const ids=new Map(r.map(x=>[x.id,x]));const cityCounts={};
for(const [i,x] of r.entries()){const raw=rawR[i];assert.equal(x.id,raw.id);assert.match(x.id,/^R\d{3}$/);assert.equal(x.is_active,raw.is_open);assert.equal(x.description,raw.description);assert.equal(d.filter(y=>y.restaurant_id===x.id).length,25);cityCounts[x.city]=(cityCounts[x.city]??0)+1}
assert.equal(Object.keys(cityCounts).length,6);assert(Object.values(cityCounts).every(n=>n===20));assert.equal(r.filter(x=>!x.is_active).length,9);
for(const [i,x] of d.entries()){const raw=rawD[i];assert.equal(x.id,raw.id);assert.match(x.id,/^D\d{4}$/);assert(ids.has(x.restaurant_id));assert.equal(x.restaurant_id,raw.restaurant_id);assert.equal(x.price_paise,raw.price*100);assert.equal(x.official_spice_level,raw.spice_level);assert.equal(x.diet,raw.veg_type==='egg'?'eggetarian':raw.veg_type);assert.equal(x.jain_friendly,raw.jain_friendly);assert.deepEqual(x.allergens,raw.allergens);assert.deepEqual(x.ingredients,[]);if(x.jain_friendly)assert.equal(x.diet,'veg')}
assert.equal(d.filter(x=>x.jain_friendly).length,768);assert.equal(d.filter(x=>x.diet==='veg').length,2032);assert.equal(d.filter(x=>x.diet==='nonveg').length,775);assert.equal(d.filter(x=>x.diet==='eggetarian').length,193);
console.log('PASS: official file hashes, exact IDs, foreign keys, counts, prices, dietary/allergen labels, closure flags and all 40 intents');
