/* X-Wallet V15.3.19 module: plan.js | الخطة الشهرية: دخل ومصاريف الشهور القادمة */

function ensurePlanState(){
  state.planConfig=(state.planConfig&&typeof state.planConfig==='object'&&!Array.isArray(state.planConfig))?state.planConfig:{};
  state.planMonths=(state.planMonths&&typeof state.planMonths==='object'&&!Array.isArray(state.planMonths))?state.planMonths:{};
  if(!state.planGrid||typeof state.planGrid!=="object"||!Array.isArray(state.planGrid.cols)||!Array.isArray(state.planGrid.rows))state.planGrid=null;
}

/* Actual month: salary = income transactions recorded by the salary calculator (source salary:YYYY-MM). */
function planMonthActual(ym){
  const tx=(state.transactions||[]).filter(t=>!t.deletedAt&&monthKey(t.date)===ym);
  const salary=round2(tx.filter(t=>t.type==='income'&&String(t.source||'').startsWith('salary:')).reduce((s,t)=>s+amountForBaseCurrency(t),0));
  const inc=round2(tx.filter(t=>t.type==='income').reduce((s,t)=>s+amountForBaseCurrency(t),0));
  const exp=round2(tx.filter(t=>isActualExpenseTx(t)).reduce((s,t)=>s+amountForBaseCurrency(t),0));
  return {salary, other:round2(inc-salary), exp, hasData:tx.length>0};
}

/* Budgets are monthly; for a month without its own budgets use the latest earlier month's total as the recurring baseline. */
function planBudgetBaseline(ym){
  const budgets=Array.isArray(state.budgets)?state.budgets:[];
  let pick=budgets.filter(b=>String(b.month||'')===ym);
  if(!pick.length){
    const months=[...new Set(budgets.map(b=>String(b.month||'')))].filter(m=>m&&m<ym).sort();
    const last=months[months.length-1];
    if(last)pick=budgets.filter(b=>String(b.month||'')===last);
  }
  return round2(pick.reduce((s,b)=>s+(Number(b.limit)||0),0));
}

/* Projected expenses = monthly budgets + commitments due + card installments/fees due that month. */
function planProjectedExpenses(ym){
  let dues=0;
  try{
    const r=getUnifiedMonthlyDues(ym);
    dues=Number(r.totalDue)||0;
  }catch(e){dues=0;}
  return round2(planBudgetBaseline(ym)+dues);
}

/* Effective expected figures for a future month: per-month override, else the single expected salary. */
function planMonthEffective(ym){
  ensurePlanState();
  const o=state.planMonths[ym]||{};
  const salary=(o.salary!==undefined&&o.salary!==null&&o.salary!=='')?Number(o.salary)||0:Number(state.planConfig.expectedSalary)||0;
  const other=(o.other!==undefined&&o.other!==null&&o.other!=='')?Number(o.other)||0:0;
  return {salary,other,overridden:!!state.planMonths[ym]};
}


/* ===== V15.3.19: الخطة كجدول شبه إكسل =====
   state.planGrid = { cols:[{id,kind:'inc'|'exp',name}], rows:[{id,label,v:{colId:number}}] } */
let _planClip=null;
let _planId=0;
function planNewId(p){_planId++;return p+Date.now().toString(36)+_planId;}

function planBuildDefaultGrid(){
  const curYm=today().slice(0,7);
  const cSal={id:planNewId('c'),kind:'inc',name:'المرتب'};
  const cOth={id:planNewId('c'),kind:'inc',name:'أخرى'};
  const cExp={id:planNewId('c'),kind:'exp',name:'المصاريف'};
  const rows=[];
  for(let i=0;i<13;i++){
    const ym=addMonthsYM(curYm,i);
    const e=planMonthEffective(ym);
    let exp=0;try{exp=planProjectedExpenses(ym);}catch(_){}
    rows.push({id:planNewId('r'),label:formatYMArabic(ym),ym,v:{[cSal.id]:round2(e.salary),[cOth.id]:round2(e.other),[cExp.id]:round2(exp)}});
  }
  return {cols:[cSal,cOth,cExp],rows};
}
function planGrid(){
  ensurePlanState();
  if(!state.planGrid){state.planGrid=planBuildDefaultGrid();persist();}
  return state.planGrid;
}
function planCols(kind){return planGrid().cols.filter(c=>c.kind===kind);}
function planCellVal(row,col){const x=Number(row.v&&row.v[col.id]);return Number.isFinite(x)?x:0;}
function planRowTotals(row){
  const inc=round2(planCols('inc').reduce((s,c)=>s+planCellVal(row,c),0));
  const exp=round2(planCols('exp').reduce((s,c)=>s+planCellVal(row,c),0));
  return {inc,exp,diff:round2(inc-exp)};
}

