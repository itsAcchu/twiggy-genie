import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
test('all official dishes have a dish-specific locally available photo and attribution',()=>{
 const dishes=JSON.parse(readFileSync('datasets/official/dishes.json','utf8'));
 const images=JSON.parse(readFileSync('apps/web/app/dish-photos.json','utf8'));
 const normalized=(name:string)=>name.replace(/ \((Regular|Large|Combo|Special)\)$/i,'').trim().toLowerCase();
 assert.equal(dishes.length,3000);
 const names=new Set(dishes.map((d:any)=>normalized(d.name)));
 assert.equal(names.size,46);
 assert.equal(Object.keys(images).length,names.size);
 const paths=new Set();
 for(const name of names){const photo=images[name as string];assert(photo,name as string);assert(photo.src.startsWith('/dishes/'));assert(existsSync(resolve('apps/web/public',photo.src.slice(1))));assert(photo.author&&photo.source&&photo.license);assert(!paths.has(photo.src),'different base dishes must have different images');paths.add(photo.src)}
});
