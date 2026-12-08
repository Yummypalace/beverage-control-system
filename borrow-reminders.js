// 未还提醒：只读取借出与还回记录，沿用出入库备注的匹配逻辑；不更改库存。
(function(){
  'use strict';
  let installed=false;
  let entries=[];
  let loadSequence=0;
  let loading=false;
  let threshold=7;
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
      '<div class="br-head"><div><h2>未还提醒</h2><p>专门追踪还未归还的借出酒水。原始借出及还回备注仍保留在「出入库备注」。</p></div><button type="button" id="brRefresh" class="secondary">刷新记录</button></div>'+
      '<div class="br-stats"><div class="card"><span>尚未还清</span><strong id="brOpenCount">—</strong><small>笔借出记录</small></div><div class="card"><span>超过提醒天数</span><strong id="brOldCount">—</strong><small>笔需要跟进</small></div><div class="card"><span>尚未归还数量</span><strong id="brOutstandingQty">—</strong><small>合计瓶／记录单位</small></div></div>'+
      '<div class="card br-filter"><label>提醒门槛<select id="brThreshold"><option value="3">超过3天</option><option value="7" selected>超过7天</option><option value="14">超过14天</option><option value="30">超过30天</option></select></label><label>查看<select id="brScope"><option value="attention">需要跟进</option><option value="all">全部未还</option><option value="unmatched">待核实</option></select></label><label>搜索<input type="search" id="brSearch" placeholder="借出人／饮料／备注"></label><div class="br-filter-hint">提醒天数从借出日期计算，不等于约定归还期限。归还情况按借还记录自动匹配。</div></div>'+
      '<div class="card br-list"><div class="br-list-head"><h3>未还明细</h3><span id="brCount" class="hint"></span></div><div class="tablewrap"><table><thead><tr><th>借出日期</th><th>已借天数</th><th>借出人／备注</th><th>酒水</th><th>位置</th><th>借出</th><th>已还</th><th>未还</th><th>情况</th><th>操作</th></tr></thead><tbody id="brBody"><tr><td colspan="10">正在读取…</td></tr></tbody></table></div></div>'+
      '<p class="br-foot">仅供跟进提醒：本页面不会改变库存、出库、还回或月结。确认已经归还的酒，请通过原来的「还回」功能登记，系统才会自动减少未还数量。</p>';
    document.querySelector('.content-area').appendChild(section);
    el('brRefresh').onclick=load;
    el('brThreshold').onchange=event=>{threshold=Number(event.target.value)||7;render();};
    el('brScope').onchange=render;
    el('brSearch').oninput=render;
    el('brBody').addEventListener('click',event=>{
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
  function navigation(){
    const nav=document.querySelector('.side-nav');
    if(!nav)return;
    let link=nav.querySelector('a[href="#'+PAGE+'"]');
    if(!link){
      link=document.createElement('a');
      link.href='#'+PAGE;
      link.innerHTML='<span class="side-icon">⏰</span><span class="side-label">未还提醒</span><span id="brNavCount" class="br-nav-count" style="display:none"></span>';
      nav.appendChild(link);
    }
    // A showPage wrapper is necessary because the older navigation has hard-coded pages.
    const previousShow=showPage;
    showPage=function(page){
      const own=el(PAGE);
      if(page===PAGE){
        document.querySelectorAll('.content-area > [id]').forEach(p=>{if(p.id!==PAGE)p.style.display='none';});
        if(own)own.style.display='block';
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
      entries=logs.filter(r=>r.action==='BORROW'&&!r.correction_ref).map(r=>{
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
      render();
    }catch(err){
      if(count)count.textContent='读取失败，请重试';
      const body=el('brBody');
      if(body)body.innerHTML='<tr><td colspan="10">读取失败：'+h(err.message||err)+'</td></tr>';
    }finally{loading=false;}
  }
  function render(){
    const body=el('brBody');
    if(!body)return;
    const today=todayInSingapore();
    const all=entries.map(e=>({...e,days:ageDays(e.date,today)}));
    const beyond=all.filter(e=>e.days>threshold);
    const urgent=all.filter(e=>e.days>threshold||e.ambiguous);
    const totalQty=amount(all.reduce((v,e)=>v+e.remaining,0));
    el('brOpenCount').textContent=all.length;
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
    const rows=all.filter(e=>{
      if(scope==='attention'&&!(e.days>threshold||e.ambiguous))return false;
      if(scope==='unmatched'&&!e.ambiguous)return false;
      return !keyword||[e.name,e.note,e.item_name,e.location,e.date].join(' ').toLowerCase().includes(keyword);
    }).sort((a,b)=>Number(b.ambiguous)-Number(a.ambiguous)||b.days-a.days||a.date.localeCompare(b.date));
    el('brCount').textContent='显示 '+rows.length+' 笔｜提醒门槛：超过'+threshold+'天';
    body.innerHTML=rows.map(e=>{
      const pending=e.ambiguous;
      const flag=pending?'<span class="br-status br-unconfirmed">归还待核实</span>'
        :e.days>threshold?'<span class="br-status br-overdue">需跟进</span>'
        :'<span class="br-status br-normal">未还</span>';
      return '<tr><td>'+h(e.date)+'</td><td><b>'+e.days+'天</b></td><td><b>'+h(e.name||'借出人待核实')+'</b><div class="br-note">'+h(e.note||'—')+'</div></td>'+
        '<td>'+h(e.item_name)+'</td><td>'+h(e.location||'—')+'</td><td>'+e.borrowed+'</td><td>'+e.returned+'</td><td><b>'+e.remaining+'</b></td>'+
        '<td>'+flag+'</td><td><button type="button" class="secondary" data-br-notes="'+h(e.id)+'">查看备注</button></td></tr>';
    }).join('')||'<tr><td colspan="10" class="br-empty">当前筛选下没有未还记录</td></tr>';
  }
  function styles(){
    const sheet=document.createElement('style');
    sheet.textContent=
      '.side-nav a[href="#borrowReminders"]{order:38}.br-nav-count{background:#bc4d23;color:#fff;font-size:11px;font-weight:700;border-radius:12px;padding:2px 7px;margin-left:auto;align-items:center;justify-content:center;min-width:24px}'+
      '#borrowReminders{padding-bottom:30px}#borrowReminders .br-head{display:flex;justify-content:space-between;align-items:start;gap:12px;margin-bottom:14px}#borrowReminders h2{font-size:23px;margin:0 0 6px}#borrowReminders .br-head p,#borrowReminders .br-foot{color:#667085;font-size:13px;line-height:1.6;margin:0}#borrowReminders .br-foot{margin:12px 2px}'+
      '#borrowReminders .br-stats{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px;margin-bottom:12px}#borrowReminders .br-stats .card{padding:14px}#borrowReminders .br-stats span,#borrowReminders .br-stats small{display:block;color:#667085;font-size:12px}#borrowReminders .br-stats strong{display:block;color:#172033;font-size:28px;margin:6px 0}'+
      '#borrowReminders .br-filter{display:grid;grid-template-columns:160px 160px minmax(180px,1fr);align-items:end;gap:12px;margin-bottom:12px;background:#f8fafc}#borrowReminders .br-filter label{color:#667085;font-size:12px;font-weight:600;display:flex;flex-direction:column;gap:6px}#borrowReminders .br-filter input,#borrowReminders .br-filter select{width:100%}#borrowReminders .br-filter-hint{grid-column:1/-1;color:#667085;font-size:12px}'+
      '#borrowReminders .br-list{padding:14px}#borrowReminders .br-list-head{display:flex;align-items:center;justify-content:space-between;gap:12px}#borrowReminders .br-list-head h3{font-size:17px;margin:0 0 12px}#borrowReminders .tablewrap{max-height:65vh;overflow:auto}#borrowReminders table{min-width:1040px;width:100%}#borrowReminders th{position:sticky;top:0;background:#f8fafc;z-index:2}#borrowReminders td,#borrowReminders th{padding:11px 9px}#borrowReminders .br-note{font-size:12px;color:#667085;margin-top:5px;max-width:250px;white-space:normal;overflow-wrap:anywhere}'+
      '#borrowReminders .br-status{display:inline-block;font-size:12px;padding:4px 8px;font-weight:700;border-radius:999px;white-space:nowrap}#borrowReminders .br-overdue{background:#fff0e8;color:#b54708}#borrowReminders .br-unconfirmed{background:#fff3d8;color:#9a6800}#borrowReminders .br-normal{background:#e9f5f0;color:#087f5b}#borrowReminders .br-empty{text-align:center;color:#667085;padding:20px}#borrowReminders td button{white-space:nowrap;padding:6px 9px;font-size:12px}'+
      '@media(max-width:780px){#borrowReminders .br-stats{grid-template-columns:1fr 1fr}#borrowReminders .br-filter{grid-template-columns:1fr 1fr}#borrowReminders .br-filter label:nth-child(3){grid-column:1/-1}}';
    document.head.appendChild(sheet);
  }
  function init(){
    if(installed)return;
    if(typeof sb==='undefined'||typeof showPage!=='function'||!window.BeverageBorrowingMatch||!document.querySelector('.side-nav')||!document.querySelector('.content-area')){
      setTimeout(init,180);return;
    }
    installed=true;
    build();styles();navigation();
    window.refreshBorrowReminders=load;
    load();
  }
  init();
})();
