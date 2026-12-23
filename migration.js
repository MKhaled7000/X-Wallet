/* migration.js */

/* ---- Original app.js lines 2200-2566 ---- */
let mmPending = null;
/* Money Manager time of day (HH:MM:SS, local). Reads the wdate string first, then the ZDATE epoch when it falls on the same day. Empty when neither carries a time. */
function mmbakTimeOf(wdate,zdate,ds){
  const p2=n=>String(n).padStart(2,'0');
  const m=String(wdate||'').match(/^\d{4}-\d{2}-\d{2}[ T](\d{2}):(\d{2})(?::(\d{2}))?/);
  const fromW=m?`${m[1]}:${m[2]}:${m[3]||'00'}`:'';
  if(fromW&&fromW!=='00:00:00')return fromW;
  const raw=Number(zdate);
  if(Number.isFinite(raw)&&raw>100000000000){
    const d=new Date(raw);
    if(localDateISO(d)===ds){const e=`${p2(d.getHours())}:${p2(d.getMinutes())}:${p2(d.getSeconds())}`;if(e!=='00:00:00')return e;}
  }
  return fromW;
}
/* a YYYY-MM-DD shape is not enough - the day must exist in the
   calendar (2024-02-31 is invalid), otherwise the row is skipped and counted
   in the out-of-period / invalid-date counter. */
function mmIsValidCalendarDate(ds){
  const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(ds||''));
  if(!m)return false;
  const y=+m[1],mo=+m[2],d=+m[3];
  if(mo<1||mo>12||d<1)return false;
  const leap=(y%4===0&&y%100!==0)||y%400===0;
  const days=[31,leap?29:28,31,30,31,30,31,31,30,31,30,31];
  return d<=days[mo-1];
}
/* Money Manager's own account-group types (ASSETGROUP.TYPE). */
const MM_GROUP_TYPE_TO_APP = {1:'bank',2:'card',3:'wallet',4:'bank',5:'bank',6:'prepaid',7:'bank',8:'bank',9:'bank',10:'bank',11:'cash'};
function mmDefaultType(name, currency, isCardGroup, groupType){
  /* card classification comes from the file (ZDATA1 limit / card
     group), never from the account name — renaming a card must not turn it
     into a bank account. The user can still override in the preview. */
  if(isCardGroup) return 'card';
  /* the group the account sits in is how Money Manager itself says what an
     account is, so it wins over the name; the name is the fallback for files
     without groups. */
  const byGroup = MM_GROUP_TYPE_TO_APP[Number(groupType)];
  if(byGroup) return byGroup;
  if(/cash|كاش/i.test(String(name||''))) return 'cash';
  if(/vodafone|wallet|wechat|alipay|instapay|محفظ/i.test(String(name||''))) return 'wallet';
  return 'bank';
}
function mmTypeSelect(i, selected){
  const opts=[['cash','كاش'],['bank','بنك / Debit'],['wallet','محفظة إلكترونية'],['prepaid','بطاقة مسبقة'],['card','بطاقة ائتمان'],['skip','استبعاد']];
  return `<select class="mmtype" data-index="${i}" style="width:100%;background:var(--surface);color:var(--text);border:1px solid var(--line2);border-radius:9px;padding:6px;margin-top:4px">${opts.map(([v,l])=>`<option value="${v}" ${selected===v?'selected':''}>${l}</option>`).join('')}</select>`;
}
function resolveMmbakCard(asset, name, outstandingEgp, existingCards, newCards, sourceFingerprint=''){
  const sourceId = String(asset && asset[0] != null ? asset[0] : '').trim();
  const fingerprint = String(sourceFingerprint || '');
  const matchesSource = x => x.importSource === 'mmbak' && String(x.importSourceId) === sourceId && (!fingerprint || String(x.importSourceFingerprint || '') === fingerprint);
  const imported = existingCards.find(matchesSource) || newCards.find(matchesSource);
  if(imported) return { card: imported, isNew: false };
  const byName = existingCards.find(x => String(x.name || '').trim().toLowerCase() === name.toLowerCase());
  if(byName) return { card: byName, isNew: false };
  const card = {
    id: 'mm-card-' + (fingerprint ? fingerprint.slice(0, 8) + '-' : '') + sourceId,
    name,
    currency: 'EGP',
    payDay: Number(asset?.[5]) || 3,
    /* Money Manager models a credit card as a positive balance equal to what is still AVAILABLE (it starts at the limit,
       purchases lower it, payments raise it). So the owed amount is limit - balance, never the balance itself.
       The limit comes only from Money Manager's own limit field (ASSETS.ZDATA1 text). When the file has none it stays 0 and the
       card is flagged limitUnknown instead of pretending the limit equals what is owed. A negative balance is read as owed directly. */
    limit: Math.max(0, round2(Number(asset?.[6]) || 0)),
    limitUnknown: !((Number(asset?.[6]) || 0) > 0),
    balance: (()=>{
      const bal = Number(outstandingEgp) || 0, lim = Number(asset?.[6]) || 0;
      if(bal < 0) return round2(-bal);
      if(lim > 0) return round2(Math.max(0, lim - bal));
      return 0;
    })(),
    terms: {},
    hidden: !!asset?.[7],
    importSource: 'mmbak',
    importSourceId: sourceId,
    importSourceFingerprint: fingerprint
  };
  newCards.push(card);
  return { card, isNew: true };
}

function detectCurrencyCodeAndRate(rawCurUid, currencyMap){
  const key = String(rawCurUid||'').trim();
  /* an empty currencyUid is unknown, not EGP at 1:1 — the account
     is skipped and reported like any other unknown currency. */
  if(!key) return { code:'غير محددة', rate:0, supported:false };
  if(currencyMap[key]) return currencyMap[key];
  const up = key.toUpperCase();
  /* Money Manager uids look like "EGP_USD" — the currency is the
     suffix, never the EGP prefix. Without the CURRENCY table such an account
     is unsupported, not EGP at 1:1. */
  const codePart = /^[A-Z]{3}(_[A-Z]{3})?$/.test(up) ? up.split('_').pop() : up;
  if(codePart==='EGP' || (!up.includes('_') && up.includes('EGP'))) return { code:'EGP', rate:1, supported:true };
  if(codePart==='USD' || up.includes('USD')) return currencyMap['__ISO_USD__'] || { code:'USD', rate:0, supported:false };
  if(codePart==='CNY' || up.includes('CNY') || up.includes('RMB')) return currencyMap['__ISO_CNY__'] || { code:'CNY', rate:0, supported:false };
  /* an unknown currency is never converted 1:1 or treated as EGP. */
  return { code:up, rate:0, supported:false };
}

function resolveMmbakTransactionCurrency(rawTransactionCurrency, currencyMap, assetCurrencyInfo){
  const raw=String(rawTransactionCurrency??'').trim();
  const asset=assetCurrencyInfo&&typeof assetCurrencyInfo==='object'?assetCurrencyInfo:{code:'EGP',rate:1,supported:true};
  if(!raw) return asset;
  const transaction=detectCurrencyCodeAndRate(raw,currencyMap||{});
  if(transaction.supported) return transaction;
  // Reuse the asset's verified rate only when the explicitly named transaction
  // currency is the same currency. Never reinterpret an unsupported foreign
  // transaction as EGP merely because its account is denominated in EGP.
  if(String(transaction.code||'').toUpperCase()===String(asset.code||'').toUpperCase()&&asset.supported) return asset;
  return transaction;
}



function resolveMmbakAccount(asset, name, type, openingEgp, existingAccounts, newAccounts, sourceFingerprint=''){
  const sourceId = String(asset && asset[0] != null ? asset[0] : '').trim();
  if(!sourceId) throw new Error('معرّف حساب Money Manager غير موجود');

  const fingerprint=String(sourceFingerprint||'');
  const matchesSource=x=>x.importSource==='mmbak'&&String(x.importSourceId)===sourceId&&(!fingerprint||String(x.importSourceFingerprint||'')===fingerprint);
  const imported = existingAccounts.find(matchesSource) || newAccounts.find(matchesSource);
  if(imported) return { account: imported, isNew: false };

  const baseId = 'mm-' + (fingerprint ? fingerprint.slice(0,12)+'-' : '') + sourceId;
  const usedIds = new Set([...existingAccounts, ...newAccounts].map(x => String(x.id)));
  let id = baseId, suffix = 2;
  while(usedIds.has(id)){ id = `${baseId}-${suffix++}`; }

  const cleanName = String(name || 'حساب مستورد').trim() || 'حساب مستورد';
  const usedNames = new Set([...existingAccounts, ...newAccounts].map(x => String(x.name || '').trim().toLowerCase()));
  let displayName = cleanName;
  if(usedNames.has(displayName.toLowerCase())){
    displayName = cleanName;
    let nameSuffix = 2;
    while(usedNames.has(displayName.toLowerCase())) displayName = `${cleanName} ${nameSuffix++}`;
  }

  const account = {
    id, name: displayName, type, opening: openingEgp, currency: 'EGP', hidden: !!asset?.[7],
    importSource: 'mmbak', importSourceId: sourceId,
    ...(fingerprint?{importSourceFingerprint:fingerprint}:{})
  };
  newAccounts.push(account);
  return { account, isNew: true };
}

