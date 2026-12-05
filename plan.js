/* X-Wallet V15.3.25 module: plan.js | الخطة الشهرية: دخل ومصاريف الشهور القادمة */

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


/* ===== V15.3.21: الخطة كجدول شبه إكسل (اتجاه من الشمال لليمين، تحديد، نقل أعمدة) =====
   state.planGrid = { cols:[{id,kind:'inc'|'exp',name}], rows:[{id,label,ym?,v:{colId:number}}] } */
let _planClip=null;
let _planId=0;
let _planSel=null; /* {kind:'rows'|'cols'|'cells', rows:Set|null, cols:Set|null, anchor?:{r,c}} ; null = الكل */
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
/* V15.3.21: بنود رئيسية وفرعية. العمود الورقي (leaf) هو اللي فيه أرقام: البند الرئيسي بدون فروع، أو الفرعي. */
function planMains(kind){return planGrid().cols.filter(c=>c.kind===kind&&!c.parent);}
function planSubs(mainId){return planGrid().cols.filter(c=>c.parent===mainId);}
function planHasSubs(){return planGrid().cols.some(c=>c.parent);}
function planCols(kind){
  const out=[];
  planMains(kind).forEach(m=>{const subs=planSubs(m.id);if(subs.length)out.push(...subs);else out.push(m);});
  return out;
}
function planVisCols(){return [...planCols('inc'),...planCols('exp')];}
function planCellVal(row,col){const x=Number(row.v&&row.v[col.id]);return Number.isFinite(x)?x:0;}
function planRowTotals(row){
  const inc=round2(planCols('inc').reduce((s,c)=>s+planCellVal(row,c),0));
  const exp=round2(planCols('exp').reduce((s,c)=>s+planCellVal(row,c),0));
  return {inc,exp,diff:round2(inc-exp)};
}
function planRowName(r){return r.ym?String(r.label||'').replace(/\s*\d{4}\s*$/,''):String(r.label||'');}

let _planCollapsed=false;
function planFixRowspans(wrap){
  wrap.querySelectorAll('th[data-rs]').forEach(t=>{if(_planCollapsed)t.removeAttribute('rowspan');else t.setAttribute('rowspan','2');});
  /* V15.3.101: the year block keeps the same 66px whether the summary is open or collapsed */
  const yrs=[...wrap.querySelectorAll('tbody tr.plan-yearrow')];
  if(yrs.length){
    const h=Math.round(66/yrs.length);
    yrs.forEach(t=>{t.style.height=h+'px';[...t.children].forEach(c=>{c.style.height=h+'px';});});
  }
}
function planToggleCollapse(){
  _planCollapsed=!_planCollapsed;_planSel=null;
  const wrap=document.getElementById('planTableWrap');
  if(wrap){wrap.classList.toggle('plan-collapsed',_planCollapsed);planFixRowspans(wrap);}
  const b=document.getElementById('planCollapseBtn');
  if(b){b.textContent=_planCollapsed?'⊞':'⊟';b.title=_planCollapsed?'إظهار البنود':'طي البنود';b.classList.toggle('on',_planCollapsed);}
  try{planPaintSel();}catch(_){}
}
function openPlanModal(){
  ensurePlanState();planGrid();_planSel=null;
  document.getElementById('planModal')?.classList.add('show');
  renderPlanModal();
}
function closePlanModal(){
  planCloseMenu();_planSel=null;
  document.getElementById('planModal')?.classList.remove('show');
}

/* Mizan: totals without decimals so 8 columns fit the screen */
function planFmtTot(v){return document.documentElement.dataset.theme==='mizan'?(Number(v)||0).toLocaleString('en-US',{maximumFractionDigits:2}):fmtNum(v);}

/* Mizan: same thousands separator in typed cells and computed columns */
function planFmtIn(v){v=Number(v)||0;if(!v)return '';return document.documentElement.dataset.theme==='mizan'?v.toLocaleString('en-US',{maximumFractionDigits:2}):String(v);}

