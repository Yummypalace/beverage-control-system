// 销售提成：每一条待保存记录独立保存日期和员工，避免最后选择的员工覆盖前面记录。
(function(){
'use strict';let installed=false,entryLines=[];
function todaySG(){return new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Singapore'});}function recordDate(r){return r.operation_date||new Date(r.created_at).toLocaleDateString('en-CA',{timeZone:'Asia/Singapore'});}
function wait(){if(typeof sb==='undefined'||typeof items==='undefined'||typeof commissions==='undefined'||typeof render!=='function'||!document.getElementById('commission')||!document.getElementById('itemOperationDate')){setTimeout(wait,150);return;}install();}
function install(){if(installed)return;installed=true;addStyle();const originalOpenStock=openStock;openStock=function(id,action){originalOpenStock(id,action);const w=document.getElementById('sellerWrap');if(w){w.classList.add('hidden');w.style.display='none';}};build();document.getElementById('commissionSummaryFixed')?.remove();document.getElementById('commissionSummaryBackdrop')?.remove();const old=render;render=function(){old();refresh();};refresh();}
function addStyle(){if(document.getElementById('commissionPolishStyle'))return;const s=document.createElement('style');s.id='commissionPolishStyle';s.textContent=`
#commission{padding:0!important;overflow-x:hidden!important;overflow-y:visible!important;position:relative;width:100%;max-width:100%;min-width:0}
#commission>.section-head{padding:16px 18px 10px;margin:0!important;background:#fff}
#manualCommissionPanel{border:0!important;border-bottom:1px solid #e5eaf0!important;border-radius:0!important;padding:16px 18px!important;background:#fff!important;box-shadow:none!important}
#manualCommissionPanel .commission-head{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;padding-bottom:10px;border-bottom:1px solid #eef1f5}
#manualCommissionPanel .commission-head h2{margin:0;font-size:18px;color:#102a43}
#manualCommissionPanel .commission-badge{font-size:12px;color:#52606d;background:#f1f5f9;border-radius:999px;padding:6px 10px}
#manualCommissionPanel label,#manualCommissionFilterPanel label{font-size:12px;color:#667085;font-weight:600;display:flex;flex-direction:column;gap:6px}
#manualCommissionPanel input,#manualCommissionPanel select,#manualCommissionFilterPanel input,#manualCommissionFilterPanel select{background:#fff;border:1px solid #d9e0e8;border-radius:10px;min-height:42px;padding:9px 11px;font-weight:500}
#manualCommissionPanel input:focus,#manualCommissionPanel select:focus,#manualCommissionFilterPanel input:focus,#manualCommissionFilterPanel select:focus{outline:none;border-color:#183b56;box-shadow:0 0 0 3px rgba(24,59,86,.08)}
.commission-main-fields{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-bottom:14px}
.commission-item-box{border:1px solid #e5eaf0;border-radius:14px;padding:14px;background:#f8fafc}
.commission-item-row{display:grid;grid-template-columns:minmax(240px,2fr) 110px 135px auto;gap:10px;align-items:end}
#addCommissionLineBtn{min-height:42px;padding:9px 16px;white-space:nowrap}
#commissionEntryLines{margin-top:12px}
.commission-empty{padding:14px;text-align:center;color:#98a2b3;font-size:13px;background:#fff;border:1px dashed #d9e0e8;border-radius:10px}
.commission-entry-line{display:grid;grid-template-columns:100px 120px minmax(170px,1fr) 70px 90px 95px 60px;gap:9px;align-items:center;padding:11px 12px;margin-top:8px;background:#fff;border:1px solid #e8edf2;border-radius:10px}
.commission-entry-line b{color:#17324d}.commission-entry-line .entry-employee{font-weight:700;color:#102a43}.commission-entry-line .entry-amount{font-weight:700;color:#0b7a53}.commission-entry-line .red{padding:6px 8px;font-size:12px}
.commission-note-row{display:flex;align-items:flex-end;gap:12px;margin-top:12px}
.commission-note-row>label{flex:1;min-width:0;margin:0!important}
#manualCommissionNote{width:100%}
#saveManualCommissionBtn{min-width:120px;min-height:42px;white-space:nowrap}
#saveManualCommissionBtn{background:#087f5b!important;color:#fff!important}#saveManualCommissionBtn:hover{background:#066b4c!important}
#manualCommissionMessage{min-height:18px;margin:8px 0 0}
.commission-footer{display:none!important}
#commissionMonthArchive{padding:0 18px;margin:12px 0 10px!important}
#manualCommissionFilterPanel{display:grid!important;grid-template-columns:170px minmax(190px,1fr) 170px 170px max-content!important;gap:10px!important;padding:14px 16px!important;margin:12px 18px 16px!important;border:1px solid #e5e7eb!important;border-radius:12px!important;background:#fff!important}
#manualCommissionSummary{display:inline-flex!important;align-items:center;width:max-content!important;max-width:calc(100% - 36px)!important;min-height:40px;padding:8px 14px;margin:10px 18px!important;border-radius:10px;background:#eef4f8;color:#173b5e;font-weight:700;font-size:14px;position:relative;z-index:1;box-shadow:none}
#commission .commission-table-scroll{margin:0 18px 18px!important;width:calc(100% - 36px)!important;max-width:calc(100% - 36px)!important;min-width:0!important;overflow-x:auto!important;overflow-y:auto!important;-webkit-overflow-scrolling:touch;border:1px solid #e5e7eb;border-radius:12px!important;max-height:64vh!important}
#commission .commission-table-scroll table{width:100%!important;min-width:920px!important;border-collapse:separate!important;border-spacing:0!important;table-layout:auto!important}
#commission .commission-table-scroll thead th{padding:11px 10px!important;text-align:center!important;white-space:nowrap!important}
#commission .commission-table-scroll thead th{position:sticky!important;top:0!important;z-index:12!important;background:#f8fafc!important}
#commission .commission-table-scroll tbody td{padding:11px 10px!important;vertical-align:middle!important;text-align:center!important;white-space:nowrap!important}
#commission .commission-table-scroll th:nth-child(2),#commission .commission-table-scroll td:nth-child(2),
#commission .commission-table-scroll th:nth-child(3),#commission .commission-table-scroll td:nth-child(3),
#commission .commission-table-scroll th:nth-child(7),#commission .commission-table-scroll td:nth-child(7),
#commission .commission-table-scroll th:nth-child(8),#commission .commission-table-scroll td:nth-child(8){text-align:left!important}
#commission .commission-table-scroll th:nth-child(1),#commission .commission-table-scroll td:nth-child(1){width:110px}
#commission .commission-table-scroll thead th:first-child,#commission .commission-table-scroll tbody td:first-child{padding-left:13px!important;text-align:left!important}
#commission .commission-table-scroll th:nth-child(2),#commission .commission-table-scroll td:nth-child(2){min-width:110px}
#commission .commission-table-scroll th:nth-child(3),#commission .commission-table-scroll td:nth-child(3){min-width:150px}
#commission .commission-table-scroll th:nth-child(4),#commission .commission-table-scroll td:nth-child(4){width:76px}
#commission .commission-table-scroll th:nth-child(5),#commission .commission-table-scroll td:nth-child(5){width:100px}
#commission .commission-table-scroll th:nth-child(6),#commission .commission-table-scroll td:nth-child(6){width:100px}
#commission .commission-table-scroll th:nth-child(7),#commission .commission-table-scroll td:nth-child(7){min-width:130px}
#commission .commission-table-scroll th:nth-child(8),#commission .commission-table-scroll td:nth-child(8){min-width:210px}
#commission .commission-table-scroll th:first-child,#commission .commission-table-scroll td:first-child{left:auto!important;box-shadow:none!important;min-width:124px!important}
#commission .commission-table-scroll thead th:first-child{position:sticky!important;top:0!important;z-index:12!important}
#commission .commission-table-scroll tbody td:first-child{position:static!important;z-index:auto!important}
#commission .commission-table-scroll thead th:first-child{background:#f8fafc!important}
#commission .commission-table-scroll thead th:nth-child(9){position:sticky!important;top:0!important;right:auto!important;z-index:20!important;min-width:82px;background:#f8fafc!important;box-shadow:0 1px 0 #e5e7eb!important}
#commission .commission-table-scroll tbody td:nth-child(9){position:static!important;right:auto!important;z-index:auto!important;min-width:82px;background:inherit!important;box-shadow:none!important}
#commission .commission-table-scroll td:nth-child(9) .red{padding:7px 11px;font-size:12px;white-space:nowrap}
#commission .commission-table-scroll th:nth-child(8),#commission .commission-table-scroll td:nth-child(8){width:270px!important;min-width:270px!important;max-width:none!important;white-space:nowrap!important;overflow:visible!important;text-overflow:clip!important}
#commission .commission-table-scroll thead th:first-child{position:sticky!important;top:0!important;left:auto!important;text-align:left!important;z-index:20!important}
#commission .commission-table-scroll tbody td:first-child{position:static!important;left:auto!important;white-space:nowrap!important}
@media(max-width:1180px){#manualCommissionFilterPanel{grid-template-columns:repeat(4,minmax(145px,1fr))!important}#manualCommissionFilterPanel>div:last-child{grid-column:1/-1!important}}
@media(max-width:820px){#manualCommissionFilterPanel{grid-template-columns:1fr 1fr!important;padding:12px!important}#commissionMonthArchive{padding:0 12px}#manualCommissionSummary{margin:10px 12px!important}#commission .commission-table-scroll{margin:0 12px 14px}}

@media(max-width:900px){.commission-main-fields{grid-template-columns:1fr}.commission-item-row{grid-template-columns:1fr 1fr}.commission-item-row label:first-child{grid-column:1/-1}.commission-entry-line{grid-template-columns:90px 110px 1fr 65px}.commission-entry-line .entry-rate,.commission-entry-line .entry-amount{display:none}.commission-entry-line button{grid-column:4}.commission-note-row{align-items:flex-end}.commission-note-row>label{flex:1}#saveManualCommissionBtn{min-width:110px}}
@media(max-width:560px){.commission-note-row{flex-direction:column;align-items:stretch}#saveManualCommissionBtn{width:100%}}
`;document.head.appendChild(s);}
function installSummaryPin(){
  const summary=document.getElementById('manualCommissionSummary');
  const section=document.getElementById('commission');
  if(!summary||!section)return;
  // Safari: use a body-level fixed copy rather than sticky inside nested scroll layouts.
  const pinned=document.createElement('div');
  pinned.id='commissionSummaryFixed';
  pinned.setAttribute('aria-hidden','true');
  pinned.style.cssText='display:none;position:fixed;top:55px;z-index:5200;pointer-events:none;width:max-content;max-width:calc(100vw - 24px);padding:8px 14px;border-radius:10px;background:#eef4f8;color:#173b5e;font-weight:700;font-size:14px;line-height:24px;box-shadow:0 3px 12px rgba(15,23,42,.16);white-space:nowrap;overflow:hidden;text-overflow:ellipsis';
  document.body.appendChild(pinned);
  const backdrop=document.createElement('div');backdrop.id='commissionSummaryBackdrop';backdrop.style.cssText='display:none;position:fixed;top:0;height:48px;background:#fff;z-index:5100;pointer-events:none;border-bottom:1px solid #e5e7eb;box-sizing:border-box';document.body.appendChild(backdrop);
  function update(){
    summary.style.setProperty('display','inline-block','important');
    summary.style.setProperty('width','max-content','important');
    summary.style.setProperty('max-width','calc(100% - 36px)','important');
    const visible=getComputedStyle(section).display!=='none'&&getComputedStyle(section).visibility!=='hidden';
    const rect=summary.getBoundingClientRect(),sectionRect=section.getBoundingClientRect();
    const header=document.getElementById('commissionHeaderOnlyOverlay');const headerHeight=header&&header.style.display==='block'?header.getBoundingClientRect().height:0;const pinTop=0;const shouldPin=visible&&rect.top<0&&sectionRect.bottom>headerHeight+48;
    pinned.style.display=shouldPin?'block':'none';
    backdrop.style.display=shouldPin?'block':'none';
    if(shouldPin){
      backdrop.style.left=Math.max(0,sectionRect.left)+'px';
      backdrop.style.width=Math.max(0,Math.min(window.innerWidth,sectionRect.right)-Math.max(0,sectionRect.left))+'px';
      pinned.textContent=summary.textContent;
      pinned.style.top=pinTop+'px';
      pinned.style.left=Math.max(0,sectionRect.left+18)+'px';
    }
  }
  const observer=new MutationObserver(update);
  observer.observe(summary,{childList:true,characterData:true,subtree:true});
  window.addEventListener('scroll',update,{passive:true});
  window.addEventListener('resize',update,{passive:true});
  document.addEventListener('scroll',update,{passive:true,capture:true});
  update();
}
function build(){const section=document.getElementById('commission');if(document.getElementById('manualCommissionPanel'))document.getElementById('manualCommissionPanel').remove();const p=document.createElement('div');p.id='manualCommissionPanel';p.innerHTML=`<div class="commission-head"><h2>销售提成录入</h2></div><div class="commission-item-box"><div class="commission-main-fields"><label>日期<input id="manualCommissionDate" type="date"></label><label>员工<input id="manualCommissionSeller" list="manualCommissionSellerList" placeholder="员工姓名"><datalist id="manualCommissionSellerList"></datalist></label></div><div class="commission-item-row"><label>饮料<select id="manualCommissionItem"></select></label><label>数量<input id="manualCommissionQty" type="number" min="0.01" step="0.01" placeholder="0"></label><label>单位提成 SGD<input id="manualCommissionRate" type="number" min="0" step="0.01"></label><button id="addCommissionLineBtn" class="secondary">＋ 添加</button></div><div id="commissionEntryLines"></div><div class="commission-note-row"><label>备注<input id="manualCommissionNote" placeholder="备注（选填）"></label><button id="saveManualCommissionBtn" class="green">保存记录</button></div></div><div id="manualCommissionMessage" class="hint"></div>`;section.insertBefore(p,section.firstChild);document.getElementById('manualCommissionDate').value=todaySG();document.getElementById('manualCommissionItem').onchange=fillRate;document.getElementById('addCommissionLineBtn').onclick=addLine;document.getElementById('saveManualCommissionBtn').onclick=saveAll;
const filter=document.getElementById('manualCommissionFilterPanel');if(filter)filter.remove();const f=document.createElement('div');f.id='manualCommissionFilterPanel';f.innerHTML=`<label>员工<select id="commissionSellerFilter"><option value="">全部员工</option></select></label><label>饮料<input id="commissionItemFilter" list="commissionItemFilterList" placeholder="全部饮料 / 输入名称搜索" autocomplete="off"><datalist id="commissionItemFilterList"></datalist></label><label>开始日期<input id="commissionDateFrom" type="date"></label><label>结束日期<input id="commissionDateTo" type="date"></label><div style="display:flex;align-items:flex-end"><button id="clearCommissionFiltersBtn" class="secondary" style="width:100%;min-height:42px">重置</button></div>`;const table=section.querySelector('table');if(table&&!table.closest('.commission-table-scroll')){const scrollBox=document.createElement('div');scrollBox.className='commission-table-scroll';table.parentNode.insertBefore(scrollBox,table);scrollBox.appendChild(table);}section.insertBefore(f,table.closest('.commission-table-scroll')||table);let summary=document.getElementById('manualCommissionSummary');if(summary)summary.remove();summary=document.createElement('div');summary.id='manualCommissionSummary';section.insertBefore(summary,table.closest('.commission-table-scroll')||table);const h=section.querySelector(':scope>.section-head h2');if(h)h.textContent='销售提成记录';const hr=table.querySelector('thead tr');if(hr)hr.innerHTML='<th>日期</th><th>员工</th><th>饮料</th><th>数量</th><th>单位提成</th><th>提成金额</th><th>备注</th><th>录入账号</th><th>操作</th>';['commissionSellerFilter','commissionItemFilter','commissionDateFrom','commissionDateTo'].forEach(id=>document.getElementById(id).onchange=renderRows);document.getElementById('clearCommissionFiltersBtn').onclick=()=>{['commissionSellerFilter','commissionItemFilter','commissionDateFrom','commissionDateTo'].forEach(id=>document.getElementById(id).value='');renderRows();};}
function refresh(){const entry=document.getElementById('manualCommissionItem'),filter=document.getElementById('commissionItemFilter'),filterList=document.getElementById('commissionItemFilterList');if(!entry||!filter)return;const ev=entry.value,fv=filter.value,sorted=[...items].sort((a,b)=>String(a.name).localeCompare(String(b.name),'zh-CN',{numeric:true,sensitivity:'base'}));entry.innerHTML='<option value="">请选择饮料</option>'+sorted.map(x=>`<option value="${x.id}">${esc(x.name)}${x.spec?' · '+esc(x.spec):''}</option>`).join('');const names=[...new Set([...sorted.map(x=>x.name),...commissions.map(x=>x.item_name).filter(Boolean)])].sort((a,b)=>String(a).localeCompare(String(b),'zh-CN',{numeric:true,sensitivity:'base'}));if(filterList)filterList.innerHTML=names.map(x=>`<option value="${esc(x)}"></option>`).join('');filter.value=fv;if([...entry.options].some(o=>o.value===ev))entry.value=ev;const sellers=[...new Set(commissions.map(x=>x.seller_name).filter(Boolean))].sort();document.getElementById('manualCommissionSellerList').innerHTML=sellers.map(x=>`<option value="${esc(x)}"></option>`).join('');const sf=document.getElementById('commissionSellerFilter'),sv=sf.value;sf.innerHTML='<option value="">全部员工</option>'+sellers.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');if([...sf.options].some(o=>o.value===sv))sf.value=sv;renderLines();renderRows();}
function fillRate(){const x=items.find(i=>i.id===document.getElementById('manualCommissionItem').value);document.getElementById('manualCommissionRate').value=x?Number(x.commission_per_unit||0).toFixed(2):'0.00';}
function addLine(){const date=document.getElementById('manualCommissionDate').value,seller=document.getElementById('manualCommissionSeller').value.trim(),id=document.getElementById('manualCommissionItem').value,x=items.find(i=>i.id===id),qty=Number(document.getElementById('manualCommissionQty').value),rate=Number(document.getElementById('manualCommissionRate').value||0);if(!date)return alert('请选择日期');if(!seller)return alert('请选择员工');if(!x)return alert('请选择饮料');if(!Number.isFinite(qty)||qty<=0)return alert('请输入有效数量');if(!Number.isFinite(rate)||rate<0)return alert('请输入有效提成');entryLines.push({operation_date:date,seller_name:seller,item_id:x.id,item_name:x.name,quantity:qty,rate});document.getElementById('manualCommissionItem').value='';document.getElementById('manualCommissionQty').value='';document.getElementById('manualCommissionRate').value='';renderLines();}
function renderLines(){const box=document.getElementById('commissionEntryLines');if(!box)return;box.innerHTML=entryLines.map((x,i)=>`<div class="commission-entry-line"><span>${esc(x.operation_date)}</span><span class="entry-employee">${esc(x.seller_name)}</span><b>${esc(x.item_name)}</b><span>× ${x.quantity}</span><span class="entry-rate">$${Number(x.rate).toFixed(2)}</span><span class="entry-amount">$${(x.quantity*x.rate).toFixed(2)}</span><button class="red" onclick="window.removeCommissionEntryLine(${i})">删除</button></div>`).join('')||'<div class="commission-empty">尚未添加饮料</div>';}
async function saveAll(){const note=document.getElementById('manualCommissionNote').value.trim(),msg=document.getElementById('manualCommissionMessage');if(!entryLines.length)return alert('请至少添加一条销售记录');const payload=entryLines.map(x=>({item_id:x.item_id,item_name:x.item_name,seller_name:x.seller_name,quantity:x.quantity,commission_per_unit:x.rate,commission_amount:x.quantity*x.rate,operation_date:x.operation_date,note,user_email:userEmail()}));msg.textContent='保存中...';const {error}=await sb.from('commission_logs').insert(payload);if(error){msg.textContent='';return alert('保存失败：'+error.message);}entryLines=[];document.getElementById('manualCommissionNote').value='';document.getElementById('manualCommissionSeller').value='';const employeeSelect=document.getElementById('manualCommissionEmployeeSelect');if(employeeSelect)employeeSelect.value='';msg.textContent='保存成功';renderLines();await loadAll();}
async function del(id){if(!await window.appConfirm('确认删除该销售提成记录？'))return;const {error}=await sb.from('commission_logs').delete().eq('id',id);if(error)return alert('删除失败：'+error.message);await loadAll();}
function renderRows(){const body=document.getElementById('commissionBody'),summary=document.getElementById('manualCommissionSummary');if(!body||!summary)return;const seller=document.getElementById('commissionSellerFilter')?.value||'',name=(document.getElementById('commissionItemFilter')?.value||'').trim().toLowerCase(),from=document.getElementById('commissionDateFrom')?.value||'',to=document.getElementById('commissionDateTo')?.value||'';const rows=[...commissions].filter(r=>{const d=recordDate(r);return(!seller||r.seller_name===seller)&&(!name||String(r.item_name||'').toLowerCase().includes(name))&&(!from||d>=from)&&(!to||d<=to);}).sort((a,b)=>{const dc=recordDate(b).localeCompare(recordDate(a));if(dc!==0)return dc;return String(b.created_at||'').localeCompare(String(a.created_at||''));});summary.textContent=`记录 ${rows.length}｜销售数量 ${rows.reduce((s,r)=>s+Number(r.quantity||0),0)}｜提成 ${rows.reduce((s,r)=>s+Number(r.commission_amount||0),0).toFixed(2)}`;body.innerHTML=rows.map(r=>`<tr><td>${esc(recordDate(r))}</td><td><b>${esc(r.seller_name||'')}</b></td><td>${esc(r.item_name||'')}</td><td>${Number(r.quantity||0)}</td><td>${String.fromCharCode(36)}${Number(r.commission_per_unit||0).toFixed(2)}</td><td class="money">${String.fromCharCode(36)}${Number(r.commission_amount||0).toFixed(2)}</td><td>${esc(r.note||'')}</td><td>${esc(r.user_email||'')}</td><td><button class="red" onclick="window.deleteCommissionRecord('${r.id}')">删除</button></td></tr>`).join('')||'<tr><td colspan="9">暂无销售记录</td></tr>';}
window.removeCommissionEntryLine=i=>{entryLines.splice(i,1);renderLines();};window.deleteCommissionRecord=del;wait();
})();