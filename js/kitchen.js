(function(){
  const S=JantinhaStore,J=Jantinha,board=document.querySelector('#kdsBoard'),filters=document.querySelector('#sectorFilters');
  const filterOptions=['Todos','Churrasqueira','Cozinha','Bebidas'],filterKey='jantinha:kitchen:sector';
  const seen=new Set(),highlightedOrderIds=new Set();
  let sector='Todos',soundEnabled=false,audio=null,noticeTimer=null;
  try{const saved=localStorage.getItem(filterKey);if(filterOptions.includes(saved))sector=saved;}catch(error){}
  function hydrateSeen(){seen.clear();S.getOrders().forEach(order=>seen.add(order.id));}
  hydrateSeen();
  function normalized(value){return String(value??'').trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g,'');}
  function resolveSector(item,menuById){
    let value=String(item?.sector??'').trim();
    if(!value&&item?.id)value=String(menuById.get(item.id)?.sector??'').trim();
    return value||'Churrasqueira/Cozinha';
  }
  function sectorLabel(value){
    const key=normalized(value);
    if(key.includes('churras')&&key.includes('cozinha'))return 'Churrasqueira/Cozinha';
    if(key.includes('churras')||key.includes('espet')||key.includes('brasa'))return 'Churrasqueira';
    if(key.includes('cozinha')||key.includes('jantinha'))return 'Cozinha';
    if(key.includes('bebida')||key.includes('refri')||key==='bar'||key==='copa')return 'Bebidas';
    return String(value||'Churrasqueira/Cozinha').trim();
  }
  function matchesSector(item,target,menuById){
    if(target==='Todos')return true;
    const key=normalized(resolveSector(item,menuById));
    if(target==='Churrasqueira')return key.includes('churras')||key.includes('espet')||key.includes('brasa');
    if(target==='Cozinha')return key.includes('cozinha')||key.includes('jantinha');
    if(target==='Bebidas')return key.includes('bebida')||key.includes('bar')||key.includes('copa')||key.includes('refri');
    return false;
  }
  function activeOrders(){
    return S.getOrders().filter(order=>!order.closedAt&&!['Entregue','Cancelado'].includes(order.status)).sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||'')));
  }
  function preparedOrders(orders,menuById){
    return orders.map(order=>({...order,items:(Array.isArray(order.items)?order.items:[]).map(item=>({...item,_resolvedSector:resolveSector(item,menuById)}))}));
  }
  function updateFilters(orders,menuById){
    const counts={Todos:orders.length};
    filterOptions.slice(1).forEach(option=>{counts[option]=orders.filter(order=>(order.items||[]).some(item=>matchesSector(item,option,menuById))).length;});
    filters.querySelectorAll('[data-sector]').forEach(button=>{
      const selected=button.dataset.sector===sector;
      button.classList.toggle('active',selected);button.setAttribute('aria-pressed',String(selected));
      const count=button.querySelector('[data-sector-count]');if(count)count.textContent=String(counts[button.dataset.sector]||0);
    });
  }
  function beep(){
    if(!soundEnabled||!audio)return;
    try{const now=audio.currentTime;[0,.23,.46].forEach((delay,i)=>{const osc=audio.createOscillator(),gain=audio.createGain();osc.type='sine';osc.frequency.value=[880,1046,1318][i];gain.gain.setValueAtTime(.0001,now+delay);gain.gain.exponentialRampToValueAtTime(.22,now+delay+.02);gain.gain.exponentialRampToValueAtTime(.0001,now+delay+.18);osc.connect(gain);gain.connect(audio.destination);osc.start(now+delay);osc.stop(now+delay+.2);});}catch(error){}
  }
  function showNewOrderNotice(order){
    const notice=document.querySelector('#kdsNewOrderNotice');if(!notice)return;
    notice.textContent=`Novo pedido na Mesa ${order.table} — ${J.money(order.total)}`;notice.hidden=false;
    clearTimeout(noticeTimer);noticeTimer=setTimeout(()=>{notice.hidden=true;},5000);
  }
  function renderItem(item){
    const label=sectorLabel(item._resolvedSector);
    return `<div class="ticket-item"><span><b>${J.escape(item.qty)}×</b> ${J.escape(item.name||'Item')}</span><span class="sector-tag">${J.escape(label)}</span></div>`;
  }
  function render(){
    const menuById=new Map(S.getMenu().map(item=>[item.id,item]));
    const orders=preparedOrders(activeOrders(),menuById);updateFilters(orders,menuById);
    const visible=orders.map(order=>{
      const primary=sector==='Todos'?order.items:order.items.filter(item=>matchesSector(item,sector,menuById));
      const other=sector==='Todos'?[]:order.items.filter(item=>!matchesSector(item,sector,menuById));
      return {...order,primary,other};
    }).filter(order=>order.primary.length);
    if(!visible.length){
      const text=sector==='Todos'?'Nenhum pedido ativo agora.':`Nenhum pedido ativo para ${sector} agora.`;
      board.innerHTML=`<div class="empty-state">✨<br><strong>Tudo em dia!</strong><br>${J.escape(text)}</div>`;return;
    }
    board.innerHTML=visible.map(order=>{
      const age=(Date.now()-new Date(order.createdAt).getTime())/60000,late=age>15,mixed=sector!=='Todos'&&order.other.length>0;
      const context=mixed?`<div class="mixed-order-context"><strong>Também neste pedido:</strong> ${order.other.map(item=>`${J.escape(item.qty)}× ${J.escape(item.name||'Item')} (${J.escape(sectorLabel(item._resolvedSector))})`).join(', ')}<small>O status “Pronto” é compartilhado pelo pedido inteiro.</small></div>`:'';
      const hint=mixed&&order.status==='Em preparo'?'<small class="shared-status-hint">Atenção: marcar como pronto atualiza o pedido inteiro.</small>':'';
      return `<article class="ticket ${late?'late':''} ${highlightedOrderIds.has(order.id)?'new-order-arrival':''}"><header class="ticket-head"><div><p class="eyebrow">PEDIDO ${J.escape(String(order.id).slice(-5))}</p><strong>Mesa ${J.escape(order.table)}</strong></div><span class="timer" data-timer="${J.escape(order.id)}">${J.timeAgo(order.createdAt)}</span></header><div class="ticket-body">${order.primary.map(renderItem).join('')}${context}${order.notes?`<div class="ticket-notes">📝 ${J.escape(order.notes)}</div>`:''}</div><footer class="ticket-foot"><span class="status-pill ${J.statusClass(order.status)}">${J.escape(order.status)}</span><div class="ticket-action-group">${hint}<button class="button status-action ${order.status==='Em preparo'?'ready':''}" data-next="${J.escape(order.id)}" ${order.status==='Pronto'?'disabled':''}>${order.status==='Novo'?'Iniciar preparo':order.status==='Em preparo'?'Marcar pronto':'Pronto'}</button></div></footer></article>`;
    }).join('');
  }
  filters.addEventListener('click',event=>{
    const button=event.target.closest('[data-sector]');if(!button)return;
    const next=button.dataset.sector;if(!filterOptions.includes(next))return;
    sector=next;try{localStorage.setItem(filterKey,sector);}catch(error){}
    const notice=document.querySelector('#kdsNewOrderNotice');if(notice)notice.hidden=true;
    render();
  });
  document.querySelector('#soundToggle').addEventListener('click',async()=>{
    try{audio??=new(window.AudioContext||window.webkitAudioContext)();if(audio.state==='suspended')await audio.resume();soundEnabled=true;document.querySelector('#soundToggle').textContent='🔔 Som da cozinha ativado';document.querySelector('#soundToggle').classList.add('button-primary');document.querySelector('#soundHint').textContent='O som tocará quando chegar um pedido do setor selecionado.';beep();}
    catch(error){document.querySelector('#soundHint').textContent='Não foi possível ativar o áudio neste navegador.';}
  });
  board.addEventListener('click',async event=>{
    const button=event.target.closest('[data-next]');if(!button)return;
    const order=S.getOrders().find(item=>item.id===button.dataset.next);if(!order||order.status==='Pronto'||button.disabled)return;
    const next=order.status==='Novo'?'Em preparo':'Pronto';
    if(next==='Pronto'&&sector!=='Todos'){
      const menuById=new Map(S.getMenu().map(item=>[item.id,item]));
      const other=(order.items||[]).filter(item=>!matchesSector(item,sector,menuById));
      if(other.length&&!confirm(`Este pedido também contém itens de ${[...new Set(other.map(item=>sectorLabel(resolveSector(item,menuById))))].join(', ')}. “Pronto” será aplicado ao pedido inteiro. Marcar como pronto?`))return;
    }
    button.disabled=true;
    try{const result=await S.updateOrder(order.id,{status:next});if(result?.error)throw new Error(result.error);}
    catch(error){console.error('Não foi possível atualizar o pedido:',error);alert(error.message||'Não foi possível atualizar o pedido.');}
    finally{render();}
  });
  function checkNew(){
    const orders=S.getOrders(),menuById=new Map(S.getMenu().map(item=>[item.id,item]));
    orders.forEach(order=>{
      if(seen.has(order.id))return;
      seen.add(order.id);
      if(order.status==='Novo'&&!order.closedAt&&(sector==='Todos'||(order.items||[]).some(item=>matchesSector(item,sector,menuById)))){
        highlightedOrderIds.add(order.id);beep();showNewOrderNotice(order);
        setTimeout(()=>{highlightedOrderIds.delete(order.id);render();},5000);
      }
    });
    render();
  }
  S.onChange(checkNew);
  setInterval(()=>{document.querySelectorAll('[data-timer]').forEach(element=>{const order=S.getOrders().find(item=>item.id===element.dataset.timer);if(order){element.textContent=J.timeAgo(order.createdAt);element.closest('.ticket').classList.toggle('late',(Date.now()-new Date(order.createdAt).getTime())/60000>15);}});},10000);
  render();
})();
