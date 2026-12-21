import { spawn } from 'node:child_process';
import { createServer } from 'vite';
// The supervisor never reads the secret file. Only the backend process loads it.
const backend=spawn(process.execPath,['--env-file-if-exists=.env.server.local','--import','tsx','server/index.ts'],{stdio:['inherit','inherit','inherit','ipc'],windowsHide:true});
let vite,closing=false;async function stop(code=0){if(closing)return;closing=true;backend.kill();await vite?.close();process.exit(code);}
process.on('SIGINT',()=>void stop());process.on('SIGTERM',()=>void stop());
try{
 await new Promise((resolve,reject)=>{backend.once('message',message=>{if(message==='ready')resolve();});backend.once('error',reject);backend.once('exit',()=>reject(new Error('Local API could not start.')));});
 backend.on('exit',()=>{if(!closing){console.error('Local API stopped.');void stop(1);}});
 vite=await createServer({define:{__LOCAL_API__:'true'},server:{host:'127.0.0.1'}});await vite.listen();vite.printUrls();
}catch(error){console.error(error instanceof Error?error.message:'Local startup failed.');await stop(1);}
