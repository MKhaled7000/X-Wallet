/* mmbak.js — X-Wallet's .mmbak backup.
   Writes a Money Manager-compatible SQLite database (CURRENCY, ASSETGROUP,
   ASSETS, ZCATEGORY, INOUTCOME) so the app's own backup file is the same kind
   of file Money Manager itself produces. sql.js is already loaded by
   index.html for the importer, so no extra library is downloaded.

   Reading accepts a raw SQLite .mmbak (what Money Manager writes on the builds
   this app has been tested with) and a ZIP-wrapped one (newer builds), see
   mmbakExtractSqlite(). */

const MMBAK_SQL_CDN = 'https://cdnjs.cloudflare.com/ajax/libs/sql.js/1.10.3/';
const MMBAK_SQLITE_HEADER = 'SQLite format 3\u0000';
/* Money Manager's own account-group types (ASSETGROUP.TYPE). */
const MMBAK_GROUP_TYPE = { bank:1, card:2, wallet:3, savings:4, loan:5, prepaid:6, other:7, invest:8, cash:11 };

const MMBAK_DDL = `
CREATE TABLE CURRENCY (
  uid TEXT PRIMARY KEY, ISO TEXT, NAME TEXT, SYMBOL TEXT, RATE REAL DEFAULT 1,
  IS_MAIN_CURRENCY INTEGER DEFAULT 0, IS_DEL INTEGER DEFAULT 0, ORDERSEQ INTEGER DEFAULT 0
);
CREATE TABLE ASSETGROUP (
  uid TEXT PRIMARY KEY, ACC_GROUP_NAME TEXT, TYPE INTEGER DEFAULT 0,
  ATTRIB INTEGER DEFAULT 0, ORDERSEQ INTEGER DEFAULT 0
);
CREATE TABLE ASSETS (
  uid TEXT PRIMARY KEY, ID INTEGER, NIC_NAME TEXT, currencyUid TEXT,
  groupUid TEXT DEFAULT '', BALANCE REAL DEFAULT 0, ZMONEY REAL DEFAULT 0,
  IS_CARD INTEGER DEFAULT 0, CARD_DAY_PAY INTEGER DEFAULT 3, CARD_DAY_FIN INTEGER DEFAULT 1,
  LIMIT_MONEY REAL DEFAULT 0, ZDATA1 TEXT DEFAULT '', ZDATA TEXT DEFAULT '',
  IS_HIDE INTEGER DEFAULT 0, IS_DEL INTEGER DEFAULT 0, ORDERSEQ INTEGER DEFAULT 0
);
CREATE TABLE ZCATEGORY (
  ID INTEGER PRIMARY KEY, uid TEXT, NAME TEXT, TYPE INTEGER DEFAULT 1,
  pUid TEXT DEFAULT '0', C_IS_DEL INTEGER DEFAULT 0, STATUS INTEGER DEFAULT 0,
  ORDERSEQ INTEGER DEFAULT 0
);
CREATE TABLE INOUTCOME (
  uid TEXT PRIMARY KEY, assetUid TEXT, toAssetUid TEXT DEFAULT '',
  ZDATE INTEGER DEFAULT 0, WDATE TEXT DEFAULT '', DO_TYPE TEXT DEFAULT '1',
  ZMONEY REAL DEFAULT 0, IN_ZMONEY REAL DEFAULT 0, AMOUNT_ACCOUNT REAL DEFAULT 0,
  ZCONTENT TEXT DEFAULT '', ZDATA TEXT DEFAULT '', ctgUid TEXT DEFAULT '',
  currencyUid TEXT DEFAULT 'EGP', txUidTrans TEXT DEFAULT '', txUidFee TEXT DEFAULT '',
  sub_ctg TEXT DEFAULT '', ctg_name TEXT DEFAULT '', cardDivideUid TEXT DEFAULT '',
  CARD_DIVIDE_MONTH_STR TEXT DEFAULT '', IS_TOTAL INTEGER DEFAULT 0, IS_DEL INTEGER DEFAULT 0
);
/* Money Manager has no place for the plan, the commitments or instalment
   plans. They ride in this one extra table, which Money Manager ignores. */
CREATE TABLE x_wallet_extra (
  id INTEGER PRIMARY KEY, NAME TEXT, VALUE TEXT
);
CREATE INDEX IDX_INOUTCOME_ASSET ON INOUTCOME(assetUid);
CREATE INDEX IDX_INOUTCOME_DATE ON INOUTCOME(ZDATE);
`;