function renderPlanModal(){
  const wrap=document.getElementById('planTableWrap');if(!wrap)return;
  const g=planGrid();
  const inc=planCols('inc'),exp=planCols('exp');
  const old=wrap.querySelector('.plan-scroll');const oL=old?old.scrollLeft:0,oT=old?old.scrollTop:0;
  const cell=(r,c)=>`<td class="plan-c" data-tc="${r.id}|${c.id}"><input class="plan-in" type="text" inputmode="decimal" dir="ltr" data-r="${r.id}" data-c="${c.id}" readonly value="${planFmtIn(planCellVal(r,c))}" placeholder="0" onfocus="planCellFocus(this)" onblur="planCellBlur(this)" oninput="onPlanCellInput(this)"></td>`;
  const two=planHasSubs();
  const rs=two?' rowspan="2" data-rs="1"':'';
  /* الصف الأول: البنود الرئيسية. البند اللي له فروع يمتد فوقها، والتاني بيمتد صفين */
  const mainCells=(kind,plain)=>planMains(kind).map(m=>{
    const subs=planSubs(m.id);
    if(subs.length)return `<th class="plan-h plan-main ${kind} grp${plain?' plain':''}" data-xw-raw colspan="${subs.length}"${plain?'':` data-grp="${m.id}"`}>${esc(m.name)}</th>`;
    return `<th class="plan-h plan-main ${kind}${plain?' plain':''}" data-xw-raw${rs}${plain?'':` data-col="${m.id}"`}>${esc(m.name)}</th>`;
  }).join('');
  const subCells=(kind,plain)=>planMains(kind).map(m=>planSubs(m.id).map(c=>`<th class="plan-h plan-sub ${kind}${plain?' plain':''}" data-xw-raw${plain?'':` data-col="${c.id}"`}>${esc(c.name)}</th>`).join('')).join('');
  const head=(corner,plain)=>{
    let h=`<tr class="plan-r1${plain?' plan-yearrow':''}"><th class="plan-corner plan-rowhead plan-year"${rs}>${esc(corner)}</th>${mainCells('inc',plain)}<th class="plan-h tot inc plain"${rs}>إجمالي<br>الدخل</th>${mainCells('exp',plain)}<th class="plan-h tot exp plain"${rs}>إجمالي<br>المصاريف</th><th class="plan-h diff plain"${rs}>الفرق</th></tr>`;
    if(two)h+=`<tr class="plan-r2${plain?' plan-yearrow':''}">${subCells('inc',plain)}${subCells('exp',plain)}</tr>`;
    return h;
  };
  const firstYm=(g.rows.find(r=>r.ym)||{}).ym;
  let html='<div class="plan-selbar" id="planSelBar" hidden></div><div class="plan-scroll" dir="ltr"><table class="plan-sheet" dir="ltr"><thead>';
  html+=head(firstYm?firstYm.slice(0,4):'الشهر',false)+'</thead><tbody>';
  let prevYear=firstYm?firstYm.slice(0,4):null;
  for(const r of g.rows){
    if(r.ym&&prevYear&&r.ym.slice(0,4)!==prevYear){
      html+=head(r.ym.slice(0,4),true);
    }
    if(r.ym)prevYear=r.ym.slice(0,4);
    const t=planRowTotals(r);
    html+=`<tr data-row="${r.id}"><th class="plan-rowhead" data-row="${r.id}">${esc(planRowName(r))}</th>`
      +inc.map(c=>cell(r,c)).join('')
      +`<td class="plan-t inc" data-ti="${r.id}">${maskable(planFmtTot(t.inc))}</td>`
      +exp.map(c=>cell(r,c)).join('')
      +`<td class="plan-t exp" data-te="${r.id}">${maskable(planFmtTot(t.exp))}</td>`
      +`<td class="plan-t diff ${t.diff>=0?'pos':'neg'}" data-td="${r.id}">${maskable(planFmtTot(t.diff))}</td></tr>`;
  }
  html+='</tbody></table></div><button type="button" class="plan-addrow" onclick="planAddRow()">+ صف</button>';
  wrap.innerHTML=html;
  wrap.classList.toggle('plan-collapsed',_planCollapsed);planFixRowspans(wrap);
  planBindLongPress(wrap);
  const sc=wrap.querySelector('.plan-scroll');if(sc){sc.scrollLeft=oL;sc.scrollTop=oT;}
  planPaintSel();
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
  if(ti)ti.textContent=maskable(planFmtTot(t.inc));
  if(te)te.textContent=maskable(planFmtTot(t.exp));
  if(td){td.textContent=maskable(planFmtTot(t.diff));td.classList.toggle('pos',t.diff>=0);td.classList.toggle('neg',t.diff<0);}
}
let _planSaveT=null;
function planSaveSoon(){clearTimeout(_planSaveT);_planSaveT=setTimeout(()=>{persist();},600);}
function planSaveNow(){clearTimeout(_planSaveT);persist();}