function openPlanModal(){
  ensurePlanState();planGrid();
  document.getElementById('planModal')?.classList.add('show');
  renderPlanModal();
}
function closePlanModal(){
  planCloseMenu();
  document.getElementById('planModal')?.classList.remove('show');
}

function renderPlanModal(){
  const wrap=document.getElementById('planTableWrap');if(!wrap)return;
  const g=planGrid();
  const inc=planCols('inc'),exp=planCols('exp');
  const hint=document.getElementById('planHint');
  if(hint)hint.textContent='اكتب الأرقام في الخانات. + يزود عمود دخل أو صرف أو صف. ضغطة طويلة على اسم عمود أو صف: إدراج، نسخ، لصق، حذف.';
  const cell=(r,c)=>`<td class="plan-c"><input class="plan-in" type="text" inputmode="decimal" dir="ltr" data-r="${r.id}" data-c="${c.id}" value="${planCellVal(r,c)||''}" placeholder="0" onfocus="this.select()" oninput="onPlanCellInput(this)"></td>`;
  const th=(c)=>`<th class="plan-h ${c.kind}" data-col="${c.id}">${esc(c.name)}</th>`;
  let html='<div class="plan-scroll" dir="rtl"><table class="plan-sheet" dir="rtl"><thead>';
  html+=`<tr class="plan-top"><th class="plan-corner"></th>`
    +`<th class="plan-grp inc" colspan="${inc.length+1}"><span>دخل</span><button type="button" class="plan-plus" onclick="planAddCol('inc')">+</button></th>`
    +`<th class="plan-grp exp" colspan="${exp.length+1}"><span>صرف</span><button type="button" class="plan-plus" onclick="planAddCol('exp')">+</button></th>`
    +`<th class="plan-grp diff"></th></tr>`;
  html+=`<tr class="plan-names"><th class="plan-corner plan-rowhead">الشهر</th>${inc.map(th).join('')}<th class="plan-h tot inc">إجمالي الدخل</th>${exp.map(th).join('')}<th class="plan-h tot exp">إجمالي المصاريف</th><th class="plan-h diff">الفرق</th></tr></thead><tbody>`;
  for(const r of g.rows){
    const t=planRowTotals(r);
    html+=`<tr data-row="${r.id}"><th class="plan-rowhead" data-row="${r.id}">${esc(r.label)}</th>`
      +inc.map(c=>cell(r,c)).join('')
      +`<td class="plan-t inc" data-ti="${r.id}">${maskable(fmtNum(t.inc))}</td>`
      +exp.map(c=>cell(r,c)).join('')
      +`<td class="plan-t exp" data-te="${r.id}">${maskable(fmtNum(t.exp))}</td>`
      +`<td class="plan-t diff ${t.diff>=0?'pos':'neg'}" data-td="${r.id}">${maskable(fmtNum(t.diff))}</td></tr>`;
  }
  html+='</tbody></table></div><button type="button" class="plan-addrow" onclick="planAddRow()">+ صف</button>';
  wrap.innerHTML=html;
  planBindLongPress(wrap);
  const sc=wrap.querySelector('.plan-scroll');if(sc){sc.scrollLeft=0;requestAnimationFrame(()=>{sc.scrollLeft=0;});}
}