function mmbakPad2(n){ return String(n).padStart(2,'0'); }

async function mmbakSha256Hex(bytes){
  const digest = await getBackupCrypto().subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest)).map(b=>b.toString(16).padStart(2,'0')).join('');
}

function mmbakSqlLib(){
  if(typeof initSqlJs !== 'function'){
    throw new Error('مكتبة قراءة النسخة غير متاحة. تحقق من اتصال الإنترنت ثم أعد تحميل التطبيق.');
  }
  return initSqlJs({ locateFile:f=>MMBAK_SQL_CDN + f });
}

/* date + time of day -> the two date fields Money Manager stores
   (ZDATE epoch milliseconds, WDATE local "YYYY-MM-DD HH:MM:SS"). */
function mmbakStamp(dateStr, timeStr){
  const day = String(dateStr||'').slice(0,10);
  const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(String(timeStr||''));
  const hh = m ? Math.min(23, Number(m[1])) : 0;
  const mi = m ? Math.min(59, Number(m[2])) : 0;
  const ss = m ? Math.min(59, Number(m[3]||0)) : 0;
  const d = new Date(`${day}T${mmbakPad2(hh)}:${mmbakPad2(mi)}:${mmbakPad2(ss)}`);
  return {
    epoch: isNaN(d.getTime()) ? 0 : d.getTime(),
    /* a row the app stored without a time keeps that: Money Manager reads the
       time from WDATE, and a date-only WDATE leaves the time empty on import. */
    wdate: m ? `${day} ${mmbakPad2(hh)}:${mmbakPad2(mi)}:${mmbakPad2(ss)}` : day
  };
}

/* A fee the app keeps on the transfer row itself (no linked fee transaction)
   has to be written as its own expense row. */
function mmbakTransferFee(ledger, wallet){
  const fee = round2(Number(ledger?.fee)||0);
  if(!(fee>0)) return 0;
  const linked = (wallet.transactions||[]).some(t=>!t.deletedAt && (String(t.id)===String(ledger.feeTransactionId||'') || String(t.linkedTransferLedgerId||'')===String(ledger.id)));
  return linked ? 0 : fee;
}

function mmbakCardOfTransaction(tx, wallet){
  const src = String(tx?.source || '');
  if(src.startsWith('card-purchase:')){
    const opId = src.slice('card-purchase:'.length);
    const op = (wallet.cardOps||[]).find(o=>String(o.id)===opId);
    if(op) return (wallet.cards||[]).find(c=>String(c.id)===String(op.cardId)) || null;
  }
  if(tx?.linkedCardOpId){
    const op = (wallet.cardOps||[]).find(o=>String(o.id)===String(tx.linkedCardOpId));
    if(op) return (wallet.cards||[]).find(c=>String(c.id)===String(op.cardId)) || null;
  }
  const label = String(tx?.accountLabel || '').trim();
  if(label) return (wallet.cards||[]).find(c=>String(c.name||'').trim()===label) || null;
  return null;
}

/* The categories Money Manager needs: every main category and subcategory the
   app knows, plus any name still referenced by a transaction. */
