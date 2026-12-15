/* X-Wallet V14.3 management: audit, duplicates, recurring, budgets, goals, currencies, and alerts. */
function managementCurrencyOptions(selected='EGP'){
  ensureManagementState();
  const code=String(selected||'EGP').toUpperCase();
  return `<option value="EGP" selected>EGP · جنيه مصري</option>`;
}

function ensureManagementState(){
  state.auditLog=Array.isArray(state.auditLog)?state.auditLog:[];
  state.budgets=Array.isArray(state.budgets)?state.budgets:[];
  state.goals=Array.isArray(state.goals)?state.goals:[];
  state.goalMovements=Array.isArray(state.goalMovements)?state.goalMovements:[];
  state.recurringRules=Array.isArray(state.recurringRules)?state.recurringRules:[];
  state.currencies=Array.isArray(state.currencies)?state.currencies:[{code:'EGP',name:'جنيه مصري',rate:1}];
  if(!state.currencies.some(c=>c.code==='EGP')) state.currencies.unshift({code:'EGP',name:'جنيه مصري',rate:1});
  state.currencies=state.currencies.map(c=>c.code==='EGP'?{...c,rate:1}:c);
  state.currencyRates=Array.isArray(state.currencyRates)?state.currencyRates:[];
  state.alertRules=Array.isArray(state.alertRules)?state.alertRules:[];
  state.savedTransactionFilters=Array.isArray(state.savedTransactionFilters)?state.savedTransactionFilters:[];
  const defaultAlertRules=[
    {type:'budget-near-limit',enabled:true,thresholdPercent:80},
    {type:'budget-exceeded',enabled:true},
    {type:'commitment-unpaid',enabled:true},
    {type:'negative-balance',enabled:true}
  ];
  for(const rule of defaultAlertRules)if(!state.alertRules.some(x=>x.type===rule.type))state.alertRules.push({...rule});
  state.restoreLog=Array.isArray(state.restoreLog)?state.restoreLog:[];
  state.duplicateReviews=Array.isArray(state.duplicateReviews)?state.duplicateReviews:[];
  state.cancelledTransactions=Array.isArray(state.cancelledTransactions)?state.cancelledTransactions:[];
  state.prefs=state.prefs||{};
  if(!state.prefs.modalMode) state.prefs.modalMode='single';
}
ensureManagementState();

function auditCompact(value){
  if(value==null) return null;
  const copy=JSON.parse(JSON.stringify(value));
  const stripSecrets=o=>{
    if(!o||typeof o!=='object') return;
    if(Array.isArray(o)){o.forEach(stripSecrets);return;}
    for(const k of Object.keys(o)){
      const key=String(k);
      const sensitive=/password|passphrase|secret|token|authorization|credential|private.?key|pin|refresh.?token/i.test(key);
      if(key==='data'||key==='base64'||sensitive||['driveWebhookUrl','driveEmail','ghGistId','driveClientId'].includes(key)){
        delete o[k];
      } else stripSecrets(o[k]);
    }
  };
  stripSecrets(copy);
  return copy;
}
function auditRecord(action, entity, entityId, before, after){
  ensureManagementState();
  state.auditLog.unshift({id:uid('audit'),at:new Date().toISOString(),action:String(action),entity:String(entity),entityId:String(entityId??''),before:auditCompact(before),after:auditCompact(after)});
  if(state.auditLog.length>3000) state.auditLog.length=3000;
}


/* V15.3.146: recurring-rules engine removed with its UI; state.recurringRules data is preserved for backup/sync only. */

