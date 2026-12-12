/* X-Wallet financial tools home. V15.3.146: الالتزامات/الأهداف/الميزانيات/القواعد المتكررة
   were removed from the tools list . Only الخطة,
   حاسبة المرتب and التقرير السنوي remain. The old goals/budgets/recurringRules/commitments
   data is left untouched in state (backup/sync still carry it) but has no UI and recurring
   rules no longer auto-create transactions. */
function financialToolsPanel(){return document.getElementById('financialToolsModal');}
function openFinancialTools(){
  financialToolsPanel()?.classList.add('show');renderFinancialTools();
}
function backFinancialTools(){closeFinancialTools();}
function launchFinancialToolWindow(kind){
  const id=kind==='salary'?'salaryModal':kind==='plan'?'planModal':'annualReportModal';
  document.getElementById(id)?.classList.add('financial-tool-child');
  if(kind==='salary')openSalaryModal();else if(kind==='plan')openPlanModal();else openAnnualReportModal();
}
function closeFinancialTools(){financialToolsPanel()?.classList.remove('show');}
function renderFinancialTools(){
  const body=document.getElementById('financialToolsBody');if(!body)return;
  const title=document.getElementById('financialToolsTitle');if(title)title.textContent='أدوات مالية';
  body.innerHTML='<div class="ft-home-list">'+[
    ['🗓','الخطة','دخل ومصاريف الشهور الجاية',"launchFinancialToolWindow('plan')"],
    ['💼','حاسبة المرتب','حساب المرتب وتفاصيله',"launchFinancialToolWindow('salary')"],
    ['📊','التقرير السنوي','عرض تقرير السنة',"launchFinancialToolWindow('yearly')"]
  ].map(([icon,label,detail,action])=>'<button type="button" class="more-menu-row" onclick="'+action+'"><span class="more-menu-icon" aria-hidden="true">'+icon+'</span><span><span class="more-menu-name">'+label+'</span><small>'+detail+'</small></span></button>').join('')+'</div>';
  if(typeof translateDomTreeToLang === 'function') translateDomTreeToLang(body, state?.prefs?.lang || 'ar');
}
