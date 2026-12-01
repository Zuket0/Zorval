import test from 'node:test';
import assert from 'node:assert/strict';
import {Resend} from 'resend';
import {createHmac,randomBytes} from 'node:crypto';
import {parseBankEmail,samePerson} from '../server/bank-email.js';
import {createReceiver} from '../server/resend-handler.js';

const text='De: Interbank Servicio al Cliente <servicioalcliente@netinterbank.com.pe> Constancia de Pago Plin Hola, JUAN Código de operación 50242111 Fecha y hora 28 Nov 2026 10:37 AM Cuenta cargo Cuenta Simple Soles Destinatario Luis A Aquijes S Destino Yape Monto y moneda S/ 3.00';
const mail={id:'11111111-1111-4111-8111-111111111111',from:'Juan <owner@hotmail.com>',to:['route@estutalo.resend.app'],authentication:{dmarc:'pass'},subject:'RV: Constancia de Pago Plin',text};
test('extracts full forwarded Plin receipt and uses bank time in Peru',()=>{
 const result=parseBankEmail(mail);assert.equal(result.amount,300);assert.equal(result.operation,'50242111');assert.equal(result.recipient,'Luis A Aquijes S');assert.equal(result.occurredAt,'2026-11-28T15:37:00.000Z');assert.equal(samePerson(result.recipient,'Juan Carlos Chavez Espinoza'),false);
 assert.equal(parseBankEmail({...mail,text:text.replace('S/ 3.00','US$3.00')}),null);
 assert.equal(parseBankEmail({...mail,text:text.slice(0,text.indexOf('Monto'))}),null);
 assert.equal(parseBankEmail({...mail,text:text.replace('28 Nov','31 Nov')}),null);
 assert.equal(parseBankEmail({...mail,text:text.replace('servicioalcliente@netinterbank.com.pe','otro@example.com')}),null);
});
test('extracts transport top-up with bank amount and date',()=>{
 const result=parseBankEmail({...mail,text:'De: servicioalcliente@netinterbank.com.pe Hola JUAN Constancia de recarga Plin a tarjeta de transporte 28 Nov. 2026 05:12 PM Código de operación: 01885711 Cuenta cargo: Cuenta Simple Soles Tarjeta de transporte: 2491745874 Moneda y monto: S/ 5.00 No olvides actualizar tu saldo Metropolitano.'});
 assert.equal(result.amount,500);assert.equal(result.operation,'01885711');assert.equal(result.kind,'transport_topup');assert.equal(result.category,'Transporte');assert.equal(result.occurredAt,'2026-11-28T22:12:00.000Z');
});
test('parses receipt HTML without fetching remote images or links',()=>{
 const result=parseBankEmail({...mail,text:null,html:'<p>'+text.replaceAll('<','&lt;').replaceAll('>','&gt;')+'</p><img src="https://example.com/tracker">'});assert.equal(result.amount,300);
});
test('verifies raw webhook signature before reading email and binds receipt to authorized owner',async()=>{
 const key=randomBytes(32),secret='whsec_'+key.toString('base64'),sdk=new Resend('re_test');let fetched=0,written=[];
 const resend={webhooks:sdk.webhooks,emails:{receiving:{get:async()=>{fetched++;return {data:mail,error:null};}}}};
 const db={from:()=>({select:()=>({in:()=>({eq:async()=>({data:[{recipient:mail.to[0],forwarder:'owner@hotmail.com',owner_name:'Juan Carlos Chavez Espinoza'}],error:null})})})}),rpc:async(name,args)=>{written.push({name,args});return {data:{status:'created'},error:null};}};
 const handler=createReceiver({resend,db,secret});
 function request(payload,valid=true){const id='msg_test',timestamp=String(Math.floor(Date.now()/1000));const signature=createHmac('sha256',key).update(`${id}.${timestamp}.${payload}`).digest('base64');return new Request('https://example.com/api/resend-inbound',{method:'POST',body:payload,headers:{'svix-id':id,'svix-timestamp':timestamp,'svix-signature':valid?'v1,'+signature:'bad'}});}
 const payload=JSON.stringify({type:'email.received',data:{email_id:mail.id}});
 assert.equal((await handler(request(payload,false))).status,400);assert.equal(fetched,0);
 assert.equal((await handler(request(payload))).status,200);assert.equal(written.length,1);assert.equal(written[0].args.p_receipt.transfer,false);
 const hash=written[0].args.p_event_id;await handler(request(payload));assert.equal(written[1].args.p_event_id,hash);
 mail.from='attacker@example.com';await handler(request(payload));assert.equal(written.length,2);mail.from='owner@hotmail.com';
 mail.authentication.dmarc='fail';await handler(request(payload));assert.equal(written.length,2);mail.authentication.dmarc='pass';
 assert.equal((await handler(new Request('https://example.com/api/resend-inbound'))).status,200);
});

const yapeText='De: YAPE Notificaciones <notificaciones@yape.pe> Hola JUAN ¡Tu pago fue realizado! Monto pagado S/ 5.00 Yapero(a) JUAN CARLOS CHAVEZ ESPINOZA Número de celular *** *** 418 Fecha y hora 01 Dic, 2026 - 05:04 pm Nº de operación Yape 01559258 Detalle del servicio Empresa Metropolitano y Corredores Servicio Recarga de Tarjetas Código de usuario 2491745874 Titular del servicio Tarj. Preferencial Universitario';
const yapeMail={subject:'RV: Tu yapeo de servicio ha sido confirmado',text:yapeText};
test('Yape Metropolitano uses the receipt date, operation and BCP/Yape expense category',()=>{
 const parsed=parseBankEmail(yapeMail);
 assert.deepEqual(parsed,{provider:'yape',kind:'transport_topup',category:'Transporte',operation:'01559258',amount:500,date:'2026-12-01',occurredAt:'2026-12-01T22:04:00.000Z',recipient:'Metropolitano',destination:'Transporte'});
 assert.deepEqual(parseBankEmail({...yapeMail,text:null,html:'<p>'+yapeText.replaceAll('<','&lt;').replaceAll('>','&gt;')+'</p>'}),parsed);
 for(const [before,after] of [['5.00','US$5.00'],['01 Dic','32 Dic'],['notificaciones@yape.pe','other@example.com'],['Metropolitano y Corredores','Otra empresa'],['01559258','']])assert.equal(parseBankEmail({...yapeMail,text:yapeText.replace(before,after)}),null);
 assert.equal(parseBankEmail({...yapeMail,text:yapeText+' Monto pagado S/ 10.00'}),null);
});
