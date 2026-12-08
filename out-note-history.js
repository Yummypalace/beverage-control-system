// 出入库备注页面：有人工备注的操作，以及不论有无备注的外卖订单，集中显示在这里。
// 盘点调整有独立记录区域，不在这里重复显示；系统自动生成的资料记录与错单技术记录也不重复显示。
(function(){
  'use strict';
  let installed=false;
  let rows=[];
  let loadRunId=0;
  let verifiedLoans=new Map();
  let reviewSaving=false;

  function h(v=''){return String(v).replace(/[&<>"']/g,m=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[m]));}
  function dateOf(r){return r.operation_date||new Date(r.created_at).toLocaleDateString('en-CA',{timeZone:'Asia/Singapore'});}
  function actionLabel(action){
    return ({IN:'入库',OUT:'出库',BORROW:'借出',RETURN:'还回',ADJUST:'盘点',TRANSFER:'移库',CREATE:'新增',EDIT:'编辑'})[String(action||'')]||String(action||'');
  }

  function parseNote(r){
    const raw=String(r?.note||'').trim();
    const action=String(r?.action||'');
    if(!raw)return {location:'',note:''};

    const parts=raw.split('｜').map(x=>String(x).trim());
    let location='';

    if(parts.length&&(/^(冰箱|仓库)$/.test(parts[0])||parts[0].includes('→'))){
      location=parts.shift();
    }

    if(action==='ADJUST'){
      const userParts=parts.filter(x=>{
        if(!x)return false;
        if(x==='盘点调整')return false;
        if(/^调整前\s/.test(x))return false;
        if(/^调整后\s/.test(x))return false;
        return true;
      });
      return {location,note:userParts.join('｜').trim()};
    }

    if(action==='TRANSFER'){
      if(!location&&parts.length&&parts[0].includes('→'))location=parts.shift();
      return {location,note:parts.join('｜').trim()};
    }

    if(['IN','OUT','BORROW','RETURN'].includes(action)){
      return {location,note:parts.join('｜').trim()};
    }

    return {location,note:(location?parts.join('｜'):raw).trim()};
  }

  function meaningful(r){
    const action=String(r.action||'');
    if(r.correction_ref)return false;
    if(action==='CREATE'||action==='EDIT'||action==='ADJUST')return false;
    // Platform takeaway orders must appear here even without a manual note.
    if(action==='OUT'&&r.out_type==='TAKEAWAY')return true;
    const p=parseNote(r);
    return !!p.note;
  }

  // Legacy logs have no direct link between a borrow and its return.
  // Match conservatively: identical item, location, borrower identity,
  // chronological order and quantity; explicit return-note date points to the borrowing date.
  // Ambiguous matches stay 待核实.
  function borrowerName(r){
    const raw=parseNote(r).note;
    if(!raw)return '';
    let part=raw.replace(/\b\d{1,4}[/-]\d{1,2}[/-]\d{1,4}\b/g,' ')
      .replace(/[（(][^）)]*[）)]/g,' ')
      .replace(/^\s*[-–—:：]+\s*/,'').trim();
    const marker=part.match(/借(?:出|了|的)?|还(?:回|给|会|了|酒|款)/);
    if(marker)part=part.slice(0,marker.index).trim();
    part=part.replace(/\b\d+(?:\.\d+)?\s*(?:箱|支|瓶|罐|杯)\b/gi,'')
      .replace(/\s*(?:下次|待还|已还|归还|借用|借出|还回|还款).*$/,'')
      .replace(/^[\s:：,，.。-]+|[\s:：,，.。-]+$/g,'')
      .replace(/\s+/g,' ').trim();
    // Formal titles can vary in hand-written notes; normalize only this
    // conventional suffix, not fuzzy spellings or unrelated people.
    return part.replace(/\s+(?:boss|老板)\s*$/i,'').toLowerCase();
  }

  // 还回备注中的日期表示原借出日期，例如 Jacky-1/11/26。
  // 不使用还回日期去猜原借出单；无日期时才使用保守的数量匹配。
  function referencedBorrowDate(r){
    if(r.action!=='RETURN')return '';
    const raw=parseNote(r).note;
    const match=raw.match(/(?:^|[^\d])(\d{1,2})[\/-](\d{1,2})[\/-](\d{2}|\d{4})(?!\d)/);
    if(!match)return '';
    const day=Number(match[1]),month=Number(match[2]);
    const year=match[3].length===2?2000+Number(match[3]):Number(match[3]);
    const d=new Date(Date.UTC(year,month-1,day));
    if(d.getUTCFullYear()!==year||d.getUTCMonth()!==month-1||d.getUTCDate()!==day)return '';
    return String(year).padStart(4,'0')+'-'+String(month).padStart(2,'0')+'-'+String(day).padStart(2,'0');
  }

  function borrowingStatus(allLogs){
    const loans=new Map();
    const queues=new Map();
    const ordered=(allLogs||[]).filter(r=>!r.correction_ref&&
      (r.action==='BORROW'||r.action==='RETURN'))
      .sort((a,b)=>dateOf(a).localeCompare(dateOf(b))||
        String(a.created_at||'').localeCompare(String(b.created_at||''))||
        Number(a.id||0)-Number(b.id||0));

    for(const r of ordered){
      const itemKey=String(r.item_id||r.item_name||'');
      const location=parseNote(r).location;
      const name=borrowerName(r);
      const qty=Number(r.quantity||0);
      if(!itemKey||!location||!Number.isFinite(qty)||qty<=0)continue;
      const key=itemKey+'|'+location+'|'+name;
      if(r.action==='BORROW'){
        const loan={quantity:qty,returned:0,returns:[],name,status:'',borrowDate:dateOf(r)};
        loans.set(String(r.id),loan);
        if(name){
          if(!queues.has(key))queues.set(key,[]);
          queues.get(key).push(loan);
        }
      }else{
        // A return without a usable borrower name cannot safely settle a loan.
        const specifiedDate=referencedBorrowDate(r);
        const openLoans=(queues.get(key)||[]).filter(x=>x.returned<x.quantity-0.000001);
        const datedLoans=specifiedDate?openLoans.filter(x=>x.borrowDate===specifiedDate):openLoans;
        // Older narrative notes sometimes state an approximate/incorrect loan date.
        // Only fall back when no loan exists on that date, one OPEN loan has the
        // exact remaining quantity, and the note explicitly says it was returned.
        // Never fall back when the named date matches a loan (even if qty differs).
        const unambiguousFallback=specifiedDate&&datedLoans.length===0 &&
          /还回|归还|已还|还来了|returned/i.test(parseNote(r).note)
          ?openLoans.filter(x=>Math.abs((x.quantity-x.returned)-qty)<0.000001):[];
        const candidates=datedLoans.length?datedLoans
          :(unambiguousFallback.length===1?unambiguousFallback:datedLoans);
        const exact=candidates.filter(x=>Math.abs((x.quantity-x.returned)-qty)<0.000001);
        // Only attribute a return when one borrower-and-quantity candidate exists.
        if(exact.length===1){
          const loan=exact[0];
          loan.returned=loan.quantity;
          loan.returns.push({date:dateOf(r),quantity:qty});
          loan.status='已还';
        }else if(candidates.length===1&&qty<candidates[0].quantity-candidates[0].returned){
          const loan=candidates[0];
          loan.returned+=qty;
          loan.returns.push({date:dateOf(r),quantity:qty});
          loan.status='部分已还';
        }else if(exact.length>1){
          // A real return exists, but multiple loans have the same borrower/item/quantity.
          exact.forEach(loan=>{if(!loan.returned)loan.status='待核实';});
        }else if(candidates.length>1){
          // Return exists for this borrower and item, but no unique loan can be identified.
          candidates.forEach(loan=>{if(!loan.returned)loan.status='待核实';});
        }
      }
    }
    return loans;
  }

  // Share the SAME loan/return pairing logic with the independent reminder page.
  // Do not create another matcher: both pages must agree which loans are still open.
  window.BeverageBorrowingMatch={
    borrowingStatus,borrowerName,parseNote,dateOf
  };

  function wait(){
    if(typeof sb==='undefined'||typeof showPage!=='function'||!document.querySelector('.side-nav')||!document.querySelector('.content-area')){setTimeout(wait,150);return;}
    install();
  }

  function install(){
    if(installed)return;installed=true;
    buildPage();
    extendNavigation();
    addStyle();
    loadRows();
  }

  function buildPage(){
    const content=document.querySelector('.content-area');
    if(!content||document.getElementById('outNotes'))return;
    const section=document.createElement('div');
    section.id='outNotes';
    section.className='panel-anchor';
    section.style.display='none';
    section.innerHTML=`
      <div class="out-note-head"><div><h2>出入库备注</h2><div class="hint">入库、出库、借出或还回时，填写备注会自动汇总；外卖订单即使没有备注也会显示。盘点调整记录请到「盘点调整」页面查看。</div></div><span id="outNoteCount"></span></div>
      <div id="outNoteFilters" class="card">
        <label>饮料<input id="outNoteItemFilter" list="outNoteItemList" placeholder="全部饮料 / 输入名称搜索" autocomplete="off"><datalist id="outNoteItemList"></datalist></label>
        <label>操作<select id="outNoteActionFilter"><option value="">全部操作</option><option value="IN">入库</option><option value="OUT">出库</option><option value="BORROW">借出</option><option value="RETURN">还回</option><option value="TRANSFER">移库</option></select></label>
        <label>开始日期<input id="outNoteDateFrom" type="date"></label>
        <label>结束日期<input id="outNoteDateTo" type="date"></label>
        <label>备注关键词<input id="outNoteKeyword" placeholder="例如：FOC / 厨房 / 供应商"></label>
        <div class="out-note-actions"><button id="applyOutNoteFilter">查询</button><button id="resetOutNoteFilter" class="secondary">重置</button></div>
      </div>
      <div id="outNoteSummary" class="out-note-summary"></div>
      <div class="card out-note-card">
        <div class="section-head"><h3>备注汇总</h3><span class="hint">按相同备注合计</span></div>
        <div class="tablewrap out-note-summary-wrap"><table><thead><tr><th>备注</th><th>记录数</th><th>数量合计</th></tr></thead><tbody id="outNoteGroupBody"></tbody></table></div>
      </div>
      <div class="card out-note-card">
        <div class="section-head"><h3>出入库明细</h3></div>
        <div class="tablewrap out-note-detail-wrap"><table><thead><tr><th>日期</th><th>饮料</th><th>操作</th><th>数量</th><th>位置</th><th>备注</th><th>操作人</th><th>审核</th></tr></thead><tbody id="outNoteBody"><tr><td colspan="8">读取中...</td></tr></tbody></table></div>
      </div>`;
    content.appendChild(section);

    document.getElementById('applyOutNoteFilter').onclick=renderRows;
    document.getElementById('resetOutNoteFilter').onclick=()=>{
      ['outNoteItemFilter','outNoteActionFilter','outNoteDateFrom','outNoteDateTo','outNoteKeyword'].forEach(id=>{const el=document.getElementById(id);if(el)el.value='';});
      renderRows();
    };
    document.getElementById('outNoteKeyword').addEventListener('keydown',e=>{if(e.key==='Enter')renderRows();});
    document.getElementById('outNoteItemFilter').addEventListener('keydown',e=>{if(e.key==='Enter')renderRows();});
    document.getElementById('outNoteBody').addEventListener('click',e=>{
      const btn=e.target.closest('[data-review-borrow]');
      if(btn)reviewBorrow(Number(btn.dataset.reviewBorrow),btn.dataset.verified!=='true');
    });
  }

  function extendNavigation(){
    const nav=document.querySelector('.side-nav');if(!nav)return;
    let a=nav.querySelector('a[href="#outNotes"]');
    if(!a){
      a=document.createElement('a');
      a.href='#outNotes';
      const corrections=nav.querySelector('a[href="#corrections"]');
      const settings=nav.querySelector('a[href="#settings"]');
      nav.insertBefore(a,corrections||settings||null);
    }
    a.innerHTML='<span class="side-icon">▧</span><span class="side-label">出入库备注</span>';
    a.onclick=e=>{e.preventDefault();showPage('outNotes');};

    const oldShowPage=showPage;
    showPage=function(page){
      const own=document.getElementById('outNotes');
      if(page==='outNotes'){
        ['dashboard','inventory','commission','logs','settings','corrections','monthlyReconciliation','stocktakeAdjust'].forEach(id=>{const el=document.getElementById(id);if(el)el.style.display='none';});
        if(own)own.style.display='block';
        document.querySelectorAll('.side-nav a').forEach(link=>link.classList.toggle('active',link.getAttribute('href')==='#outNotes'));
        window.scrollTo({top:0,behavior:'smooth'});
        loadRows();
        return;
      }
      if(own)own.style.display='none';
      oldShowPage(page);
    };
  }

  async function fetchAllInventoryLogs(attempt=0){
    try{
      const all=[];let from=0;const size=1000;
      while(true){
        const {data,error}=await sb.from('inventory_logs').select('*').order('operation_date',{ascending:false}).order('created_at',{ascending:false}).range(from,from+size-1);
        if(error)throw error;
        const page=data||[];all.push(...page);
        if(page.length<size)break;
        from+=size;
      }
      return all;
    }catch(e){
      if(attempt<2){
        await new Promise(r=>setTimeout(r,220*(attempt+1)));
        return fetchAllInventoryLogs(attempt+1);
      }
      throw e;
    }
  }

  async function loadRows(){
    const body=document.getElementById('outNoteBody');if(!body)return;
    const runId=++loadRunId;
    const hadRows=rows.length>0;
    if(!hadRows)body.innerHTML='<tr><td colspan="8">读取中...</td></tr>';
    try{
      const [data,reviewResult]=await Promise.all([
        fetchAllInventoryLogs(),
        sb.from('borrow_return_reviews').select('borrow_log_id,verified,reviewed_by,reviewed_at')
      ]);
      if(reviewResult.error)throw reviewResult.error;
      verifiedLoans=new Map((reviewResult.data||[]).filter(x=>x.verified).map(x=>[String(x.borrow_log_id),x]));
      if(runId!==loadRunId)return;
      const loans=borrowingStatus(data);
      const nextRows=data.filter(meaningful).map(r=>{
        const p=parseNote(r);
        return {...r,_date:dateOf(r),_location:p.location,_businessNote:p.note,
          _actionLabel:actionLabel(r.action),_loan:loans.get(String(r.id))||null};
      });
      nextRows.sort((a,b)=>String(b._date).localeCompare(String(a._date))||String(b.created_at||'').localeCompare(String(a.created_at||'')));
      rows=nextRows;
      populateItems();
      renderRows();
    }catch(e){
      if(runId!==loadRunId)return;
      console.warn('出入库备注读取失败，保留现有资料',e);
      if(hadRows){
        renderRows();
        const count=document.getElementById('outNoteCount');
        if(count)count.textContent='读取失败，已保留现有资料';
      }else{
        body.innerHTML=`<tr><td colspan="7">读取失败：${h(e.message||e)}</td></tr>`;
      }
    }
  }

  async function reviewBorrow(id,verified){
    if(reviewSaving||!Number.isSafeInteger(id)||id<=0)return;
    const row=rows.find(x=>Number(x.id)===id&&x.action==='BORROW');
    if(!row)return;
    if(verified&&!confirm('确认已人工核实这笔借出/还回记录？\\n仅标记审核完成，不会更改库存或出入库记录。'))return;
    reviewSaving=true;
    try{
      const {error}=await sb.rpc('set_borrow_return_review',{p_borrow_log_id:id,p_verified:verified});
      if(error)throw error;
      if(verified)verifiedLoans.set(String(id),{reviewed_by:typeof userEmail==='function'?userEmail():'',reviewed_at:new Date().toISOString()});
      else verifiedLoans.delete(String(id));
      renderRows();
    }catch(e){alert('审核状态保存失败：'+String(e.message||e));}
    finally{reviewSaving=false;}
  }

  function populateItems(){
    const input=document.getElementById('outNoteItemFilter');
    const list=document.getElementById('outNoteItemList');
    if(!input||!list)return;
    const current=input.value;
    const names=[...new Set(rows.map(r=>r.item_name).filter(Boolean))].sort((a,b)=>String(a).localeCompare(String(b),'zh-CN',{numeric:true,sensitivity:'base'}));
    list.innerHTML=names.map(n=>`<option value="${h(n)}"></option>`).join('');
    input.value=current;
  }

  function filteredRows(){
    const item=(document.getElementById('outNoteItemFilter')?.value||'').trim().toLowerCase();
    const action=document.getElementById('outNoteActionFilter')?.value||'';
    const from=document.getElementById('outNoteDateFrom')?.value||'';
    const to=document.getElementById('outNoteDateTo')?.value||'';
    const kw=(document.getElementById('outNoteKeyword')?.value||'').trim().toLowerCase();
    return rows.filter(r=>{
      if(item&&!String(r.item_name||'').toLowerCase().includes(item))return false;
      if(action&&String(r.action)!==action)return false;
      if(from&&r._date<from)return false;
      if(to&&r._date>to)return false;
      if(kw&&!`${r.item_name||''} ${r._actionLabel||''} ${r._businessNote||''} ${r.user_email||''}`.toLowerCase().includes(kw))return false;
      return true;
    });
  }

  function renderRows(){
    const body=document.getElementById('outNoteBody'),groupBody=document.getElementById('outNoteGroupBody'),summary=document.getElementById('outNoteSummary'),count=document.getElementById('outNoteCount');
    if(!body||!groupBody||!summary)return;
    const filtered=filteredRows();
    const totalQty=filtered.reduce((s,r)=>s+Number(r.quantity||0),0);
    summary.innerHTML=`<span>记录 <b>${filtered.length}</b></span><span>数量合计 <b>${Number(totalQty.toFixed(2))}</b></span>`;
    if(count)count.textContent=`显示 ${filtered.length} 条`;

    const groups=new Map();
    filtered.forEach(r=>{
      const key=r._businessNote||'未填写';
      const g=groups.get(key)||{note:key,count:0,qty:0};
      g.count++;g.qty+=Number(r.quantity||0);groups.set(key,g);
    });
    const grouped=[...groups.values()].sort((a,b)=>b.qty-a.qty||b.count-a.count||a.note.localeCompare(b.note));
    groupBody.innerHTML=grouped.map(g=>`<tr><td><b>${h(g.note)}</b></td><td>${g.count}</td><td>${Number(g.qty.toFixed(2))}</td></tr>`).join('')||'<tr><td colspan="3">暂无有备注的库存操作记录</td></tr>';

    body.innerHTML=filtered.map(r=>`<tr data-log-id="${h(r.id||'')}" data-out-type="${h(r.out_type||'')}">
      <td class="out-note-date-cell">${h(r._date)}</td>
      <td class="out-note-item-cell"><b>${h(r.item_name||'')}</b></td>
      <td class="out-note-action-cell" data-action="${h(r.action||'')}"><span class="pill action-pill action-${h(String(r.action||'').toLowerCase())}">${h(r._actionLabel)}</span>${r.action==='BORROW'?r._loan?.status==='已还'?'<span class="out-note-returned-badge" title="酒水、借出人、位置、数量与日期已匹配">已还</span>':r._loan?.status==='部分已还'?'<span class="out-note-partial-return-badge" title="同一借出人已有部分数量还回">部分已还</span>':r._loan?.status==='待核实'&&!verifiedLoans.has(String(r.id))?'<span class="out-note-pending-return-badge" title="已有还回记录，但无法唯一确定对应借出单">待核实</span>':'':''}</td>
      <td class="out-note-qty-cell">${Number(r.quantity||0)}</td>
      <td class="out-note-location-cell">${h(r._location||'')}</td>
      <td class="out-note-note-cell">${h(r._businessNote||'')}</td>
      <td class="out-note-user-cell">${h(r.user_email||'')}</td>
      <td class="out-note-review-cell">${r.action==='BORROW'?(verifiedLoans.has(String(r.id))
        ?'<span class="out-note-verified" title="审核人：'+h(verifiedLoans.get(String(r.id)).reviewed_by||'')+'">已核实</span> <button type="button" class="secondary" data-review-borrow="'+h(r.id)+'" data-verified="true">取消审核</button>'
        :r._loan?.status==='待核实'?'<button type="button" class="secondary" data-review-borrow="'+h(r.id)+'" data-verified="false">审核完成</button>':'—'):'—'}</td>
    </tr>`).join('')||'<tr><td colspan="8">暂无有备注的库存操作记录</td></tr>';
  }

  function addStyle(){
    if(document.getElementById('outNoteStyle'))return;
    const s=document.createElement('style');s.id='outNoteStyle';s.textContent=`
#outNotes .out-note-action-cell{white-space:nowrap!important}
#outNotes .out-note-review-cell{white-space:nowrap!important;min-width:110px}
#outNotes .out-note-review-cell button{padding:5px 8px;font-size:12px}
#outNotes .out-note-verified{font-weight:700;color:#087f5b;font-size:12px}
#outNotes .out-note-returned-badge,#outNotes .out-note-partial-return-badge{display:inline-flex!important;vertical-align:middle;align-items:center;justify-content:center;margin-left:7px;padding:2px 7px;border-radius:999px;font-size:10px;line-height:1.5;font-weight:700;white-space:nowrap;border:1px solid #c7ebdd;background:#eaf9f2;color:#087f5b}
#outNotes .out-note-partial-return-badge{border-color:#f8dc9e;background:#fff8e9;color:#986500}
#outNotes .out-note-pending-return-badge{display:inline-flex!important;vertical-align:middle;align-items:center;margin-left:7px;padding:2px 7px;border:1px solid #d9dfe8;border-radius:999px;background:#f1f4f8;color:#667085;font-size:10px;font-weight:700;white-space:nowrap}
#outNotes{padding:0 2px 20px}.out-note-head{display:flex;align-items:flex-start;justify-content:space-between;gap:14px;margin:4px 0 14px}.out-note-head h2{margin:0 0 4px;font-size:22px;color:#102a43}.out-note-head>span{font-size:13px;color:#667085;padding-top:5px}
#outNoteFilters{display:grid;grid-template-columns:minmax(170px,1.05fr) minmax(130px,.7fr) minmax(145px,.8fr) minmax(145px,.8fr) minmax(210px,1.2fr) auto;gap:10px;align-items:end;padding:14px;margin-bottom:12px;background:#f8fafc}
#outNoteFilters label{font-size:12px;color:#667085;font-weight:600;display:flex;flex-direction:column;gap:6px;min-width:0}#outNoteFilters input,#outNoteFilters select{width:100%;min-height:42px}.out-note-actions{display:flex;gap:8px;align-items:end}.out-note-actions button{min-height:42px;white-space:nowrap}
.out-note-summary{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 12px}.out-note-summary span{display:inline-flex;gap:6px;align-items:center;background:#edf3f8;color:#475467;border-radius:10px;padding:8px 12px;font-size:13px}.out-note-summary b{color:#173b5e;font-size:15px}
.out-note-card{margin-top:12px;padding:14px}.out-note-card .section-head h3{margin:0;font-size:17px}.out-note-summary-wrap{max-height:260px;overflow:auto}.out-note-detail-wrap{max-height:62vh;overflow:auto}#outNotes table{min-width:900px}#outNotes thead th{position:sticky;top:0;z-index:3;background:#f8fafc!important}
#outNotes .out-note-detail-wrap th:first-child,#outNotes .out-note-detail-wrap .out-note-date-cell{white-space:nowrap!important;min-width:112px!important;width:112px!important;word-break:normal!important}
#outNotes .out-note-detail-wrap th:nth-child(2),#outNotes .out-note-detail-wrap td.out-note-item-cell{white-space:nowrap!important;word-break:keep-all!important;min-width:155px!important;width:1%!important}
#outNotes .out-note-detail-wrap td.out-note-item-cell b{white-space:nowrap!important;word-break:keep-all!important}
#outNotes .out-note-detail-wrap th:nth-child(3),#outNotes .out-note-detail-wrap .out-note-action-cell{white-space:nowrap!important;min-width:82px!important;width:82px!important;word-break:keep-all!important}
#outNotes .out-note-detail-wrap .out-note-action-cell .action-pill{display:inline-flex!important;white-space:nowrap!important;word-break:keep-all!important;align-items:center!important}
#outNotes .out-note-detail-wrap th:nth-child(4),#outNotes .out-note-detail-wrap .out-note-qty-cell{white-space:nowrap!important;min-width:66px!important;word-break:keep-all!important}
#outNotes .out-note-detail-wrap th:nth-child(5),#outNotes .out-note-detail-wrap .out-note-location-cell{white-space:nowrap!important;min-width:76px!important;word-break:keep-all!important}
.action-pill{font-weight:700;border:1px solid transparent}
.action-in{background:#e8f7ef!important;color:#287553!important;border-color:#d4efe0!important}
.action-out{background:#eaf1f8!important;color:#315b7d!important;border-color:#dbe7f1!important}
.action-transfer{background:#f0eefb!important;color:#5f5592!important;border-color:#e3dff5!important}
.action-borrow{background:#fff4df!important;color:#9a6a1f!important;border-color:#f8e7bf!important}
.action-return{background:#eaf8f6!important;color:#2b746b!important;border-color:#d5efeb!important}
.action-adjust{background:#f3eff8!important;color:#72568e!important;border-color:#e7dff0!important}
.action-create{background:#eef7ea!important;color:#557a45!important;border-color:#dfedd9!important}
.action-edit{background:#f6f1e8!important;color:#7b6643!important;border-color:#ece2d3!important}
@media(max-width:1150px){#outNoteFilters{grid-template-columns:1fr 1fr}.out-note-actions{grid-column:1/-1}}
@media(max-width:620px){#outNoteFilters{grid-template-columns:1fr}.out-note-actions{grid-column:1}.out-note-actions button{flex:1}}
`;document.head.appendChild(s);
  }

  window.refreshOutNoteHistory=loadRows;
  wait();
})();