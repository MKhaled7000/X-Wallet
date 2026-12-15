/* =========================================================
   X-Wallet V13.6 — Analytics & Charts Module (analytics.js)
   ========================================================= */

/* =========================================================
   #3. REPORTS PAGE ("تحليل المعاملات")
   - 3.1 Keep Month/Period Filter at Top inside Category Drill-Down (#catDetailModal)
   - 3.2 Clicking a Subcategory in Table 1 Filters the Line Chart & Daily Report below!
   ========================================================= */
let activeReportTab = 'exp';
let reportPeriodMode = 'monthly';
let reportYear = new Date().getFullYear();
let mainRepChartOpen = true;
let catDrillChartOpen = true;

function openNativeInputPicker(id){
  const el = document.getElementById(id);
  if(!el) return;
  if(typeof openAppDatePickerForInput === 'function'){
    openAppDatePickerForInput(el);
    return;
  }
  el.focus();
}

function syncRepInlineDateDisplays(){
  const df = val('repCustomFrom') || (selected() + '-01');
  const dt = val('repCustomTo') || today();
  const fDisp = document.getElementById('repFromDisp');
  const tDisp = document.getElementById('repToDisp');
  if(fDisp) fDisp.textContent = formatDateDMY(df);
  if(tDisp) tDisp.textContent = formatDateDMY(dt);
}

function onRepInlineDateChange(){
  syncRepInlineDateDisplays();
  renderReportsScreen();
  if(activeCatDrillState) renderCategoryDrillDownContent();
}

function toggleUnifiedReportChart(){
  if(activeCatDrillState){
    catDrillChartOpen = !catDrillChartOpen;
    document.getElementById('btnToggleMainRepChart')?.classList.toggle('active', catDrillChartOpen);
    renderCategoryDrillDownContent();
  } else {
    mainRepChartOpen = !mainRepChartOpen;
    const pnl = document.getElementById('repChartPanel');
    const btn = document.getElementById('btnToggleMainRepChart');
    if(pnl) pnl.style.display = mainRepChartOpen ? 'flex' : 'none';
    if(btn) btn.classList.toggle('active', mainRepChartOpen);
  }
}
function toggleCatDrillChart(){ toggleUnifiedReportChart(); }
const XW_PASTEL_STR = ['#5fae8a', '#e69a5c', '#5f95c9', '#e3b53f', '#d97aa8', '#4fa8a0', '#a9805a', '#9d92d9', '#9aa84f', '#e48b84'];
function xwChartColor(i){ return document.documentElement.getAttribute('data-mode')==='light' ? XW_PASTEL_STR[i%XW_PASTEL_STR.length] : CHART_COLORS[i % CHART_COLORS.length]; }
const CHART_COLORS = ['#ff6b6b','#ff9f43','#feca57','#1dd1a1','#48dbfb','#54a0ff','#5f27cd','#ff9ff3','#00d2d3','#c8d6e5','#ee5253','#10ac84'];
function analyticsBaseAmount(t){return typeof transactionBaseAmount==='function'?transactionBaseAmount(t):(Number(t?.amount)||0); }

/* V15.3.22: اللون أخضر ثابت في كل الثيمات (مش مربوط بلون الثيم). V15.3.21: لون الكلمة المختارة بستايل مباشر على العنصر، عشان ما يتغلبش بأي ستايل تاني أو نسخة قديمة من الملف */
function paintAnalyticsStatSel(){
  [['repStatBoxInc','inc'],['repStatBoxExp','exp']].forEach(([id,k])=>{
    const box=document.getElementById(id);const sm=box&&box.querySelector('small');if(!sm)return;
    const on=activeReportTab===k;
    box.classList.toggle('stat-selected',on);
    if(on){sm.style.setProperty('color','var(--text)','important');sm.style.setProperty('font-weight','400','important');}
    else{sm.style.removeProperty('color');sm.style.removeProperty('font-weight');}
  });
}
function switchReportTab(tab){
  activeReportTab = (tab === 'inc') ? tab : 'exp';
  if(activeCatDrillState){
    closeCatDetailModal();
  }
  document.getElementById('repTabInc')?.classList.toggle('active', activeReportTab==='inc');
  document.getElementById('repTabExp')?.classList.toggle('active', activeReportTab==='exp');
  document.getElementById('repStatBoxInc')?.classList.toggle('stat-selected', activeReportTab==='inc');
  document.getElementById('repStatBoxExp')?.classList.toggle('stat-selected', activeReportTab==='exp');
  paintAnalyticsStatSel();
  if(typeof updateTopTabTitle==='function') updateTopTabTitle('analytics');
  renderReportsScreen();
}

