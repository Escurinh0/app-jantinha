(function(){
  const S=JantinhaStore,J=Jantinha;
  const tablePicker=document.querySelector('#tablePicker');
  const tableIndicator=document.querySelector('#tableIndicator');
  const cats=document.querySelector('#categories');
  const grid=document.querySelector('#menuGrid');
  const cartItems=document.querySelector('#cartItems');
  const cartTotal=document.querySelector('#cartTotal');
  const cartCount=document.querySelector('#cartCount');
  const notes=document.querySelector('#notes');
  const feedback=document.querySelector('#orderFeedback');
  let category='Jantinhas',cart={};
  const thumbnails={jantinha:'./assets/plate-jantinha.svg',espetinho:'./assets/plate-espetinho.svg',bebida:'./assets/plate-bebida.svg'};
  const neutralIcon='<svg viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="15" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="24" cy="24" r="10" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M8 10v12m-3-12v8q0 4 3 4t3-4v-8m28 0v27m0-27q-5 5-5 13h5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
  function thumbnail(item){
    let kind=null;
    try{kind=window.JantinhaPlate3D?.classifyMenuItem(item)||null;}catch(error){}
    const src=thumbnails[kind];
    return '<span class="menu-thumbnail" aria-hidden="true">'+(src?'<img src="'+src+'" alt="" width="56" height="56">':neutralIcon)+'</span>';
  }
  function syncPlate(){
    try{if(window.JantinhaPlate3D)window.JantinhaPlate3D.updateFromCart(Object.values(cart));}catch(error){}
  }

  function getMesaFromUrl(){
    const raw=new URLSearchParams(location.search).get('mesa');
    if(raw===null||!/^\d+$/.test(raw))return null;
    const mesa=Number(raw),tables=Number(S.getSettings().tables);
    return Number.isSafeInteger(mesa)&&mesa>=1&&mesa<=tables?mesa:null;
  }
  function renderTableIndicator(){
    const mesa=getMesaFromUrl();
    if(mesa===null){
      tablePicker.hidden=true;
      tableIndicator.className='muted';
      tableIndicator.textContent='';
      return;
    }
    tablePicker.hidden=false;
    tableIndicator.className='status-pill';
    tableIndicator.textContent=`Mesa ${mesa}`;
  }
  function cartAvailabilityIssue(){
    const menuById=new Map(S.getMenu().map(item=>[item.id,item]));
    const unavailable=Object.keys(cart).find(id=>!menuById.has(id));
    if(unavailable)return 'Um item do seu carrinho não está mais disponível. Revise o pedido antes de enviar.';
    const soldOut=Object.keys(cart).find(id=>menuById.get(id).soldOut||(menuById.get(id).trackStock&&(!Number.isInteger(menuById.get(id).stockQty)||menuById.get(id).stockQty<=0)));
    if(soldOut)return `“${menuById.get(soldOut).name}” ficou esgotado. Remova esse item antes de enviar o pedido.`;
    const overLimit=Object.keys(cart).find(id=>menuById.get(id).trackStock&&cart[id].qty>menuById.get(id).stockQty);
    if(overLimit)return `Estoque insuficiente para ${menuById.get(overLimit).name} (restam ${menuById.get(overLimit).stockQty}).`;
    return '';
  }
  function renderCategories(){
    cats.innerHTML=S.categories.map(c=>`<button type="button" class="${category===c?'active':''}" data-category="${J.escape(c)}">${J.escape(c)}</button>`).join('');
  }
  function renderMenu(){
    const items=S.getMenu().filter(i=>i.category===category);
    grid.innerHTML=items.length?items.map(i=>{
      const controlled=i.trackStock===true,remaining=Number.isInteger(i.stockQty)?i.stockQty:0;
      const soldOut=i.soldOut||(controlled&&remaining<=0),atLimit=controlled&&(cart[i.id]?.qty||0)>=remaining;
      const stockNote=controlled&&!soldOut&&remaining<=Number(i.lowStockAlert??5)?`<small class="stock-badge">Restam ${remaining}</small>`:'';
      return `<article class="menu-item">${thumbnail(i)}<div class="menu-item-details"><div class="menu-title"><h3>${J.escape(i.name)} ${soldOut?'<span class="sold-out">• esgotado</span>':''}</h3>${stockNote}<span class="price">${J.money(i.price)}</span></div>${i.description?`<p>${J.escape(i.description)}</p>`:''} </div><button class="button ${soldOut||atLimit?'button-quiet':'button-secondary'}" data-add="${J.escape(i.id)}" ${soldOut||atLimit?'disabled':''}>${soldOut?'Esgotado':atLimit?'Limite no carrinho':'+ Adicionar'}</button></article>`;
    }).join(''):'<p class="muted">Ainda não há itens nesta categoria.</p>';
  }
  function renderCart(){
    const lines=Object.values(cart);
    cartCount.textContent=lines.reduce((sum,line)=>sum+line.qty,0);
    if(!lines.length)cartItems.innerHTML='<p class="muted">Adicione algo gostoso para começar.</p>';
    else cartItems.innerHTML=lines.map(line=>`<div class="cart-line"><span>${J.escape(line.item.name)}<br><small class="muted">${J.money(line.item.price)}</small></span><span class="qty-control"><button data-qty="${J.escape(line.item.id)}" data-delta="-1" aria-label="Remover um">−</button><b>${line.qty}</b><button data-qty="${J.escape(line.item.id)}" data-delta="1" aria-label="Adicionar um">+</button></span><strong>${J.money(line.item.price*line.qty)}</strong></div>`).join('');
    cartTotal.textContent=J.money(lines.reduce((sum,line)=>sum+line.item.price*line.qty,0));
    document.querySelector('#sendOrder').disabled=!lines.length;
    syncPlate();
  }

  cats.addEventListener('click',event=>{
    const button=event.target.closest('[data-category]');
    if(button){
      category=button.dataset.category;
      for(const tab of cats.children)tab.classList.toggle('active',tab===button);
      button.scrollIntoView({block:'nearest',inline:'nearest'});
      renderMenu();
    }
  });
  grid.addEventListener('click',event=>{
    const button=event.target.closest('[data-add]');
    if(!button)return;
    const item=S.getMenu().find(entry=>entry.id===button.dataset.add);
    if(item&&!item.soldOut){
      const remaining=Number.isInteger(item.stockQty)?item.stockQty:0;
      if(item.trackStock===true&&(remaining<=0||(cart[item.id]?.qty||0)>=remaining)){feedback.textContent=`Estoque insuficiente para ${item.name} (restam ${remaining}).`;return;}
      cart[item.id]??={item,qty:0};cart[item.id].item=item;cart[item.id].qty++;renderCart();renderMenu();feedback.textContent='';
    }
  });
  cartItems.addEventListener('click',event=>{
    const button=event.target.closest('[data-qty]');
    if(!button)return;
    const line=cart[button.dataset.qty];
    if(!line)return;
    line.qty+=Number(button.dataset.delta);
    if(line.qty<=0)delete cart[button.dataset.qty];
    renderCart();
    renderMenu();
    if(!cartAvailabilityIssue())feedback.textContent='';
  });
  document.querySelector('#clearCart').addEventListener('click',()=>{cart={};renderCart();renderMenu();feedback.textContent='';});
  document.querySelector('#noteChips').addEventListener('click',event=>{const chip=event.target.closest('.chip');if(chip)chip.classList.toggle('selected');});
  document.querySelector('#sendOrder').addEventListener('click',async()=>{
    const table=getMesaFromUrl();
    if(table===null){feedback.textContent='Mesa não identificada. Abra pelo QR Code da mesa para enviar.';return;}
    const lines=Object.values(cart);
    if(!lines.length)return;
    const currentMenu=new Map(S.getMenu().map(item=>[item.id,item]));
    const unavailable=lines.find(line=>!currentMenu.has(line.item.id));
    if(unavailable){feedback.textContent='Um item do seu carrinho não está mais disponível. Revise o pedido antes de enviar.';return;}
    const soldOut=lines.find(line=>{
      const item=currentMenu.get(line.item.id);
      return item.soldOut||(item.trackStock===true&&(!Number.isInteger(item.stockQty)||item.stockQty<=0||line.qty>item.stockQty));
    });
    if(soldOut){feedback.textContent=cartAvailabilityIssue()||`“${currentMenu.get(soldOut.item.id).name}” está esgotado. Remova esse item antes de enviar o pedido.`;return;}
    const currentLines=lines.map(line=>({line,item:currentMenu.get(line.item.id)}));
    currentLines.forEach(({line,item})=>{line.item=item;});
    const items=currentLines.map(({line,item})=>({id:item.id,name:item.name,qty:line.qty,price:item.price,sector:item.sector}));
    const total=items.reduce((sum,item)=>sum+item.price*item.qty,0);
    const chipNotes=[...document.querySelectorAll('.chip.selected')].map(chip=>chip.textContent);
    const sendButton=document.querySelector('#sendOrder');sendButton.disabled=true;
    let result;
    try{result=await S.addOrder({table,items,notes:[...chipNotes,notes.value.trim()].filter(Boolean).join(', '),total});}
    catch(error){feedback.textContent=error?.message||'Não foi possível enviar o pedido. Tente novamente.';return;}
    finally{sendButton.disabled=!Object.keys(cart).length;}
    if(result?.error){feedback.textContent=result.error;return;}
    cart={};notes.value='';document.querySelectorAll('.chip.selected').forEach(chip=>chip.classList.remove('selected'));
    renderCart();renderMenu();feedback.textContent=`Pedido da mesa ${table} enviado à cozinha. Obrigado!`;
    document.querySelector('#cart').scrollIntoView({block:'start'});
  });

  S.onChange(()=>{
    renderMenu();renderTableIndicator();
    const menuById=new Map(S.getMenu().map(item=>[item.id,item]));
    Object.keys(cart).forEach(id=>{if(menuById.has(id))cart[id].item=menuById.get(id);});
    renderCart();renderMenu();
    const issue=cartAvailabilityIssue();
    if(issue)feedback.textContent=issue;
    else if(/esgotado|não está mais disponível|não está mais cadastrada|Estoque insuficiente/.test(feedback.textContent))feedback.textContent='';
  });
  window.addEventListener('jantinha:plate-ready',()=>{renderMenu();syncPlate();});
  renderTableIndicator();renderCategories();renderMenu();renderCart();
})();