async function mmbakSourceFingerprint(arrayBuffer){
  if(!window.crypto?.subtle) throw new Error('التشفير الآمن غير متاح لحساب بصمة ملف Money Manager');
  const digest=await window.crypto.subtle.digest('SHA-256',new Uint8Array(arrayBuffer));
  return Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('');
}
/* Reads a .mmbak the user picked (raw SQLite, or a ZIP-wrapped one) and shows the
   same preview/commit flow the importer has always used. This is the app's normal
   restore path now: an .mmbak file needs no separate "import from Money Manager"
   screen. */
async function importMmbakFile(file){
  if(!file) return;
  const dtBox = document.getElementById('mmDateRangeBox'); if(dtBox) dtBox.style.display = 'flex';
  const out = document.getElementById('mmbakPreview');
  if(out) out.textContent = 'جارٍ قراءة النسخة والعملات والأقسام…';
  if(!window.initSqlJs){ if(out) out.textContent = 'مكتبة قراءة النسخة غير متاحة. تحقق من اتصال الإنترنت ثم أعد تحميل التطبيق.'; return; }
  if(!Number.isFinite(Number(file.size))||file.size<16||file.size>150*1024*1024){if(out) out.textContent='حجم ملف النسخة غير صالح أو أكبر من 150 ميجابايت.';return;}
  let db=null;
  try{
      const buffer=await file.arrayBuffer();
      const sqliteBytes=await mmbakExtractSqlite(buffer);
      const sourceFingerprint=await mmbakSourceFingerprint(sqliteBytes);
      let SQL = await initSqlJs({locateFile:f=>'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/'+f});
      db = new SQL.Database(sqliteBytes);

      let currencyMap = Object.create(null); /* keyed by currency uid/code from file */
      let fxSummary = [];
      let currencyTableWarning = '';
      try{
        const tables = (db.exec("SELECT name FROM sqlite_master WHERE type='table'")[0]?.values||[]).map(x=>String(x[0]));
        const curTable = tables.find(tn=>/^CURRENCY$/i.test(tn)) || tables.find(tn=>/currency/i.test(tn));
        if(!curTable){ currencyTableWarning = xwPick('تعذّرت قراءة جدول العملات (CURRENCY) من الملف؛ الحسابات بعملة غير معروفة ستُستبعد ولن تُحوَّل ١:١ إلى جنيه.', 'The currency table (CURRENCY) could not be read from the file; accounts in an unknown currency are excluded and are not converted 1:1 to EGP.'); }
        if(curTable){
          const pragma = db.exec(`PRAGMA table_info("${curTable}")`)[0]?.values || [];
          const cols = pragma.map(x=>String(x[1]));
          const uidCol = cols.find(c=>/^uid$/i.test(c)) || cols.find(c=>/id/i.test(c)) || cols[0];
          /* prefer a column literally named ISO. The old order picked NAME first, so the
             "ISO" value was "USD - USA (US$)" instead of "USD". */
          const isoCol = cols.find(c=>/^ISO$/i.test(c)) || cols.find(c=>/^(CODE|SYMBOL|NAME)$/i.test(c)) || cols.find(c=>/iso|code|name/i.test(c)) || uidCol;
          const nameCol = cols.find(c=>/^NAME$/i.test(c)) || isoCol;
          const rateCol = cols.find(c=>/^RATE$/i.test(c)) || cols.find(c=>/rate|exch/i.test(c));

          const qCur = `SELECT "${uidCol}", "${isoCol}", "${nameCol}", ${rateCol?`"${rateCol}"`:'NULL'} FROM "${curTable}"`;
          const cRows = db.exec(qCur)[0]?.values || [];
          for(const r of cRows){
            const u = String(r[0]??'').trim();
            const iso = String(r[1]??'').trim().toUpperCase();
            const nm = String(r[2]??'').trim().toUpperCase();
            const rawRate = Number(r[3]);
            const rateValid = Number.isFinite(rawRate) && rawRate > 0;
            let rt = rateValid ? rawRate : 0;
            /* match the currency on the ISO/NAME fields only — never on the uid. Money
               Manager uids look like "EGP_USD", and the "EGP" substring made USD and CNY both parse
               as EGP with rate 1, so no foreign conversion ever happened. */
            const combinedStr = `${iso} ${nm}`.toUpperCase();
            let code = (iso && iso.length <= 5 ? iso : (u.split('_')[0] || 'OTHER')).toUpperCase();
            let supported = false;
            if(combinedStr.includes('EGP')){ code = 'EGP'; rt = 1; supported = true; }
            else if(combinedStr.includes('USD')){ code = 'USD'; supported = rateValid; }
            else if(combinedStr.includes('CNY') || combinedStr.includes('RMB') || combinedStr.includes('YUAN')){ code = 'CNY'; supported = rateValid; }
            else if(rateValid){ supported = true; }

            const info = { code, rate: rt, supported };
            if(u) currencyMap[u] = info;
            if(iso) currencyMap[iso] = info;
            if(supported && code !== 'EGP'){
              currencyMap['__ISO_' + code + '__'] = info;
              fxSummary.push(`${code} = ${fmt(rt)} EGP`);
            }
          }
        }
      }catch(err){ console.warn('MM CURRENCY parse:', err); currencyTableWarning = xwPick('تعذّرت قراءة جدول العملات (CURRENCY) من الملف؛ الحسابات بعملة غير معروفة ستُستبعد ولن تُحوَّل ١:١ إلى جنيه.', 'The currency table (CURRENCY) could not be read from the file; accounts in an unknown currency are excluded and are not converted 1:1 to EGP.'); }

      let cardGroupIds = new Set();
      const groupTypeById = Object.create(null);
      try{
        const tables = (db.exec("SELECT name FROM sqlite_master WHERE type='table'")[0]?.values||[]).map(x=>String(x[0]));
        const grpTable = tables.find(tn=>/^ASSETGROUP$/i.test(tn)) || tables.find(tn=>/asset_?group/i.test(tn));
        if(grpTable){
          const gPragma = db.exec(`PRAGMA table_info("${grpTable}")`)[0]?.values || [];
          const gCols = gPragma.map(x=>String(x[1]));
          const gIdCol = gCols.find(c=>/^(uid|ACC_GROUP_UID|ID)$/i.test(c)) || gCols[0];
          const gNameCol = gCols.find(c=>/^(ACC_GROUP_NAME|NAME|GROUP_NAME)$/i.test(c)) || gCols.find(c=>/name/i.test(c));
          const gTypeCol = gCols.find(c=>/^(TYPE|GROUP_TYPE|IS_CARD)$/i.test(c));
          const gRows = db.exec(`SELECT "${gIdCol}", ${gNameCol?`"${gNameCol}"`:"''"}, ${gTypeCol?`"${gTypeCol}"`:'0'} FROM "${grpTable}"`)[0]?.values || [];
          for(const gr of gRows){
            const gid = String(gr[0]??'').trim();
            const gtp = Number(gr[2]);
            /* a card group is TYPE=2 in the file only — never the
               group name, so a TYPE=3 group with "card" in its name does not
               turn its accounts into credit cards. */
            if(gid){ groupTypeById[gid] = gtp; if(gtp === 2) cardGroupIds.add(gid); }
          }
        }
      }catch(_){}

      let assets = [];
      let _mmHasBalCol = false;
      let skippedAssets = []; /* ASSETS rows ignored on import, with the reason — shown to the user, never silent */
      try{
        const aCols = (db.exec('PRAGMA table_info("ASSETS")')[0]?.values||[]).map(x=>String(x[1]));
        const balCol = aCols.find(c=>/^(BALANCE|ZMONEY|AMOUNT)$/i.test(c));
        _mmHasBalCol = !!balCol;
        const grpCol = aCols.find(c=>/^(GROUP_UID|ACC_GROUP_UID|GROUP_ID)$/i.test(c));
        const isCardCol = aCols.find(c=>/^(IS_CARD|CARD_FLAG|A_UTYPE)$/i.test(c));
        const payDayCol = aCols.find(c=>/^(CARD_DAY_PAY|PAY_DAY)$/i.test(c));
        const limCol = aCols.find(c=>/^(LIMIT_MONEY|CARD_LIMIT)$/i.test(c)) || aCols.find(c=>/limit/i.test(c));
        const zdataCol = aCols.find(c=>/^ZDATA$/i.test(c));
        const zdata1Col = aCols.find(c=>/^ZDATA1$/i.test(c));
        const delAssetCol = aCols.find(c=>/^(IS_DEL|A_IS_DEL|DELETED)$/i.test(c));
        const hideAssetCol = aCols.find(c=>/^(IS_HIDE|A_IS_HIDE|IS_HIDDEN|HIDE|HIDDEN)$/i.test(c)) || aCols.find(c=>/hide|hidden/i.test(c));
        const ordCol = aCols.find(c=>/^ORDERSEQ$/i.test(c));
        /* import ALL real accounts. The old ZDATA='0' filter dropped the 2 foreign-currency
           accounts that DO have transactions. ZDATA='2' rows are ignored instead: in a real import
           file all of them (group headings plus empty accounts) have zero
           transactions, and they are ignored completely. A ZDATA='2'
           row that actually has transactions is still imported, so live transactions never vanish.
           Only deleted rows are filtered here; every ignored row is reported (see skippedAssets). */
        const whereParts = [];
        if(delAssetCol) whereParts.push(`COALESCE("${delAssetCol}",0)=0`);
        const whereSql = whereParts.length ? (' WHERE ' + whereParts.join(' AND ')) : '';
        const ordSql = ordCol ? ` ORDER BY COALESCE("${ordCol}",0) ASC` : '';
        const qA = `SELECT uid,NIC_NAME,currencyUid,${balCol?`IFNULL("${balCol}",0)`:'0'},${grpCol?`"${grpCol}"`:"''"},${isCardCol?`IFNULL("${isCardCol}",0)`:'0'},${payDayCol?`IFNULL("${payDayCol}",3)`:'3'},${limCol?`IFNULL("${limCol}",0)`:'0'},${zdata1Col?`COALESCE("${zdata1Col}",'')`:"''"},${zdataCol?`COALESCE("${zdataCol}",'')`:"''"},${hideAssetCol?`COALESCE("${hideAssetCol}",0)`:'0'} FROM ASSETS${whereSql}${ordSql}`;
        const rawAssets = db.exec(qA)[0]?.values || [];
        /* ZDATA='2' rows with no transactions anywhere are ignored (reported, not shown as
           accounts): group headings plus empty accounts. Foreign ZDATA='3' rows that do have
           transactions are imported, converted to EGP at the file's own rate. */
        let _referencedAssetUids = new Set();
        try{
          /* deleted rows do not make an account "used". */
          const _ioCols = (db.exec('PRAGMA table_info("INOUTCOME")')[0]?.values||[]).map(x=>String(x[1]));
          const _delCond = _ioCols.some(c=>/^IS_DEL$/i.test(c)) ? 'COALESCE(IS_DEL,0)=0' : '1=1';
          for(const _rr of (db.exec(`SELECT assetUid FROM INOUTCOME WHERE ${_delCond} GROUP BY assetUid`)[0]?.values||[])) _referencedAssetUids.add(String(_rr[0]??'').trim());
          for(const _rr of (db.exec(`SELECT toAssetUid FROM INOUTCOME WHERE ${_delCond} AND toAssetUid IS NOT NULL AND toAssetUid<>'' GROUP BY toAssetUid`)[0]?.values||[])) _referencedAssetUids.add(String(_rr[0]??'').trim());
        }catch(_){}
        const _usableAssets = rawAssets.filter(r=>{
          const _uid=String(r[0]??'').trim(), _nm=String(r[1]||'').trim();
          if(String(r[9]??'').trim()==='2' && !_referencedAssetUids.has(_uid)){
            skippedAssets.push({name:_nm||_uid, reason:xwPick('حساب قديم/فارغ/عنوان مجموعة (ZDATA=2) — بلا أي معاملات في الملف','Old, empty or group-header account (ZDATA=2) — no transactions in the file')});
            return false;
          }
          return true;
        });
        assets = _usableAssets.map(r => {
          let parsedLim = Number(r[7]) || 0;
          if(!parsedLim && r[8]){
            const lm = String(r[8]).match(/limit\s*=\s*([\d,]+(?:\.\d+)?)/i);
            if(lm) parsedLim = Number(lm[1].replace(/,/g,'')) || 0;
          }
          /* a ZDATA1 "Limit = ..." entry (or a parsed limit) marks a
             credit card in the file itself. ZDATA2 is not a card flag.
             card-group membership alone never classifies an account
             as a credit card - accounts with no limit signal stay accounts, so
             their income is not dropped as card income. The user can still
             override the type manually in the preview. */
          const hasLimitSignal = parsedLim > 0 || /limit\s*=/i.test(String(r[8]||''));
          const isCardGrp = hasLimitSignal || Number(r[5]) === 1 || Number(r[5]) === 2;
          const isHiddenAsset = [1,'1','Y','YES','TRUE'].includes(typeof r[10]==='string'?r[10].trim().toUpperCase():r[10]);
          return [r[0], String(r[1]||'').trim(), r[2], Number(r[3])||0, isCardGrp, Number(r[6])||3, parsedLim, isHiddenAsset, groupTypeById[String(r[4]??'').trim()]];
        });
      }catch(_){
        assets = (db.exec("SELECT uid,NIC_NAME,currencyUid FROM ASSETS")[0]?.values||[]).map(r=>[r[0],r[1],r[2],0,false,3,0,false,undefined]);
      }

      let catInfoMap = Object.create(null); /* keyed by uid/category name — no prototype */
      let expTree = Object.create(null);
      let incTree = Object.create(null);
      try{
        const tables = (db.exec("SELECT name FROM sqlite_master WHERE type='table'")[0]?.values||[]).map(x=>String(x[0]));
        const catTable = tables.find(tn=>/^ZCATEGORY$/i.test(tn)) || tables.find(tn=>/^(CATEGORY|CTG)$/i.test(tn));
        if(catTable){
          const pragma = db.exec(`PRAGMA table_info("${catTable}")`)[0]?.values || [];
          const cols = pragma.map(x=>String(x[1]));
          const idCol = cols.find(c=>/^ID$/i.test(c)) || cols.find(c=>/id/i.test(c));
          const uidCol = cols.find(c=>/^uid$/i.test(c)) || idCol;
          const nameCol = cols.find(c=>/^NAME$/i.test(c)) || cols.find(c=>/name/i.test(c));
          const typeCol = cols.find(c=>/^TYPE$/i.test(c)) || cols.find(c=>/type/i.test(c));
          const pUidCol = cols.find(c=>/^pUid$/i.test(c)) || cols.find(c=>/p_?uid|parent/i.test(c));
          const delCol = cols.find(c=>/^C_IS_DEL$/i.test(c)) || cols.find(c=>/is_del/i.test(c));
          const statusCol = cols.find(c=>/^STATUS$/i.test(c));
          const ordCol = cols.find(c=>/^ORDERSEQ$/i.test(c)) || cols.find(c=>/order|seq/i.test(c));

          const qSql = `SELECT ${idCol?`"${idCol}"`:'0'}, "${uidCol}", "${nameCol}", ${typeCol?`"${typeCol}"`:'1'}, ${pUidCol?`"${pUidCol}"`:"'0'"}, ${delCol?`COALESCE("${delCol}",0)`:'0'}, ${statusCol?`COALESCE("${statusCol}",0)`:'0'} FROM "${catTable}" ORDER BY ${ordCol?`COALESCE("${ordCol}",0) ASC, `:''}${idCol?`"${idCol}"`:'1'} ASC`;
          const rows = db.exec(qSql)[0]?.values || [];
          const byKey = Object.create(null);
          const allObjs = [];
          for(const r of rows){
            const rawId = String(r[0]??'').trim();
            const rawUid = String(r[1]??'').trim();
            const nm = String(r[2]??'').trim();
            const tp = Number(r[3]);
            const rawP = String(r[4]??'').trim();
            const pu = (!rawP || rawP === '0' || rawP === '-1' || /^null$/i.test(rawP)) ? '' : rawP;
            const isDel = Number(r[5]) === 1;
            const st = Number(r[6]) || 0;
            if(!nm) continue;
            const obj = {id:rawId, uid:rawUid||rawId, name:nm, type:tp, pUid:pu, isDel, status:st};
            allObjs.push(obj);
            if(rawUid) byKey[rawUid] = obj;
            if(rawId && !byKey[rawId]) byKey[rawId] = obj;
          }
          for(const obj of allObjs){
            let parent = (obj.pUid && obj.pUid !== obj.uid && obj.pUid !== obj.id) ? byKey[obj.pUid] : null;
            if(parent && parent.pUid && parent.pUid !== parent.uid && parent.pUid !== parent.id && byKey[parent.pUid]){
              parent = byKey[parent.pUid];
            }
            const effType = parent ? parent.type : obj.type;
            const info = {
              name: obj.name,
              parentName: parent ? parent.name : '',
              doType: String(effType)
            };
            if(obj.uid) catInfoMap[obj.uid] = info;
            if(obj.id && !catInfoMap[obj.id]) catInfoMap[obj.id] = info;

            if(!obj.isDel){
              const tTree = effType === 0 ? incTree : expTree;
              if(parent){
                if(!parent.isDel){
                  tTree[parent.name] = tTree[parent.name] || [];
                  if(!tTree[parent.name].includes(obj.name)) tTree[parent.name].push(obj.name);
                }
              } else {
                tTree[obj.name] = tTree[obj.name] || [];
              }
            }
          }
        }
      }catch(err){ console.warn('MM ZCATEGORY parse:', err); }

      const ioCols = (db.exec(`PRAGMA table_info("INOUTCOME")`)[0]?.values||[]).map(x=>String(x[1]));
      const subCol = ioCols.find(c=>/^(sub_?ctg|sub_?cat|zsub|subctg)/i.test(c));
      const catNameCol = ioCols.find(c=>/^(ctg_?name|cat_?name|category_?name)/i.test(c));
      const allDescCols = ioCols.filter(c=>/^(Z?DESC(RIPTION)?|Z?MEMO|Z?DETAIL|REMARK|Z?NOTE|SUB_?CONTENT|ZDATA|MEMO_TEXT)$/i.test(c));
      const descExpr = allDescCols.length
        ? allDescCols.map(c => `COALESCE("${c}",'')`).join(" || char(10) || ")
        : "''";
      const tagCol = ioCols.find(c=>/^(U?TAG|TAGS)$/i.test(c));
      const extraSel = [
        subCol ? `"${subCol}"` : "''",
        catNameCol ? `"${catNameCol}"` : "''",
        descExpr,
        tagCol ? `"${tagCol}"` : "''"
      ].join(',');

      /* X-Wallet's own table: the plan, the commitments and instalment plans,
         which Money Manager has no place for. A file from Money Manager itself
         has no such table and simply imports without them. */
      let extra = null;
      try{
        const hasExtra = (db.exec("SELECT name FROM sqlite_master WHERE type='table' AND lower(name)='x_wallet_extra'")[0]?.values||[]).length > 0;
        if(hasExtra){
          const row = db.exec("SELECT VALUE FROM x_wallet_extra WHERE NAME='wallet-extras' LIMIT 1")[0]?.values?.[0];
          if(row && row[0]) extra = JSON.parse(String(row[0]));
        }
      }catch(err){ console.warn('X-Wallet extras:', err); }

      const _amtAccSel = ioCols.some(c=>/^AMOUNT_ACCOUNT$/i.test(c)) ? '"AMOUNT_ACCOUNT"' : "''";
      let tx = db.exec(`SELECT uid,assetUid,toAssetUid,ZDATE,DO_TYPE,ZMONEY,ZCONTENT,ctgUid,currencyUid,WDATE,txUidTrans,${extraSel},${_amtAccSel} FROM INOUTCOME WHERE COALESCE(IS_DEL,0)=0 AND DO_TYPE<>'4' ORDER BY CASE WHEN DO_TYPE='3' THEN 0 ELSE 1 END`)[0]?.values || [];
      // Compute real balance per active asset from INOUTCOME (including DO_TYPE 0,1,3,4,7,8)
      const assetNetRaw = new Map(); /* keyed totals use a Map, not a plain object */
      try{
        const hasAmtAcc = ioCols.some(c=>/^AMOUNT_ACCOUNT$/i.test(c));
        const hasCdm = ioCols.some(c=>/^CARDDIVIDMONTH$/i.test(c));
        const cardUidSet = new Set(assets.filter(a=>!!a[4]).map(a=>String(a[0])));
        const balRows = db.exec(`SELECT assetUid, DO_TYPE, ZMONEY, ${hasAmtAcc?'AMOUNT_ACCOUNT':'ZMONEY'}, ${hasCdm?"COALESCE(CARDDIVIDMONTH,'')":"''"} FROM INOUTCOME WHERE COALESCE(IS_DEL,0)=0`)[0]?.values || [];
        for(const br of balRows){
          const aUid = br[0]; if(!aUid) continue;
          if(cardUidSet.has(String(aUid)) && String(br[4]||'') === '10001') continue;
          const k = String(br[1]);
          const rawV = Number(br[3] !== null && br[3] !== '' ? br[3] : br[2]) || 0;
          const _netKey = String(aUid);
          if(k === '0') assetNetRaw.set(_netKey, (assetNetRaw.get(_netKey)||0) + rawV);
          else if(k === '4' || k === '7') assetNetRaw.set(_netKey, (assetNetRaw.get(_netKey)||0) + Math.abs(rawV));
          else if(k === '1' || k === '3' || k === '8') assetNetRaw.set(_netKey, (assetNetRaw.get(_netKey)||0) - Math.abs(rawV));
        }
      }catch(_){}
      assets = assets.map(a => {
        /* A BALANCE-style column already holds the CURRENT balance, so the
           movements must not be added on top of it (that double-counted
           them: displayed = BALANCE + net). Files without such a column
           carry no stored balance, so the target is the movements' net. */
        const computedBal = _mmHasBalCol
          ? round2(Number(a[3])||0)
          : round2((Number(a[3])||0) + (assetNetRaw.get(String(a[0]))||0));
        return [a[0], a[1], a[2], computedBal, a[4], a[5], a[6], !!a[7], a[8]];
      });
      mmPending = {assets, tx, catInfoMap, expTree, incTree, currencyMap, currencyTableWarning, skippedAssets, sourceFingerprint, extra, fileName:String(file.name||'Money Manager backup').slice(0,160)};

      const totalCats = Object.keys(expTree).length + Object.keys(incTree).length;
      const totalSubs = Object.values(expTree).reduce((s,a)=>s+a.length,0) + Object.values(incTree).reduce((s,a)=>s+a.length,0);
      const currencyWarningNote = currencyTableWarning ? `<div class="hint" style="color:var(--red)">⚠ ${esc(currencyTableWarning)}</div>` : '';
      const fxNote = fxSummary.length ? `<div class="hint" style="color:var(--blue)">${xwPick('أسعار الصرف المسجلة: ','Recorded exchange rates: ')}<b>${esc(fxSummary.join(' | '))}</b></div>` : '';
      const skippedNote = skippedAssets.length ? `<details class="fold" style="margin:4px 0"><summary style="font-size:.75rem;color:var(--muted);cursor:pointer">${xwPick('تم تجاهل '+skippedAssets.length+' صفوف ليست حسابات مستخدمة', skippedAssets.length+' rows that are not used accounts were ignored')}</summary><div style="font-size:.72rem;color:var(--muted);padding:4px 2px">${esc(skippedAssets.map(s=>s.name+' ('+s.reason+')').join(xwPick('، ', ', ')))}</div></details>` : '';
      /* an account whose currency has no exchange rate in the file was marked for
         exclusion with no written reason . Name the reason on the account
         itself and in a summary line, the same way skipped rows are reported. */
      const noRateAssets = assets.filter(a=>!detectCurrencyCodeAndRate(a[2], currencyMap).supported)
        .map(a=>({name:String(a[1]||'حساب'), code:detectCurrencyCodeAndRate(a[2], currencyMap).code}));
      const noRateNote = noRateAssets.length ? `<details class="fold" style="margin:4px 0"><summary style="font-size:.75rem;color:var(--red);cursor:pointer">${xwPick('تم استبعاد '+noRateAssets.length+' حساب لعملة غير معروفة أو من غير سعر صرف في الملف', noRateAssets.length+' accounts excluded: unknown currency or no exchange rate in the file')}</summary><div style="font-size:.72rem;color:var(--muted);padding:4px 2px">${esc(noRateAssets.map(x=>x.name+' '+xwPick('(عملة '+x.code+' غير معروفة أو من غير سعر صرف في الملف — مستبعد)','(currency '+x.code+' unknown or has no exchange rate in the file — excluded)')).join(xwPick('، ', ', ')))}</div></details>` : '';
      const accListHtml = assets.map((a,i)=>{
          const cInfo = detectCurrencyCodeAndRate(a[2], currencyMap);
          return `<div style="display:grid;grid-template-columns:auto 1fr;gap:8px;align-items:center;padding:8px 0;border-bottom:1px solid var(--line)"><input type="checkbox" class="mmasset" value="${i}" ${cInfo.supported?'checked':'disabled'}><div><b style="font-size:.78rem">${esc(a[1]||xwPick('حساب','Account'))}</b><small style="display:block;color:var(--muted);font-size:.66rem">${esc(cInfo.code)} · ${xwPick('رصيد: ','Balance: ')}${esc(String(a[3]??0))}</small>${cInfo.supported?'':`<small style="display:block;color:var(--red);font-size:.66rem">${xwPick('عملة '+cInfo.code+' غير معروفة أو من غير سعر صرف في الملف — مستبعد من الاستيراد','Currency '+cInfo.code+' is unknown or has no exchange rate in the file — excluded from the import')}</small>`}${a[7]?`<small style="display:block;color:var(--muted);font-size:.66rem">${xwPick('مخفي في Money Manager — سيُستورد مخفياً','Hidden in Money Manager — will be imported hidden')}</small>`:''}${a[4]?`<small style="display:block;color:var(--muted);font-size:.66rem">${xwPick('بطاقة ائتمان · الحد من الملف: ','Credit card · Limit from file: ')}${(Number(a[6])||0)>0?esc(String(a[6])):xwPick('غير موجود في الملف','Not in file')}${xwPick(' · المديونية: ',' · Debt: ')}${esc(String(Math.abs(Number(a[3])||0)))}</small>`:''}${mmTypeSelect(i, cInfo.supported ? mmDefaultType(a[1],a[2],!!a[4],a[8]) : 'skip')}</div></div>`;
        }).join('');

      /* restoring an .mmbak onto a wallet that already has data adds to it;
         say so before the user presses استيراد. */
      const extrasNote = extra
        ? `<div class="hint" style="color:var(--mint)">${xwPick('الملف فيه كمان الخطة والالتزامات والأقساط، وهترجع مع الاسترجاع.','This file also carries the plan, commitments and instalment plans; they come back with the restore.')}</div>`
        : '';
      const existingDataNote = ((state.accounts||[]).length || (state.transactions||[]).length)
        ? `<div class="hint" style="color:#ffbd69">${xwPick('عندك بيانات بالفعل: الاستيراد هيستبدل الحسابات والكروت والحركات والأقساط الحالية بمحتوى الملف، ونقطة استعادة بتتحفظ قبلها.','This wallet already has data: importing replaces the current accounts, cards, transactions and instalments with the file, after saving a restore point.')}</div>`
        : '';
      out.innerHTML = extrasNote + existingDataNote + `<p class="hint">${xwPick('تم العثور على ','Found ')}<b>${assets.length}</b> ${xwPick('حساب وبطاقة، ','accounts and cards, ')}<b>${tx.length}</b> ${xwPick('حركة، ','transactions, ')}<b>${totalCats}</b> ${xwPick('قسم رئيسي، و','main categories, and ')}<b>${totalSubs}</b> ${xwPick('قسم فرعي','subcategories')}</p>` +
        currencyWarningNote + fxNote + skippedNote + noRateNote +
        `<label style="display:flex;align-items:center;gap:8px;font-size:.75rem;color:var(--mint);margin:8px 0;cursor:pointer;direction:rtl;text-align:right"><input type="checkbox" id="mmReplaceCatsChk" checked><span>مطابقة واستبدال الأقسام بأقسام Money Manager وتحديث المعاملات</span></label>` +
        `<details class="fold" style="margin:8px 0"><summary><span class="ic-txt"><i>☑</i><span>${xwPick('تحديد الحسابات','Select accounts')} (${assets.length})</span></span><span class="fold-arrow">▼</span></summary><div class="fold-body" style="padding:4px 10px">${accListHtml}</div></details>` +
        `<button type="button" class="mm-import-outline-btn" onclick="commitMmbakRestore()">استرجاع</button>`;
  }catch(err){ if(out) out.textContent = xwPick('تعذر قراءة الملف: ','Could not read the file: ') + (err?.message||err); mmPending=null; }
  finally{try{db?.close();}catch(_){}}
}

