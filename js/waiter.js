(function(){
  const S=JantinhaStore,J=Jantinha;
  const grid=document.querySelector('#tableGrid');
  const panel=document.querySelector('#tablePanel');
  const menu=document.querySelector('#quickMenu');
  const ordersBox=document.querySelector('#tableOrders');
  const slider=document.querySelector('#closeBillSlider');
  const modal=document.querySelector('#paymentModal');
  const toast=document.querySelector('#waiterToast');
  let active=null,cart={},progress=0,dragging=false,dragOffset=0,snapshot=null,paymentInProgress=false,toastTimer=null;

  function openOrders(table){
    return S.getOrders().filter(o=>Number(o.table)===Number(table)&&o.status!=='Cancelado'&&!o.closedAt);
  }
  function busyOrders(){
    return S.getOrders().filter(o=>o.status!=='Cancelado'&&!o.closedAt);
  }
  function renderTables(){
    const n=J.settings().tables,busy=busyOrders();
    document.querySelector('#tableSummary').textContent=`${busy.length} pedido${busy.length===1?'':'s'} em andamento`;
    grid.innerHTML=Array.from({length:n},(_,i)=>{
      const t=i+1,count=busy.filter(o=>Number(o.table)===t).length;
      return `<button class="table-tile ${count?'busy':''} ${active===t?'selected':''}" data-table="${t}"><strong>Mesa ${t}</strong><span>${count?`${count} pedido${count===1?'':'s'} ativo${count===1?'':'s'}`:'Livre'}</span></button>`;
    }).join('');
  }
  function renderQuickMenu(){
    menu.innerHTML=S.getMenu().map(i=>{
      const controlled=i.trackStock===true,remaining=Number.isInteger(i.stockQty)?i.stockQty:0;
      const unavailable=i.soldOut||(controlled&&remaining<=0);
      const stockBadge=controlled?`<small class="quick-stock ${unavailable?'is-empty':''}">${unavailable?'Esgotado':`Estoque: ${remaining}`}</small>`:'';
      return `<div class="quick-item"><span>${J.escape(i.name)}<br><small class="muted">${J.money(i.price)} ${i.soldOut?'· esgotado':''}</small>${stockBadge}</span><button data-quick="${J.escape(i.id)}" ${unavailable?'disabled':''}>${cart[i.id]||'+'}</button></div>`;
    }).join('');
  }
  function setProgress(value,animate=true){
    progress=Math.max(0,Math.min(1,value));
    slider.classList.toggle('is-dragging',!animate);
    slider.style.setProperty('--slider-progress',`${progress*100}%`);
    slider.style.setProperty('--slider-thumb-left',`${progress*Math.max(0,slider.clientWidth-52)}px`);
    slider.setAttribute('aria-valuenow',String(Math.round(progress*100)));
  }
  function renderSlider(){
    const label=slider.querySelector('.close-slider-label');
    const totalEl=document.querySelector('#openBillTotal');
    const orders=active===null?[]:openOrders(active);
    const total=orders.reduce((sum,o)=>sum+Number(o.total||0),0);
    const disabled=active===null||orders.length===0;
    slider.classList.toggle('is-disabled',disabled);
    slider.setAttribute('aria-disabled',String(disabled));
    if(active===null){label.textContent='Selecione uma mesa';slider.title='Selecione uma mesa';totalEl.textContent='';}
    else if(!orders.length){label.textContent=`Mesa ${active} sem consumo em aberto`;slider.title=label.textContent;totalEl.textContent='';}
    else{label.textContent=`Deslize para fechar (${J.money(total)})`;slider.title=label.textContent;totalEl.textContent=`Em aberto: ${J.money(total)}`;}
    slider.setAttribute('aria-valuetext',label.textContent);
    if(disabled&&dragging)cancelDrag();
  }
  function renderOrders(){
    const businessDate=S.getCurrentBusinessDate();
    const all=S.getOrders().filter(o=>{
      if(Number(o.table)!==active)return false;
      const orderDate=S.getBusinessDate(o.createdAt);
      return orderDate===businessDate||(orderDate<businessDate&&o.status!=='Cancelado'&&!o.closedAt);
    }).sort((a,b)=>b.createdAt.localeCompare(a.createdAt));
    ordersBox.innerHTML=all.length?all.map(o=>`<div class="order-row"><div><strong>#${J.escape(o.id.slice(-5))} · ${J.timeAgo(o.createdAt)}</strong><br><small class="muted">${o.items.map(i=>`${i.qty}× ${J.escape(i.name)}`).join(', ')}</small></div><span class="status-pill ${J.statusClass(o.status)}">${J.escape(o.status)}</span></div>`).join(''):'<p class="muted">Ainda não há pedidos nesta mesa.</p>';
    renderSlider();
  }
  function showTable(t){
    active=t;cart={};panel.classList.remove('hidden');
    document.querySelector('#activeTable').textContent=t;
    document.querySelector('#waiterNotes').value='';
    document.querySelector('#waiterFeedback').textContent='';
    renderQuickMenu();renderOrders();renderTables();
    panel.scrollIntoView({behavior:'smooth',block:'start'});
  }
  function cancelDrag(){dragging=false;setProgress(0,true);}
  function openPayment(){
    const orders=openOrders(active);
    if(active===null||!orders.length){cancelDrag();renderSlider();return;}
    snapshot={table:active,ids:orders.map(o=>o.id),total:orders.reduce((sum,o)=>sum+Number(o.total||0),0),count:orders.length};
    document.querySelector('#paymentTable').textContent=snapshot.table;
    document.querySelector('#paymentOrderCount').textContent=`${snapshot.count}`;
    document.querySelector('#paymentTotal').textContent=J.money(snapshot.total);
    paymentInProgress=false;
    modal.classList.remove('hidden');
    document.body.classList.add('modal-open');
    modal.querySelector('[data-payment]').focus();
  }
  function closePayment(){
    modal.classList.add('hidden');document.body.classList.remove('modal-open');
    snapshot=null;paymentInProgress=false;
    modal.querySelectorAll('[data-payment]').forEach(button=>button.disabled=false);
    cancelDrag();renderSlider();slider.focus();
  }
  function showToast(text){
    toast.textContent=text;toast.classList.add('is-visible');
    clearTimeout(toastTimer);toastTimer=setTimeout(()=>toast.classList.remove('is-visible'),3200);
  }
  function completePayment(method){
    if(paymentInProgress||!snapshot)return;
    paymentInProgress=true;
    modal.querySelectorAll('[data-payment]').forEach(button=>button.disabled=true);
    const paid=snapshot;
    const timestamp=new Date().toISOString();
    paid.ids.forEach(id=>{
      const current=S.getOrders().find(order=>order.id===id);
      if(current&&current.status!=='Cancelado'&&!current.closedAt){
        S.updateOrder(id,{status:'Entregue',closedAt:timestamp,paymentMethod:method});
      }
    });
    closePayment();
    renderOrders();renderTables();
    showToast(`Mesa ${paid.table} finalizada — ${method} (${J.money(paid.total)})`);
  }

  grid.addEventListener('click',e=>{const button=e.target.closest('[data-table]');if(button)showTable(Number(button.dataset.table));});
  document.querySelector('#closeTablePanel').addEventListener('click',()=>panel.classList.add('hidden'));
  menu.addEventListener('click',e=>{const button=e.target.closest('[data-quick]');if(button){cart[button.dataset.quick]=(cart[button.dataset.quick]||0)+1;renderQuickMenu();}});
  document.querySelector('#sendWaiterOrder').addEventListener('click',()=>{
    const items=S.getMenu().filter(i=>cart[i.id]).map(i=>({id:i.id,name:i.name,qty:cart[i.id],price:i.price,sector:i.sector}));
    if(!items.length){document.querySelector('#waiterFeedback').textContent='Toque em + nos itens para montar o pedido.';return;}
    const menuById=new Map(S.getMenu().map(item=>[item.id,item]));
    const invalid=items.find(line=>{
      const item=menuById.get(line.id);
      return !item||item.soldOut||(item.trackStock===true&&(!Number.isInteger(item.stockQty)||item.stockQty<line.qty));
    });
    if(invalid){
      const item=menuById.get(invalid.id),message=item?.soldOut?`${item.name} está esgotado.`:item?`Estoque insuficiente para ${item.name} (revise a quantidade disponível).`:`${invalid.name} não está mais disponível.`;
      document.querySelector('#waiterFeedback').textContent=message;showToast(message);return;
    }
    const total=items.reduce((sum,i)=>sum+i.price*i.qty,0);
    const result=S.addOrder({table:active,items,notes:document.querySelector('#waiterNotes').value.trim(),total});
    if(result?.error){document.querySelector('#waiterFeedback').textContent=result.error;showToast(result.error);return;}
    cart={};renderQuickMenu();document.querySelector('#waiterNotes').value='';
    document.querySelector('#waiterFeedback').textContent='Pedido enviado para a cozinha.';renderOrders();
  });

  slider.addEventListener('pointerdown',event=>{
    if(slider.getAttribute('aria-disabled')==='true'||!event.target.closest('.close-slider-handle'))return;
    dragging=true;slider.classList.add('is-dragging');slider.setPointerCapture(event.pointerId);
    const handleBounds=slider.querySelector('.close-slider-handle').getBoundingClientRect();
    dragOffset=event.clientX-handleBounds.left;
  });
  slider.addEventListener('pointermove',event=>{
    if(!dragging)return;
    const bounds=slider.getBoundingClientRect();
    setProgress((event.clientX-bounds.left-dragOffset)/(bounds.width-52),false);
  });
  slider.addEventListener('pointerup',event=>{
    if(!dragging)return;
    dragging=false;slider.classList.remove('is-dragging');
    if(progress>=.8){setProgress(1,true);if(typeof navigator.vibrate==='function')navigator.vibrate(25);openPayment();}
    else setProgress(0,true);
    if(slider.hasPointerCapture(event.pointerId))slider.releasePointerCapture(event.pointerId);
  });
  slider.addEventListener('pointercancel',()=>{if(dragging)cancelDrag();});
  slider.addEventListener('keydown',event=>{
    if(event.key==='Enter'||event.key===' '){event.preventDefault();if(slider.getAttribute('aria-disabled')!=='true')openPayment();}
  });

  modal.addEventListener('click',event=>{
    if(event.target===modal||event.target.closest('#paymentClose')||event.target.closest('#paymentCancel'))closePayment();
    const button=event.target.closest('[data-payment]');if(button)completePayment(button.dataset.payment);
  });
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&!modal.classList.contains('hidden'))closePayment();});
  S.onChange(()=>{renderTables();renderQuickMenu();if(active!==null)renderOrders();else renderSlider();});
  renderTables();renderOrders();renderSlider();
})();
