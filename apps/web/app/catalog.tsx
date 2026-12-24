'use client';
import {useEffect,useRef,useState} from 'react';
import {FoodImage,dishPhoto} from './food-image';

type Dish={dish_id:string;name:string;cuisine:string;diet:string;jain_friendly:boolean;spice_level:string;allergens:string[];allergen_data_complete:boolean;price:number;rating:number;eta_minutes:number;delivery_fee:number;total_price:number;restaurant_id:string;restaurant_name:string;eligible:boolean;reason:string|null;reason_detail?:string|null;variants?:Dish[]};
type DishDetails=Dish&{ingredients:string[];prep_time_minutes:number;restaurant_locality:string;restaurant_rating:number;is_open:boolean;distance_km:number};
type CatalogResponse={city:string;city_dishes:number;city_restaurants:number;cuisines:string[];total_matches:number;matching_menu_rows?:number;page:number;limit:number;results:Dish[]};
type Filters={diet:string;cuisine:string;spice_level:string;max_price:string;max_eta_minutes:string;min_rating:string;eligible_only:boolean;sort:string};
const defaults:Filters={diet:'all',cuisine:'',spice_level:'',max_price:'',max_eta_minutes:'',min_rating:'',eligible_only:false,sort:'recommended'};
const PAGE_SIZE=24;
const advancedKeys=['cuisine','max_price','max_eta_minutes','spice_level','min_rating'] as const;
const diets=[['all','All food'],['veg','Vegetarian'],['nonveg','Non-vegetarian'],['eggetarian','Egg'],['jain','Jain']];
const reasons:Record<string,string>={ALLERGEN_CONFLICT:'Allergen restriction or incomplete data',DIET_CONFLICT:'Does not match your diet',DISH_UNAVAILABLE:'Currently unavailable',RESTAURANT_CLOSED:'Restaurant closed',OUT_OF_RANGE:'Outside delivery range',BUDGET_EXCEEDED:'Above your profile budget'};
const money=(v:number)=>'₹'+Number(v).toLocaleString('en-IN',{maximumFractionDigits:2});
const pretty=(v:string)=>v.replaceAll('_',' ').replace(/^./,c=>c.toUpperCase());
function DishDialog({dish,details,loading,error,cart,busy,onClose,onAdd,onVariant}:{dish:Dish;details:DishDetails|null;loading:boolean;error:string;cart:any;busy:boolean;onClose:()=>void;onVariant:(d:Dish)=>void;onAdd:(d:Dish,quantity:number)=>Promise<boolean>}){
 const ref=useRef<HTMLDialogElement>(null);
 const [qty,setQty]=useState(1),[added,setAdded]=useState(false),[addError,setAddError]=useState('');
 useEffect(()=>{ref.current?.showModal()},[]);
 const d=details??dish,src=dishPhoto(d.name),other=cart?.items?.length>0&&cart.items[0].restaurant_id!==d.restaurant_id;
 return <dialog ref={ref} className="dish-dialog" aria-labelledby="dish-title" onCancel={onClose} onClick={e=>{if(e.target===e.currentTarget)onClose()}}>
  <div className="dish-dialog-inner"><button className="dish-close" aria-label="Close food details" onClick={onClose}>×</button>
  <div className="dish-scroll">
  <div className="dish-hero"><FoodImage key={d.name} name={d.name}/></div>
  <div className="dish-details">
  {src&&<p className="photo-credit">Photo: <a href={src.source} target="_blank" rel="noreferrer">{src.author}</a> · <a href={src.license==="Public domain"?src.source:src.license} target="_blank" rel="noreferrer">{src.license==="Public domain"?"Public domain":"Creative Commons"}</a> · illustrative</p>}<div className="dish-title-row"><h2 id="dish-title">{d.name}</h2><span className="dish-rating" aria-label={d.rating.toFixed(1)+' stars'}>★ {d.rating.toFixed(1)}</span></div><p className="restaurant-name">{d.restaurant_name}{details?' · '+details.restaurant_locality:''}</p>
  {dish.variants&&dish.variants.length>1&&<label className="dish-variant-label">Menu option <select aria-label="Choose menu option" value={dish.dish_id} disabled={busy} onChange={e=>{const next=dish.variants!.find(v=>v.dish_id===e.target.value);if(next)onVariant({...next,variants:dish.variants})}}>{dish.variants.map(v=><option key={v.dish_id} value={v.dish_id}>{money(v.price)} · {v.eta_minutes} min · {v.rating.toFixed(1)}★ · {pretty(v.spice_level)}{v.eligible?'':' · unavailable'} ({v.dish_id})</option>)}</select></label>}<div className="dish-tags"><span className="pill"><span aria-hidden="true" className={'diet-dot '+(d.diet==='nonveg'?'nonveg':d.diet==='eggetarian'?'egg':'veg')}/> {d.jain_friendly?'Jain-friendly':d.diet==='veg'?'Vegetarian':d.diet==='nonveg'?'Non-vegetarian':'Egg'}</span><span className="pill">{d.cuisine}</span><span className="pill">{pretty(d.spice_level)}</span></div>
  <div className="dish-metrics"><div><strong>{d.eta_minutes} min</strong><small>Delivery estimate</small></div><div><strong>{details?details.prep_time_minutes+' min':'—'}</strong><small>Preparation</small></div><div><strong>{details?details.distance_km+' km':'—'}</strong><small>Distance</small></div></div>
  {loading?<p role="status">Loading ingredients and restaurant details…</p>:error?<p className="error" role="alert">{error}</p>:<><h3>Ingredients</h3><div className="ingredient-list">{details?.ingredients.length?details.ingredients.map(i=><span key={i}>{i.replaceAll('_',' ')}</span>):<span>Full ingredient list not supplied.</span>}</div><h3>Allergen information</h3><p className={'dish-allergen '+(!d.allergen_data_complete||d.allergens.length?'has-warning':'')}>{!d.allergen_data_complete?'Allergen data is incomplete.':d.allergens.length?'Contains: '+d.allergens.join(', '):'No allergens listed in the organizer catalogue.'}</p><p className="dish-availability"><span className={'dish-open-dot '+(details?.is_open?'is-open':'')}/>{details?.is_open?'Restaurant open':'Restaurant closed'}<span className="dish-catalog-note"> · Simulated menu data</span></p></>}
  </div></div>
  <div className="dish-footer">
  {(!d.eligible||other)&&<p id="dish-blocked-reason" className="blocked-reason">{!d.eligible?(d.reason_detail??reasons[d.reason??'']??'Not available'):'Finish or clear your current restaurant cart first.'}</p>}
  <div className="dish-checkout"><div><strong>{money(d.price*qty)}</strong><small>Food subtotal · delivery {money(d.delivery_fee)} per order</small></div><div className="dish-qty"><button aria-label="Decrease quantity" disabled={qty<=1||busy} onClick={()=>setQty(q=>q-1)}>−</button><span key={qty} className="dish-quantity-value" aria-live="polite">{qty}</span><button aria-label="Increase quantity" disabled={qty>=100||busy} onClick={()=>setQty(q=>q+1)}>+</button></div></div>
  <button className="primary dish-add" aria-describedby={(!d.eligible||other)?'dish-blocked-reason':undefined} disabled={!details||loading||!!error||!d.eligible||other||busy} onClick={async()=>{setAddError('');setAdded(false);if(await onAdd(d,qty))setAdded(true);else setAddError('Could not add this quantity. Check your budget, cart restaurant and dietary restrictions.')}}>{busy?'Adding…':'Add '+qty+' to cart'}<span aria-hidden="true">→</span></button>{addError&&<p className="error" role="alert">{addError}</p>}{added&&<div className="catalog-notice" role="status">✓ Added to cart <button className="link" onClick={onClose}>Continue browsing</button></div>}
  </div></div>
 </dialog>
}
export default function Catalog({token,origin,profile,cart,busy,onAdd,onAsk}:{token:string;origin:string;profile:any;cart:any;busy:boolean;onAdd:(dish:Dish,quantity?:number)=>Promise<boolean>;onAsk:()=>void}){
 const [query,setQuery]=useState(''),[filters,setFilters]=useState<Filters>(defaults),[page,setPage]=useState(1),[data,setData]=useState<CatalogResponse|null>(null),[loading,setLoading]=useState(true),[error,setError]=useState(''),[adding,setAdding]=useState<string|null>(null),[notice,setNotice]=useState(''),[showFilters,setShowFilters]=useState(false),[refresh,setRefresh]=useState(0);
 const [selected,setSelected]=useState<Dish|null>(null),[details,setDetails]=useState<DishDetails|null>(null),[detailLoading,setDetailLoading]=useState(false),[detailError,setDetailError]=useState('');
 useEffect(()=>{if(!selected)return;const ctl=new AbortController();setDetails(null);setDetailError('');setDetailLoading(true);fetch(origin+'/api/catalog/'+encodeURIComponent(selected.dish_id),{headers:{Authorization:'Bearer '+token},signal:ctl.signal}).then(async r=>{if(!r.ok)throw Error('Could not load food details. Close and try again.');const d=await r.json();if(!ctl.signal.aborted)setDetails(d)}).catch(e=>{if(!ctl.signal.aborted)setDetailError(e.message)}).finally(()=>{if(!ctl.signal.aborted)setDetailLoading(false)});return()=>ctl.abort()},[selected,token,origin]);
 const resultTop=useRef<HTMLDivElement>(null);
 const goPage=(next:number)=>{setPage(next);resultTop.current?.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'})};
 const change=(key:keyof Filters,value:string|boolean)=>{setFilters(f=>({...f,[key]:value}));setPage(1)};
 const reset=()=>{setFilters(defaults);setQuery('');setPage(1)};
 useEffect(()=>{
  const ctl=new AbortController();setLoading(true);setError('');setNotice('');
  const timer=setTimeout(async()=>{
   try{
    const params=new URLSearchParams({query:query.trim(),diet:filters.diet,eligible_only:String(filters.eligible_only),sort:filters.sort,group_duplicates:'true',page:String(page),limit:String(PAGE_SIZE)});
    for(const key of ['cuisine','spice_level','max_price','max_eta_minutes','min_rating'] as const)if(filters[key])params.set(key,filters[key]);
    const r=await fetch(origin+'/api/catalog?'+params,{headers:{Authorization:'Bearer '+token},signal:ctl.signal});
    if(!r.ok)throw Error('Could not load the food catalogue. Please try again.');
    const body=await r.json();if(!ctl.signal.aborted)setData(body);
   }catch(e){if(!ctl.signal.aborted)setError((e as Error).message)}
   finally{if(!ctl.signal.aborted)setLoading(false)}
  },200);
  return()=>{clearTimeout(timer);ctl.abort()};
 },[token,origin,query,filters,page,profile?.city,profile?.diet,profile?.budget,profile?.allergens?.join(','),profile?.latitude,profile?.longitude,refresh]);
 const add=async(d:Dish,quantity=1)=>{setAdding(d.dish_id);setNotice('');try{if(await onAdd(d,quantity)){setNotice(d.name+' added to your cart.');return true}return false}finally{setAdding(null)}};
 const activeCount=Object.entries(filters).filter(([k,v])=>v!==defaults[k as keyof Filters]).length;
 const advancedCount=advancedKeys.filter(k=>filters[k]!==defaults[k]).length;
 const filterChips=advancedKeys.flatMap(key=>{const v=filters[key];if(!v)return [];return [{key,label:key==='max_price'?'Up to ₹'+v:key==='max_eta_minutes'?'Within '+v+' min':key==='min_rating'?v+'★ and above':pretty(v)}]});
 const pageCount=Math.max(1,Math.ceil((data?.total_matches??0)/(data?.limit??PAGE_SIZE)));
 return <section className="catalog">
  <div className="catalog-hero">
   <div className="hero-copy"><span className="hero-location">⌖ {profile?.city??'Your city'}</span><h1>Good food.<br/>Your way.</h1><p>Explore the menu or let Genie find something that fits your taste and preferences.</p><button className="hero-action" onClick={onAsk}>✳ Ask Genie <span>→</span></button></div>
   <div className="hero-art" aria-hidden="true"/>
  </div>
  <div className="discovery-heading"><div><h2>Explore food</h2><p>{data?data.city_dishes+' dishes across '+data.city_restaurants+' local restaurants':'Discover your local restaurants'}</p></div><button className="secondary" onClick={()=>setRefresh(v=>v+1)} disabled={loading} aria-label="Refresh catalogue">↻</button></div>
  <div className="catalog-filter-card" role="region" aria-label="Food search and filters">
  <div className="catalog-search"><span className="catalog-search-icon" aria-hidden="true"/><input aria-label="Search food or restaurants" maxLength={120} placeholder="Search dishes, cuisines, restaurants…" value={query} onChange={e=>{setQuery(e.target.value);setPage(1)}}/>{query&&<button aria-label="Clear search" className="link" onClick={()=>{setQuery('');setPage(1)}}>Clear</button>}</div>
  <div className="diet-tabs" aria-label="Filter by diet">{diets.map(([value,label])=><button key={value} aria-pressed={filters.diet===value} className={filters.diet===value?'chosen':''} onClick={()=>change('diet',value)}>{value==='veg'||value==='jain'?<span className="diet-dot veg"/>:value==='nonveg'?<span className="diet-dot nonveg"/>:value==='eggetarian'?<span className="diet-dot egg"/>:null}{label}</button>)}</div>
  <div className="catalog-controls"><button className={'secondary catalog-filter-toggle'+(showFilters||advancedCount?' is-active':'')} aria-expanded={showFilters} aria-controls="catalog-advanced-filters" onClick={()=>setShowFilters(v=>!v)}><span className="catalog-filter-icon" aria-hidden="true"><i/><i/><i/></span>Filters {advancedCount>0&&<span className="catalog-filter-count">{advancedCount}</span>}<span aria-hidden="true">{showFilters?'−':'+'}</span></button><label className="eligible-checkbox"><input type="checkbox" checked={filters.eligible_only} onChange={e=>change('eligible_only',e.target.checked)}/> Matches my profile</label><label className="sort-label">Sort by<select aria-label="Sort dishes" value={filters.sort} onChange={e=>change('sort',e.target.value)}><option value="recommended">Recommended</option><option value="rating">Top rated</option><option value="price_asc">Price: low to high</option><option value="price_desc">Price: high to low</option><option value="eta">Fastest delivery</option></select></label></div>
  {showFilters&&<div className="filter-panel" id="catalog-advanced-filters"><label>Cuisine<select value={filters.cuisine} onChange={e=>change('cuisine',e.target.value)}><option value="">All cuisines</option>{data?.cuisines.map(c=><option key={c}>{c}</option>)}</select></label><label>Meal total, including delivery<select value={filters.max_price} onChange={e=>change('max_price',e.target.value)}><option value="">Any price</option>{[150,200,300,500,1000].map(p=><option value={p} key={p}>Up to ₹{p}</option>)}</select></label><label>Delivery time<select value={filters.max_eta_minutes} onChange={e=>change('max_eta_minutes',e.target.value)}><option value="">Any time</option>{[15,25,30,45,60].map(n=><option key={n} value={n}>Within {n} min</option>)}</select></label><label>Spice level<select value={filters.spice_level} onChange={e=>change('spice_level',e.target.value)}><option value="">Any spice level</option>{['mild','medium','hot','extra_hot'].map(s=><option value={s} key={s}>{pretty(s)}</option>)}</select></label><label>Minimum rating<select value={filters.min_rating} onChange={e=>change('min_rating',e.target.value)}><option value="">Any rating</option>{[3,4,4.5].map(r=><option key={r} value={r}>{r} stars and above</option>)}</select></label><button className="link" onClick={reset}>Reset filters</button></div>}
  {filterChips.length>0&&<div className="catalog-active-filters" aria-label="Applied filters">{filterChips.map(({key,label})=><button type="button" key={key} onClick={()=>change(key,'')} aria-label={'Remove filter '+label}>{label}<span aria-hidden="true">×</span></button>)}</div>}
  </div>
  <div ref={resultTop} className="catalog-result-line"><span role="status">{loading?'Finding dishes…':data?data.total_matches.toLocaleString('en-IN')+' matching dishes'+(data.matching_menu_rows!==data.total_matches?' · '+data.matching_menu_rows+' menu options':''):''}</span><small>Illustrative food photos</small>{(activeCount>0||query)&&<button className="link" onClick={reset}>Clear all</button>}</div>
  {notice&&<div className="catalog-notice" role="status">✓ {notice}</div>}
  {error?<div className="catalog-empty" role="alert"><h3>Catalogue unavailable</h3><p>{error}</p><button className="secondary" onClick={()=>setRefresh(v=>v+1)}>Try again</button></div>:loading?<div className="food-grid" aria-busy="true">{Array.from({length:12},(_,i)=><div className="food-skeleton" key={i}/>)}</div>:!data?.results.length?<div className="catalog-empty"><h3>No dishes match these filters</h3><p>Try another search or broaden your filters. Your profile restrictions still apply at checkout.</p><button className="secondary" onClick={reset}>Reset filters</button></div>:<><div className="food-grid">{data.results.map(d=>{

   const quantity=cart?.items?.find((i:any)=>i.dish_id===d.dish_id)?.quantity??0;
   const otherRestaurant=cart?.items?.length>0&&cart.items[0].restaurant_id!==d.restaurant_id;
   const blocked=!d.eligible||otherRestaurant;
   const status=!d.eligible?(d.reason_detail??reasons[d.reason??'']??'Not available'):otherRestaurant?'Finish or clear your current restaurant cart first':'Available to order';
   return <article className="food-card" key={d.dish_id} onClick={()=>setSelected(d)}>
    <div className={'food-card-top '+(d.diet==='nonveg'?'meat-tone':d.diet==='eggetarian'?'egg-tone':'veg-tone')}>
     <FoodImage name={d.name} className="food-photo"/>
     <span className="food-diet"><span className={'diet-dot '+(d.diet==='nonveg'?'nonveg':d.diet==='eggetarian'?'egg':'veg')}/>{d.jain_friendly?'Jain-friendly':d.diet==='veg'?'Veg':d.diet==='nonveg'?'Non-veg':'Egg'}</span>
     <span className="rating">★ {d.rating.toFixed(1)}</span>
    </div>
    <div className="food-body">
     <div className="food-identity">
      <h3><button className="food-detail-link" onClick={e=>{e.stopPropagation();setSelected(d)}}>{d.name}</button></h3>
      <p className="restaurant-name" title={d.restaurant_name}>{d.restaurant_name}</p>
     </div>
     <div className="food-meta food-flavour"><span>{d.cuisine}</span><span className="food-spice">{pretty(d.spice_level)}</span></div>
     <div className="food-meta food-delivery"><span><span aria-hidden="true">◷</span> {d.eta_minutes} min</span><span>{money(d.total_price)} incl. delivery</span></div>
     <p className={'allergen-line '+(!d.allergen_data_complete||d.allergens.length?'has-allergens':'')}>{!d.allergen_data_complete?'Allergen data incomplete':d.allergens.length?'Contains: '+d.allergens.map(a=>a.replaceAll('_',' ')).join(', '):'No listed allergens'}</p>
     <div className="food-bottom">
      <strong>{money(d.price)}</strong>
      <button className="add-food" disabled={busy||!!adding||((d.variants?.length??0)<=1&&blocked)} onClick={e=>{e.stopPropagation();if((d.variants?.length??0)>1)setSelected(d);else void add(d)}}>{(d.variants?.length??0)>1?'Choose ('+d.variants!.length+')':adding===d.dish_id?'Adding…':quantity?'Add one · '+quantity+' in cart':'+ Add'}</button>
     </div>
     <div className={'food-availability '+(blocked?'is-blocked':'is-available')}><span aria-hidden="true"/><small className={blocked?'blocked-reason':undefined}>{status}</small></div>
    </div>
   </article>
  })}</div><nav className="pagination" aria-label="Catalogue pages"><button className="secondary" disabled={page<=1} onClick={()=>goPage(page-1)}>← Previous</button><span>Page {page} of {pageCount}</span><button className="secondary" disabled={page>=pageCount} onClick={()=>goPage(page+1)}>Next →</button></nav></>}
  {selected&&<DishDialog key={selected.dish_id} dish={selected} details={details?.dish_id===selected.dish_id?details:null} loading={detailLoading||(!detailError&&details?.dish_id!==selected.dish_id)} error={detailError} cart={cart} busy={busy||!!adding} onClose={()=>setSelected(null)} onVariant={setSelected} onAdd={add}/>}
 </section>
}