function getCurrencyRateToBase(code,date,lockedRate){
  date=date||(typeof today==='function'?today():new Date().toISOString().slice(0,10));
  const currency=String(code||'EGP').trim().toUpperCase();
  if(currency==='EGP') return 1;
  const locked=Number(lockedRate);
  if(lockedRate!==undefined&&lockedRate!==null&&lockedRate!==''&&Number.isFinite(locked)&&locked>0)return locked;
  const rate=Number(getHistoricalCurrencyRate(currency,String(date||today())));
  if(!Number.isFinite(rate)||rate<=0)throw new Error(`سعر صرف ${currency} غير مسجل. سجل سعر الصرف قبل استخدام العملة.`);
  return rate;
}
function convertCurrencyAmount(amount,fromCurrency,toCurrency='EGP',date=today(),lockedFromRate,lockedToRate){
  const value=Number(amount);
  if(!Number.isFinite(value))throw new Error('المبلغ غير صالح للتحويل');
  const fromCode=String(fromCurrency||'EGP').trim().toUpperCase();
  const toCode=String(toCurrency||'EGP').trim().toUpperCase();
  if(fromCode===toCode)return round2(value);
  const fromRate=getCurrencyRateToBase(fromCode,date,lockedFromRate);
  const toRate=getCurrencyRateToBase(toCode,date,lockedToRate);
  return round2(value*fromRate/toRate);
}
function transactionCurrencySnapshot(amount,currency,date){
  const value=round2(Number(amount||0));
  return {currency:'EGP',exchangeRateAtCreation:1,baseAmount:value};
}
function transactionBaseAmount(t){
  if(t.baseAmount!==undefined && t.baseAmount!==null && t.baseAmount!=='' && Number.isFinite(Number(t.baseAmount))) return round2(t.baseAmount);
  const code=String(t.currency||'EGP').toUpperCase();
  return round2((Number(t.amount)||0)*getCurrencyRateToBase(code,String(t.date||today()),t.exchangeRateAtCreation??t.currencyRate));
}
function setCurrencyRate(code,name,rate,effectiveDate=today()){
  ensureManagementState(); const c=String(code||'').trim().toUpperCase(), r=Number(rate);
  if(!/^[A-Z]{3}$/.test(c)||!Number.isFinite(r)||r<=0) throw new Error('أدخل رمز عملة من 3 أحرف وسعر صرف أكبر من صفر');
  if(c==='EGP'&&Math.abs(r-1)>0.0000001)throw new Error('الجنيه المصري هو العملة الأساسية وسعره ثابت عند 1');
  const effective=String(effectiveDate||today()).slice(0,10);
  if(!/^\d{4}-\d{2}-\d{2}$/.test(effective)||Number.isNaN(Date.parse(effective))||effective>today())throw new Error('تاريخ سريان سعر الصرف غير صالح أو في المستقبل');
  const old=state.currencies.find(x=>x.code===c);
  const latest=state.currencyRates.filter(x=>x.code===c).map(x=>String(x.effectiveDate||'')).sort().at(-1)||String(old?.updatedAt||'');
  const isCurrentOrNewest=!latest||effective>=latest;
  const item={code:c,name:String(name||c),rate:isCurrentOrNewest?r:Number(old?.rate)||r,updatedAt:isCurrentOrNewest?effective:(old?.updatedAt||latest||effective)};
  if(old)Object.assign(old,item);else state.currencies.push(item);
  state.currencyRates=state.currencyRates.filter(x=>!(x.code===c&&String(x.effectiveDate)===effective));
  state.currencyRates.unshift({code:c,rate:r,effectiveDate:effective,recordedAt:new Date().toISOString()});
  state.currencyRates=state.currencyRates.slice(0,1000);
  persist(); return item;
}
function amountToBase(amount,currency,lockedRate,date){
  ensureManagementState();
  const value=Number(amount);if(!Number.isFinite(value))throw new Error('المبلغ غير صالح');
  return round2(value*getCurrencyRateToBase(currency,date,lockedRate));
}
function getHistoricalCurrencyRate(code,date){
  date=date||(typeof today==='function'?today():new Date().toISOString().slice(0,10));
  const c=String(code||'EGP').toUpperCase(); if(c==='EGP')return 1;
  const record=(state.currencyRates||[]).filter(x=>x.code===c&&x.effectiveDate<=date).sort((a,b)=>String(b.effectiveDate).localeCompare(String(a.effectiveDate)))[0];
  const historical=Number(record?.rate);
  if(Number.isFinite(historical)&&historical>0)return historical;
  const currentEntry=state.currencies.find(x=>x.code===c);
  const current=Number(currentEntry?.rate);
  const currentDate=String(currentEntry?.updatedAt||'');
  if(currentDate&&currentDate>date)return 0; // Never use a later quote for an earlier transaction date.
  return Number.isFinite(current)&&current>0?current:0;
}
function accountCurrency(accountOrId){return 'EGP';}
/* V15.3.125: التحويل بيقبل حسابات أو بطاقات في أي من الطرفين. */
function transferPartyById(id){
  const acc=(state.accounts||[]).find(a=>String(a.id)===String(id));
  if(acc) return {entity:acc, isCard:false};
  const card=(state.cards||[]).find(c=>String(c.id)===String(id));
  if(card) return {entity:card, isCard:true};
  return null;
}
function transferPartyName(id, fallback){
  const party=transferPartyById(id);
  if(party) return party.entity.name;
  return fallback===undefined ? '' : fallback;
}
function validateTransferCurrencies(fromId,toId,date=today(),lockedFromRate,lockedToRate){
  const fromParty=transferPartyById(fromId);
  const toParty=transferPartyById(toId);
  if(!fromParty||!toParty)throw new Error('الحساب المحدد غير موجود');
  const fromCode='EGP',toCode='EGP';
  const fromRate=1,toRate=1;
  return {currency:fromCode,fromCurrency:fromCode,toCurrency:toCode,fromRate,toRate,from:fromParty.entity,to:toParty.entity,fromIsCard:fromParty.isCard,toIsCard:toParty.isCard};
}

