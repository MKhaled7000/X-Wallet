
function closeQmRecurMenu(){
  document.getElementById('qmRecurMonthsMenu')?.classList.remove('open');
}
function syncQmRecurringUI(){
  const wrap = document.getElementById('qmRecurWrap');
  const btn = document.getElementById('qmRecurringBtn');
  const badge = document.getElementById('qmRecurBadge');
  if(!btn) return;
  const allow = (qmState.type !== 'transfer');
  if(wrap) wrap.style.display = allow ? 'inline-block' : 'none';
  if(!allow){ qmState.recurringMonthly = false; closeQmRecurMenu(); }
  btn.classList.toggle('active', !!qmState.recurringMonthly);
  btn.setAttribute('aria-pressed',String(!!qmState.recurringMonthly));
  btn.setAttribute('aria-label',qmState.recurringMonthly?'التكرار الشهري مفعل':'تفعيل التكرار الشهري');
  btn.title=qmState.recurringMonthly?'التكرار الشهري مفعل، اضغط لإغلاق القائمة ثم للإيقاف':'تفعيل التكرار الشهري';
  const mVal = Number(qmState.recurringMonths || 0);
  if(badge){
    badge.style.display = (qmState.recurringMonthly && mVal > 0) ? 'inline' : 'none';
    badge.textContent = mVal > 0 ? String(mVal) : '';
  }
}
function toggleQmRecurringMonthly(ev){
  if(ev) ev.stopPropagation();
  if(qmState.type === 'transfer') return;
  const menu = document.getElementById('qmRecurMonthsMenu');
  if(qmState.recurringMonthly){
    if(menu && menu.classList.contains('open')){
      closeQmRecurMenu();
    } else {
      qmState.recurringMonthly = false;
      qmState.recurringMonths = 0;
      setv('qmRecurMonths', '0');
      closeQmRecurMenu();
      syncQmRecurringUI();
      toast('تم إلغاء التكرار الشهري');
    }
  } else {
    qmState.recurringMonthly = true;
    syncQmRecurringUI();
    if(menu) menu.classList.add('open');
  }
}
function selectQmRecurMonths(mVal){
  const n = Math.max(0, Math.min(24, Number(mVal) || 0));
  qmState.recurringMonthly = true;
  qmState.recurringMonths = n;
  setv('qmRecurMonths', String(n));
  document.querySelectorAll('#qmRecurMonthsMenu .imm-opt').forEach(b => {
    b.classList.toggle('active', Number(b.dataset.rm) === n);
  });
  closeQmRecurMenu();
  syncQmRecurringUI();
  toast(n > 0 ? `تم تفعيل التكرار الشهري لمدة ${n} شهر ✓` : 'تم تفعيل التكرار الشهري (مفتوح) ✓');
}
function getQmAccViewMode(){
  return (state.prefs && state.prefs.qmAccViewMode === 'list') ? 'list' : 'grid';
}
function toggleQmAccViewMode(){
  state.prefs = state.prefs || {};
  state.prefs.qmAccViewMode = getQmAccViewMode() === 'list' ? 'grid' : 'list';
  persist();
  renderQuickPickers();
}
function selectQmAccListGroup(grp){
  qmState.accListGroup = (grp === 'cards') ? 'cards' : 'accounts';
  renderQuickPickers();
}
function openCategoriesFromQuickEntry(){
  if(typeof settingsCatMode !== 'undefined'){
    settingsCatMode = qmState.type === 'income' ? 'income' : 'expense';
  }
  if(typeof openCategoriesManagerModal === 'function'){
    openCategoriesManagerModal();
  }
}
function upsertRecurringMonthlyCommitment(txObj){
  if(!txObj || !qmState.recurringMonthly || txObj.type === 'transfer') return;
  state.commitments = Array.isArray(state.commitments) ? state.commitments : [];
  const startYM = String(txObj.date || today()).slice(0, 7);
  const dayNum = Number(String(txObj.date || today()).slice(8, 10)) || 1;
  const title = String(txObj.title || txObj.subCategory || txObj.category || 'التزام شهري').trim();
  const comId = 'com-rec-' + String(txObj.id);
  const existing = state.commitments.find(c => c.id === comId || c.sourceTxId === txObj.id);
  const payload = {
    id: existing ? existing.id : comId,
    sourceTxId: txObj.id,
    recurringMonthly: true,
    title,
    type: 'شهري',
    freq: 'monthly',
    amount: round2(Number(txObj.amount) || 0),
    currency: 'EGP',
    start: startYM,
    durationMonths: Number(qmState.recurringMonths||0) || undefined,
    end: Number(qmState.recurringMonths||0) > 0 ? addMonthsYM(startYM, Number(qmState.recurringMonths) - 1) : '',
    day: dayNum,
    category: txObj.category || '',
    subCategory: txObj.subCategory || '',
    accountId: txObj.accountId || null,
    txType: txObj.type || 'expense',
    note: txObj.description || txObj.title || '',
    createdAt: Date.now()
  };
  if(existing) Object.assign(existing, payload);
  else state.commitments.push(payload);
}

/* =========================================================
   #1. QUICK TRANSACTION ENTRY MODAL (#quickModal)
   - 1.1 Compact upper section
   - 1.2 Fixed-size lower dock (never collapses or resizes)
   - 1.3 Clear divider line
   - 2.2 Direct Edit with Copy & Delete buttons inside modal
   ========================================================= */
let qmState = { type:'expense', accountId:'', toAccountId:'', category:'', subCategory:'', isCard:false, cardMode:'swipe', editId:null, editKind:'tx', dock:'acc', calcTarget:'qmAmount', calcExpr:'', recurringMonthly:false, accListGroup:'accounts' };

function formatDateDMY(iso){
  const s = String(iso || today()).slice(0, 10);
  if(/^\d{4}-\d{2}-\d{2}$/.test(s)){
    return `${s.slice(8,10)}-${s.slice(5,7)}-${s.slice(0,4)}`;
  }
  return s;
}

function syncQmDateDisplay(){
  const raw = val('qmDate') || today();
  const disp = document.getElementById('qmDateDisplay');
  if(disp) disp.textContent = formatDateDMY(raw);
  const wd=document.getElementById('qmDateWd');
  if(wd){
    const dt=/^\d{4}-\d{2}-\d{2}$/.test(raw)?new Date(+raw.slice(0,4),+raw.slice(5,7)-1,+raw.slice(8,10)):null;
    const _enWd = (state.prefs && state.prefs.lang) === 'en';
    /* V15.3.117: اليوم الأول بدون أقواس — الصيغة Thu | 03-12-2026 | 07:50 AM */
    wd.textContent=dt?(_enWd?dayNamesEn[dt.getDay()]:['الأحد','الإثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'][dt.getDay()]):'';
  }
  updateQuickTransferPreview();
}