function mmbakCategoryTable(wallet){
  const rows = [];
  const mainUid = { expense:Object.create(null), income:Object.create(null) };
  const subUid = { expense:Object.create(null), income:Object.create(null) };
  const trees = { expense:(wallet.categoryTree&&wallet.categoryTree.expense)||{}, income:(wallet.categoryTree&&wallet.categoryTree.income)||{} };
  const lists = { expense:Array.isArray(wallet.categories)?wallet.categories:[], income:Array.isArray(wallet.incomeCategories)?wallet.incomeCategories:[] };
  const treeOf = t => (t==='income' ? trees.income : trees.expense);
  const listOf = t => (t==='income' ? lists.income : lists.expense);
  const addMain = (kind, name) => {
    const key = String(name||'').trim();
    if(!key || mainUid[kind][key]) return;
    const uid = 'xwc' + (rows.length+1);
    mainUid[kind][key] = uid;
    rows.push({uid, name:key, type:kind==='income'?0:1, pUid:'0', order:rows.length});
  };
  const addSub = (kind, main, name) => {
    const mkey = String(main||'').trim(), skey = String(name||'').trim();
    if(!mkey || !skey || skey===mkey) return;
    addMain(kind, mkey);
    const k = mkey + '\u0000' + skey;
    if(subUid[kind][k]) return;
    const uid = 'xwc' + (rows.length+1);
    subUid[kind][k] = uid;
    rows.push({uid, name:skey, type:kind==='income'?0:1, pUid:mainUid[kind][mkey], order:rows.length});
  };
  for(const kind of ['expense','income']){
    for(const main of listOf(kind)) addMain(kind, main);
    for(const [main, subs] of Object.entries(treeOf(kind))){
      addMain(kind, main);
      for(const sub of (Array.isArray(subs)?subs:[])) addSub(kind, main, sub);
    }
    for(const tx of (wallet.transactions||[])){
      if(tx.deletedAt) continue;
      const kindOf = tx.type==='income' ? 'income' : (tx.type==='expense' ? 'expense' : null);
      if(kindOf!==kind) continue;
      if(tx.category) addMain(kind, tx.category);
      if(tx.subCategory) addSub(kind, tx.category, tx.subCategory);
    }
    if(kind==='expense'){
      for(const l of (wallet.ledger||[])){
        if(l.deletedAt || l.type!=='transfer') continue;
        if(mmbakTransferFee(l, wallet)>0){ addMain('expense','رسوم'); addSub('expense','رسوم','رسوم تحويل'); }
      }
    }
  }
  return { rows, mainUid, subUid };
}

function mmbakCurrencyRate(wallet, code){
  const c = String(code||'').trim().toUpperCase();
  if(!c) return 0;
  if(c==='EGP') return 1;
  const live = (Array.isArray(wallet.currencies)?wallet.currencies:[]).find(x=>String(x?.code||'').toUpperCase()===c);
  if(live && Number(live.rate)>0) return Number(live.rate);
  const historical = (Array.isArray(wallet.currencyRates)?wallet.currencyRates:[])
    .filter(x=>String(x?.code||'').toUpperCase()===c && Number(x.rate)>0)
    .sort((a,b)=>String(b.effectiveDate||'').localeCompare(String(a.effectiveDate||'')));
  return historical.length ? Number(historical[0].rate) : 0;
}

function mmbakCurrencyTable(wallet){
  const rows = [{ uid:'EGP', iso:'EGP', name:'EGP - Egypt (E£)', symbol:'E£', rate:1, main:true, order:0 }];
  const seen = new Set(['EGP']);
  const push = (code, rate, name) => {
    const c = String(code||'').trim().toUpperCase();
    if(!c || seen.has(c) || !(Number(rate)>0)) return;
    seen.add(c);
    rows.push({ uid:'EGP_' + c, iso:c, name:name||`${c} - ${c}`, symbol:c, rate:Number(rate), main:false, order:rows.length });
  };
  for(const c of (Array.isArray(wallet.currencies)?wallet.currencies:[])) push(c?.code, c?.rate, c?.name);
  for(const r of (Array.isArray(wallet.currencyRates)?wallet.currencyRates:[])) push(r?.code, r?.rate, r?.name);
  for(const a of [...(wallet.accounts||[]), ...(wallet.cards||[])]) push(a?.currency, mmbakCurrencyRate(wallet, a?.currency), null);
  return rows;
}

