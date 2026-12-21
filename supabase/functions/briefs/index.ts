import {createClient} from '@supabase/supabase-js';
import {createBriefApi} from '../_shared/brief-api.ts';
import {BriefStore} from '../_shared/brief-store.ts';
const env=Deno.env.toObject();
const admin=createClient(env.SUPABASE_URL!,env.SUPABASE_SERVICE_ROLE_KEY!,{auth:{persistSession:false}});
Deno.serve(createBriefApi(env,async token=>{const client=createClient(env.SUPABASE_URL!,env.SUPABASE_ANON_KEY!,{auth:{persistSession:false}});const {data,error}=await client.auth.getUser(token);return error?null:data.user?.id??null;},new BriefStore(admin)));
