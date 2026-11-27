// Disposable loopback-only UI fixture. Never deployed; contains no real users or credentials.
import {PGlite} from '@electric-sql/pglite';
import {readFile,writeFile,cp,mkdtemp,symlink} from 'node:fs/promises';
import {createServer} from 'node:http';
import {tmpdir} from 'node:os';
import {resolve,join} from 'node:path';
import {emptyState} from '../../src/scripts/finance-state.js';
const root=resolve('.'),uid='11111111-1111-4111-8111-111111111111',db=new PGlite();
await db.exec(`create role anon;create role authenticated;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth,public to authenticated,anon;insert into auth.users values('${uid}');`);
await db.exec(await readFile('supabase/migrations/202611260001_finance_workspaces.sql','utf8'));
const state=emptyState();state.accounts[0].initial=100000;
state.transactions=Array.from({length:35},(_,i)=>({id:'tx'+i,type:'income',amount:100,account:'cash',category:'Trabajo',description:'Prueba '+i,date:'2026-11-27',created:i}));
state.debts=[{id:'debt',kind:'receivable',person:'Persona de prueba',amount:2000,date:'2026-11-26',description:'Prueba de deuda',created:1}];
await db.query('insert into public.finance_workspaces(user_id,state) values($1,$2)',[uid,JSON.stringify(state)]);
await db.exec(await readFile('supabase/migrations/202611270002_relational_finance.sql','utf8'));
await db.query("select set_config('request.jwt.claim.sub',$1,false)",[uid]);await db.exec('set role authenticated');
const signatures={finance_bootstrap_v2:[],finance_history_v2:['p_page','p_size','p_search','p_type'],finance_report_v2:['p_year','p_month'],finance_save_v2:['p_changes','p_revision'],finance_replace_v2:['p_state','p_revision'],finance_export_v2:[]};
const server=createServer(async(req,res)=>{
 try{
  if(req.method!=='POST'||req.url!=='/qa-rpc')throw new Error('Not found');
  let body='';for await(const chunk of req){body+=chunk;if(body.length>1000000)throw new Error('Too large');}
  const {name,args={}}=JSON.parse(body);if(!Object.hasOwn(signatures,name))throw new Error('Unknown function');
  const values=signatures[name].map(key=>typeof args[key]==='object'&&args[key]!==null?JSON.stringify(args[key]):args[key]);
  const result=await db.query('select public.'+name+'('+values.map((_,i)=>'$'+(i+1)).join(',')+') result',values);
  res.setHeader('Content-Type','application/json');res.end(JSON.stringify({data:result.rows[0].result,error:null}));
 }catch(error){res.setHeader('Content-Type','application/json');res.end(JSON.stringify({data:null,error:{code:error.code||'TEST',message:error.message}}));}
});
server.listen(4324,'127.0.0.1');
const preview=await mkdtemp(join(tmpdir(),'zorval-relational-'));
for(const entry of ['src','public','package.json'])await cp(join(root,entry),join(preview,entry),{recursive:true});
await symlink(join(root,'node_modules'),join(preview,'node_modules'),'junction');
await writeFile(join(preview,'astro.config.mjs'),"import {defineConfig} from 'astro/config';export default defineConfig({vite:{server:{proxy:{'/qa-rpc':{target:'http://127.0.0.1:4324'}}}}});");
await writeFile(join(preview,'src/scripts/auth.js'),`
import {cloudContext} from './cloud-context.js';import {createRelationalStore} from './relational-store.js';
const client={rpc:async(name,args)=>{const response=await fetch('/qa-rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name,args})});return response.json();},auth:{signOut:async()=>({error:null}),updateUser:async()=>({data:{user:{id:'${uid}'}}})}};
const {data,error}=await client.rpc('finance_bootstrap_v2');if(error)throw error;
const user={id:'${uid}'},repo=createRelationalStore(client,user,data);cloudContext.current={client,user,state:await repo.initialize(),revision:data.revision,relational:repo};
await import('./app.js');document.getElementById('auth-gate').hidden=true;document.body.setAttribute('data-auth-ready','');
`);
console.log(preview);
process.on('SIGINT',()=>{server.close();void db.close().then(()=>process.exit());});
