'use client';
import {useEffect,useState,useRef,type FormEvent} from 'react';
import SecuritySettings from './security-settings';
import {normalizeAllergens,unsupportedAllergens,allergenLabel} from '../../../packages/guide/allergen-policy';
import {draftFromProfile,parseAllergens,changeDraftCity,deliveryAddressIssue,preparePreferenceUpdate,type CheckoutAddressDraft,type FoodProfile,type PreferenceDraft,type PreferenceUpdate,type Diet} from './preference-model';

const diets:{value:Diet;label:string;description:string;mark:string}[]=[
 {value:'veg',label:'Vegetarian',description:'No meat, fish or eggs',mark:'●'},
 {value:'nonveg',label:'Non-vegetarian',description:'All food categories',mark:'●'},
 {value:'jain',label:'Jain',description:'Jain-friendly dishes only',mark:'◆'},
 {value:'eggetarian',label:'Eggetarian',description:'Vegetarian food with eggs',mark:'◉'}
];
const suggestions=[['Peanuts','peanuts'],['Milk','milk'],['Gluten','gluten'],['Tree nuts','tree_nuts'],['Soy','soy'],['Eggs','eggs'],['Crustaceans','crustaceans'],['Sesame','sesame']];

type Props={profile:FoodProfile;checkoutAddressDraft?:CheckoutAddressDraft|null;cities:string[];token:string;busy:boolean;blocked:boolean;googleAvailable:boolean;mfaAvailable:boolean;onSave:(update:PreferenceUpdate)=>Promise<FoodProfile>;onLinkGoogle:()=>void;api:(path:string,token:string,method?:string,body?:unknown)=>Promise<any>;onToken:(token:string)=>void};
export default function PreferencesPage({profile,checkoutAddressDraft,cities,token,busy,blocked,googleAvailable,mfaAvailable,onSave,onLinkGoogle,api,onToken}:Props){
 const baseline=JSON.stringify(draftFromProfile(profile));
 const [draft,setDraft]=useState<PreferenceDraft>(()=>draftFromProfile(profile));
 const [saving,setSaving]=useState(false),[status,setStatus]=useState<'idle'|'saved'|'error'>('idle'),[error,setError]=useState('');
 const saveLock=useRef(false),addressInput=useRef<HTMLTextAreaElement>(null);
 useEffect(()=>{
  const next:PreferenceDraft=JSON.parse(baseline);
  setDraft(checkoutAddressDraft?{...next,address:checkoutAddressDraft.address}:next);
 },[baseline,checkoutAddressDraft]);
 const dirty=JSON.stringify(draft)!==baseline,disabled=busy||blocked||saving||profile.is_eval;
 const cityChanged=draft.city!==profile.city,addressIssue=deliveryAddressIssue(draft,profile,checkoutAddressDraft);
 const allergens=parseAllergens(draft.allergens);
 function change<K extends keyof PreferenceDraft>(name:K,value:PreferenceDraft[K]){
  setDraft(d=>({...d,[name]:value}));setStatus('idle');setError('');
 }
 function changeCity(city:string){
  setDraft(d=>changeDraftCity(d,city,profile,checkoutAddressDraft));setStatus('idle');setError('');
 }
 function addAllergen(value:string){
  if(!normalizeAllergens(allergens).includes(value))change('allergens',[...allergens,value].join(', '));
 }
 async function save(e:FormEvent){
  e.preventDefault();if(disabled||!dirty||saveLock.current)return;
  // Leave the button usable so missing address details produce actionable
  // validation instead of a silent disabled submit. Do not call the API.
  if(addressIssue){setError(addressIssue);setStatus('error');addressInput.current?.focus();return}
  let update:PreferenceUpdate;
  try{update=preparePreferenceUpdate(draft,profile,checkoutAddressDraft)}
  catch(e){setError((e as Error).message);setStatus('error');return}
  saveLock.current=true;setSaving(true);setStatus('idle');setError('');
  try{const saved=await onSave(update);setDraft(draftFromProfile(saved));setStatus('saved')}
  catch(e){setError((e as Error).message);setStatus('error')}
  finally{saveLock.current=false;setSaving(false)}
 }
 return <section className="content preferences-page">
  <div className="preferences-intro">
   <div><h2>Your preferences</h2><p>Personalize your food choices, delivery details and account security.</p></div>
   <div className="preferences-intro-icon" aria-hidden="true">⚙</div>
  </div>
  <div className="preferences-grid">
   <form className="preferences-form" onSubmit={save} noValidate>
    <article className="preferences-card">
     <div className="preferences-card-heading"><span className="preferences-icon" aria-hidden="true">◉</span><div><h3>Food preferences</h3><p>Genie and the menu use these settings when recommending food.</p></div></div>
     <fieldset disabled={disabled}>
      <legend>Dietary preference</legend>
      <div className="preferences-diets" role="radiogroup" aria-label="Dietary preference">
       {diets.map(d=><label key={d.value} className={'preferences-diet '+(draft.diet===d.value?'selected':'')}><input type="radio" name="diet" value={d.value} checked={draft.diet===d.value} onChange={()=>change('diet',d.value)}/><span aria-hidden="true" className={'diet-symbol '+d.value}>{d.mark}</span><span><strong>{d.label}</strong><small>{d.description}</small></span></label>)}
      </div>
      <label className="preferences-label">Allergens<input value={draft.allergens} onChange={e=>change('allergens',e.target.value)} placeholder="e.g. peanuts, milk, sesame" aria-describedby="allergen-hint" maxLength={1900}/></label>
      <p id="allergen-hint" className="preferences-hint">Separate allergens with commas. Synonyms such as curd, dahi and yogurt are treated as milk.</p>
      <div className="preferences-chips">{suggestions.map(([label,value])=>{const selected=normalizeAllergens(allergens).includes(value);return <button key={value} type="button" disabled={selected||disabled} onClick={()=>addAllergen(value)} className={selected?'selected':''}>{selected?'✓': '+'} {label}</button>})}</div>
      {allergens.length>0&&<p className="preferences-hint">Catalogue exclusions: {normalizeAllergens(allergens).map(allergenLabel).join(', ')}.</p>}{unsupportedAllergens(allergens).length>0&&<p className="preferences-hint" role="status">The official catalogue cannot verify {unsupportedAllergens(allergens).map(allergenLabel).join(', ')}. Ordering remains blocked for these exclusions.</p>}<div className="preferences-allergy-note"><span aria-hidden="true">ⓘ</span><span>Saved allergens and diet are enforced when adding dishes. Menu information cannot guarantee absence of cross-contact.</span></div>
     </fieldset>
    </article>
    <article className="preferences-card">
     <div className="preferences-card-heading"><span className="preferences-icon" aria-hidden="true">⌖</span><div><h3>Delivery & budget</h3><p>Set where you order and your default spending limit.</p></div></div>
     <fieldset disabled={disabled}>
      <div className="preferences-input-grid">
       <label className="preferences-label">Delivery city<select value={draft.city} onChange={e=>changeCity(e.target.value)}>{cities.map(c=><option key={c}>{c}</option>)}</select></label>
       <label className="preferences-label">Default order budget (₹)<input type="number" min="0.01" max="100000" step="0.01" required value={draft.budget} onChange={e=>change('budget',e.target.value)}/></label>
      </div>
      {cityChanged&&<div className="preferences-city-notice" role="status">
       <strong>Changing delivery city to {draft.city}</strong><span>Your address in {profile.city} will not be reused in a different city. Enter the new address below, or keep your saved city and save your other changes.</span>
       <button className="preferences-keep-city" type="button" onClick={()=>changeCity(profile.city)}>Keep {profile.city} delivery address</button>
      </div>}
      <label className="preferences-label">Delivery address<textarea ref={addressInput} required maxLength={300} rows={3} value={draft.address} onChange={e=>change('address',e.target.value)} placeholder={cityChanged?'House number, street, area in '+draft.city:'House number, street, area'} aria-invalid={Boolean(dirty&&addressIssue)} aria-describedby="delivery-address-hint"/></label>
      <p id="delivery-address-hint" className={'preferences-hint'+(dirty&&addressIssue?' preferences-address-required':'')}>{dirty&&addressIssue?addressIssue:cityChanged?'Delivery estimates reset to the new city centre until location coordinates are updated.':'Delivery estimates use the saved city and location data.'}</p>
     </fieldset>
    </article>
    <div className="preferences-actions">
     <div role="status" className={status==='saved'?'preferences-saved':'preferences-change-status'}>{status==='saved'?'✓ Preferences saved':dirty?(addressIssue?'Delivery address required':'Unsaved changes'):profile.is_eval?'Evaluation profile is read-only':'All changes saved'}</div>
     <div className="preferences-action-buttons"><button type="button" className="secondary" disabled={disabled||!dirty} onClick={()=>{setDraft(JSON.parse(baseline));setStatus('idle');setError('')}}>Discard changes</button><button type="submit" className="primary" disabled={disabled||!dirty}>{saving?'Saving…':'Save preferences'}</button></div>
    </div>
    {blocked&&<p className="preferences-hint" role="status">Complete the pending checkout or approval before changing food preferences.</p>}
    {status==='error'&&<p className="preferences-form-error" role="alert">{error}</p>}
   </form>
   <aside className="preferences-security">
    <h3 className="preferences-aside-heading">Account & security</h3>
    {!profile.is_eval&&<article className="preferences-card preferences-google">
     <div className="preferences-card-heading"><span className="preferences-icon google-icon" aria-hidden="true">G</span><div><h3>Google sign-in</h3><p>Use your Google account to sign in securely.</p></div></div>
     {profile.google_linked?<div className="preferences-linked">✓ Google account linked</div>:googleAvailable?<><button className="google-button" type="button" disabled={busy||blocked||saving} onClick={onLinkGoogle}><span className="google-letter">G</span>Link Google account</button><p className="preferences-hint">Link the Google account matching your existing email.</p></>:<p className="preferences-hint">Google sign-in is not configured on this server.</p>}
    </article>}
    {profile.is_eval?<article className="preferences-card"><h3>Evaluation account</h3><p className="preferences-hint">This account has a fixed profile for automated MCP testing.</p></article>:<SecuritySettings token={token} profile={profile} available={mfaAvailable} api={api} onToken={onToken}/>}
   </aside>
  </div>
 </section>
}
