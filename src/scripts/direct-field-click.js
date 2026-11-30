// Keep native label associations for accessible names, but activate fields only
// when the user clicks the control itself, including dynamically created forms.
document.addEventListener('click',event=>{
  const target=event.target;
  if(!(target instanceof Element)||!target.closest('label'))return;
  if(target.closest('input,select,textarea,button,a,[role="button"],[contenteditable="true"]'))return;
  event.preventDefault();
  const active=document.activeElement;
  if(active instanceof HTMLElement&&active.matches('input,select,textarea,[contenteditable="true"]'))active.blur();
},true);