/* Everything Money Manager cannot hold, as one JSON document for x_wallet_extra. */
function mmbakExtrasDocument(wallet){
  const w = wallet || {};
  const cardUidOf = id => {
    const card = (w.cards||[]).find(c=>String(c.id)===String(id));
    return card ? 'xwc-' + String(card.id) : '';
  };
  const prefs = {};
  for(const key of ['lang','userName','defaultAccount']){
    if(w.prefs && w.prefs[key] !== undefined) prefs[key] = w.prefs[key];
  }
  return {
    v: 1,
    appVersion: (typeof APP_VERSION !== 'undefined' ? APP_VERSION : ''),
    exportedAt: new Date().toISOString(),
    plan: {
      config: w.planConfig || {},
      months: w.planMonths || {},
      grid: w.planGrid || null
    },
    commitments: w.commitments || [],
    commitmentPayments: w.commitmentPayments || [],
    cardOps: (w.cardOps||[]).map(o=>({ ...o, cardUid: cardUidOf(o.cardId) })),
    /* V15.3.267: المستحق الحقيقي لكل بطاقة. ASSETS.BALANCE بيفضل «المتاح» عشان
       ملفات ماني مانجير تفضل مقروءة، لكن البطاقة اللي حدها صفر/غير معروف
       المتاح بتاعها بيطلع 0 فالدين بيضيع. هنا بنكتب الدين نفسه، والاستيراد
       بيستخدمه لو موجود (ملفنا إحنا) وبيتجاهله في ملفات ماني مانجير. */
    cards: (w.cards||[]).map(c=>({
      uid: 'xwc-' + String(c.id),
      name: String(c.name||''),
      limit: round2(Number(c.limit)||0),
      limitUnknown: !!c.limitUnknown,
      payDay: Number(c.payDay)||3,
      hidden: !!c.hidden,
      owed: round2((Number(c.balance)||0) + (typeof cardOpsOutstandingFor === 'function' ? cardOpsOutstandingFor(c.id, w) : 0))
    })),
    cardPayments: (w.cardPayments||[]).map(p=>({ ...p, cardUid: cardUidOf(p.cardId) })),
    salary: { config: w.salaryConfig || {}, months: w.salaryMonths || {} },
    budgets: w.budgets || [],
    goals: w.goals || [],
    goalMovements: w.goalMovements || [],
    recurringRules: w.recurringRules || [],
    prefs
  };
}

/* Builds the SQLite file (Uint8Array) for a wallet state. Pure: it reads the
   state and returns bytes, so the same call backs the download and the tests. */