/* ---- التحديد ---- */
function planSelRows(){const g=planGrid();return _planSel?g.rows.filter(r=>!_planSel.rows||_planSel.rows.has(r.id)):[];}
function planSelCols(){return _planSel?planVisCols().filter(c=>!_planSel.cols||_planSel.cols.has(c.id)):[];}
function planClearSel(){_planSel=null;planPaintSel();}
function planPaintSel(){
  const wrap=document.getElementById('planTableWrap');if(!wrap)return;
  const s=_planSel;
  const rowsOn=r=>!!s&&(!s.rows||s.rows.has(r));
  const colsOn=c=>!!s&&(!s.cols||s.cols.has(c));
  wrap.querySelectorAll('td[data-tc]').forEach(td=>{
    const [r,c]=td.dataset.tc.split('|');
    td.classList.toggle('sel',rowsOn(r)&&colsOn(c));
  });
  wrap.querySelectorAll('th.plan-rowhead[data-row]').forEach(h=>h.classList.toggle('sel',!!s&&s.kind==='rows'&&s.rows.has(h.dataset.row)));
  wrap.querySelectorAll('th.plan-h[data-col]').forEach(h=>h.classList.toggle('sel',!!s&&s.kind==='cols'&&s.cols.has(h.dataset.col)));
  const bar=document.getElementById('planSelBar');
  if(bar){
    if(!s){bar.hidden=true;bar.innerHTML='';}
    else{
      const nr=planSelRows().length,nc=planSelCols().length;
      bar.hidden=false;
      const more=_planSel.kind==='cells'?'':'<button type="button" onclick="planOpenMenu()">⋯</button>';
      bar.innerHTML=`<button type="button" onclick="planEditSel()">تعديل</button><button type="button" onclick="planCopySel()">نسخ</button><button type="button" onclick="planPasteSel()">لصق</button><button type="button" onclick="planClearVals()">مسح</button><button type="button" class="cancel" onclick="planClearSel()">إلغاء</button>`+more;
    }
  }
}
function planToggleRow(id){
  if(!_planSel||_planSel.kind!=='rows')_planSel={kind:'rows',rows:new Set(),cols:null};
  if(_planSel.rows.has(id))_planSel.rows.delete(id);else _planSel.rows.add(id);
  if(!_planSel.rows.size)_planSel=null;
  planPaintSel();
}
function planToggleCol(id){
  if(!_planSel||_planSel.kind!=='cols')_planSel={kind:'cols',rows:null,cols:new Set()};
  if(_planSel.cols.has(id))_planSel.cols.delete(id);else _planSel.cols.add(id);
  if(!_planSel.cols.size)_planSel=null;
  planPaintSel();
}
function planToggleGrp(mainId){
  const ids=planSubs(mainId).map(c=>c.id);if(!ids.length)return;
  if(!_planSel||_planSel.kind!=='cols')_planSel={kind:'cols',rows:null,cols:new Set()};
  const all=ids.every(i=>_planSel.cols.has(i));
  ids.forEach(i=>{if(all)_planSel.cols.delete(i);else _planSel.cols.add(i);});
  if(!_planSel.cols.size)_planSel=null;
  planPaintSel();
}
function planSetRange(a,b){
  const g=planGrid(),vc=planVisCols();
  const ri=[g.rows.findIndex(r=>r.id===a.r),g.rows.findIndex(r=>r.id===b.r)].sort((x,y)=>x-y);
  const ci=[vc.findIndex(c=>c.id===a.c),vc.findIndex(c=>c.id===b.c)].sort((x,y)=>x-y);
  _planSel={kind:'cells',anchor:a,rows:new Set(g.rows.slice(ri[0],ri[1]+1).map(r=>r.id)),cols:new Set(vc.slice(ci[0],ci[1]+1).map(c=>c.id))};
  planPaintSel();
}
function planCellFocus(inp){
  if(inp.readOnly)return;
  if(_planSel){_planSel=null;planPaintSel();}
  inp.select();
}
function planCellBlur(inp){inp.readOnly=true;if(document.documentElement.dataset.theme==='mizan'){const g=planGrid();const row=g.rows.find(r=>r.id===inp.dataset.r);inp.value=planFmtIn(row&&row.v?row.v[inp.dataset.c]:0);}}
/* V15.3.25: لمسة = تحديد، لمستين ورا بعض = تعديل */
function planEditCell(inp){
  if(!inp)return;
  _planSel=null;planPaintSel();
  inp.readOnly=false;if(document.documentElement.dataset.theme==='mizan'){const g=planGrid();const row=g.rows.find(r=>r.id===inp.dataset.r);const x=row&&row.v?Number(row.v[inp.dataset.c]):0;inp.value=x?String(x):'';}inp.focus();try{inp.select();}catch(_){}
}
function planEditSel(){
  if(!_planSel)return;
  if(_planSel.kind==='cells'){
    const r=planSelRows()[0],c=planSelCols()[0];if(!r||!c)return;
    const inp=document.querySelector(`#planTableWrap input.plan-in[data-r="${r.id}"][data-c="${c.id}"]`);
    planEditCell(inp);
  }else planRenameSel();
}
function planSelOne(kind,id){
  if(kind==='col')_planSel={kind:'cols',rows:null,cols:new Set([id])};
  else _planSel={kind:'rows',rows:new Set([id]),cols:null};
  planPaintSel();
}

