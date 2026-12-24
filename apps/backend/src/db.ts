import {PrismaClient,Prisma} from '@prisma/client';
import {setTimeout as delay} from 'node:timers/promises';
import {DomainError} from './policy';
export const db=new PrismaClient();

// Log stable error classifications only, never Prisma's query text or metadata.
export function databaseErrorCode(error:unknown):string|undefined{
 return error instanceof Prisma.PrismaClientKnownRequestError&&/^P\d{4}$/.test(error.code)?error.code:undefined;
}
const maxAttempts=8;
// P2034 explicitly means the transaction was aborted. Do not retry timeouts,
// connection loss, domain errors, or other ambiguous outcomes.
export async function retrySerialization<T>(operation:()=>Promise<T>,pause:(ms:number)=>Promise<unknown>=delay,random:()=>number=Math.random):Promise<T>{
 for(let attempt=0;;attempt++){
  try{return await operation()}
  catch(error){
   if(databaseErrorCode(error)!=='P2034')throw error;
   if(attempt+1>=maxAttempts){
    console.warn('Database serialization retry exhausted', 'P2034', 'attempts='+maxAttempts);
    throw new DomainError('TRANSACTION_BUSY','The transaction was safely rolled back. Review the current state and try again.',503);
   }
   // Equal jitter prevents simultaneous retries from colliding again.
   const ceiling=Math.min(500,20*2**attempt);
   await pause(Math.ceil(ceiling/2+random()*ceiling/2));
  }
 }
}
// Small-instance admission control: queue excess SERIALIZABLE work before
// opening a DB transaction. FIFO slots are released on every attempt, including
// aborted attempts, so a backoff never monopolizes a connection.
export class TransactionGate{
 private active=0;
 private waiting:Array<()=>void>=[];
 constructor(private readonly capacity:number,private readonly queueLimit=128,private readonly waitMs=8000){
  if(!Number.isInteger(capacity)||capacity<1)throw new Error('Invalid transaction concurrency');
 }
 private busy(){return new DomainError('TRANSACTION_BUSY','Database is busy. Review the current state and try again.',503)}
 private async acquire():Promise<void>{
  if(this.active<this.capacity){this.active++;return}
  if(this.waiting.length>=this.queueLimit)throw this.busy();
  await new Promise<void>((resolve,reject)=>{
   const resume=()=>{clearTimeout(timer);resolve()};
   const timer=setTimeout(()=>{const index=this.waiting.indexOf(resume);if(index>=0){this.waiting.splice(index,1);reject(this.busy())}},this.waitMs);
   this.waiting.push(resume);
  });
 }
 private release(){const next=this.waiting.shift();if(next)next();else this.active--}
 async run<T>(operation:()=>Promise<T>):Promise<T>{
  await this.acquire();try{return await operation()}finally{this.release()}
 }
}
const configured=Number(process.env.DB_SERIALIZABLE_CONCURRENCY??2);
const gate=new TransactionGate(Number.isInteger(configured)&&configured>=1&&configured<=16?configured:2);
// Callbacks must be database-only or pure; external effects belong after commit.
export async function atomic<T>(fn:(tx:Prisma.TransactionClient)=>Promise<T>):Promise<T>{
 return retrySerialization(()=>gate.run(()=>db.$transaction(fn,{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:15000})));
}
// For genuinely read-only snapshots. All writes still use atomic and revalidate.
export function readSnapshot<T>(fn:(tx:Prisma.TransactionClient)=>Promise<T>):Promise<T>{
 return db.$transaction(fn,{isolationLevel:Prisma.TransactionIsolationLevel.RepeatableRead,timeout:15000});
}