async function buildMmbakDatabase(wallet){
  const w = wallet || state || {};
  const accounts = Array.isArray(w.accounts) ? w.accounts : [];
  const cards = Array.isArray(w.cards) ? w.cards : [];
  const SQL = await mmbakSqlLib();
  const db = new SQL.Database();
  try{
    db.run(MMBAK_DDL);
    db.run('BEGIN');

    for(const c of mmbakCurrencyTable(w)){
      db.run('INSERT INTO CURRENCY (uid,ISO,NAME,SYMBOL,RATE,IS_MAIN_CURRENCY,IS_DEL,ORDERSEQ) VALUES (?,?,?,?,?,?,0,?)',
        [c.uid, c.iso, c.name, c.symbol, c.rate, c.main?1:0, c.order]);
    }

    const groupOf = (type, isCard) => isCard ? 'card' : (['cash','wallet','prepaid'].includes(type) ? type : 'bank');
    const groups = {};
    for(const a of accounts){
      const g = groupOf(String(a.type||'bank'), false);
      if(!groups[g]) groups[g] = { uid:'xwg-'+g, name:g.charAt(0).toUpperCase()+g.slice(1), type:MMBAK_GROUP_TYPE[g]||7 };
    }
    if(cards.length) groups.card = { uid:'xwg-card', name:'Card', type:MMBAK_GROUP_TYPE.card };
    let gOrder = 0;
    for(const g of Object.values(groups)){
      db.run('INSERT INTO ASSETGROUP (uid,ACC_GROUP_NAME,TYPE,ATTRIB,ORDERSEQ) VALUES (?,?,?,0,?)',
        [g.uid, g.name, g.type, gOrder++]);
    }

    const accountUid = a => 'xwa-' + String(a?.id ?? '');
    const cardUid = c => 'xwc-' + String(c?.id ?? '');
    const balanceOf = a => {
      try{ return round2(typeof accountBalance==='function' ? accountBalance(a, w) : (Number(a.opening)||0)); }
      catch(_){ return round2(Number(a.opening)||0); }
    };
    const cardAvailable = c => {
      const limit = Number(c.limit)||0;
      if(!(limit>0)) return 0;
      let owed = Number(c.balance)||0;
      try{ if(typeof cardOpsOutstandingFor==='function') owed += cardOpsOutstandingFor(c.id, w); }
      catch(_){}
      return round2(Math.max(0, limit - round2(owed)));
    };

    let assetOrder = 0;
    for(const a of accounts){
      const group = groupOf(String(a.type||'bank'), false);
      const bal = balanceOf(a);
      db.run('INSERT INTO ASSETS (uid,ID,NIC_NAME,currencyUid,groupUid,BALANCE,ZMONEY,IS_CARD,CARD_DAY_PAY,CARD_DAY_FIN,LIMIT_MONEY,ZDATA1,ZDATA,IS_HIDE,IS_DEL,ORDERSEQ) VALUES (?,?,?,?,?,?,?,0,0,0,0,\'\',\'\',?,0,?)',
        [accountUid(a), assetOrder+1, String(a.name||''), String(a.currency||'EGP').toUpperCase(), groups[group].uid, bal, bal, a.hidden?1:0, assetOrder++]);
    }
    for(const c of cards){
      const limit = round2(Number(c.limit)||0);
      const avail = cardAvailable(c);
      db.run('INSERT INTO ASSETS (uid,ID,NIC_NAME,currencyUid,groupUid,BALANCE,ZMONEY,IS_CARD,CARD_DAY_PAY,CARD_DAY_FIN,LIMIT_MONEY,ZDATA1,ZDATA,IS_HIDE,IS_DEL,ORDERSEQ) VALUES (?,?,?,?,?,?,?,1,?,1,?,?,\'\',?,0,?)',
        [cardUid(c), assetOrder+1, String(c.name||''), String(c.currency||'EGP').toUpperCase(), groups.card.uid, avail, avail,
         Number(c.payDay)||3, limit, limit>0?('Limit = '+limit):'', c.hidden?1:0, assetOrder++]);
    }

    db.run('INSERT INTO x_wallet_extra (id,NAME,VALUE) VALUES (1,?,?)',
      ['wallet-extras', JSON.stringify(mmbakExtrasDocument(w))]);

    const cats = mmbakCategoryTable(w);
    for(const c of cats.rows){
      db.run('INSERT INTO ZCATEGORY (ID,uid,NAME,TYPE,pUid,C_IS_DEL,STATUS,ORDERSEQ) VALUES (?,?,?,?,?,0,0,?)',
        [c.order+1, c.uid, c.name, c.type, c.pUid, c.order]);
    }
    const categoryUid = (kind, main, sub) => {
      const m = String(main||'').trim(), s = String(sub||'').trim();
      if(s && cats.subUid[kind][m+'\u0000'+s]) return cats.subUid[kind][m+'\u0000'+s];
      return cats.mainUid[kind][m] || '';
    };

    /* one pass, one transaction; a repeated id would be a duplicate key, so it
       gets a suffix instead of aborting the whole backup. */
    const usedUids = new Set();
    const insertTx = row => {
      let uidValue = String(row.uid || '');
      if(usedUids.has(uidValue)){
        let n = 2;
        while(usedUids.has(uidValue + '-' + n)) n++;
        uidValue = uidValue + '-' + n;
      }
      usedUids.add(uidValue);
      const stamp = mmbakStamp(row.date, row.time);
      db.run(`INSERT INTO INOUTCOME (uid,assetUid,toAssetUid,ZDATE,WDATE,DO_TYPE,ZMONEY,IN_ZMONEY,AMOUNT_ACCOUNT,ZCONTENT,ZDATA,ctgUid,currencyUid,txUidTrans,txUidFee,sub_ctg,ctg_name,cardDivideUid,CARD_DIVIDE_MONTH_STR,IS_TOTAL,IS_DEL)
              VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'','','','',0,0)`,
        [uidValue, String(row.asset||''), String(row.toAsset||''), stamp.epoch, stamp.wdate, String(row.doType),
         round2(row.amount), round2(row.amount), round2(row.amount), String(row.title||''), String(row.desc||''),
         String(row.ctg||''), String(row.currency||'EGP'), String(row.transferKey||''), String(row.feeKey||'')]);
    };

    const earliestByAsset = new Map();
    const noteDate = (uid, date) => {
      const d = String(date||'').slice(0,10);
      if(!/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
      const cur = earliestByAsset.get(uid);
      if(!cur || d < cur) earliestByAsset.set(uid, d);
    };
    for(const tx of (w.transactions||[])){
      if(tx.deletedAt) continue;
      const card = mmbakCardOfTransaction(tx, w);
      const asset = card ? cardUid(card) : (tx.accountId ? accountUid((w.accounts||[]).find(a=>String(a.id)===String(tx.accountId))) : '');
      if(asset) noteDate(asset, tx.date);
    }
    for(const l of (w.ledger||[])){
      if(l.deletedAt) continue;
      if(l.from) noteDate(accountUid((w.accounts||[]).find(a=>String(a.id)===String(l.from))), l.date);
      if(l.to) noteDate(accountUid((w.accounts||[]).find(a=>String(a.id)===String(l.to))), l.date);
    }

    /* Opening balances are not a field Money Manager has: it stores the balance
       an account started with as a "Modify balance" row (ctgUid -4). Writing one
       keeps the account's balance right when the file is opened in Money Manager,
       and the importer reads it back as the account's opening. */
    for(const a of accounts){
      const opening = round2(Number(a.opening)||0);
      if(!opening) continue;
      const uid = accountUid(a);
      insertTx({
        uid: 'xwo-' + String(a.id||''), asset: uid, toAsset: '',
        doType: opening>0 ? '0' : '1', amount: Math.abs(opening),
        title: (typeof xwPick==='function' ? xwPick('رصيد افتتاحي','Opening balance') : 'رصيد افتتاحي'), desc: '', ctg: '-4',
        date: earliestByAsset.get(uid) || today(), time: ''
      });
    }

    for(const tx of (w.transactions||[])){
      if(tx.deletedAt) continue;
      const type = String(tx.type||'');
      const card = mmbakCardOfTransaction(tx, w);
      if(type === 'card_purchase'){
        if(!card) continue;
        insertTx({ uid:tx.id, asset:cardUid(card), doType:'1', amount:tx.amount, title:tx.title,
          desc:tx.description, ctg:categoryUid('expense', tx.category, tx.subCategory), date:tx.date, time:tx.time });
        continue;
      }
      if(type === 'credit_payment'){
        const acc = (w.accounts||[]).find(a=>String(a.id)===String(tx.accountId));
        if(!acc || !card) continue;
        insertTx({ uid:tx.id, asset:accountUid(acc), toAsset:cardUid(card), doType:'3', amount:tx.amount,
          title:tx.title, desc:tx.description, date:tx.date, time:tx.time, transferKey:'xwt-'+String(tx.id) });
        insertTx({ uid:'xw4-'+String(tx.id), asset:cardUid(card), doType:'4', amount:tx.amount,
          title:tx.title, desc:tx.description, date:tx.date, time:tx.time, transferKey:'xwt-'+String(tx.id) });
        continue;
      }
      if(type === 'transfer'){
        const from = (w.accounts||[]).find(a=>String(a.id)===String(tx.accountId));
        const to = (w.accounts||[]).find(a=>String(a.id)===String(tx.toAccountId));
        if(!from || !to) continue;
        insertTx({ uid:tx.id, asset:accountUid(from), toAsset:accountUid(to), doType:'3', amount:tx.amount,
          title:tx.title, desc:tx.description, date:tx.date, time:tx.time, transferKey:'xwt-'+String(tx.id) });
        insertTx({ uid:'xw4-'+String(tx.id), asset:accountUid(to), doType:'4', amount:tx.amount,
          title:tx.title, desc:tx.description, date:tx.date, time:tx.time, transferKey:'xwt-'+String(tx.id) });
        continue;
      }
      if(type !== 'expense' && type !== 'income') continue;
      /* income booked straight on a card (a refund / credit) is a movement on
         the card in Money Manager, not on an account. */
      const onCard = card || (w.cards||[]).find(c=>String(c.id)===String(tx.accountId));
      const acc = onCard ? null : (w.accounts||[]).find(a=>String(a.id)===String(tx.accountId));
      if(!onCard && !acc) continue;
      insertTx({ uid:tx.id, asset: onCard ? cardUid(onCard) : accountUid(acc), doType:type==='income'?'0':'1', amount:tx.amount,
        title:tx.title, desc:tx.description, ctg:categoryUid(type, tx.category, tx.subCategory),
        date:tx.date, time:tx.time });
    }

    for(const l of (w.ledger||[])){
      if(l.deletedAt) continue;
      if(l.type === 'adjust'){
        const acc = (w.accounts||[]).find(a=>String(a.id)===String(l.from));
        if(!acc) continue;
        const delta = round2(l.delta ?? l.amount);
        insertTx({ uid:l.id, asset:accountUid(acc), doType: delta>=0 ? '0' : '1', amount: Math.abs(delta),
          title: l.note || 'Modify balance', desc: l.description || '', ctg:'-4', date:l.date, time:l.time });
        continue;
      }
      if(l.type !== 'transfer') continue;
      const from = (w.accounts||[]).find(a=>String(a.id)===String(l.from));
      const to = (w.accounts||[]).find(a=>String(a.id)===String(l.to));
      if(!from || !to) continue;
      const amount = round2(l.fromAmount ?? l.amount);
      const key = 'xwt-' + String(l.id);
      insertTx({ uid:l.id, asset:accountUid(from), toAsset:accountUid(to), doType:'3', amount,
        title:l.note||'Transfer', desc:l.description||'', date:l.date, time:l.time, transferKey:key });
      insertTx({ uid:'xw4-'+String(l.id), asset:accountUid(to), doType:'4', amount: round2(l.toAmount ?? l.amount),
        title:l.note||'Transfer', desc:l.description||'', date:l.date, time:l.time, transferKey:key });
      /* A fee the app keeps on the transfer itself (not as its own linked
         transaction) has to become a row of its own: Money Manager has no fee
         field on a transfer. */
      const fee = mmbakTransferFee(l, w);
      if(fee>0){
        insertTx({ uid:'xwf-'+String(l.id), asset:accountUid(from), doType:'1', amount:fee,
          title:'Transfer fee', desc:'', ctg:categoryUid('expense','رسوم','رسوم تحويل'), date:l.date, time:l.time });
      }
    }

    db.run('COMMIT');
    return db.export();
  } finally {
    try{ db.close(); }catch(_){}
  }
}

/* Downloads the app's .mmbak backup: a plain Money Manager database, the same
   kind of file Money Manager itself writes, so it opens there directly. */
async function mmbakBackupBytes(){
  const bytes = await buildMmbakDatabase(state);
  return { bytes, fileName: 'X-Wallet-' + today() + '.mmbak' };
}

async function exportMmbakBackup(){
  const { bytes, fileName } = await mmbakBackupBytes();
  const blob = new Blob([bytes], { type:'application/octet-stream' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  anchor.click();
  setTimeout(()=>URL.revokeObjectURL(url), 1000);
  state.prefs = state.prefs || {};
  state.prefs.lastBackupDate = today();
  if(typeof persist === 'function') persist();
  toast('تم تصدير النسخة الاحتياطية .mmbak ✓');
  return bytes;
}

/* ---- reading a .mmbak container ---- */

function mmbakIsSqlite(bytes){
  if(!bytes || bytes.length < 16) return false;
  let head = '';
  for(let i=0;i<16;i++) head += String.fromCharCode(bytes[i]);
  return head === MMBAK_SQLITE_HEADER;
}

function mmbakIsZip(bytes){
  return !!bytes && bytes.length > 22 && bytes[0]===0x50 && bytes[1]===0x4b && bytes[2]===0x03 && bytes[3]===0x04;
}

function mmbakReadZipEntries(bytes){
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let eocd = -1;
  for(let i=bytes.length-22; i>=Math.max(0, bytes.length-65558); i--){
    if(view.getUint32(i, true) === 0x06054b50){ eocd = i; break; }
  }
  if(eocd < 0) throw new Error('الملف مضغوط بصيغة غير مدعومة (تعذر العثور على فهرس ZIP)');
  const count = view.getUint16(eocd+10, true);
  let off = view.getUint32(eocd+16, true);
  const entries = [];
  for(let n=0;n<count;n++){
    if(view.getUint32(off, true) !== 0x02014b50) break;
    const method = view.getUint16(off+10, true);
    const compSize = view.getUint32(off+20, true);
    const nameLen = view.getUint16(off+28, true);
    const extraLen = view.getUint16(off+30, true);
    const commentLen = view.getUint16(off+32, true);
    const localOff = view.getUint32(off+42, true);
    let name = '';
    for(let i=0;i<nameLen;i++) name += String.fromCharCode(bytes[off+46+i]);
    entries.push({ name, method, compSize, localOff });
    off += 46 + nameLen + extraLen + commentLen;
  }
  return entries;
}

async function mmbakZipEntryBytes(bytes, entry){
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if(view.getUint32(entry.localOff, true) !== 0x04034b50) throw new Error('ملف ZIP تالف');
  const nameLen = view.getUint16(entry.localOff+26, true);
  const extraLen = view.getUint16(entry.localOff+28, true);
  const start = entry.localOff + 30 + nameLen + extraLen;
  const raw = bytes.subarray(start, start + entry.compSize);
  if(entry.method === 0) return raw;
  if(entry.method !== 8) throw new Error('طريقة ضغط غير مدعومة داخل ملف النسخة');
  if(typeof DecompressionStream !== 'function') throw new Error('المتصفح لا يدعم فك ضغط ملف النسخة المضغوط');
  const stream = new Blob([raw]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/* Raw SQLite, or a ZIP that holds it (newer Money Manager builds zip the
   database into the .mmbak). Returns the database bytes. */
async function mmbakExtractSqlite(input){
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if(mmbakIsSqlite(bytes)) return bytes;
  if(mmbakIsZip(bytes)){
    const entries = mmbakReadZipEntries(bytes);
    const ordered = entries.slice().sort((a,b)=>{
      const rank = e => /\.(sqlite3?|db|mmbak)$/i.test(e.name) ? 0 : 1;
      return rank(a) - rank(b);
    });
    for(const entry of ordered){
      if(entry.compSize > 150*1024*1024) continue;
      let data;
      try{ data = await mmbakZipEntryBytes(bytes, entry); }catch(_){ continue; }
      if(mmbakIsSqlite(data)) return data;
    }
    throw new Error('الملف المضغوط لا يحتوي قاعدة بيانات Money Manager صالحة');
  }
  throw new Error('الملف ليس نسخة Money Manager صالحة (لا قاعدة SQLite ولا ملف ZIP)');
}
