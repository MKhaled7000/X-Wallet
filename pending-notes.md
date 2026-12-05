
## Note 4 — date pickers / calendars (recorded 11:39, NOT deployed)
Rule: record only; no change until نفذ/حدّث.

### Inventory (every date UI in the app)
Day calendar `#appDatePickerModal` (one shared widget) — opened by 6 fields:
  1. quick add date `qmDate` (quick-entry.js:143)
  2. card payment due date `payDueDateInp` (cards.js:717)
  3. transactions filter from `fltDateFromInp` (transactions.js:234)
  4. transactions filter to `fltDateToInp` (transactions.js:241)
  5. analytics custom range from `repCustomFrom` (index.html:75)
  6. analytics custom range to `repCustomTo` (index.html:79)
Month+year picker `#ymModal` (`openCompactYMPicker`) — home period picker (components.js:285),
  statement month (accounts.js:267), commitment due month (cards.js:835). Already has year arrows
  and a month grid; height is constant (4 month rows). No change needed.
Inline steppers (‹ month ›) — trans header, wallet/commitments, analytics, statement month/year,
  category drill, forecast year. Steppers, not pickers; already restyled in 15.3.100.

### Problem A — popup height changes with week-row count (measured, mizan dark, 393)
Month   rows  sheet h   sheet top y   nav arrow y
Aug 26   6     378        261           276
Sep 26   5     338        281           296
Feb 26   4     298        301           316
=> 40px per week row; sheet is centered so the whole head (and both arrows) jumps ±20px per row.
   Cause: `.adp-days` is an auto-height 7-col grid, only real days rendered (cells 37/32/28).
   Fix: always render 42 cells (6 week rows, pad with `.adp-empty`) -> height locked at 378 for every
   month, arrows never move. One-line change in renderAppDatePicker().

### Problem B — no year navigation (measured)
Head is `‹ month-year ›` only (components.js:584-586). Moving 12 months back = 12 taps.
Fix (proposed): add `‹‹ ››` year buttons beside the month arrows, and make the month-year label
tappable to open the existing `#ymModal` month+year grid (already built, already has year arrows),
then jump the calendar to the picked month/year. Applies to the same one widget = all 6 fields.

### Problem C — grid looks mirrored in English (verdict: RTL by design, wrong only in English)
The sheet is hardcoded `dir="rtl"` (index.html:1236) while `<html>` is `dir="ltr"`; computed
direction of the sheet = rtl in both languages. Weekday letters are translated one-by-one by
i18n-en.js (`"ح":"S"`, line 1020) so the DOM stays S M T W T F S but lays out right-to-left and
reads `S F T W T M S`.
Verdict: the grid is NOT misaligned — rightmost column is Sunday, leftmost is Saturday, and day 1 of
Aug 2026 (a Saturday) sits in the leftmost column under the leftmost S. It is correct RTL, it just
reads backwards to an English eye because only the letters were translated, not the direction.
Fix (proposed): make the calendar follow the app language — Arabic keeps dir=rtl as-is; English gets
dir=ltr on the sheet so the week reads S M T W T F S left-to-right, Sunday first. Arabic unchanged.

## Note 5 — strip labels white + Net colour + filter icon colour (recorded 11:46, NOT deployed)
Rule: record only; no change until نفذ/حدّث.

