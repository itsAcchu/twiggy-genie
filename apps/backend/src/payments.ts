import {createHmac,timingSafeEqual} from 'node:crypto';
import {db} from './db';
import {confirmationDetails,place,track} from './commerce';
import {fail} from './policy';

type ProviderOrder={id:string;amount:number;currency:string};
type ProviderPayment={id:string;order_id:string;amount:number;currency:string;status:string;captured:boolean};
export type PaymentGateway={keyId:string;secret:string;create:(amount:number,receipt:string)=>Promise<ProviderOrder>;fetch:(id:string)=>Promise<ProviderPayment>};
export function paymentsEnabled(){return Boolean(process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_')&&process.env.RAZORPAY_KEY_SECRET)}
function gateway():PaymentGateway{
 if(!paymentsEnabled())fail('PAYMENTS_DISABLED','Razorpay test checkout is not configured',503);
 const keyId=process.env.RAZORPAY_KEY_ID!,secret=process.env.RAZORPAY_KEY_SECRET!;
 async function request<T>(path:string,body?:unknown):Promise<T>{
  const r=await fetch('https://api.razorpay.com/v1'+path,{method:body?'POST':'GET',headers:{Authorization:'Basic '+Buffer.from(keyId+':'+secret).toString('base64'),'Content-Type':'application/json'},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(15000)});
  if(!r.ok)fail('PAYMENT_PROVIDER_ERROR','Razorpay request failed. Please try again.',502);
  return r.json() as Promise<T>;
 }
 return {keyId,secret,create:(amount,receipt)=>request('/orders',{amount,currency:'INR',receipt,partial_payment:false}),fetch:id=>request('/payments/'+encodeURIComponent(id))};
}
export function validSignature(orderId:string,paymentId:string,signature:string,secret:string){
 if(!/^[a-f0-9]{64}$/i.test(signature))return false;
 const expected=createHmac('sha256',secret).update(orderId+'|'+paymentId).digest();
 return timingSafeEqual(expected,Buffer.from(signature,'hex'));
}
export async function startPayment(userId:string,confirmationId:string,provider=gateway()){
 const preview=await confirmationDetails(userId,confirmationId);
 const confirmation=await db.confirmation.findUniqueOrThrow({where:{id:confirmationId}});
 if(preview.requires_high_value_approval&&!confirmation.highValueApprovedAt)fail('HIGH_VALUE_APPROVAL_REQUIRED','Confirm the high-value order first',409);
 let payment=await db.payment.findUnique({where:{confirmationId}});
 if(!payment){
  const remote=await provider.create(preview.total_paise,confirmationId);
  if(!/^order_[A-Za-z0-9]+$/.test(remote.id)||remote.amount!==preview.total_paise||remote.currency!=='INR')fail('PAYMENT_PROVIDER_ERROR','Unexpected Razorpay order',502);
  payment=await db.payment.upsert({where:{confirmationId},create:{confirmationId,providerOrderId:remote.id,amountPaise:remote.amount},update:{}});
 }
 await confirmationDetails(userId,confirmationId);
 if(payment.status!=='CREATED')fail('PAYMENT_ALREADY_PROCESSED','This payment has already been processed. Check My Orders.',409);
 return {key_id:provider.keyId,razorpay_order_id:payment.providerOrderId,amount:payment.amountPaise,currency:payment.currency};
}
export type PaymentProof={confirmation_id:string;razorpay_order_id:string;razorpay_payment_id:string;razorpay_signature:string};
export async function finishPayment(userId:string,proof:PaymentProof,provider=gateway()){
 const payment=await db.payment.findFirst({where:{confirmationId:proof.confirmation_id,confirmation:{userId}},include:{confirmation:{include:{order:true}}}});
 if(!payment||payment.providerOrderId!==proof.razorpay_order_id||!validSignature(payment.providerOrderId,proof.razorpay_payment_id,proof.razorpay_signature,provider.secret))fail('INVALID_PAYMENT','Invalid payment proof',400);
 if(payment!.status==='PLACED'&&payment!.providerPaymentId===proof.razorpay_payment_id&&payment!.confirmation.order)return track(userId,payment!.confirmation.order.id);
 const remote=await provider.fetch(proof.razorpay_payment_id);
 if(remote.id!==proof.razorpay_payment_id||remote.order_id!==payment!.providerOrderId||remote.amount!==payment!.amountPaise||remote.currency!==payment!.currency)fail('INVALID_PAYMENT','Payment does not match the checkout',400);
 if(!remote.captured||remote.status!=='captured')fail('PAYMENT_PENDING','Payment is not captured yet. Retry verification.',409);
 // Persist the verified capture even if the cart has subsequently expired or changed.
 const saved=await db.payment.updateMany({where:{id:payment!.id,status:{in:['CREATED','CAPTURED']},OR:[{providerPaymentId:null},{providerPaymentId:remote.id}]},data:{providerPaymentId:remote.id,status:'CAPTURED'}});
 if(saved.count!==1){const existing=await db.order.findUnique({where:{confirmationId:proof.confirmation_id}});if(existing?.userId===userId&&existing.paymentMethod==='RAZORPAY_TEST')return track(userId,existing.id);fail('PAYMENT_ALREADY_PROCESSED','Payment already processed',409)}
 try{return await place(userId,proof.confirmation_id,payment!.id)}
 catch(e){const existing=await db.order.findUnique({where:{confirmationId:proof.confirmation_id}});if(existing?.userId===userId&&existing.paymentMethod==='RAZORPAY_TEST')return track(userId,existing.id);return fail('PAYMENT_CAPTURED_ORDER_NOT_PLACED','Test payment captured, but the order could not be placed. Do not pay again; check the payment in your Razorpay test dashboard.',409)}
}
