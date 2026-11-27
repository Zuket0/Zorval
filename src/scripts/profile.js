export function profileDisplayName(user){
  const name=user?.user_metadata?.display_name;
  return typeof name==='string'&&name.trim()?name.trim().replace(/\s+/g,' ').slice(0,60):'Mi cuenta';
}
export function setupProfile({context,toast}){
  const $=id=>document.getElementById(id);
  let current=profileDisplayName(context?.user);
  if(!context){try{current=localStorage.getItem('zorval-display-name')||'Mi cuenta';}catch{}}
  $('profile-name').textContent=current;
  $('display-name').value=current==='Mi cuenta'?'':current;
  $('profile-form').addEventListener('submit',async event=>{
    event.preventDefault();
    const name=$('display-name').value.trim().replace(/\s+/g,' ');
    if(!name){$('display-name').setCustomValidity('Escribe el nombre que quieres mostrar.');$('display-name').reportValidity();return;}
    $('save-profile').disabled=true;
    try{
      if(context){
        const {data,error}=await context.client.auth.updateUser({data:{display_name:name}});
        if(error||!data.user)throw error||new Error('Profile update failed');
        context.user=data.user;
      }else localStorage.setItem('zorval-display-name',name);
      $('display-name').value=name;$('profile-name').textContent=name;toast('Nombre actualizado.');
    }catch{toast('No se pudo guardar el nombre. Inténtalo de nuevo.');}
    finally{$('save-profile').disabled=false;}
  });
  $('display-name').addEventListener('input',()=>$('display-name').setCustomValidity(''));
}
