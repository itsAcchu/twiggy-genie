import {PrismaClient,Prisma} from '@prisma/client';
export const db=new PrismaClient();
export async function atomic<T>(fn:(tx:Prisma.TransactionClient)=>Promise<T>):Promise<T>{
 for(let n=0;;n++){try{return await db.$transaction(fn,{isolationLevel:Prisma.TransactionIsolationLevel.Serializable,timeout:15000})}catch(e){if(n<3&&e instanceof Prisma.PrismaClientKnownRequestError&&e.code==='P2034')continue;throw e}}
}
