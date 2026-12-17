(function(){
  const S=window.JantinhaStore;
  window.Jantinha={
    escape(value){return String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))},
    money:S.formatMoney,
    settings:S.getSettings,
    refreshBrand(){const s=S.getSettings();document.querySelectorAll('[data-place]').forEach(e=>e.textContent=s.name);document.querySelectorAll('[data-logo]').forEach(e=>e.src=s.logo||'assets/logo.jpg')},
    tableOptions(select,selected){const n=S.getSettings().tables;select.innerHTML=Array.from({length:n},(_,i)=>`<option value="${i+1}">Mesa ${i+1}</option>`).join('');if(selected&&Number(selected)<=n)select.value=selected},
    statusClass(status){return status==='Pronto'?'status-pronto':status==='Cancelado'?'status-cancelado':''},
    timeAgo(iso){const mins=Math.max(0,Math.floor((Date.now()-new Date(iso).getTime())/60000));return mins<1?'agora':`${mins} min`}
  };
  Jantinha.refreshBrand();
  S.onChange(()=>Jantinha.refreshBrand());
})();