/* ---- عمليات ---- */
function planAddCol(kind,beforeId,parentId,name){
  const g=planGrid();
  if(beforeId){const b=g.cols.find(c=>c.id===beforeId);if(b&&b.parent)parentId=b.parent;}
  const dflt=kind==='inc'?'دخل '+(planCols('inc').length+1):'صرف '+(planCols('exp').length+1);
  const col={id:planNewId('c'),kind,name:name||dflt};
  if(parentId)col.parent=parentId;
  const idx=beforeId?g.cols.findIndex(c=>c.id===beforeId):-1;
  if(idx>=0)g.cols.splice(idx,0,col);
  else if(parentId){
    const last=g.cols.map((c,i)=>(c.parent===parentId||c.id===parentId)?i:-1).filter(i=>i>=0).pop();
    g.cols.splice(last+1,0,col);
  }else{
    const last=g.cols.map((c,i)=>c.kind===kind?i:-1).filter(i=>i>=0).pop();
    g.cols.splice(last===undefined?g.cols.length:last+1,0,col);
  }
  /* أول فرعي تحت بند فيه أرقام: الأرقام تنتقل له عشان ما تضيعش */
  if(parentId&&g.cols.filter(c=>c.parent===parentId).length===1){
    g.rows.forEach(r=>{if(r.v&&r.v[parentId]!==undefined){r.v[col.id]=r.v[parentId];delete r.v[parentId];}});
  }
  planSaveNow();renderPlanModal();if(document.getElementById('planItemsModal')?.classList.contains('show'))renderPlanItems();
  if(!name)setTimeout(()=>planRenameCol(col.id),50);
  return col;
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
  showAppPrompt('اسم العمود','اسم البند',c.name,v=>{const n=String(v||'').trim();if(n){c.name=n;planSaveNow();renderPlanModal();planItemsRefresh();}});
}
function planRenameRow(id){
  const r=planGrid().rows.find(x=>x.id===id);if(!r)return;
  showAppPrompt('اسم الصف','الشهر أو البند',planRowName(r),v=>{const n=String(v||'').trim();if(n){r.label=n;planSaveNow();renderPlanModal();}});
}
function planDeleteSel(){
  const g=planGrid();
  if(!_planSel)return;
  if(_planSel.kind==='cols'){
    const ids=planSelCols().map(c=>c.id);
    if(ids.length>=planVisCols().length){toast('لازم يفضل عمود واحد على الأقل');return;}
    showAppConfirm('حذف الأعمدة','حذف '+ids.length+' عمود بأرقامها؟',()=>{
      g.cols=g.cols.filter(x=>!ids.includes(x.id));planCleanOrphans();g.rows.forEach(r=>{ids.forEach(i=>{if(r.v)delete r.v[i];});});
      _planSel=null;planSaveNow();renderPlanModal();toast('اتحذفت الأعمدة ✓');
    },true);
  }else if(_planSel.kind==='rows'){
    const ids=planSelRows().map(r=>r.id);
    showAppConfirm('حذف الصفوف','حذف '+ids.length+' صف بأرقامها؟',()=>{
      g.rows=g.rows.filter(x=>!ids.includes(x.id));
      _planSel=null;planSaveNow();renderPlanModal();toast('اتحذفت الصفوف ✓');
    },true);
  }
}
function planCopySel(){
  const rs=planSelRows(),cs=planSelCols();
  if(!rs.length||!cs.length)return;
  _planClip={vals:rs.map(r=>cs.map(c=>planCellVal(r,c)))};
  toast('اتنسخ ✓');
}
function planPasteSel(){
  if(!_planClip||!_planClip.vals.length){toast('انسخ الأول');return;}
  const g=planGrid(),vc=planVisCols();
  const rs=planSelRows(),cs=planSelCols();
  if(!rs.length||!cs.length)return;
  const clip=_planClip.vals,ch=clip.length,cw=clip[0].length;
  const set=(r,c,x)=>{r.v=r.v||{};if(x)r.v[c.id]=x;else delete r.v[c.id];};
  if(ch===1&&cw===1){rs.forEach(r=>cs.forEach(c=>set(r,c,clip[0][0])));}
  else{
    const r0=g.rows.indexOf(rs[0]),c0=vc.indexOf(cs[0]);
    for(let i=0;i<ch;i++)for(let j=0;j<cw;j++){
      const r=g.rows[r0+i],c=vc[c0+j];
      if(r&&c)set(r,c,clip[i][j]);
    }
  }
  planSaveNow();renderPlanModal();toast('اتلصق ✓');
}
function planClearVals(){
  const rs=planSelRows(),cs=planSelCols();
  rs.forEach(r=>cs.forEach(c=>{if(r.v)delete r.v[c.id];}));
  planSaveNow();renderPlanModal();toast('اتمسحت القيم ✓');
}
function planInsertBefore(){
  if(!_planSel)return;
  if(_planSel.kind==='rows'){const r=planSelRows()[0];if(r){_planSel=null;planAddRow(r.id);}}
  else if(_planSel.kind==='cols'){const c=planSelCols()[0];if(c){_planSel=null;planAddCol(c.kind,c.id);}}
}
function planRenameSel(){
  if(!_planSel)return;
  if(_planSel.kind==='rows'){const r=planSelRows()[0];if(r)planRenameRow(r.id);}
  else if(_planSel.kind==='cols'){const c=planSelCols()[0];if(c)planRenameCol(c.id);}
}

