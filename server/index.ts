import { createServer } from 'node:http';
import { resolve } from 'node:path';
import { createLocalHandler } from './local-api.ts';
import { FileJournal } from './journal.ts';
const port=8787;
const handler=createLocalHandler(process.env,new FileJournal(resolve('.local-runtime')));
const server=createServer(async(req,res)=>{
 try{
  if(![`127.0.0.1:${port}`,`localhost:${port}`].includes(req.headers.host??'')){res.writeHead(403);res.end('Forbidden host');return;}
  if(req.url!=='/api/local'){res.writeHead(404);res.end('Not found');return;}
  const chunks:Buffer[]=[];let size=0;for await(const chunk of req){size+=Buffer.byteLength(chunk);if(size>5_000_000){res.writeHead(413);res.end('Request too large');return;}chunks.push(Buffer.from(chunk));}
  const headers=new Headers();for(const [key,value] of Object.entries(req.headers))if(value)headers.set(key,Array.isArray(value)?value.join(','):value);
  const response=await handler(new Request(`http://127.0.0.1:${port}${req.url}`,{method:req.method,headers,...(req.method==='GET'||req.method==='HEAD'?{}:{body:Buffer.concat(chunks).toString('utf8')})}));
  res.writeHead(response.status,Object.fromEntries(response.headers));res.end(await response.text());
 }catch{res.writeHead(500,{'Content-Type':'application/json'});res.end(JSON.stringify({error:'本机服务发生错误，原始想法不受影响。'}));}
});
server.listen(port,'127.0.0.1',()=>{console.log('IdeaC local API listening on http://127.0.0.1:8787 (secrets remain server-side)');process.send?.('ready');});
