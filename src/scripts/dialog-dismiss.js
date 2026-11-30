// A backdrop click cancels; dragging out of a form never dismisses it.
let backdropPress=null;
function backdropDialog(event){
  const dialog=event.target;
  if(!(dialog instanceof HTMLDialogElement)||!dialog.open)return null;
  const rect=dialog.getBoundingClientRect();
  return event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom?dialog:null;
}
document.addEventListener('pointerdown',event=>{
  backdropPress=event.isPrimary&&event.button===0?backdropDialog(event):null;
},true);
document.addEventListener('pointercancel',()=>{backdropPress=null;},true);
document.addEventListener('click',event=>{
  const dialog=backdropDialog(event),pressed=backdropPress;backdropPress=null;
  if(!dialog||dialog!==pressed)return;
  event.preventDefault();event.stopPropagation();
  if(dialog.dispatchEvent(new Event('cancel',{cancelable:true})))dialog.close('cancel');
},true);