/* ---- القائمة (ضغطة طويلة على المحدد) ---- */
function planCloseMenu(){document.getElementById('planMenu')?.remove();}
function planOpenMenu(){
  planCloseMenu();
  if(!_planSel)return;
  const k=_planSel.kind;
  const single=(k==='rows'&&planSelRows().length===1)||(k==='cols'&&planSelCols().length===1);
  const items=[['نسخ','planCopySel()']];
  items.push(['لصق','planPasteSel()']);
  items.push(['مسح القيم','planClearVals()']);
  if(k!=='cells')items.push([k==='rows'?'إدراج صف قبله':'إدراج عمود قبله','planInsertBefore()']);
  if(single)items.push(['تغيير الاسم','planRenameSel()']);
  if(k==='cols'&&single)items.push(['نقل العمود','planMoveArm()']);
  if(k!=='cells')items.push(['حذف','planDeleteSel()']);
  const d=document.createElement('div');d.id='planMenu';d.className='plan-menu-back';
  d.onclick=e=>{if(e.target===d)planCloseMenu();};
  d.innerHTML='<div class="plan-menu" dir="rtl">'+items.map(([t,f])=>`<button type="button" class="plan-menu-i${t==='حذف'?' del':''}" onclick="planCloseMenu();${f}">${t}</button>`).join('')+'</div>';
  document.body.appendChild(d);
}

/* ---- نقل عمود ---- */
let _planMoveArm=null;
let _planLastTap=null;
function planMoveArm(){
  const cs=planSelCols();if(!cs.length)return;
  _planMoveArm=cs[0].id;
  toast('دوس على العمود واسحبه لمكانه');
}
function planMoveCol(srcId,dstId){
  const g=planGrid();
  const si=g.cols.findIndex(c=>c.id===srcId),di=g.cols.findIndex(c=>c.id===dstId);
  if(si<0||di<0||si===di)return;
  const src=g.cols[si];
  if(src.kind!==g.cols[di].kind||(src.parent||'')!==(g.cols[di].parent||''))return;
  g.cols.splice(si,1);
  const ni=g.cols.findIndex(c=>c.id===dstId);
  g.cols.splice(si<di?ni+1:ni,0,src);
  planSaveNow();renderPlanModal();toast('اتنقل العمود ✓');
}

