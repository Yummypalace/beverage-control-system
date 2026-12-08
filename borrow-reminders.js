// 未还提醒：只读取借出与还回记录，沿用出入库备注的匹配逻辑；不更改库存。
(function(){
  'use strict';
  let installed=false;
  let entries=[];
  let historyEntries=[];
  let loadSequence=0;
  let loading=false;
  let threshold=7;
  let viewMode='date';
  let copyRows=[];
  let borrowDataReady=false;
  let quickReturn=null;
  const PAGE='borrowReminders';
  const el=id=>document.getElementById(id);
  const h=value=>String(value==null?'':value).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const n=value=>{const v=Number(value||0);return Number.isFinite(v)?v:0;};
  const amount=value=>Number(n(value).toFixed(2));
  function todayInSingapore(){
    return new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Singapore'});
  }
  function ageDays(date,today){
    const start=Date.parse(String(date)+'T00:00:00Z');
    const end=Date.parse(String(today)+'T00:00:00Z');
    if(!Number.isFinite(start)||!Number.isFinite(end))return 0;
    return Math.max(0,Math.floor((end-start)/86400000));
  }
  function build(){
    if(el(PAGE)||!document.querySelector('.content-area'))return;
    const section=document.createElement('section');
    section.id=PAGE;
    section.className='panel-anchor';
    section.style.display='none';
    section.innerHTML=
      '<div class="br-head"><div><h2>借出／还回管理</h2><p>先查看未还提醒，再查看全部借出及还回记录；匹配不明确的记录会提示待核实。</p></div><button type="button" id="brRefresh" class="secondary">刷新记录</button></div>'+
      '<div class="br-stats"><div class="card"><span>尚未还清</span><strong id="brOpenCount">—</strong><small>笔借出记录</small></div><div class="card"><span>超过提醒天数</span><strong id="brOldCount">—</strong><small>笔需要跟进</small></div><div class="card"><span>尚未归还数量</span><strong id="brOutstandingQty">—</strong><small>合计瓶／记录单位</small></div></div>'+
      '<div class="card br-filter"><label>提醒门槛<select id="brThreshold"><option value="3">超过3天</option><option value="7" selected>超过7天</option><option value="14">超过14天</option><option value="30">超过30天</option></select></label><label>查看<select id="brScope"><option value="attention">需要跟进</option><option value="all">全部未还</option><option value="unmatched">待核实</option></select></label><label>借出人<select id="brPerson"><option value="">全部人员</option></select></label><label>搜索<input type="search" id="brSearch" placeholder="借出人／饮料／备注"></label><div class="br-filter-hint">提醒天数从借出日期计算，不等于约定归还期限。归还情况按借还记录自动匹配。</div></div>'+
      '<div class="card br-list"><div class="br-list-head"><h3>未还提醒</h3><span id="brCount" class="hint"></span></div><div class="br-view-tools"><div class="br-view-switch"><button type="button" id="brViewDate" class="secondary" aria-pressed="true">按日期明细</button><button type="button" id="brViewPerson" class="secondary" aria-pressed="false">按人员汇总</button></div><div><button type="button" id="brCopy" class="secondary">复制未还清单</button><span id="brCopyStatus" class="hint" role="status"></span></div></div><div id="brPersonSummary" class="br-person-summary" hidden></div><div id="brDateView" class="tablewrap"><table><thead><tr><th>借出日期</th><th>已借天数</th><th>借出人／备注</th><th>酒水</th><th>位置</th><th>未还</th><th>情况</th><th>操作</th></tr></thead><tbody id="brBody"><tr><td colspan="8">正在读取…</td></tr></tbody></table></div><div id="brGroupedView" hidden></div></div>'+
      '<div class="card br-list br-history"><div class="br-list-head"><h3>全部借出／还回记录</h3><span id="brHistoryCount" class="hint"></span></div><div class="br-history-tools"><label>操作<select id="brHistoryAction"><option value="all">全部</option><option value="BORROW">只看借出</option><option value="RETURN">只看还回</option></select></label><label>搜索<input type="search" id="brHistorySearch" placeholder="饮料／人员／备注"></label></div><div class="tablewrap"><table><thead><tr><th>日期</th><th>操作</th><th>借出人／还回人及备注</th><th>酒水</th><th>位置</th><th>数量</th><th>归还状态</th></tr></thead><tbody id="brHistoryBody"><tr><td colspan="7">正在读取…</td></tr></tbody></table></div></div>'+ 
      '<p class="br-foot">仅供跟进提醒：本页面不会改变库存、出库、还回或月结。确认已经归还的酒，请通过原来的「还回」功能登记，系统才会自动减少未还数量。</p>';
    document.querySelector('.content-area').appendChild(section);
    el('brRefresh').onclick=load;
    el('brThreshold').onchange=event=>{threshold=Number(event.target.value)||7;render();};
    el('brScope').onchange=render;
    el('brViewDate').onclick=()=>{viewMode='date';render();};
    el('brViewPerson').onclick=()=>{viewMode='person';render();};
    el('brCopy').onclick=copyOutstanding;
    el('brGroupedView').addEventListener('click',event=>{const button=event.target.closest('[data-br-person]');if(!button)return;el('brPerson').value=button.dataset.brPerson;el('brScope').value='all';el('brSearch').value='';viewMode='date';render();});
    el('brPerson').onchange=()=>{if(el('brPerson').value){el('brScope').value='all';el('brSearch').value='';}render();};
    el('brHistoryAction').onchange=renderHistory;
    el('brHistorySearch').oninput=renderHistory;
    el('brSearch').oninput=render;
    el('brBody').addEventListener('click',event=>{
      const ret=event.target.closest('[data-br-return]');
      if(ret){openQuickReturn(ret.dataset.brReturn);return;}
      const button=event.target.closest('[data-br-notes]');
      if(!button)return;
      const row=entries.find(x=>String(x.id)===button.dataset.brNotes);
      if(!row)return;
      // Open the EXISTING notes page, with a filter for this borrowed item.
      if(typeof showPage==='function')showPage('outNotes');
      const item=el('outNoteItemFilter'),action=el('outNoteActionFilter');
      const from=el('outNoteDateFrom'),to=el('outNoteDateTo');
      const search=el('outNoteKeyword');
      if(item)item.value=row.item_name||'';
      if(action)action.value='BORROW';
      if(from)from.value=row.date;
      if(to)to.value=row.date;
      if(search)search.value='';
      if(typeof window.refreshOutNoteHistory==='function')window.refreshOutNoteHistory();
      else if(el('applyOutNoteFilter'))el('applyOutNoteFilter').click();
    });
  }
  // Correct the visual order whenever the page is opened, including when
  // a browser restores an already-rendered page from its back/forward cache.
  function enforceReminderFirst(){
    const root=el(PAGE);
    const stats=root?.querySelector('.br-stats');
    const history=root?.querySelector('.br-history');
    if(root&&stats&&history&&history.compareDocumentPosition(stats)&Node.DOCUMENT_POSITION_FOLLOWING){
      root.insertBefore(stats,history);
      const filter=root.querySelector('.br-filter');
      const reminders=el('brBody')?.closest('.br-list');
      if(filter)root.insertBefore(filter,history);
      if(reminders)root.insertBefore(reminders,history);
    }
  }
  function navigation(){
    const nav=document.querySelector('.side-nav');
    if(!nav)return;
    let link=nav.querySelector('a[href="#'+PAGE+'"]');
    if(!link){
      link=document.createElement('a');
      link.href='#'+PAGE;
      link.innerHTML='<span class="side-icon">⏰</span><span class="side-label">借出／还回管理</span><span id="brNavCount" class="br-nav-count" style="display:none"></span>';
      nav.appendChild(link);
    }
    // A showPage wrapper is necessary because the older navigation has hard-coded pages.
    const previousShow=showPage;
    showPage=function(page){
      const own=el(PAGE);
      if(page===PAGE){
        document.querySelectorAll('.content-area > [id]').forEach(p=>{if(p.id!==PAGE)p.style.display='none';});
        if(own)own.style.display='block';
        enforceReminderFirst();
        document.querySelectorAll('.side-nav a').forEach(a=>a.classList.toggle('active',a.getAttribute('href')==='#'+PAGE));
        load();
        window.scrollTo({top:0,behavior:'smooth'});
        return;
      }
      if(own)own.style.display='none';
      previousShow(page);
    };
    link.onclick=event=>{event.preventDefault();showPage(PAGE);};
  }
  async function fetchLogs(){
    const logs=[];
    for(let start=0;;start+=1000){
      const result=await sb.from('inventory_logs')
        .select('id,item_id,item_name,action,quantity,note,operation_date,created_at,correction_ref')
        .in('action',['BORROW','RETURN'])
        .order('operation_date',{ascending:true}).order('created_at',{ascending:true}).order('id',{ascending:true})
        .range(start,start+999);
      if(result.error)throw result.error;
      const page=result.data||[];
      logs.push(...page);
      if(page.length<1000)break;
    }
    return logs;
  }
  async function load(){
    if(loading)return;
    if(typeof sb==='undefined'||!window.BeverageBorrowingMatch)return;
    loading=true;
    const id=++loadSequence;
    const count=el('brCount');
    if(count)count.textContent='读取中…';
    try{
      const logs=await fetchLogs();
      if(id!==loadSequence)return;
      const match=window.BeverageBorrowingMatch;
      const loans=match.borrowingStatus(logs);
      const activeLogs=logs.filter(r=>!r.correction_ref);
      historyEntries=activeLogs.map(r=>{
        const parsed=match.parseNote(r);
        const loan=r.action==='BORROW'?loans.get(String(r.id)):null;
        const qty=n(r.quantity);
        const returned=loan?n(loan.returned):0;
        const remaining=amount(Math.max(0,qty-returned));
        const status=r.action==='RETURN'?'已登记还回':
          !match.borrowerName(r)?'借出人待核实':loan?.status==='待核实'?'归还待核实':
          remaining<=0.000001?'已还':returned>0?'部分已还':'未还';
        return {id:r.id,item_id:r.item_id,date:match.dateOf(r),action:r.action,item_name:r.item_name,
          name:match.borrowerName(r),note:parsed.note,location:parsed.location,
          quantity:qty,status,returned,remaining};
      });
      entries=activeLogs.filter(r=>r.action==='BORROW').map(r=>{
        const loan=loans.get(String(r.id));
        const borrowed=n(r.quantity),returned=loan?n(loan.returned):0;
        const note=match.parseNote(r);
        return {
          id:r.id,item_id:r.item_id,item_name:r.item_name,date:match.dateOf(r),
          name:match.borrowerName(r),note:note.note,location:note.location,
          borrowed,returned,remaining:amount(Math.max(0,borrowed-returned)),
          ambiguous:!match.borrowerName(r)||(loan&&loan.status==='待核实')
        };
      }).filter(x=>x.remaining>0.000001);
      borrowDataReady=true;
      render();
      renderHistory();
      updateBorrowDashboard();
      updateBorrowFields();
    }catch(err){
      borrowDataReady=false;
      updateBorrowDashboard();
      updateBorrowFields();
      if(count)count.textContent='读取失败，请重试';
      const body=el('brBody');
      if(body)body.innerHTML='<tr><td colspan="8">读取失败：'+h(err.message||err)+'</td></tr>';
      const historyBody=el('brHistoryBody');
      if(historyBody)historyBody.innerHTML='<tr><td colspan="7">读取失败：'+h(err.message||err)+'</td></tr>';
    }finally{loading=false;}
  }
  function renderHistory(){
    const body=el('brHistoryBody');
    if(!body)return;
    const type=el('brHistoryAction')?.value||'all';
    const keyword=(el('brHistorySearch')?.value||'').trim().toLowerCase();
    const rows=historyEntries.filter(e=>
      (type==='all'||e.action===type)&&
      (!keyword||[e.name,e.note,e.item_name,e.location,e.date].join(' ').toLowerCase().includes(keyword))
    ).sort((a,b)=>b.date.localeCompare(a.date)||Number(b.id)-Number(a.id));
    el('brHistoryCount').textContent='显示 '+rows.length+' 条｜借出 '+historyEntries.filter(e=>e.action==='BORROW').length+
      ' 条／还回 '+historyEntries.filter(e=>e.action==='RETURN').length+' 条';
    body.innerHTML=rows.map(e=>{
      const state=e.status==='已还'?'br-normal':e.status.includes('待核实')?'br-unconfirmed':
        e.action==='RETURN'?'br-normal':'br-overdue';
      const person=e.name||'人员待核实';
      return '<tr><td>'+h(e.date)+'</td><td><b>'+ (e.action==='BORROW'?'借出':'还回')+'</b></td>'+
        '<td><b>'+h(person)+'</b><div class="br-note">'+h(e.note||'—')+'</div></td>'+
        '<td>'+h(e.item_name)+'</td><td>'+h(e.location||'—')+'</td><td>'+e.quantity+'</td>'+
        '<td><span class="br-status '+state+'">'+h(e.status)+'</span></td></tr>';
    }).join('')||'<tr><td colspan="7" class="br-empty">当前筛选下没有借出或还回记录</td></tr>';
  }
  function groupOutstanding(rows){
    const people=new Map();
    rows.forEach(e=>{
      const name=String(e.name||'').trim();
      const key=name?'person:'+name.toLowerCase():'unknown';
      const person=people.get(key)||{key,name:name||'借出人待核实',qty:0,oldest:e.date,days:0,count:0,pending:0,items:new Map()};
      person.qty=amount(person.qty+e.remaining);
      person.count++;
      if(e.date<person.oldest)person.oldest=e.date;
      person.days=Math.max(person.days,e.days||0);
      if(e.ambiguous)person.pending=amount(person.pending+e.remaining);
      const itemKey=String(e.item_id||e.item_name||'');
      const item=person.items.get(itemKey)||{name:e.item_name||'未命名酒水',qty:0,pending:0};
      item.qty=amount(item.qty+e.remaining);
      if(e.ambiguous)item.pending=amount(item.pending+e.remaining);
      person.items.set(itemKey,item);
      people.set(key,person);
    });
    return Array.from(people.values()).sort((a,b)=>a.oldest.localeCompare(b.oldest)||a.name.localeCompare(b.name,'zh-SG'));
  }
  async function copyOutstanding(){
    const groups=groupOutstanding(copyRows);
    if(!groups.length)return;
    const scopeLabel=el('brScope').selectedOptions[0]?.textContent||'当前筛选';
    const lines=['未还酒水清单｜'+todayInSingapore(),'范围：'+scopeLabel+'（当前人员及搜索筛选）',''];
    groups.forEach(p=>{
      lines.push(p.name+'｜未还 '+p.qty+'（原记录单位）');
      p.items.forEach(i=>lines.push('  '+i.name+' × '+i.qty+(i.pending?'（待核实 '+i.pending+'）':'')));
      lines.push('最早借出：'+p.oldest+'','');
    });
    lines.push('合计：'+amount(groups.reduce((v,p)=>v+p.qty,0))+'（原记录单位）');
    const value=lines.join('\n');
    try{
      if(!navigator.clipboard?.writeText)throw Error('Clipboard unavailable');
      await navigator.clipboard.writeText(value);
      el('brCopyStatus').textContent='已复制';
    }catch(err){
      const field=document.createElement('textarea');field.value=value;field.style.position='fixed';field.style.left='-9999px';document.body.appendChild(field);field.select();field.setSelectionRange(0,value.length);
      let copied=false;try{copied=document.execCommand('copy');}catch(e){}field.remove();
      if(copied)el('brCopyStatus').textContent='已复制';
      else window.prompt('请手动复制以下清单：',value);
    }
  }
  function render(){
    const body=el('brBody');
    if(!body)return;
    const today=todayInSingapore();
    const all=entries.map(e=>({...e,days:ageDays(e.date,today)}));
    const picker=el('brPerson');
    const previous=picker.value;
    const personKey=e=>String(e.name||'').trim().toLowerCase();
    const people=new Map();
    const borrowedHistory=historyEntries.filter(e=>e.action==='BORROW');
    borrowedHistory.forEach(e=>{const key=personKey(e);if(key&&!people.has(key))people.set(key,String(e.name).trim());});
    picker.innerHTML='<option value="">全部人员</option>'+Array.from(people.entries()).sort((a,b)=>a[1].localeCompare(b[1],'zh-SG',{sensitivity:'base'})).map(([key,name])=>'<option value="'+h('person:'+key)+'">'+h(name)+'</option>').join('')+(borrowedHistory.some(e=>!personKey(e))?'<option value="unknown">借出人待核实</option>':'');
    if(Array.from(picker.options).some(o=>o.value===previous))picker.value=previous;
    const selected=picker.value;
    const matchesPerson=e=>!selected||(selected==='unknown'?!personKey(e):selected==='person:'+personKey(e));
    const personal=all.filter(matchesPerson);
    const summary=el('brPersonSummary');
    summary.hidden=!selected;
    if(selected){
      const loans=borrowedHistory.filter(matchesPerson);
      const totals=new Map();
      loans.forEach(e=>{
        const key=String(e.item_id||e.item_name||'');
        const row=totals.get(key)||{name:e.item_name||'未命名酒水',borrowed:0,returned:0,remaining:0,pending:0};
        row.borrowed=amount(row.borrowed+e.quantity);
        row.remaining=amount(row.remaining+e.remaining);
        row.returned=amount(row.borrowed-row.remaining);
        if(e.status.includes('待核实'))row.pending=amount(row.pending+e.remaining);
        totals.set(key,row);
      });
      const groups=Array.from(totals.values()).sort((a,b)=>a.name.localeCompare(b.name,'zh-SG'));
      const borrowed=amount(groups.reduce((v,e)=>v+e.borrowed,0));
      const remaining=amount(groups.reduce((v,e)=>v+e.remaining,0));
      const returned=amount(borrowed-remaining);
      summary.innerHTML='<div class="br-person-head"><b>'+h(picker.options[picker.selectedIndex].text)+' · 累计借还汇总（含所有日期）</b><span>'+groups.length+' 种酒水 · '+loans.length+' 笔借出</span></div>'+
        '<div class="br-person-totals"><div><small>总共借出</small><strong>'+borrowed+'</strong></div><div><small>已还</small><strong class="br-person-returned">'+returned+'</strong></div><div><small>未还</small><strong class="br-person-remaining">'+remaining+'</strong></div></div>'+
        '<div class="br-person-table"><table><thead><tr><th>酒水</th><th>总共借出</th><th>已还</th><th>未还</th></tr></thead><tbody>'+groups.map(g=>'<tr><td>'+h(g.name)+(g.pending?' <small>含待核实 '+g.pending+'</small>':'')+'</td><td>'+g.borrowed+'</td><td class="br-person-returned">'+g.returned+'</td><td><b class="br-person-remaining">'+g.remaining+'</b></td></tr>').join('')+'</tbody><tfoot><tr><td><b>合计</b></td><td><b>'+borrowed+'</b></td><td><b>'+returned+'</b></td><td><b>'+remaining+'</b></td></tr></tfoot></table></div><small>单位为瓶／原记录单位。已还仅统计成功匹配的归还；待核实数量仍列入未还。汇总含已还清记录，不受提醒天数或关键词限制。</small>';
    }else summary.innerHTML='';
    const beyond=personal.filter(e=>e.days>threshold);
    const urgent=all.filter(e=>e.days>threshold||e.ambiguous);
    const totalQty=amount(personal.reduce((v,e)=>v+e.remaining,0));
    el('brOpenCount').textContent=personal.length;
    el('brOldCount').textContent=beyond.length;
    el('brOutstandingQty').textContent=totalQty;
    const navCount=el('brNavCount');
    if(navCount){
      navCount.textContent=urgent.length>99?'99+':String(urgent.length);
      navCount.style.display=urgent.length?'inline-flex':'none';
      navCount.title='需跟进 '+urgent.length+' 笔（超过'+threshold+'天或待核实）';
    }
    const scope=el('brScope').value;
    const keyword=el('brSearch').value.trim().toLowerCase();
    const rows=personal.filter(e=>{
      if(scope==='attention'&&!(e.days>threshold||e.ambiguous))return false;
      if(scope==='unmatched'&&!e.ambiguous)return false;
      return !keyword||[e.name,e.note,e.item_name,e.location,e.date].join(' ').toLowerCase().includes(keyword);
    }).sort((a,b)=>a.date.localeCompare(b.date)||Number(a.id)-Number(b.id));
    copyRows=rows;
    el('brCopy').disabled=!rows.length;
    el('brCopyStatus').textContent='';
    const grouped=viewMode==='person';
    el('brViewDate').setAttribute('aria-pressed',String(!grouped));
    el('brViewPerson').setAttribute('aria-pressed',String(grouped));
    el('brDateView').hidden=grouped;
    const groupView=el('brGroupedView');
    groupView.hidden=!grouped;
    const groups=groupOutstanding(rows);
    groupView.innerHTML=grouped?groups.map(p=>'<div class="br-group-card"><div class="br-group-head"><div><b>'+h(p.name)+'</b><div class="br-note">最早借出：'+h(p.oldest)+' · '+p.days+'天前 · '+p.count+'笔</div></div><div><b class="br-person-remaining">未还 '+p.qty+'</b> <button type="button" class="secondary" data-br-person="'+h(p.key)+'">查看明细</button></div></div><div class="br-group-items">'+Array.from(p.items.values()).map(i=>'<div><span>'+h(i.name)+(i.pending?' <small>待核实 '+i.pending+'</small>':'')+'</span><b>'+i.qty+'</b></div>').join('')+'</div></div>').join('')||'<p class="br-empty">当前筛选下没有未还记录</p>':'';
    el('brCount').textContent='显示 '+rows.length+' 笔'+(grouped?'／'+groups.length+' 人':'')+'｜提醒门槛：超过'+threshold+'天';
    body.innerHTML=rows.map(e=>{
      const pending=e.ambiguous;
      const flag=pending?'<span class="br-status br-unconfirmed">归还待核实</span>'
        :e.days>threshold?'<span class="br-status br-overdue">需跟进</span>'
        :'<span class="br-status br-normal">未还</span>';
      return '<tr><td>'+h(e.date)+'</td><td><b>'+e.days+'天</b></td><td><b>'+h(e.name||'借出人待核实')+'</b><div class="br-note">'+h(e.note||'—')+'</div></td>'+
        '<td>'+h(e.item_name)+'</td><td>'+h(e.location||'—')+'</td><td><b>'+e.remaining+'</b></td>'+
        '<td>'+flag+'</td><td>'+(e.name&&!e.ambiguous?'<button type="button" data-br-return="'+h(e.id)+'">登记还回</button> ':'')+'<button type="button" class="secondary" data-br-notes="'+h(e.id)+'">查看备注</button></td></tr>';
    }).join('')||'<tr><td colspan="8" class="br-empty">当前筛选下没有未还记录</td></tr>';
  }
  function nameKey(value){return String(value||'').trim().toLowerCase();}
  function installBorrowAssist(){
    const dialog=el('stockDialog'),note=el('stockNote');
    if(!dialog||!note)return;
    const wrap=document.createElement('label');
    wrap.id='brStockPersonWrap';wrap.className='full';wrap.hidden=true;
    wrap.innerHTML='<span>借出／还回人（可选择或输入新姓名）</span><input id="brStockPerson" list="brStockPeople" autocomplete="off" placeholder="输入或选择姓名"><datalist id="brStockPeople"></datalist><div id="brStockHint" class="br-stock-hint" role="status"></div>';
    note.closest('label').before(wrap);
    const dash=el('dashboard');
    if(dash&&!el('brDashboardCard')){
      const card=document.createElement('div');card.id='brDashboardCard';card.className='card';
      card.innerHTML='<div class="br-dash-head"><h3>酒水借出提醒</h3><button type="button" id="brDashboardOpen" class="secondary">查看未还</button></div><div id="brDashboardStats">正在读取…</div>';
      dash.appendChild(card);el('brDashboardOpen').onclick=()=>showPage(PAGE);
    }
    const prev=openStock;
    openStock=function(id,action){
      quickReturn=null;
      prev(id,action);
      el('brStockPerson').value='';
      updateBorrowFields();
      if(action==='BORROW'||action==='RETURN')load();
    };
    ['stockAction','stockQty','stockLocation','stockOperationDate','brStockPerson'].forEach(id=>{
      const field=el(id);if(field){field.addEventListener('input',updateBorrowFields);field.addEventListener('change',updateBorrowFields);}
    });
    dialog.addEventListener('close',()=>{quickReturn=null;});
    const save=el('saveStockBtn');
    // Capture before the existing save handler. Keep the original RPC and confirmation.
    save.addEventListener('click',async event=>{
      const action=el('stockAction').value;
      if(action!=='BORROW'&&action!=='RETURN')return;
      if(quickReturn||el('brStockPerson').value.trim()){
        const who=el('brStockPerson').value.trim();
        if(!who){event.preventDefault();event.stopImmediatePropagation();alert('请选择借出人');return;}
        if(quickReturn){
          event.preventDefault();event.stopImmediatePropagation();
          if(save.disabled)return;
          const target={...quickReturn};
          const qty=Number(el('stockQty').value);
          const date=el('stockOperationDate').value;
          const loc=el('stockLocation').value;
          if(!Number.isFinite(qty)||qty<=0||qty>target.remaining||!date||date<target.date||loc!==target.loc||action!=='RETURN'){
            alert('请核对归还数量、日期及原借出位置；归还不能超过未还数量。');return;
          }
          save.disabled=true;
          try{
            const logs=await fetchLogs(),match=window.BeverageBorrowingMatch;
            const loan=match.borrowingStatus(logs).get(String(target.id));
            const original=logs.find(x=>String(x.id)===String(target.id));
            if(!original||!loan||loan.status==='待核实'||qty>n(loan.quantity)-n(loan.returned)+0.000001){alert('该笔未还记录已变化或待核实，请刷新后重试。');return;}
            const parts=target.date.split('-');
            const reference=parts[2]+'/'+parts[1]+'/'+parts[0];
            const returnNote=target.name+' 还回 '+reference;
            // Simulate the existing matcher before saving. Do not change matching rules.
            const hypothetical={id:Number.MAX_SAFE_INTEGER,item_id:original.item_id,item_name:original.item_name,action:'RETURN',quantity:qty,note:(loc==='fridge'?'冰箱':'仓库')+'｜'+returnNote,operation_date:date,created_at:new Date().toISOString(),correction_ref:null};
            const simulated=match.borrowingStatus([...logs,hypothetical]).get(String(target.id));
            if(!simulated||Math.abs(n(simulated.returned)-n(loan.returned)-qty)>0.000001){alert('这笔还回无法唯一匹配原借出记录，请通过原有还回流程核实登记。');return;}
            if(!dialog.open||!quickReturn||quickReturn.id!==target.id||el('stockAction').value!=='RETURN'||Number(el('stockQty').value)!==qty||el('stockOperationDate').value!==date||el('stockLocation').value!==loc){alert('操作内容已变化，请重新确认。');return;}
            el('stockNote').value=returnNote;
            // Existing saveStock handles atomic inventory operation and refresh.
            save.disabled=false;
            await saveStock();
          }catch(err){alert('无法核实归还记录，请刷新重试：'+(err.message||err));}
          finally{save.disabled=false;}
          return;
        }
        const extra=el('stockNote').value.trim();
        // Preserve existing note when it already identifies the selected name.
        const match=window.BeverageBorrowingMatch;
        const parsed=match.borrowerName({action,note:'冰箱｜'+extra});
        const normalized=match.borrowerName({action,note:'冰箱｜'+who});
        if(!normalized){event.preventDefault();event.stopImmediatePropagation();alert('请输入可识别的人员姓名');return;}
        if(parsed!==normalized)el('stockNote').value=who+(extra?(action==='BORROW'?' 借出 ':' 还回 ')+extra:'');
      }
    },true);
  }
  function openQuickReturn(id){
    const row=entries.find(e=>String(e.id)===String(id));
    if(!borrowDataReady||!row||!row.name||row.ambiguous)return alert('请先刷新并核实这条记录。');
    const loc=row.location==='冰箱'?'fridge':row.location==='仓库'?'warehouse':'';
    if(!loc)return alert('原借出位置不明确，请先核实。');
    if(!items.some(i=>String(i.id)===String(row.item_id)))return alert('该酒水已停用或不存在，请先核实。');
    openStock(row.item_id,'RETURN');
    quickReturn={...row,loc};
    el('brStockPerson').value=row.name;
    el('stockQty').value=row.remaining;
    el('stockLocation').value=loc;
    el('stockOperationDate').value=todayInSingapore();
    el('stockNote').value=row.name+' 还回 '+row.date.split('-').reverse().join('/');
    updateBorrowFields();
  }
  function updateBorrowFields(){
    const wrap=el('brStockPersonWrap'),person=el('brStockPerson'),hint=el('brStockHint');
    if(!wrap||!person||!hint)return;
    const action=el('stockAction')?.value,active=action==='BORROW'||action==='RETURN';
    wrap.hidden=!active;
    person.disabled=!!quickReturn;
    if(!active)return;
    const names=new Map();
    historyEntries.filter(e=>e.action==='BORROW'&&e.name).forEach(e=>names.set(nameKey(e.name),e.name));
    el('brStockPeople').innerHTML=Array.from(names.values()).sort((a,b)=>a.localeCompare(b,'zh-SG')).map(name=>'<option value="'+h(name)+'"></option>').join('');
    if(quickReturn){
      const qty=Number(el('stockQty').value)||0;
      hint.textContent='原借出：'+quickReturn.date+'｜未还 '+quickReturn.remaining+'｜本次还回后剩余 '+amount(Math.max(0,quickReturn.remaining-qty))+'。请使用原借出位置，以便匹配。';
      return;
    }
    if(!borrowDataReady){hint.textContent='正在读取借还记录，累计数量暂不可用。';return;}
    const who=person.value.trim();
    if(!who){hint.textContent='选择历史人员或输入新姓名；原备注仍可填写。';return;}
    const key=window.BeverageBorrowingMatch.borrowerName({action,note:'冰箱｜'+who});
    const same=entries.filter(e=>nameKey(e.name)===nameKey(key)&&String(e.item_id)===String(stockItemId));
    const qty=amount(same.reduce((v,e)=>v+e.remaining,0));
    const total=amount(entries.filter(e=>nameKey(e.name)===nameKey(key)).reduce((v,e)=>v+e.remaining,0));
    const next=amount(qty+Math.max(0,Number(el('stockQty').value)||0));
    hint.textContent='此人全部酒水未还 '+total+'；本酒水未还 '+qty+(action==='BORROW'?'；借出后本酒水累计未还 '+next:'')+(same.some(e=>e.ambiguous)?'（含待核实）':'')+'。';
  }
  function updateBorrowDashboard(){
    const box=el('brDashboardStats');if(!box)return;
    if(!borrowDataReady){box.textContent='未还记录暂不可用，请刷新。';return;}
    const today=todayInSingapore();
    const rows=entries.map(e=>({...e,days:ageDays(e.date,today)}));
    const people=new Set(rows.filter(e=>e.name).map(e=>nameKey(e.name)));
    const older=rows.filter(e=>e.days>30).length;
    const oldest=rows.reduce((v,e)=>Math.max(v,e.days),0);
    box.innerHTML='<div class="br-dash-grid"><div><small>未还人数</small><strong>'+people.size+'</strong></div><div><small>未还记录</small><strong>'+rows.length+'</strong></div><div><small>超过30天</small><strong>'+older+'</strong></div><div><small>最早未还</small><strong>'+oldest+'天</strong></div></div>'+(rows.some(e=>!e.name)?'<small>另有借出人待核实记录</small>':'');
  }
  function styles(){
    const sheet=document.createElement('style');
    sheet.textContent=
      '.side-nav a[href="#borrowReminders"]{order:38}.br-nav-count{background:#bc4d23;color:#fff;font-size:11px;font-weight:700;border-radius:12px;padding:2px 7px;margin-left:auto;align-items:center;justify-content:center;min-width:24px}'+
      '#borrowReminders{padding-bottom:30px}#borrowReminders .br-head{display:flex;justify-content:space-between;align-items:start;gap:12px;margin-bottom:14px}#borrowReminders h2{font-size:23px;margin:0 0 6px}#borrowReminders .br-head p,#borrowReminders .br-foot{color:#667085;font-size:13px;line-height:1.6;margin:0}#borrowReminders .br-foot{margin:12px 2px}'+
      '#borrowReminders .br-history{margin-bottom:14px}#borrowReminders .br-history-tools{display:flex;flex-wrap:wrap;gap:12px;margin-bottom:12px}#borrowReminders .br-history-tools label{display:flex;align-items:center;gap:8px;font-size:12px;color:#667085}#borrowReminders .br-history-tools input{min-width:210px}#borrowReminders .br-history .tablewrap{max-height:50vh}'+
      '#borrowReminders .br-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:12px}#borrowReminders .br-stats .card{padding:14px}#borrowReminders .br-stats span,#borrowReminders .br-stats small{display:block;color:#667085;font-size:12px}#borrowReminders .br-stats strong{display:block;color:#172033;font-size:28px;margin:6px 0}'+
      '#borrowReminders .br-filter{display:grid;grid-template-columns:repeat(3,minmax(130px,1fr)) minmax(180px,1.4fr);align-items:end;gap:12px;margin-bottom:12px;background:#f8fafc}#borrowReminders .br-filter label{color:#667085;font-size:12px;font-weight:600;display:flex;flex-direction:column;gap:6px}#borrowReminders .br-filter input,#borrowReminders .br-filter select{width:100%}#borrowReminders .br-filter-hint{grid-column:1/-1;color:#667085;font-size:12px}'+
      '#borrowReminders .br-list{padding:14px}#borrowReminders .br-list:not(.br-history)>.tablewrap>table{min-width:800px}#borrowReminders .br-list-head{display:flex;align-items:center;justify-content:space-between;gap:12px}#borrowReminders .br-list-head h3{font-size:17px;margin:0 0 12px}#borrowReminders .tablewrap{max-height:65vh;overflow:auto}#borrowReminders table{min-width:1040px;width:100%}#borrowReminders th{position:sticky;top:0;background:#f8fafc;z-index:2}#borrowReminders td,#borrowReminders th{padding:11px 9px}#borrowReminders .br-note{font-size:12px;color:#667085;margin-top:5px;max-width:250px;white-space:normal;overflow-wrap:anywhere}'+
      '#borrowReminders .br-status{display:inline-block;font-size:12px;padding:4px 8px;font-weight:700;border-radius:999px;white-space:nowrap}#borrowReminders .br-overdue{background:#fff0e8;color:#b54708}#borrowReminders .br-unconfirmed{background:#fff3d8;color:#9a6800}#borrowReminders .br-normal{background:#e9f5f0;color:#087f5b}#borrowReminders .br-empty{text-align:center;color:#667085;padding:20px}#borrowReminders td button{white-space:nowrap;padding:6px 9px;font-size:12px}'+
      '#borrowReminders .br-person-summary{margin:0 0 16px;padding:14px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc}#borrowReminders .br-person-summary[hidden]{display:none}#borrowReminders .br-person-head{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap}#borrowReminders .br-person-head strong{display:block;font-size:28px;color:#172033;margin:5px 0}#borrowReminders .br-person-head strong span,#borrowReminders .br-person-summary small,#borrowReminders .br-person-head>span{font-size:12px;color:#667085}#borrowReminders .br-person-items{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;margin:10px 0}#borrowReminders .br-person-items>div{display:flex;justify-content:space-between;gap:10px;background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:9px 10px}'+
      '#borrowReminders .br-person-totals{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px;margin:12px 0}#borrowReminders .br-person-totals>div{background:#fff;border:1px solid #e2e8f0;border-radius:8px;padding:10px}#borrowReminders .br-person-totals strong{display:block;font-size:25px;margin-top:5px}#borrowReminders .br-person-returned{color:#087f5b}#borrowReminders .br-person-remaining{color:#b54708}#borrowReminders .br-person-table{overflow:auto;margin-bottom:10px}#borrowReminders .br-person-table table{min-width:350px}#borrowReminders .br-person-table th{position:static}#borrowReminders .br-person-table td:not(:first-child),#borrowReminders .br-person-table th:not(:first-child){text-align:right}#borrowReminders .br-person-table tfoot{background:#fff}'+
      '#borrowReminders .br-view-tools{display:flex;justify-content:space-between;align-items:center;flex-wrap:wrap;gap:10px;margin:0 0 14px}#borrowReminders .br-view-switch{display:flex;gap:6px}#borrowReminders .br-view-switch button[aria-pressed="true"]{background:#172033;color:#fff}#borrowReminders #brCopyStatus{margin-left:8px}#borrowReminders #brDateView[hidden],#borrowReminders #brGroupedView[hidden]{display:none}#borrowReminders .br-group-card{border:1px solid #e2e8f0;border-radius:10px;padding:12px;margin-bottom:10px}#borrowReminders .br-group-head{display:flex;justify-content:space-between;align-items:center;gap:10px;flex-wrap:wrap}#borrowReminders .br-group-head button{padding:6px 9px;font-size:12px}#borrowReminders .br-group-items{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:8px;margin-top:10px}#borrowReminders .br-group-items>div{display:flex;justify-content:space-between;gap:8px;background:#f8fafc;border-radius:6px;padding:8px}#borrowReminders .br-group-items small{color:#9a6800;font-size:11px}'+
      '#brStockPersonWrap[hidden]{display:none!important}.br-stock-hint{font-size:12px;color:#b54708;line-height:1.6}#brDashboardCard{margin:14px 0}#brDashboardCard h3{margin:0;font-size:17px}.br-dash-head{display:flex;justify-content:space-between;align-items:center;gap:12px}.br-dash-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(110px,1fr));gap:10px;margin-top:12px}.br-dash-grid>div{background:#f8fafc;border-radius:8px;padding:10px}.br-dash-grid small{display:block;color:#667085}.br-dash-grid strong{display:block;font-size:24px;margin-top:5px;color:#172033}'+
      '@media(max-width:780px){#borrowReminders .br-stats{grid-template-columns:1fr 1fr}#borrowReminders .br-filter{grid-template-columns:1fr 1fr}#borrowReminders .br-filter label:nth-child(4){grid-column:1/-1}}';
    document.head.appendChild(sheet);
  }
  function init(){
    if(installed)return;
    if(typeof sb==='undefined'||typeof showPage!=='function'||!window.BeverageBorrowingMatch||!document.querySelector('.side-nav')||!document.querySelector('.content-area')){
      setTimeout(init,180);return;
    }
    installed=true;
    build();enforceReminderFirst();styles();navigation();installBorrowAssist();
    window.refreshBorrowReminders=load;
    load();
  }
  init();
})();
