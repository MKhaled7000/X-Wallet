/* reports.js */

/* جميع المستحقات: Columns = المعاملة | النوع (شهري / مستحقات / بطاقة) | المبلغ | المدة | البدء | الانتهاء */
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



/* =========================================================
   SALARY CALCULATOR (Inside More / Settings)
   ========================================================= */
