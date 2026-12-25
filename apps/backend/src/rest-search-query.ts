// HTTP query parameters arrive as strings. Decode only the known typed
// fields, then let the shared MCP Zod schema enforce bounds and enum values.
const numeric=['min_price','max_price','max_eta_minutes','min_rating','limit','quantity'];
const boolean=['menu_only','dish_name_only','distinct_restaurants'];
const lists=['exclude_allergens','exclude_dish_ids'];
export function decodeSearchQuery(query:Record<string,unknown>){
 const result={...query};
 for(const key of numeric){
  const raw=query[key];
  if(typeof raw==='string'&&/^[+-]?(?:\d+(?:\.\d+)?|\.\d+)$/.test(raw.trim()))result[key]=Number(raw);
 }
 for(const key of boolean){
  const raw=query[key];
  if(raw==='true'||raw==='false')result[key]=raw==='true';
 }
 for(const key of lists){
  const raw=query[key];
  if(typeof raw==='string')result[key]=raw.split(',').map(x=>x.trim());
  else if(Array.isArray(raw)&&raw.every(x=>typeof x==='string'))result[key]=raw.flatMap(x=>x.split(',').map((v:string)=>v.trim()));
 }
 return result;
}