function planBindLongPress(wrap){
  if(wrap._planBound)return;wrap._planBound=true;
  let timer=null,fired=false,sx=0,sy=0,mv=null;
  const sc=()=>wrap.querySelector('.plan-scroll');
  const target=el=>{
    const h=el.closest('th.plan-h[data-col]');if(h)return ['col',h.dataset.col];
    const r=el.closest('th.plan-rowhead[data-row]');if(r)return ['row',r.dataset.row];
    const i=el.closest('input.plan-in');if(i)return ['cell',i.dataset.r,i.dataset.c];
    return null;
  };
  const endMove=(drop)=>{
    if(!mv)return;
    wrap.querySelectorAll('.plan-lift,.plan-drop').forEach(x=>x.classList.remove('plan-lift','plan-drop'));
    const m=mv;mv=null;
    document.removeEventListener('pointermove',onDocMove,true);
    document.removeEventListener('pointerup',onDocUp,true);
    document.removeEventListener('pointercancel',onDocUp,true);
    if(drop&&m.to)planMoveCol(m.id,m.to);
  };
  function onDocMove(e){
    if(!mv)return;
    e.preventDefault();
    const s=sc();
    if(s){const b=s.getBoundingClientRect();if(e.clientX<b.left+40)s.scrollLeft-=14;else if(e.clientX>b.right-40)s.scrollLeft+=14;}
    const el=document.elementFromPoint(e.clientX,e.clientY);
    const th=el&&el.closest?el.closest('th.plan-h[data-col]'):null;
    wrap.querySelectorAll('.plan-drop').forEach(x=>x.classList.remove('plan-drop'));
    mv.to=null;
    if(th&&th.dataset.col!==mv.id&&th.classList.contains(mv.kind)){mv.to=th.dataset.col;th.classList.add('plan-drop');}
  }
  function onDocUp(e){endMove(e.type==='pointerup');}
  function startMove(id,kind){
    mv={id,kind,to:null};
    wrap.querySelector(`th.plan-h[data-col="${id}"]`)?.classList.add('plan-lift');
    document.addEventListener('pointermove',onDocMove,true);
    document.addEventListener('pointerup',onDocUp,true);
    document.addEventListener('pointercancel',onDocUp,true);
    toast('اسحب العمود لمكانه وسيبه');
  }
  document.addEventListener('touchmove',e=>{if(mv&&e.cancelable)e.preventDefault();},{passive:false});
  wrap.addEventListener('pointerdown',e=>{
    const t=target(e.target);if(!t)return;
    if(_planMoveArm){const arm=_planMoveArm;_planMoveArm=null;
      if(t[0]==='col'&&t[1]===arm){
        const col=planGrid().cols.find(c=>c.id===arm);
        if(col){mv={id:arm,kind:col.kind,to:null};
          wrap.querySelector(`th.plan-h[data-col="${arm}"]`)?.classList.add('plan-lift');
          document.addEventListener('pointermove',onDocMove,true);
          document.addEventListener('pointerup',onDocUp,true);
          document.addEventListener('pointercancel',onDocUp,true);
          toast('اسحب العمود لمكانه وسيبه');}
      }
      return;}
    fired=false;sx=e.clientX;sy=e.clientY;
    timer=setTimeout(()=>{
      fired=true;if(navigator.vibrate)try{navigator.vibrate(20);}catch(_){}
      if(t[0]==='col'){
        const col=planGrid().cols.find(c=>c.id===t[1]);
        if(col){planSelOne('col',t[1]);startMove(col.id,col.kind);}
      }else if(t[0]==='row'){
        if(!_planSel||_planSel.kind!=='rows'||!_planSel.rows.has(t[1]))_planSel={kind:'rows',rows:new Set([t[1]]),cols:null};
        planPaintSel();planOpenMenu();
      }else{
        const inSel=_planSel&&(!_planSel.rows||_planSel.rows.has(t[1]))&&(!_planSel.cols||_planSel.cols.has(t[2]));
        document.activeElement&&document.activeElement.blur&&document.activeElement.blur();
        if(inSel)planOpenMenu();
        else{planSetRange({r:t[1],c:t[2]},{r:t[1],c:t[2]});}
      }
    },480);
  });
  const cancel=()=>{clearTimeout(timer);};
  wrap.addEventListener('pointermove',e=>{if(!mv&&Math.abs(e.clientX-sx)+Math.abs(e.clientY-sy)>10)cancel();});
  wrap.addEventListener('pointerup',cancel);
  wrap.addEventListener('pointercancel',cancel);
  wrap.addEventListener('contextmenu',e=>{if(target(e.target))e.preventDefault();});
  wrap.addEventListener('click',e=>{
    if(fired){fired=false;e.preventDefault();return;}
    const gh=e.target.closest&&e.target.closest('th[data-grp]');
    if(gh){planToggleGrp(gh.dataset.grp);return;}
    const t=target(e.target);if(!t)return;
    const key=t.join('|'),now=Date.now();
    const dbl=_planLastTap&&_planLastTap.key===key&&now-_planLastTap.t<400;
    _planLastTap=dbl?null:{key,t:now};
    if(t[0]==='cell'){
      const inp=e.target.closest('input.plan-in');
      if(!inp.readOnly)return; /* بيكتب فيها فعلاً */
      if(dbl)planEditCell(inp);
      else{planSetRange({r:t[1],c:t[2]},{r:t[1],c:t[2]});}
    }else if(t[0]==='col'){
      if(dbl)planRenameCol(t[1]);else planSelOne('col',t[1]);
    }else if(t[0]==='row'){
      if(dbl)planRenameRow(t[1]);else planToggleRow(t[1]);
    }
  });
}


