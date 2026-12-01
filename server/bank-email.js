import {convert} from 'html-to-text';

const normalized=value=>String(value||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().replace(/\s+/g,' ').trim();
export function samePerson(candidate,owner){
 const a=normalized(candidate).replace(/[^a-z ]/g,' ').trim().split(/\s+/),b=normalized(owner).replace(/[^a-z ]/g,' ').trim().split(/\s+/);
 if(a.length<3||b.length<3||a[0]!==b[0])return false;
 let position=0,full=0;
 for(const token of a){let found=false;while(position<b.length){const expected=b[position++];if(token===expected||(token.length===1&&expected.startsWith(token))){if(token.length>1)full++;found=true;break;}}if(!found)return false;}
 return full>=2;
}
export function address(value){const match=String(value||'').match(/(?:<|^)([^<>\s]+@[^<>\s]+)>?$/);return match?.[1]?.toLowerCase()||'';}
function parseYapeTransport(mail,text){
 if(!/^\s*(?:(?:rv|fw|fwd):\s*)*tu yapeo de servicio ha sido confirmado\s*$/i.test(mail.subject||''))return null;
 const clean=normalized(text);
 if(!clean.includes('notificaciones@yape.pe')||!clean.includes('tu pago fue realizado'))return null;
 if(!/empresa\s*:?\s*metropolitano y corredores\s+servicio\s*:?\s*recarga de tarjetas\b/i.test(text))return null;
 const amounts=[...text.matchAll(/monto pagado\s*:?\s*S\/\.?\s*([0-9]+(?:,[0-9]{3})*(?:\.[0-9]{2})?)(?![\d.,])/gi)];
 const operations=[...text.matchAll(/n[º°o.]?\s*(?:de\s+)?operaci[oó]n yape\s*:?\s*(\d{6,20})(?!\d)/gi)];
 const date=text.match(/fecha y hora\s*:?\s*(\d{1,2})\s+(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)\.?,?\s+(\d{4})\s*-\s*(\d{1,2}):(\d{2})\s*(am|pm)/i);
 if(amounts.length!==1||operations.length!==1||!date)return null;
 const amount=Math.round(Number(amounts[0][1].replaceAll(',',''))*100);
 const months={ene:0,feb:1,mar:2,abr:3,may:4,jun:5,jul:6,ago:7,sep:8,set:8,oct:9,nov:10,dic:11};
 const [,day,month,year,hour,minute,period]=date;
 if(!Number.isSafeInteger(amount)||amount<=0||+hour<1||+hour>12||+minute>59)return null;
 const bankDate=`${year}-${String(months[month.toLowerCase()]+1).padStart(2,'0')}-${day.padStart(2,'0')}`;
 const local=Date.UTC(+year,months[month.toLowerCase()],+day,(+hour%12)+(period.toLowerCase()==='pm'?12:0),+minute);
 if(new Date(local).toISOString().slice(0,10)!==bankDate)return null;
 return {provider:'yape',kind:'transport_topup',category:'Transporte',operation:operations[0][1],amount,date:bankDate,occurredAt:new Date(local+5*3600000).toISOString(),recipient:'Metropolitano',destination:'Transporte'};
}

export function parseBankEmail(mail){
 if((mail.text?.length||0)>500000||(mail.html?.length||0)>500000)return null;
 const raw=mail.text||convert(mail.html||'',{wordwrap:false,selectors:[{selector:'img',format:'skip'},{selector:'a',options:{ignoreHref:true}}]});
 if(raw.length>500000)return null;
 const text=raw.replace(/\s+/g,' ').trim();
 if(/tu yapeo de servicio ha sido confirmado/i.test(mail.subject||''))return parseYapeTransport(mail,text);
 const transport=normalized(text).includes('constancia de recarga plin a tarjeta de transporte');
 if(!/constancia de pago plin/i.test(mail.subject||'')||(!transport&&!normalized(text).includes('constancia de pago plin')))return null;
 // A forwarded receipt must identify the original bank sender, not just its display name.
 if(!normalized(text).includes('servicioalcliente@netinterbank.com.pe'))return null;
 const code=text.match(/c[oó]digo de operaci[oó]n\s*:?\s*(\d{6,20})/i)?.[1];
 const recipient=transport?'Metropolitano':text.match(/destinatario\s*:?\s*(.{2,160}?)\s+destino\s*:/i)?.[1]||text.match(/destinatario\s*:?\s*(.{2,160}?)\s+destino\s+/i)?.[1];
 const destination=transport?'Transporte':text.match(/\bdestino\s*:?\s*(.{2,80}?)\s+monto y moneda/i)?.[1];
 const amounts=[...text.matchAll(/(?:monto y moneda|moneda y monto)\s*:?\s*S\/\.?\s*([0-9]+(?:,[0-9]{3})*(?:\.[0-9]{2})?)(?![\d.,])/gi)];
 const date=transport?text.match(/constancia de recarga plin a tarjeta de transporte\s+(\d{1,2})\s+(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)\.?\s+(\d{4})\s+(\d{1,2}):(\d{2})\s*(AM|PM)/i):text.match(/fecha y hora\s*:?\s*(\d{1,2})\s+(ene|feb|mar|abr|may|jun|jul|ago|sep|set|oct|nov|dic)\.?\s+(\d{4})\s+(\d{1,2}):(\d{2})\s*(AM|PM)/i);
 if(!code||!recipient||!destination||amounts.length!==1||!date)return null;
 const amount=Math.round(Number(amounts[0][1].replaceAll(',',''))*100);
 if(!Number.isSafeInteger(amount)||amount<=0)return null;
 const months={ene:0,feb:1,mar:2,abr:3,may:4,jun:5,jul:6,ago:7,sep:8,set:8,oct:9,nov:10,dic:11};
 const [,day,month,year,hour,minute,period]=date;
 if(+hour<1||+hour>12||+minute>59)return null;
 const bankDate=`${year}-${String(months[month.toLowerCase()]+1).padStart(2,'0')}-${day.padStart(2,'0')}`;
 const local=Date.UTC(+year,months[month.toLowerCase()],+day,(+hour%12)+(period.toUpperCase()==='PM'?12:0),+minute);
 if(new Date(local).toISOString().slice(0,10)!==bankDate)return null;
 return {provider:'interbank',kind:transport?'transport_topup':'plin',category:transport?'Transporte':'Otros gastos',operation:code,amount,date:bankDate,occurredAt:new Date(local+5*3600000).toISOString(),recipient:recipient.trim(),destination:destination.trim()};
}
