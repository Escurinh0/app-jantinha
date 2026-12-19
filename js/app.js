(function(){
  const S=window.JantinhaStore;
  window.Jantinha={
    escape(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))},
    money:S.formatMoney,
    settings:S.getSettings,
    refreshBrand(){const s=S.getSettings(),logo='./assets/logo-round.png?v=logo3';document.querySelectorAll('[data-place]').forEach(e=>e.textContent=s.name);document.querySelectorAll('[data-logo]').forEach(e=>{if(e.getAttribute('src')!==logo)e.src=logo})},
    tableOptions(select,selected){if(!select)return;const n=Number(S.getSettings().tables),raw=String(selected??''),value=Number(raw);select.innerHTML=Array.from({length:n},(_,i)=>`<option value="${i+1}">Mesa ${i+1}</option>`).join('');if(/^\d+$/.test(raw)&&Number.isSafeInteger(value)&&value>=1&&value<=n)select.value=String(value)},
    statusClass(status){return status==='Pronto'?'status-pronto':status==='Cancelado'?'status-cancelado':''},
    timeAgo(iso){const mins=Math.max(0,Math.floor((Date.now()-new Date(iso).getTime())/60000));return mins<1?'agora':`${mins} min`}
  };
  Jantinha.refreshBrand();
  S.onChange(()=>Jantinha.refreshBrand());
})();

