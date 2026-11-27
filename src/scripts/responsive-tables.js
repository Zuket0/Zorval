
export function setupResponsiveTables(){
  document.querySelectorAll('.table-scroll table').forEach(table=>{
    const labels=[...table.querySelectorAll('thead th')].map(th=>th.textContent.trim());
    const update=()=>table.querySelectorAll('tbody tr').forEach(row=>{
      [...row.cells].forEach((cell,index)=>{if(cell.colSpan===1)cell.dataset.label=labels[index]||'Acciones';});
    });
    update();
    new MutationObserver(update).observe(table.tBodies[0],{childList:true,subtree:true});
  });
}