/* Restores the plan, the commitments and the instalment plans that travel in
   the file's own x_wallet_extra table, remapping the card/account ids the
   import just created. */
function mmbakApplyExtras(extra, ctx){
  if(!extra || typeof extra !== 'object') return 0;
  const copy = value => JSON.parse(JSON.stringify(value));
  const cardIdOf = uid => {
    const card = ctx.cardMap.get(String(uid || ''));
    return card ? card.id : null;
  };
  const accountIdOf = uid => ctx.map.get(String(uid || '')) || null;
  let applied = 0;
  if(extra.plan && typeof extra.plan === 'object'){
    state.planConfig = extra.plan.config && typeof extra.plan.config === 'object' ? copy(extra.plan.config) : {};
    state.planMonths = extra.plan.months && typeof extra.plan.months === 'object' ? copy(extra.plan.months) : {};
    state.planGrid = (extra.plan.grid && Array.isArray(extra.plan.grid.cols) && Array.isArray(extra.plan.grid.rows)) ? copy(extra.plan.grid) : null;
    applied++;
  }
  if(Array.isArray(extra.commitments)){ state.commitments = copy(extra.commitments); applied++; }
  if(Array.isArray(extra.commitmentPayments)){ state.commitmentPayments = copy(extra.commitmentPayments); applied++; }
  if(Array.isArray(extra.cardOps)){
    const ops = [];
    for(const op of extra.cardOps){
      const cardId = cardIdOf(op?.cardUid);
      if(!cardId) continue;
      const row = copy(op);
      delete row.cardUid;
      row.cardId = cardId;
      ops.push(row);
    }
    state.cardOps = ops;
    /* the balance in ASSETS already includes what these instalments owe */
    for(const card of (state.cards||[])){
      const owed = typeof cardOpsOutstandingFor === 'function' ? cardOpsOutstandingFor(card.id) : 0;
      if(owed) card.balance = round2((Number(card.balance)||0) - owed);
    }
    applied++;
  }
  /* V15.3.267: ملفنا بيحمل المستحق الحقيقي لكل بطاقة جوه x_wallet_extra.
     بنستخدمه بعد ما العمليات اتحمّلت، فالبطاقة اللي حدها صفر/غير معروف
     (المتاح بتاعها 0 في ASSETS) بترجع بدينها الصح بدل ما يضيع.
     ملفات ماني مانجير مفيهاش extra فبتتقرا زي ما هي. */
  if(Array.isArray(extra.cards)){
    for(const rec of extra.cards){
      const card = ctx.cardMap.get(String(rec && rec.uid || ''));
      if(!card) continue;
      const owed = Number(rec.owed);
      if(!isFinite(owed)) continue;
      const ops = typeof cardOpsOutstandingFor === 'function' ? cardOpsOutstandingFor(card.id) : 0;
      card.balance = round2(owed - ops);
    }
    applied++;
  }
  if(Array.isArray(extra.cardPayments)){
    const rows = [];
    for(const payment of extra.cardPayments){
      const row = copy(payment);
      delete row.cardUid;
      row.cardId = cardIdOf(payment?.cardUid) || null;
      if(row.accountId) row.accountId = accountIdOf('xwa-' + String(row.accountId)) || row.accountId;
      rows.push(row);
    }
    state.cardPayments = rows;
    applied++;
  }
  if(extra.salary && typeof extra.salary === 'object'){
    state.salaryConfig = extra.salary.config && typeof extra.salary.config === 'object' ? copy(extra.salary.config) : {};
    state.salaryMonths = extra.salary.months && typeof extra.salary.months === 'object' ? copy(extra.salary.months) : {};
    applied++;
  }
  for(const key of ['budgets','goals','goalMovements','recurringRules']){
    if(Array.isArray(extra[key])){ state[key] = copy(extra[key]); applied++; }
  }
  if(extra.prefs && typeof extra.prefs === 'object'){
    state.prefs = state.prefs || {};
    for(const key of ['lang','userName','defaultAccount']){
      if(extra.prefs[key] !== undefined) state.prefs[key] = extra.prefs[key];
    }
    applied++;
  }
  return applied;
}

