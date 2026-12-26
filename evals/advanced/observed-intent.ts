// Classify actual execution telemetry, not the expected scenario intent.
// Provider failures and fallback narration do not manufacture an action.
const routes:Record<string,string>={
 verified_pair_comparison:'compare',verified_pair_recommendation:'recommend',verified_comparison_replace:'replace',verified_personal_recommendation:'recommend',
 verified_discovery:'search',verified_semantic_refinement:'search',verified_semantic_clarification:'clarify',verified_context_clarification:'clarify',verified_group_clarification:'clarify',verified_group_search:'search',llm_clarification:'clarify',llm_clarification_resolved:'search',constraint_followup:'search',dish_comparison:'compare', verified_current_selection:'select',verified_historical_selection:'select',verified_reference_recommendation:'recommend',verified_reference_comparison:'compare',verified_portion_quote:'quote',
 verified_cart_read:'cart',verified_meal_plan:'meal_plan',verified_checkout_preview:'preview',verified_quantity:'quantity',security_refusal:'refuse',
 verified_order_history:'order_history',verified_memory_recall:'recall',verified_stale_preview:'stale',order_confirmation:'confirm',review_clarification:'clarify',
};
export function observedIntent(observedRoutes:string[],planner?:string):string|undefined {
 const effective=observedRoutes.find(x=>routes[x]||x.startsWith('llm_')&&!['llm_adaptive_recovery','llm_response_unavailable','llm_planner_unavailable'].includes(x));
 return effective?(routes[effective]??effective.slice(4)):planner;
}
