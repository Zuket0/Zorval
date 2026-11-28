import {createHash} from 'node:crypto';
import {address,parseBankEmail,samePerson} from './bank-email.js';

const reply=(status,body)=>Response.json(body,{status,headers:{'Cache-Control':'no-store'}});
export function createReceiver({resend,db,secret}){
 return async request=>{
  if(request.method==='GET')return reply(200,{receiver:'zorval-bank-email',configured:!!(resend&&db&&secret)});
  if(request.method!=='POST')return reply(405,{error:'Method not allowed'});
  if(!resend||!db||!secret)return reply(503,{error:'Receiver not configured'});
  if(Number(request.headers.get('content-length'))>100000)return reply(413,{error:'Payload too large'});
  let event;
  try{
   const reader=request.body?.getReader();if(!reader)return reply(400,{error:'Missing body'});
   const chunks=[];let size=0;
   while(true){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>100000){await reader.cancel();return reply(413,{error:'Payload too large'});}chunks.push(Buffer.from(value));}
   event=resend.webhooks.verify({payload:Buffer.concat(chunks).toString('utf8'),headers:{id:request.headers.get('svix-id'),timestamp:request.headers.get('svix-timestamp'),signature:request.headers.get('svix-signature')},webhookSecret:secret});
  }catch{return reply(400,{error:'Invalid signature'});}
  if(event.type!=='email.received')return reply(200,{status:'ignored'});
  const id=event.data?.email_id;
  if(!/^[a-f0-9-]{36}$/i.test(id||''))return reply(400,{error:'Invalid event'});
  try{
   // Fetch from Resend after verifying the webhook. Never trust a supplied email body or URL.
   const {data:mail,error}=await resend.emails.receiving.get(id);
   if(error||!mail)return reply(503,{error:'Email temporarily unavailable'});
   const recipients=[...new Set((mail.to||[]).map(address).filter(Boolean))];
   if(!recipients.length)return reply(200,{status:'ignored'});
   const {data:routes,error:routeError}=await db.from('bank_email_routes').select('recipient,forwarder,owner_name,enabled').in('recipient',recipients).eq('enabled',true);
   if(routeError)return reply(503,{error:'Route configuration unavailable'});
   if(routes?.length!==1)return reply(200,{status:'ignored'});
   const route=routes[0];
   // Only the authorized owner can forward receipts to their route. Require recipient-domain
   // authentication from Resend's receiving server, not an attacker-controlled MIME header.
   if(address(mail.from)!==route.forwarder||mail.authentication?.dmarc!=='pass')return reply(200,{status:'rejected_sender'});
   const parsed=parseBankEmail(mail);
   if(!parsed)return reply(200,{status:'unsupported_format'});
   const transfer=samePerson(parsed.recipient,route.owner_name)&&parsed.destination.toLowerCase()==='yape';
   const eventId=createHash('sha256').update([route.recipient,parsed.provider,parsed.operation,parsed.date].join('|')).digest('hex');
   const {data,error:writeError}=await db.rpc('receive_bank_email_v1',{p_route:route.recipient,p_message_id:id,p_event_id:eventId,p_receipt:{...parsed,transfer}});
   if(writeError)return reply(503,{error:'Unable to save receipt'});
   return reply(200,{status:data.status});
  }catch{return reply(503,{error:'Temporary processing failure'});}
 };
}