/* Restoring a file replaces the wallet's financial data, so the user confirms it
   first. A file with X-Wallet's own table brings the plan and the commitments
   back too; a plain Money Manager file leaves them as they are. */
function commitMmbakRestore(){
  if(!mmPending) return;
  const withExtras = !!mmPending.extra;
  showAppConfirm(
    'استرجاع من ملف',
    withExtras
      ? 'الحسابات والكروت والحركات والأقسام الحالية هتتمسح وتتحل مكانها محتويات الملف، ومعاها الخطة والالتزامات والأقساط والإعدادات اللي في النسخة. نقطة استعادة بتتحفظ قبلها.'
      : 'الحسابات والكروت والحركات والأقسام الحالية هتتمسح وتتحل مكانها محتويات الملف. الخطة والالتزامات مش موجودة في ملفات ماني مانجير وهتفضل زي ما هي. نقطة استعادة بتتحفظ قبلها.',
    ()=>commitMmbakDirect({replace:true}),
    true
  );
}

async function commitMmbakDirect(options){
  const replace = options?.replace !== false;
  if(!mmPending) return;
  const currentPending=mmPending;
  let chosen=[...document.querySelectorAll('.mmasset:checked')].map(x=>Number(x.value));
  if(!chosen.length) return toast('اختر حسابًا واحدًا على الأقل');
  chosen=chosen.filter(i=>{
    const a=currentPending.assets[i];if(!a)return false;
    const cInfo=detectCurrencyCodeAndRate(a[2],currentPending.currencyMap||{});
    const selectedType=document.querySelector(`.mmtype[data-index="${i}"]`)?.value||mmDefaultType(a[1],a[2],!!a[4],a[8]);
    return cInfo.supported&&selectedType!=='skip';
  });
  if(!chosen.length) return toast('لا توجد حسابات قابلة للاستيراد. راجع العملة وسعر الصرف ونوع الحساب.');
  const from=val('mmFrom')||'0000-01-01',dateTo=val('mmTo')||'9999-12-31';
  if(from>dateTo) return toast('فترة الاستيراد غير صالحة: تاريخ البداية بعد تاريخ النهاية');
  const replaceCats=!!document.getElementById('mmReplaceCatsChk')?.checked;
  const fingerprint=String(currentPending.sourceFingerprint||'');
  const importKey=[fingerprint||'unfingerprinted',chosen.map(i=>String(currentPending.assets[i]?.[0]??'')).sort().join(','),from,dateTo,replaceCats?'replace-cats':'merge-cats'].join('|');
  state.importBatches=Array.isArray(state.importBatches)?state.importBatches:[];
  if(!replace && state.importBatches.some(x=>x.importKey===importKey)) return toast('تم استيراد هذا الملف بنفس الحسابات والفترة والإعدادات من قبل؛ لم تتم إضافة بيانات مكررة');
  let previousState;
  try{
    if(typeof flushLiveDatabaseWrites==='function') await flushLiveDatabaseWrites();
    previousState=JSON.parse(JSON.stringify(state));
    if(typeof createPreRestoreSnapshot==='function') await createPreRestoreSnapshot('قبل الاستيراد من Money Manager');
    const rollbackSnapshots=Array.isArray(_autoSnapshotsMemory)?JSON.parse(JSON.stringify(_autoSnapshotsMemory)):[];
    state=JSON.parse(JSON.stringify(previousState));
    state.importBatches=Array.isArray(state.importBatches)?state.importBatches:[];
    /* a restore replaces what Money Manager can describe; everything else
       (plan, commitments, goals, settings) is left untouched. */
    if(replace){
      state.accounts=[];state.cards=[];state.cardOps=[];state.cardPayments=[];
      state.transactions=[];state.ledger=[];state.cancelledTransactions=[];
      state.categories=[];state.incomeCategories=[];
      state.categoryTree={expense:{},income:{}};
      state.categoryTombstones={expense:{main:[],sub:{}},income:{main:[],sub:{}}};
    }

    if(replaceCats&&(Object.keys(currentPending.expTree||{}).length||Object.keys(currentPending.incTree||{}).length)){
      state.categoryTree={expense:nullProtoCopy(JSON.parse(JSON.stringify(currentPending.expTree||{}))),income:nullProtoCopy(JSON.parse(JSON.stringify(currentPending.incTree||{})))};
      state.categories=Object.keys(state.categoryTree.expense);
      state.incomeCategories=Object.keys(state.categoryTree.income);
      syncCategoryTrees(); /* replaced tree must respect category tombstones */
    }else{
      syncCategoryTrees();
      for(const [main,subs] of Object.entries(currentPending.expTree||{})){
        state.categoryTree.expense[main]=[...new Set([...(state.categoryTree.expense[main]||[]),...subs])];
        if(!state.categories.includes(main))state.categories.push(main);
      }
      for(const [main,subs] of Object.entries(currentPending.incTree||{})){
        state.categoryTree.income[main]=[...new Set([...(state.categoryTree.income[main]||[]),...subs])];
        if(!state.incomeCategories.includes(main))state.incomeCategories.push(main);
      }
    }

    const map=new Map(),cardMap=new Map(),assetCurMap=new Map(),newAccounts=[],newCards=[];
    for(const i of chosen){
      const a=currentPending.assets[i],name=String(a[1]||'حساب').trim(),currency=String(a[2]||'');
      const cInfo=detectCurrencyCodeAndRate(currency,currentPending.currencyMap||{});if(!cInfo.supported)continue;
      const type=document.querySelector(`.mmtype[data-index="${i}"]`)?.value||mmDefaultType(name,currency,!!a[4],a[8]);if(type==='skip')continue;
      const openingEgp=round2((Number(a[3])||0)*cInfo.rate);
      if(type==='card'){
        const resolvedC=resolveMmbakCard(a,name,openingEgp,state.cards,newCards,fingerprint);
        cardMap.set(a[0],resolvedC.card);
        assetCurMap.set(a[0],cInfo);
      } else {
        const resolved=resolveMmbakAccount(a,name,type,openingEgp,state.accounts,newAccounts,fingerprint);
        map.set(a[0],resolved.account.id);assetCurMap.set(a[0],cInfo);
      }
    }
    const txs=[],seenTransferKeys=new Set(),skippedTransferKeys=new Set();
    let skippedTransferCount=0; /* transfers whose destination is not an imported account */
    const existingTxById=new Map(state.transactions.map(x=>[String(x.id),x]));
    const seen=new Set([...state.transactions,...state.ledger].map(x=>String(x.id)));
    let fxConvertedCount=0,duplicateCount=0,unsupportedCount=0,skippedCardCardCount=0,skippedCardIncomeCount=0,adjustCount=0;
    let skippedZeroAmountCount=0,skippedUnknownTypeCount=0,skippedNonImportedAccountCount=0,skippedOutOfPeriodCount=0,openingRowCount=0;
    for(const r of currentPending.tx){
      const [uid,asset,to,date,kind,money,content,cat,currency,wdate,txUidTrans,subCtgRaw,catNameRaw,descRaw,tagRaw,amtAccRaw]=r;
      const isFromCard=cardMap.has(asset);const isToCard=cardMap.has(to);if(!map.has(asset)&&!isFromCard){skippedNonImportedAccountCount++;continue;}
      const rawMoney=Math.abs(Number(money)||0);if(!rawMoney){skippedZeroAmountCount++;continue;}
      const assetCurInfo=assetCurMap.get(asset)||{code:'EGP',rate:1,supported:true};
      const effCur=resolveMmbakTransactionCurrency(currency,currentPending.currencyMap||{},assetCurInfo);
      if(!effCur.supported){unsupportedCount++;continue;}
      /*  FX (fixed): the EGP amount is decided from the SOURCE account's currency
         (assetCurInfo), never from the row's currencyUid. AMOUNT_ACCOUNT is always the amount in
         the row's asset currency; ZMONEY is what the user typed. For transfers the row's
         currencyUid can be the DESTINATION's currency (an EGP to foreign-currency transfer carries
         the foreign currency code), so the previous version treated an EGP amount as a foreign
         amount and inflated it by the file rate, and inflated transfers to foreign accounts the
         same way. Rule: source account EGP → EGP = AMOUNT_ACCOUNT as-is. Source account foreign →
         ZMONEY==AMOUNT_ACCOUNT means typed in the account currency (EGP = AMOUNT_ACCOUNT x file
         rate); ZMONEY/AMOUNT_ACCOUNT ~= file rate means typed in EGP (EGP = ZMONEY as-is);
         anything else → EGP = AMOUNT_ACCOUNT x file rate (AMOUNT_ACCOUNT is in the source
         currency, so this is safe). */
      let n, _convertedFx=false;
      const _amtAcc=Math.abs(Number(amtAccRaw)||0);
      const _srcRate=Number(assetCurInfo.rate)||1;
      if(_amtAcc>0 && _srcRate>1){
        const _ratio=rawMoney/_amtAcc;
        if(Math.abs(_ratio-1)>0.02 && Math.abs(_ratio/_srcRate-1)<0.5){ n=round2(rawMoney); }
        else { n=round2(_amtAcc*_srcRate); }
      } else {
        n=round2(_amtAcc>0?_amtAcc:rawMoney);
      }
      if(n!==rawMoney)_convertedFx=true;
      if(_convertedFx)fxConvertedCount++;
      let ds=String(wdate||'').slice(0,10);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(ds)){
        const raw=Number(date);ds=Number.isFinite(raw)&&raw>100000000000?localDateISO(new Date(raw)):String(date).slice(0,10);
      }
      if(!mmIsValidCalendarDate(ds)||ds<from||ds>dateTo){skippedOutOfPeriodCount++;continue;}
      const mmTm=mmbakTimeOf(wdate,date,ds);
      /* Money Manager's "Modify balance" row (ctgUid -4) changes an account's
         balance; it is never income or expense. Our own .mmbak export writes an
         account's opening balance as one of these rows, so it comes back as the
         opening it was. */
      if(String(cat??'').trim()==='-4'){
        if(/^(رصيد افتتاحي|opening balance)$/i.test(String(content??'').trim())){openingRowCount++;continue;}
        if(!isFromCard && map.has(asset)){
          const signedDelta=String(kind)==='0'?n:-n;
          adjustCount++;
          state.ledger.push({id:'mm-'+(fingerprint?fingerprint.slice(0,12)+'-':'')+String(uid),type:'adjust',from:map.get(asset),delta:signedDelta,amount:n,date:ds,time:mmTm,note:String(content||'').trim()||'تسوية رصيد',description:String(descRaw||'').trim(),currency:'EGP',importSource:'mmbak',importSourceFingerprint:fingerprint||undefined});
        }
        continue;
      }
      const t=String(kind)==='1'?'expense':String(kind)==='0'?'income':(String(kind)==='3'||String(kind)==='4')?'transfer':(String(kind)==='7'||String(kind)==='8')?'adjust':null;
      if(!t){skippedUnknownTypeCount++;continue;}
      const transferKey=t==='transfer'?String(txUidTrans||uid):'';
      if(t==='transfer'&&seenTransferKeys.has(transferKey))continue;
      /* a transfer is only marked processed AFTER it is actually recorded (below).
         The old code marked it here, so a card→account transfer whose first row recorded nothing
         also silenced its second row — 183 transfers vanished entirely. */
      if(t==='transfer'&&!map.has(to)&&!isToCard){ if(!skippedTransferKeys.has(transferKey)){skippedTransferKeys.add(transferKey);skippedTransferCount++;} continue; }
      /* transfer between two cards has no ledger representation in the app (the ledger
         moves money between accounts; a card's balance already includes both rows of the transfer,
         so nothing is lost). Count it explicitly instead of letting its second row collide with the
         first row's id and be misreported as a "duplicate" — that is what the old count of 10 was. */
      if(t==='transfer'&&isFromCard&&isToCard){ if(!skippedTransferKeys.has(transferKey)){skippedTransferKeys.add(transferKey);skippedCardCardCount++;} seenTransferKeys.add(transferKey); continue; }
      const rawCatKey=String(cat??'').trim(),rawSubKey=String(subCtgRaw??'').trim(),rawCatName=String(catNameRaw??'').trim();
      const catObj=rawCatKey?currentPending.catInfoMap[rawCatKey]:null;
      const subObj=rawSubKey?currentPending.catInfoMap[rawSubKey]:null;
      const nameObj=rawCatName?currentPending.catInfoMap[rawCatName]:null;
      const cleanMemo=String(content??'').trim(),isMemoUuid=/^[0-9a-f-]{16,}$/i.test(cleanMemo);
      let usableMemo=(cleanMemo&&!isMemoUuid)?cleanMemo:'';
      const cleanDesc=String(descRaw??'').trim(),cleanTag=String(tagRaw??'').trim(),descParts=[];
      if(cleanDesc&&!/^[0-9a-f-]{16,}$/i.test(cleanDesc))descParts.push(cleanDesc);
      if(cleanTag&&!/^[0-9a-f-]{16,}$/i.test(cleanTag))descParts.push('#'+cleanTag);
      if(_convertedFx && (effCur.code==='USD'||effCur.code==='CNY')){
        const fxTag=`[${fmt(rawMoney)} ${effCur.code}]`;
        usableMemo=usableMemo?`${usableMemo} ${fxTag}`:fxTag;
        descParts.push(`العملة الأصلية: ${fmt(rawMoney)} ${effCur.code}`);
      }
      let mainCat='',subCat='';
      if(subObj){mainCat=subObj.parentName||(catObj?(catObj.parentName||catObj.name):subObj.name);subCat=(subObj.name&&subObj.name!==mainCat)?subObj.name:'';}
      else if(catObj){mainCat=catObj.parentName||catObj.name;subCat=catObj.parentName?catObj.name:'';}
      else if(nameObj){mainCat=nameObj.parentName||nameObj.name;subCat=nameObj.parentName?nameObj.name:'';}
      else if(rawCatName&&!/^\d+$/.test(rawCatName)&&!/^[0-9a-f-]{16,}$/i.test(rawCatName))mainCat=rawCatName;
      else if(rawCatKey&&!/^\d+$/.test(rawCatKey)&&!/^[0-9a-f-]{16,}$/i.test(rawCatKey))mainCat=rawCatKey;
      else mainCat='أخرى';
      const targetTree=t==='income'?state.categoryTree.income:state.categoryTree.expense;
      const targetList=t==='income'?state.incomeCategories:state.categories;
      if((t==='expense'||t==='income')&&mainCat){if(!targetTree[mainCat])targetTree[mainCat]=[];if(!targetList.includes(mainCat))targetList.push(mainCat);if(subCat&&!targetTree[mainCat].includes(subCat))targetTree[mainCat].push(subCat);}
      const sourceUid=t==='transfer'?transferKey:String(uid);
      const id='mm-'+(fingerprint?fingerprint.slice(0,12)+'-':'')+sourceUid;
      if(seen.has(id)){
        if(t==='transfer')seenTransferKeys.add(transferKey);
        duplicateCount++;
        /* only fills a missing time; nothing else on the existing record is touched */
        if(mmTm){const ex=existingTxById.get(id)||state.ledger.find(x=>String(x.id)===id);if(ex&&!ex.time)ex.time=mmTm;}
        // Re-import never overwrites user edits to an already imported transaction.
        continue;
      }
      seen.add(id);
      if(isFromCard && t==='expense'){
        const cObj = cardMap.get(asset);
        txs.push({id,type:'card_purchase',title:usableMemo||('شراء بالبطاقة - '+mainCat),description:descParts.join('\n'),category:mainCat,subCategory:subCat,amount:n,currency:'EGP',exchangeRateAtCreation:1,date:ds,time:mmTm,accountId:null,accountLabel:cObj.name,source:'card-purchase:mm-'+String(uid),importSource:'mmbak',importSourceFingerprint:fingerprint||undefined,importSourceId:String(uid)});
      } else if(isFromCard && t==='income'){
        /* income on a card (refund/cashback rows in an import file) has no transaction
           type in the app — the card's imported balance already includes it, so it is counted here
           instead of vanishing silently. */
        skippedCardIncomeCount++;
      } else if(t==='transfer' && isToCard && map.has(asset)){
        const cObj = cardMap.get(to);
        txs.push({id,type:'credit_payment',title:usableMemo||('سداد بطاقة ('+cObj.name+')'),description:descParts.join('\n'),category:'سداد بطاقة',subCategory:'',amount:n,currency:'EGP',exchangeRateAtCreation:1,date:ds,time:mmTm,accountId:map.get(asset),accountLabel:cObj.name,source:'card-payment',importSource:'mmbak',importSourceFingerprint:fingerprint||undefined,importSourceId:String(uid)});
        seenTransferKeys.add(transferKey);
      } else if(t==='transfer' && isFromCard && map.has(to)){
        /* card → account (cash advance). Recorded exactly once as a ledger transfer from
           the card to the account: the account side is raised by the ledger entry, and the card side
           is already inside the card's imported balance (its net includes the outgoing row), so no
           extra card op is added — that would double-count the debt. */
        const cObj = cardMap.get(asset);
        txs.push({id,type:'transfer',title:usableMemo||('تحويل من بطاقة ('+cObj.name+')'),description:descParts.join('\n'),category:'تحويل',subCategory:'',amount:n,currency:'EGP',exchangeRateAtCreation:1,date:ds,time:mmTm,accountId:cObj.id,accountLabel:cObj.name,toAccountId:map.get(to),importSource:'mmbak',importSourceFingerprint:fingerprint||undefined,importSourceId:String(uid)});
        seenTransferKeys.add(transferKey);
      } else if(!isFromCard && t==='adjust'){
        const signedDelta = String(kind)==='7' ? n : -n;
        adjustCount++;
        state.ledger.push({id,type:'adjust',from:map.get(asset),delta:signedDelta,amount:n,date:ds,time:mmTm,note:usableMemo||'تسوية رصيد',description:descParts.join('\n'),currency:'EGP',importSource:'mmbak',importSourceFingerprint:fingerprint||undefined});
      } else if(!isFromCard){
        txs.push({id,type:t,title:usableMemo,description:descParts.join('\n'),category:mainCat,subCategory:subCat,amount:n,currency:'EGP',exchangeRateAtCreation:1,date:ds,time:mmTm,accountId:map.get(asset),toAccountId:t==='transfer'?map.get(to):null,importSource:'mmbak',importSourceFingerprint:fingerprint||undefined,importSourceId:String(uid)});
        if(t==='transfer')seenTransferKeys.add(transferKey);
      }
    }
    const targetBalancesByAccId = new Map();
    for(const a of newAccounts){ targetBalancesByAccId.set(String(a.id), round2(Number(a.opening)||0)); a.opening = 0; }
    state.accounts.push(...newAccounts);
    if(newCards.length){ state.cards = state.cards || []; state.cards.push(...newCards); }
    state.transactions.push(...txs.filter(x=>x.type!=='transfer'));
    state.ledger.push(...txs.filter(x=>x.type==='transfer').map(x=>({id:x.id,type:'transfer',from:x.accountId,to:x.toAccountId,amount:x.amount,fee:0,date:x.date,time:x.time||'',note:x.title,description:x.description||'',currency:'EGP',importSource:'mmbak',importSourceFingerprint:fingerprint||undefined})));
    /* The plan, commitments and instalment plans travel in the file's own
       x_wallet_extra table; a Money Manager file has none of it. */
    const extrasApplied = mmbakApplyExtras(currentPending.extra, { cardMap, map });
    // Exact mathematical calibration so accountBalance(a) matches Money Manager to the exact piaster!
    for(const a of newAccounts){
      const targetBal = targetBalancesByAccId.get(String(a.id)) || 0;
      const computedFromHistory = typeof accountBalance === 'function' ? accountBalance(a) : 0;
      a.opening = round2(targetBal - computedFromHistory);
    }
    /* accounts excluded for a currency with no exchange rate in the file are
       reported after import too (count in the summary, names+reason on expand), not silently. */
    const noRateExcluded = (currentPending.assets||[]).filter(a=>!detectCurrencyCodeAndRate(a[2],currentPending.currencyMap||{}).supported)
      .map(a=>({name:String(a[1]||'حساب'), code:detectCurrencyCodeAndRate(a[2],currentPending.currencyMap||{}).code}));
    const batch={id:uid('import-batch'),extras:extrasApplied,source:'mmbak',fileName:currentPending.fileName||'Money Manager backup',sourceFingerprint:fingerprint,importKey,importedAt:new Date().toISOString(),accountCount:newAccounts.length,transactionCount:txs.length,duplicateCount,unsupportedCount,skippedAccounts:[...(currentPending.skippedAssets||[]).map(s=>s.name+' ('+s.reason+')'),...noRateExcluded.map(x=>x.name+' (عملة '+x.code+' غير معروفة أو من غير سعر صرف في الملف — مستبعد)')],skippedTransferCount,skippedCardCardCount,skippedCardIncomeCount,skippedZeroAmountCount,skippedUnknownTypeCount,skippedNonImportedAccountCount,skippedOutOfPeriodCount,currencyTableWarning:currentPending.currencyTableWarning||'',dateFrom:from,dateTo,selectedSourceAccountIds:chosen.map(i=>String(currentPending.assets[i][0])),categoriesReplaced:replaceCats};
    state.importBatches.unshift(batch);state.importBatches=state.importBatches.slice(0,100);
    /* sync again after imported transactions are in, before persisting,
       so a tombstoned category re-added by the import tree/tx loop does not
       reappear in the saved state until the next reload. */
    syncCategoryTrees();
    if(typeof auditRecord==='function')auditRecord('استيراد','Money Manager',batch.id,null,{fileName:batch.fileName,accountCount:batch.accountCount,transactionCount:batch.transactionCount,duplicateCount,unsupportedCount,sourceFingerprint:fingerprint});
    if(typeof commitCriticalWalletState==='function') await commitCriticalWalletState(previousState,rollbackSnapshots,'استيراد Money Manager');
    else if(typeof persist==='function') persist();
    mmPending=null;
    if(typeof applyPreferences==='function')applyPreferences();if(typeof renderAll==='function')renderAll();
    const preview=document.getElementById('mmbakPreview');
    if(preview)preview.innerHTML=xwPick(`<div class="hint" style="color:var(--mint)">✓ تم استيراد <b>${newAccounts.length}</b> حساب و<b>${newCards.length}</b> بطاقة: <b>${txs.filter(x=>x.type!=='transfer').length}</b> معاملة و<b>${txs.filter(x=>x.type==='transfer').length}</b> تحويل و<b>${adjustCount}</b> تسوية رصيد، وتجاوز <b>${duplicateCount}</b> مكررة، منها <b>${fxConvertedCount}</b> محولة من USD/CNY إلى EGP.</div>`,
        `<div class="hint" style="color:var(--mint)">✓ Imported <b>${newAccounts.length}</b> accounts and <b>${newCards.length}</b> cards: <b>${txs.filter(x=>x.type!=='transfer').length}</b> transactions, <b>${txs.filter(x=>x.type==='transfer').length}</b> transfers and <b>${adjustCount}</b> balance adjustments, skipped <b>${duplicateCount}</b> duplicates, <b>${fxConvertedCount}</b> of them converted from USD/CNY to EGP.</div>`) + ((currentPending.skippedAssets||[]).length?`<details class="fold" style="margin:4px 0"><summary style="font-size:.75rem;color:var(--muted);cursor:pointer">${xwPick('تم تجاهل '+(currentPending.skippedAssets||[]).length+' صفوف ليست حسابات مستخدمة', (currentPending.skippedAssets||[]).length+' rows that are not used accounts were ignored')}</summary><div style="font-size:.72rem;color:var(--muted);padding:4px 2px">${esc((currentPending.skippedAssets||[]).map(s=>s.name).join(xwPick('، ', ', ')))}</div></details>`:'') + (noRateExcluded.length?`<details class="fold" style="margin:4px 0"><summary style="font-size:.75rem;color:var(--red);cursor:pointer">${xwPick('تم استبعاد '+noRateExcluded.length+' حساب لعملة غير معروفة أو من غير سعر صرف في الملف', noRateExcluded.length+' accounts excluded: unknown currency or no exchange rate in the file')}</summary><div style="font-size:.72rem;color:var(--muted);padding:4px 2px">${esc(noRateExcluded.map(x=>x.name+' '+xwPick('(عملة '+x.code+' غير معروفة أو من غير سعر صرف في الملف — مستبعد)','(currency '+x.code+' unknown or has no exchange rate in the file — excluded)')).join(xwPick('، ', ', ')))}</div></details>`:'') + (skippedTransferCount?`<div class="hint">${xwPick('تحويلات لم تُسجَّل لأن وجهتها ليست حساباً مستورداً: ','Transfers not recorded because the destination is not an imported account: ')}<b>${skippedTransferCount}</b></div>`:'') + (skippedCardCardCount?`<div class="hint">${xwPick('تحويلات بين بطاقتين لم تُسجَّل كحركة (رصيد البطاقتين يشملها أصلاً): ','Card-to-card transfers were not recorded as entries (both card balances already include them): ')}<b>${skippedCardCardCount}</b></div>`:'') + (skippedCardIncomeCount?`<div class="hint">${xwPick('دخل على بطاقة لم يُسجَّل كحركة (رصيد البطاقة يشمله أصلاً): ','Card income was not recorded as an entry (the card balance already includes it): ')}<b>${skippedCardIncomeCount}</b></div>`:'') + (currentPending.currencyTableWarning?`<div class="hint" style="color:var(--red)">⚠ ${esc(currentPending.currencyTableWarning)}</div>`:'') + (unsupportedCount?`<div class="hint">${xwPick('صفوف بعملة غير معروفة أو من غير سعر صرف لم تُستورد: ','Rows in an unknown currency or with no exchange rate were not imported: ')}<b>${unsupportedCount}</b></div>`:'') + xwPick(`<div class="hint">صفوف متخطاة: مبلغ صفر <b>${skippedZeroAmountCount}</b> · نوع حركة (DO_TYPE) غير معروف <b>${skippedUnknownTypeCount}</b> · على حساب غير مستورد <b>${skippedNonImportedAccountCount}</b> · بره فترة الاستيراد أو بتاريخ غير صالح <b>${skippedOutOfPeriodCount}</b></div>`,
          `<div class="hint">Skipped rows: zero amount <b>${skippedZeroAmountCount}</b> · unknown entry type (DO_TYPE) <b>${skippedUnknownTypeCount}</b> · on a non-imported account <b>${skippedNonImportedAccountCount}</b> · outside the import period or with an invalid date <b>${skippedOutOfPeriodCount}</b></div>`);
    toast('تم الاستيراد وحفظه والتحقق منه محلياً ✓');
  }catch(err){
    if(previousState){if(typeof restoreWalletStateAfterCriticalFailure==='function')restoreWalletStateAfterCriticalFailure(previousState);else state=previousState;}
    try{applyPreferences?.();renderAll?.();}catch(_){}
    toast(err?.message||'فشل استيراد Money Manager؛ تم الحفاظ على البيانات السابقة');
  }
}


/* =========================================================
   #4.1 FULL STATEMENT MODAL FOR ACCOUNTS & CARDS
   (Daily Transactions Style + Month Filter + Income / Expenses / Net Summary Boxes!)
   ========================================================= */
