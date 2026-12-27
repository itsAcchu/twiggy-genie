// Local test fixture only. Never forwards requests or uses real credentials.
import {createServer} from 'node:http';
createServer((req,res)=>{
 req.resume();
 res.writeHead(429,{'content-type':'application/json','retry-after':'60'});
 res.end(JSON.stringify({error:{message:'fixture rate limit',code:'rate_limit_exceeded'}}));
}).listen(3028,'127.0.0.1');
