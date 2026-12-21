import {runMarket} from '../_shared/market-worker.ts';
import {aiEnvironment} from '../_shared/providers.ts';
import {createClient} from '@supabase/supabase-js';
import {accountProvider,readMeter,sharedPause,publicCap} from '../_shared/account-ai.ts';
import {advanceResearch} from '../_shared/creative-research-engine.ts';
import {CreativeStore} from '../_shared/creative-research-store.ts';
const env=Deno.env.toObject();
Deno.serve(async req=>{
 if(req.method!=='POST')return new Response('Method not allowed',{status:405});
 if(!env.CREATIVE_CRON_SECRET||req.headers.get('x-creative-secret')!==env.CREATIVE_CRON_SECRET)return new Response('Unauthorized',{status:401});
 if(env.CREATIVE_RESEARCH_ENABLED!=='true')return Response.json({enabled:false});
 const admin=createClient(env.SUPABASE_URL!,env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}}),store=new CreativeStore(admin,Number(env.HARD_DAILY_CALLS)||100);
 try{
  if(new URL(req.url).searchParams.get('task')==='market')return Response.json(env.MARKET_ENABLED==='true'?await runMarket(admin,env):{enabled:false});
  const job=await store.claim();if(!job)return Response.json({processed:0});
  // One durable checkpoint per invocation. Never run the legacy market-monitor worker.
  const scoped=aiEnvironment(env,job.owner_id);
  const community=scoped.AI_SCOPE==='community';
  const ledger=(community?new CreativeStore(admin,publicCap):store).ledger(job);
  if(community&&(await readMeter(admin,job.owner_id)).poolEmpty)await ledger.fail(sharedPause);
  else await advanceResearch(job,ledger,accountProvider(admin,scoped),scoped);
  return Response.json({processed:1});
 }catch{console.error(JSON.stringify({event:'creative_worker_failed'}));return Response.json({error:'Research queue unavailable'},{status:503});}
});
