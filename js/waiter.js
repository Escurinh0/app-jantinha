(function(){
  const S=JantinhaStore,J=Jantinha;
  const grid=document.querySelector('#tableGrid');
  const panel=document.querySelector('#tablePanel');
  const menu=document.querySelector('#quickMenu');
  const ordersBox=document.querySelector('#tableOrders');
  const slider=document.querySelector('#closeBillSlider');
  const modal=document.querySelector('#paymentModal');
  const toast=document.querySelector('#waiterToast');
  const alertsBox=document.querySelector('#waiterAlerts');
  const soundToggle=document.querySelector('#waiterSoundToggle');
  const soundKey='jantinha:waiter:sound';
  const seenOrderIds=new Set(),seenReadyOrderIds=new Set();
  const unreadTables=new Set();
  const pendingAlerts=[],pendingReadyAlerts=[],updatingOrderIds=new Set();
  let soundEnabled=false;
  try{soundEnabled=localStorage.getItem(soundKey)==='true';}catch(e){}
  let active=null,cart={},progress=0,dragging=false,dragOffset=0,snapshot=null,paymentInProgress=false,toastTimer=null,audioContext=null,creatingOwnOrder=false;

  function hydrateSeenOrderSets(orders=S.getOrders()){
    seenOrderIds.clear();seenReadyOrderIds.clear();
    orders.forEach(order=>{
      seenOrderIds.add(order.id);
      if(order.status==='Pronto'&&!order.closedAt)seenReadyOrderIds.add(order.id);
    });
  }
  hydrateSeenOrderSets();

  function openOrders(table){
    return S.getOrders().filter(o=>Number(o.table)===Number(table)&&o.status!=='Cancelado'&&!o.closedAt);
  }
  function busyOrders(){
    return S.getOrders().filter(o=>o.status!=='Cancelado'&&!o.closedAt);
  }
  function renderTables(){
    const n=J.settings().tables,busy=busyOrders(),ready=busy.filter(order=>order.status==='Pronto');
    document.querySelector('#tableSummary').textContent=`${busy.length} pedido${busy.length===1?'':'s'} em andamento`;
    grid.innerHTML=Array.from({length:n},(_,i)=>{
      const t=i+1,count=busy.filter(o=>Number(o.table)===t).length,readyCount=ready.filter(o=>Number(o.table)===t).length,hasNew=unreadTables.has(t);
      return `<button class="table-tile ${count?'busy':''} ${active===t?'selected':''} ${hasNew?'has-new-order':''} ${readyCount?'has-ready-order':''}" data-table="${t}"><strong>Mesa ${t}<span class="table-badges">${hasNew?'<em class="new-order-badge">Novo</em>':''}${readyCount?`<em class="ready-order-badge">${readyCount===1?'Pronto':`${readyCount} prontos`}</em>`:''}</span></strong><span>${count?`${count} pedido${count===1?'':'s'} ativo${count===1?'':'s'}`:'Livre'}</span></button>`;
    }).join('');
  }
  function renderAlerts(){
    alertsBox.replaceChildren();
    pendingAlerts.forEach(order=>{
      const alert=document.createElement('article');alert.className='waiter-alert';
      const content=document.createElement('div');content.className='waiter-alert-content';
      const title=document.createElement('strong');title.textContent=`Novo pedido na Mesa ${order.table} — ${J.money(order.total)}`;
      const items=document.createElement('p');items.textContent=(order.items||[]).map(item=>`${item.qty}× ${item.name}`).join(', ');
      const action=document.createElement('button');action.type='button';action.className='button button-secondary';action.textContent='Ver mesa';action.dataset.alertOrder=order.id;action.dataset.table=String(order.table);
      content.append(title,items);alert.append(content,action);alertsBox.append(alert);
    });
    pendingReadyAlerts.forEach(order=>{
      const alert=document.createElement('article');alert.className='waiter-alert waiter-alert-ready';
      const content=document.createElement('div');content.className='waiter-alert-content';
      const title=document.createElement('strong');title.textContent=`Pedido pronto na Mesa ${order.table} — ${readyOrderSummary(order)}`;
      const actionGroup=document.createElement('div');actionGroup.className='waiter-alert-actions';
      const view=document.createElement('button');view.type='button';view.className='button button-secondary';view.textContent='Ver mesa';view.dataset.readyView=order.id;view.dataset.table=String(order.table);
      const delivered=document.createElement('button');delivered.type='button';delivered.className='button button-ready';delivered.textContent='Entregue';delivered.dataset.readyDelivered=order.id;delivered.dataset.table=String(order.table);delivered.disabled=updatingOrderIds.has(order.id);
      content.append(title);actionGroup.append(view,delivered);alert.append(content,actionGroup);alertsBox.append(alert);
    });
    alertsBox.classList.toggle('hidden',pendingAlerts.length===0&&pendingReadyAlerts.length===0);
  }
  function readyOrderSummary(order){
    const items=(order.items||[]).map(item=>`${item.qty}× ${item.name}`);
    return items.length>2?`${items.slice(0,2).join(', ')} +${items.length-2} itens`:items.join(', ');
  }
  function clearTableAlerts(table){
    unreadTables.delete(Number(table));
    for(let i=pendingAlerts.length-1;i>=0;i--)if(Number(pendingAlerts[i].table)===Number(table))pendingAlerts.splice(i,1);
    renderAlerts();
  }
  function playNewOrderSignal(){
    if(!soundEnabled)return;
    try{
      const AudioContextClass=window.AudioContext||window.webkitAudioContext;
      if(AudioContextClass){
        audioContext??=new AudioContextClass();
        if(audioContext.state==='suspended')audioContext.resume().catch(()=>{});
        const oscillator=audioContext.createOscillator(),gain=audioContext.createGain(),now=audioContext.currentTime;
        oscillator.type='sine';oscillator.frequency.setValueAtTime(880,now);
        gain.gain.setValueAtTime(.0001,now);gain.gain.exponentialRampToValueAtTime(.16,now+.015);gain.gain.exponentialRampToValueAtTime(.0001,now+.22);
        oscillator.connect(gain);gain.connect(audioContext.destination);oscillator.start(now);oscillator.stop(now+.23);
      }
    }catch(e){}
    try{if(typeof navigator.vibrate==='function')navigator.vibrate([120,60,120]);}catch(e){}
  }
  function playReadyOrderSignal(){
    if(!soundEnabled)return;
    try{
      const AudioContextClass=window.AudioContext||window.webkitAudioContext;
      if(AudioContextClass){
        audioContext??=new AudioContextClass();
        if(audioContext.state==='suspended')audioContext.resume().catch(()=>{});
        const now=audioContext.currentTime;
        [[660,0],[990,.19]].forEach(([frequency,offset])=>{
          const oscillator=audioContext.createOscillator(),gain=audioContext.createGain(),start=now+offset;
          oscillator.type='sine';oscillator.frequency.setValueAtTime(frequency,start);
          gain.gain.setValueAtTime(.0001,start);gain.gain.exponentialRampToValueAtTime(.18,start+.012);gain.gain.exponentialRampToValueAtTime(.0001,start+.16);
          oscillator.connect(gain);gain.connect(audioContext.destination);oscillator.start(start);oscillator.stop(start+.17);
        });
      }
    }catch(e){}
    try{if(typeof navigator.vibrate==='function')navigator.vibrate([180,80,180]);}catch(e){}
  }
  function notifyNewOrder(order){
    if(active!==Number(order.table)||panel.classList.contains('hidden'))unreadTables.add(Number(order.table));
    pendingAlerts.push(order);renderAlerts();renderTables();playNewOrderSignal();
  }
  function notifyReadyOrder(order){pendingReadyAlerts.push(order);renderAlerts();renderTables();playReadyOrderSignal();}
  function syncSoundToggle(){
    soundToggle.textContent=`Alertas sonoros: ${soundEnabled?'Ligado':'Desligado'}`;
    soundToggle.setAttribute('aria-pressed',String(soundEnabled));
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
    ordersBox.innerHTML=all.length?all.map(o=>`<div class="order-row"><div><strong>#${J.escape(o.id.slice(-5))} · ${J.timeAgo(o.createdAt)}</strong><br><small class="muted">${o.items.map(i=>`${i.qty}× ${J.escape(i.name)}`).join(', ')}</small></div><div class="order-row-actions"><span class="status-pill ${J.statusClass(o.status)}">${J.escape(o.status)}</span>${o.status==='Pronto'&&!o.closedAt?`<button type="button" class="button button-ready order-delivered-button" data-mark-delivered="${J.escape(o.id)}" ${updatingOrderIds.has(o.id)?'disabled':''}>Marcar como entregue</button>`:''}</div></div>`).join(''):'<p class="muted">Ainda não há pedidos nesta mesa.</p>';
    renderSlider();
  }
  function showTable(t,{clearNewAlerts=true}={}){
    active=t;
    if(clearNewAlerts)clearTableAlerts(t);else{unreadTables.delete(Number(t));renderTables();}
    cart={};panel.classList.remove('hidden');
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
  async function markOrderDelivered(id,button){
    if(updatingOrderIds.has(id))return;
    updatingOrderIds.add(id);if(button)button.disabled=true;
    try{
      const result=await S.updateOrder(id,{status:'Entregue'});
      if(result?.error)throw new Error(result.error);
      renderAlerts();renderTables();if(active!==null)renderOrders();
    }catch(error){
      showToast(error?.message||'Não foi possível atualizar o pedido.');
      if(button)button.disabled=false;
    }finally{updatingOrderIds.delete(id);renderAlerts();if(active!==null)renderOrders();}
  }
  async function completePayment(method){
    if(paymentInProgress||!snapshot)return;
    paymentInProgress=true;
    modal.querySelectorAll('[data-payment]').forEach(button=>button.disabled=true);
    const paid=snapshot;
    try{
      const result=await S.closeTableOrders(paid.table,method,paid.ids);
      if(result?.error)throw new Error(result.error);
      closePayment();renderOrders();renderTables();
      showToast(`Mesa ${paid.table} finalizada — ${method} (${J.money(paid.total)})`);
    }catch(error){
      paymentInProgress=false;modal.querySelectorAll('[data-payment]').forEach(button=>button.disabled=false);
      showToast(error?.message||'Não foi possível finalizar a conta. Tente novamente.');
    }
  }

  grid.addEventListener('click',e=>{const button=e.target.closest('[data-table]');if(button)showTable(Number(button.dataset.table));});
  alertsBox.addEventListener('click',event=>{
    const deliver=event.target.closest('[data-ready-delivered]');
    if(deliver){markOrderDelivered(deliver.dataset.readyDelivered,deliver);return;}
    const readyView=event.target.closest('[data-ready-view]');
    if(readyView){const id=readyView.dataset.readyView,index=pendingReadyAlerts.findIndex(order=>order.id===id);if(index>=0)pendingReadyAlerts.splice(index,1);renderAlerts();showTable(Number(readyView.dataset.table),{clearNewAlerts:false});return;}
    const button=event.target.closest('[data-alert-order]');if(button)showTable(Number(button.dataset.table));
  });
  ordersBox.addEventListener('click',event=>{const button=event.target.closest('[data-mark-delivered]');if(button)markOrderDelivered(button.dataset.markDelivered,button);});
  soundToggle.addEventListener('click',()=>{soundEnabled=!soundEnabled;try{localStorage.setItem(soundKey,String(soundEnabled));}catch(e){}syncSoundToggle();if(soundEnabled)playNewOrderSignal();});
  document.querySelector('#closeTablePanel').addEventListener('click',()=>panel.classList.add('hidden'));
  menu.addEventListener('click',e=>{const button=e.target.closest('[data-quick]');if(button){cart[button.dataset.quick]=(cart[button.dataset.quick]||0)+1;renderQuickMenu();}});
  document.querySelector('#sendWaiterOrder').addEventListener('click',async(event)=>{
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
    creatingOwnOrder=true;
    let result;
    const button=event.currentTarget;button.disabled=true;
    try{result=await S.addOrder({table:active,items,notes:document.querySelector('#waiterNotes').value.trim(),total});}
    catch(error){result={error:error?.message||'Não foi possível enviar o pedido.'};}
    finally{creatingOwnOrder=false;button.disabled=false;}
    if(result?.error){document.querySelector('#waiterFeedback').textContent=result.error;showToast(result.error);return;}
    if(result?.id)seenOrderIds.add(result.id);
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
  S.onChange(()=>{
    const orders=S.getOrders();
    orders.forEach(order=>{
      if(!seenOrderIds.has(order.id)){
        seenOrderIds.add(order.id);
        if(!creatingOwnOrder&&order.status!=='Cancelado'&&!order.closedAt)notifyNewOrder(order);
      }
      if(order.status==='Pronto'&&!order.closedAt&&!seenReadyOrderIds.has(order.id)){
        seenReadyOrderIds.add(order.id);notifyReadyOrder(order);
      }
    });
    const currentById=new Map(orders.map(order=>[order.id,order]));
    for(let i=pendingReadyAlerts.length-1;i>=0;i--){const current=currentById.get(pendingReadyAlerts[i].id);if(!current||current.status!=='Pronto'||current.closedAt)pendingReadyAlerts.splice(i,1);else pendingReadyAlerts[i]=current;}
    renderAlerts();
    renderTables();renderQuickMenu();if(active!==null)renderOrders();else renderSlider();
  });
  syncSoundToggle();renderTables();renderOrders();renderSlider();renderAlerts();
})();
