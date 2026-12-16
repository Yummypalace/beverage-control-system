// 饮料转换：只修正先按 POS 误出库的实物库存；月结继续以原 POS 开单品项计算。
(function(){
  'use strict';
  const $=id=>document.getElementById(id);
  const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Singapore'});
  const safe=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  let saving=false;
  let allConversions=[];
  let fetching=false;
  let pageInstalled=false;
  let historyItemNames=new Map();
  function init(){
    if(typeof sb==='undefined'||typeof items==='undefined'||!document.querySelector('#inventory .toolbar')){setTimeout(init,180);return;}
    if($('beverageConversionBtn'))return;
    installHistoryPage();
    const b=document.createElement('button');
    b.id='beverageConversionBtn';b.type='button';b.className='secondary';b.textContent='饮料转换';
    b.onclick=open;
    document.querySelector('#inventory .toolbar').appendChild(b);
    const d=document.createElement('dialog');d.id='beverageConversionDialog';
    d.innerHTML=`<div class="modal">
      <h3>饮料转换 · 库存品项更正</h3>
      <p class="hint" style="line-height:1.7">已按 POS 误开品项录入出库后，发现顾客实际喝的是另一款饮料，可在这里转换。<b>POS 开成的饮料加回库存，实际喝的饮料扣库存；原出库记录和 POS 销量都不变。</b> 月结按原 POS 品项核对，并在该饮料下方注明实际饮用转换。</p>
      <div class="grid2">
        <label class="full">转换对应的出库日期<input type="date" id="beverageConversionDate"></label>
        <label>POS 开成（库存加回）<select id="beverageConversionFrom"></select></label>
        <label title="选择原来错误扣库存的位置；该位置需有足够的原出库数量">加回位置<select id="beverageConversionWrongLocation"><option value="fridge">冰箱</option><option value="warehouse">仓库</option></select></label>
        <label>实际喝了（库存扣减）<select id="beverageConversionTo"></select></label>
        <label>扣减位置<select id="beverageConversionActualLocation"><option value="fridge">冰箱</option><option value="warehouse">仓库</option></select></label>
        <label class="full">数量<input id="beverageConversionQty" type="number" min="0.01" step="0.01" value="1"></label>
        <label class="full">备注（选填）<input id="beverageConversionNote" placeholder="例如：顾客喝无糖可乐，POS 误开可乐"></label>
      </div>
      <div id="beverageConversionPreview" class="hint" style="margin-top:12px;line-height:1.7"></div>
      <div class="modalfooter"><button type="button" class="secondary" id="beverageConversionClose">取消</button><button type="button" class="green" id="beverageConversionSave">确认转换</button></div>
    </div>`;
    document.body.appendChild(d);
    $('beverageConversionClose').onclick=()=>d.close();
    $('beverageConversionSave').onclick=save;
    for(const id of ['beverageConversionFrom','beverageConversionTo','beverageConversionQty'])$(id).addEventListener('input',preview);
  }
  function selected(id){return (typeof items!=='undefined'?items:[]).find(x=>String(x.id)===$(id)?.value);}
  function open(){
    const list=Array.isArray(items)?items:[];
    const opts='<option value="">请选择饮料</option>'+list.slice().sort((a,b)=>String(a.name).localeCompare(String(b.name),'zh-CN')).map(x=>`<option value="${safe(x.id)}">${safe(x.name)}</option>`).join('');
    $('beverageConversionFrom').innerHTML=opts;
    $('beverageConversionTo').innerHTML=opts;
    $('beverageConversionDate').value=today();
    $('beverageConversionDate').max=today();
    $('beverageConversionQty').value=1;
    $('beverageConversionWrongLocation').value='fridge';
    $('beverageConversionActualLocation').value='fridge';
    $('beverageConversionNote').value='';
    preview();
    $('beverageConversionDialog').showModal();
  }
  function preview(){
    const from=selected('beverageConversionFrom'),to=selected('beverageConversionTo'),qty=Number($('beverageConversionQty').value);
    $('beverageConversionPreview').textContent=from&&to&&qty>0
      ?'实际库存：'+from.name+' +'+qty+'，'+to.name+' −'+qty+'。POS 销量仍记在「'+from.name+'」下，月结自动抵消库存转换差额并显示备注。'
      :'请选择 POS 品项、实际饮用品项和数量。';
  }

  function installHistoryPage(){
    if(pageInstalled||$('beverageConversionRecords'))return;
    pageInstalled=true;
    const host=document.querySelector('.content-area');
    const nav=document.querySelector('.side-nav');
    if(!host||!nav){pageInstalled=false;return;}
    const panel=document.createElement('section');
    panel.id='beverageConversionRecords';
    panel.className='panel-anchor';
    panel.style.display='none';
    panel.innerHTML=`
      <div class="section-head" style="display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:12px">
        <div><h2 style="margin-bottom:5px">饮料转换记录</h2>
          <div class="hint">显示全部转换历史。实际库存按转换调整，月结核对仍按原 POS 品项计算。</div></div>
        <div style="display:flex;gap:8px;flex-wrap:wrap">
          <button type="button" id="beverageHistoryNew">新增饮料转换</button>
          <button type="button" id="beverageHistoryRefresh" class="secondary">刷新记录</button>
        </div>
      </div>
      <div class="card" style="margin:14px 0">
        <div class="grid2" style="align-items:end">
          <label>开始日期<input type="date" id="beverageHistoryFrom"></label>
          <label>结束日期<input type="date" id="beverageHistoryTo"></label>
          <label class="full">搜索饮料、备注或操作人<input id="beverageHistoryKeyword" placeholder="例如：Coke / 无糖 / 员工 Email"></label>
        </div>
        <div style="display:flex;justify-content:flex-end;gap:8px;margin-top:10px">
          <button type="button" class="secondary" id="beverageHistoryClear">清除筛选</button>
          <button type="button" id="beverageHistorySearch">查询</button>
        </div>
      </div>
      <div class="card">
        <div class="section-head" style="display:flex;justify-content:space-between;gap:12px;flex-wrap:wrap">
          <h3 style="margin:0">全部转换明细</h3><span id="beverageHistoryCount" class="hint">读取中...</span>
        </div>
        <div class="tablewrap" style="max-height:70vh;overflow:auto;margin-top:12px">
          <table class="bc-history-table">
            <thead><tr>
              <th>转换日期</th><th>POS 开成 <small>加回库存</small></th>
              <th class="bc-arrow-head" aria-label="转换方向"></th><th>实际喝了 <small>扣减库存</small></th><th class="bc-qty">数量</th>
              <th>备注</th><th>操作记录</th><th>操作</th>
            </tr></thead>
            <tbody id="beverageHistoryBody"><tr><td colspan="8">读取中...</td></tr></tbody>
          </table>
        </div>
      </div>`;
    host.appendChild(panel);
    const style=document.createElement('style');
    style.id='bcHistoryStyle';
    style.textContent=`
      #beverageConversionRecords .bc-history-table{width:100%;min-width:960px;table-layout:auto;border-collapse:separate;border-spacing:0}
      #beverageConversionRecords .bc-history-table th{white-space:nowrap;padding:13px 12px;font-size:13px;background:#f5f7fa;vertical-align:middle}
      #beverageConversionRecords .bc-history-table th:first-child{border-radius:8px 0 0 0}
      #beverageConversionRecords .bc-history-table th:last-child{border-radius:0 8px 0 0}
      #beverageConversionRecords .bc-history-table th small{display:block;font-size:11px;font-weight:400;color:#667085;margin-top:4px}
      #beverageConversionRecords .bc-history-table td{padding:15px 12px;vertical-align:middle;border-bottom:1px solid #e9edf2}
      #beverageConversionRecords .bc-history-table tr:hover td{background:#fafbfc}
      #beverageConversionRecords .bc-date{white-space:nowrap;font-variant-numeric:tabular-nums}
      #beverageConversionRecords .bc-product{min-width:140px}
      #beverageConversionRecords .bc-name{display:block;font-weight:600;line-height:1.45;overflow-wrap:anywhere}
      #beverageConversionRecords .bc-stock-line{display:flex;align-items:center;gap:7px;margin-top:6px;white-space:nowrap}
      #beverageConversionRecords .bc-delta{display:inline-flex;align-items:center;border-radius:6px;font-weight:700;font-size:13px;line-height:1.3;padding:4px 8px;font-variant-numeric:tabular-nums}
      #beverageConversionRecords .bc-plus{color:#087f5b;background:#e6f5ed}
      #beverageConversionRecords .bc-minus{color:#b42318;background:#fcebea}
      #beverageConversionRecords .bc-location{font-size:12px;color:#667085}
      #beverageConversionRecords .bc-arrow,#beverageConversionRecords .bc-arrow-head{text-align:center;width:28px;padding-left:3px!important;padding-right:3px!important}
      #beverageConversionRecords .bc-arrow{color:#98a2b3;font-size:19px}
      #beverageConversionRecords .bc-qty{text-align:center;white-space:nowrap;font-variant-numeric:tabular-nums}
      #beverageConversionRecords .bc-note{white-space:normal;overflow-wrap:anywhere;min-width:65px;max-width:210px;color:#475467}
      #beverageConversionRecords .bc-operator{display:block;font-size:12px;line-height:1.5;overflow-wrap:anywhere;max-width:220px}
      #beverageConversionRecords .bc-time{display:block;margin-top:5px;font-size:11px;line-height:1.4;color:#667085;white-space:nowrap}
      #beverageConversionRecords .bc-reverse{white-space:nowrap;color:#b42318;background:transparent;border:1px solid #e5c5c3;border-radius:7px;padding:7px 11px;font-size:12px}
      #beverageConversionRecords .bc-reverse:hover{background:#fcebea}
    `;
    document.head.appendChild(style);
    const a=document.createElement('a');
    a.href='#beverageConversionRecords';
    a.innerHTML='<span class="side-icon">⇄</span><span class="side-label">饮料转换记录</span>';
    a.title='查看全部饮料转换记录';
    const next=nav.querySelector('a[href="#outNotes"]')||nav.querySelector('a[href="#settings"]');
    nav.insertBefore(a,next||null);
    // Integrate with existing wrapped navigation without changing other pages.
    const oldShowPage=showPage;
    showPage=function(page){
      if(page==='beverageConversionRecords'){
        document.querySelectorAll('.side-nav a[href^="#"]').forEach(link=>{
          const el=$(link.getAttribute('href').slice(1));
          if(el)el.style.display='none';
        });
        panel.style.display='block';
        document.querySelectorAll('.side-nav a').forEach(link=>link.classList.toggle('active',link.getAttribute('href')==='#beverageConversionRecords'));
        window.scrollTo({top:0,behavior:'smooth'});
        fetchHistory();
        return;
      }
      panel.style.display='none';
      oldShowPage(page);
    };
    a.onclick=e=>{e.preventDefault();showPage('beverageConversionRecords');};
    $('beverageHistoryNew').onclick=open;
    $('beverageHistoryRefresh').onclick=()=>fetchHistory();
    $('beverageHistorySearch').onclick=renderHistory;
    $('beverageHistoryClear').onclick=()=>{
      $('beverageHistoryFrom').value='';
      $('beverageHistoryTo').value='';
      $('beverageHistoryKeyword').value='';
      renderHistory();
    };
    $('beverageHistoryKeyword').addEventListener('keydown',e=>{if(e.key==='Enter')renderHistory();});
    $('beverageHistoryBody').addEventListener('click',e=>{
      const btn=e.target.closest('button[data-reverse-conversion]');
      if(btn)reverseConversion(Number(btn.dataset.reverseConversion));
    });
  }
  function historyNames(){
    const list=typeof allItems!=='undefined'&&Array.isArray(allItems)?allItems:items;
    const names=new Map(list.map(x=>[String(x.id),String(x.name)]));
    historyItemNames.forEach((name,id)=>names.set(id,name));
    return names;
  }
  async function fetchHistory(){
    if(fetching||!$('beverageHistoryBody'))return;
    fetching=true;
    $('beverageHistoryCount').textContent='正在读取全部记录...';
    try{
      const rows=[];
      for(let offset=0;;offset+=1000){
        const {data,error}=await sb.from('beverage_pos_conversions')
          .select('id,operation_date,pos_item_id,actual_item_id,quantity,wrong_location,actual_location,note,created_by,created_at,is_reversed,reversed_at,reversed_by')
          .order('id',{ascending:false}).range(offset,offset+999);
        if(error)throw error;
        rows.push(...(data||[]));
        if(!data||data.length<1000)break;
      }
      allConversions=rows.filter(r=>!r.is_reversed);
      const {data:inventoryNames,error:nameError}=await sb.from('inventory_items').select('id,name');
      if(!nameError&&inventoryNames)historyItemNames=new Map(inventoryNames.map(x=>[String(x.id),String(x.name)]));
      renderHistory();
    }catch(e){
      $('beverageHistoryCount').textContent='读取失败';
      $('beverageHistoryBody').innerHTML='<tr><td colspan="8">加载失败：'+safe(e.message||e)+'</td></tr>';
    }finally{fetching=false;}
  }
  function renderHistory(){
    const body=$('beverageHistoryBody');
    if(!body)return;
    const names=historyNames();
    const from=$('beverageHistoryFrom').value,to=$('beverageHistoryTo').value;
    const keyword=$('beverageHistoryKeyword').value.trim().toLowerCase();
    const filtered=allConversions.filter(r=>{
      if(from&&r.operation_date<from)return false;
      if(to&&r.operation_date>to)return false;
      const words=[names.get(String(r.pos_item_id))||'',names.get(String(r.actual_item_id))||'',r.note||'',r.created_by||''].join(' ').toLowerCase();
      return !keyword||words.includes(keyword);
    });
    $('beverageHistoryCount').textContent='共 '+filtered.length+' 条'+(filtered.length!==allConversions.length?'（全部 '+allConversions.length+' 条）':'');
    body.innerHTML=filtered.map(r=>{
      const original=names.get(String(r.pos_item_id))||'未知饮料';
      const actual=names.get(String(r.actual_item_id))||'未知饮料';
      const qty=Number(r.quantity);
      const timestamp=r.created_at?new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Singapore',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(r.created_at)):'—';
      const location=value=>value==='fridge'?'冰箱':value==='warehouse'?'仓库':'—';
      return '<tr>'+
        '<td class="bc-date">'+safe(r.operation_date)+'</td>'+
        '<td class="bc-product"><span class="bc-name">'+safe(original)+'</span><span class="bc-stock-line"><span class="bc-delta bc-plus">+'+safe(qty)+'</span><span class="bc-location">'+safe(location(r.wrong_location))+'</span></span></td>'+
        '<td class="bc-arrow" aria-label="转换至">→</td>'+
        '<td class="bc-product"><span class="bc-name">'+safe(actual)+'</span><span class="bc-stock-line"><span class="bc-delta bc-minus">−'+safe(qty)+'</span><span class="bc-location">'+safe(location(r.actual_location))+'</span></span></td>'+
        '<td class="bc-qty">'+safe(qty)+'</td>'+
        '<td class="bc-note">'+safe(r.note||'—')+'</td>'+
        '<td><span class="bc-operator">'+safe(r.created_by||'—')+'</span><span class="bc-time">'+safe(timestamp)+'</span></td>'+
        '<td><button type="button" class="secondary bc-reverse" data-reverse-conversion="'+Number(r.id)+'">撤销</button></td></tr>';
    }).join('')||'<tr><td colspan="8" style="text-align:center;padding:20px">暂无符合条件的饮料转换记录</td></tr>';
  }
  async function reverseConversion(id){
    if(saving||!Number.isSafeInteger(id)||id<=0)return;
    const record=allConversions.find(x=>Number(x.id)===id);
    if(!record||record.is_reversed)return;
    if(!await window.appConfirm('确定撤销这笔饮料转换？\\n将原 POS 饮料库存扣回、实际饮用饮料库存加回。\\n月结转换备注会取消，这笔转换会从页面列表中消失。'))return;
    saving=true;
    try{
      const {error}=await sb.rpc('reverse_beverage_pos_conversion',{p_id:id});
      if(error)throw error;
      await fetchHistory();
      if(typeof loadAll==='function')await loadAll();
      if(typeof window.refreshMonthlyReconciliation==='function')window.refreshMonthlyReconciliation();
      alert('饮料转换已撤销；库存已恢复，这笔记录已从列表消失，月结转换备注同步取消。');
    }catch(e){alert('撤销失败：'+String(e.message||e));}
    finally{saving=false;}
  }
  async function save(){
    if(saving)return;
    const from=$('beverageConversionFrom').value,to=$('beverageConversionTo').value;
    const qty=Number($('beverageConversionQty').value),date=$('beverageConversionDate').value;
    const note=$('beverageConversionNote').value.trim();
    if(!from||!to||from===to)return alert('请选择不同的两种饮料');
    if(!Number.isFinite(qty)||qty<=0)return alert('请输入正确数量');
    if(!date)return alert('请选择发生日期');
    if(!await window.appConfirm('确认转换？\nPOS 开成的饮料库存 +'+qty+'，实际喝的饮料库存 −'+qty+'。\n原出库记录保留，月结仍按照 POS 开单品项计算。'))return;
    saving=true;$('beverageConversionSave').disabled=true;
    try{
      // Verify the carry-forward balance around this atomic conversion.
      // Never run an extra stock adjustment: the database RPC already applies
      // the two real-time stock deltas and writes the historical log once.
      const wrongLocation=$('beverageConversionWrongLocation').value;
      const actualLocation=$('beverageConversionActualLocation').value;
      const {data:beforeItems,error:beforeError}=await sb.from('inventory_items')
        .select('id,fridge_quantity,warehouse_quantity').in('id',[from,to]);
      if(beforeError)throw beforeError;
      if(!beforeItems||beforeItems.length!==2)throw new Error('饮料库存资料不完整，未执行转换');
      const before=new Map(beforeItems.map(row=>[String(row.id),row]));
      const {error}=await sb.rpc('add_beverage_pos_conversion',{
        p_pos_item:from,p_actual_item:to,p_qty:qty,p_operation_date:date,p_note:note,
        p_wrong_location:$('beverageConversionWrongLocation').value,
        p_actual_location:$('beverageConversionActualLocation').value
      });
      if(error)throw error;
      // Read both stock balances back after the database transaction commits.
      // A successful conversion MUST already include its effect in all later months.
      const {data:afterItems,error:afterError}=await sb.from('inventory_items')
        .select('id,fridge_quantity,warehouse_quantity').in('id',[from,to]);
      const after=new Map((afterItems||[]).map(row=>[String(row.id),row]));
      function stockAt(row,location){
        return Number(row?.[location==='warehouse'?'warehouse_quantity':'fridge_quantity']||0);
      }
      const tolerance=0.000001;
      const verified=!afterError&&after.size===2&&
        Math.abs(stockAt(after.get(from),wrongLocation)-stockAt(before.get(from),wrongLocation)-qty)<tolerance&&
        Math.abs(stockAt(after.get(to),actualLocation)-stockAt(before.get(to),actualLocation)+qty)<tolerance;
      // Keep the confirmation accurate: the conversion may be committed even
      // when follow-up verification encounters a network error.
      if(typeof loadAll==='function')await loadAll();
      $('beverageConversionDialog').close();
      if($('beverageConversionRecords')?.style.display!=='none')await fetchHistory();
      if(typeof window.refreshMonthlyReconciliation==='function')window.refreshMonthlyReconciliation();
      if(typeof window.loadMonthlyReconciliation==='function')window.loadMonthlyReconciliation();
      // The stocktake page has a separate refresh hook; historical snapshots
      // remain immutable and the next month takes its opening from prior closing.
      if($('stocktakeAdjust')?.style.display!=='none'&&typeof window.refreshStocktakeAdjust==='function'){
        window.refreshStocktakeAdjust();
      }
      if(verified){
        alert('饮料转换已保存并核对：两款饮料的实时库存已正确加减，后续月份自动承接转换后的结存。POS 品项不变，也不会重复转换。');
      }else{
        alert('饮料转换已保存，但保存后库存核对未通过或无法读取。请刷新查看库存；系统不会自动再加减一次，避免重复转换。');
      }
    }catch(e){
      const message=String(e.message||e);
      if(/could not find the function|schema cache/i.test(message)){
        alert('网页使用的饮料转换版本与数据库不一致。请按 Ctrl + F5 强制刷新，重新打开「饮料转换」，确认有「加回位置」和「扣减位置」两个选项后再保存。\n\n原库存不会因这次失败而改变。');
      }else if(/出库数量不足/i.test(message)){
        alert('保存失败：请检查对应月份已录入的原 POS 饮料出库、转换对应日期和加回位置（冰箱／仓库）。\n\n'+message);
      }else alert('饮料转换保存失败：'+message);
    }
    finally{saving=false;$('beverageConversionSave').disabled=false;}
  }
  init();
})();