/* X-Wallet V15.3.18 module: plan.js | الخطة الشهرية: دخل ومصاريف الشهور القادمة */

function ensurePlanState(){
  state.planConfig=(state.planConfig&&typeof state.planConfig==='object'&&!Array.isArray(state.planConfig))?state.planConfig:{};
  state.planMonths=(state.planMonths&&typeof state.planMonths==='object'&&!Array.isArray(state.planMonths))?state.planMonths:{};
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

function openPlanModal(){
  ensurePlanState();
  document.getElementById('planModal')?.classList.add('show');
  renderPlanModal();
}
function closePlanModal(){
  document.getElementById('planModal')?.classList.remove('show');
}

function renderPlanModal(){
  ensurePlanState();
  const wrap=document.getElementById('planTableWrap');if(!wrap)return;
  const curYm=today().slice(0,7);
  const expVal=document.getElementById('planExpectedSalaryVal');
  if(expVal)expVal.textContent=maskable(fmtNum(Number(state.planConfig.expectedSalary)||0));
  const hint=document.getElementById('planHint');
  const hasExpected=(Number(state.planConfig.expectedSalary)||0)>0;
  if(hint)hint.textContent=hasExpected
    ?'المرتب المتوقع بينزل على كل الشهور الجاية. اضغط على أي شهر جاي لتعديله لوحده، والشهور الفعلية أرقامها من التطبيق.'
    :'سجّل المرتب المتوقع مرة واحدة عشان يتطبق على كل الشهور الجاية، وتقدر تعدل أي شهر لوحده بالضغط عليه.';
  const rows=[];
  for(let i=0;i<13;i++){
    const ym=addMonthsYM(curYm,i);
    const isActual=ym<=curYm;
    let salary,other,exp;
    if(isActual){
      const a=planMonthActual(ym);
      if(a.hasData||ym<curYm){salary=a.salary;other=a.other;exp=a.exp;}
      else{const e=planMonthEffective(ym);salary=e.salary;other=e.other;exp=planProjectedExpenses(ym);}
    }else{
      const e=planMonthEffective(ym);salary=e.salary;other=e.other;exp=planProjectedExpenses(ym);
    }
    rows.push({ym,isActual,salary,other,exp,net:round2(salary+other-exp)});
  }
  wrap.innerHTML='<div class="day-group plan-table">'
    +'<div class="mm-monthly-head plan-head"><div>الشهر</div><div class="num">المرتب</div><div class="num">أخرى</div><div class="num">المصاريف</div><div class="num">الباقي</div></div>'
    +rows.map(r=>`<div class="mm-month-row plan-row ${r.ym===curYm?'cur-month':''}" onclick="onPlanRowTap('${r.ym}')">
      <div><b>${esc(formatYMArabic(r.ym))}</b>${r.isActual?'':'<small class="plan-est-tag">تقدير</small>'}</div>
      <div class="num blue">${maskable(fmtNum(r.salary))}</div>
      <div class="num blue">${maskable(fmtNum(r.other))}</div>
      <div class="num red">${maskable(fmtNum(r.exp))}</div>
      <div class="num ${r.net>=0?'mint':'red'}">${maskable(fmtNum(r.net))}</div>
    </div>`).join('')
    +'</div>';
}

function onPlanRowTap(ym){
  const curYm=today().slice(0,7);
  if(ym<=curYm){toast('شهر فعلي: أرقامه بتتسحب من التطبيق');return;}
  openPlanMonthDialog(ym);
}

function openPlanExpectedSalaryDialog(){
  ensurePlanState();
  const cur=Number(state.planConfig.expectedSalary)||0;
  const html=`<div class="c-list">
    <div class="c-row"><label>المرتب المتوقع</label><input id="planExpSalInput" type="number" step="0.01" inputmode="decimal" value="${cur||''}" placeholder="0"></div>
  </div>
  <p class="hint">بينزل على كل الشهور الجاية تلقائياً. لو شهر معين مختلف، عدّله من صفه في الجدول.</p>`;
  showAppCustomForm('المرتب المتوقع',html,()=>{
    state.planConfig.expectedSalary=round2(num('planExpSalInput'));
    persist();renderPlanModal();toast('اتحفظ المرتب المتوقع ✓');
  });
}

function openPlanMonthDialog(ym){
  ensurePlanState();
  const eff=planMonthEffective(ym);
  const html=`<div class="c-list">
    <div class="c-row"><label>المرتب</label><input id="planMonthSal" type="number" step="0.01" inputmode="decimal" value="${eff.salary||''}" placeholder="0"></div>
    <div class="c-row"><label>أخرى</label><input id="planMonthOther" type="number" step="0.01" inputmode="decimal" value="${eff.other||''}" placeholder="0"></div>
  </div>
  <p class="hint">«أخرى» دخل مش مضمون، سجّله لو متوقعه بس. لما الشهر يجي، الأرقام الفعلية بتحل مكان التقدير.</p>
  ${eff.overridden?`<button type="button" class="smallbtn" style="width:100%;margin-top:8px" onclick="resetPlanMonth('${ym}')">رجوع للمرتب المتوقع العام</button>`:''}`;
  showAppCustomForm('خطة '+formatYMArabic(ym),html,()=>{
    const sRaw=String(val('planMonthSal')).trim();
    const oRaw=String(val('planMonthOther')).trim();
    state.planMonths[ym]={salary:sRaw===''?null:round2(Number(sRaw)||0),other:oRaw===''?0:round2(Number(oRaw)||0)};
    persist();renderPlanModal();toast('اتحفظت خطة '+formatYMArabic(ym)+' ✓');
  });
}

function resetPlanMonth(ym){
  ensurePlanState();
  delete state.planMonths[ym];
  closeAppDialog();
  persist();renderPlanModal();toast('رجع الشهر للمرتب المتوقع العام ✓');
}
