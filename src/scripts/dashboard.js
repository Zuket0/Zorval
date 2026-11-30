import {countsInReports} from './financial-class.js';
const $=id=>document.getElementById(id);
const months=['Enero','Febrero','Marzo','Abril','Mayo','Junio','Julio','Agosto','Septiembre','Octubre','Noviembre','Diciembre'];
const colors=['#19846a','#4c9dca','#d4a15b','#8e80b8','#cf7883','#67aaa0','#a5b966','#b88f72','#6b84a6','#cb985b','#847891','#659261'];
export function periodSummary(transactions,year,month='all'){
  const filtered=transactions.filter(item=>countsInReports(item) && item.date.slice(0,4)===String(year) && (month==='all'||Number(item.date.slice(5,7))===Number(month)));
  let income=0,expenses=0;const categories=new Map();
  for(const item of filtered){if(item.type==='income')income+=item.amount;else{expenses+=item.amount;const name=item.category?.trim()||'Sin categoría';categories.set(name,(categories.get(name)||0)+item.amount);}}
  return {income,expenses,net:income-expenses,count:filtered.length,categories:[...categories].map(([name,amount])=>({name,amount})).sort((a,b)=>b.amount-a.amount||a.name.localeCompare(b.name,'es'))};
}
export function chartPeriods(transactions,mode,year,years){return mode==='month'?months.map((label,index)=>({label:label.slice(0,3),fullLabel:`${label} ${year}`,year,month:String(index+1),...periodSummary(transactions,year,index+1)})):years.map(value=>({label:String(value),fullLabel:String(value),year:value,month:'all',...periodSummary(transactions,value)}));}
function svgNode(tag,attributes={},text){const el=document.createElementNS('http://www.w3.org/2000/svg',tag);for(const [key,value]of Object.entries(attributes))el.setAttribute(key,String(value));if(text!==undefined)el.textContent=text;return el;}
export function setupDashboard({state,money,localDate,node,repo,toast}){
  let year=localDate().slice(0,4),month=String(Number(localDate().slice(5,7))),mode='month';
  $('dashboard-month').append(...months.map((name,index)=>new Option(name,String(index+1))));
  function selectPeriod(value,selectedMonth){year=String(value);month=String(selectedMonth);renderDashboard();}
  const compact=matchMedia('(max-width:700px)');
  compact.addEventListener('change',()=>renderDashboard());
  function drawBars(data){

    const small=compact.matches;const width=small?Math.max(260,Math.min(640,window.innerWidth-60)):Math.max(650,data.length*66+80),height=small?280:310,left=small?46:68,right=small?8:18,top=24,bottom=small?58:49;
    const plotHeight=height-top-bottom,plotWidth=width-left-right;const largest=Math.max(0,...data.flatMap(item=>[item.income,item.expenses]));
    const raw=Math.max(1,largest/100);const power=10**Math.floor(Math.log10(raw));const normalized=raw/power;const factor=[1,2,2.5,5,10].find(value=>value>=normalized);const max=largest?factor*power*100:10000;
    const svg=svgNode('svg',{viewBox:`0 0 ${width} ${height}`,width,height,role:'group','aria-label':mode==='month'?`Ingresos y gastos mensuales de ${year}`:'Ingresos y gastos anuales'});
    for(let tick=0;tick<=4;tick++){const y=top+plotHeight-tick*plotHeight/4;svg.append(svgNode('line',{x1:left,x2:width-right,y1:y,y2:y,stroke:'#e8efeb','stroke-dasharray':tick?'3 5':'none'}));const amount=max*tick/4;const label=new Intl.NumberFormat('es-PE',{notation:'compact',maximumFractionDigits:1}).format(amount/100);svg.append(svgNode('text',{x:left-10,y:y+4,'text-anchor':'end',class:'chart-axis-label',style:small?'font-size:10px':''},`S/ ${label}`));}
    const slot=plotWidth/data.length,barWidth=Math.min(18,slot*.25);
    data.forEach((item,index)=>{
      const center=left+(index+.5)*slot;const selected=String(item.year)===year&&(mode==='year'||item.month===month);
      const group=svgNode('g',{role:'button',tabindex:'0',class:`chart-period ${selected?'selected':''}`,'aria-label':`${item.fullLabel}: ingresos ${money(item.income)}, gastos ${money(item.expenses)}`,'aria-pressed':String(selected)});
      group.append(svgNode('rect',{x:left+index*slot+3,y:top-10,width:slot-6,height:plotHeight+42,rx:7,fill:selected?'#eef6f1':'transparent',class:'chart-hit-area'}));
      for(const [kind,color,offset]of [['income','#19846a',-barWidth-2],['expenses','#d77a7a',2]]){const barHeight=item[kind]/max*plotHeight;group.append(svgNode('rect',{x:center+offset,y:top+plotHeight-barHeight,width:barWidth,height:barHeight,rx:3,fill:color}));}
      group.append(svgNode('text',{x:center,y:height-22,'text-anchor':small?'end':'middle',class:'chart-axis-label',style:small?'font-size:11px':'',transform:small?`rotate(-50 ${center} ${height-22})`:''},item.label));group.append(svgNode('title',{},`${item.fullLabel}\nIngresos: ${money(item.income)}\nGastos: ${money(item.expenses)}`));
      const choose=()=>selectPeriod(item.year,item.month);group.addEventListener('click',choose);group.addEventListener('keydown',event=>{if(event.key==='Enter'||event.key===' '){event.preventDefault();choose();}});svg.append(group);
    });
    $('dashboard-bars').replaceChildren(svg);
  }
  function drawCategories(summary){
    const svg=svgNode('svg',{viewBox:'0 0 220 220',width:220,height:220,role:'img','aria-label':summary.expenses?'Distribución de gastos por categoría':'Sin gastos en el período'});const radius=83,circumference=2*Math.PI*radius;
    svg.append(svgNode('circle',{cx:110,cy:110,r:radius,fill:'none',stroke:'#edf2ef','stroke-width':27}));
    let offset=0;
    summary.categories.forEach((category,index)=>{const length=category.amount/summary.expenses*circumference;const segment=svgNode('circle',{cx:110,cy:110,r:radius,fill:'none',stroke:colors[index%colors.length],'stroke-width':27,'stroke-dasharray':`${length} ${circumference-length}`,'stroke-dashoffset':-offset,transform:'rotate(-90 110 110)'});segment.append(svgNode('title',{},`${category.name}: ${money(category.amount)} (${(category.amount/summary.expenses*100).toFixed(1)}%)`));svg.append(segment);offset+=length;});
    $('dashboard-donut').replaceChildren(svg);$('dashboard-donut-total').textContent=money(summary.expenses);
    $('dashboard-category-legend').replaceChildren(...summary.categories.map((category,index)=>{const row=node('div','category-legend-row');const swatch=node('i');swatch.style.background=colors[index%colors.length];const name=node('span','category-legend-name',category.name);const amount=node('strong','',money(category.amount));const share=node('small','',`${(category.amount/summary.expenses*100).toFixed(1)}%`);row.append(swatch,name,amount,share);return row;}));
    if(!summary.categories.length)$('dashboard-category-legend').append(node('div','dashboard-no-data','Sin gastos en este período'));
  }
  let reportTicket=0;
  async function renderDashboard(){
    const ticket=++reportTicket;let report=null;
    if(repo){try{report=await repo.report(year,month);if(ticket!==reportTicket)return;}catch{toast?.('No se pudo cargar el resumen financiero.');return;}}
    const years=[...new Set([localDate().slice(0,4),year,...(report?report.yearly.map(item=>String(item.year)):state.transactions.map(item=>item.date.slice(0,4)))])].sort((a,b)=>Number(a)-Number(b));
    $('dashboard-year').replaceChildren(...[...years].reverse().map(value=>new Option(value,value)));$('dashboard-year').value=year;$('dashboard-month').value=month;
    const summary=report?report.summary:periodSummary(state.transactions,year,month);const period=month==='all'?year:`${months[Number(month)-1]} ${year}`;
    $('dashboard-income').textContent=money(summary.income);$('dashboard-expenses').textContent=money(summary.expenses);$('dashboard-net').textContent=money(summary.net);$('dashboard-net').classList.toggle('negative',summary.net<0);$('dashboard-transaction-count').textContent=`${summary.count} ${summary.count===1?'movimiento':'movimientos'}`;
    document.querySelectorAll('.dashboard-period').forEach(el=>el.textContent=period);$('dashboard-category-period').textContent=period;$('dashboard-bars-title').textContent=mode==='month'?'Ingresos y gastos por mes':'Ingresos y gastos por año';$('dashboard-bars-period').textContent=mode==='month'?year:'';
    document.querySelectorAll('[data-chart-mode]').forEach(button=>button.setAttribute('aria-pressed',String(button.dataset.chartMode===mode)));
    const periods=report?(mode==='month'?months.map((label,index)=>({label:label.slice(0,3),fullLabel:label+' '+year,year,month:String(index+1),income:0,expenses:0,...report.monthly.find(item=>item.month===index+1),month:String(index+1)})):years.map(value=>({label:String(value),fullLabel:String(value),year:value,month:'all',income:0,expenses:0,...report.yearly.find(item=>String(item.year)===String(value))}))):chartPeriods(state.transactions,mode,year,years);
    drawBars(periods);drawCategories(summary);
  }
  $('dashboard-year').addEventListener('change',()=>selectPeriod($('dashboard-year').value,month));$('dashboard-month').addEventListener('change',()=>selectPeriod(year,$('dashboard-month').value));
  document.querySelectorAll('[data-chart-mode]').forEach(button=>button.addEventListener('click',()=>{mode=button.dataset.chartMode;renderDashboard();}));
  return {render:renderDashboard};
}
