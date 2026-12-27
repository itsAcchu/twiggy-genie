'use client';
import type {GenieMessage,GenieTool} from './genie-content';
import GroupPage from './group-page';
import AppHeader from './app-header';
import IntelligencePage from './intelligence-page';
import McpPage from './mcp-page';
import McpConsent from './mcp-consent';
import PreferencesPage from './preferences-page';
import LiveCartPanel from './live-cart';
import {showsLiveCart,workspaceClass} from './workspace-layout';
import type {PreferenceUpdate} from './preference-model';
import GenieChatPage from './genie-chat-page';
import type {GenieAction} from '../../../packages/guide/assistant';
import Catalog from './catalog';
import CartPage from './cart-page';
import OrderHistory from './order-history';
import {newerOrder} from './order-history-model';
import Landing from './landing';
import FloatingGenie from './floating-genie';
import GenieLanguageSelector from './genie-language-selector';
import type {GenieLanguage} from '../../../packages/guide/languages';
import {PasswordFields} from './security-settings';
import {strongPassword} from '../../../packages/security/password';
import DeliveryMap from './delivery-map';
import {openRazorpay,RazorpayProof} from './razorpay';
import {useEffect,useState,useRef,FormEvent} from 'react';
type Msg=GenieMessage;
type Tool=GenieTool;
type TrackingConnection='connecting'|'live'|'retrying'|'complete';
const orderStatuses=['PLACED','ACCEPTED','PREPARING','OUT_FOR_DELIVERY','DELIVERED'];
const terminal=(status:string|undefined)=>status==='DELIVERED'||status==='CANCELLED';
const statusLabel=(status:string)=>status.replaceAll('_',' ').toLowerCase().replace(/^./,c=>c.toUpperCase());
function OrderTimeline({order,connection}:{order:any;connection:TrackingConnection}){
 return <div className="order-timeline" aria-live="polite">
  <div className="tracking-heading"><strong>{statusLabel(order.status)}</strong><span className={'tracking-state '+connection}>{terminal(order.status)?'Final status':connection==='live'?'Live updates':connection==='retrying'?'Reconnecting…':'Connecting…'}</span></div>
  <ol>{orderStatuses.map(s=>{const event=order.events?.find((e:any)=>e.status===s);return <li key={s} className={event?'complete':'pending'}><span aria-hidden="true">{event?'✓':'○'}</span><span>{statusLabel(s)}</span>{event?.at&&<time dateTime={event.at}>{new Date(event.at).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',second:'2-digit'})}</time>}</li>})}</ol>
  {order.status==='CANCELLED'&&<p>Order cancelled.{order.events?.find((e:any)=>e.status==='CANCELLED')?.at&&<> · {new Date(order.events.find((e:any)=>e.status==='CANCELLED').at).toLocaleTimeString('en-IN',{timeZone:'Asia/Kolkata',hour:'2-digit',minute:'2-digit',second:'2-digit'})} IST</>}</p>}
  {!terminal(order.status)&&<small>Original delivery estimate: {order.eta_minutes} min · accelerated simulation</small>}
 </div>
}
const origin=process.env.NEXT_PUBLIC_API_URL??'';
const cities=['Bengaluru','Hyderabad','Mumbai','Chennai','Delhi','Pune'];
async function api(path:string,token:string,method='GET',body?:unknown){const r=await fetch(origin+path,{method,headers:{'Content-Type':'application/json',...(token?{Authorization:'Bearer '+token}:{})},...(body!==undefined?{body:JSON.stringify(body)}:{})});const j=await r.json();if(!r.ok){const err=new Error(j.message??'Request failed') as Error&{status:number;retryAfter:number};err.status=r.status;err.retryAfter=Number(r.headers.get('Retry-After')??0);throw err}return j}
async function stream(path:string,token:string,body:unknown,onEvent:(e:string,d:any)=>void,signal?:AbortSignal){const response=await fetch(origin+path,{method:body===undefined?'GET':'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token,Accept:'text/event-stream'},...(body!==undefined?{body:JSON.stringify(body)}:{}),signal});if(!response.ok)throw new Error('Request failed: '+response.status);const reader=response.body!.getReader();const decoder=new TextDecoder();let buffer='';try{while(true){const {done,value}=await reader.read();if(done)break;buffer+=decoder.decode(value,{stream:true});const chunks=buffer.split('\n\n');buffer=chunks.pop()??'';for(const chunk of chunks){const event=chunk.split('\n').find(x=>x.startsWith('event: '))?.slice(7),data=chunk.split('\n').find(x=>x.startsWith('data: '))?.slice(6);if(event&&data)onEvent(event,JSON.parse(data))}}}finally{reader.releaseLock()}}
export default function Home(){
 const [groupInvite,setGroupInvite]=useState('');
 const [mcpConnect,setMcpConnect]=useState('');
 const [ordersLoading,setOrdersLoading]=useState(true),[ordersError,setOrdersError]=useState(''),[ordersRefresh,setOrdersRefresh]=useState(0);
 const [notices,setNotices]=useState<{id:string;text:string}[]>([]);const lastStatuses=useRef(new Map<string,string>());
 const [responseLanguage,setResponseLanguage]=useState<GenieLanguage>('en');
 const [checkoutAddressDraft,setCheckoutAddressDraft]=useState<{address:string;needsDetails:boolean}|null>(null);
 const [token,setToken]=useState(''),[ready,setReady]=useState(false),[mode,setMode]=useState<'login'|'register'|'forgot'|'reset'|'mfa'>('register'),[tab,setTab]=useState('home'),[profile,setProfile]=useState<any>(null),[cart,setCart]=useState<any>(null),[orders,setOrders]=useState<any[]>([]),[messages,setMessages]=useState<Msg[]>([]),[traces,setTraces]=useState<Tool[]>([]),[input,setInput]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[preview,setPreview]=useState<any>(null),[manual,setManual]=useState(false),[high,setHigh]=useState(false),[externalApproval,setExternalApproval]=useState(false),[conversation,setConversation]=useState<string|undefined>(),[authForm,setAuthForm]=useState({email:'',password:'',diet:'veg',city:'Bengaluru',allergens:'',budget:'500',address:''}),[tracked,setTracked]=useState<any>(null),[trackingOpen,setTrackingOpen]=useState<string|null>(null),[connection,setConnection]=useState<TrackingConnection>('connecting'),[confirmPassword,setConfirmPassword]=useState(''),[showPassword,setShowPassword]=useState(false),[resetToken,setResetToken]=useState(''),[mfaChallenge,setMfaChallenge]=useState(''),[mfaCode,setMfaCode]=useState(''),[authNotice,setAuthNotice]=useState(''),[mfaAvailable,setMfaAvailable]=useState(false),[resetAvailable,setResetAvailable]=useState(false),[googleAvailable,setGoogleAvailable]=useState(false),[googleOnboarding,setGoogleOnboarding]=useState(false),[authWait,setAuthWait]=useState<Record<string,number>>({}),[authNow,setAuthNow]=useState(0),[paymentEnabled,setPaymentEnabled]=useState(false),[paymentProof,setPaymentProof]=useState<(RazorpayProof&{confirmation_id:string})|null>(null);const oauthHandled=useRef(false);const chatRequest=useRef<AbortController|null>(null);const commerceLock=useRef(false);
 useEffect(()=>{
  if(oauthHandled.current)return;oauthHandled.current=true;
  const connect=new URLSearchParams(window.location.search).get('mcp_connect')??sessionStorage.getItem('twiggy-mcp-connect')??'';
  if(/^[A-Za-z0-9_-]{43}$/.test(connect)){sessionStorage.setItem('twiggy-mcp-connect',connect);setMcpConnect(connect);setMode('login');const url=new URL(window.location.href);url.searchParams.delete('mcp_connect');window.history.replaceState(null,'',url.pathname+url.search+url.hash)}
  const invite=new URLSearchParams(window.location.search).get('group')??sessionStorage.getItem('twiggy-group')??'';if(/^[a-f0-9-]{36}$/i.test(invite)){sessionStorage.setItem('twiggy-group',invite);setGroupInvite(invite);setTab('group');const url=new URL(window.location.href);url.searchParams.delete('group');window.history.replaceState(null,'',url.pathname+url.search+url.hash)}
  setToken(sessionStorage.getItem('twiggy-token')??'');setReady(true);setAuthNow(Date.now());
  api('/api/auth/google/config','').then(v=>setGoogleAvailable(v.enabled)).catch(()=>{});
  api('/api/auth/security/config','').then(v=>{setMfaAvailable(v.mfa);setResetAvailable(v.reset)}).catch(()=>{});
  const reset=new URLSearchParams(window.location.hash.slice(1)).get('reset');
  if(reset){setResetToken(reset);setMode('reset');setToken('');sessionStorage.removeItem('twiggy-token');window.history.replaceState(null,'','/')}
  const callback=new URLSearchParams(window.location.search).get('google');
  if(callback==='error'){setError('Google sign-in was cancelled or could not be verified. Try again.');window.history.replaceState(null,'','/')}
  if(callback==='complete'){
   setBusy(true);
   api('/api/auth/google/complete','','POST',{}).then(result=>{
    if(result.onboarding){setGoogleOnboarding(true);setMode('register');setAuthForm(f=>({...f,email:result.email,password:''}));setToken('');sessionStorage.removeItem('twiggy-token')}
    else {acceptAuth(result);window.history.replaceState(null,'','/')}
   }).catch(e=>{setError(e.message);window.history.replaceState(null,'','/')}).finally(()=>setBusy(false));
  }
 },[]);
 useEffect(()=>{const until=Math.max(0,...Object.values(authWait));if(until<=Date.now())return;const t=setInterval(()=>{const now=Date.now();setAuthNow(now);if(now>=until)clearInterval(t)},1000);return()=>clearInterval(t)},[authWait]);
 const waitKey=googleOnboarding?'google':mode,authRemaining=Math.max(0,Math.ceil(((authWait[waitKey]??0)-authNow)/1000));
 function acceptAuth(result:any){
  if(result.mfa_required&&result.challenge){sessionStorage.removeItem('twiggy-token');setToken('');setMfaChallenge(result.challenge);setMode('mfa');setMfaCode('')}
  else if(result.token){sessionStorage.setItem('twiggy-token',result.token);setToken(result.token);setMfaChallenge('');setMfaCode('')}
  else throw Error('Sign-in could not be completed. Start again.');
  setGoogleOnboarding(false);setAuthForm(f=>({...f,password:''}));setConfirmPassword('');setShowPassword(false);
 }
 function switchAuth(next:'login'|'register'|'forgot'|'reset'|'mfa'){setMode(next);setError('');setAuthNotice('');setGoogleOnboarding(false);setAuthForm(f=>({...f,password:''}));setConfirmPassword('');setShowPassword(false);setMfaChallenge('');setMfaCode('');setResetToken('')}
 function rotateToken(next:string){sessionStorage.setItem('twiggy-token',next);setToken(next)}
 function rememberAuthLimit(e:unknown,key:string){const err=e as Error&{status?:number;retryAfter?:number};if(err.status===429){const until=Date.now()+Math.max(1,err.retryAfter||60)*1000;setAuthWait(w=>({...w,[key]:until}));setAuthNow(Date.now())}setError(err.message)}
 async function linkGoogle(){try{setBusy(true);setError('');const result=await api('/api/auth/google/link/start',token,'POST',{});window.location.assign(result.url)}catch(e){setError((e as Error).message);setBusy(false)}}

 const refresh=async(t=token)=>{try{const [p,c]=await Promise.all([api('/api/profile',t),api('/api/cart',t)]);if(t!==sessionStorage.getItem('twiggy-token'))return;setProfile(p);setCart(c)}catch(e){if((e as any).status===401&&t===sessionStorage.getItem('twiggy-token')){sessionStorage.removeItem('twiggy-token');chatRequest.current?.abort();chatRequest.current=null;setBusy(false);lastStatuses.current.clear();setNotices([]);setTracked(null);setOrders([]);setOrdersLoading(true);setOrdersError('');setTrackingOpen(null);setMessages([]);setTraces([]);setInput('');setResponseLanguage('en');setConversation(undefined);setCheckoutAddressDraft(null);setPreview(null);setToken('');setProfile(null);setCart(null);switchAuth('login');setError('Your session expired. Please sign in again.')}else setError((e as Error).message)}};
 async function savePreferences(update:PreferenceUpdate){
  if(busy||paymentProof||externalApproval||commerceLock.current||chatRequest.current)throw Error('Finish the current action before saving preferences.');
  commerceLock.current=true;setBusy(true);setError('');
  try{const saved=await api('/api/profile',token,'PATCH',update);setProfile(saved);setCheckoutAddressDraft(null);setMessages(m=>m.map(x=>x.suggestions?{...x,suggestionActive:false}:x));setPreview(null);setHigh(false);setManual(false);await refresh();return saved}
  finally{commerceLock.current=false;setBusy(false)}
 }
 useEffect(()=>{if(token){try{const saved=sessionStorage.getItem('twiggy-payment-proof');if(saved)setPaymentProof(JSON.parse(saved))}catch{}void refresh(token);api('/api/payments/config',token).then(p=>setPaymentEnabled(p.razorpay_test_enabled)).catch(()=>setPaymentEnabled(false));const id=new URLSearchParams(window.location.search).get('approval');if(id)api('/api/orders/confirmations/'+encodeURIComponent(id),token).then(p=>{setPreview(p);setManual(true);setExternalApproval(true);setHigh(false);setTab('cart')}).catch(e=>setError(e.message))}},[token]);
 useEffect(()=>{if(!token)return;let cancelled=false;api('/api/orders',token).then(rows=>{if(!cancelled){const active=rows.find((o:any)=>!terminal(o.status));if(active)setTracked((current:any)=>current??active)}}).catch(()=>{});return()=>{cancelled=true}},[token]);
 useEffect(()=>{if(tab!=='orders'||!token)return;let stopped=false;let timer:ReturnType<typeof setTimeout>;const valid=()=>!stopped&&sessionStorage.getItem('twiggy-token')===token;
  const load=async()=>{if(!valid())return;setOrdersLoading(true);try{const rows=await api('/api/orders',token);if(valid()){setOrders((prior:any[])=>rows.map((row:any)=>{const old=prior.find(o=>o.order_id===row.order_id);return old?newerOrder(old,row):row}));setTracked((prior:any)=>{const row=rows.find((o:any)=>o.order_id===prior?.order_id);return row?newerOrder(prior,row):prior});setOrdersError('')}}catch(e){if(valid())setOrdersError((e as Error).message)}finally{if(valid()){setOrdersLoading(false);timer=setTimeout(load,8000)}}};void load();return()=>{stopped=true;clearTimeout(timer)}},[tab,token,ordersRefresh]);
 useEffect(()=>{
  if(!tracked?.order_id||!token)return;
  const orderId=tracked.order_id,ctl=new AbortController();
  let retry:ReturnType<typeof setTimeout>|undefined,finished=false;
  const update=(d:any)=>{if(ctl.signal.aborted||d.order_id!==orderId||sessionStorage.getItem('twiggy-token')!==token)return;const previous=lastStatuses.current.get(orderId);if(previous!==d.status){lastStatuses.current.set(orderId,d.status);if(previous||!terminal(d.status))setNotices(list=>[...list,{id:orderId+':'+d.status,text:d.restaurant_name+' — '+statusLabel(d.status)}].slice(-20))};finished=terminal(d.status);setTracked((prior:any)=>prior?.order_id===d.order_id?newerOrder(prior,d):prior);setOrders(list=>list.map(o=>o.order_id===d.order_id?newerOrder(o,d):o));setConnection(finished?'complete':'live')};
  const connect=async()=>{
   if(ctl.signal.aborted)return;
   try{await stream('/api/orders/'+orderId+'/events',token,undefined,(e,d)=>{if(e==='order')update(d)},ctl.signal)}catch{/* retry or refresh below */}
   if(ctl.signal.aborted||finished)return;
   setConnection('retrying');
   try{const d=await api('/api/orders/'+orderId,token);if(!ctl.signal.aborted){update(d);if(!finished)setConnection('retrying')}}catch{/* keep retrying while selected */}
   if(!ctl.signal.aborted&&!finished)retry=setTimeout(()=>void connect(),3000);
  };
  setConnection(terminal(tracked.status)?'complete':'connecting');void connect();
  return()=>{ctl.abort();if(retry)clearTimeout(retry)};
 },[tracked?.order_id,token]);
 async function signin(e?:FormEvent){
  e?.preventDefault();if(busy||authRemaining>0)return;
  setBusy(true);setError('');setAuthNotice('');
  try{
   if(mode==='forgot'){await api('/api/auth/forgot-password','','POST',{email:authForm.email});setAuthNotice('If this email is eligible for password recovery, a reset link will arrive shortly. Check your spam folder.');return}
   if(mode==='reset'){await api('/api/auth/reset-password','','POST',{token:resetToken,password:authForm.password,confirm_password:confirmPassword});switchAuth('login');setAuthNotice('Password reset successfully. Sign in with your new password.');return}
   if(mode==='mfa'){acceptAuth(await api('/api/auth/mfa/verify','','POST',{challenge:mfaChallenge,code:mfaCode}));return}
   const profile={city:authForm.city,diet:authForm.diet,address:authForm.address,budget:Number(authForm.budget),allergens:authForm.allergens.split(',').map(x=>x.trim()).filter(Boolean)};
   const resp=await api(googleOnboarding?'/api/auth/google/complete':'/api/auth/'+mode,'','POST',googleOnboarding?{profile}:mode==='login'?{email:authForm.email,password:authForm.password}:{...profile,email:authForm.email,password:authForm.password,confirm_password:confirmPassword});
   acceptAuth(resp);if(googleOnboarding)window.history.replaceState(null,'','/');
  }catch(e){rememberAuthLimit(e,waitKey)}finally{setBusy(false)}
 }

 function resetChat(openFull=false){if(busy||paymentProof||externalApproval||chatRequest.current||commerceLock.current)return;setConversation(undefined);setCheckoutAddressDraft(null);setMessages([]);setTraces([]);setInput('');setError('');setPreview(null);setHigh(false);setManual(false);if(openFull)setTab('chat')}
 async function send(value=input,display=value){if(!value.trim()||busy||paymentProof||chatRequest.current||commerceLock.current)return;const request=new AbortController();chatRequest.current=request;setInput('');setBusy(true);setError('');if(!/^(yes|confirm|हाँ|हां|ಹೌದು|ಖಚಿತಪಡಿಸಿ)/i.test(value)){setPreview(null);setHigh(false)}setTraces([]);setMessages(m=>[...m,{role:'user',text:display},{role:'assistant',text:''}]);try{await stream('/api/chat',token,{message:value,conversation_id:conversation,response_language:responseLanguage},(event,data)=>{
   if(request.signal.aborted||sessionStorage.getItem('twiggy-token')!==token)return;
   if(event==='conversation')setConversation(data.id);
   if(event==='text')setMessages(m=>m.map((x,i)=>i===m.length-1?{...x,text:x.text+data.delta}:x));
   if(event==='tool_start')setTraces(t=>[...t,{name:data.name}]);
   if(event==='tool_end'){setTraces(t=>{const copy=[...t];const i=copy.findIndex(x=>x.name===data.name&&x.success===undefined);if(i>=0)copy[i]={name:data.name,success:data.success,duration_ms:data.duration_ms};return copy});if(data.success&&data.result?.cart_id)setCart(data.result);if(data.success&&data.result?.order_id){setTracked(data.result);setPreview(null)}}
   if(event==='delivery_address_draft'){setCheckoutAddressDraft(typeof data.address==='string'?{address:data.address,needsDetails:data.needsDetails===true}:null);setPreview(null);setHigh(false);setManual(false)}
   if(event==='preview'){setPreview(data);setManual(false);setHigh(false);setExternalApproval(false)}
   if(event==='checkout_state'&&data.active===false){setPreview(null);setHigh(false);setManual(false);setExternalApproval(false)}
   if(event==='approval_required')setHigh(true);
   if(event==='meal_plans'&&Array.isArray(data))setMessages(m=>m.map((x,i)=>i===m.length-1?{...x,plans:data}:x));
   if(event==='suggestions'&&Array.isArray(data))setMessages(m=>m.map((x,i)=>i===m.length-1?{...x,suggestions:data,suggestionActive:true}:x.suggestions?{...x,suggestionActive:false}:x));
   if(event==='menu_suggestions'&&Array.isArray(data))setMessages(m=>m.map((x,i)=>i===m.length-1?{...x,suggestions:data,menuOnly:true,suggestionActive:false}:x.suggestions?{...x,suggestionActive:false}:x));
   if(event==='historical_suggestions'&&Array.isArray(data))setMessages(m=>m.map((x,i)=>i===m.length-1?{...x,suggestions:data,suggestionActive:false}:x));
   if(event==='suggestion_state'&&data.active===false)setMessages(m=>m.map(x=>x.suggestions?{...x,suggestionActive:false}:x));
   if(event==='actions'&&Array.isArray(data))setMessages(m=>m.map((x,i)=>i===m.length-1?{...x,actions:data}:x));
   if(event==='error'){setMessages(m=>m.map(x=>x.suggestions?{...x,suggestionActive:false}:x));setPreview(null);setError(data.message);setMessages(m=>m.map((x,i)=>i===m.length-1&&!x.text?{...x,text:data.message}:x))}
  },request.signal)}catch(e){if(!request.signal.aborted){setPreview(null);setError((e as Error).message);setMessages(m=>m.map((x,i)=>i===m.length-1&&!x.text?{...x,text:'The connection was interrupted. Review your cart before retrying.'}:x))}}finally{if(chatRequest.current===request){if(!request.signal.aborted)await refresh();if(chatRequest.current===request){chatRequest.current=null;setBusy(false)}}}}
 async function commerceAction<T>(fn:()=>Promise<T>):Promise<T|undefined>{
  if(busy||commerceLock.current||chatRequest.current)return;
  commerceLock.current=true;setBusy(true);setError('');
  try{return await fn()}catch(e){setError((e as Error).message);if((e as any).status===409){if(!paymentProof)setPreview(null);await refresh()}return undefined}finally{commerceLock.current=false;setBusy(false)}
 }
 async function addCatalogueDish(dish:{dish_id:string;name:string},quantity=1){
  if(paymentProof||!cart)return false;
  return (await commerceAction(async()=>{const next=await api('/api/cart/items',token,'POST',{dish_id:dish.dish_id,quantity,expected_version:cart.version});setCart(next);setPreview(null);return true}))===true;
 }
 async function cartEdit(item:any,delta:number){if(paymentProof||!cart)return;await commerceAction(async()=>{const q=item.quantity+delta;const r=await api('/api/cart/items/'+item.cart_item_id,token,q<=0?'DELETE':'PATCH',{...(q>0?{quantity:q}:{}),expected_version:cart.version});setCart(r);setPreview(null)})}
 async function manualPreview(){if(paymentProof)return;await commerceAction(async()=>{setPreview(await api('/api/orders/preview',token,'POST',{}));setManual(true);setHigh(false);setExternalApproval(false)})}
 async function manualConfirm(){if(!preview||paymentProof)return;if(!manual){await send('Yes, confirm the order');return}await commerceAction(async()=>{if(preview.requires_high_value_approval&&!high){setHigh(true);return}if(preview.requires_high_value_approval)await api('/api/orders/approve-high-value',token,'POST',{confirmation_id:preview.confirmation_id,acknowledge:true});if(externalApproval){setPreview(null);setExternalApproval(false);window.history.replaceState(null,'','/');setMessages(m=>[...m,{role:'assistant',text:'High-value approval recorded. Return to your external assistant to place the order.'}]);return}const placed=await api('/api/orders',token,'POST',{confirmation_id:preview.confirmation_id});setTracked(placed);setTrackingOpen(placed.order_id);setOrders(list=>[placed,...list.filter(o=>o.order_id!==placed.order_id)]);setPreview(null);setTab('orders');await refresh()})}
 async function reorder(order:any){if(paymentProof)return;await commerceAction(async()=>{setCart(await api('/api/orders/'+order.order_id+'/reorder',token,'POST',{}));setPreview(null);setTab('cart')})}
 async function cancelOrder(order:any){return (await commerceAction(async()=>{const result=await api('/api/orders/'+order.order_id+'/cancel',token,'POST',{});setTracked(result);setOrders(list=>list.map(o=>o.order_id===result.order_id?result:o));setTrackingOpen(result.order_id);return true}))===true}
 async function verifyPayment(proof:RazorpayProof&{confirmation_id:string}){
  const result=await api('/api/payments/verify',token,'POST',proof);setPaymentProof(null);sessionStorage.removeItem('twiggy-payment-proof');setTracked(result);setTrackingOpen(result.order_id);setPreview(null);setTab('orders');await refresh();
 }
 async function payRazorpay(){
  if((!preview&&!paymentProof)||busy||commerceLock.current)return;commerceLock.current=true;setBusy(true);setError('');
  try{
   if(paymentProof){await verifyPayment(paymentProof);return}
   if(preview.requires_high_value_approval&&!high){setHigh(true);return}
   if(preview.requires_high_value_approval)await api('/api/orders/approve-high-value',token,'POST',{confirmation_id:preview.confirmation_id,acknowledge:true});
   const checkout=await api('/api/payments/checkout',token,'POST',{confirmation_id:preview.confirmation_id});
   const proof={...await openRazorpay(checkout),confirmation_id:preview.confirmation_id};setPaymentProof(proof);sessionStorage.setItem('twiggy-payment-proof',JSON.stringify(proof));await verifyPayment(proof);
  }catch(e){setError((e as Error).message)}finally{commerceLock.current=false;setBusy(false)}
 }
 function signout(){lastStatuses.current.clear();setNotices([]);sessionStorage.removeItem('twiggy-group');setGroupInvite('');setResponseLanguage('en');chatRequest.current?.abort();chatRequest.current=null;setBusy(false);setInput('');setTraces([]);void api('/api/auth/logout',token,'POST',{}).catch(()=>{});sessionStorage.removeItem('twiggy-token');sessionStorage.removeItem('twiggy-payment-proof');setToken('');setProfile(null);setCart(null);setPaymentEnabled(false);setPaymentProof(null);setMessages([]);setConversation(undefined);setCheckoutAddressDraft(null);setPreview(null);setHigh(false);setManual(false);setExternalApproval(false);setTracked(null);setOrders([]);setOrdersLoading(true);setOrdersError('');setTrackingOpen(null);setTab('home');switchAuth('login')}
 const money=(v:number)=>'₹'+Number(v??0).toFixed(2).replace(/\.00$/,'');
 const credentials=mode==='register'||mode==='login',newPassword=(!googleOnboarding&&mode==='register')||mode==='reset';
 if(!token)return <Landing mode={mode} onMode={switchAuth} busy={busy||!ready} onboarding={googleOnboarding} attention={!!error||!!authNotice}>
 <section className="auth auth-modern">{mcpConnect&&<p role="status">Sign in to approve your assistant connection.</p>}<div className="auth-heading"><h2>{googleOnboarding?'Complete your profile':mode==='register'?'Create your account':mode==='forgot'?'Forgot your password?':mode==='reset'?'Set a new password':mode==='mfa'?'Verify your sign-in':'Welcome back'}</h2><p>{googleOnboarding?'Set the preferences that Genie will follow.':mode==='register'?'Create a secure account to start ordering.':mode==='forgot'?'Enter your email to request a secure reset link.':mode==='reset'?'Choose a new password you have not used before.':mode==='mfa'?'Enter your authenticator code or a saved recovery code.':'Sign in to your Twiggy Genie account.'}</p></div>
 {googleOnboarding?<p className="google-verified">✓ Google verified: {authForm.email}</p>:credentials&&googleAvailable&&<><button className="google-button" disabled={busy} onClick={()=>window.location.assign(origin+'/api/auth/google/start')}><span className="google-letter" aria-hidden="true">G</span>Continue with Google</button><div className="auth-divider"><span>or use email</span></div></>}
 <form onSubmit={signin}>
 {!googleOnboarding&&(credentials||mode==='forgot')&&<label>Email<input type="email" required autoComplete="email" maxLength={200} value={authForm.email} onChange={e=>setAuthForm(f=>({...f,email:e.target.value}))}/></label>}
 {newPassword&&<PasswordFields password={authForm.password} confirm={confirmPassword} email={mode==='register'?authForm.email:undefined} onPassword={p=>setAuthForm(f=>({...f,password:p}))} onConfirm={setConfirmPassword}/>}
 {!googleOnboarding&&mode==='login'&&<><label htmlFor="login-password">Password</label><div className="password-input"><input id="login-password" type={showPassword?'text':'password'} required maxLength={128} autoComplete="current-password" value={authForm.password} onChange={e=>setAuthForm(f=>({...f,password:e.target.value}))}/><button type="button" className="secondary" onClick={()=>setShowPassword(!showPassword)}>{showPassword?'Hide':'Show'}</button></div>{resetAvailable&&<button type="button" className="link forgot-link" onClick={()=>switchAuth('forgot')}>Forgot password?</button>}</>}
 {mode==='mfa'&&<label>Authenticator or recovery code<input autoComplete="one-time-code" autoFocus required minLength={6} maxLength={32} value={mfaCode} onChange={e=>setMfaCode(e.target.value)} placeholder="000000"/><small>Open your authenticator app for the current code.</small></label>}
 {(mode==='register'||googleOnboarding)&&<><div className="pair"><label>City<select value={authForm.city} onChange={e=>setAuthForm(f=>({...f,city:e.target.value}))}>{cities.map(c=><option key={c}>{c}</option>)}</select></label><label>Diet<select value={authForm.diet} onChange={e=>setAuthForm(f=>({...f,diet:e.target.value}))}>{[['veg','Vegetarian'],['jain','Jain'],['eggetarian','Eggetarian'],['nonveg','Non-vegetarian']].map(([v,d])=><option key={v} value={v}>{d}</option>)}</select></label></div><label>Delivery address<input required maxLength={300} value={authForm.address} onChange={e=>setAuthForm(f=>({...f,address:e.target.value}))}/></label><label>Allergens (comma separated)<input placeholder="peanuts, milk" value={authForm.allergens} onChange={e=>setAuthForm(f=>({...f,allergens:e.target.value}))}/></label><label>Default budget (₹)<input type="number" min="1" max="100000" required value={authForm.budget} onChange={e=>setAuthForm(f=>({...f,budget:e.target.value}))}/></label></>}
 <button className="primary" disabled={!ready||busy||authRemaining>0||(newPassword&&(!strongPassword(authForm.password,mode==='register'?authForm.email:undefined)||authForm.password!==confirmPassword))}>{authRemaining>0?'Try again in '+(authRemaining>=60?Math.ceil(authRemaining/60)+' min':authRemaining+'s'):busy?'Please wait…':googleOnboarding?'Complete account':mode==='register'?'Create account':mode==='forgot'?'Send reset link':mode==='reset'?'Reset password':mode==='mfa'?'Verify and sign in':'Sign in'}</button>
 </form>
 {authNotice&&<p className="google-verified" role="status">{authNotice}</p>}{error&&<p className="error" role="alert">{error}</p>}
 {credentials&&!googleOnboarding?<><button className="link" disabled={busy} onClick={()=>switchAuth(mode==='login'?'register':'login')}>{mode==='login'?'New to Twiggy? Create an account':'Already registered? Sign in'}</button></>:<button className="link" disabled={busy} onClick={()=>{switchAuth('login');window.history.replaceState(null,'','/')}}>Back to sign in</button>}
 </section></Landing>;

 if(mcpConnect&&!busy)return <McpConsent origin={origin} token={token} request={mcpConnect} onClose={()=>{sessionStorage.removeItem('twiggy-mcp-connect');setMcpConnect('');setTab('mcp')}}/>;
 const navigateGenie=(action:GenieAction)=>setTab(action);
 const checkout=<>{paymentProof&&error.includes('Test payment captured, but the order could not be placed')&&<div className="confirmation"><p>Check the captured test payment in your Razorpay dashboard before continuing.</p><button className="secondary" onClick={()=>{setPaymentProof(null);sessionStorage.removeItem('twiggy-payment-proof');setPreview(null);setError('')}}>Dismiss test recovery</button></div>}{paymentProof&&!preview&&<div className="confirmation"><p>Test payment verification pending. Do not pay again.</p><button className="primary" disabled={busy} onClick={payRazorpay}>Retry payment verification</button></div>}{cart?.items?.length>0&&<>{preview?<div className="confirmation"><b>{high?'High-value confirmation':'Ready to confirm?'}</b><p>{money(preview.total)} · {preview.eta_minutes} min</p>{preview.expires_at&&<small>Review expires at {new Date(preview.expires_at).toLocaleTimeString('en-IN',{hour:'2-digit',minute:'2-digit'})}.</small>}<small>Review your items before placing the order. No real money is charged.</small>{paymentEnabled&&!externalApproval&&<button className="primary razorpay-button" disabled={busy} onClick={payRazorpay}>{busy?'Processing…':paymentProof?'Retry payment verification':high?'Confirm and pay (test)':'Pay '+money(preview.total)+' with Razorpay (test)'}</button>}<button className={paymentEnabled&&!externalApproval?'secondary simulated-button':'primary'} disabled={busy||!!paymentProof} onClick={()=>manual?manualConfirm():send('Yes, confirm the order')}>{high?'Confirm again':paymentEnabled&&!externalApproval?'Place simulated order':'Confirm order'}</button>{paymentProof?<small>Payment callback received. Retry verification; do not pay again.</small>:paymentEnabled&&!externalApproval&&<button className="link" disabled={busy} onClick={()=>{setPreview(null);setHigh(false);setError('')}}>Review cart again</button>}</div>:<button className="primary" disabled={busy||!!paymentProof} onClick={manualPreview}>Review order</button>}</>}</>;
 return <div className={workspaceClass(tab,Boolean(profile))} data-page={tab}><aside className="sidebar"><div className="brand"><span className="mark">✳</span> twiggy<span>genie</span></div>{[['home','⌂  Home'],['chat','✳  Genie chat'],['orders','▤  My orders'],['cart','▣  Cart ('+(cart?.items?.reduce((n:number,i:any)=>n+i.quantity,0)??0)+')'],['group','♧  Group order'],['profile','⚙  Preferences'],['mcp','⌘  MCP integration'],['intelligence','◫  Intelligence']].map(([k,v])=><button key={k} className={'nav '+(tab===k?'active':'')} aria-current={tab===k?'page':undefined} onClick={()=>setTab(k)}>{v}</button>)}<div className="sidebottom account-bottom"><div className="account-summary"><span className="account-avatar" aria-hidden="true">U</span><div><strong>My account</strong><p>{profile?.city} · {profile?.diet==='nonveg'?'Non-veg':profile?.diet==='veg'?'Vegetarian':profile?.diet==='jain'?'Jain':profile?.diet==='eggetarian'?'Eggetarian':''}</p></div></div><button type="button" className="account-signout" onClick={signout}><span>Sign out</span><span aria-hidden="true">→</span></button></div></aside><main className={'center'+(tab==='chat'?' genie-chat-center':'')}><AppHeader tab={tab} profile={profile} cart={cart} activeOrder={Boolean(tracked&&!terminal(tracked.status))} onTrack={()=>{if(tracked)setTrackingOpen(tracked.order_id);setTab('orders')}} onNavigate={setTab} languageControl={<GenieLanguageSelector value={responseLanguage} onChange={setResponseLanguage} disabled={busy}/>}/>{error&&<div className="error">{error}<button className="link" onClick={()=>setError('')}>Dismiss</button></div>}{tab==='home'?<Catalog token={token} origin={origin} profile={profile} cart={cart} busy={busy} onAdd={addCatalogueDish} onAsk={()=>setTab('chat')}/>:tab==='group'?<GroupPage token={token} origin={origin} invite={groupInvite} onInvite={id=>{setGroupInvite(id);if(id)sessionStorage.setItem('twiggy-group',id);else sessionStorage.removeItem('twiggy-group')}} blocked={busy||!!paymentProof||externalApproval} onImported={c=>{setCart(c);setPreview(null);setTab('cart')}}/>:tab==='chat'?<GenieChatPage language={responseLanguage} notices={notices} city={profile?.city??''} messages={messages} traces={traces} draft={input} onDraft={setInput} onSend={send} busy={busy} blocked={!!paymentProof||externalApproval} preview={preview} high={high} onConfirm={manualConfirm} onReview={()=>setTab('cart')} onNavigate={navigateGenie} onReset={()=>resetChat()}/>:tab==='orders'?<OrderHistory orders={orders} tracked={tracked} open={trackingOpen} busy={busy||!!paymentProof||externalApproval} loading={ordersLoading} loadError={ordersError} onRefresh={()=>setOrdersRefresh(n=>n+1)} onBrowse={()=>setTab('home')} onReorder={reorder} onCancel={cancelOrder} onTrack={o=>{if(trackingOpen===o.order_id){setTrackingOpen(null);return}setTracked(o);setTrackingOpen(o.order_id)}} tracking={o=><div className="delivery-tracking-grid"><DeliveryMap key={o.order_id} order={o} connection={connection}/><div className="delivery-timeline-panel"><h3>Order progress</h3><OrderTimeline order={o} connection={connection}/></div></div>}/>:tab==='cart'?<CartPage cart={cart} profile={profile} busy={busy||!!paymentProof} onBrowse={()=>setTab('home')} onAddress={()=>setTab('profile')} onEdit={cartEdit} onRemove={i=>cartEdit(i,-i.quantity)} checkout={checkout}/>:tab==='profile'?(profile?<PreferencesPage key={profile.id} profile={profile} checkoutAddressDraft={checkoutAddressDraft} cities={cities} token={token} busy={busy} blocked={!!paymentProof||externalApproval} googleAvailable={googleAvailable} mfaAvailable={mfaAvailable} onSave={savePreferences} onLinkGoogle={linkGoogle} api={api} onToken={rotateToken}/>:<section className="content"><p role="status">Loading your preferences…</p></section>):tab==='intelligence'?<IntelligencePage origin={origin} token={token}/>:<McpPage origin={origin} token={token}/>}</main>{showsLiveCart(tab)&&<LiveCartPanel cart={cart} profile={profile} busy={busy} blocked={externalApproval} paymentPending={!!paymentProof} preview={!!preview} tracked={tracked} onEdit={cartEdit} onBrowse={()=>{setTab('home');if(tab==='home')document.querySelector<HTMLInputElement>('.catalog-search input')?.focus()}} onAsk={()=>setTab('chat')} onAddress={()=>setTab('profile')} checkoutActive={tab==='cart'} onCheckout={()=>{if(tab==='cart'){const target=document.getElementById('checkout-review');target?.scrollIntoView({block:'nearest'});target?.focus({preventScroll:true})}else setTab('cart')}} onRefresh={()=>{if(paymentProof||externalApproval)return;void commerceAction(async()=>{const next=await api('/api/cart',token);if(next.cart_id!==cart?.cart_id||next.version!==cart?.version){setPreview(null);setHigh(false);setManual(false)}setCart(next)})}} onTrack={()=>{if(tracked)setTrackingOpen(tracked.order_id);setTab('orders')}} onCancel={()=>{if(tracked)void cancelOrder(tracked)}} tracking={tracked&&<><DeliveryMap key={tracked.order_id} order={tracked} connection={connection} compact/><OrderTimeline order={tracked} connection={connection}/></>}/>}{profile&&tab!=='chat'&&tab!=='mcp'&&tab!=='profile'&&tab!=='intelligence'&&<FloatingGenie notices={notices} language={responseLanguage} onLanguage={setResponseLanguage} messages={messages} traces={traces} draft={input} onDraft={setInput} onSend={send} busy={busy} blocked={!!paymentProof||externalApproval} error={error} preview={preview} high={high} hasCart={!!cart?.items?.length} onReset={()=>resetChat()} onFullChat={()=>setTab('chat')} onReview={()=>setTab('cart')} onConfirm={manualConfirm} onNavigate={navigateGenie}/>}</div>
}