### 5.1 Strip labels (Income / Expenses / Net) back to the date colour
Current (measured, dark): label = --muted in every theme (mizan #7a7b7f, calm #9aa79a, atlas #8d939c,
sadeem #7d7e9a, daftar #94949e, shabaka #8ba39c). Cause: the 15.3.100 rule
`... .mm-stat-box small{color:var(--muted)!important}` (styles.css 7644) outranks mizan's 15.3.72
white rule (7175) because both carry an id and mine comes later.
Fix: that same rule -> color:var(--text)!important (white-ish in dark themes, near-black in light).
Caveat: the DATE text is only white in mizan dark (rule 7182). In calm/atlas/sadeem/daftar/shabaka
dark the date label itself is muted (measured calm #9aa79a, atlas #8d939c). So "same as the date"
only gives white in mizan. Proposal: date label + strip labels both var(--text) in every theme.

### 5.2 Net needs its own colour
Today Net = class `mint` = each theme's accent, and in mizan the accent IS the expense red (#f0503c),
so Net and Expenses are the same colour; 15.3.72 patched mizan dark to white. daftar's mint is also
the income blue (#569aff). Light mode forces teal #0d9488.
Proposal: dedicated Net colour = the theme's purple (distinct from income blue h208-234 and expense
red h353-17 by 25 deg+), dark/light:
  mizan    dark #a77be8 (cr 4.65)   light #7a4bb5 (5.90)
  calm     dark #b49ae0 (6.63)      light #7a4bb5 (5.90)
  atlas    dark #b69aff (7.82)      light #7a4bb5 (6.00)
  shabaka  dark #c4a3e8 (8.13)      light #7a4bb5 (6.00)
  sadeem   dark #a78bfa (6.07)*     light #6d3fb5 (6.93)   *theme purple 8b5cf6 only hits 3.90, so lightened
  daftar   dark #a77be8 (5.65)      light #6d3fb5 (6.93)
Negative Net: already switches to `.red` (transactions.js 754 / 870 / 876: net>=0?'mint':'red').
Proposal: keep that — purple while zero/positive, expense red when negative.

### 5.3 Header filter icon same colour as the search lens
Lens is white only because of rule 7182 (mizan dark) which lists #homePeriodLabel,#btnQuickNight,
#btnToggleTransSearchHdr — #btnHdrFilter is not in that list, so it keeps .utb-ico-btn's --text-sub
(measured #a4a5aa vs lens #ffffff). Fix: add #btnHdrFilter to that list; better, set all header icon
buttons to var(--text) in every theme (active states keep mint/red).

Mocks rendered (no repo change, CSS injected at runtime): /downloads/mock2-mizan-dark.png,
mock2-calm-dark.png, mock2-mizan-light.png, mock2-shabaka-dark.png.

## Note 6 — unified text blue/red + white labels + orange Net + wallet strip sizes (recorded 11:53-11:54)
Supersedes 5.1 (label colour) and 5.2 (purple Net). Record only; no deploy.

Measured today (mizan dark):
  trans strip  label 11px/400 #7a7b7f | blue 12px/300 #5aa2ff | red 12px/300 #ff6155 | net 12px/300 #ffffff
  wallet strip label 12px/400 #ffffff | blue 12px/400 #5aa2ff | red 12px/400 #ff6155 | net 12px/400 #f0503c
  (wallet Net is red because cards.js:174 sets class mint, and mizan's mint IS the red)

Proposal:
 1. ONE blue and ONE red for all TEXT app-wide (.blue/.red classes + every hardcoded text colour):
    dark surfaces #3b82f6 / #ef4444 ; light surfaces #2563eb / #dc2626 (same hue, darker for white bg).
    Contrast on the dark strip bg (#262830): blue 4.0, red 3.9 (today 5.6 / 5.0).
    Alternate if he wants today's brightness kept: #4d8dff / #f0524d (4.6 / 4.21).
 2. Labels = primary text colour (white on dark) on all four strips + the header date label.
    Today the date label is grey in 5 of 6 themes (calm #9aa79a, atlas #8d939c); this makes it white too.
 3. Net = orange everywhere: #f59a3c on dark surfaces, #b4530a on light. Contrast 6.70 dark / 5.02 light.
    Distinct from the text red (hue 30 vs 0). Negative Net still flips to the text red.
 4. Sizes: wallet strip matches trans strip = label 11px/400, number 12px/300 (wallet is 12/400 now).
 5. Every Net display to be unified: #remaining (trans), #repStatsNet (analytics), #walletSumNet (wallet),
    #stmtNetHero (statement), plus the Net header in the monthly/yearly tables (reports.js:250 uses var(--mint)).
Mocks: /downloads/cand-B.png, cand-C.png, cand-D.png (trans strip above, wallet strip below).

### Note 6 correction (11:56)
The first cand-B/C/D mocks were wrong: mizan has element-level rules like
`html[data-theme="mizan"][data-mode="dark"] body #trans #incomeHero{color:#5aa2ff!important}` and
`#trans #remaining.mint{color:#fff!important}`, which outrank a generic `.blue`/`.mint` override.
The real fix must use page-id + element-id selectors, e.g.
`html[data-theme][data-mode] body #trans #remaining.mint{...}`, same for #wallet/#analytics/#statementFullModal.
Also the wallet date label is a different element (#walletPeriodLabel, not #homePeriodLabel):
white-date rule must cover #homePeriodLabel, #walletPeriodLabel, #repPeriodLabel, #stmtPeriodLabel.
Verified computed colours in the new mocks: labels 11px/400 white, numbers 12px/300,
B blue rgb(59,130,246) red rgb(239,68,68) net rgb(245,154,60); D blue rgb(77,141,255) red rgb(240,82,77) net rgb(245,154,60).
Files: /downloads/final-B.png, /downloads/final-D.png

### Note 6 final (11:58)
Net orange final = #ff9500 (S/V 100%, contrast 6.69 on the dark strip) for dark themes, #b4530a for light themes.
Preview rule from Mohamed: no more image previews, text + numbers only.
Verified locally (CSS applied, measured, then reverted — repo clean): date label white on all 4 pages,
filter icon = search lens colour, strip labels white 11/400, numbers 12/300, wallet matches trans,
blue #3b82f6 / red #ef4444 everywhere, Net orange on trans+wallet+analytics, all 6 themes at 393 and 360.
Specificity requirement: page-id + element-id selectors, otherwise mizan's older per-element rules win.

## Note 7 — cards "Left" column painted in the expense red (recorded 12:19, NOT deployed)
Cause: cards.js renderCardRow (~line 235) gives the Left number the class `mint`:
  `<span class="${c.limitUnknown?'':'mint'}">...`
and mizan defines --mint as the expense red (#f0503c), so available credit shows red while it is a
positive number. Same class is used on #walletSumNet (Net), which is why Net was red too.
Fix: give the Left numbers the same colour as the rest of the "available" numbers — blue #3b82f6
(the section total #cardsLeftTotal already renders blue when >=0). One-word change mint -> blue,
plus a rule so the per-row span uses the unified text blue. No change to the values or the maths.

## Note 8 — change the Assets/Liabilities split (recorded 12:25, NOT deployed)
Mohamed wants:
  Assets      = sum of ALL account balances WITH sign (a negative account reduces Assets; it does NOT move to Liabilities)
              = exactly the "Left" total in the Accounts section header (11,678.38 in his case)
  Liabilities = card debts ONLY (no negative account balances)
  Net         = Assets - Liabilities (unchanged formula)
Check with his numbers: 11,999.27 - 320.89 = 11,678.38 Assets; 11,861.42 - 320.89 = 11,540.53 Liabilities;
11,678.38 - 11,540.53 = 137.85 -> Net is identical to today, only the two components change.
Code: cards.js renderAccountsAndCards() already computes both needed pieces — accountsNet (signed sum) and
cardsDebtSum. Change assetsPos -> accountsNet and liabilitiesTotal -> cardsDebtSum.
Detail to get right: the header "Left" uses xwAccountBalanceAt(a, ym) (month-capped balance), while the strip
uses accountBalance(a) (all transactions, no month cap). To make Assets literally equal the header number,
Assets must use the same xwAccountBalanceAt(a, xwYM) sum. Otherwise the two can drift when a transaction is
dated after the current month.
DECIDED by Mohamed (12:30): approved exactly as written — Assets = signed sum of account balances
(= the header Left number), Liabilities = card debts only, Net = Assets - Liabilities. Recorded as a
fixed decision; implementation is part of the pending batch, no further questions on it.

## Note 9 — analytics category rows: columns don't line up (recorded 12:31, NOT deployed)
Measured (mizan dark), row children x-ranges in CSS px:
 393: badge 39-83 | name 93-253 | amount 263-354   (rows 1-2)
      badge 39-84 | name 94-272 | amount 282-354   (row 4)
      badge 39-84 | name 94-280 | amount 290-354   (row 5)
 360: name right edge drifts 220 -> 247; amount left edge drifts 230 -> 257.
Cause: the row is a flex line where the amount <strong> is content-width (right-aligned), so the
name block (flex:1) stretches to whatever is left -> the name/amount boundary moves up to 27px between
rows, and the badge grows 44->45 with "<1%" so its divider moves 1px.
Proposed fix (verified by injecting CSS and re-measuring, then reverted):
 badge fixed 46px (box-sizing border-box), name block flex:1 with ellipsis, amount fixed 96px column
 right-aligned with tabular-nums.
 Result at 393: every row badge 39-85 | name 95-248 | amount 258-354.
 Result at 360: every row badge 39-85 | name 95-215 | amount 225-321.
Strip: three equal boxes 0-131-262-393 (thirds of the full width, full-bleed by design); the card below
is inset 18-375, so the strip separators do not line up with the card. Aligning them would put the
separators at 137 and 256 instead of 131 and 262.
  Strip alignment numbers if he says yes: at 393 the card is 18-375, so aligned separators = 137 and 256
  (instead of 131 and 262). At 360 the card is 18-342, so aligned separators = 126 and 234 (instead of 120 and 240).

## Note 10 — wallet columns: Left = blue, Expenses = red (recorded 12:32, refines note 7)
In both sections (Accounts and Cards), which share the same header builder cards.js xwHeadCols():
  Expenses column: header "المصروفات" AND its value -> text red (#ef4444 unified red)
  Left column:     values -> text blue (#3b82f6 unified blue), same as the Accounts Left column
Per-card row (cards.js renderCardRow): the Left number currently has class `mint` (= mizan red) -> change to blue.
Per-account row keeps its sign rule (blue when >=0, red when negative), since that is how the Accounts Left
column already behaves and he said "like the Accounts Left column".
Inference (flag): he named the Expenses header colour explicitly but not the Left header; making the Left
header blue too keeps the two columns symmetrical. Trivial to drop if he wants the Left header neutral.

## Note 11 — wallet section header has an extra vertical divider (recorded 12:34, NOT deployed)
Measured (mizan dark):
 393: header dividers at x=180 and x=268. Columns: Expenses 189-277, Left 277-365. Rows: 0 dividers.
 360: header dividers at x=147 and x=235. Columns: Expenses 156-244, Left 244-332. Rows: 0 dividers.
 Cards section: no dividers at all (its .wth-cards-cols::after rule does not render).
Cause: `#wallet .accounts-head .wth-col-box::before` draws a 1px line at left:-9.5px for EVERY column box,
so with two boxes there are two lines. The second one lands 9.5px left of the Left column start = inside the
Expenses column, right next to the right-aligned Expenses number. The row divider rule
`#accountsList .listitem > strong::before` matches nothing any more because 15.3.99 moved the two numbers
into `.xw-wcols` spans, so the rows lost their divider.
Should be: exactly ONE divider per section at the title|numbers boundary — x=180 at 393, x=147 at 360 —
in the header AND continuing through the rows, and the same in the cards section.
Strip above: dividers at 131/262 (393) and 120/240 (360) = exact thirds of the full width, so they cannot
coincide with the header's 180 unless the strip is re-gridded; leave the strip alone.

## Note 12 — Plan row heights, summary open vs closed (recorded 12:36, NOT deployed)
Pixel measurement of his two screenshots (/downloads/image-9a8d89b9.jpg, 928x1238, two phone captures side by side):
  row separator pitch LEFT = 58-60 px, RIGHT = 58-60 px -> the month rows are the SAME height in both images.
Live build 15.3.100, measured in the browser (seed with main+sub plan columns), 393 and 360:
  month row height = 37px in BOTH states (expanded and collapsed) at both widths.
  What actually changes on collapse: header block 2 rows x 33px (66 total) -> 1 row x 66px;
  year separator rows 26px -> 66px; whole table 599px -> 613px.
  So the month row is already 37px everywhere; the shift he sees is the header/year block, not the month row.
Visible defect in both images: the year label in the corner cell ("2026"/"2027") sits at the bottom of the
two-row header block and collides with the first month row.
Open question for Mohamed: which row is "smaller" - month rows (already 37), the year row (26 vs 66), or the
header block - or is the left capture from an older build.

### Note 12 resolved (12:43) — he means the YEAR row, not the month row
Measured (mizan, 393 and 360, identical):
  summary open:    year block = 2 rows x 26px = 52px ; whole table 599px
  summary closed:  year block = 1 row x 66px       = 66px ; whole table 613px
Cause: with sub-columns the year block splits into mains row + sub-names row at 26px each; when collapsed
planFixRowspans() drops the rowspan so everything lands in one row, and that row needs 66px because
"إجمالي الدخل / إجمالي المصروفات" wrap to two lines there.
Fix (verified by injecting CSS and re-measuring, then reverted): force the two year rows to 33px each while
the summary is open, so the block is 66px in both states:
  #planTableWrap:not(.plan-collapsed) tbody tr.plan-yearrow{height:33px!important}
  #planTableWrap:not(.plan-collapsed) tbody tr.plan-yearrow > *{height:33px!important;line-height:1.2!important;padding-top:2px!important;padding-bottom:2px!important;vertical-align:middle!important}
Result: year block 33+33=66 open and 66 closed, table height 613 in BOTH states (no jump at all),
month rows stay 37, header block stays 66. Verified at 393 and 360.

### Note 14 (12:47) — user-entered text must never be translated
Reported: a category he created ("المرتب") shows as "Salary" in English. Static labels only; user data stays verbatim.
Cause: two DOM translators translate ANY Arabic text node: settings.js:894 translateDomTreeToLang (walks all nodes)
and components.js:529 applyLanguageTranslations (exact-match dictionary). User strings and the default plan column
name "المرتب" (plan.js:59) collide with the dictionary.
Fix: mark user-generated nodes (category / subcategory / account / card / goal / budget / rule / plan item names)
with data-xw-raw and skip them in both translators, plus any title attribute built from user text.

### Note 15 (12:47) — translation audit + bidi (full inventory reported 12:50)
Arabic UI clean apart from card-type labels "Value" / "Contactless" (static, should be Arabic).
English UI still shows Arabic in: FAB speed menu (10 items), analytics strip label + row tooltip, wallet column
headers (المصروفات / الباقي), commitments empty state, plan column headers + "+ صف", quick-add title/tooltip/labels,
categories manager tooltip, financial-tools tabs + intro + add buttons + empty state, cloud backup modal (6),
import modal (3), statement switcher. Cause: everything rendered after the one-shot DOM translation stays Arabic.
Bidi: Goals intro English starts with a visual "." because the trailing period is neutral inside an RTL container.
Fix: dir="auto" (or unicode-bidi:plaintext) on hint/description paragraphs so English runs LTR.

### Note 16 (12:49) — system back from a Financial tool skips the tools list
Measured (393, mizan): Plan returns correctly; Salary and Annual Report close the parent tools modal first (back
appears to do nothing, second back exits); Goals/Budgets/Recurring close the whole tools modal straight to More;
Commitments (go('commitments')) closes the tools modal, so back lands on Transactions.
Cause: components.js:121 popstate checks planModal(133) -> financialToolsModal(135) -> salaryModal(147) ->
annualReportModal(149); the parent is checked before two of its children. The financialTools branch calls
closeFinancialTools() instead of backFinancialTools(), so tabs are not returned to the home list. go() calls
closeAllOpenModalsForce (dashboard.js:383), leaving no trace that Commitments was opened from the tools list.
Fix: (a) move the salary/annual checks above the financialTools check; (b) financialTools branch calls
backFinancialTools(); (c) flag _ftReturn when Commitments is launched from the tools home, and in popstate reopen
openFinancialTools('home') when the active screen is commitments and the flag is set.
In-screen back arrows are correct already (closeSalaryModal/closePlanModal/backFinancialTools all return to the list).

### Note 17 (12:50) — Shortcuts screen: new switch "دمج زر الاختصارات مع زر إضافة معاملة"
Requested: a toggle on the Shortcuts (setPane_fab) screen. ON = the grouped shortcuts button merges with the
add-transaction button into ONE button. OFF = two separate buttons as they are today. Keep the existing options
("تجميع الأزرار العائمة" / "عرض أيقونات فقط" and the 10-item shortcut grid) untouched.

Current behaviour measured (mizan, 393 / 360, viewport 860):
  grouped ON (default, prefFabSpeedDialChk): on the transactions screen there is ONE + button, 46x46,
    x=329..375 / 296..342, bottom 78px. The separate lightning toggle is hidden on this screen
    (`.fab-speed-wrap.on-fab .fab-speed-toggle{display:none}`, styles.css:7053). Tap = new transaction,
    long-press 420ms = shortcuts menu (dashboard.js:626). Menu opens above the + at y=366, 354px tall, 9 items.
  grouped OFF: no shortcuts at all (wrap display none) - so the new switch only means anything while grouping is ON.
  Merge OFF layout (measured by removing .on-fab): lightning 44x44 at x=327,y=674 / 294,674 - 18px above the +,
    tap opens the menu, menu then starts at y=312 instead of 366.
  Cosmetic: the lightning is 44 wide vs the + 46, so it sits 3px off the + centre line (right edge 371 vs 375);
    if shown separately it should use right:19px instead of 22px.

Implementation sketch (not executed): prefs key state.prefs.fabMergeAdd, default true (today's behaviour).
  - New row in setPane_fab after "عرض أيقونات فقط": id prefFabMergeAddChk, onchange onFabSettingsChanged();
    greyed/disabled when grouping is OFF. Wire into syncFabSettingsUI / onFabSettingsChanged (dashboard.js:151-170).
  - updateFabVisibility() (dashboard.js:242): replace the unconditional on-fab toggle with
    toggle('on-fab', isTransDaily && isFabMergeAdd()).
  - Long-press handler (dashboard.js:626 openShortcuts): return false when merging is off.
  - Popstate already closes an open menu in both layouts (components.js:169), no change needed.
Scope: the transactions screen only (daily/monthly) - the + and the wrap are hidden on every other screen.

## 12:56 — SHIPPED 15.3.101 (commit a48459f)
All notes 1-18 executed as one batch on Mohamed's "نفذ يا معلم وحدث بدون معاينة، ماتنساخ أي نقطة".
Strip separator alignment (131/262 -> 137/256) DROPPED permanently: he said he has no problem with the Assets
strip ("ماعندوش مشكلة في شريط Assets أصلاً") — not implemented, removed from the ledger.
Verified before push (6 themes x 393/360, no JS errors): header overflow 0 and no date clipping; stepper arrow
SVG 8x14 in the date colour, vertically centred; day-header gap 0 and all day bands 32px; icons stay at
267/305/343 (393) and 256/285/314 (360) in closed, search-open and filter-open states; inner filter button
opens the grid; calendar 378px for every month with 42 cells and the month-year label opens the ym grid;
strip label 11/400 in the text colour, numbers 12/300, blue 3b82f6 / red ef4444 / net ff9500 (statement too);
analytics rows identical per width (85|248|354 at 393, 85|215|321 at 360); wallet one divider per section
(header + rows) and Expenses red / Left blue; plan table 665px in both states (thead 66, year row 66);
Assets = header Left exactly (34,207.74 in the test seed); financial-tools back returns to the tools list for
salary, tabs and commitments; FAB merge off shows the 44px lightning at 327/674 with the menu above it;
identity card 90px tall with a 52px logo, 16px name and 12px description; version badge reads V15.3.101 from
APP_VERSION instead of the hardcoded string; English mode keeps user text Arabic (طعام / مستلزمات المنزل)
while static labels translate (Search, Expenses, Left, Income, Net).

### 12:58 — 15.3.102 (commit 94bb706)
Wallet accounts header: zero vertical dividers (the container line and the box line both gone); the row
divider I had added in 15.3.101 was removed too, so Cards stays exactly as it was. Strip untouched.
Verified: #accountsHeadBox and its two boxes all report no ::before/::after; the wallet header render shows no
vertical lines while the strip above keeps its thirds.

## 13:10 — 15.3.104 (اتنفذ)
- منتقي الشهر/السنة (ymModal) كان z-index 40 ومنتقي التاريخ 99999 → بقى 100001 وفوق الكل.
- زرار الفلتر جوه مربع البحث بقى openFilterFromSearch(): بيفتح الفلاتر ومش بيقفل البحث (كان toggle).
- أيقونة الفلتر في الهيدر بقت --text-sub زي أيقونة البحث (كانت --text-sub برضه؟ لأ: كانت var(--text) بعد تعديلي، والأصل كان رمادي) — القياس: نفس لون البحث بالظبط في 6 ثيمات ودارك/لايت.
- الأيقونات ثابتة في كل الثيمات: شريط التاريخ order:-1 + margin-inline-end:auto (كانت في كالِم/شبكة/أطلس تنط 123px لليمين لما البحث يفتح).

## 13:13 — دفعة Plan (مسجلة، مش اتنفذت — محمد قال تدخل الباتش الجاي)
1. لون السنة (2026/2027) يبقى زي لون الشهور، مش أحمر.
2. عناوين Total Income / Total Expenses / Difference يبقوا أبيض.
3. أحمر أعمدة المصاريف يبقى الأحمر الموحّد #ef4444.

## 13:11 — طلب لون Net (من غير تنفيذ)
محمد عايز البرتقالي أفتح ويميل للأصفر. الاقتراح: #ffb02e دارك / #b4530a لايت. التباين: 8.05 على #262830، 9.61 على #171a17، 10.72 على #0b0c0e. القديم #ff9500 كان 6.69/7.98/8.90.

## 13:16 — دفعة 15.3.105 (مسجلة، مش اتنفذت)
- ترجمة: مفاتيح فيها ＋ (أزرار إضافة قاعدة/هدف/ميزانية) مش بتتطابق → شيل ＋ من المفاتيح التلاتة.
- ترجمة: renderFinancialTools مش بتنادي translateDomTreeToLang بعد الرسم → ضيفها.
- bidi: .empty{unicode-bidi:plaintext} عشان النقطة متقفزش للشمال.
- سويتش "دمج زر الاختصارات مع زر إضافة معاملة" عربي في EN → ضيف مفتاح في i18n-en.js.
- قرار محمد: أسماء الفئات اللي بيكتبها بإيده تترجم ولا لأ؟ (حالياً "المرتب"→Salary بمفتاح سطر 512).
- أزرار .primary.ft-add الحمرا المليانة → فريم أحمر بدون تعبئة (مستني تأكيده).

## 13:11 — لون Net (من غير تنفيذ) — مكرر للمرجعية

## 13:21 — 15.3.105 (محلي)
- قرار محمد: أسماء المدخلات (أقسام/حسابات/بطاقات/أهداف) ماتترجمش. شلت مفتاح "المرتب" وعلّمت عناوين الالتزامات raw. فاضل شاشة إدارة الأقسام.
- قرار محمد: أسهم التاريخ أبيض في كل الشاشات. القاعدة بقت عامة على .step-arrow مش جوه .ym-stepper بس.

## 2026-12-05 14:0x — الدفعة الكبيرة (108→110)
- 14:00 محمد: "نفذ الباقي كله" (عبر Main) — إذن رفع صريح بشرط إن الترجمة متصلحة.
- الفريم: 109 رفعه غلط (الفريم ات رسم على خط الفاصل لأن ::after محجوز للفاصل) → 110 رجّعه على ::before. radius 11، 2px أحمر، 21px طول، 10px بعيد عن الفاصل، ونازل تحت الكلمة.
- الخطة: صف 2027 بقى نفس ألوان 2026، والفرق أبيض في الاتنين (كان mint 67,214,178).
- شريط التاب السفلي = خلفية الصفحة بالظبط في 6 ثيمات (قياس rgb متساوي).
- فريم التاريخ: 136 على 393 و120 على 360 في كل الشاشات والثيمات.
- المحفظة Left: عنوان 164,165,170 ورقم 244,245,247.
- الترجمة: على الحي 110 — EN مفيهوش عربي خالص، AR مفيهوش إنجليزي خالص (شاشات الأدوات المالية + الأربع شاشات الرئيسية).
- "salary" اللي محمد شافه = اسم التزام كتبه هو بنفسه (مدخلات المستخدم مش بتتترجم بقراره 12:47).
- ملاحظة مفتوحة (14:25 Main): محمد بيقول إنه كتب "المرتب" بالعربي وظهر "salary" بالإنجليزي → احتمال تحويل عكسي على المدخلات.
  فحص 15.3.110 على الحي: حطيت "المرتب" في التزام + قسم رئيسي + فرعي + حساب + بطاقة + ميزانية + هدف + معاملة. في EN الاسم فضل عربي، في AR كذلك، وبعد التبديل ذهاب وعودة فضل عربي. مفيش تحويل عكسي.
  الاستنتاج: كان على نسخة أقدم من 15.3.105 (اللي ضافت data-xw-raw على المدخلات). متصلح بالفعل.
- 14:55 نفذ: 15.3.111 على الحي. سبب الـseam كان border-top 1px rgb(51,52,57) على nav.bottom — اتشال. دليل: عمود بكسل من فوق الشريط لجواه 200 بكسل لون واحد rgb(38,40,48).
- 15:01 شريط أندرويد الأبيض: السبب مش CSS الصفحة. اتعدل: viewport-fit=cover، color-scheme حسب الوضع، theme-color بقى يتبع --bg في كل ثيمة ووضع (كان واقف على الغامق)، وmanifest theme_color/background_color من #f4f0e7 (ده اللي كان بيخلي الشريط فاتح) إلى #161618. الإصدار المحلي 15.3.112 مستني نفذ.
- 15:08 نفذ: 15.3.112 على الحي. 12 حالة (6 ثيمات × وضعين): theme-color = --bg = لون الشريط في كل واحدة. الـmanifest بقى #161618.
- 15:20 الوضع الفاتح: شريط النظام فضل غامق. السبب: شريط الحالة فوق بيتبع theme-color (اتظبط)، لكن شريط التنقل تحت بيتلوّن من theme_color بتاع الـmanifest وهو ثابت ومش بيتغير مع الثيمة. الحل المقترح في 15.3.113: شيل theme_color من الـmanifest + color-scheme "only light/dark". مستني نفذ.
- 15:28 نفذ: 15.3.113 على الحي. الـmanifest بقى من غير theme_color، color-scheme "only dark/light". 12 حالة: theme-color = --bg = خلفية html = لون الشريط.
- 15:46 محمد طلب: الخطوط في جدول النسب/المبالغ فوق الرسم البياني وفي قايمة المعاملات في التحليل تبقى زي صفحة السجل بالظبط (مقاس/وزن/لون). أرقام الرسم البياني نفسها مش داخلة.
- 15:47 فحص: جدول التحليل كان 12.16px/400 (الاسم رمادي #7a7b7f، المبلغ أبيض) بينما السجل 11px/300 للاسم و12px/400 للمبلغ الأحمر. شريط التاريخ في التحليل كان مقلوب: التاريخ 12px والمبالغ 12.16px، والسجل العكس.
- 15:56 الإصلاح (محلي، مش مرفوع): جدول التحليل بقى 11px/300 للاسم + 11px للنسبة + 12px/400 أحمر للمبلغ. شريط التاريخ بقى 12.16px #bcbdbf والتاريخ والمبالغ زي السجل. صفوف المعاملات (drill-down) كانت مطابقة أصلاً. اتأكد في 393/360 دارك و لايت.
- 15:52 الفريم (شكل محمد النهائي): منحنى واحد ناعم، طرفين قصيرين بيلفوا لفوق، مفتوح من فوق، حوالين الرقم. التنفيذ: ::after بـ border-bottom 2px + border-radius سفلي 48%/46% (مش mask — الـmask كان بيتمسح من بارسر CSS). العرض = الرقم + 44px، الارتفاع 11px، بعيد ~11px عن الخط الفاصل.
- 15:50 محمد قال الشكل القديم موجود في الريبو — فحصت الـ115 كوميت: مفيش أي قوس/underline منحني في تاريخ styles.css (كل نسخة: خط 2px مستقيم للتاب النشط، مفيش SVG ولا radius منحني). يعني مفيش حاجة أرجّعها؛ الشكل من صورة محمد (تطبيق Money Manager) وبنيتُه من الصورة.
- 15:59 Main: محمد رفض الفريم ("مش نفس الشكل"). طلب قياس الصورة بالبكسل ونفس النسب. القياس: الخط 348px تحت كلمة 134px (2.6×)، العمق 19 (5.5%)، السماكة 6 (1.7%)، طرف 15px طلوع (79%) على 20px أفقي (5.7%)، الأوسط مستقيم 86%، المسافة للكلمة 15px، اللون نفس أحمر الكلمة.
- 16:09 التنفيذ: clip-path polygon محسوب من القياس (الـmask كان بيتمسح من بارسر CSS والنتيجة مستطيل). العرض 122.8px = 94% من الخلية، العمق 7، السماكة 2، اللون currentColor = لون الرقم. مقارنة مرسلة مع المرجع.
- 16:10 محمد: "صغر العرض شويه وارفع الاطراف شويه". التنفيذ: العرض 106px (81% من الخلية) بدل 122.8، الارتفاع 8px، طلوع الطرف 6.4px (80% من العمق)، السماكة 2px بتخف لشعرة عند الطرف. مقارنة جديدة مرسلة.
- 16:15 محمد: "نزله تحت شويه". التنفيذ: bottom من -2px لـ-5px، المسافة بين الرقم والخط بقت 9.4px. العرض والأطراف زي ما هما. مقارنة 3 مرسلة، مستني نفذ.
- 16:17 محمد: "تمام نفذ". اترفع 15.3.116 (كوميت 427df92) على الحي. اتشال بلوك V15.3.114 (safe-area) وmanifest theme_color رجع زي ما كان، فمفيش حاجة من 114/115 في الإصدار. اتأكدت من ملفات الحي والشاشة الحية.
- 16:44 محمد: "الجزء اللي فوق بالأزرق لسه كبير، والجزء اللي تحت بالأخضر تمام". المقصود جدول الأنصبة في شاشة تفاصيل الصنف (subcat-table). قست الحالي على الحي: صف 33px، الاسم 12px/400 أبيض، النسبة 11px/300 أبيض، المبلغ 12px/400 أحمر. القدوة (قايمة المعاملات): الاسم 11px/300 رمادي، الحساب 11px/300 رمادي، المبلغ 12px/400. عملت معاينة محلية بحقن CSS في المتصفح بس (مفيش تعديل في الريبو ولا رفع) واتبعتها لماين.
- 16:46 تلات ملاحظات على شاشة التعديل، جمع بس ومفيش تنفيذ:
  1) صيغة التاريخ: عايز Thu | 03-12-2026 | 07:50 AM. الحالي في #qmDateTrigger تلات قطع: qmDateDisplay (03-12-2026) + qmDateWd ((Thu)) + qmTimeDisplayM (07:50 بنظام 24 ساعة). التنفيذ في quick-entry.js syncQmDateDisplay/syncQmTimeDisplay. نفس التقفيل موجود في هيدر اليوم في السجل والتحليل (transactions.js:593) بصيغة "03-12-2026 | الخميس". باقي الأماكن تاريخ لوحده بدون يوم: فلاتر المعاملات، فترة التحليل، تاريخ سداد البطاقة، النسخ الاحتياطية، درايف.
  2) ضوء Expense الأحمر = تعبئة 13% من لون الأكسنت على التاب المختار (styles.css:7227). لون أكسنت ميزان coral #f0503c فبيبان أحمر. Save = خلفية شفافة + فريم 1px (styles.css:7223). الحل: شيل الـbackground من 7227 بس.
  3) شيل Cancel (#qmBtnCancel) — الإغلاق لسه متاح من بيل "Edit Transaction" (#qmHeaderTitle) ومن الضغط برة الشيت. الصف يبقى Copy | Save | Delete. Delete حالياً معبي #4a2631، Copy معبي #25282f، Save فريم بس. الألوان مستنية تأكيد محمد.
- 16:48 محمد: "نفذ و حدث". اترفع 15.3.117 بـ4 حاجات: صيغة التاريخ في شاشة الإدخال (يوم | تاريخ | وقت 12 ساعة)، شيل تعبئة التاب المختار، أزرار نسخ أزرق/حفظ أخضر/حذف أحمر بدون إلغاء، وصفوف جدول الأنصبة 30px بخط قايمة المعاملات. مقاس التاريخ 11.4px وفوق 393، و10.4px تحت 380 عشان ميتقطعش على 360.
- 17:05 ملاحظات جديدة (جمع بس): كل قيم شاشة الإدخال بنفس الخط/المقاس/اللون (المقترح 12px/400 أبيض، وتحت 380 كله 11.4)، فريم الحساب المختار أرفع (1px بدل 1px + ظل 1.5px)، كلمة Accounts أخضر #3ecf8e وCards amber، وخط الشارت أرفع (2.2 → 1.5 والنقط 3.6 → 3.0). كله متسجل ومستني "نفذ" في 15.3.118.
- 17:06 ملاحظة خامسة: ألوان الحسابات/البطاقات في شاشة Wallet كمان. الحالي: كلمتين .wth-title 12.16/400 رمادي #7a7b7f، وكل واحدة جانبها أيقونة .wth-ico بتاخد currentColor. الخطة: تلوين .wth-left أخضر #3ecf8e للحسابات وamber #f59a3c للبطاقات.
- 17:08 شاشة Plan: قست على الحي — كل النص 12px/400 (عناوين وسنة وشهور)، وده متأكد من صورة محمد نفسه (2026 و2027 وDec وFeb كلهم 14 بكسل ارتفاع). الفرق الحقيقي: ارتفاع صف العناوين/السنة 66px مقابل 37px للشهور، ولون العناوين أبيض #f4f5f7 والشهور رمادي #a4a5aa. المقترح: الارتفاع 46px واللون رمادي زي الشهور، والخط يفضل 12. مستني رد ماين.
- 17:28 Plan: محمد قال "لا صغر الخط شويه". تصحيح: الـ66px كانت خلية السنة بعمودين (33+33). صف العناوين والسنة 33px والشهور 37px. المقترح: 11px للعناوين والسنة، الشهور 12، ولون السنة رمادي زي الشهور. متأكد مفيش قطع على 393 و360. باقي الباتش 15.3.118 مستني "نفذ".
- 17:34 محمد: "ماشي تمام حدث" (اتسلمت عبر ماين) — تنفيذ 15.3.118 بستة حاجات. اللي اتعمل: (1) كل قيم شاشة الإدخال 12px/400 بلون النص (11.4px تحت 380)، (2) فريم الحساب المختار inset 1px بلونه وبorder شفاف، (3) Accounts #3ecf8e / Cards #f59a3c في شاشة الإدخال، (4) نفس اللونين على .wth-left/.wth-title في شاشة المحفظة (الأيقونة currentColor)، (5) خط الشارت 2.2→1.5 والنقط r 3.6→3، (6) Plan: عناوين الأعمدة والسنة 11px والسنة رمادي زي الشهور. اتأكد محلياً في 393 و360. البامب: core.js 15.3.118، sw.js v15.3.118، index.html ?v=15.3.118، version.json.
- 18:33 محمد: "سيبك من العربي". شغل الفونت العربي اتلغى بالكامل. الحي بيفضل 15.3.118 ومحصلش أي رفع. الشغل الملغي محفوظ في برانش keep/ar-font-15.3.119 (كوميت cdb7409) ومش بيتقدم في أي شغل جاي.
- 18:35 محمد: "عايز اليمين يكون زي ع الشمال" + "اه" على سؤال الرفع. القياس على الحي: العناوين 12px/400/rgb(122,123,127) والقيم كانت 12px/400/rgb(244,245,247) — الفرق في اللون بس. التنفيذ في 15.3.120: بلوك في styles.css بيدي القيم color:var(--muted) (نفس لون العناوين)؛ المقاس والوزن زي ما هما. اتأكد محلياً 393/360 إن القيم بقت rgb(122,123,127) والعناوين زي ما هي.
- 18:57 محمد: "خلي حجم الخط اللي تحت زي اللى فوق" + "نفذ". القياس على الحي: أزرار الحسابات/البطاقات في الدوك كانت 10.6px/300 والقيم فوق 12px/400. التنفيذ في 15.3.121: .qm-bottom-dock .qg-item و.mm-cat-item span بقت 12px (11.4 تحت 380)، والوزن سايب 300 زي ما كان (الطلب كان مقاس بس). اتأكد محلياً 393/360: أطول اسم "Fawry - Credit" 83.1px جوه زرار 116.3 (فاضل 33.3) و78.8 جوه 105.3 على 360 (فاضل 26.5)، مفيش قطع ولا سطرين.
- 19:06 تلات ملاحظات على شاشة Transfer. القياس على الحي (15.3.121): العناوين كلها بتبدأ وتنتهي عند 118.1، والقيم كانت بتختلف: Date 132.1، From 128.1، To 132.1، Amount 128.1، Note 128.1 (فرق 4px). صف To كان لسه 12.96px/400 أبيض rgb(244,245,247) لأن #qmToAccSelectedText مش موجود في قوايم 15.3.118/15.3.120. التابات: المختار بس له فريم بلون الأكسنت coral والباقي فريم شفاف.
- 19:06 التنفيذ في 15.3.122 (محلي، مش مرفوع): (1) #qmAccTrigger padding-left 8px و#qmAmount/#qmNote padding-left 8px → كل القيم بقت تبدأ عند 132.1 بالظبط (اتأكد على 393 و360). (2) #qmToAccSelectedText اتضاف: 12px/400 ولون var(--muted) (11.4 تحت 380). (3) فريم 1px بلون لكل تاب: Income var(--blue) rgb(90,162,255) زي زرار Copy، Expense var(--red) rgb(255,97,85)، Transfer #3ecf8e زي زرار Save؛ والمختار بياخد نفس لونه + تعبئة 10%. التابات مفيش سكرول أفقي على 393 ولا 360 (357/324 عرض المحتوى زي العميل).
- 19:30 محمد: "لا قصدي تتلون لما اختار حاجه فيها بس". التنفيذ في 15.3.123 (محلي، مش مرفوع): شيلت الفريم الدايم من التابات التانية (border شفاف + نص رمادي + بدون تعبئة) وسيبت اللون للتاب المختار بس بلونه هو: Income rgb(90,162,255)، Expense rgb(255,97,85)، Transfer rgb(62,207,142) + تعبئة 10%. اتأكد على 393 و360 في الحالتين (Expense مختار وTransfer مختار) ومفيش سكرول.
- 19:39 محمد: "نفذ على طول" على خمس ملاحظات (اتأكدت من كلامه في واتساب 19:38:53). التنفيذ في 15.3.124: (1) سهم التبديل في التحويل بقى أخضر #3ecf8e — نفس أخضر تاب Transfer وزرار Save. (2) التابات اللي فوق: شيلت التعبئة 10% وشيلت الضل، والفريم الملون للتاب المختار بس بلونه (Income أزرق، Expense أحمر، Transfer أخضر) والباقي شفاف ورمادي. (3) زرار Save بقى مخفي لحد ما المبلغ أكبر من صفر — syncQmSaveVisibility في quick-entry.js بينده من updateQmCalcDisplay و renderQuickPickers. اتأكد: فاضي = none، بعد كتابة 4 = block، بعد المسح = none. (4) الكيباد: كل الأزرار خلفية شفافة وبدون ظل، وفريم ملون لـ + و - و = بس (+ و = بلون الأكسنت var(--mint)، - برتقالي var(--orange))، والباقي فريم رمادي --line2. (5) البطاقات في التحويل: الكود بيضيف state.cards في وضع expense بس (quick-entry.js renderQuickPickers)، وسكة حفظ التحويل بتتحقق من state.accounts بس (management.js validateTransferCurrencies) وأرصدة البطاقات جاية من cardOps/cardPayments. يعني التحويل مش بيمس حساب البطاقة، فإظهارها كان هيطلّع أرقام غلط. القرار من الكود: التحويل بيفضل حسابات بس زي وضع Income. اتأكد محلياً على 393.
- 20:47 محمد (عبر ماين): «زرار Save يبقى أحمر فريم ونص» + «+ و - من غير أي لون، فريم رمادي زي باقي الأزرار، و= يفضل بلونه». اترفع في 15.3.125 لوحده من غير منطق البطاقات (ده متشال في stash ومستني معاينة). القياس محلياً على 393: Save border/color rgb(255,97,85) وخلفية شفافة، + و - فريم rgb(64,65,74) زي باقي الأزرار ونصهم rgb(244,245,247)، = لسه rgb(67,214,178).
- 20:46-20:52 معاينة منطق البطاقات (محلي، مش مرفوع، على برانش preview/card-transfer-15.3.126): البطاقات بقت تظهر في Transfer (من وإلى) وIncome. لقيت إن «إضافة رصيد» في شاشة البطاقة = حقل «الرصيد المتاح» وبيحسب card.balance = max(0, limit - available - opsOutstanding)، والمستحق الكلي = card.balance + مستحق العمليات (cardOps). فالسحب من بطاقة بيتسجل كعملية بطاقة نوع swipe (زي شراء البطاقة في Expense) → المستحق يزيد ويظهر في المستحق الشهري وكشف البطاقة. والسداد/الاسترداد بيقلل المستحق بنفس ترتيب السداد الموجود: الرصيد المسجل على البطاقة الأول ثم العمليات المفتوحة الأقدم أولاً (op.paid / schedule.paid). الرصيد المسجل مش بيقبل سالب، فسداد أكبر من المستحق بيترفض برسالة. الأرقام: سحب 500 من QNB - Credit → المستحق 3000→3500 وفودافون -265→235؛ سداد 1000 من Cash لـSuez - Credit → Cash 13420.17→12420.17 والمستحق 3000→2000؛ Income 400 على Cairo - Credit → 2000→1600؛ الحذف بيرجع كل رقم زي ما كان بالظبط؛ تعديل 500→800 بيعدل الرصيد صح؛ تحويل بطاقة لنفسها مرفوض.
- 21:01 محمد: «لا ماتشغلش بالك سبها مفتوحه» — شيلت رفض السداد/الريفند الأكبر من المستحق. دلوقتي cardTotalOutstanding مسموح يبقى سالب (رصيد ليه على البطاقة)، والزيادة بعد تغطية كل المستحق بتروح على card.balance بالسالب، والرصيد المتاح بيزيد فوق الحد (limit + الرصيد اللي ليه). شيلت كمان الـ max(0) من حساب رصيد البطاقة في شاشة التعديل عشان الائتمان م يتمسحش لما يحفظ من غير تغيير، ومن xwCardOwedAt عشان عمود «Left» يبان صح. اتأكد: سداد 4000 على مستحق 3000 → المستحق -1000 والمتاح 24,303.60 على حد 23,303.60، والمديونيات بقت -4,000 والصافي 34,207.74؛ ريفند 5000 على مستحق 2000 → المستحق -3000؛ كشف البطاقة بيعرض السداد كدخل +4,000؛ الحذف بيرجع كل رقم زي ما كان؛ تعديل البطاقة وحفظها من غير تغيير بيحافظ على الائتمان.
- 21:10 محمد: «اه» على نشر منطق البطاقات + إصلاح عمود Expenses. اترفع 15.3.126. إصلاح Expenses: xwCardMonthSpent كان بيجمع معاملة الشراء (source card-purchase:opId) وعملية البطاقة نفسها؛ دلوقتي بيتخطى أي معاملة source بتاعتها بتشاور على عملية موجودة في cardOps. اتأكد محلياً: شراء 1000 بقى 1,000 بدل 2,000، والمستحق زي ما هو.
- 21:11 محمد: زرار Save الأحمر في شاشة الإضافة بس، والتعديل يرجع أخضر. التنفيذ في 15.3.127: كلاس is-edit على #quickModal من setQuickTxType (بيتحط لما qmState.editId موجود)، وقاعدة الأحمر بقت #quickModal:not(.is-edit) بس. اتأكد محلياً: إضافة = rgb(255,97,85)، تعديل معاملة = rgb(62,207,142).
