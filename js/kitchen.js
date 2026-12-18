(function(){
  const S=JantinhaStore,J=Jantinha,board=document.querySelector('#kdsBoard'),filters=document.querySelector('#sectorFilters');
  const filterOptions=['Todos','Churrasqueira','Cozinha','Bebidas'],filterKey='jantinha:kitchen:sector';
  const soundKey='jantinha:kitchen:sound',notificationKey='jantinha:kitchen:notifications',wakeKey='jantinha:kitchen:wake';
  const seen=new Set(),highlightedOrderIds=new Set(),notifications=window.JantinhaNotifications;
  const pageStartedAt=performance.timeOrigin||performance.timing?.navigationStart||Date.now();
  const startupEvents=S.getStartupOrderEvents?.()||[],startupInsertedIds=new Set(startupEvents.filter(event=>event.createdByInsert&&!event.deleted).map(event=>String(event.id)));
  let sector='Todos',soundEnabled=false,notificationsEnabled=false,audio=null,noticeTimer=null;
  try{const saved=localStorage.getItem(filterKey);if(filterOptions.includes(saved))sector=saved;}catch(error){}
  try{soundEnabled=localStorage.getItem(soundKey)==='true';notificationsEnabled=localStorage.getItem(notificationKey)==='true';}catch(error){}
  const soundToggle=document.querySelector('#soundToggle'),soundHint=document.querySelector('#soundHint'),alertTest=document.querySelector('#testKitchenAlert'),wakeToggle=document.querySelector('#kitchenWakeLock');
  function orderKey(order){return String(order?.id??'');}
  function hydrateSeen(){seen.clear();S.getOrders().forEach(order=>{const created=Date.parse(order.createdAt),recent=Number.isFinite(created)&&created>=pageStartedAt-2500;if(!startupInsertedIds.has(orderKey(order))&&!recent)seen.add(orderKey(order));});}
  hydrateSeen();
  function normalized(value){return String(value??'').trim().toLocaleLowerCase('pt-BR').normalize('NFD').replace(/[\u0300-\u036f]/g,'');}
  function resolveSector(item,menuById){
    let value=String(item?.sector??'').trim();
    if(!value&&item?.id)value=String(menuById.get(item.id)?.sector??'').trim();
    if(!value)return '__unclassified__';
    const key=normalized(value);
    if(key.includes('churras')||key.includes('cozinha')||key.includes('jantinha')||key.includes('espet')||key.includes('brasa')||key.includes('bebida')||key.includes('refri')||key==='bar'||key==='copa')return value;
    return '__unclassified__';
  }
  function sectorLabel(value){
    const key=normalized(value);
    if(key.includes('churras')&&key.includes('cozinha'))return 'Churrasqueira/Cozinha';
    if(key.includes('churras')||key.includes('espet')||key.includes('brasa'))return 'Churrasqueira';
    if(key.includes('cozinha')||key.includes('jantinha'))return 'Cozinha';
    if(key.includes('bebida')||key.includes('refri')||key==='bar'||key==='copa')return 'Bebidas';
    if(!value||key==='__unclassified__')return 'Setor não informado';
    return String(value||'Churrasqueira/Cozinha').trim();
  }
  function matchesSector(item,target,menuById){
    if(target==='Todos')return true;
    const key=normalized(resolveSector(item,menuById));
    if(key==='__unclassified__')return true;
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
  function setSoundHint(text){if(soundHint)soundHint.textContent=text;}
  function unlockEvents(){return ['pointerdown','touchstart','click'];}
  async function unlockAudio(){
    if(!soundEnabled)return false;
    try{const AudioContextClass=window.AudioContext||window.webkitAudioContext;if(!AudioContextClass)return false;audio??=new AudioContextClass();if(audio.state==='suspended')await audio.resume();if(audio.state==='running'){unlockEvents().forEach(type=>document.removeEventListener(type,handleAudioUnlock,true));showPermissionHint(notificationsEnabled&&'Notification'in window?Notification.permission:'default');return true;}}
    catch(error){}
    return false;
  }
  function handleAudioUnlock(){unlockAudio();}
  function registerAudioUnlock(){if(!soundEnabled)return;unlockEvents().forEach(type=>document.addEventListener(type,handleAudioUnlock,{once:true,capture:true,passive:true}));}
  function syncSoundToggle(){soundToggle.textContent=soundEnabled?'🔔 Som ativado':'Ativar som e notificações';soundToggle.classList.toggle('button-primary',soundEnabled);soundToggle.setAttribute('aria-pressed',String(soundEnabled));}
  function showPermissionHint(permission){
    if(permission==='denied')setSoundHint('Som ativo. Notificações bloqueadas nas configurações do navegador/app.');
    else if(permission==='unsupported')setSoundHint('Som ativo. Este navegador não oferece notificações nativas.');
    else if(permission==='default'&&soundEnabled&&notificationsEnabled)setSoundHint('Som ativo. Permita notificações para receber avisos do sistema.');
    else if(soundEnabled&&(!audio||audio.state!=='running'))setSoundHint('Som ativado — toque na tela para liberar o áudio.');
    else setSoundHint(soundEnabled?'O som e as notificações estão ativos para o setor selecionado.':'Ative os alertas para ouvir e receber notificações de pedidos.');
  }
  function beep(force=false){
    if(!soundEnabled&&!force)return;
    if(!audio||audio.state!=='running')showPermissionHint(notificationsEnabled&&'Notification'in window?Notification.permission:'default');
    try{if(audio?.state==='running'){const now=audio.currentTime;[0,.23,.46].forEach((delay,i)=>{const osc=audio.createOscillator(),gain=audio.createGain();osc.type='sine';osc.frequency.value=[880,1046,1318][i];gain.gain.setValueAtTime(.0001,now+delay);gain.gain.exponentialRampToValueAtTime(.22,now+delay+.02);gain.gain.exponentialRampToValueAtTime(.0001,now+delay+.18);osc.connect(gain);gain.connect(audio.destination);osc.start(now+delay);osc.stop(now+delay+.2);});}}catch(error){}
    try{if(typeof navigator.vibrate==='function')navigator.vibrate([200,100,200]);}catch(error){}
  }
  function orderSummary(order){const items=(order.items||[]).map(item=>`${item.qty}× ${item.name||'Item'}`);return items.length>2?`${items.slice(0,2).join(', ')} +${items.length-2} itens`:items.join(', ')||'Itens do pedido';}
  function notifyNativeOrder(order){notifications?.show({enabledKey:notificationKey,title:`Novo pedido — Mesa ${order.table}`,body:orderSummary(order),tag:`order-new-kitchen-${orderKey(order)}`,url:'./cozinha.html'});}
  function updateWakeButton(state){wakeToggle.textContent=`Manter tela acesa: ${!state.available||state.failed?'Indisponível':state.enabled?'Ligado':'Desligado'}`;wakeToggle.classList.toggle('button-primary',state.enabled&&!state.failed);if(state.failed)setSoundHint('A opção de tela ativa não está disponível neste aparelho.');}
  const wakeLock=notifications?.createWakeLock(wakeKey,updateWakeButton);
  if(soundEnabled)registerAudioUnlock();
  syncSoundToggle();
  showPermissionHint(notificationsEnabled&&'Notification'in window?Notification.permission:'default');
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
    notifications?.updateSectorFilter?.(sector);
    const notice=document.querySelector('#kdsNewOrderNotice');if(notice)notice.hidden=true;
    render();
  });
  soundToggle.addEventListener('click',async()=>{
    soundEnabled=!soundEnabled;notificationsEnabled=soundEnabled;
    try{localStorage.setItem(soundKey,String(soundEnabled));localStorage.setItem(notificationKey,String(notificationsEnabled));}catch(error){}
    notifications?.setNotificationsEnabled(notificationKey,notificationsEnabled);syncSoundToggle();
    if(!soundEnabled){const removed=await notifications?.disablePush?.('kitchen');setSoundHint(removed?.ok===false?`Alertas desligados; não foi possível remover a inscrição: ${removed.reason}`:'Alertas sonoros e notificações desativados.');return;}
    const permissionPromise=notifications?.enableNotifications(notificationKey,'kitchen',sector);
    registerAudioUnlock();const unlocked=await unlockAudio();if(unlocked)beep();
    const result=await permissionPromise;showPermissionHint(result?.permission||'unsupported');
    if(result?.permission==='granted'&&result.push?.ok)setSoundHint('Alertas ativos e inscrição Web Push sincronizada para o setor selecionado.');
    else if(result?.permission==='granted'&&result.push?.reason&&result.push.reason!=='not-authenticated')setSoundHint(`Som ativo. Não foi possível ativar o Web Push: ${result.push.reason}`);
  });
  alertTest.addEventListener('click',async()=>{
    soundEnabled=true;notificationsEnabled=true;
    try{localStorage.setItem(soundKey,'true');localStorage.setItem(notificationKey,'true');}catch(error){}
    const permissionPromise=notifications?.enableNotifications(notificationKey,'kitchen',sector);syncSoundToggle();registerAudioUnlock();await unlockAudio();beep(true);
    const result=await permissionPromise,push=await notifications?.testPush?.('kitchen');
    if(push?.ok&&Number(push.sent)>0)setSoundHint(`Push enviado ao servidor (${push.sent} sucesso, ${push.failed||0} falhas) — bloqueie a tela ou aguarde 2s.`);
    else{
      await notifications?.show({enabledKey:notificationKey,title:'Teste de alertas — Cozinha',body:'Som, vibração e notificação local estão prontos.',tag:`kitchen-test-${Date.now()}`,url:'./cozinha.html'});
      if(push?.attempted)setSoundHint(`Push Web falhou: ${push.reason||push.error||'nenhum envio confirmado'}. Alerta local testado.`);
      else setSoundHint('Alerta local testado. Web Push remoto indisponível neste modo ou sem inscrição.');
    }
    if(result?.permission==='default'||result?.permission==='denied'||result?.permission==='unsupported')showPermissionHint(result.permission);
  });
  wakeToggle.addEventListener('click',()=>wakeLock?.set(!wakeLock.enabled));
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
      const key=orderKey(order);if(!key||seen.has(key))return;
      seen.add(key);
      if(order.status==='Novo'&&!order.closedAt&&(sector==='Todos'||(order.items||[]).some(item=>matchesSector(item,sector,menuById)))){
        highlightedOrderIds.add(order.id);beep();showNewOrderNotice(order);notifyNativeOrder(order);
        setTimeout(()=>{highlightedOrderIds.delete(order.id);render();},5000);
      }
    });
    render();
  }
  S.onChange(checkNew);checkNew();S.clearStartupOrderEvents?.();
  notifications?.updateSectorFilter?.(sector);
  setInterval(()=>{document.querySelectorAll('[data-timer]').forEach(element=>{const order=S.getOrders().find(item=>item.id===element.dataset.timer);if(order){element.textContent=J.timeAgo(order.createdAt);element.closest('.ticket').classList.toggle('late',(Date.now()-new Date(order.createdAt).getTime())/60000>15);}});},10000);
  render();
})();

