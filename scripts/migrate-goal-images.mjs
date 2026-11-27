// Administrative tool. Never import into the web application or run in Vercel builds.
// node --env-file=.env.admin.local scripts/migrate-goal-images.mjs [--apply]
import {createClient} from '@supabase/supabase-js';
import {createHash,randomUUID} from 'node:crypto';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
const url=process.env.SUPABASE_URL||process.env.PUBLIC_SUPABASE_URL;
const key=process.env.SUPABASE_SECRET_KEY;
const apply=process.argv.includes('--apply');
if(!url||!key)throw new Error('Configura SUPABASE_URL y SUPABASE_SECRET_KEY en .env.admin.local.');
if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/.test(url))throw new Error('Usa una URL HTTPS de Supabase.');
let privileged=key.startsWith('sb_secret_');
if(!privileged){try{privileged=JSON.parse(Buffer.from(key.split('.')[1],'base64url')).role==='service_role';}catch{}}
if(!privileged)throw new Error('Esta herramienta requiere una clave administrativa, nunca una publishable.');
const client=createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false}});
const checked=result=>{if(result.error)throw new Error(result.error.message);return result.data;};
const hash=(bytes,algorithm='sha256')=>createHash(algorithm).update(bytes).digest('hex');
const backupDir=resolve('backups','before-storage-'+new Date().toISOString().replace(/[:.]/g,'-'));
const backedUp=new Set();
async function backup(user){
 if(backedUp.has(user))return;
 let row=checked(await client.from('finance_workspace_backups').select('*').eq('user_id',user).maybeSingle());
 if(!row)row=checked(await client.from('finance_workspaces').select('*').eq('user_id',user).single());
 await mkdir(backupDir,{recursive:true,mode:0o700});
 await writeFile(resolve(backupDir,user+'.json'),JSON.stringify(row,null,2),{flag:'wx',mode:0o600});backedUp.add(user);
}
let converted=0;
for(;;){
 const {data,error,count}=await client.from('goals').select('user_id,id,legacy_image',{count:'exact'}).like('legacy_image','data:image/%').order('user_id').order('id').limit(10);
 if(error)throw new Error(error.message);
 if(!apply){console.log(JSON.stringify({mode:'dry-run',imagesPending:count,instructions:'Añade --apply para crear respaldos y convertir imágenes.'}));break;}
 if(!data.length){console.log(JSON.stringify({mode:'completed',converted,backupDirectory:backedUp.size?backupDir:null}));break;}
 for(const row of data){
  await backup(row.user_id);
  const match=/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/.exec(row.legacy_image);
  if(!match)throw new Error('Imagen antigua inválida. Se conserva sin modificar.');
  const bytes=Buffer.from(match[2],'base64');if(!bytes.length||bytes.length>5242880)throw new Error('Imagen fuera del límite de Storage. Se conserva sin modificar.');
  const extension=match[1]==='jpeg'?'jpg':match[1],path=`${row.user_id}/${randomUUID()}.${extension}`;
  checked(await client.storage.from('goal-images').upload(path,bytes,{contentType:'image/'+match[1],upsert:false}));
  const downloaded=checked(await client.storage.from('goal-images').download(path));
  if(hash(Buffer.from(await downloaded.arrayBuffer()))!==hash(bytes))throw new Error('La verificación de la imagen falló. No se modifica el registro.');
  const changed=checked(await client.rpc('finance_migrate_image_v2',{p_user:row.user_id,p_goal:row.id,p_path:path,p_checksum:hash(row.legacy_image,'md5')}));
  if(!changed)throw new Error('Una meta cambió durante la conversión. Se conserva su versión actual; vuelve a ejecutar la herramienta.');
  converted++;console.log(JSON.stringify({converted}));
 }
}