function openQmNativeDatePicker(){
  const inp = document.getElementById('qmDate');
  if(!inp) return;
  /* qmDate is a hidden input: the browser date picker can never open on it, so use the app calendar */
  openAppDatePickerForInput(inp);
}
function nowHM(){const d=new Date();return String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0');}
/* V15.3.117: الوقت بنظام 12 ساعة مع AM/PM في شاشة الإدخال */
function fmtTime12(v){
  const m=/^(\d{1,2}):(\d{2})/.exec(String(v||''));
  if(!m) return '';
  let h=Number(m[1]);
  const ap=h>=12?'PM':'AM';
  h=h%12; if(h===0) h=12;
  return (h<10?'0'+h:String(h))+':'+m[2]+' '+ap;
}
function syncQmTimeDisplay(){
  const inp=document.getElementById('qmTime');
  const disp=document.getElementById('qmTimeDisplay');
  const _raw=(inp&&/^\d{2}:\d{2}/.test(inp.value))?inp.value.slice(0,5):'';
  const txt=_raw?fmtTime12(_raw):'--:--';
  if(disp) disp.textContent=txt;
  const m=document.getElementById('qmTimeDisplayM'); if(m) m.textContent=txt;
  const mi=document.getElementById('qmTimeM'); if(mi && inp && mi.value!==inp.value) mi.value=inp.value;
}
function onQmTimeInlineChange(){
  const mi=document.getElementById('qmTimeM'), inp=document.getElementById('qmTime');
  if(mi && inp) inp.value=mi.value;
  syncQmTimeDisplay();
}
function setQmTime(v){
  const inp=document.getElementById('qmTime');
  if(inp) inp.value=/^\d{2}:\d{2}/.test(String(v||''))?String(v).slice(0,5):'';
  syncQmTimeDisplay();
}

document.getElementById('qmDesc')?.addEventListener('input', autoResizeQmDesc);
function onQmDescFocus(){
  document.getElementById('quickModal')?.classList.add('hide-bottom-dock');
}
function onQmDescBlur(){
  autoResizeQmDesc();
  setTimeout(()=>{
    if(document.activeElement?.id !== 'qmDesc'){
      document.getElementById('quickModal')?.classList.remove('hide-bottom-dock');
    }
  }, 120);
}

function getActiveCatTree(){
  syncCategoryTrees();
  return qmState.type === 'income' ? state.categoryTree.income : state.categoryTree.expense;
}

function evaluateCalcExpression(expr){
  const source=String(expr||'').replace(/×/g,'*').replace(/÷/g,'/').replace(/−/g,'-').trim();
  if(!source || /[^0-9.+\-*\/()\s]/.test(source)) return 0;
  let i=0;
  const skip=()=>{while(/\s/.test(source[i]||''))i++;};
  function primary(){
    skip();
    if(source[i]==='('){i++;const v=addSub();skip();if(source[i]!==')')throw new Error('parenthesis');i++;return v;}
    const m=source.slice(i).match(/^(?:\d+(?:\.\d*)?|\.\d+)/);
    if(!m)throw new Error('number');i+=m[0].length;const n=Number(m[0]);if(!Number.isFinite(n))throw new Error('finite');return n;
  }
  function unary(){skip();if(source[i]==='+'){i++;return unary();}if(source[i]==='-'){i++;return -unary();}return primary();}
  function mulDiv(){let v=unary();while(true){skip();const op=source[i];if(op!=='*'&&op!=='/')break;i++;const r=unary();if(op==='/'&&r===0)throw new Error('division by zero');v=op==='*'?v*r:v/r;if(!Number.isFinite(v))throw new Error('overflow');}return v;}
  function addSub(){let v=mulDiv();while(true){skip();const op=source[i];if(op!=='+'&&op!=='-')break;i++;const r=mulDiv();v=op==='+'?v+r:v-r;if(!Number.isFinite(v))throw new Error('overflow');}return v;}
  try{const result=addSub();skip();if(i!==source.length) return 0;return Math.max(0,round2(result));}catch(_){return 0;}
}

function syncQmSaveVisibility(){
  const btn = document.getElementById('qmBtnSavePrimary');
  if(!btn) return;
  const amt = Number(val('qmAmount') || 0);
  btn.style.display = amt > 0 ? '' : 'none';
  /* V15.3.136: لو مفيش أي زرار ظاهر، شريط الأزرار نفسه يتشال عشان مسافة الوصف تفضل زي باقي الصفوف */
  const bar = document.getElementById('qmBottomActionsBar');
  if(bar){
    bar.style.display = '';
    const anyVisible = [...bar.querySelectorAll('button')].some(b=>getComputedStyle(b).display !== 'none');
    if(!anyVisible) bar.style.display = 'none';
  }
}

function updateQmCalcDisplay(commitResult){
  const targetId = qmState.calcTarget || 'qmAmount';
  const titleEl = document.getElementById('qmCalcTargetTitle');
  if(titleEl) titleEl.textContent = targetId === 'qmFee' ? 'الرسوم' : 'المبلغ';
  const prevEl = document.getElementById('qmCalcExprPreview');
  const expr = String(qmState.calcExpr || '');
  const hasOp = /[+\-×÷]/.test(expr.slice(1));
  if(prevEl){
    prevEl.textContent = expr || '0';
  }
  if(commitResult || !hasOp){
    const valNum = evaluateCalcExpression(expr);
    setv(targetId, valNum > 0 ? String(valNum) : '');
    updateQuickTransferPreview();
  }
  syncQmSaveVisibility();
}

function qmCalcPress(key){
  let expr = String(qmState.calcExpr || '');
  if(key === 'C'){
    expr = '';
  } else if(key === '⌫'){
    expr = expr.slice(0, -1);
  } else if(key === '='){
    const valNum = evaluateCalcExpression(expr);
    expr = valNum > 0 ? String(valNum) : '';
    qmState.calcExpr = expr;
    updateQmCalcDisplay(true);
    toast('تم إدراج الناتج ✓');
    return;
  } else if(['+','-','×','÷'].includes(key)){
    if(!expr) expr = '0';
    if(['+','-','×','÷'].includes(expr.slice(-1))){
      expr = expr.slice(0, -1) + key;
    } else {
      expr += key;
    }
  } else if(key === '.'){
    const parts = expr.split(/[+\-×÷]/);
    const curPart = parts[parts.length - 1] || '';
    if(!curPart.includes('.')){
      expr += (curPart ? '.' : '0.');
    }
  } else {
    if(expr === '0') expr = key === '00' ? '0' : key;
    else expr += key;
  }
  qmState.calcExpr = expr;
  updateQmCalcDisplay();
}

function autoResizeQmDesc(){
  const ta = document.getElementById('qmDesc');
  if(!ta) return;
  if(!ta.value){
    ta.style.setProperty('height', '30px', 'important');
    return;
  }
  ta.style.setProperty('height', 'auto', 'important');
  const h = Math.max(30, ta.scrollHeight + 4);
  ta.style.setProperty('height', h + 'px', 'important');
}

function setQmDockMode(mode, calcFieldId){
  if(mode === ''){
    qmState.dock = '';
    document.getElementById('quickModal')?.classList.add('hide-bottom-dock');
    ['qmAccTrigger','qmToAccTrigger','qmCatTrigger'].forEach(id=>{
      document.getElementById(id)?.classList.remove('focused-field');
    });
    return;
  }
  document.getElementById('quickModal')?.classList.remove('hide-bottom-dock');
  if(document.activeElement && (document.activeElement.id === 'qmDesc' || document.activeElement.id === 'qmNote')){
    document.activeElement.blur();
  }
  const effectiveMode = (mode === 'acc' || mode === 'toAcc' || mode === 'cat' || mode === 'calc')
    ? mode
    : (qmState.type === 'transfer' ? 'toAcc' : 'cat');
  qmState.dock = effectiveMode;
  if(effectiveMode === 'calc'){
    const prevTgt = qmState.calcTarget;
    const tgt = calcFieldId || qmState.calcTarget || 'qmAmount';
    qmState.calcTarget = tgt;
    const curVal = val(tgt);
    if(prevTgt !== tgt){
      if(tgt === 'qmFee' && (!curVal || Number(curVal) <= 0)){
        const learned = suggestSmartTransferFee();
        qmState.calcExpr = learned > 0 ? String(learned) : '';
      } else {
        qmState.calcExpr = curVal && Number(curVal) > 0 ? String(curVal) : '';
      }
    } else if(!qmState.calcExpr){
      qmState.calcExpr = curVal && Number(curVal) > 0 ? String(curVal) : '';
    }
    updateQmCalcDisplay();
  }

  const dAcc = document.getElementById('qmDockAcc');
  const dToAcc = document.getElementById('qmDockToAcc');
  const dCat = document.getElementById('qmDockCat');
  const dCalc = document.getElementById('qmDockCalc');
  const tAcc = document.getElementById('qmAccTrigger');
  const tToAcc = document.getElementById('qmToAccTrigger');
  const tCat = document.getElementById('qmCatTrigger');

  [tAcc, tToAcc, tCat].forEach(el=>{
    if(el){ el.classList.remove('focused-field'); el.closest('.c-row')?.classList.remove('focused-row'); }
  });

  if(dAcc) dAcc.style.display = effectiveMode === 'acc' ? 'flex' : 'none';
  if(dToAcc) dToAcc.style.display = effectiveMode === 'toAcc' ? 'flex' : 'none';
  if(dCat) dCat.style.display = effectiveMode === 'cat' ? 'flex' : 'none';
  if(dCalc) dCalc.style.display = effectiveMode === 'calc' ? 'flex' : 'none';

  if(effectiveMode === 'acc' && tAcc){ tAcc.classList.add('focused-field'); tAcc.closest('.c-row')?.classList.add('focused-row'); }
  if(effectiveMode === 'toAcc' && tToAcc){ tToAcc.classList.add('focused-field'); tToAcc.closest('.c-row')?.classList.add('focused-row'); }
  if(effectiveMode === 'cat' && tCat){ tCat.classList.add('focused-field'); tCat.closest('.c-row')?.classList.add('focused-row'); }
}

function updateQmEditActionButtons(){
  const hasEdit = !!qmState.editId;
  const btnCopy = document.getElementById('qmBtnCopyExisting');
  const btnDel = document.getElementById('qmBtnDeleteExisting');
  // V15.3.131: الأيقونتين في شاشة التعديل بس — الإضافة فيها Save لوحده
  if(btnCopy) btnCopy.style.display = hasEdit ? 'inline-flex' : 'none';
  if(btnDel) btnDel.style.display = hasEdit ? 'inline-flex' : 'none';
}


function swapQuickTransferAccounts(){
  if(!qmState.accountId && !qmState.toAccountId) return;
  const tmp = qmState.accountId;
  qmState.accountId = qmState.toAccountId;
  qmState.toAccountId = tmp;
  renderQuickPickers();
  toast('تم عكس اتجاه التحويل ⇅');
}

function openQuickAddModal(defaultType){
  const tree = defaultType === 'income' ? state.categoryTree.income : state.categoryTree.expense;
  const firstMain = Object.keys(tree)[0] || 'أخرى';
  qmState = {
    type: defaultType || 'expense',
    accountId: '',
    toAccountId: '',
    category: '',
    subCategory: '',
    isCard: false,
    cardMode: 'swipe',
    editId: null,
    editKind: 'tx',
    dock: 'acc',
    recurringMonthly: false,
    accListGroup: 'accounts'
  };
  document.getElementById('qmHeaderTitle').textContent = 'إضافة معاملة';
  qmState.calcExpr = '';
  setv('qmDate', today());
  syncQmDateDisplay();
  setQmTime(nowHM());syncQmDateDisplay();
  setv('qmAmount', '');
  setv('qmFee', '');
  setv('qmNote', '');
  setv('qmDesc', '');
  
  updateQmEditActionButtons();
  syncQmRecurringUI();
  setQuickTxType(qmState.type);
  renderQuickPickers();
  setQmDockMode('acc');
  document.getElementById('quickModal').classList.add('show');
  setTimeout(autoResizeQmDesc, 35);
}

function showLinkedPaymentInfo(t, importedOnly){
  const isEn = (state.prefs && state.prefs.lang) === 'en';
  const amtTxt = (typeof fmt === 'function') ? fmt(Math.abs(Number(t.amount)||0)) : String(t.amount||0);
  const curTxt = String(t.currency || 'EGP').toUpperCase();
  const accName = (typeof resolveAccountDisplayLabel === 'function') ? resolveAccountDisplayLabel(t, isEn) : '';
  let targetName = '';
  if(t.linkedCardOpId){
    const op = (state.cardOps||[]).find(o=>String(o.id)===String(t.linkedCardOpId));
    const card = op ? (state.cards||[]).find(c=>String(c.id)===String(op.cardId)) : null;
    targetName = (card && card.name) || String(t.title||'').trim();
  } else if(t.linkedCommitmentPaymentId){
    const pay = (state.commitmentPayments||[]).find(x=>String(x.id)===String(t.linkedCommitmentPaymentId));
    const com = pay ? (state.commitments||[]).find(c=>String(c.id)===String(pay.commitmentId)) : null;
    targetName = (com && com.title) || String(t.title||'').trim();
  } else {
    targetName = String(t.title||'').trim();
  }
  const row = (lbl, val) => `<div class="c-row"><label>${esc(lbl)}</label><b dir="ltr" style="font-weight:400">${esc(val)}</b></div>`;
  const body = `
    <div class="c-list">
      ${row(isEn?'Amount':'المبلغ', amtTxt + ' ' + curTxt)}
      ${accName ? row(isEn?'From account':'من حساب', accName) : ''}
      ${targetName ? row(isEn?'Card / commitment':'البطاقة / الالتزام', targetName) : ''}
      ${t.date ? row(isEn?'Date':'التاريخ', String(t.date) + (t.time?' '+String(t.time):'')) : ''}
    </div>
    <p class="hint" style="font-size:.76rem;margin:10px 2px 12px">
      ${importedOnly
        ? (isEn
            ? 'This card payment came from the Money Manager import. It is not tied to any schedule, so it is shown as a transfer from the account to the card.'
            : 'دي حركة سداد جاية من استيراد Money Manager. مفيش جدول مربوط بيها، فهي بتتعرض كتحويل من الحساب إلى البطاقة.')
        : (isEn
            ? 'This is an installment payment tied to the card or commitment schedule. The amount and date are locked here so the balance stays in sync with the schedule.'
            : 'دي حركة سداد مرتبطة بجدول الأقساط. المبلغ والتاريخ مقفولين من هنا عشان رصيد البطاقة أو الالتزام يفضل مظبوط مع الجدول.')}
    </p>
    <div class="actions" style="margin-top:2px">
      ${importedOnly ? '' : `<button type="button" style="background:var(--red);color:#fff;border:0" onclick="askDeleteLinkedPayment('${escJs(t.id)}')">${isEn?'Cancel and delete this payment':'إلغاء السداد وحذفه'}</button>`}
      <button type="button" class="secondary" onclick="closeAppDialog()">${isEn?'Close':'إغلاق'}</button>
    </div>`;
  const _title = importedOnly ? (isEn?'Card payment':'حركة سداد بطاقة') : (isEn?'Installment payment':'حركة سداد مرتبطة بجدول');
  showAppCustomForm(_title, body, null, true);
}

function askDeleteLinkedPayment(txId){
  const isEn = (state.prefs && state.prefs.lang) === 'en';
  closeAppDialog();
  setTimeout(()=>{
    showAppConfirm(
      isEn?'Cancel this payment?':'إلغاء السداد وحذفه؟',
      isEn
        ? 'The payment entry will be cancelled and deleted, and the card or commitment balance will be restored automatically.'
        : 'حركة السداد هتتلغي وتتحذف، ورصيد البطاقة أو الالتزام هيرجع تلقائياً.',
      () => { cancelAndDeleteLinkedPaymentTx(txId); },
      true
    );
  }, 80);
}

function openEditQuickTx(id){
  const t = state.transactions.find(x=>String(x.id)===String(id));
  if(!t) return;
  const _hasPayRecord = !!t.linkedCardPaymentRecordId && (state.cardPayments||[]).some(p=>String(p.id)===String(t.linkedCardPaymentRecordId));
  if(t.linkedCardOpId||t.linkedCommitmentPaymentId||_hasPayRecord||t.source==='commitment-payment'){
    showLinkedPaymentInfo(t);
    return;
  }
  if(String(t.type||'')==='credit_payment' || String(t.source||'')==='card-payment'){
    showLinkedPaymentInfo(t, true);
    return;
  }
  const isCardTx = isCardPurchaseTx(t);
  let cardId = '';
  let cardMode = 'swipe';
  if(isCardTx){
    const opId = String(t.source||'').replace('card-purchase:','');
    const op = state.cardOps.find(o=>o.id===opId);
    if(op){
      cardId = op.cardId;
      cardMode = op.type || 'swipe';
      if(op.months) syncQmCardMonthsPills(op.months);
    }
  }
  qmState = {
    type: t.type === 'income' ? 'income' : 'expense',
    accountId: isCardTx ? (cardId || state.cards[0]?.id || '') : (t.accountId || ''),
    toAccountId: '',
    category: t.category || 'أخرى',
    subCategory: t.subCategory || '',
    isCard: isCardTx,
    cardMode: cardMode,
    editId: t.id,
    editKind: 'tx',
    dock: ''
  };
  document.getElementById('qmHeaderTitle').textContent = 'تعديل معاملة';
  qmState.calcExpr = String(t.amount || '');
  setv('qmDate', t.date || today());
  syncQmDateDisplay();
  setQmTime(t.time || '');
  setv('qmAmount', t.amount || '');
  setv('qmFee', '');
  setv('qmNote', String(t.title||'').replace(/^شراء بالبطاقة\s*-\s*/,''));
  setv('qmDesc', t.description || '');
  updateQmEditActionButtons();
  syncQmRecurringUI();
  setQuickTxType(qmState.type);
  renderQuickPickers();
  setQmDockMode('');
  document.getElementById('quickModal').classList.add('show');
  setTimeout(autoResizeQmDesc, 35);
  setTimeout(autoResizeQmDesc, 35);
}

function findLinkedTransferFeeTransaction(ledger){
  if(!ledger)return null;
  return (state.transactions||[]).find(t=>String(t.id)===String(ledger.feeTransactionId||'')||String(t.linkedTransferLedgerId||'')===String(ledger.id))||null;
}
function saveLinkedTransferFeeTransaction(ledger,amount,date,accountId,currency,note,createdAt=Date.now()){
  const _feeTime=ledger&&ledger.time||'';
  if(!ledger)return null;
  const value=Math.max(0,Number(amount)||0);
  let tx=findLinkedTransferFeeTransaction(ledger);
  if(value<=0){
    if(tx&&!tx.deletedAt){tx.deletedAt=new Date().toISOString();tx.deletedReason='transfer-fee-removed';}
    ledger.feeTransactionId=tx?.id||null;
    return tx;
  }
  syncCategoryTrees();
  if(!state.categoryTree.expense['رسوم'])state.categoryTree.expense['رسوم']=['رسوم تحويل'];
  if(!state.categories.includes('رسوم'))state.categories.push('رسوم');
  const isNew=!tx;
  if(!tx)tx={id:uid('tx-fee')};
  Object.assign(tx,{
    type:'expense',category:'رسوم',subCategory:'رسوم تحويل',
    title:note?('رسوم تحويل - '+note):'رسوم تحويل',description:'',amount:value,date,time:_feeTime,
    accountId,source:'transfer-fee',linkedTransferLedgerId:String(ledger.id),
    ...quickCurrencySnapshot(value,currency,date),createdAt:isNew?createdAt:(tx.createdAt||createdAt)
  });
  delete tx.deletedAt;delete tx.deletedReason;
  if(isNew)state.transactions.push(tx);
  ledger.feeTransactionId=tx.id;
  return tx;
}

function openEditLedgerModal(l){
  qmState = {
    type: 'transfer',
    accountId: l.from || '',
    toAccountId: l.to || '',
    category: '',
    subCategory: '',
    isCard: false,
    cardMode: 'swipe',
    editId: l.id,
    editKind: 'ledger',
    dock: ''
  };
  document.getElementById('qmHeaderTitle').textContent = 'تعديل معاملة';
  qmState.calcExpr = String(l.amount || '');
  setv('qmDate', l.date || today());
  syncQmDateDisplay();
  setQmTime(l.time || '');
  setv('qmAmount', l.amount || '');
  const existingFee=findLinkedTransferFeeTransaction(l);
  setv('qmFee', existingFee&&!existingFee.deletedAt?existingFee.amount:(l.fee||''));
  setv('qmNote', (l.note && l.note !== 'تحويل بين الحسابات') ? l.note : '');
  setv('qmDesc', l.description || '');
  autoResizeQmDesc();
  updateQmEditActionButtons();
  setQuickTxType('transfer');

  renderQuickPickers();
  setQmDockMode('');
  document.getElementById('quickModal').classList.add('show');
  setTimeout(autoResizeQmDesc, 35);
  setTimeout(autoResizeQmDesc, 35);
}

function closeQuickModal(){
  closeQmMonthsMenu();
  document.getElementById('quickModal').classList.remove('show');
}

/* V15.3.132: تثبيت ارتفاع صفوف شاشة الإدخال — أي صف ميتقلصش لما الكيبورد يفتح مهما كانت الشاشة صغيرة */
function pinQmRowHeights(){
  const qm = document.getElementById('quickModal');
  if(qm && qm.classList.contains('qm-kb-open')) return; /* لو الكيبورد مفتوح من الأول منثبتش ارتفاع مصغّر */
  const rows = [...document.querySelectorAll('#quickModal .qm-form-scroll .c-row, #quickModal .qm-scroll-area > .c-row')]
    .filter(r=>!r.classList.contains('qm-desc-expand-row')); /* صف الوصف بيكبر مع الكتابة */
  /* V15.3.136: كل الصفوف بتاخد أكبر ارتفاع فيهم — مفيش صف أقصر من التاني */
  let maxH = 0;
  rows.forEach(r=>{ const h = Math.round(r.getBoundingClientRect().height); if(h > maxH) maxH = h; });
  if(maxH <= 0) return;
  rows.forEach(r=>{
    const px = maxH + 'px';
    r.style.setProperty('height', px, 'important');
    r.style.setProperty('min-height', px, 'important');
    r.style.setProperty('max-height', px, 'important');
    r.style.setProperty('flex', '0 0 ' + px, 'important');
    r.dataset.qmPinned = '1';
  });
}

/* V15.3.128: شاشة التعديل — Save أحمر على اليمين وأيقونتين رماديين صغيرين (نسخ وحذف) على الشمال */
function syncQmEditActionBar(){
  const isEdit=!!qmState.editId;
  const modal=document.getElementById('quickModal');
  if(modal) modal.classList.toggle('is-edit', isEdit);
  const iconCopy='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h8"/></svg>';
  const iconDel='<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16"/><path d="M9 7V5h6v2"/><path d="M6 7l1 13h10l1-13"/><path d="M10 11v6M14 11v6"/></svg>';
  const copyBtn=document.getElementById('qmBtnCopyExisting');
  const delBtn=document.getElementById('qmBtnDeleteExisting');
  if(copyBtn){
    copyBtn.innerHTML = iconCopy;
    copyBtn.title = 'نسخ';
    copyBtn.setAttribute('aria-label','نسخ');
  }
  if(delBtn){
    delBtn.innerHTML = iconDel;
    delBtn.title = 'حذف';
    delBtn.setAttribute('aria-label','حذف');
  }
}
function setQuickTxType(t){
  qmState.type = t;
  document.getElementById('qmTabInc').classList.toggle('active', t==='income');
  document.getElementById('qmTabExp').classList.toggle('active', t==='expense');
  document.getElementById('qmTabTrn').classList.toggle('active', t==='transfer');

  const isTrn = (t === 'transfer');
  document.getElementById('qmAccRow')?.classList.toggle('is-transfer-from', isTrn);
  document.getElementById('qmToAccRow').style.display = isTrn ? 'flex' : 'none';
  document.getElementById('qmSwapAccRow').style.display = isTrn ? 'flex' : 'none';
  document.getElementById('qmCatRow').style.display = isTrn ? 'none' : 'grid';
  const _mzForm = document.documentElement.dataset.theme === 'mizan';
  const _enForm = (state.prefs && state.prefs.lang) === 'en';
  document.getElementById('qmAccLabelTitle').textContent = isTrn ? (_mzForm ? (_enForm?'From':'من') : 'من حساب') : 'الحساب';
  const _toLbl = document.querySelector('#qmToAccRow label');
  if(_toLbl) _toLbl.textContent = _mzForm ? (_enForm?'To':'إلى') : 'إلى حساب';

  const feeInp = document.getElementById('qmFee');
  if(feeInp) feeInp.style.display = isTrn ? 'block' : 'none';
  if(!isTrn) setv('qmFee', '');

  if(t !== 'expense'){
    qmState.isCard = false;
    const cmw = document.getElementById('qmCardModeWrap');
    if(cmw) cmw.style.display = 'none';
    closeQmMonthsMenu();
  }
  if(!isTrn){
    const tree = getActiveCatTree();
    if(qmState.category && !tree[qmState.category]){
      qmState.category = qmState.editId ? (Object.keys(tree)[0] || 'أخرى') : '';
      qmState.subCategory = '';
    }
  }
  syncQmRecurringUI();
  // V15.3.127: وضع التعديل بيتميز عن وضع الإضافة (زرار Save أخضر في التعديل وأحمر في الإضافة)
  syncQmEditActionBar();
  renderQuickPickers();
  setQmDockMode(qmState.editId ? '' : 'acc');
  // V15.3.132: تثبيت ارتفاعات الصفوف بعد ما الشيت يفتح
  requestAnimationFrame(()=>setTimeout(pinQmRowHeights, 220));
}

function closeQmMonthsMenu(){
  const menu = document.getElementById('qmCardMonthsMenu');
  if(menu) menu.classList.remove('open');
}
function selectQmCardMonth(mVal){
  syncQmCardMonthsPills(mVal);
  if(qmState.isCard && qmState.type === 'expense'){
    setQmCardMode('installment');
    const descEl = document.getElementById('qmDesc');
    if(descEl){
      const instLine = `تم تقسيط هذه المعاملة على ${mVal} شهور`;
      const cur = String(descEl.value || '').replace(/تم تقسيط هذه المعاملة على \d+ شهور\n?/g, '').trim();
      descEl.value = cur ? (instLine + '\n' + cur) : instLine;
      autoResizeQmDesc();
    }
  }
  closeQmMonthsMenu();
}
function syncQmCardMonthsPills(mVal){
  const target = String(mVal || 12);
  setv('qmCardMonths', target);
  document.querySelectorAll('#qmCardMonthsMenu .imm-opt').forEach(b=>{
    b.classList.toggle('active', String(b.dataset.m) === target);
  });
}
function toggleQmCardInstallment(ev){
  if(ev) ev.stopPropagation();
  if(!qmState.isCard || qmState.type !== 'expense') return;
  const menu = document.getElementById('qmCardMonthsMenu');
  if(qmState.cardMode === 'installment'){
    if(menu && menu.classList.contains('open')){
      closeQmMonthsMenu();
    } else {
      setQmCardMode('swipe');
      closeQmMonthsMenu();
      const descEl = document.getElementById('qmDesc');
      if(descEl){
        descEl.value = String(descEl.value || '').replace(/تم تقسيط هذه المعاملة على \d+ شهور\n?/g, '').trim();
        autoResizeQmDesc();
      }
    }
  } else {
    setQmCardMode('installment');
    if(menu) menu.classList.add('open');
  }
}
function setQmCardMode(mode){
  qmState.cardMode = (mode === 'installment') ? 'installment' : 'swipe';
  const wrap = document.getElementById('qmCardModeWrap');
  const btn = document.getElementById('qmCardModeRow');
  const isCardExp = !!(qmState.isCard && qmState.type === 'expense');
  const isInst = isCardExp && qmState.cardMode === 'installment';
  if(wrap){
    wrap.style.display = isCardExp ? 'inline-block' : 'none';
  }
  if(btn){
    btn.classList.toggle('active', isInst);
  }
  if(!isCardExp) closeQmMonthsMenu();
}

function updateQmCatLabel(){
  // V15.3.132: صف القسم في شاشة الإضافة يبقى فاضي خالص من غير أي نص
  const label = qmState.subCategory ? `${qmState.category} / ${qmState.subCategory}` : (qmState.category || '');
  const el = document.getElementById('qmCatSelectedText');
  el.textContent = label;
  el.title = label;
  el.classList.toggle('qm-placeholder', !qmState.category);
}

function getQuickSelectedCurrency(){return 'EGP';}

function updateQuickCurrencyLabel(){
  const el=document.getElementById('qmCurrencyLabel');
  if(el)el.textContent=getQuickSelectedCurrency();
}
function quickCurrencySnapshot(amount,currency,date){
  if(typeof transactionCurrencySnapshot==='function')return transactionCurrencySnapshot(amount,currency,date);
  return {currency:String(currency||'EGP').toUpperCase()};
}
function updateQuickTransferPreview(){const el=document.getElementById('qmTransferPreview');if(el)el.style.display='none';}

function qmEntityById(id){
  return (state.accounts||[]).find(a=>String(a.id)===String(id)) || (state.cards||[]).find(c=>String(c.id)===String(id)) || null;
}
function renderQuickPickers(){
  /* V15.3.145: المخفي من المحفظة لا يظهر في شاشة الإضافة (الويشات وبينانس كانا يظهران رغم إخفائهما) */
  let accItems = state.accounts.filter(a=>!a.hidden).map(a=>({id:a.id, name:a.name, isCard:false}));
  // V15.3.125: البطاقات بتظهر في Expense و Income و Transfer
  if(qmState.type === 'expense' || qmState.type === 'income' || qmState.type === 'transfer'){
    state.cards.filter(c=>!c.hidden).forEach(c=>accItems.push({id:c.id, name:c.name, isCard:true}));
  }
  /* V15.3.145: عند تعديل معاملة على حساب مخفي، يظهر الحساب نفسه فقط كمحدد حالي (لا يختفي فجأة)، دون إظهار باقي المخفي */
  if(qmState.accountId && !accItems.some(x=>String(x.id)===String(qmState.accountId))){
    const _hAcc = state.accounts.find(a=>String(a.id)===String(qmState.accountId));
    const _hCard = !_hAcc && state.cards.find(c=>String(c.id)===String(qmState.accountId));
    if(_hAcc) accItems.push({id:_hAcc.id, name:_hAcc.name, isCard:false});
    else if(_hCard) accItems.push({id:_hCard.id, name:_hCard.name, isCard:true});
  }
  // V15.3.128: مفيش اختيار تلقائي للحساب في شاشة الإضافة — يفضل فاضي لحد ما هو يختار
  const selAcc = qmState.accountId
    ? accItems.find(x=>x.id===qmState.accountId)
    : (qmState.editId ? accItems[0] : null);
  const accTextEl = document.getElementById('qmAccSelectedText');
  if(selAcc){
    qmState.accountId = selAcc.id;
    qmState.isCard = (qmState.type === 'expense' || qmState.type === 'income') && !!selAcc.isCard;
    accTextEl.textContent = selAcc.name;
    accTextEl.classList.remove('qm-placeholder');
    setQmCardMode(qmState.cardMode);
  } else {
    // V15.3.133: صف الحساب فاضي خالص من غير أي نص لحد ما يختار
    accTextEl.textContent = '';
    accTextEl.classList.add('qm-placeholder');
  }
  updateQuickCurrencyLabel();
  updateQuickTransferPreview();
  const viewMode = getQmAccViewMode();
  const vBtn = document.getElementById('qmAccViewToggleBtn');
  if(vBtn) vBtn.innerHTML = viewMode === 'list'
    ? '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7"/><rect x="14" y="3" width="7" height="7"/><rect x="14" y="14" width="7" height="7"/><rect x="3" y="14" width="7" height="7"/></svg>'
    : '<svg viewBox="0 0 24 24" width="15" height="15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"/><line x1="8" y1="12" x2="21" y2="12"/><line x1="8" y1="18" x2="21" y2="18"/><line x1="3" y1="6" x2="3.01" y2="6"/><line x1="3" y1="12" x2="3.01" y2="12"/><line x1="3" y1="18" x2="3.01" y2="18"/></svg>';
  const gridEl = document.getElementById('qmAccGrid');
  const splitEl = document.getElementById('qmAccListSplit');
  const accOnly = accItems.filter(x => !x.isCard);
  const cardOnly = accItems.filter(x => x.isCard);
  const renderBtn = a => `<button type="button" class="qg-item ${a.id===qmState.accountId?'selected':''}"
      onpointerdown="startQuickAccLongPress(event, '${escJs(a.id)}', ${a.isCard})"
      onpointerup="cancelQuickAccLongPress()"
      onpointermove="moveQuickAccLongPress(event)"
      onpointercancel="cancelQuickAccLongPress()"
      oncontextmenu="event.preventDefault()"
      onclick="if(_qmLongPressFired){_qmLongPressFired=false;return;}selectQuickAcc('${escJs(a.id)}', ${a.isCard})">${esc(a.name)}</button>`;

  if(viewMode === 'list' && splitEl){
    if(gridEl) gridEl.style.display = 'none';
    splitEl.style.display = 'grid';
    if(!cardOnly.length) qmState.accListGroup = 'accounts';
    const curGrp = (qmState.accListGroup === 'cards' && cardOnly.length) ? 'cards' : 'accounts';
    const grpEl = document.getElementById('qmAccListGroups');
    const itmEl = document.getElementById('qmAccListItems');
    if(grpEl){
      grpEl.innerHTML = `<button type="button" class="mm-cat-item ${curGrp==='accounts'?'active':''}" onclick="selectQmAccListGroup('accounts')"><span>الحسابات</span><small style="opacity:.7">${accOnly.length}</small></button>` +
        (cardOnly.length ? `<button type="button" class="mm-cat-item ${curGrp==='cards'?'active':''}" onclick="selectQmAccListGroup('cards')"><span>البطاقات</span><small style="opacity:.7">${cardOnly.length}</small></button>` : '');
    }
    if(itmEl){
      const activeArr = curGrp === 'cards' ? cardOnly : accOnly;
      itmEl.innerHTML = activeArr.length ? activeArr.map(a => `<button type="button" class="mm-cat-item ${a.id===qmState.accountId?'active':''}"
        onpointerdown="startQuickAccLongPress(event, '${escJs(a.id)}', ${a.isCard})"
        onpointerup="cancelQuickAccLongPress()"
        onpointermove="moveQuickAccLongPress(event)"
        onpointercancel="cancelQuickAccLongPress()"
        oncontextmenu="event.preventDefault()"
        onclick="if(_qmLongPressFired){_qmLongPressFired=false;return;}selectQuickAcc('${escJs(a.id)}', ${a.isCard})"><span>${esc(a.name)}</span></button>`).join('')
        : '<div class="empty" style="padding:14px 6px;font-size:.7rem">لا توجد عناصر</div>';
    }
  } else {
    if(splitEl) splitEl.style.display = 'none';
    if(gridEl){
      gridEl.style.display = 'block';
      let gHtml = '';
      if(accOnly.length){
        gHtml += `<div class="qm-acc-group-lbl">الحسابات</div><div class="quick-grid qm-sub-grid">${accOnly.map(renderBtn).join('')}</div>`;
      }
      if(cardOnly.length){
        gHtml += `<div class="qm-acc-group-lbl cards">البطاقات</div><div class="quick-grid qm-sub-grid">${cardOnly.map(renderBtn).join('')}</div>`;
      }
      gridEl.innerHTML = gHtml || '<div class="empty">لا توجد حسابات</div>';
    }
  }

  /* V15.3.145: قائمة To تستثني المخفي هي الأخرى */
  const toItems = [
    ...state.accounts.filter(a=>!a.hidden).map(a=>({id:a.id, name:a.name, isCard:false})),
    ...state.cards.filter(c=>!c.hidden).map(c=>({id:c.id, name:c.name, isCard:true}))
  ];
  /* V15.3.145: عند تعديل تحويل إلى حساب مخفي، يظهر الحساب نفسه فقط كمحدد حالي */
  if(qmState.toAccountId && !toItems.some(x=>String(x.id)===String(qmState.toAccountId))){
    const _tAcc = state.accounts.find(a=>String(a.id)===String(qmState.toAccountId));
    const _tCard = !_tAcc && state.cards.find(c=>String(c.id)===String(qmState.toAccountId));
    if(_tAcc) toItems.push({id:_tAcc.id, name:_tAcc.name, isCard:false});
    else if(_tCard) toItems.push({id:_tCard.id, name:_tCard.name, isCard:true});
  }
  // V15.3.133: صف To فاضي بردو لحد ما يختار (مفيش اختيار تلقائي في شاشة الإضافة)
  const toTextEl = document.getElementById('qmToAccSelectedText');
  const toAcc = qmState.toAccountId
    ? toItems.find(a=>String(a.id)===String(qmState.toAccountId))
    : (qmState.editId ? (toItems.find(a=>String(a.id)!==String(qmState.accountId)) || toItems[0]) : null);
  if(toAcc){
    qmState.toAccountId = toAcc.id;
    toTextEl.textContent = toAcc.name;
  } else {
    toTextEl.textContent = '';
  }
  const toBtn = a => `
    <button type="button" class="qg-item ${a.id===qmState.toAccountId?'selected':''}"
      onpointerdown="startQuickAccLongPress(event, '${escJs(a.id)}', ${a.isCard})"
      onpointerup="cancelQuickAccLongPress()"
      onpointermove="moveQuickAccLongPress(event)"
      onpointercancel="cancelQuickAccLongPress()"
      oncontextmenu="event.preventDefault()"
      onclick="if(_qmLongPressFired){_qmLongPressFired=false;return;}selectQuickToAcc('${escJs(a.id)}')">${esc(a.name)}</button>`;
  const toAccOnly = toItems.filter(x=>!x.isCard);
  const toCardOnly = toItems.filter(x=>x.isCard);
  document.getElementById('qmToAccGrid').innerHTML =
    (toAccOnly.length ? `<div class="qm-acc-group-lbl">الحسابات</div><div class="quick-grid qm-sub-grid">${toAccOnly.map(toBtn).join('')}</div>` : '') +
    (toCardOnly.length ? `<div class="qm-acc-group-lbl cards">البطاقات</div><div class="quick-grid qm-sub-grid">${toCardOnly.map(toBtn).join('')}</div>` : '');

  const tree = getActiveCatTree();
  const mainCats = Object.keys(tree);
  if(!mainCats.length){
    qmState.category = '';
    qmState.subCategory = '';
    document.getElementById('qmCatSelectedText').textContent = 'لا توجد أقسام';
  } else {
    // V15.3.128: القسم فاضي في شاشة الإضافة لحد ما هو يختار
    if(!qmState.category || !tree[qmState.category]){
      if(qmState.editId) qmState.category = mainCats[0];
      qmState.subCategory = '';
    }
    updateQmCatLabel();
  }

  const mainColEl = document.getElementById('qmMainCatList');
  const subColEl = document.getElementById('qmSubCatList');
  if(mainColEl && subColEl){
    if(!mainCats.length){
      mainColEl.innerHTML = '<div class="empty" style="padding:14px 4px;font-size:.68rem">اضغط «＋ رئيسي» للإضافة</div>';
      subColEl.innerHTML = '<div class="empty" style="padding:14px 4px;font-size:.68rem">—</div>';
    } else {
      mainColEl.innerHTML = mainCats.map(mc=>{
        const subsCount = (tree[mc]||[]).length;
        return `<button type="button" class="mm-cat-item ${mc===qmState.category?'active':''}" onclick="selectQuickMainCat('${escJs(mc)}')">
          <span>${esc(mc)}</span>
          ${subsCount ? `<small style="opacity:.7">›</small>` : ''}
        </button>`;
      }).join('');

      const subs = tree[qmState.category] || [];
      if(!qmState.category){
        subColEl.innerHTML = '<div class="empty" style="padding:14px 6px;font-size:.68rem">اختر القسم الرئيسي</div>';
      } else if(!subs.length){
        subColEl.innerHTML = '<div class="empty" style="padding:14px 6px;font-size:.68rem">بدون أقسام فرعية</div>';
      } else {
        subColEl.innerHTML = subs.map(sc=>`
          <button type="button" class="mm-cat-item ${sc===qmState.subCategory?'active':''}" onclick="selectQuickSubCat('${escJs(sc)}')"><span>${esc(sc)}</span></button>
        `).join('');
      }
    }
  }
  syncQmSaveVisibility();
}

function selectQuickAcc(id, isCard){
  qmState.accountId = id;
  qmState.isCard = !!isCard;
  renderQuickPickers();
  if(qmState.type === 'transfer'){
    setQmDockMode('toAcc');
  } else {
    setQmDockMode('cat');
  }
}
function selectQuickToAcc(id){
  qmState.toAccountId = id;
  renderQuickPickers();
  setQmDockMode('calc','qmAmount');
}
function selectQuickMainCat(mc){
  qmState.category = mc;
  qmState.subCategory = '';
  renderQuickPickers();
  const subs = getActiveCatTree()[mc] || [];
  if(!subs.length){
    setQmDockMode('calc','qmAmount');
  }
}
function selectQuickSubCat(sc){
  qmState.subCategory = (qmState.subCategory === sc) ? '' : sc;
  renderQuickPickers();
  setQmDockMode('calc','qmAmount');
}


/* V15.3.125: تنفيذ حركة البطاقة في التحويل — سحب = مستحق يزيد، سداد = مستحق يقل */
function applyCardMovementForTransfer(fromCard,toCard,amount,receivedAmount,cleanFee,date,note){
  const cardOpsAdded=[]; const cardCredits=[]; let feeFolded=false;
  if(!fromCard && !toCard) return {ok:true, cardOpsAdded, cardCredits, feeFolded:false};
  if(toCard){
    const credit=applyCardCredit(toCard.id, receivedAmount);
    cardCredits.push({cardId:toCard.id, parts:credit.parts});
  }
  if(fromCard){
    const total=round2(amount + cleanFee);
    const op=addCardDebtOp(fromCard.id, total, date, note?('سحب من البطاقة - '+note):'سحب من البطاقة');
    if(!op){
      cardCredits.forEach(c=>revertCardCredit(c.parts));
      return {ok:false, message:'تعذر تسجيل الحركة على البطاقة'};
    }
    cardOpsAdded.push(op.id);
    if(cleanFee>0) feeFolded=true;
  }
  return {ok:true, cardOpsAdded, cardCredits, feeFolded};
}
function saveQuickModal(){
  if(qmState.dock === 'calc' && qmState.calcExpr && /[+\-×÷]/.test(String(qmState.calcExpr).slice(1))){ return toast('اضغط = لحساب الناتج وإدراجه في المبلغ أولاً'); }
  const amount = num('qmAmount');
  const fee = num('qmFee');
  const date = val('qmDate') || today();
  const qmTimeVal = (/^\d{2}:\d{2}/.test(val('qmTime')||'') ? val('qmTime').slice(0,5) : '');
  const note = val('qmNote').trim();
  const description = val('qmDesc').trim();
  const nowTs = Date.now();
  if(amount <= 0) return toast('أدخل المبلغ بشكل صحيح');
  // V15.3.128: في شاشة الإضافة لازم يختار الحساب والقسم بنفسه
  if(!qmState.editId && (qmState.type === 'expense' || qmState.type === 'income')){
    if(!qmState.accountId) return toast('اختر الحساب أولاً');
    if(!qmState.category) return toast('اختر القسم أولاً');
  }

  if(qmState.type === 'transfer'){
    if(!qmState.accountId || !qmState.toAccountId || qmState.accountId === qmState.toAccountId){
      return toast('اختر حسابين مختلفين للتحويل');
    }
    let transferValidation;
    try{transferValidation=validateTransferCurrencies(qmState.accountId,qmState.toAccountId,date);}
    catch(err){return toast(err.message);}
    const transferFromCurrency=transferValidation.fromCurrency;
    const transferToCurrency=transferValidation.toCurrency;
    const transferFromRate=transferValidation.fromRate;
    const transferToRate=transferValidation.toRate;
    const receivedAmount=convertCurrencyAmount(amount,transferFromCurrency,transferToCurrency,date,transferFromRate,transferToRate);
    const cleanFee = Math.max(0, fee);
    const fromCard = (state.cards||[]).find(c=>String(c.id)===String(qmState.accountId)) || null;
    const toCard = (state.cards||[]).find(c=>String(c.id)===String(qmState.toAccountId)) || null;
    // V15.3.125: الطرف اللي بطاقة بيتعدل رصيدها بنفس منطق «إضافة رصيد» في شاشة البطاقة.
    // من بطاقة = مستحق يزيد (سحب)، إلى بطاقة = مستحق يقل (سداد). الرسوم تتضاف على البطاقة لو هي المصدر.
    if(qmState.editId && qmState.editKind === 'ledger'){
      const l = state.ledger.find(x=>String(x.id)===String(qmState.editId));
      if(!l)return toast('التحويل المراد تعديله لم يعد موجوداً');
      const oldOps=(l.cardOpsAdded||[]).map(id=>(state.cardOps||[]).find(o=>String(o.id)===String(id))).filter(Boolean).map(o=>JSON.parse(JSON.stringify(o)));
      const oldCredits=JSON.parse(JSON.stringify(l.cardCredits||[]));
      revertCardMovement(l);
      {
        l.from = qmState.accountId;
        l.to = qmState.toAccountId;
        l.amount = amount; // legacy-compatible source-side amount
        l.fromAmount = amount;
        l.toAmount = receivedAmount;
        l.fee = 0;
        l.currency = transferFromCurrency;
        l.fromCurrency = transferFromCurrency;
        l.toCurrency = transferToCurrency;
        l.fromExchangeRateAtCreation = transferFromRate;
        l.toExchangeRateAtCreation = transferToRate;
        l.exchangeRateAtCreation = transferFromRate;
        l.note = note;
        l.description = description;
        l.date = date;
        l.time = qmTimeVal;
      }
      let editFeeFolded=false;
      const editMove=applyCardMovementForTransfer(fromCard,toCard,amount,receivedAmount,cleanFee,date,note);
      if(!editMove.ok){
        // رجّع الحركة القديمة زي ما كانت
        if(oldOps.length) state.cardOps.push(...oldOps);
        oldCredits.forEach(c=>reapplyCardCredit(c.parts));
        l.cardOpsAdded=oldOps.map(o=>o.id);
        l.cardCredits=oldCredits;
        persist(); return toast(editMove.message);
      }
      l.cardOpsAdded=editMove.cardOpsAdded;
      l.cardCredits=editMove.cardCredits;
      editFeeFolded=editMove.feeFolded;
      l.fee=editFeeFolded?cleanFee:0;
      saveLinkedTransferFeeTransaction(l,editFeeFolded?0:cleanFee,date,qmState.accountId,transferFromCurrency,note,nowTs+1);
      persist(); refreshSecondaryFeeds(); closeQuickModal(); toast('تم تعديل التحويل ✓');
      return;
    }
    const newLedger={
      id: uid('ledger'),
      type: 'transfer',
      feeTransactionId:null,
      from: qmState.accountId,
      to: qmState.toAccountId,
      amount, // legacy-compatible source-side amount
      fromAmount:amount,
      toAmount:receivedAmount,
      fee: 0,
      currency:transferFromCurrency,
      fromCurrency:transferFromCurrency,
      toCurrency:transferToCurrency,
      fromExchangeRateAtCreation:transferFromRate,
      toExchangeRateAtCreation:transferToRate,
      exchangeRateAtCreation:transferFromRate,
      note: note,
      description,
      date,
      time: qmTimeVal,
      createdAt: nowTs
    };
    const move=applyCardMovementForTransfer(fromCard,toCard,amount,receivedAmount,cleanFee,date,note);
    if(!move.ok) return toast(move.message);
    newLedger.cardOpsAdded=move.cardOpsAdded;
    newLedger.cardCredits=move.cardCredits;
    if(move.feeFolded) newLedger.fee=cleanFee;
    state.ledger.push(newLedger);
    if(cleanFee>0 && !move.feeFolded)saveLinkedTransferFeeTransaction(newLedger,cleanFee,date,qmState.accountId,transferFromCurrency,note,nowTs+1);
    persist(); refreshSecondaryFeeds(); closeQuickModal(); toast(cleanFee > 0 ? 'تم تسجيل التحويل والرسوم في معاملة مستقلة ✓' : 'تم تسجيل التحويل ✓');
    return;
  }

  const transactionCurrency=getQuickSelectedCurrency();
  let currencySnapshot;
  try{currencySnapshot=quickCurrencySnapshot(amount,transactionCurrency,date);}
  catch(err){return toast(err.message);}

  if(qmState.editId){
    const t = state.transactions.find(x=>String(x.id)===String(qmState.editId));
    if(t){
      const cardOp=isCardPurchaseTx(t)?state.cardOps.find(o=>String(o.id)===String(String(t.source||'').replace('card-purchase:',''))):null;
      if(cardOp&&typeof canEditCardOperationFinancials==='function'&&!canEditCardOperationFinancials(cardOp,amount,date))return toast('لا يمكن تعديل مبلغ أو تاريخ عملية بطاقة بعد تسجيل سداد عليها. ألغِ السداد المرتبط أولاً ثم عدّل العملية.');
      // V15.3.125: حركة على البطاقة (تحويل أو إضافة رصيد) — نرجع القديم ونطبق الجديد
      if((Array.isArray(t.cardCredits) && t.cardCredits.length) || (Array.isArray(t.cardOpsAdded) && t.cardOpsAdded.length)){
        const cId=(t.cardCredits&&t.cardCredits[0]&&t.cardCredits[0].cardId)||null;
        revertCardMovement(t);
        if(cId){
          const credit=applyCardCredit(cId, amount);
          t.cardCredits=[{cardId:cId, parts:credit.parts}];
        }
      }
      t.description = description;
      if(isCardPurchaseTx(t)){
        const opId = String(t.source||'').replace('card-purchase:','');
        const op = state.cardOps.find(o=>String(o.id)===String(opId));
        const financialTermsChanged=op&&cardOperationFinancialTermsChanged(op,amount,date);
        const title = note || qmState.subCategory || qmState.category || 'شراء بالبطاقة';
        t.category = qmState.category || 'مشتريات بطاقة';
        t.subCategory = qmState.subCategory || '';
        t.title = 'شراء بالبطاقة - ' + title;
        t.amount = amount;
        t.date = date;
        t.time = qmTimeVal;
        Object.assign(t,currencySnapshot);
        if(op){
          op.title = title;
          op.amount = amount;
          op.date = date;
          Object.assign(op,currencySnapshot);
          const card = state.cards.find(c=>c.id===op.cardId);
          if(card)op.dueDate=dueDateFor(card,date);
          if(op.type === 'installment' && card && financialTermsChanged){
            op.purchaseMonth=date.slice(0,7);
            if(typeof recalculateInstallmentOpWithTerms==='function')recalculateInstallmentOpWithTerms(op,card);
            else {
              const nums=computeCardInstallmentNumbers(card,amount,Number(op.months)||12);
              const built=buildInstallmentSchedulesForCard(card,date.slice(0,7),Number(op.months)||12,nums.base,nums.fee,nums.principalAndInterest);
              op.interest=nums.interest;op.adminFee=nums.fee;op.installment=nums.base;op.total=nums.total;op.feeMonth=built.feeYM;op.feeDue=nums.fee;op.schedules=built.schedules;
            }
            syncCardInstallmentsToCommitments();
          }
        }
      } else {
        t.type = qmState.type;
        t.category = qmState.category;
        t.subCategory = qmState.subCategory || '';
        t.title = note;
        t.amount = amount;
        t.date = date;
        t.time = qmTimeVal;
        t.accountId = qmState.accountId || null;
        Object.assign(t,currencySnapshot);
      }
    }
    persist(); refreshSecondaryFeeds(); closeQuickModal(); toast('تم تعديل الحركة ✓');
    return;
  }

  if(qmState.isCard && qmState.type === 'income'){
    // V15.3.125: Income على بطاقة = فلوس رجعت للبطاقة (استرداد) → المستحق يقل بنفس منطق «إضافة رصيد»
    const card = state.cards.find(c=>c.id===qmState.accountId);
    if(!card) return toast('اختر البطاقة');
    const title = note || qmState.subCategory || qmState.category || 'إضافة رصيد على البطاقة';
    const credit = applyCardCredit(card.id, amount);
    state.transactions.push({
      id: uid('tx'),
      type: 'income',
      title,
      description,
      category: qmState.category || 'استرداد',
      subCategory: qmState.subCategory || '',
      amount, date, time: qmTimeVal,
      accountId: card.id,
      accountLabel: card.name,
      source: 'card-refund',
      cardCredits: [{cardId: card.id, parts: credit.parts}],
      ...currencySnapshot,
      createdAt: nowTs
    });
    persist(); refreshSecondaryFeeds(); closeQuickModal(); toast('تم تسجيل الإضافة على البطاقة ✓');
    return;
  }

  if(qmState.isCard && qmState.type === 'expense'){
    const card = state.cards.find(c=>c.id===qmState.accountId);
    if(!card) return toast('اختر البطاقة');
    const title = note || qmState.subCategory || qmState.category || 'شراء بالبطاقة';
    const opType = qmState.cardMode;
    let op = {id:uid('op'), cardId:card.id, type:opType, title, amount, date, ...currencySnapshot, paid:0, dueDate:dueDateFor(card,date), createdAt:nowTs};
    if(opType === 'installment'){
      const months = num('qmCardMonths') || 12;
      const nums = computeCardInstallmentNumbers(card, amount, months);
      const purchaseYM = date.slice(0,7);
      const built = buildInstallmentSchedulesForCard(card, purchaseYM, months, nums.base, nums.fee, nums.principalAndInterest);
      op.purchaseMonth = purchaseYM; op.months = months; op.interest = nums.interest;
      op.adminFee = nums.fee; op.installment = nums.base; op.total = nums.total;
      op.feeMonth = built.feeYM; op.feeDue = nums.fee; op.feePaid = 0;
      op.schedules = built.schedules;
    }
    state.cardOps.push(op);
    const _rTotC = Number(qmState.recurringMonths||0);
    if(opType === 'installment' && Array.isArray(op.schedules) && op.schedules.length > 1){
      const dayPart = String(date||'').slice(8,10) || '01';
      op.schedules.forEach((sc, idx) => {
        const scDate = `${sc.month}-${dayPart}`;
        const instAmt = round2(Number(sc.amount) || Number(op.installment) || (amount / op.schedules.length));
        state.transactions.push({
          id: idx === 0 ? ('card-purchase-' + op.id) : ('card-purchase-' + op.id + '-m' + (idx + 1)),
          type: 'card_purchase',
          title: 'شراء بالبطاقة - ' + title,
          description,
          category: qmState.category || 'مشتريات بطاقة',
          subCategory: qmState.subCategory || '',
          amount: instAmt,
          date: scDate,
          time: qmTimeVal,
          ...currencySnapshot,
          accountId: null,
          accountLabel: card.name,
          source: 'card-purchase:' + op.id,
          installmentIndex: idx + 1,
          installmentTotal: op.schedules.length,
          createdAt: nowTs + idx
        });
      });
    } else {
      const cardTx = {id:'card-purchase-'+op.id, type:'card_purchase', title:'شراء بالبطاقة - '+title, description, category:qmState.category||'مشتريات بطاقة', subCategory:qmState.subCategory||'', amount, date, time:qmTimeVal, ...currencySnapshot, accountId:null, accountLabel:card.name, source:'card-purchase:'+op.id, recurringMonthly:!!qmState.recurringMonthly, repeatIndex:(qmState.recurringMonthly && _rTotC > 1)?1:undefined, repeatTotal:(qmState.recurringMonthly && _rTotC > 1)?_rTotC:undefined, createdAt:nowTs};
      state.transactions.push(cardTx);
      if(qmState.recurringMonthly) upsertRecurringMonthlyCommitment(cardTx);
    }
    if(opType === 'installment') syncCardInstallmentsToCommitments();
    persist(); refreshSecondaryFeeds(); closeQuickModal(); toast(opType==='installment'?'تم تسجيل التقسيط وإضافة أقساطه ✓':'تم تسجيل الشراء على البطاقة ✓');
    return;
  }

  const _repTot = (qmState.recurringMonthly && Number(qmState.recurringMonths||0) > 1) ? Number(qmState.recurringMonths) : 1;
  const _baseYM = String(date||'').slice(0,7);
  const _dayPart = String(date||'').slice(8,10) || '01';
  let firstCreatedTx = null;
  for(let rIdx = 0; rIdx < _repTot; rIdx++){
    const txDate = rIdx === 0 ? date : `${addMonthsYM(_baseYM, rIdx)}-${_dayPart}`;
    const rowTx = {
      id: uid('tx'),
      type: qmState.type,
      category: qmState.category,
      subCategory: qmState.subCategory || '',
      title: note,
      description,
      amount,
      date: txDate,
      time: qmTimeVal,
      ...currencySnapshot,
      accountId: qmState.accountId || null,
      recurringMonthly: !!qmState.recurringMonthly,
      repeatIndex: _repTot > 1 ? (rIdx + 1) : undefined,
      repeatTotal: _repTot > 1 ? _repTot : undefined,
      createdAt: nowTs + rIdx
    };
    state.transactions.push(rowTx);
    if(rIdx === 0) firstCreatedTx = rowTx;
  }
  if(qmState.recurringMonthly && firstCreatedTx) upsertRecurringMonthlyCommitment(firstCreatedTx);
  persist(); refreshSecondaryFeeds(); closeQuickModal(); toast('تم الحفظ ✓');
}




let _qmLpTimer = null;
let _qmLongPressFired = false;
let _qmLpStartX = 0;
let _qmLpStartY = 0;
function startQuickAccLongPress(ev, id, isCard){
  cancelQuickAccLongPress();
  _qmLongPressFired = false;
  _qmLpStartX = ev ? ev.clientX : 0;
  _qmLpStartY = ev ? ev.clientY : 0;
  _qmLpTimer = setTimeout(()=>{
    _qmLongPressFired = true;
    if(isCard && typeof openEditCardModal === 'function'){
      openEditCardModal(id);
    } else if(!isCard && typeof openEditAccountModal === 'function'){
      openEditAccountModal(id);
    }
  }, 480);
}
function moveQuickAccLongPress(ev){
  if(!_qmLpTimer || !ev) return;
  if(Math.abs(ev.clientX - _qmLpStartX) > 14 || Math.abs(ev.clientY - _qmLpStartY) > 14){
    cancelQuickAccLongPress();
  }
}
function cancelQuickAccLongPress(){
  if(_qmLpTimer){ clearTimeout(_qmLpTimer); _qmLpTimer = null; }
}

document.addEventListener('click', e => { const rw = document.getElementById('qmRecurWrap'); if(rw && !rw.contains(e.target)) closeQmRecurMenu(); });

async function cancelAndDeleteLinkedPaymentTx(txId){
  const success=await runCriticalWalletAction('قبل حذف حركة سداد',()=>{
    const tx=(state.transactions||[]).find(x=>String(x.id)===String(txId));
    if(!tx)throw new Error('حركة السداد غير موجودة');
    const clone=value=>value?JSON.parse(JSON.stringify(value)):null;
    const archive={transaction:clone(tx),related:{
      commitmentPayment:clone((state.commitmentPayments||[]).find(x=>String(x.id)===String(tx.linkedCommitmentPaymentId))),
      cardPayment:clone((state.cardPayments||[]).find(x=>String(x.id)===String(tx.linkedCardPaymentRecordId))),
      cardOp:tx.linkedCardOpId?{id:tx.linkedCardOpId}:null
    },cancelledAt:new Date().toISOString()};
    const linked=tx.linkedCardPaymentRecordId;
    if(linked||tx.source==='card-payment'||tx.linkedCardPayKind){
      const cp=linked?(state.cardPayments||[]).find(x=>String(x.id)===String(linked)):null;
      if(linked&&!cp)throw new Error('سجل السداد المرتبط مفقود؛ لم يتم الحذف');
      const opId=cp?.cardOpId||cp?.opId||tx.linkedCardOpId;
      const op=(state.cardOps||[]).find(x=>String(x.id)===String(opId));
      if(!op)throw new Error('عملية البطاقة المرتبطة مفقودة؛ لم يتم الحذف');
      const kind=cp?.paymentKind||tx.linkedCardPayKind;
      const month=cp?.paymentMonth||tx.linkedCardPayMonth;
      const amount=Number(cp?.amount??tx.settledAmount??tx.amount);
      if(!Number.isFinite(amount)||amount<=0)throw new Error('مبلغ السداد غير صالح');
      let target,field;
      if(kind==='card_swipe'){target=op;field='paid';}
      else if(kind==='card_fee'){target=op;field='feePaid';}
      else if(kind==='card_inst'){
        target=(op.schedules||[]).find(x=>String(x.month)===String(month));field='paid';
        if(!target)throw new Error('قسط شهر السداد غير موجود؛ لم يتم الحذف');
      }else throw new Error('نوع السداد غير محدد؛ يلزم مراجعة السجل قبل حذفه');
      const paid=Number(target[field])||0;
      if(paid+0.005<amount)throw new Error('السداد أكبر من الرصيد المسدد المسجل؛ يلزم مراجعة البيانات');
      target[field]=Math.max(0,round2(paid-amount));
      if(cp)state.cardPayments=state.cardPayments.filter(x=>String(x.id)!==String(cp.id));
    }else if(tx.linkedCardOpId){
      throw new Error('ارتباط البطاقة غير مكتمل؛ لم يتم تغيير الرصيد');
    }
    if(tx.linkedCommitmentPaymentId){
      if(!(state.commitmentPayments||[]).some(x=>String(x.id)===String(tx.linkedCommitmentPaymentId)))throw new Error('سجل سداد الالتزام مفقود');
      state.commitmentPayments=state.commitmentPayments.filter(x=>String(x.id)!==String(tx.linkedCommitmentPaymentId));
    }
    state.cancelledTransactions=[archive,...(state.cancelledTransactions||[])].slice(0,500);
    if(typeof auditRecord==='function')auditRecord('حذف','سداد',tx.id,tx,null);
    state.transactions=state.transactions.filter(x=>String(x.id)!==String(txId));
    if(typeof syncCardInstallmentsToCommitments==='function')syncCardInstallmentsToCommitments();
  });
  if(!success)return;
  if(document.getElementById('statementFullModal')?.classList.contains('show')&&typeof renderFullStatementModalContent==='function')renderFullStatementModalContent();
  toast('تم إلغاء السداد وحفظ التغيير مع نسخة استعادة ✓');
}