/* ---- V15.3.21: شاشة بنود الخطة (رئيسي / فرعي) ---- */
function planCleanOrphans(){const g=planGrid();const ids=new Set(g.cols.map(c=>c.id));g.cols.forEach(c=>{if(c.parent&&!ids.has(c.parent))delete c.parent;});}
let _piKind='inc',_piMode='',_piOpen='';
function planItemsRefresh(){if(document.getElementById('planItemsModal')?.classList.contains('show'))renderPlanItems();}
function openPlanItems(){planCloseMenu();_planSel=null;planPaintSel();_piMode='';document.getElementById('planItemsModal')?.classList.add('show');renderPlanItems();}
function closePlanItems(){document.getElementById('planItemsModal')?.classList.remove('show');}
function planItemsTab(k){_piKind=k;_piOpen='';renderPlanItems();}
function planItemsMode(m){_piMode=(_piMode===m)?'':m;renderPlanItems();}
function planItemToggle(id){_piOpen=(_piOpen===id)?'':id;renderPlanItems();}
function planItemsReorder(kind,parent,order){
  const g=planGrid();
  const sib=g.cols.filter(x=>x.kind===kind&&(x.parent||'')===(parent||''));
  const slots=sib.map(x=>g.cols.indexOf(x));
  const byId=Object.fromEntries(sib.map(x=>[x.id,x]));
  const ordered=order.map(i=>byId[i]).filter(Boolean);
  sib.forEach(x=>{if(!ordered.includes(x))ordered.push(x);});
  slots.forEach((pos,i)=>{g.cols[pos]=ordered[i];});
  planSaveNow();renderPlanModal();toast('تم حفظ الترتيب ✓');
}
function renderPlanItems(){
  const box=document.getElementById('planItemsTree');if(!box)return;
  document.getElementById('planTabInc')?.classList.toggle('active',_piKind==='inc');
  document.getElementById('planTabExp')?.classList.toggle('active',_piKind==='exp');
  document.getElementById('planBtnReorder')?.classList.toggle('active',_piMode==='reorder');
  document.getElementById('planBtnDelete')?.classList.toggle('active',_piMode==='delete');
  box.classList.toggle('cats-mode-reorder',_piMode==='reorder');
  box.classList.toggle('cats-mode-delete',_piMode==='delete');
  const mains=planMains(_piKind);
  if(!mains.length){box.innerHTML='<div class="empty">لا توجد بنود. اضغط على علامة ＋ بالأعلى للإضافة.</div>';return;}
  box.innerHTML=mains.map(m=>{
    const subs=planSubs(m.id);
    const open=_piOpen===m.id;
    const preview=subs.length?subs.slice(0,5).map(x=>esc(x.name)).join('، ')+(subs.length>5?'…':''):'لا توجد بنود فرعية';
    const subsHtml=open?`<div class="cat-mgr-subs"><div class="sub-drag-list" data-parent="${m.id}">`
      +subs.map(c=>`<div class="cat-mgr-sub-row" data-cat-name="${c.id}" style="margin-bottom:4px"><div style="display:flex;align-items:center;min-width:0;flex:1"><span class="cat-drag-handle sub-drag-handle cat-mode-reorder-el" title="اسحب لإعادة الترتيب">☰</span><span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${esc(c.name)}</span></div><button type="button" class="icon-act-btn" title="تعديل" onclick="planRenameCol('${c.id}')">✎</button><button type="button" class="icon-act-btn cat-mode-del-el" title="حذف" onclick="planItemDelete('${c.id}')">🗑</button></div>`).join('')
      +`</div><button type="button" class="smallbtn" style="width:100%;margin-top:2px;border-color:var(--mint);color:var(--mint)" onclick="planItemAddSub('${m.id}')">＋ إضافة بند فرعي تحت «${esc(m.name)}»</button></div>`:'';
    return `<div class="cat-mgr-row" data-cat-name="${m.id}"><div class="cat-mgr-main"><div class="cat-mgr-main-title cat-clean-title" onclick="planItemToggle('${m.id}')"><b>${esc(m.name)}</b><span class="cat-mgr-count-badge">${subs.length}</span></div><div class="cat-mgr-icons"><button type="button" class="icon-act-btn" title="تعديل" onclick="planRenameCol('${m.id}')">✎</button><span class="cat-drag-handle main-drag-handle cat-mode-reorder-el" title="اسحب لإعادة الترتيب">☰</span><button type="button" class="icon-act-btn cat-mode-del-el" title="حذف" onclick="planItemDelete('${m.id}')">🗑</button></div></div>${subsHtml}</div>`;
  }).join('');
  initDragReorderContainer(box,'.cat-mgr-row','.main-drag-handle',order=>planItemsReorder(_piKind,'',order));
  box.querySelectorAll('.sub-drag-list').forEach(l=>{
    const p=l.getAttribute('data-parent');
    initDragReorderContainer(l,'.cat-mgr-sub-row','.sub-drag-handle',order=>planItemsReorder(_piKind,p,order));
  });
}
function planItemAddMain(kind){kind=kind||_piKind;
  showAppPrompt('بند رئيسي جديد في '+(kind==='inc'?'الدخل':'الصرف'),'اسم البند الرئيسي','',v=>{const n=String(v||'').trim();if(n)planAddCol(kind,null,null,n);});
}
function planItemAddSub(mainId){
  const m=planGrid().cols.find(c=>c.id===mainId);if(!m)return;
  showAppPrompt('بند فرعي جديد تحت «'+m.name+'»','اسم البند الفرعي','',v=>{const n=String(v||'').trim();if(n){_piOpen=mainId;planAddCol(m.kind,null,mainId,n);}});
}
function planItemRename(id){planRenameCol(id);}
function planItemDelete(id){
  const g=planGrid();
  const c=g.cols.find(x=>x.id===id);if(!c)return;
  const kill=new Set([id,...g.cols.filter(x=>x.parent===id).map(x=>x.id)]);
  const left=g.cols.filter(x=>!kill.has(x.id));
  const leavesAfter=['inc','exp'].reduce((n,k)=>n+left.filter(x=>x.kind===k&&!x.parent&&!left.some(y=>y.parent===x.id)).length+left.filter(x=>x.kind===k&&x.parent).length,0);
  if(leavesAfter<1){toast('لازم يفضل بند واحد على الأقل');return;}
  const nsub=kill.size-1;
  showAppConfirm('حذف «'+c.name+'»',nsub?'حذف البند الرئيسي مع '+nsub+' فرعي وأرقامهم؟':'حذف البند وأرقامه؟',()=>{
    g.cols=left;g.rows.forEach(r=>{kill.forEach(i=>{if(r.v)delete r.v[i];});});
    if(_piOpen&&kill.has(_piOpen))_piOpen='';planSaveNow();renderPlanModal();renderPlanItems();toast('اتحذف ✓');
  },true);
}
