(function(){
  const S=JantinhaStore,J=Jantinha;
  const form=document.querySelector('#itemForm');
  const sectorSelect=document.querySelector('#itemSector'),sectorOptions=['Churrasqueira','Cozinha','Bebidas','Churrasqueira/Cozinha'];
  let settings=S.getSettings();
  const settingFields={
    name:document.querySelector('#placeName'),tables:document.querySelector('#tableCount'),
    openTime:document.querySelector('#openTime'),dayCutoffTime:document.querySelector('#dayCutoffTime'),autoCloseDay:document.querySelector('#autoCloseDay')
  };
  const activeDatePreview=document.querySelector('#activeDatePreview');
  function updateActiveDatePreview(){if(activeDatePreview)activeDatePreview.textContent=`Data ativa agora: ${dateLabel(S.getBusinessDate(new Date(),settingFields.dayCutoffTime.value,settingFields.openTime.value))}`;}

  function populateSettings(){
    settings=S.getSettings();
    settingFields.name.value=settings.name||'';
    settingFields.tables.value=settings.tables;
    settingFields.openTime.value=settings.openTime||'18:00';
    settingFields.dayCutoffTime.value=settings.dayCutoffTime||'08:00';
    settingFields.autoCloseDay.checked=settings.autoCloseDay!==false;
    updateActiveDatePreview();
  }
  populateSettings();
  [settingFields.openTime,settingFields.dayCutoffTime].forEach(input=>['input','change'].forEach(type=>input.addEventListener(type,updateActiveDatePreview)));
  document.querySelector('#settingsForm').addEventListener('submit',async event=>{
    event.preventDefault();
    const currentSettings=S.getSettings();
    const button=event.submitter;button.disabled=true;
    try{
    const result=await S.saveSettings({
      name:settingFields.name.value.trim(),tables:Math.max(1,Math.trunc(Number(settingFields.tables.value))),
      openTime:settingFields.openTime.value||'18:00',dayCutoffTime:settingFields.dayCutoffTime.value||'08:00',autoCloseDay:settingFields.autoCloseDay.checked,logo:currentSettings.logo||'assets/logo.jpg'
    });
    if(result?.error)throw new Error(result.error);
    document.querySelector('#settingsFeedback').textContent='Configurações salvas.';
    renderQrs();renderDayDashboard();
    }catch(error){document.querySelector('#settingsFeedback').textContent=error?.message||'Não foi possível salvar as configurações.';}
    finally{button.disabled=false;}
  });

  function resetForm(){
    [...sectorSelect.options].forEach(option=>{if(!sectorOptions.includes(option.value))option.remove();});
    form.reset();document.querySelector('#itemId').value='';document.querySelector('#itemTrackStock').checked=false;
    document.querySelector('#itemLowStockAlert').value='5';document.querySelector('#stockFields').classList.add('hidden');
    document.querySelector('#itemStockQty').required=false;document.querySelector('#itemFeedback').textContent='';form.classList.add('hidden');
  }
  document.querySelector('#newItem').addEventListener('click',()=>{resetForm();form.classList.remove('hidden');form.scrollIntoView({behavior:'smooth'});});
  document.querySelector('#cancelEdit').addEventListener('click',resetForm);
  document.querySelector('#itemTrackStock').addEventListener('change',event=>{
    document.querySelector('#stockFields').classList.toggle('hidden',!event.target.checked);
    document.querySelector('#itemStockQty').required=event.target.checked;
  });

  function stockDisplay(item){
    if(item.trackStock!==true)return item.soldOut?'<span class="sold-out">Esgotado</span>':'<span class="muted">Estoque não controlado</span>';
    const qty=Number.isInteger(item.stockQty)?item.stockQty:null,meta=Number.isInteger(item.dailyStock)?item.dailyStock:null;
    if(item.soldOut||qty===0)return '<span class="stock-tag stock-empty">Esgotado</span>';
    if(qty===null)return '<span class="stock-tag stock-low">Quantidade não definida</span>';
    const low=qty<=Number(item.lowStockAlert??5);
    return `<span class="stock-tag ${low?'stock-low':''}">Estoque: ${qty} / ${meta===null?'—':meta}${low?' · Estoque baixo':''}</span>`;
  }
  function renderMenu(){
    document.querySelector('#adminMenu').innerHTML=S.getMenu().map(item=>{
      const canRestock=item.trackStock===true&&Number.isInteger(item.dailyStock)&&item.dailyStock>0;
      const toggle=item.trackStock!==true?`<button class="button ${item.soldOut?'button-primary':'button-secondary'}" data-toggle="${J.escape(item.id)}">${item.soldOut?'Repor':'Esgotar'}</button>`:
        (item.stockQty>0?`<button class="button ${item.soldOut?'button-primary':'button-secondary'}" data-toggle="${J.escape(item.id)}">${item.soldOut?'Reativar':'Esgotar'}</button>`:'');
      return `<div class="admin-row"><div><strong>${J.escape(item.name)}</strong><small>${J.escape(item.category)}</small><span class="admin-sector-badge">Setor: ${J.escape(item.sector||'Churrasqueira/Cozinha')}</span>${stockDisplay(item)}</div><strong>${J.money(item.price)}</strong><div class="admin-actions"><button class="button button-quiet" data-edit="${J.escape(item.id)}">Editar</button> ${toggle} ${canRestock?`<button class="button button-secondary" data-restock="${J.escape(item.id)}">Repor meta</button>`:''}</div><button class="button button-quiet" data-delete="${J.escape(item.id)}" aria-label="Excluir ${J.escape(item.name)}">Excluir</button></div>`;
    }).join('');
  }
  function optionalInteger(input,label){
    const raw=input.value.trim();if(!raw)return null;
    const value=Number(raw);if(!Number.isSafeInteger(value)||value<0)throw new Error(`${label} precisa ser um número inteiro igual ou maior que zero.`);
    return value;
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();
    const feedback=document.querySelector('#itemFeedback');
    const items=S.getMenu(),id=document.querySelector('#itemId').value||`item-${Date.now()}`;
    const existing=items.find(entry=>entry.id===id),trackStock=document.querySelector('#itemTrackStock').checked;
    let stockQty=existing?.stockQty??null,dailyStock=existing?.dailyStock??null,lowStockAlert=existing?.lowStockAlert??5;
    try{
      if(trackStock){
        stockQty=optionalInteger(document.querySelector('#itemStockQty'),'Quantidade atual');
        if(stockQty===null)throw new Error('Informe a quantidade atual para ativar o controle de estoque.');
        dailyStock=optionalInteger(document.querySelector('#itemDailyStock'),'Meta diária');
        lowStockAlert=optionalInteger(document.querySelector('#itemLowStockAlert'),'Limite de alerta');
        if(lowStockAlert===null)lowStockAlert=5;
      }
    }catch(error){feedback.textContent=error.message;feedback.style.color='var(--red)';return;}
    const item={
      ...(existing||{}),id,name:document.querySelector('#itemName').value.trim(),category:document.querySelector('#itemCategory').value,
      price:Number(document.querySelector('#itemPrice').value),sector:document.querySelector('#itemSector').value,
      description:document.querySelector('#itemDescription').value.trim(),soldOut:document.querySelector('#itemSoldOut').checked,
      trackStock,stockQty,dailyStock,lowStockAlert
    };
    const at=items.findIndex(entry=>entry.id===id);if(at>=0)items[at]=item;else items.push(item);
    const forcedSoldOut=trackStock&&stockQty===0&&!item.soldOut;
    const submit=event.submitter;submit.disabled=true;
    try{const result=await S.saveMenu(items);if(result?.error)throw new Error(result.error);resetForm();}
    catch(error){feedback.textContent=error?.message||'Não foi possível salvar o item.';feedback.style.color='var(--red)';}
    finally{submit.disabled=false;}
    if(forcedSoldOut){feedback.textContent='Estoque zerado: o item foi mantido como esgotado.';feedback.style.color='var(--red)';}
  });
  function editItem(item){
    document.querySelector('#itemId').value=item.id;document.querySelector('#itemName').value=item.name;
    document.querySelector('#itemCategory').value=item.category;document.querySelector('#itemPrice').value=item.price;
    const sector=item.sector||'Churrasqueira/Cozinha';
    if(!sectorOptions.includes(sector)&&![...sectorSelect.options].some(option=>option.value===sector)){const option=document.createElement('option');option.value=sector;option.textContent=sector;sectorSelect.append(option);}
    sectorSelect.value=sector;document.querySelector('#itemDescription').value=item.description||'';
    document.querySelector('#itemSoldOut').checked=item.soldOut;document.querySelector('#itemTrackStock').checked=item.trackStock===true;
    document.querySelector('#itemStockQty').value=item.stockQty??'';document.querySelector('#itemDailyStock').value=item.dailyStock??'';
    document.querySelector('#itemLowStockAlert').value=item.lowStockAlert??5;
    document.querySelector('#stockFields').classList.toggle('hidden',item.trackStock!==true);
    document.querySelector('#itemStockQty').required=item.trackStock===true;
    document.querySelector('#itemFeedback').textContent='';form.classList.remove('hidden');form.scrollIntoView({behavior:'smooth'});
  }
  document.querySelector('#adminMenu').addEventListener('click',async event=>{
    const button=event.target.closest('[data-edit],[data-toggle],[data-delete],[data-restock]');if(!button)return;
    const id=button.dataset.edit||button.dataset.toggle||button.dataset.delete||button.dataset.restock;
    const items=S.getMenu(),item=items.find(entry=>entry.id===id);if(!item)return;
    if(button.dataset.edit)editItem(item);
    else if(button.dataset.toggle){item.soldOut=!item.soldOut;try{const result=await S.saveMenu(items);if(result?.error)throw new Error(result.error);}catch(error){showDayFeedback(error?.message||'Não foi possível atualizar o item.');}}
    else if(button.dataset.restock){button.disabled=true;try{const result=await S.restockItemToDailyTarget(id);if(result?.error)throw new Error(result.error);showDayFeedback(`${item.name} reposto para a meta de ${item.dailyStock} unidades.`);}catch(error){showDayFeedback(error?.message||'Não foi possível repor o item.');}finally{button.disabled=false;}}
    else if(button.dataset.delete&&confirm(`Excluir “${item.name}” do cardápio?`)){try{const result=await S.saveMenu(items.filter(entry=>entry.id!==id));if(result?.error)throw new Error(result.error);}catch(error){showDayFeedback(error?.message||'Não foi possível excluir o item.');}}
  });

  const knownPayments=['Pix','Dinheiro','Cartão de Crédito','Cartão de Débito'];
  function dateLabel(date){const parts=String(date||'').split('-');return parts.length===3?`${parts[2]}/${parts[1]}/${parts[0]}`:String(date);}
  function showDayFeedback(message){const el=document.querySelector('#dayFeedback');el.textContent=message;el.style.color='var(--green)';}
  function summaryText(summary){
    const mostSold=summary.itemsSold.slice(0,5).map(item=>`• ${item.name}: ${item.qty} un. (${J.money(item.revenue)})`);
    const restock=summary.stockSnapshot.filter(item=>item.suggestedRestock>0).map(item=>`• ${item.name}: preparar ${item.suggestedRestock} un. (sobra ${item.remainingQty??'—'}, meta ${item.dailyStock??'—'})`);
    return [
      `Jantinha do Quintal — fechamento ${dateLabel(summary.businessDate)}`,
      `Pedidos válidos: ${summary.orderCount} | Cancelados: ${summary.canceledCount}`,
      `Contas/mesas atendidas: ${summary.tablesServed} | Mesas distintas: ${summary.distinctTables}`,
      `Faturamento: ${J.money(summary.totalRevenue)}`,
      ...knownPayments.map(method=>`${method}: ${J.money(summary.byPaymentMethod[method])}`),
      `Comandas abertas: ${summary.openOrdersPending}`,
      'Mais vendidos:',...(mostSold.length?mostSold:['• Nenhum item vendido']),
      'Reposição para o próximo dia:',...(restock.length?restock:['• Nenhuma reposição sugerida'])
    ].join('\n');
  }
  async function copyText(text,successMessage){
    try{await navigator.clipboard.writeText(text);showDayFeedback(successMessage);}
    catch(error){showDayFeedback('Não foi possível copiar automaticamente neste navegador.');}
  }
  function renderDayDashboard(){
    const date=S.getCurrentBusinessDate(),summary=S.getDaySummary(date),settings=S.getSettings();
    document.querySelector('#businessDateLabel').textContent=`Turno ${dateLabel(date)} — abertura às ${settings.openTime}, corte às ${settings.dayCutoffTime}`;
    const notice=document.querySelector('#dayOpenNotice');
    notice.classList.toggle('hidden',summary.openOrdersPending===0);
    notice.textContent=summary.openOrdersPending?`Atenção: ${summary.openOrdersPending} pedido(s) ainda sem fechamento. Fechar o dia registra o resumo, mas não encerra essas comandas.`:'';
    document.querySelector('#daySummaryCards').innerHTML=`<article class="summary-card"><span>Pedidos válidos</span><strong>${summary.orderCount}</strong></article><article class="summary-card"><span>Cancelados</span><strong>${summary.canceledCount}</strong></article><article class="summary-card"><span>Contas / mesas atendidas</span><strong>${summary.tablesServed}</strong><small>${summary.distinctTables} mesas distintas</small></article><article class="summary-card summary-revenue"><span>Faturamento total</span><strong>${J.money(summary.totalRevenue)}</strong></article>`;
    document.querySelector('#dayPaymentBreakdown').innerHTML=knownPayments.map(method=>`<div class="payment-stat"><span>${J.escape(method)}</span><strong>${J.money(summary.byPaymentMethod[method])}</strong></div>`).join('');
    document.querySelector('#stockSummaryBody').innerHTML=summary.stockSnapshot.length?summary.stockSnapshot.map(item=>`<tr><td>${J.escape(item.name)}</td><td>${item.soldQty}</td><td>${item.remainingQty??'—'}</td><td>${item.dailyStock??'—'}</td><td class="restock-value">${item.suggestedRestock}</td></tr>`).join(''):'<tr><td colspan="5" class="muted">Nenhum item com controle numérico ativo.</td></tr>';
    const alreadyClosed=S.getDailyClosings().some(closing=>closing.businessDate===date);
    document.querySelector('#dayClosedBadge').classList.toggle('hidden',!alreadyClosed);
    const closeButton=document.querySelector('#closeBusinessDay');closeButton.disabled=alreadyClosed;closeButton.textContent=alreadyClosed?'Dia já fechado':'Fechar dia agora';
  }
  function renderClosingHistory(){
    const closings=S.getDailyClosings(),container=document.querySelector('#dailyClosingHistory');
    document.querySelector('#closingCount').textContent=`${closings.length} fechamento(s)`;
    if(!closings.length){container.innerHTML='<p class="muted">Ainda não há fechamentos registrados.</p>';return;}
    container.innerHTML=closings.map(closing=>{
      const badge=closing.closedBy==='auto'?'Automático':'Manual';
      const sold=closing.itemsSold?.length?closing.itemsSold.map(item=>`<li>${J.escape(item.name)} — ${item.qty} un. · ${J.money(item.revenue)}</li>`).join(''):'<li>Nenhum item vendido.</li>';
      const stock=closing.stockSnapshot?.length?closing.stockSnapshot.map(item=>`<li>${J.escape(item.name)} — vendido ${item.soldQty}, sobra ${item.remainingQty??'—'}, meta ${item.dailyStock??'—'}, preparar ${item.suggestedRestock}</li>`).join(''):'<li>Nenhum item controlado.</li>';
      return `<article class="closing-entry"><div class="closing-entry-head"><div><strong>Turno ${dateLabel(closing.businessDate)}</strong><span class="closing-origin ${closing.closedBy==='auto'?'auto':''}">${badge}</span></div><div class="closing-quick-stats"><span>${closing.orderCount} pedido(s)</span><span>${closing.tablesServed} conta(s) · ${closing.distinctTables} mesa(s)</span><strong>${J.money(closing.totalRevenue)}</strong></div></div><details><summary>Detalhes de vendidos e reposição</summary><div class="closing-details"><h4>Itens vendidos</h4><ul>${sold}</ul><h4>Estoque e sugestão de reposição</h4><ul>${stock}</ul><p>Comandas abertas no fechamento: ${closing.openOrdersPending}</p>${knownPayments.map(method=>`<p>${J.escape(method)}: ${J.money(closing.byPaymentMethod?.[method]||0)}</p>`).join('')}</div></details><button class="button button-quiet" data-copy-closing="${J.escape(closing.businessDate)}">Copiar detalhes</button></article>`;
    }).join('');
  }
  document.querySelector('#closeBusinessDay').addEventListener('click',async(event)=>{
    const date=S.getCurrentBusinessDate(),summary=S.getDaySummary(date);
    if(S.getDailyClosings().some(closing=>closing.businessDate===date)){showDayFeedback('Este dia operacional já foi fechado.');return;}
    const warning=summary.openOrdersPending?`\n\nHá ${summary.openOrdersPending} comanda(s) em aberto. Elas permanecerão abertas; o fechamento apenas registrará o resumo.`:'';
    if(!confirm(`Fechar o dia operacional ${dateLabel(date)} agora?${warning}`))return;
    const button=event.currentTarget;button.disabled=true;
    try{const closing=await S.closeBusinessDay(date,'manual');if(closing?.error)throw new Error(closing.error);showDayFeedback(`Fechamento manual de ${dateLabel(closing.businessDate)} registrado.`);renderDayDashboard();renderClosingHistory();}
    catch(error){showDayFeedback(error?.message||'Não foi possível fechar o dia.');}
    finally{button.disabled=false;}
  });
  document.querySelector('#restockAll').addEventListener('click',async(event)=>{
    if(!confirm('Aplicar as metas diárias de estoque a todos os itens controlados? Isso substituirá as quantidades atuais.'))return;
    const button=event.currentTarget;button.disabled=true;
    try{const count=await S.restockAllToDailyTarget();if(count?.error)throw new Error(count.error);showDayFeedback(`${count} item(ns) reposto(s) para a meta diária.`);renderDayDashboard();}
    catch(error){showDayFeedback(error?.message||'Não foi possível repor o estoque.');}
    finally{button.disabled=false;}
  });
  document.querySelector('#copyDaySummary').addEventListener('click',()=>copyText(summaryText(S.getDaySummary()),'Resumo copiado para compartilhar no WhatsApp.'));
  document.querySelector('#dailyClosingHistory').addEventListener('click',event=>{
    const button=event.target.closest('[data-copy-closing]');if(!button)return;
    const closing=S.getDailyClosings().find(item=>item.businessDate===button.dataset.copyClosing);if(closing)copyText(summaryText(closing),`Detalhes do turno ${dateLabel(closing.businessDate)} copiados.`);
  });

  function renderQrs(){
    const box=document.querySelector('#qrGrid'),base=new URL('index.html',location.href);
    box.innerHTML=Array.from({length:J.settings().tables},(_,i)=>{const number=i+1,url=new URL(base);url.searchParams.set('mesa',number);return `<div class="qr-card"><strong>MESA ${number}</strong><div class="qr-box" data-qr="${number}" data-url="${J.escape(url.href)}"><span class="muted">QR</span></div><small>${J.escape(url.href)}</small></div>`;}).join('');
    box.querySelectorAll('[data-qr]').forEach(element=>{if(window.QRCode){element.innerHTML='';new QRCode(element,{text:element.dataset.url,width:112,height:112,colorDark:'#15130f',colorLight:'#f6f0e5',correctLevel:QRCode.CorrectLevel.M});}});
  }
  document.querySelector('#printQrs').addEventListener('click',()=>window.print());
  S.onChange(()=>{populateSettings();renderMenu();renderDayDashboard();renderClosingHistory();renderQrs();});
  renderMenu();renderDayDashboard();renderClosingHistory();renderQrs();
  setInterval(()=>{S.ensureAutoCloseDay();renderDayDashboard();renderClosingHistory();},60000);
})();
