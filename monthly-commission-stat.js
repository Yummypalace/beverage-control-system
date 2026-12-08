// 工作台本月总提成统一使用 app.js 已完整载入的提成记录，避免重复查询及覆盖。
(function(){
  'use strict';
  function refresh(){
    if(typeof renderMonthlyCommission==='function')renderMonthlyCommission();
  }
  refresh();
  setInterval(refresh,60000);
})();
