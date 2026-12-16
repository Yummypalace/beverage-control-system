// Supabase > Project Settings > API
// 只放 Project URL 和 anon/public key。不要把 service_role key 放在这里。
window.APP_CONFIG = {
  SUPABASE_URL: "https://rudszzkodkchdasteboq.supabase.co",
  SUPABASE_ANON_KEY: "sb_publishable_yHnU5ACbwLvpLt3h3OJpTw_Cd0OqiES"
};
const centerViewStyle=document.createElement("link");centerViewStyle.rel="stylesheet";centerViewStyle.href="./center-view.css?v=20261216w";document.head.appendChild(centerViewStyle);
[
  "inventory-history-engine.js","transfer.js","operation-date.js","inventory-date-fix.js","dashboard-products.js","product-history.js","manual-commission.js","commission-month-archive.js","commission-filter-confirm.js","commission-export.js","commission-filter-layout.js","commission-sticky-header.js","employee-selector.js","navigation-cleanup.js","out-note-history.js","borrow-reminders.js","out-note-category.js","no-paid-payment.js","out-note-export.js","monthly-reconciliation.js","beverage-pos-conversion.js","month-end-stocktake.js","dashboard-category.js","account-directory.js","ui-polish.js","monthly-commission-stat.js","excel-export.js","excel-export-backdate-fix.js","refresh-fix.js","sort-controls.js","date-locale.js","inventory-operation-history.js","navigation-state.js"
].forEach(file=>{const script=document.createElement("script");script.src="./"+file+((file==="borrow-reminders.js"||file==="out-note-history.js"||file==="monthly-commission-stat.js"||file==="beverage-pos-conversion.js"||file==="product-history.js"||file==="inventory-history-engine.js"||file==="monthly-reconciliation.js"||file==="month-end-stocktake.js")?"?v=20261216w":"?v=20261216w");script.defer=true;document.head.appendChild(script);});