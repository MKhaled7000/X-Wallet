/* X-Wallet V14.0 module: reports.js | Extracted from V13.40 app.js */

/* ---- Original app.js lines 3769-4060 ---- */
/* 6.1 & 6.2 جميع المستحقات: Columns = المعاملة | النوع (شهري / مستحقات / بطاقة) | المبلغ | المدة | البدء | الانتهاء */
function openCommitmentDetailsModal(title, typeLbl, amtStr, durLbl, startLbl, endLbl){
  const html = `
    <div class="c-list">
      <div class="c-row"><label>النوع</label><b style="color:var(--mint)">${esc(typeLbl)}</b></div>
      <div class="c-row"><label>القيمة</label><b dir="ltr" class="${typeLbl==='بطاقة'?'red':'orange'}">${esc(amtStr)}</b></div>
      <div class="c-row"><label>المدة</label><b>${esc(durLbl)}</b></div>
      <div class="c-row"><label>البدء</label><b>${esc(startLbl)}</b></div>
      <div class="c-row"><label>الانتهاء</label><b>${esc(endLbl)}</b></div>
    </div>
  `;
  showAppCustomForm(title, html, null, true);
}

function renderAllCommitmentsMasterTable(){
  const wrap = document.getElementById('allCommitmentsTableWrap');
  if(!wrap) return;
  syncCardInstallmentsToCommitments();

  const allRows = [];
  (state.commitments||[]).filter(c => !c.cardOpId).forEach((c, idx)=>{
    const isOnce = (c.freq === 'once');
    const startYM = isOnce ? (c.dueDate ? c.dueDate.slice(0,7) : c.start) : c.start;
    const endYM = isOnce ? '' : c.end;
    let durNum = Number(c.durationMonths) || 0;
    if(!isOnce && !durNum && startYM && endYM){
      const [sy, sm] = startYM.split('-').map(Number);
      const [ey, em] = endYM.split('-').map(Number);
      durNum = Math.max(1, (ey - sy) * 12 + (em - sm) + 1);
    }
    allRows.push({
      id: c.id,
      isCard: false,
      title: c.title,
      typeLabel: isOnce ? 'مستحق' : 'شهري',
      amountVal: Number(c.amount)||0,
      currency: String(c.currency||'EGP').toUpperCase(),
      durLabel: isOnce ? 'مرة' : (durNum ? `${durNum} ش` : 'شهري'),
      startLabel: formatYMArabic(startYM),
      endLabel: isOnce ? '—' : formatYMArabic(endYM),
      order: getItemTimestampOrder(c, idx)
    });
  });

  (state.cardOps||[]).forEach((op, idx)=>{
    const isInst = (op.type === 'installment');
    const firstM = isInst ? (op.schedules?.[0]?.month || op.feeMonth || op.purchaseMonth) : (op.dueDate ? op.dueDate.slice(0,7) : op.purchaseMonth);
    const lastM = isInst ? (op.schedules?.[op.schedules.length-1]?.month || firstM) : '';
    allRows.push({
      id: op.id,
      isCard: true,
      title: op.title,
      typeLabel: 'بطاقة',
      amountVal: isInst ? (Number(op.installment)||0) : (Number(op.amount)||0),
      currency: String(op.currency||state.cards.find(card=>String(card.id)===String(op.cardId))?.currency||'EGP').toUpperCase(),
      durLabel: isInst ? `${op.months} ش` : 'مرة',
      startLabel: formatYMArabic(firstM),
      endLabel: isInst ? formatYMArabic(lastM) : '—',
      order: getItemTimestampOrder(op, 50000 + idx)
    });
  });

  allRows.sort((a,b) => (b.order||0) - (a.order||0));

  if(!allRows.length){
    wrap.innerHTML = '<div class="empty">لا توجد مستحقات أو التزامات مسجلة بعد.</div>';
    return;
  }

  wrap.innerHTML = allRows.map(r=>{
    const editCall = r.isCard ? `openEditCardOpModal('${escJs(r.id)}')` : `openEditCommitmentModal('${escJs(r.id)}')`;
    const delCall = r.isCard ? `deleteCardOp('${escJs(r.id)}')` : `deleteCommitment('${escJs(r.id)}')`;
    const detCall = `openCommitmentDetailsModal('${escJs(r.title)}','${escJs(r.typeLabel)}','${maskable(fmtNum(r.amountVal))} ${escJs(r.currency||'EGP')}','${escJs(r.durLabel)}','${escJs(r.startLabel)}','${escJs(r.endLabel)}')`;
    return `
      <div class="listitem" onclick="toggleItemActions(this,event)">
        <div class="info">
          <b>${esc(r.title)}</b>
          <small>${esc(r.typeLabel)}</small>
        </div>
        <strong class="${r.isCard?'red':'orange'}">${maskable(fmtNum(r.amountVal))} ${esc(r.currency||'EGP')}</strong>
        <div class="tap-actions">
          <button type="button" class="smallbtn" style="border-color:var(--mint);color:var(--mint)" onclick="${detCall}">تفاصيل</button>
          <button type="button" class="smallbtn" style="border-color:var(--blue);color:var(--blue)" onclick="${editCall}">تعديل</button>
          <button type="button" class="smallbtn danger" onclick="${delCall}">حذف</button>
        </div>
      </div>
    `;
  }).join('');
}


/* =========================================================
   SALARY CALCULATOR (Inside More / Settings)
   ========================================================= */