/* Operational helpers for the management screen. Forecasts are explicitly indicative. */
function buildTransactionsCsv(){
  const accountNames=new Map((state.accounts||[]).map(a=>[String(a.id),a.name]));
  const columns=['التاريخ','النوع','القسم','القسم الفرعي','الوصف','المبلغ','العملة','الحساب'];
  const quote=value=>'"'+String(value??'').replace(/"/g,'""')+'"';
  const rows=(state.transactions||[]).filter(t=>!t.deletedAt).map(t=>[
    t.date,t.type,t.category,t.subCategory,t.note||t.description||t.title,t.amount,t.currency||'EGP',accountNames.get(String(t.accountId))||''
  ]);
  return '\uFEFF'+[columns,...rows].map(row=>row.map(quote).join(',')).join('\r\n');
}

function renderManagementHub(){
  // Retired in V15.1.4 by user request: do not recreate the unwanted catch-all
  // "tools and financial logs" dialog after background actions. Individual
  // financial services remain available to their owning screens/modules.
  return false;
}


/* Audit snapshots cover financial data and non-secret configuration, without credentials. */
let _auditSnapshot=null;
function _auditFingerprint(){
  const keys=['transactions','accounts','cards','cardOps','cardPayments','commitments','commitmentPayments','ledger','budgets','goals','goalMovements','recurringRules','currencies','currencyRates','annualPlanItems','salaryConfig','salaryMonths','planConfig','planMonths','planGrid','categories','incomeCategories','alertRules','savedTransactionFilters','restoreLog','duplicateReviews','importBatches','reportDefaults','categoryTree'];
  const snap={}; for(const key of keys) snap[key]=auditCompact(state[key]||[]);
  snap.prefs=auditCompact(state.prefs||{}); return snap;
}
function _auditDiff(before,after){
  const labels={transactions:'معاملة',accounts:'حساب',cards:'بطاقة',cardOps:'عملية بطاقة',cardPayments:'سداد بطاقة',commitments:'التزام',commitmentPayments:'سداد التزام',ledger:'حركة حساب',budgets:'ميزانية',goals:'هدف مالي',goalMovements:'حركة هدف مالي',recurringRules:'قاعدة متكررة',currencies:'عملة',currencyRates:'سعر صرف',annualPlanItems:'بند خطة سنوية',salaryConfig:'إعدادات راتب',salaryMonths:'راتب شهري',categories:'قسم مصروف',incomeCategories:'قسم دخل',savedTransactionFilters:'فلتر بحث محفوظ'};
  for(const key of Object.keys(labels)){
    const oldArr=Array.isArray(before?.[key])?before[key]:[]; const newArr=Array.isArray(after[key])?after[key]:[];
    const oldMap=new Map(oldArr.map((x,i)=>[String(x.id??i),x]));const newMap=new Map(newArr.map((x,i)=>[String(x.id??i),x]));
    for(const [id,n] of newMap){const o=oldMap.get(id);if(!o)auditRecord('إضافة',labels[key],id,null,n);else if(JSON.stringify(o)!==JSON.stringify(n))auditRecord('تعديل',labels[key],id,o,n);}
    for(const [id,o] of oldMap)if(!newMap.has(id))auditRecord('حذف',labels[key],id,o,null);
  }
  if(JSON.stringify(before?.prefs||{})!==JSON.stringify(after.prefs||{})) auditRecord('تعديل إعدادات','الإعدادات العامة','prefs',before?.prefs,after.prefs);
}
if(typeof persist==='function'&&!persist.__auditWrapped){
  const _basePersist=persist;
  const wrappedPersist=function(onlyActiveScreen){const now=_auditFingerprint();if(_auditSnapshot)_auditDiff(_auditSnapshot,now);_auditSnapshot=now;return _basePersist(onlyActiveScreen);};
  wrappedPersist.__auditWrapped=true;persist=wrappedPersist;_auditSnapshot=_auditFingerprint();
}


/* V15.3.211: due reminders, recurring transactions, backup-export reminder, error log view.
   Reminders are in-app on open, plus a system notification only if the user already
   granted permission (no push server exists, so nothing fires while the app is closed). */
function xwDueReminderItems(){
  const items = [];
  const todayStr = today();
  const tomorrow = localDateISO(new Date(Date.now() + 86400000));
  const horizon = localDateISO(new Date(Date.now() + 86400000));
  for(const c of (state.commitments||[])){
    if(c.cardOpId) continue;
    let dueDate = '';
    if(c.freq === 'once'){
      dueDate = String(c.dueDate || (c.start ? c.start + '-01' : '')).slice(0, 10);
      const paid = round2((state.commitmentPayments||[]).filter(p=>String(p.commitmentId)===String(c.id)).reduce((s,p)=>s+(Number(p.amount)||0),0));
      if(dueDate && dueDate <= horizon && round2((Number(c.amount)||0) - paid) > 0)
        items.push({ key:'com:'+c.id+':'+dueDate, title:c.title || 'التزام', dueDate });
    } else {
      const month = todayStr.slice(0, 7);
      const nextMonth = tomorrow.slice(0, 7);
      for(const m of [...new Set([month, nextMonth])]){
        if(typeof commitmentDue==='function' && !commitmentDue(c, m)) continue;
        const lastDay = new Date(Number(m.slice(0,4)), Number(m.slice(5,7)), 0).getDate();
        const day = Math.min(lastDay, Math.max(1, Number(c.day) || 1));
        dueDate = m + '-' + String(day).padStart(2, '0');
        const paid = round2((state.commitmentPayments||[]).filter(p=>String(p.commitmentId)===String(c.id) && p.month===m).reduce((s,p)=>s+(Number(p.amount)||0),0));
        if(dueDate <= horizon && round2((Number(c.amount)||0) - paid) > 0)
          items.push({ key:'com:'+c.id+':'+dueDate, title:c.title || 'التزام شهري', dueDate });
      }
    }
  }
  for(const op of (state.cardOps||[])){
    if(op.type === 'swipe' && op.dueDate){
      const dueDate = String(op.dueDate).slice(0, 10);
      if(dueDate <= horizon && round2((Number(op.amount)||0) - (Number(op.paid)||0)) > 0)
        items.push({ key:'card:'+op.id+':'+dueDate, title:op.title || 'مستحق بطاقة', dueDate });
    }
    if(op.type === 'installment'){
      for(const sc of (op.schedules||[])){
        const dueDate = String(sc.month || '') + '-01';
        if(sc.month && dueDate <= horizon && round2((Number(sc.amount)||0) - (Number(sc.paid)||0)) > 0)
          items.push({ key:'inst:'+op.id+':'+sc.month, title:op.title || 'قسط بطاقة', dueDate });
      }
    }
  }
  return items.sort((a,b)=>a.dueDate.localeCompare(b.dueDate));
}
function xwGenerateRecurringTransactions(){
  ensureManagementState();
  const todayStr = today();
  const curMonth = todayStr.slice(0, 7);
  const curDay = Number(todayStr.slice(8, 10));
  let created = 0;
  for(const rule of state.recurringRules){
    if(!rule || rule.active === false || rule.enabled === false) continue;
    if(rule.freq && rule.freq !== 'monthly') continue;
    const amount = round2(Number(rule.amount) || 0);
    const type = rule.type === 'income' ? 'income' : 'expense';
    if(amount <= 0 || !(state.accounts||[]).some(a=>String(a.id)===String(rule.accountId))) continue;
    const dayWanted = Math.min(31, Math.max(1, Number(rule.dayOfMonth || rule.day) || 1));
    let month = String(rule.lastGeneratedMonth || '').slice(0, 7);
    month = /^\d{4}-\d{2}$/.test(month) ? addMonthsYM(month, 1) : (String(rule.startMonth || rule.start || curMonth).slice(0, 7));
    if(!/^\d{4}-\d{2}$/.test(month)) month = curMonth;
    let guard = 0;
    while(month <= curMonth && guard++ < 36){
      if(rule.endMonth && month > String(rule.endMonth).slice(0, 7)) break;
      const day = Math.min(dayWanted, new Date(Number(month.slice(0,4)), Number(month.slice(5,7)), 0).getDate());
      if(month === curMonth && day > curDay) break;
      const txId = 'rec-' + String(rule.id) + '-' + month;
      if(!(state.transactions||[]).some(t=>String(t.id)===txId)){
        state.transactions.push({
          id: txId, type,
          title: String(rule.title || rule.note || rule.category || 'معاملة متكررة'),
          description: String(rule.description || ''),
          category: String(rule.category || 'أخرى'), subCategory: String(rule.subCategory || ''),
          amount, date: month + '-' + String(day).padStart(2, '0'), time: '09:00',
          accountId: rule.accountId, currency: 'EGP', exchangeRateAtCreation: 1, baseAmount: amount,
          source: 'recurring-rule', recurringRuleId: String(rule.id), createdAt: Date.now()
        });
        created++;
      }
      rule.lastGeneratedMonth = month;
      month = addMonthsYM(month, 1);
    }
  }
  return created;
}
let _xwRemindersRan = false;
function runXWalletReminders(){
  if(_xwRemindersRan) return;
  const lock = document.getElementById('appLockScreen');
  if(lock && lock.classList.contains('show')){ setTimeout(runXWalletReminders, 1500); return; }
  _xwRemindersRan = true;
  try{
    ensureManagementState();
    state.prefs = state.prefs || {};
    const created = xwGenerateRecurringTransactions();
    const todayStr = today();
    const lines = [];
    if(created) lines.push('اتسجلت ' + created + ' معاملة متكررة مستحقة ✓');
    if(state.prefs.dueRemindersEnabled !== false){
      const seen = state.prefs.dueReminderSeenDate === todayStr ? (state.prefs.dueReminderSeenKeys || []) : [];
      const fresh = xwDueReminderItems().filter(it=>!seen.includes(it.key));
      if(fresh.length){
        const first = fresh[0];
        const when = first.dueDate < todayStr ? 'فات ميعاده' : (first.dueDate === todayStr ? 'مستحق النهاردة' : 'مستحق بكرة');
        lines.push('تذكير: «' + first.title + '» ' + when + (fresh.length > 1 ? '، وفيه ' + (fresh.length - 1) + ' مستحق تاني قريب' : ''));
        state.prefs.dueReminderSeenDate = todayStr;
        state.prefs.dueReminderSeenKeys = [...new Set([...seen, ...fresh.map(it=>it.key)])].slice(-100);
        if('Notification' in window && Notification.permission === 'granted'){
          try{ new Notification('X-Wallet — مستحق قريب', { body: first.title + ' — ' + when }); }catch(_){}
        }
      }
    }
    const lastBackup = String(state.prefs.lastBackupDate || '');
    const backupStale = !lastBackup || (Date.parse(todayStr) - Date.parse(lastBackup)) > 30 * 86400000;
    if(backupStale && (state.transactions||[]).length && state.prefs.backupReminderDate !== todayStr){
      lines.push(lastBackup ? 'عدى أكتر من شهر على آخر نسخة احتياطية مصدّرة، صدّر نسخة جديدة' : 'لسه ما صدّرتش نسخة احتياطية، صدّر نسخة من الإعدادات');
      state.prefs.backupReminderDate = todayStr;
    }
    if(created || lines.length) persist();
    if(lines.length) setTimeout(()=>toast(lines.join(' — ')), 600);
  }catch(err){ console.warn('X-Wallet reminders failed:', err); }
}
async function enableDueNotifications(){
  state.prefs = state.prefs || {};
  state.prefs.dueRemindersEnabled = true;
  persist();
  if(!('Notification' in window)){ toast('المتصفح ده مش بيدعم إشعارات النظام، التذكير هيظهر جوه التطبيق عند الفتح'); return; }
  try{
    const perm = await Notification.requestPermission();
    toast(perm === 'granted' ? 'اتفعّلت إشعارات المستحقات عند فتح التطبيق ✓' : 'التذكير هيظهر جوه التطبيق عند الفتح');
  }catch(_){ toast('التذكير هيظهر جوه التطبيق عند الفتح'); }
}
function openRecurringRulesModal(){
  ensureManagementState();
  const accOptions = (state.accounts||[]).map(a=>`<option value="${esc(a.id)}">${esc(a.name)}</option>`).join('');
  const rows = state.recurringRules.map(r=>`
    <div class="c-row"><span>${esc(r.title || r.category || 'معاملة متكررة')} — ${esc(fmtNum(r.amount))} — يوم ${esc(r.dayOfMonth || r.day || 1)}${r.active === false ? ' (متوقفة)' : ''}</span>
    <span><button type="button" class="smallbtn" onclick="toggleRecurringRule('${escJs(r.id)}')">${r.active === false ? 'تشغيل' : 'إيقاف'}</button>
    <button type="button" class="smallbtn danger" onclick="deleteRecurringRule('${escJs(r.id)}')">حذف</button></span></div>`).join('');
  const html = `<div class="c-list aligned-settings-list">${rows || '<div class="empty">لا توجد معاملات متكررة بعد</div>'}</div>
    <div class="c-list aligned-settings-list" style="margin-top:8px">
      <div class="c-row"><label>الاسم</label><input id="rrTitle" type="text" placeholder="إيجار / مرتب / اشتراك"></div>
      <div class="c-row"><label>المبلغ</label><input id="rrAmount" type="number" min="0" step="0.01" inputmode="decimal"></div>
      <div class="c-row"><label>النوع</label><select id="rrType"><option value="expense">مصروف</option><option value="income">دخل</option></select></div>
      <div class="c-row"><label>الحساب</label><select id="rrAccount">${accOptions}</select></div>
      <div class="c-row"><label>القسم</label><input id="rrCategory" type="text" placeholder="سكن"></div>
      <div class="c-row"><label>يوم التكرار</label><input id="rrDay" type="number" min="1" max="28" value="1"></div>
    </div>
    <p class="hint">المعاملة بتتسجل تلقائياً كل شهر في يومها عند فتح التطبيق، من غير تكرار لنفس الشهر.</p>`;
  showAppCustomForm('المعاملات المتكررة', html, ()=>{
    const title = val('rrTitle').trim(), amount = round2(num('rrAmount'));
    const accountId = val('rrAccount'), category = val('rrCategory').trim();
    if(!title || amount <= 0 || !accountId || !category){ toast('اكتب الاسم والمبلغ والحساب والقسم'); return false; }
    state.recurringRules.push({ id: uid('rule'), title, amount, type: val('rrType') === 'income' ? 'income' : 'expense',
      accountId, category, subCategory: '', dayOfMonth: Math.min(28, Math.max(1, num('rrDay') || 1)),
      freq: 'monthly', active: true, startMonth: today().slice(0, 7), createdAt: Date.now() });
    const created = xwGenerateRecurringTransactions();
    persist(); renderAll();
    toast(created ? 'اتضافت واتسجلت معاملة الشهر ده ✓' : 'اتضافت، وهتتسجل في يومها ✓');
  });
}
function toggleRecurringRule(id){
  const rule = (state.recurringRules||[]).find(r=>String(r.id)===String(id));
  if(!rule) return;
  rule.active = rule.active === false;
  if(rule.active) xwGenerateRecurringTransactions();
  persist(); renderAll(); closeAppDialog(); openRecurringRulesModal();
}
function deleteRecurringRule(id){
  state.recurringRules = (state.recurringRules||[]).filter(r=>String(r.id)!==String(id));
  persist(); closeAppDialog(); openRecurringRulesModal();
  toast('اتحذفت القاعدة، والمعاملات اللي اتسجلت قبل كده زي ما هي');
}
function showErrorLogModal(){
  const log = typeof xwReadErrorLog==='function' ? xwReadErrorLog() : [];
  const rows = log.map(e=>`<div class="c-row"><span>${esc(String(e.at||'').slice(0,16).replace('T',' '))} — ${esc(e.message)}${e.line ? ' (سطر ' + esc(e.line) + ')' : ''}</span></div>`).join('');
  showAppCustomForm('سجل آخر أخطاء التطبيق', `<div class="c-list aligned-settings-list">${rows || '<div class="empty">مفيش أخطاء مسجلة ✓</div>'}</div><p class="hint">آخر 20 خطأ بيتحفظوا على الجهاز وبيطلعوا مع النسخة الاحتياطية المصدّرة للتشخيص.</p>`, null, true);
}
