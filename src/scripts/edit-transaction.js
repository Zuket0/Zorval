import '../styles/edit-transaction.css';

export function setupTransactionEditor({categoriesFor,onSave,toast}){
 const dialog=document.createElement('dialog');dialog.className='transaction-edit-dialog';dialog.setAttribute('aria-labelledby','edit-movement-title');
 dialog.innerHTML=`<form><div class="dialog-heading"><h2 id="edit-movement-title">Editar movimiento</h2><button type="button" class="icon-button" aria-label="Cerrar edición">×</button></div><label>Descripción<input name="description" maxlength="160" placeholder="Ej. Compra de pan"></label><label>Categoría<select name="category" required></select></label><label data-financial-class>Tratamiento en informes<select name="financialClass"><option value="ordinary">Ingreso o gasto habitual</option><option value="loan_principal">Dinero de un préstamo (capital)</option></select></label><button class="primary-button" type="submit">Guardar cambios</button></form>`;
 document.body.append(dialog);const form=dialog.querySelector('form'),description=form.elements.description,category=form.elements.category,financialClass=form.elements.financialClass,save=form.querySelector('[type="submit"]');let current=null,trigger=null;
 dialog.querySelector('[type="button"]').addEventListener('click',()=>dialog.close());
 dialog.addEventListener('close',()=>{current=null;if(trigger?.isConnected)trigger.focus();});
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(!current||save.disabled)return;
  const labels={id:current.id,description:description.value.trim(),category:category.value};if(!financialClass.disabled)labels.financialClass=financialClass.value;
  save.disabled=true;
  try{if(await onSave(labels)){dialog.close();toast('Movimiento actualizado.');}}
  catch{toast('No se pudieron guardar los cambios. Inténtalo de nuevo.');}
  finally{save.disabled=false;}
 });
 return {open(transaction){
  current={id:transaction.id};financialClass.disabled=!!transaction.transferGroup||!!transaction.debtAllocations?.length;financialClass.closest('label').hidden=financialClass.disabled;financialClass.value=transaction.financialClass||'ordinary';trigger=document.activeElement;description.value=transaction.description||'';
  const choices=[...new Set([transaction.category,...categoriesFor(transaction.type)].filter(Boolean))];
  category.replaceChildren(...choices.map(value=>new Option(value,value)));category.value=transaction.category;save.disabled=false;dialog.showModal();description.focus();
 }};
}
