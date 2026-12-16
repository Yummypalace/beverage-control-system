// Shared popup appearance. Native confirmation and prompt remain synchronous.
(function(){
  const nativeAlert=window.alert.bind(window);
  const queue=[];
  let active=false;
  const css=document.createElement('style');
  css.id='sharedPopupStyle';
  css.textContent=
    'dialog{border:1px solid #e2e8f0!important;border-radius:18px!important;background:#fff;color:#182638;box-shadow:0 22px 80px rgba(15,23,42,.24)!important;max-height:calc(100dvh - 36px);overflow:auto;overscroll-behavior:contain}'+
    'dialog::backdrop{background:rgba(15,23,42,.46)!important;backdrop-filter:blur(2px)}'+
    'dialog .modal{padding:24px!important}dialog h3{font-size:19px;letter-spacing:.01em;color:#17324d;margin-bottom:16px!important;line-height:1.4}'+
    'dialog input:not([type=checkbox]):not([type=radio]),dialog select,dialog textarea{border:1px solid #d7e0ea;border-radius:9px;max-width:100%;box-sizing:border-box}'+
    'dialog input:focus,dialog select:focus,dialog textarea:focus{outline:2px solid #9db8d4;outline-offset:1px}'+
    'dialog .modalfooter{border-top:1px solid #e8edf2;padding-top:16px;margin-top:20px!important;gap:10px}dialog button{border-radius:9px;min-height:36px}'+
    '#sharedMessageDialog{width:min(440px,calc(100vw - 32px));padding:0!important;box-sizing:border-box}'+
    '#sharedMessageDialog .sp-header{display:flex;align-items:center;gap:12px;padding:20px 22px 15px;border-bottom:1px solid #edf0f4}'+
    '#sharedMessageDialog .sp-icon{width:34px;height:34px;border-radius:50%;background:#e9f0f7;color:#315b7d;display:grid;place-items:center;font-size:18px;font-weight:700;flex:none}'+
    '#sharedMessageDialog[data-kind="error"] .sp-icon{background:#fce8e6;color:#b42318}#sharedMessageDialog[data-kind="success"] .sp-icon{background:#e5f4ec;color:#087f5b}'+
    '#sharedMessageDialog .sp-title{font-size:17px;font-weight:700;line-height:1.45;overflow-wrap:anywhere}'+
    '#sharedMessageDialog .sp-body{padding:20px 22px;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.75;font-size:14px;max-height:55dvh;overflow:auto}'+
    '#sharedMessageDialog .sp-footer{padding:14px 22px 18px;display:flex;justify-content:flex-end;border-top:1px solid #edf0f4;background:#f8fafc}'+
    '#sharedMessageDialog .sp-close{background:#173b5e!important;color:white!important;border:0!important;border-radius:9px;min-width:96px;min-height:40px;font-weight:600}'+
    '#sharedMessageDialog .sp-number{font-size:32px;font-weight:750;line-height:1.2;font-variant-numeric:tabular-nums;margin:5px 0 14px}'+
    '#sharedMessageDialog .sp-number[data-sign="minus"]{color:#b42318}#sharedMessageDialog .sp-number[data-sign="plus"]{color:#087f5b}'+
    '#sharedMessageDialog .sp-caption{font-size:13px;color:#667085}'+
    '@media(max-width:600px){dialog .modal{padding:18px!important}#sharedMessageDialog .sp-header,#sharedMessageDialog .sp-body{padding-left:18px;padding-right:18px}}';
  document.head.appendChild(css);
  function showNext(){
    if(active||!queue.length)return;
    const msg=queue.shift();
    if(!document.body||typeof HTMLDialogElement==='undefined'||typeof HTMLDialogElement.prototype.showModal!=='function'){
      nativeAlert(msg);showNext();return;
    }
    active=true;
    const d=document.createElement('dialog');
    d.id='sharedMessageDialog';
    d.setAttribute('aria-labelledby','sharedMessageTitle');
    d.setAttribute('aria-describedby','sharedMessageBody');
    d.innerHTML='<div class="sp-header"><span class="sp-icon" aria-hidden="true"></span><div class="sp-title" id="sharedMessageTitle"></div></div><div class="sp-body" id="sharedMessageBody"></div><div class="sp-footer"><button type="button" class="sp-close">关闭</button></div>';
    const body=d.querySelector('.sp-body'),title=d.querySelector('.sp-title'),icon=d.querySelector('.sp-icon');
    const stock=msg.match(/^([^\n]+)\n\n实际库存比系统 ([+-]?\d+(?:\.\d+)?)\n系统库存：([^\n]+)\n实际库存：([^\n]+)$/);
    const kind=/失败|错误|无法|不能|不正确|不足/.test(msg)?'error':/已保存|已完成|已恢复|成功/.test(msg)?'success':'info';
    d.dataset.kind=kind;
    icon.textContent=kind==='error'?'!':kind==='success'?'✓':'i';
    title.textContent=stock?stock[1]:kind==='error'?'操作提示':kind==='success'?'操作完成':'提示';
    if(stock){
      const caption=document.createElement('div');caption.className='sp-caption';caption.textContent='实际库存比系统';
      const number=document.createElement('div');number.className='sp-number';number.dataset.sign=Number(stock[2])<0?'minus':'plus';number.textContent=stock[2];
      const details=document.createElement('div');details.textContent='系统库存：'+stock[3]+'\n实际库存：'+stock[4];
      body.append(caption,number,details);
    }else body.textContent=msg;
    const button=d.querySelector('button');
    button.onclick=()=>d.close();
    d.addEventListener('close',()=>{d.remove();active=false;showNext();},{once:true});
    document.body.appendChild(d);
    try{d.showModal();button.focus();}catch(e){d.remove();active=false;nativeAlert(msg);showNext();}
  }
  // Promise-based dialogs: callers explicitly await the user's decision.
  // Do not replace window.confirm or window.prompt globally.
  let decisionActive=false;
  const nativeConfirm=window.confirm.bind(window),nativePrompt=window.prompt.bind(window);
  function decision(message,mode,defaultValue=''){
    const msg=String(message??'').replace(/\\n/g,'\n');
    const fallback=()=>mode==='confirm'?nativeConfirm(msg):nativePrompt(msg,defaultValue);
    if(decisionActive)return Promise.resolve(mode==='confirm'?false:null);
    if(!document.body||typeof HTMLDialogElement==='undefined'||typeof HTMLDialogElement.prototype.showModal!=='function')return Promise.resolve(fallback());
    return new Promise(resolve=>{
      decisionActive=true;
      const d=document.createElement('dialog');
      d.id='sharedDecisionDialog';d.setAttribute('aria-labelledby','sharedDecisionTitle');d.setAttribute('aria-describedby','sharedDecisionBody');
      const danger=/删除|撤销|清除|停用/.test(msg);
      d.dataset.kind=danger?'danger':'normal';
      d.innerHTML='<div class="sp-header"><span class="sp-icon" aria-hidden="true">!</span><div class="sp-title" id="sharedDecisionTitle"></div></div><div class="sp-body" id="sharedDecisionBody"></div><div class="sp-input-area"></div><div class="sp-footer"><button type="button" class="sp-cancel">取消</button><button type="button" class="sp-confirm">确认</button></div>';
      d.querySelector('.sp-title').textContent=mode==='prompt'?'输入确认':danger?'请确认操作':'确认操作';
      d.querySelector('.sp-body').textContent=msg;
      // Dedicated month lock appearance; the original confirmation message
      // and boolean result remain unchanged.
      const lock=mode==='confirm'&&msg.match(/^确定完成 (.+?) 月结并锁定吗？/);
      const unlock=mode==='confirm'&&msg.match(/^(.+?) 已锁定。/);
      if(lock||unlock){
        const opening=Boolean(unlock);
        d.dataset.kind=opening?'month-unlock':'month-lock';
        const month=(lock||unlock)[1];
        d.querySelector('.sp-title').textContent=opening?'重新开启月结':'完成月结并锁定';
        d.querySelector('.sp-icon').innerHTML=opening?'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>':'<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 1 1 8 0v4"/><path d="M12 15v2"/></svg>';
        const body=d.querySelector('.sp-body');body.textContent='';
        const summary=document.createElement('div');summary.className='sp-month-card';
        const caption=document.createElement('small');caption.textContent='核对月份';
        const monthText=document.createElement('strong');monthText.textContent=month;
        const status=document.createElement('span');status.className='sp-month-status';status.textContent=opening?'已锁定 → 可编辑':'未锁定 → 已锁定';
        summary.append(caption,monthText,status);
        const desc=document.createElement('div');desc.className='sp-month-desc';
        const parts=msg.split('\n\n');desc.textContent=parts.slice(1).join('\n\n');
        body.append(summary,desc);
        d.querySelector('.sp-confirm').textContent=opening?'确认重新开启':'确认锁定';
      }
      let input=null,result=mode==='confirm'?false:null;
      if(mode==='prompt'){
        input=document.createElement(msg.includes('手动复制')?'textarea':'input');
        input.value=String(defaultValue??'');input.setAttribute('aria-label','输入内容');input.autocomplete='off';
        if(msg.includes('手动复制'))input.rows=6;
        d.querySelector('.sp-input-area').appendChild(input);
      }
      const cancel=d.querySelector('.sp-cancel'),ok=d.querySelector('.sp-confirm');
      const accept=()=>{result=mode==='confirm'?true:input.value;d.close();};
      cancel.onclick=()=>d.close();ok.onclick=accept;
      if(input&&input.tagName==='INPUT')input.addEventListener('keydown',e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();accept();}});
      d.addEventListener('close',()=>{d.remove();decisionActive=false;resolve(result);},{once:true});
      document.body.appendChild(d);
      try{d.showModal();if(input){input.focus();input.select();}else cancel.focus();}
      catch(e){d.remove();decisionActive=false;resolve(fallback());}
    });
  }
  css.textContent+=
    '#sharedDecisionDialog{width:min(480px,calc(100vw - 32px));padding:0!important;box-sizing:border-box}'+
    '#sharedDecisionDialog .sp-header{display:flex;align-items:center;gap:12px;padding:20px 22px 15px;border-bottom:1px solid #edf0f4}'+
    '#sharedDecisionDialog .sp-icon{width:34px;height:34px;border-radius:50%;background:#e9f0f7;color:#315b7d;display:grid;place-items:center;font-size:18px;font-weight:700;flex:none}'+
    '#sharedDecisionDialog[data-kind="danger"] .sp-icon{background:#fce8e6;color:#b42318}'+
    '#sharedDecisionDialog .sp-title{font-size:17px;font-weight:700;line-height:1.45}'+
    '#sharedDecisionDialog .sp-body{padding:20px 22px;white-space:pre-wrap;overflow-wrap:anywhere;line-height:1.75;font-size:14px;max-height:45dvh;overflow:auto}'+
    '#sharedDecisionDialog .sp-input-area:not(:empty){padding:0 22px 18px}#sharedDecisionDialog .sp-input-area input,#sharedDecisionDialog .sp-input-area textarea{width:100%;padding:11px;font:inherit}'+
    '#sharedDecisionDialog .sp-footer{padding:14px 22px 18px;display:flex;justify-content:flex-end;gap:10px;border-top:1px solid #edf0f4;background:#f8fafc}'+
    '#sharedDecisionDialog .sp-footer button{min-width:90px;min-height:40px;font-weight:600}'+
    '#sharedDecisionDialog .sp-cancel{background:white!important;color:#344054!important;border:1px solid #d7e0ea!important}'+
    '#sharedDecisionDialog .sp-confirm{background:#173b5e!important;color:white!important;border:0!important}'+
    '#sharedDecisionDialog[data-kind="danger"] .sp-confirm{background:#b42318!important}';
  css.textContent+=
    '#sharedDecisionDialog[data-kind="month-lock"],#sharedDecisionDialog[data-kind="month-unlock"]{width:min(440px,calc(100vw - 32px))}'+
    '#sharedDecisionDialog[data-kind="month-lock"] .sp-icon{background:#e6f2ec;color:#087f5b}'+
    '#sharedDecisionDialog[data-kind="month-unlock"] .sp-icon{background:#fff3df;color:#98631e}'+
    '#sharedDecisionDialog .sp-month-card{display:flex;flex-direction:column;align-items:center;gap:6px;padding:18px 12px;background:#f5f8fb;border:1px solid #e4ebf2;border-radius:12px;margin-bottom:18px}'+
    '#sharedDecisionDialog .sp-month-card small{color:#667085;font-size:12px}#sharedDecisionDialog .sp-month-card strong{font-size:25px;color:#173b5e;line-height:1.3}'+
    '#sharedDecisionDialog .sp-month-status{font-size:12px;color:#087f5b}#sharedDecisionDialog[data-kind="month-unlock"] .sp-month-status{color:#98631e}'+
    '#sharedDecisionDialog .sp-month-desc{font-size:14px;line-height:1.8;color:#475467;white-space:pre-wrap}'+
    '#sharedDecisionDialog[data-kind="month-lock"] .sp-confirm,#sharedDecisionDialog[data-kind="month-unlock"] .sp-confirm{background:#173b5e!important;min-width:120px}';
  window.appConfirm=(message)=>decision(message,'confirm');
  window.appPrompt=(message,value='')=>decision(message,'prompt',value);
  window.alert=function(message){queue.push(String(message??''));showNext();};
})();