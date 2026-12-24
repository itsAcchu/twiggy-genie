// Parse a private invite without visiting a pasted URL or sending its host to
// the API. The server still authenticates the UUID + city + expiry.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export function parseGroupInvite(value:string):string|null{
 const input=value.trim();if(uuid.test(input))return input.toLowerCase();
 try{const url=new URL(input,'https://twiggy.invalid');if(url.protocol!=='https:'&&url.protocol!=='http:')return null;const id=url.searchParams.get('group');return id&&uuid.test(id)?id.toLowerCase():null}catch{return null}
}
export type SharedGroup={id:string;owner:boolean;closed:boolean;city:string;expires_at:string;items:{contribution_id:string;dish_id:string;name:string;quantity:number;own:boolean;price:number;restaurant_name:string}[];total:number;subtotal:number;own_subtotal:number;contributors:number;host_budget?:number;delivery_fee:number;restaurant_id?:string};
export function groupPortions(group:SharedGroup){return group.items.reduce((a,i)=>({all:a.all+i.quantity,own:a.own+(i.own?i.quantity:0)}),{all:0,own:0})}
