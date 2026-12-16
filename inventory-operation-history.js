// Read-only inventory operation history, starting 2026-12-01.
(function(){
  'use strict';
  const PAGE='inventoryOperationHistory',START='2026-12-01';
  const $=id=>document.getElementById(id);
  const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const today=()=>new Date().toLocaleDateString('en-CA',{timeZone:'Asia/Singapore'});
  const num=v=>Number.isFinite(Number(v))?Number(v):0;
  const fmt=v=>String(Number(num(v).toFixed(2)));
  const dateOf=r=>window.InventoryHistoryEngine.dateOf(r);
  const labels={IN:'入库',OUT:'出库',TRANSFER:'移库',BORROW:'借出',RETURN:'还回',ADJUST:'盘点调整',CREATE:'新增饮料',EDIT:'编辑资料',CONVERSION:'饮料转换',CORRECTION:'品项更正'};
  const purposes={NORMAL:'正常销售',TAKEAWAY:'外卖订单',ENT:'ENT',FOC:'FOC',KITCHEN:'厨房使用',NO_PAID:'NO Paid',CREDIT:'NO Paid',CANCEL_IN:'取消入库',OTHER:'其他',STAFF:'其他'};
  let rows=[],visible=[],request=0,loading=false,owner='',sheetPromise=null;
  const selectedTypes=new Set();
  function syncTypes(){
    $('iohType').querySelectorAll('button[data-type]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.type?selectedTypes.has(b.dataset.type):selectedTypes.size===0)));
  }
  function kind(r){
    if(String(r.note||'').includes('饮料转换'))return 'CONVERSION';
    if(r.correction_ref)return 'CORRECTION';
    return r.action;
  }
  function details(r){
    const raw=String(r.note||'');
    const location=raw.split('｜')[0].trim();
    const loc=['冰箱','仓库','仓库 → 冰箱','冰箱 → 仓库'].includes(location)?location:'';
    const note=loc?raw.slice(location.length).replace(/^\s*｜\s*/,'') : raw;
    const q=num(r.quantity),k=kind(r);
    let delta=null,display=fmt(q);
    if(['IN','RETURN','OUT','BORROW'].includes(r.action)){
      delta=(r.action==='IN'||r.action==='RETURN'?1:-1)*q;
      display=(delta>0?'+':'')+fmt(delta);
    }else if(r.action==='ADJUST'){
      const p=window.InventoryHistoryEngine.parseAdjust(raw,q);
      if(p.before!==null&&p.after!==null){delta=p.after-p.before;display=(delta>0?'+':'')+fmt(delta);}
      else display='—';
    }else if(r.action==='EDIT'||r.action==='CREATE'){display='—';}
    return {k,loc,note,delta,display,purpose:r.action==='OUT'&&k==='OUT'?(purposes[r.out_type]||r.out_type||'未标注'):'—'};
  }
  function registered(r){
    if(!r.created_at)return '—';
    const d=new Date(r.created_at);
    if(!Number.isFinite(d.getTime()))return '—';
    return d.toLocaleString('en-GB',{timeZone:'Asia/Singapore',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false});
  }
  function build(){
    if($(PAGE))return;
    const section=document.createElement('section');section.id=PAGE;section.style.display='none';
    section.innerHTML='<div class="ioh-head"><div><h2>库存操作记录</h2><p>按业务发生日期集中查看全部饮料流水 · 自 2026年12月1日起</p></div><button type="button" id="iohExport" class="secondary">导出 Excel</button></div>'+
      '<div class="card ioh-filter"><label>开始日期<input type="date" id="iohFrom" min="'+START+'"></label><label>结束日期<input type="date" id="iohTo" min="'+START+'"></label><div class="ioh-type-filter"><span class="ioh-type-label">操作类型（可多选）</span><div id="iohType" class="ioh-type-options" role="group" aria-label="操作类型"><button type="button" data-type="" aria-pressed="true">全部</button>'+Object.entries(labels).map(([v,t])=>'<button type="button" data-type="'+v+'" aria-pressed="false">'+t+'</button>').join('')+'</div></div><label>操作人<select id="iohUser"><option value="">全部操作人</option></select></label><label class="ioh-search">搜索<input id="iohKeyword" placeholder="饮料、用途或备注"></label><div class="ioh-actions"><button type="button" class="secondary" id="iohToday">今天</button><button type="button" class="secondary" id="iohMonth">本月</button><button type="button" id="iohRefresh">查询 / 刷新</button></div></div>'+
      '<div class="ioh-summary"><div class="card"><small>普通入库合计</small><b id="iohIn" class="ioh-plus">0</b></div><div class="card"><small>普通出库合计</small><b id="iohOut" class="ioh-minus">0</b></div><div class="card"><small>操作流水</small><b id="iohCount">0</b></div></div>'+
      '<div class="card ioh-table-card"><div class="ioh-table-head"><strong>操作明细</strong><span id="iohStatus" role="status"></span></div><div class="tablewrap ioh-wrap"><table><thead><tr><th>业务日期</th><th>饮料</th><th>操作</th><th>数量 / 变化</th><th>用途</th><th>位置 / 备注</th><th>操作人</th><th>登记时间 (SGT)</th></tr></thead><tbody id="iohBody"></tbody></table></div><p class="ioh-hint">按业务日期筛选，补录也归入原业务日期。转换、更正、盘点、移库及借还单独列示，不混入普通入库／出库合计。转换的两条库存流水分别显示。本页仅查询，不可修改或撤销。</p></div>';
    document.querySelector('.content-area').appendChild(section);
    const d=today();$('iohFrom').value=d<START?START:d;$('iohTo').value=$('iohFrom').value;
    $('iohRefresh').onclick=load;
    for(const id of ['iohFrom','iohTo'])$(id).onchange=load;
    $('iohUser').onchange=render;
    $('iohType').onclick=e=>{
      const b=e.target.closest('button[data-type]');if(!b)return;
      const type=b.dataset.type;
      if(!type)selectedTypes.clear();
      else if(selectedTypes.has(type))selectedTypes.delete(type);
      else selectedTypes.add(type);
      syncTypes();render();
    };
    $('iohKeyword').oninput=render;
    $('iohToday').onclick=()=>{const d=today();$('iohFrom').value=d<START?START:d;$('iohTo').value=$('iohFrom').value;load();};
    $('iohMonth').onclick=()=>{const d=today(),m=d.slice(0,7)+'-01';$('iohFrom').value=m<START?START:m;$('iohTo').value=d<START?START:d;load();};
    $('iohExport').onclick=exportExcel;
  }
  function render(){
    const user=$('iohUser').value,kw=$('iohKeyword').value.trim().toLowerCase();
    visible=rows.filter(r=>{const d=details(r);return (!selectedTypes.size||selectedTypes.has(d.k))&&(!user||String(r.user_email||'')===user)&&(!kw||[r.item_name,d.note,d.loc,d.purpose,labels[d.k],r.user_email].join(' ').toLowerCase().includes(kw));});
    const inbound=visible.reduce((s,r)=>s+(kind(r)==='IN'?num(r.quantity):0),0),outbound=visible.reduce((s,r)=>s+(kind(r)==='OUT'?num(r.quantity):0),0);
    $('iohIn').textContent='+'+fmt(inbound);$('iohOut').textContent='−'+fmt(outbound);$('iohCount').textContent=visible.length+' 笔';
    $('iohBody').innerHTML=visible.map(r=>{const d=details(r);return '<tr class="'+(Number(dateOf(r).slice(8,10))%2===0?'ioh-day-blue':'ioh-day-white')+'"><td class="ioh-date">'+esc(dateOf(r))+'</td><td class="ioh-name">'+esc(r.item_name||'—')+'</td><td><span class="ioh-op" data-kind="'+esc(d.k)+'">'+esc(labels[d.k]||d.k||'—')+'</span></td><td class="ioh-qty '+(d.delta>0?'ioh-plus':d.delta<0?'ioh-minus':'')+'">'+esc(d.display)+'</td><td>'+esc(d.purpose)+'</td><td class="ioh-note">'+(d.loc?'<small>'+esc(d.loc)+'</small>':'')+'<div>'+esc(d.note||'—')+'</div></td><td class="ioh-user">'+esc(r.user_email||'—')+'</td><td class="ioh-time">'+esc(registered(r))+'</td></tr>';}).join('')||'<tr><td colspan="8" class="ioh-empty">'+(loading?'读取中…':'没有符合条件的记录')+'</td></tr>';
    $('iohExport').disabled=loading||!visible.length;
  }
  async function load(){
    const seq=++request,from=$('iohFrom').value,to=$('iohTo').value;
    rows=[];visible=[];loading=true;render();
    if(!from||!to||from<START||to<from){loading=false;$('iohStatus').textContent='请选择有效日期（2026-12-01起）';render();return;}
    $('iohStatus').textContent='读取中…';
    try{
      const all=[],cols='id,item_id,item_name,action,quantity,note,user_email,operation_date,created_at,correction_ref,out_type';
      for(let offset=0;;offset+=1000){
        const r=await sb.from('inventory_logs').select(cols).gte('operation_date',from).lte('operation_date',to).order('operation_date',{ascending:false}).order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+999);
        if(seq!==request)return;if(r.error)throw r.error;all.push(...(r.data||[]));if((r.data||[]).length<1000)break;
      }
      // Legacy rows without an operation date use their actual Singapore registration date.
      const lower=new Date(from+'T00:00:00+08:00').toISOString();
      const upper=new Date(new Date(to+'T00:00:00+08:00').getTime()+86400000).toISOString();
      for(let offset=0;;offset+=1000){
        const r=await sb.from('inventory_logs').select(cols).is('operation_date',null).gte('created_at',lower).lt('created_at',upper).order('created_at',{ascending:false}).order('id',{ascending:false}).range(offset,offset+999);
        if(seq!==request)return;if(r.error)throw r.error;all.push(...(r.data||[]));if((r.data||[]).length<1000)break;
      }
      if(seq!==request)return;
      rows=all.filter(r=>dateOf(r)>=from&&dateOf(r)<=to&&dateOf(r)>=START).sort((a,b)=>dateOf(b).localeCompare(dateOf(a))||String(b.created_at||'').localeCompare(String(a.created_at||''))||num(b.id)-num(a.id));
      const sel=$('iohUser'),prior=sel.value,users=[...new Set(rows.map(r=>String(r.user_email||'')).filter(Boolean))].sort();
      sel.innerHTML='<option value="">全部操作人</option>'+users.map(u=>'<option value="'+esc(u)+'">'+esc(u)+'</option>').join('');
      if(users.includes(prior))sel.value=prior;
      $('iohStatus').textContent='已读取 '+rows.length+' 笔';
    }catch(e){if(seq!==request)return;rows=[];$('iohStatus').textContent='读取失败：'+String(e.message||e);}
    finally{if(seq===request){loading=false;render();}}
  }
  function sheet(){
    if(window.XLSX)return Promise.resolve(window.XLSX);
    if(!sheetPromise)sheetPromise=new Promise((resolve,reject)=>{
      const s=document.createElement('script');s.src='https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';s.onload=()=>window.XLSX?resolve(window.XLSX):reject(Error('Excel 模块不可用'));s.onerror=()=>reject(Error('Excel 模块加载失败'));document.head.appendChild(s);
    }).catch(e=>{sheetPromise=null;throw e;});
    return sheetPromise;
  }
  async function exportExcel(){
    if(loading||!visible.length)return;
    const seq=request,exportRows=visible.slice(),from=$('iohFrom').value,to=$('iohTo').value;
    try{
      const X=await sheet();if(seq!==request||$('appView').classList.contains('hidden'))return;
      const data=exportRows.map(r=>{const d=details(r);return {'业务日期':dateOf(r),'饮料':r.item_name||'','操作':labels[d.k]||d.k,'数量 / 变化':d.display,'用途':d.purpose,'位置':d.loc,'备注':d.note,'操作人':r.user_email||'','登记时间 (SGT)':registered(r)};});
      const wb=X.utils.book_new(),ws=X.utils.json_to_sheet(data);
      ws['!cols']=[{wch:14},{wch:30},{wch:16},{wch:16},{wch:16},{wch:20},{wch:48},{wch:32},{wch:24}];ws['!autofilter']={ref:ws['!ref']};
      X.utils.book_append_sheet(wb,ws,'库存操作记录');X.writeFile(wb,'库存操作记录_'+from+(to===from?'':'_至_'+to)+'.xlsx');
    }catch(e){alert('导出失败：'+String(e.message||e));}
  }
  function navigation(){
    const nav=document.querySelector('.side-nav'),link=document.createElement('a');link.href='#'+PAGE;link.title='库存操作记录';link.innerHTML='<span class="side-icon" aria-hidden="true">▧</span><span class="side-label">库存操作记录</span>';nav.appendChild(link);
    const previous=showPage;
    showPage=function(page){
      if(page!==PAGE){$(PAGE).style.display='none';return previous(page);}
      document.querySelectorAll('.content-area > [id]').forEach(p=>{p.style.display=p.id===PAGE?'block':'none';});
      document.querySelectorAll('.side-nav a').forEach(a=>a.classList.toggle('active',a.getAttribute('href')==='#'+PAGE));
      const user=String($('userEmail')?.textContent||'');
      if(owner!==user){owner=user;rows=[];visible=[];selectedTypes.clear();syncTypes();$('iohKeyword').value='';$('iohUser').value='';}
      load();window.scrollTo({top:0,behavior:'smooth'});
    };
    link.onclick=e=>{e.preventDefault();showPage(PAGE);};
    // Discard any displayed records on logout, including unfinished queries.
    const app=$('appView');if(app)new MutationObserver(()=>{if(app.classList.contains('hidden')){request++;owner='';rows=[];visible=[];loading=false;render();}}).observe(app,{attributes:true,attributeFilter:['class']});
  }
  function styles(){
    const s=document.createElement('style');s.textContent='.side-nav a[href="#inventoryOperationHistory"]{order:25}.ioh-head{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:4px 0 14px}.ioh-head h2{font-size:22px;color:#102a43;margin:0 0 5px}.ioh-head p{font-size:12px;color:#667085;margin:0}.ioh-filter{display:grid;grid-template-columns:repeat(auto-fit,minmax(145px,1fr));gap:12px;align-items:end;margin-bottom:12px;background:#f8fafc}.ioh-filter label{display:flex;flex-direction:column;gap:5px;font-size:12px;font-weight:600;color:#667085;min-width:0}.ioh-filter input,.ioh-filter select{min-width:0;width:100%;box-sizing:border-box;min-height:40px}.ioh-type-filter{grid-column:1/-1;display:flex;flex-direction:column;gap:7px;min-width:0}.ioh-type-label{font-size:12px;font-weight:600;color:#667085}.ioh-type-options{display:flex;flex-wrap:wrap;gap:6px}.ioh-type-options button{border:1px solid #d5e0eb!important;border-radius:7px!important;background:#fff!important;color:#475467!important;padding:7px 12px!important;min-height:34px!important;font-size:12px!important;font-weight:600;white-space:nowrap}.ioh-type-options button[aria-pressed="true"]{background:#173b5e!important;border-color:#173b5e!important;color:#fff!important}.ioh-type-options button:focus-visible{outline:2px solid #8eafce;outline-offset:2px}.ioh-actions{display:flex;gap:6px;flex-wrap:wrap;grid-column:1/-1;justify-content:flex-end}.ioh-actions button{min-height:36px}.ioh-summary{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:12px}.ioh-summary small{display:block;color:#667085;font-size:12px}.ioh-summary b{display:block;font-size:24px;color:#173b5e;margin-top:5px}.ioh-plus{color:#087f5b!important}.ioh-minus{color:#b42318!important}.ioh-table-card{padding:12px!important}.ioh-table-head{display:flex;justify-content:space-between;align-items:center;gap:8px;padding-bottom:12px}.ioh-table-head span,.ioh-hint{font-size:12px;color:#667085}.ioh-wrap{overflow:auto;max-height:68vh}.ioh-wrap table{min-width:1000px;width:100%;border-collapse:separate;border-spacing:0}.ioh-wrap th{position:sticky;top:0;z-index:2;background:#f8fafc!important;white-space:nowrap}.ioh-wrap td{vertical-align:middle;padding:10px 8px;border-bottom:1px solid #edf0f4}#inventoryOperationHistory #iohBody tr.ioh-day-white>td{background:#fff!important}#inventoryOperationHistory #iohBody tr.ioh-day-blue>td{background:#edf4fb!important}#inventoryOperationHistory #iohBody tr.ioh-day-white+tr.ioh-day-blue>td,#inventoryOperationHistory #iohBody tr.ioh-day-blue+tr.ioh-day-white>td{border-top:1px solid #d4e2ee}.ioh-name{min-width:150px;font-weight:600}.ioh-note{min-width:190px;max-width:340px;overflow-wrap:anywhere;white-space:normal}.ioh-note small{color:#667085;display:block}.ioh-date,.ioh-time,.ioh-qty{white-space:nowrap}.ioh-user{max-width:200px;overflow-wrap:anywhere}.ioh-qty{font-weight:700;text-align:right;font-variant-numeric:tabular-nums}.ioh-op{display:inline-block;padding:4px 8px;border-radius:6px;background:#edf3f9;color:#315b7d;font-size:11px;white-space:nowrap}.ioh-op[data-kind="IN"],.ioh-op[data-kind="RETURN"]{background:#e9f5ee;color:#087f5b}.ioh-op[data-kind="OUT"],.ioh-op[data-kind="BORROW"]{background:#fff0ed;color:#b42318}.ioh-empty{text-align:center;padding:24px!important;color:#667085}.ioh-hint{margin:10px 0 0;line-height:1.6}@media(max-width:620px){.ioh-summary b{font-size:20px}.ioh-summary .card{padding:10px}.ioh-head{align-items:flex-start}.ioh-filter{grid-template-columns:repeat(2,minmax(0,1fr))}.ioh-search{grid-column:1/-1}}';document.head.appendChild(s);
  }
  function boot(){
    if(typeof sb==='undefined'||typeof showPage!=='function'||!window.InventoryHistoryEngine||!document.querySelector('.side-nav')||!document.querySelector('.content-area')){setTimeout(boot,120);return;}
    if($(PAGE))return;build();styles();navigation();
  }
  boot();
})();