import './dialog-dismiss.js';
import './direct-field-click.js';
import {createClient} from '@supabase/supabase-js';
import {cloudContext} from './cloud-context.js';
import {normalizeState} from './finance-state.js';
import {profileDisplayName} from './profile.js';
import {createRelationalStore} from './relational-store.js';

const $=id=>document.getElementById(id);
const url=import.meta.env.PUBLIC_SUPABASE_URL;
const publicKey=import.meta.env.PUBLIC_SUPABASE_PUBLISHABLE_KEY;
const invitation=/type=(invite|recovery)/.test(location.hash)||new URLSearchParams(location.search).get('mode')==='set-password';
let changingPassword=invitation,started=false,loading=false,activeUser=null,client;
function message(text,error=false){$('auth-message').textContent=text;$('auth-message').classList.toggle('error',error);}
function form(mode){
  document.body.removeAttribute('data-auth-ready');
  for(const name of ['login','reset','password'])$(name+'-form').hidden=name!==mode;
  $('auth-title').textContent={login:'Iniciar sesión',reset:'Recuperar contraseña',password:'Crear contraseña',loading:'Zorval'}[mode]||'Zorval';
}
function busy(value){
  if(!value&&loading)return;
  document.querySelectorAll('#auth-gate button,#auth-gate input').forEach(el=>el.disabled=value);
  $('login-form').setAttribute('aria-busy',String(value));
  if(!value)$('login-submit').textContent='Iniciar sesión';
}
async function loadWorkspace(user){
  const migrated=await client.rpc('finance_bootstrap_v2');
  if(!migrated.error){
    const relational=createRelationalStore(client,user,migrated.data);
    return {state:await relational.initialize(),revision:migrated.data.revision,relational};
  }
  if(!['PGRST202','42883'].includes(migrated.error.code))throw migrated.error;
  let result=await client.from('finance_workspaces').select('state,revision').eq('user_id',user.id).maybeSingle();
  if(result.error)throw result.error;
  if(!result.data){
    result=await client.from('finance_workspaces').insert({user_id:user.id}).select('state,revision').single();
    if(result.error?.code==='23505')result=await client.from('finance_workspaces').select('state,revision').eq('user_id',user.id).single();
    if(result.error)throw result.error;
  }
  return {state:normalizeState(result.data.state),revision:result.data.revision};
}
async function launch(session){
  if(loading)return;
  if(started){if(session?.user.id!==activeUser||!document.body.hasAttribute('data-auth-ready')){document.body.removeAttribute('data-auth-ready');location.reload();}return;}
  if(!session){form('login');busy(false);message('');return;}
  if(changingPassword){form('password');busy(false);message('Usa al menos 12 caracteres.');return;}
  loading=true;form('login');busy(true);$('login-submit').textContent='Cargando datos…';message('');$('auth-retry').hidden=true;$('auth-signout').hidden=true;
  try{
    const {data,error}=await client.auth.getUser();if(error||!data.user)throw error||new Error('Session expired');
    const workspace=await loadWorkspace(data.user);
    cloudContext.current={client,user:data.user,...workspace};
    activeUser=data.user.id;
    await import('./app.js');
    started=true;$('auth-gate').hidden=true;document.body.setAttribute('data-auth-ready','');
    $('profile-name').textContent=profileDisplayName(data.user);$('profile-mode').textContent='Cuenta personal';
    $('logout').hidden=false;
  }catch(error){
    message(error?.code==='42P01'||error?.code==='PGRST205'?'Falta crear las tablas de Zorval en Supabase. Ejecuta la migración SQL y reintenta.':'No se pudieron cargar tus datos. Comprueba la conexión y la configuración de Supabase.',true);
    $('auth-retry').hidden=false;$('auth-signout').hidden=false;
  }finally{loading=false;busy(false);}
}

$('login-form').addEventListener('submit',async event=>{
  event.preventDefault();busy(true);$('login-submit').textContent='Iniciando sesión…';message('');
  try{const {data,error}=await client.auth.signInWithPassword({email:$('login-email').value.trim(),password:$('login-password').value});if(error){message('No se pudo iniciar sesión. Revisa tu correo y contraseña.',true);return;}$('login-password').value='';await launch(data.session);}
  catch{message('No se pudo conectar con Supabase. Inténtalo de nuevo.',true);}finally{busy(false);}
});
$('forgot-password').addEventListener('click',()=>{form('reset');$('reset-email').value=$('login-email').value;message('');});
$('back-to-login').addEventListener('click',()=>{form('login');message('');});
$('reset-form').addEventListener('submit',async event=>{
  event.preventDefault();busy(true);
  try{const {error}=await client.auth.resetPasswordForEmail($('reset-email').value.trim(),{redirectTo:location.origin+'/?mode=set-password'});message(error?'No se pudo enviar el enlace. Inténtalo más tarde.':'Si el correo está registrado, recibirás un enlace para cambiar la contraseña.',!!error);}
  catch{message('No se pudo conectar. Inténtalo de nuevo.',true);}finally{busy(false);}
});
$('password-form').addEventListener('submit',async event=>{
  event.preventDefault();
  if($('new-password').value!==$('repeat-password').value){message('Las contraseñas no coinciden.',true);return;}
  busy(true);
  try{const {error}=await client.auth.updateUser({password:$('new-password').value});if(error){message('No se pudo guardar la contraseña. Revisa los requisitos o solicita un enlace nuevo.',true);return;}
    changingPassword=false;$('password-form').reset();history.replaceState(null,'',location.pathname);const {data}=await client.auth.getSession();await launch(data.session);
  }catch{message('No se pudo conectar. Inténtalo de nuevo.',true);}finally{busy(false);}
});
async function signOut(){
  try{const {error}=await client.auth.signOut({scope:"local"});if(error)throw error;location.replace(location.pathname);}
  catch{message('No se pudo cerrar la sesión. Inténtalo de nuevo.',true);}
}
$('auth-signout').addEventListener('click',signOut);
$('auth-retry').addEventListener('click',async()=>{const {data}=await client.auth.getSession();await launch(data.session);});

if(!url||!publicKey||/sb_secret_|service_role/.test(publicKey)){
  form('loading');message('Falta configurar la conexión pública con Supabase.',true);
  if(import.meta.env.DEV){$('local-demo').hidden=false;$('local-demo').addEventListener('click',async()=>{await import('./app.js');$('auth-gate').hidden=true;document.body.setAttribute('data-auth-ready','');});}
}else{
  try{
    if(!/^https:\/\/[a-z0-9-]+\.supabase\.co\/?$/i.test(url))throw new Error('Invalid project URL');
    client=createClient(url,publicKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
    client.auth.onAuthStateChange((event,session)=>{
      if(event==='PASSWORD_RECOVERY'){changingPassword=true;form('password');}
      if(event==='SIGNED_OUT'&&started){$('auth-gate').hidden=false;form('login');message('La sesión terminó. Inicia sesión para continuar.');return;}
      setTimeout(()=>{void launch(session);},0);
    });
    busy(true);$('login-submit').textContent='Cargando datos…';
    const {data,error}=await client.auth.getSession();
    if(error)throw error;
    await launch(data.session);
  }catch{form('login');busy(false);message('No se pudo iniciar la conexión con Supabase. Comprueba la configuración.',true);}
}