function onPlanCellInput(inp){
  const g=planGrid();
  const row=g.rows.find(r=>r.id===inp.dataset.r);if(!row)return;
  const raw=String(inp.value).replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^0-9.\-]/g,'');
  row.v=row.v||{};
  if(raw===''||raw==='-'||raw==='.')delete row.v[inp.dataset.c];else row.v[inp.dataset.c]=round2(Number(raw)||0);
  planRefreshTotals(row);
  planSaveSoon();
}
function planRefreshTotals(row){
  const t=planRowTotals(row);
  const q=a=>document.querySelector(`[data-${a}="${row.id}"]`);
  const ti=q('ti'),te=q('te'),td=q('td');
  if(ti)ti.textContent=maskable(fmtNum(t.inc));
  if(te)te.textContent=maskable(fmtNum(t.exp));
  if(td){td.textContent=maskable(fmtNum(t.diff));td.classList.toggle('pos',t.diff>=0);td.classList.toggle('neg',t.diff<0);}
}
let _planSaveT=null;
function planSaveSoon(){clearTimeout(_planSaveT);_planSaveT=setTimeout(()=>{persist();},600);}
function planSaveNow(){clearTimeout(_planSaveT);persist();}

function planAddCol(kind,beforeId){
  const g=planGrid();
  const name=kind==='inc'?'دخل '+(planCols('inc').length+1):'صرف '+(planCols('exp').length+1);
  const col={id:planNewId('c'),kind,name};
  const idx=beforeId?g.cols.findIndex(c=>c.id===beforeId):-1;
  if(idx>=0)g.cols.splice(idx,0,col);
  else{
    const last=g.cols.map((c,i)=>c.kind===kind?i:-1).filter(i=>i>=0).pop();
    g.cols.splice(last===undefined?g.cols.length:last+1,0,col);
  }
  planSaveNow();renderPlanModal();
  setTimeout(()=>planRenameCol(col.id),50);
}
function planAddRow(beforeId){
  const g=planGrid();
  let label='';
  const last=g.rows[g.rows.length-1];
  if(last&&last.ym)label=formatYMArabic(addMonthsYM(last.ym,1));
  const row={id:planNewId('r'),label:label||('صف '+(g.rows.length+1)),v:{}};
  if(last&&last.ym&&!beforeId)row.ym=addMonthsYM(last.ym,1);
  const idx=beforeId?g.rows.findIndex(r=>r.id===beforeId):-1;
  if(idx>=0){row.label='صف جديد';g.rows.splice(idx,0,row);}else g.rows.push(row);
  planSaveNow();renderPlanModal();
}
function planRenameCol(id){
  const c=planGrid().cols.find(x=>x.id===id);if(!c)return;
  showAppPrompt('اسم العمود','اسم البند',c.name,v=>{const n=String(v||'').trim();if(n){c.name=n;planSaveNow();renderPlanModal();}});
}
function planRenameRow(id){
  const r=planGrid().rows.find(x=>x.id===id);if(!r)return;
  showAppPrompt('اسم الصف','الشهر أو البند',r.label,v=>{const n=String(v||'').trim();if(n){r.label=n;planSaveNow();renderPlanModal();}});
}
function planDelCol(id){
  const g=planGrid();const c=g.cols.find(x=>x.id===id);if(!c)return;
  if(g.cols.length<=1){toast('لازم يفضل عمود واحد على الأقل');return;}
  showAppConfirm('حذف العمود','حذف عمود «'+c.name+'» بأرقامه؟',()=>{
    g.cols=g.cols.filter(x=>x.id!==id);g.rows.forEach(r=>{if(r.v)delete r.v[id];});
    planSaveNow();renderPlanModal();toast('اتحذف العمود ✓');
  },true);
}
function planDelRow(id){
  const g=planGrid();const r=g.rows.find(x=>x.id===id);if(!r)return;
  showAppConfirm('حذف الصف','حذف صف «'+r.label+'» بأرقامه؟',()=>{
    g.rows=g.rows.filter(x=>x.id!==id);
    planSaveNow();renderPlanModal();toast('اتحذف الصف ✓');
  },true);
}
function planCopyCol(id){
  const g=planGrid();const c=g.cols.find(x=>x.id===id);if(!c)return;
  _planClip={type:'col',name:c.name,values:g.rows.map(r=>planCellVal(r,c))};
  toast('اتنسخ العمود ✓');
}
function planCopyRow(id){
  const g=planGrid();const r=g.rows.find(x=>x.id===id);if(!r)return;
  _planClip={type:'row',values:g.cols.map(c=>planCellVal(r,c))};
  toast('اتنسخ الصف ✓');
}
function planPasteCol(id){
  const g=planGrid();const c=g.cols.find(x=>x.id===id);
  if(!c||!_planClip||_planClip.type!=='col'){toast('انسخ عمود الأول');return;}
  g.rows.forEach((r,i)=>{r.v=r.v||{};const x=_planClip.values[i];if(x)r.v[c.id]=x;else delete r.v[c.id];});
  planSaveNow();renderPlanModal();toast('اتلصق العمود ✓');
}
function planPasteRow(id){
  const g=planGrid();const r=g.rows.find(x=>x.id===id);
  if(!r||!_planClip||_planClip.type!=='row'){toast('انسخ صف الأول');return;}
  r.v={};g.cols.forEach((c,i)=>{const x=_planClip.values[i];if(x)r.v[c.id]=x;});
  planSaveNow();renderPlanModal();toast('اتلصق الصف ✓');
}

