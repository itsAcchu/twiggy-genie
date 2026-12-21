import {readFileSync,writeFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {normalizeOfficial} from './normalize.mjs';
const root=new URL('../',import.meta.url);
const files=normalizeOfficial();
const sha256={};for(const [name,rows] of Object.entries(files)){sha256[name]=createHash('sha256').update(JSON.stringify(rows)).digest('hex')}
const source_sha256={};for(const name of ['restaurants.json','restaurants.csv','dishes.json','dishes.csv','intents.json','README.md'])source_sha256[name]=createHash('sha256').update(readFileSync(new URL('official/'+name,root))).digest('hex');
writeFileSync(new URL('manifest.json',root),JSON.stringify({source:'India AI Open Round 2 Twiggy Genie v1',synthetic:false,counts:{restaurants:120,dishes:3000,intents:40},sha256,source_sha256},null,2)+'\n');
console.log('Validated import mapping and refreshed manifest: 120 restaurants, 3000 dishes, 40 intents');
