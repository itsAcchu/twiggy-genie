export type LiveCartItem={cart_item_id:string;dish_id:string;name:string;restaurant_name:string;price:number;quantity:number;diet:string;jain_friendly?:boolean};
export type LiveCart={cart_id:string;version:number;items:LiveCartItem[];subtotal:number;delivery_fee:number;total:number;eta_minutes:number;budget:number;requires_high_value_approval:boolean};
export function cartDisplay(cart:LiveCart|null){
 const count=cart?.items.reduce((n,item)=>n+item.quantity,0)??0;
 const budget=cart?.budget??0,total=cart?.total??0;
 const remaining=Math.round((budget-total)*100)/100;
 return {count,remaining,overBudget:remaining<0,budgetPercent:budget>0?Math.max(0,Math.min(100,total/budget*100)):0};
}
