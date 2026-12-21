type Checkout={key_id:string;razorpay_order_id:string;amount:number;currency:string};
export type RazorpayProof={razorpay_order_id:string;razorpay_payment_id:string;razorpay_signature:string};
type RazorpayInstance={open:()=>void};
type RazorpayWindow=Window&{Razorpay?:new(options:Record<string,unknown>)=>RazorpayInstance};
let scriptPromise:Promise<void>|null=null;
async function loadCheckout(){
 const w=window as RazorpayWindow;
 if(w.Razorpay)return;
 if(!scriptPromise)scriptPromise=new Promise<void>((resolve,reject)=>{
  const script=document.createElement('script');script.src='https://checkout.razorpay.com/v1/checkout.js';script.async=true;
  script.onload=()=>w.Razorpay?resolve():reject(new Error('Razorpay Checkout did not initialize'));
  script.onerror=()=>reject(new Error('Could not load Razorpay Checkout. Check your internet connection.'));
  document.head.appendChild(script);
 }).catch(e=>{scriptPromise=null;throw e});
 await scriptPromise;
}
export async function openRazorpay(checkout:Checkout):Promise<RazorpayProof>{
 await loadCheckout();
 return new Promise((resolve,reject)=>{
  const Constructor=(window as RazorpayWindow).Razorpay!;
  const instance=new Constructor({key:checkout.key_id,amount:checkout.amount,currency:checkout.currency,order_id:checkout.razorpay_order_id,name:'Twiggy Genie',description:'Test-mode food order',theme:{color:'#32674b'},handler:(proof:RazorpayProof)=>resolve(proof),modal:{ondismiss:()=>reject(new Error('Test checkout was closed. Review your cart to try again.'))}});
  instance.open();
 });
}
