import {Resend} from 'resend';
import {createClient} from '@supabase/supabase-js';
import {createReceiver} from '../server/resend-handler.js';

export default {
 async fetch(request){
  const key=process.env.RESEND_API_KEY,dbKey=process.env.SUPABASE_SECRET_KEY;
  const url=process.env.SUPABASE_URL||process.env.PUBLIC_SUPABASE_URL;
  return createReceiver({
   resend:key?new Resend(key):null,
   db:dbKey&&url?createClient(url,dbKey,{auth:{persistSession:false,autoRefreshToken:false},global:{fetch:(input,init={})=>fetch(input,{...init,signal:AbortSignal.timeout(15000)})}}):null,
   secret:process.env.RESEND_WEBHOOK_SECRET
  })(request);
 }
};