const REP_MODE_CYCLE = [
  { val:'monthly', label:'شهري' },
  { val:'yearly', label:'سنوي' },
  { val:'all', label:'الكل' },
  { val:'custom', label:'فترة محددة' }
];

function onReportPeriodModeChange(mode){
  reportPeriodMode = mode || 'monthly';
  const stepBox = document.getElementById('repStepperBox');
  const inlineDates = document.getElementById('repInlineDatesBox');
  const isDateBoxes = (reportPeriodMode === 'all' || reportPeriodMode === 'custom');
  if(stepBox) stepBox.style.display = isDateBoxes ? 'none' : 'inline-flex';
  if(inlineDates){
    inlineDates.style.display = isDateBoxes ? 'grid' : 'none';
    if(reportPeriodMode === 'all'){
      const allDates = (state.transactions||[]).map(t=>String(t.date||'').slice(0,10)).filter(d=>/^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
      setv('repCustomFrom', allDates[0] || (String(activeYear)+'-01-01'));
      setv('repCustomTo', allDates[allDates.length-1] || today());
    } else if(reportPeriodMode === 'custom'){
      if(!val('repCustomFrom')) setv('repCustomFrom', selected() + '-01');
      if(!val('repCustomTo')) setv('repCustomTo', today());
    }
    syncRepInlineDateDisplays();
  }
  renderReportsScreen();
  if(activeCatDrillState) renderCategoryDrillDownContent();
}

function shiftReportPeriod(delta){
  if(reportPeriodMode === 'yearly'){
    reportYear += delta;
    renderReportsScreen();
  } else {
    shiftActiveMonth(delta);
  }
  if(activeCatDrillState) renderCategoryDrillDownContent();
}

function openReportPeriodPicker(){
  const html = `
    <div style="display:grid;grid-template-columns:repeat(2,1fr);gap:7px;margin-bottom:8px">
      <button type="button" class="smallbtn ${reportPeriodMode==='monthly'?'active':''}" style="height:36px;border-color:var(--mint);color:var(--mint)" onclick="closeAppDialog();onReportPeriodModeChange('monthly');openHomePeriodPicker()">📅 شهر محدد</button>
      <button type="button" class="smallbtn ${reportPeriodMode==='yearly'?'active':''}" style="height:36px;border-color:var(--blue);color:var(--blue)" onclick="closeAppDialog();onReportPeriodModeChange('yearly')">📆 سنوي (${reportYear})</button>
      <button type="button" class="smallbtn ${reportPeriodMode==='all'?'active':''}" style="height:36px" onclick="closeAppDialog();onReportPeriodModeChange('all')">∞ كل الفترات</button>
      <button type="button" class="smallbtn ${reportPeriodMode==='custom'?'active':''}" style="height:36px" onclick="closeAppDialog();onReportPeriodModeChange('custom')">🗓 فترة محددة</button>
    </div>
  `;
  showAppCustomForm('اختيار فترة التحليل', html, null, true);
}

function getReportFilteredTransactions(isInc){
  const allMatchingType = (state.transactions||[]).filter(t => !t.deletedAt && (isInc ? t.type==='income' : isActualExpenseTx(t)));
  if(reportPeriodMode === 'monthly'){
    const curYM = selected();
    return {
      periodLabel: formatYMArabic(curYM),
      yearForChart: activeYear,
      list: allMatchingType.filter(t => monthKey(t.date) === curYM)
    };
  }
  if(reportPeriodMode === 'yearly'){
    const yStr = String(reportYear);
    return {
      periodLabel: `سنة ${yStr}`,
      yearForChart: reportYear,
      list: allMatchingType.filter(t => String(t.date||'').startsWith(yStr))
    };
  }
  if(reportPeriodMode === 'custom'){
    const dFrom = val('repCustomFrom') || '0000-01-01';
    const dTo = val('repCustomTo') || '9999-12-31';
    return {
      periodLabel: `${dFrom} ← ${dTo}`,
      yearForChart: Number(dTo.slice(0,4)) || activeYear,
      list: allMatchingType.filter(t => {
        const d = String(t.date||'').slice(0,10);
        return d >= dFrom && d <= dTo;
      })
    };
  }
  const dFromAll = val('repCustomFrom') || '0000-01-01';
  const dToAll = val('repCustomTo') || '9999-12-31';
  return {
    periodLabel: 'كل الفترات',
    yearForChart: activeYear,
    list: allMatchingType.filter(t => {
      const d = String(t.date||'').slice(0,10);
      return (!val('repCustomFrom') || d >= dFromAll) && (!val('repCustomTo') || d <= dToAll);
    })
  };
}

function renderReportsScreen(){
  const isInc = (activeReportTab === 'inc');
  document.getElementById('repTabInc')?.classList.toggle('active', isInc);
  document.getElementById('repTabExp')?.classList.toggle('active', !isInc);
  document.getElementById('repStatBoxInc')?.classList.toggle('stat-selected', isInc);
  document.getElementById('repStatBoxExp')?.classList.toggle('stat-selected', !isInc);
  paintAnalyticsStatSel();
  document.getElementById('repCardTotalInc')?.classList.toggle('active-inc', isInc);
  document.getElementById('repCardTotalExp')?.classList.toggle('active-exp', !isInc);

  const incData = getReportFilteredTransactions(true);
  const expData = getReportFilteredTransactions(false);
  const totIncPeriod = round2(incData.list.reduce((s,t)=>s+analyticsBaseAmount(t), 0));
  const totExpPeriod = round2(expData.list.reduce((s,t)=>s+analyticsBaseAmount(t), 0));
  const totNetPeriod = round2(totIncPeriod - totExpPeriod);
  const boxInc = document.getElementById('repBoxTotalInc');
  const boxExp = document.getElementById('repBoxTotalExp');
  if(boxInc) boxInc.textContent = maskable(egpSmart(totIncPeriod));
  if(boxExp) boxExp.textContent = maskable(egpSmart(totExpPeriod));

  const sInc = document.getElementById('repStatsInc');
  const sExp = document.getElementById('repStatsExp');
  const sNet = document.getElementById('repStatsNet');
  if(sInc) sInc.textContent = maskable(fmtSum(totIncPeriod));
  if(sExp) sExp.textContent = maskable(fmtSum(totExpPeriod));
  if(sNet){
    sNet.textContent = maskable(fmtSum(totNetPeriod));
    sNet.className = totNetPeriod >= 0 ? 'mint' : 'red';
  }

  const { periodLabel, list } = isInc ? incData : expData;
  const repLblEl = document.getElementById('repPeriodLabel');
  if(repLblEl) repLblEl.textContent = (reportPeriodMode === 'yearly') ? String(reportYear) : formatYMArabic(selected());
  const repArrows = document.querySelectorAll('#repStepperBox .step-arrow');
  if(repArrows[0]) repArrows[0].setAttribute('aria-label', reportPeriodMode === 'yearly' ? 'السنة السابقة' : 'الشهر السابق');
  if(repArrows[1]) repArrows[1].setAttribute('aria-label', reportPeriodMode === 'yearly' ? 'السنة التالية' : 'الشهر التالي');

  /* 15.3.215: totals keyed by category name must use a Map — a plain object
     miscounts or drops names like __proto__/constructor/toString. */
  const byMain = new Map();
  let grandTotal = 0;
  for(const t of list){
    const amt = analyticsBaseAmount(t);
    if(amt <= 0) continue;
    const cat = String(t.category||'أخرى').trim() || 'أخرى';
    byMain.set(cat, round2((byMain.get(cat)||0) + amt));
    grandTotal = round2(grandTotal + amt);
  }

  const anaQ = (document.getElementById('anaSearchInp')?.value || '').trim().toLowerCase();
  const clrAna = document.getElementById('btnClearAnaSearch');
  if(clrAna) clrAna.style.display = anaQ ? 'block' : 'none';
  const entries = [...byMain.entries()]
    .filter(([cat]) => !anaQ || cat.toLowerCase().includes(anaQ))
    .sort((a,b)=>b[1]-a[1]);
  const donutWrap = document.getElementById('repDonutWrap');
  const chipsWrap = document.getElementById('repLegendChips');
  const listEl = document.getElementById('repCatBreakdownList');
  const repPanel = document.getElementById('repChartPanel');
  if(repPanel) repPanel.style.display = mainRepChartOpen ? 'flex' : 'none';
  document.getElementById('btnToggleAnaChartHdr')?.classList.toggle('active', mainRepChartOpen);

  if(!entries.length || grandTotal <= 0){
    donutWrap.innerHTML = '<div class="empty">لا توجد بيانات</div>';
    chipsWrap.innerHTML = '';
    listEl.innerHTML = `<div class="empty">لا توجد ${isInc?'إيرادات':'مصروفات'} مسجلة في (${esc(periodLabel)}).</div>`;
    return;
  }

  const r = 64, circ = 2 * Math.PI * r;
  let offsetAcc = 0;
  const repTypeStr0 = isInc ? 'income' : 'expense';
  window.__xwDonutSlices = entries.map(([cat, amt], idx)=>({
    cat, amt, pct: Math.round((amt / grandTotal) * 100),
    color: xwChartColor(idx), repType: repTypeStr0
  }));
  window.__xwDonutActiveIdx = -1;
  const segsHtml = window.__xwDonutSlices.map((sl, idx)=>{
    const frac = sl.amt / grandTotal;
    const dashLen = Math.max(1.5, frac * circ);
    const seg = `<circle class="donut-seg" data-idx="${idx}" cx="82" cy="82" r="${r}" fill="none" stroke="${sl.color}" stroke-width="26" stroke-dasharray="${dashLen.toFixed(2)} ${(circ - dashLen).toFixed(2)}" stroke-dashoffset="${(-offsetAcc).toFixed(2)}" style="cursor:pointer;transition:stroke-width .15s,opacity .15s" onclick="onDonutSliceTap(${idx})"/>`;
    offsetAcc += dashLen;
    return seg;
  }).join('');
  donutWrap.innerHTML = `
    <div style="position:relative;width:164px;height:164px;display:grid;place-items:center">
      <svg viewBox="0 0 164 164" width="164" height="164" style="transform:rotate(-90deg);overflow:visible">${segsHtml}</svg>
      <div id="repDonutCenter" onclick="onDonutCenterTap()" style="position:absolute;width:96px;height:96px;border-radius:50%;background:var(--panel);display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:6px;cursor:pointer;box-shadow:0 4px 14px #0003">
        <small id="repDonutCenterLbl" style="font-size:.62rem;color:var(--muted);max-width:84px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap">${isInc?'الدخل':'المصروفات'}</small>
        <b id="repDonutCenterVal" style="font-size:.76rem;direction:ltr">${maskable(fmtInt(grandTotal))}</b>
        <span id="repDonutCenterPct" style="font-size:.62rem;color:var(--mint);display:none"></span>
      </div>
    </div>
  `;

  const repTypeStr = isInc ? 'income' : 'expense';
  /* 15.3.86: the percentage legend strip is removed; the category list below carries the percentages */
  chipsWrap.innerHTML = '';
  chipsWrap.style.display = 'none';

  listEl.innerHTML = entries.map(([cat, amt], idx)=>{
    const color = xwChartColor(idx);
    const _pr = Math.round((amt / grandTotal) * 100);
    const pct = _pr < 1 ? '<1' : _pr;
    return `
      <div class="listitem" style="cursor:pointer;align-items:center;padding:11px 6px" onclick="openCategoryDrillDown('${escJs(cat)}', '${escJs(repTypeStr)}')" title="اضغط لتحليل تفاصيل البند">
        <span style="background:${color};color:#08121e;font-weight:400;font-size:.72rem;padding:3px 8px;border-radius:8px;min-width:44px;text-align:center">${pct}%</span>
        <div class="info" data-xw-raw style="padding:0 6px">
          <b>${esc(cat)}</b>
        </div>
        <strong style="direction:ltr;font-size:.86rem">${maskable(egp(amt))} ›</strong>
      </div>
    `;
  }).join('');
}

function buildSvgLineChartWithYAxis(monthTotals, isInc){
  const maxVal = Math.max(...monthTotals, 100);
  const niceMax = Math.ceil(maxVal / 100) * 100;
  const w = 360, h = 165;
  const padL = 48, padR = 14, padT = 16, padB = 26;
  const plotW = w - padL - padR;
  const plotH = h - padT - padB;
  const strokeColor = isInc ? 'var(--blue)' : 'var(--mint)';

  const ticks = [0, Math.round(niceMax * 0.33), Math.round(niceMax * 0.66), niceMax];
  const gridHtml = ticks.map(tv => {
    const y = padT + plotH - ((tv / niceMax) * plotH);
    return `
      <line x1="${padL}" y1="${y.toFixed(1)}" x2="${w - padR}" y2="${y.toFixed(1)}" stroke="var(--line)" stroke-dasharray="3,3" stroke-width="1"/>
      <text x="${padL - 6}" y="${(y + 3).toFixed(1)}" fill="var(--muted)" font-size="9" text-anchor="end">${fmtInt(tv)}</text>
    `;
  }).join('');

  const axesHtml = `
    <line x1="${padL}" y1="${padT}" x2="${padL}" y2="${padT + plotH}" stroke="var(--line2)" stroke-width="1.5"/>
    <line x1="${padL}" y1="${padT + plotH}" x2="${w - padR}" y2="${padT + plotH}" stroke="var(--line2)" stroke-width="1.5"/>
  `;

  const pts = monthTotals.map((val, idx)=>{
    const x = padL + (idx * (plotW / 11));
    const y = padT + plotH - ((val / niceMax) * plotH);
    return { x, y, val, m: idx + 1 };
  });

  const polyPoints = pts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const areaPoints = `${pts[0].x.toFixed(1)},${(padT+plotH).toFixed(1)} ${polyPoints} ${pts[11].x.toFixed(1)},${(padT+plotH).toFixed(1)}`;

  const dotsAndLabelsHtml = pts.map(p => `
    <circle class="line-pt-hit" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="12" fill="transparent" style="cursor:pointer" onclick="onLineChartPointTap(${p.m}, ${p.val}, this)"/>
    <circle class="line-pt-dot" data-m="${p.m}" cx="${p.x.toFixed(1)}" cy="${p.y.toFixed(1)}" r="3" fill="${strokeColor}" stroke="var(--panel)" stroke-width="1.5" style="pointer-events:none;transition:r .15s"/>
    ${p.val > 0 ? `<text x="${p.x.toFixed(1)}" y="${Math.max(10, p.y - 6).toFixed(1)}" fill="var(--text)" font-size="8.5" text-anchor="middle">${fmtInt(p.val)}</text>` : ''}
    <text x="${p.x.toFixed(1)}" y="${h - 7}" fill="var(--muted)" font-size="9" text-anchor="middle">${p.m}</text>
  `).join('');

  return `
    <div id="lineChartTooltip" class="line-chart-tooltip" style="display:none"></div>
    <svg viewBox="0 0 ${w} ${h}" style="width:100%;height:auto;display:block;overflow:visible">
      <defs>
        <linearGradient id="lineAreaGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${strokeColor}" stop-opacity="0.32"/>
          <stop offset="100%" stop-color="${strokeColor}" stop-opacity="0.0"/>
        </linearGradient>
      </defs>
      ${gridHtml}
      ${axesHtml}
      <polygon points="${areaPoints}" fill="url(#lineAreaGrad)"/>
      <polyline fill="none" stroke="${strokeColor}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" points="${polyPoints}"/>
      ${dotsAndLabelsHtml}
    </svg>
  `;
}

function openCategoryDrillDown(catName, txType){
  activeCatDrillState = { catName, txType, subFilter: '' };
  catDrillChartOpen = true;
  const rmw = document.getElementById('repModeSelectWrap'); if(rmw) rmw.style.display = 'none';
  const rsc = document.getElementById('repSelectedCatBtn'); if(rsc) rsc.style.display = 'inline-flex';
  document.getElementById('repMainContentWrap').style.display = 'none';
  document.getElementById('catDetailInlineWrap').style.display = 'block';
  if(typeof updateTopTabTitle === 'function') updateTopTabTitle('analytics');
  renderCategoryDrillDownContent();
}

function selectSubcategoryInDrillDown(subName){
  if(!activeCatDrillState) return;
  activeCatDrillState.subFilter = (activeCatDrillState.subFilter === subName) ? '' : subName;
  renderCategoryDrillDownContent();
}

function shiftCatDrillPeriod(delta){
  shiftReportPeriod(delta);
}

function openCatDrillPeriodPicker(){
  openReportPeriodPicker();
}

function renderCategoryDrillDownContent(){
  if(!activeCatDrillState) return;
  const { catName, txType, subFilter } = activeCatDrillState;
  const isInc = (txType === 'income');
  const incData = getReportFilteredTransactions(true);
  const expData = getReportFilteredTransactions(false);
  const { periodLabel, yearForChart, list } = isInc ? incData : expData;

  document.getElementById('catDetailTitle').textContent = subFilter ? `${catName} / ${subFilter}` : catName;
  document.getElementById('btnToggleMainRepChart')?.classList.toggle('active', catDrillChartOpen);

  const allMainCatTxs = list
    .filter(t => (String(t.category||'أخرى').trim() || 'أخرى') === catName)
    .map((x, idx)=>({...x, _kind:'tx', _order: getItemTimestampOrder(x, idx)}))
    .sort(compareTxNewestFirst);
  const totalCatAmt = round2(allMainCatTxs.reduce((s,t)=>s+analyticsBaseAmount(t), 0));

  // 1) Subcategory Breakdown Table (Clickable rows to filter Chart & Daily Report! 3.2)
  const bySub = new Map(); /* 15.3.215: see byMain — subcategory names too */
  for(const t of allMainCatTxs){
    const sub = String(t.subCategory||'').trim() || catName;
    bySub.set(sub, round2((bySub.get(sub)||0) + analyticsBaseAmount(t)));
  }
  const subEntries = [...bySub.entries()].sort((a,b)=>b[1]-a[1]);
  const subRowsHtml = subEntries.map(([sub, amt])=>{
    const pct = totalCatAmt > 0 ? Math.round((amt / totalCatAmt) * 100) : 0;
    const isSel = (subFilter === sub);
    return `
      <tr class="${isSel?'selected-sub':''}" onclick="selectSubcategoryInDrillDown('${escJs(sub)}')">
        <td><b>${esc(sub)}</b></td>
        <td>${pct}%</td>
        <td class="num ${isInc?'blue':'red'}"><b>${maskable(fmtNum(amt))}</b></td>
      </tr>
    `;
  }).join('');

  const subTableHtml = `
    <table class="subcat-table">
      <thead>
        <tr>
          <th>الصنف</th>
          <th>النسبة</th>
          <th class="num">المبلغ</th>
        </tr>
      </thead>
      <tbody>
        <tr class="total-row ${!subFilter?'selected-sub':''}" onclick="selectSubcategoryInDrillDown('')">
          <td><b>الإجمالي</b></td>
          <td><b>100%</b></td>
          <td class="num"><b>${maskable(fmtNum(totalCatAmt))}</b></td>
        </tr>
        ${subRowsHtml}
      </tbody>
    </table>
  `;

  // 2) Line Chart with Vertical Y-Axis (Filtered by subFilter if a subcategory is selected!)
  const allYearMatching = (state.transactions||[]).filter(t => {
    if(t.deletedAt) return false;
    if(isInc ? t.type!=='income' : !isActualExpenseTx(t)) return false;
    if((String(t.category||'أخرى').trim()||'أخرى') !== catName) return false;
    if(subFilter){
      const tSub = String(t.subCategory||'').trim() || catName;
      if(tSub !== subFilter) return false;
    }
    return String(t.date||'').startsWith(String(yearForChart));
  });
  const monthTotals = Array(12).fill(0);
  for(const t of allYearMatching){
    const mn = Number(String(t.date||'').slice(5,7));
    if(mn >= 1 && mn <= 12) monthTotals[mn-1] = round2(monthTotals[mn-1] + analyticsBaseAmount(t));
  }
  const lineChartHtml = buildSvgLineChartWithYAxis(monthTotals, isInc);

  // 3) Daily Transactions Report (Filtered by subFilter if a subcategory is selected!)
  const displayedTxs = subFilter
    ? allMainCatTxs.filter(t => (String(t.subCategory||'').trim() || catName) === subFilter)
    : allMainCatTxs;
  const dailyFeedHtml = buildDailyGroupedFeedHtml(displayedTxs, 'لا توجد معاملات مسجلة لهذا البند في هذه الفترة.');

  document.getElementById('catDetailBody').innerHTML = `
    <div class="panel" style="padding:0;overflow:hidden;margin-bottom:4px">${subTableHtml}</div>
    <div class="panel" id="catDrillChartPanel" style="display:${catDrillChartOpen?'block':'none'};padding:12px 10px;margin-top:8px;margin-bottom:4px">${lineChartHtml}</div>

    <div>${dailyFeedHtml}</div>
  `;
}

function closeCatDetailModal(){
  document.getElementById('catDetailModal')?.classList.remove('show');
  activeCatDrillState = null;
  const modeWrap = document.getElementById('repModeSelectWrap');
  const catBtn = document.getElementById('repSelectedCatBtn');
  const mainWrap = document.getElementById('repMainContentWrap');
  const drillWrap = document.getElementById('catDetailInlineWrap');
  if(modeWrap) modeWrap.style.display = 'block';
  if(catBtn) catBtn.style.display = 'none';
  if(mainWrap) mainWrap.style.display = 'block';
  if(drillWrap) drillWrap.style.display = 'none';
  if(typeof updateTopTabTitle === 'function') updateTopTabTitle('analytics');
}



function onDonutSliceTap(idx){
  const list = window.__xwDonutSlices || [];
  const sl = list[idx];
  if(!sl) return;
  if(window.__xwDonutActiveIdx === idx){
    openCategoryDrillDown(sl.cat, sl.repType);
    return;
  }
  window.__xwDonutActiveIdx = idx;
  document.querySelectorAll('#repDonutWrap .donut-seg').forEach((el, i)=>{
    el.setAttribute('stroke-width', i === idx ? '31' : '24');
    el.style.opacity = i === idx ? '1' : '0.45';
  });
  const lbl = document.getElementById('repDonutCenterLbl');
  const valEl = document.getElementById('repDonutCenterVal');
  const pctEl = document.getElementById('repDonutCenterPct');
  if(lbl){ lbl.textContent = sl.cat; lbl.style.color = sl.color; }
  if(valEl) valEl.textContent = maskable(fmtInt(sl.amt));
  if(pctEl){ pctEl.textContent = (sl.pct < 1 ? '<1' : sl.pct) + '%'; pctEl.style.display = 'inline'; }
}
function onDonutCenterTap(){
  const idx = window.__xwDonutActiveIdx;
  const list = window.__xwDonutSlices || [];
  if(idx >= 0 && list[idx]) openCategoryDrillDown(list[idx].cat, list[idx].repType);
}
function onLineChartPointTap(mNum, valNum, hitEl){
  const tip = document.getElementById('lineChartTooltip');
  const mName = (typeof monthNamesAr !== 'undefined' && monthNamesAr[mNum - 1]) ? monthNamesAr[mNum - 1] : ('شهر ' + mNum);
  if(tip){
    tip.style.display = 'flex';
    tip.innerHTML = `<span>${esc(mName)}</span><b dir="ltr">${maskable(egp(valNum))}</b>`;
  }
  const svg = hitEl?.closest('svg');
  svg?.querySelectorAll('.line-pt-dot').forEach(d => {
    d.setAttribute('r', String(d.dataset.m) === String(mNum) ? '6' : '3.6');
  });
}

// V15.3.27: إعادة رسم ألوان الدونات لما الخلفية تتغير (الباستيل في الكريمي)
try{ new MutationObserver(()=>{ try{ if(document.getElementById('repDonutWrap') && typeof renderReportsScreen==='function') renderReportsScreen(); }catch(e){} }).observe(document.documentElement,{attributes:true,attributeFilter:['data-bg','data-mode','data-theme']}); }catch(e){}
