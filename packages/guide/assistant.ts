/** Data-only events shared by the chat server and both authenticated chat views. */
export type GenieSuggestion={dish_id:string;name:string;restaurant_name:string;restaurant_id?:string;rating?:number;recommended_reason?:string;distance_km?:number;quantity?:number;price:number;total_price:number;eta_minutes:number;diet:string;jain_friendly:boolean;spice_level:string;allergens:string[];allergen_data_complete:boolean;evidence?:DecisionEvidence};
export type GenieAction='home'|'cart'|'orders'|'profile'|'mcp';
export const genieQuickPrompts=[
 {label:'Plan a meal',message:'Plan dinner for two people with a starter and main course',icon:'✳'},
 {label:'My usual',message:'Find my usual',icon:'♡'},
 {label:'Meal for now',message:'What should I eat right now?',icon:'◷'},
 {label:'Weather picks',message:'Suggest food for this weather',icon:'☀'},
 {label:'How to order?',message:'How do I order food?',icon:'?'},
 {label:'Under ₹300',message:'Suggest meals under ₹300',icon:'₹'},
 {label:'Nearby restaurants',message:'Which restaurants are near me?',icon:'⌖'},
 {label:'Quick delivery',message:'A quick lunch in 25 minutes',icon:'◷'},
 {label:'Vegetarian',message:'Find spicy vegetarian food',icon:'◉'},
 {label:'Jain-friendly',message:'Find something Jain-friendly',icon:'♧'},
 {label:'Track order',message:'Where is my order?',icon:'⌖'},
 {label:'Payment help',message:'How do I pay for my order?',icon:'▤'},
 {label:'My cart',message:'Show my cart',icon:'▣'},
] as const;

export type MealCourse='starter'|'main'|'dessert';
export type MealRequest={people:number;courses:MealCourse[];course_quantities?:Partial<Record<MealCourse,number>>;spice_level?:'mild'|'medium'|'hot'|'extra_hot'};
export type DecisionEvidence={budget:number;etaLimit?:number;diet:string;excluded:string[];catalogueAllergensChecked:boolean;dietVerified:boolean;exclusionsVerified:boolean};
export type MealPlan={label:'value'|'fastest'|'rating';restaurant_name:string;items:(GenieSuggestion&{course:MealCourse})[];subtotal:number;delivery_fee:number;total:number;eta_minutes:number;rating:number;cart_version:number;expires_at:string;evidence:DecisionEvidence};