/* long-press menu */
function planCloseMenu(){document.getElementById('planMenu')?.remove();}
function planOpenMenu(kind,id){
  planCloseMenu();
  const isCol=kind==='col';
  const items=isCol?[
    ['إدراج عمود قبله',`planCloseMenu();planAddCol(planGrid().cols.find(c=>c.id==='${id}').kind,'${id}')`],
    ['تغيير الاسم',`planCloseMenu();planRenameCol('${id}')`],
    ['نسخ',`planCloseMenu();planCopyCol('${id}')`],
    ['لصق',`planCloseMenu();planPasteCol('${id}')`],
    ['حذف',`planCloseMenu();planDelCol('${id}')`]
  ]:[
    ['إدراج صف قبله',`planCloseMenu();planAddRow('${id}')`],
    ['تغيير الاسم',`planCloseMenu();planRenameRow('${id}')`],
    ['نسخ',`planCloseMenu();planCopyRow('${id}')`],
    ['لصق',`planCloseMenu();planPasteRow('${id}')`],
    ['حذف',`planCloseMenu();planDelRow('${id}')`]
  ];
  const d=document.createElement('div');d.id='planMenu';d.className='plan-menu-back';
  d.onclick=e=>{if(e.target===d)planCloseMenu();};
  d.innerHTML='<div class="plan-menu" dir="rtl">'+items.map(([t,f],i)=>`<button type="button" class="plan-menu-i${t==='حذف'?' del':''}" onclick="${f}">${t}</button>`).join('')+'</div>';
  document.body.appendChild(d);
}
function planBindLongPress(wrap){
  let timer=null,fired=false,sx=0,sy=0;
  const target=el=>{
    const h=el.closest('th.plan-h[data-col]');if(h)return ['col',h.dataset.col];
    const r=el.closest('th.plan-rowhead[data-row]');if(r)return ['row',r.dataset.row];
    return null;
  };
  wrap.addEventListener('pointerdown',e=>{
    const t=target(e.target);if(!t)return;
    fired=false;sx=e.clientX;sy=e.clientY;
    timer=setTimeout(()=>{fired=true;if(navigator.vibrate)try{navigator.vibrate(20);}catch(_){}planOpenMenu(t[0],t[1]);},480);
  });
  const cancel=()=>{clearTimeout(timer);};
  wrap.addEventListener('pointermove',e=>{if(Math.abs(e.clientX-sx)+Math.abs(e.clientY-sy)>10)cancel();});
  wrap.addEventListener('pointerup',cancel);
  wrap.addEventListener('pointercancel',cancel);
  wrap.addEventListener('contextmenu',e=>{if(target(e.target))e.preventDefault();});
  wrap.addEventListener('click',e=>{
    if(fired){fired=false;return;}
    const t=target(e.target);if(!t)return;
    if(t[0]==='col')planRenameCol(t[1]);else planRenameRow(t[1]);
  });
}
