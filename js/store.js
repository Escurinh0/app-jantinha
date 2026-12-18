(function(){
  const PREFIX='jantinha:v1:', CHANNEL='jantinha:v1';
  const seedMenu=[
    ['Jantinha de carne','Arroz, feijão tropeiro, mandioca, vinagrete e bife na brasa.',29.90,'Churrasqueira/Cozinha'],['Jantinha de frango','Arroz, feijão tropeiro, mandioca, vinagrete e filé de frango.',27.90,'Churrasqueira/Cozinha'],['Jantinha de linguiça','Arroz, feijão tropeiro, mandioca, vinagrete e linguiça artesanal.',26.90,'Churrasqueira/Cozinha'],['Jantinha mista','Bife, frango e linguiça com acompanhamentos da casa.',34.90,'Churrasqueira/Cozinha'],['Jantinha vegetariana','Arroz, feijão, mandioca, legumes grelhados e vinagrete.',24.90,'Churrasqueira/Cozinha'],
    ['Espetinho de carne','Corte bovino macio, temperado da casa.',10.00,'Churrasqueira/Cozinha'],['Espetinho de frango','Cubos de frango marinados e grelhados.',8.00,'Churrasqueira/Cozinha'],['Espetinho de coração','Coração de frango na brasa.',9.00,'Churrasqueira/Cozinha'],['Espetinho de queijo coalho','Queijo douradinho com melado à parte.',10.00,'Churrasqueira/Cozinha'],['Espetinho de linguiça','Linguiça artesanal, assada na brasa.',8.00,'Churrasqueira/Cozinha'],['Espetinho misto','Carne, frango e linguiça.',12.00,'Churrasqueira/Cozinha'],
    ['Mandioca na manteiga','Porção individual, macia por dentro e dourada por fora.',12.00,'Churrasqueira/Cozinha'],['Fritas da casa','Batatas crocantes com páprica.',18.00,'Churrasqueira/Cozinha'],['Porção de vinagrete','Vinagrete fresco feito diariamente.',6.00,'Churrasqueira/Cozinha'],['Farofa crocante','Farofa da casa com alho e manteiga.',5.00,'Churrasqueira/Cozinha'],
    ['Água mineral','Com ou sem gás — informe na observação.',4.00,'Bebidas'],['Refrigerante lata','350 ml. Consulte sabores disponíveis.',6.00,'Bebidas'],['Suco natural','Copo 400 ml. Consulte os sabores do dia.',9.00,'Bebidas'],['Cerveja long neck','Consulte opções disponíveis.',10.00,'Bebidas'],['Limonada da casa','Limão espremido na hora.',8.00,'Bebidas']
  ].map((v,i)=>({id:'item-'+(i+1),name:v[0],description:v[1],price:v[2],sector:v[3],category:i<5?'Jantinhas':i<11?'Espetinhos':i<15?'Porções':'Bebidas',soldOut:false,trackStock:false,stockQty:null,dailyStock:null,lowStockAlert:5}));
  const defaults={settings:{name:'Jantinha do Quintal',tables:20,pin:'1234',logo:'assets/logo.jpg',openTime:'18:00',dayCutoffTime:'08:00',autoCloseDay:true},menu:seedMenu,orders:[],dailyClosings:[]};
  function read(key,fallback){try{const v=localStorage.getItem(PREFIX+key);return v?JSON.parse(v):fallback}catch(e){return fallback}}
  function write(key,value){localStorage.setItem(PREFIX+key,JSON.stringify(value));publish({key,value,at:Date.now(),source:clientId});emit()}
  const clientId=(crypto.randomUUID?crypto.randomUUID():Math.random().toString(36).slice(2));
  let channel=null;try{if('BroadcastChannel'in window)channel=new BroadcastChannel(CHANNEL)}catch(e){}
  function publish(message){if(channel)channel.postMessage(message)}
  function init(){Object.keys(defaults).forEach(key=>{if(localStorage.getItem(PREFIX+key)===null)localStorage.setItem(PREFIX+key,JSON.stringify(defaults[key]))})}
  init();
  function emit(){window.dispatchEvent(new CustomEvent('jantinha:change'))}
  if(channel)channel.addEventListener('message',e=>{if(e.data&&e.data.source!==clientId){emit()}});
  window.addEventListener('storage',e=>{if(e.key&&e.key.startsWith(PREFIX))emit()});
  function businessDate(isoString,cutoffTime){
    const date=new Date(isoString);
    if(Number.isNaN(date.getTime()))return null;
    const match=/^(\d{2}):(\d{2})$/.exec(String(cutoffTime||'08:00'));
    const hour=match?Number(match[1]):8,minute=match?Number(match[2]):0;
    const cutoffMinutes=hour<=23&&minute<=59?hour*60+minute:480;
    if(date.getHours()*60+date.getMinutes()<cutoffMinutes)date.setDate(date.getDate()-1);
    return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  }
  const paymentMethods=['Pix','Dinheiro','Cartão de Crédito','Cartão de Débito'];
  const Store={
    onChange(fn){window.addEventListener('jantinha:change',fn);return()=>window.removeEventListener('jantinha:change',fn)},
    getSettings(){return {...defaults.settings,...read('settings',defaults.settings)}},saveSettings(value){write('settings',{...this.getSettings(),...value})},
    getMenu(){return read('menu',seedMenu).map(item=>({trackStock:false,stockQty:null,dailyStock:null,lowStockAlert:5,...item}))},saveMenu(items){write('menu',items.map(item=>{const next={trackStock:false,stockQty:null,dailyStock:null,lowStockAlert:5,...item};if(next.trackStock&&Number.isInteger(next.stockQty)&&next.stockQty<=0)next.soldOut=true;return next}))},
    getOrders(){return read('orders',[])},saveOrders(items){write('orders',items)},
    getBusinessDate(isoString,cutoffTime){return businessDate(isoString,cutoffTime===undefined?this.getSettings().dayCutoffTime:cutoffTime)},
    getCurrentBusinessDate(){return this.getBusinessDate(new Date().toISOString(),this.getSettings().dayCutoffTime)},
    getDaySummary(targetDate){
      const settings=this.getSettings(),date=targetDate||this.getCurrentBusinessDate();
      const dayOrders=this.getOrders().filter(order=>this.getBusinessDate(order.createdAt,settings.dayCutoffTime)===date);
      const valid=dayOrders.filter(order=>order.status!=='Cancelado'),canceled=dayOrders.filter(order=>order.status==='Cancelado');
      const closed=valid.filter(order=>Boolean(order.closedAt)),open=valid.filter(order=>!order.closedAt);
      const sessions=new Set(closed.map(order=>`${order.table}|${order.closedAt}`));
      const distinctTables=new Set(closed.map(order=>String(order.table)));
      const byPaymentMethod={'Pix':0,'Dinheiro':0,'Cartão de Crédito':0,'Cartão de Débito':0,'Não informado':0};
      const sold=new Map();
      let totalRevenue=0;
      valid.forEach(order=>{
        const amount=Number(order.total)||0;totalRevenue+=amount;
        const method=paymentMethods.includes(order.paymentMethod)?order.paymentMethod:'Não informado';byPaymentMethod[method]+=amount;
        (order.items||[]).forEach(item=>{
          const id=item.id||`name:${item.name||'Item'}`,qty=Number(item.qty)||0;
          const current=sold.get(id)||{id:item.id||null,name:item.name||'Item',qty:0,revenue:0};
          current.qty+=qty;current.revenue+=(Number(item.price)||0)*qty;sold.set(id,current);
        });
      });
      const itemsSold=[...sold.values()].sort((a,b)=>b.qty-a.qty||a.name.localeCompare(b.name,'pt-BR'));
      const soldById=new Map(itemsSold.filter(item=>item.id!==null).map(item=>[item.id,item.qty]));
      const stockSnapshot=this.getMenu().filter(item=>item.trackStock===true).map(item=>{
        const remainingQty=Number.isInteger(item.stockQty)?item.stockQty:null,dailyStock=Number.isInteger(item.dailyStock)?item.dailyStock:null;
        return {id:item.id,name:item.name,soldQty:soldById.get(item.id)||0,remainingQty,dailyStock,suggestedRestock:Math.max(0,(dailyStock||0)-(remainingQty||0))};
      });
      return {businessDate:date,orderCount:valid.length,canceledCount:canceled.length,closedOrdersCount:closed.length,openOrdersPending:open.length,tablesServed:sessions.size,distinctTables:distinctTables.size,totalRevenue,byPaymentMethod,itemsSold,stockSnapshot};
    },
    getDailyClosings(){return read('dailyClosings',[]).slice().sort((a,b)=>b.businessDate.localeCompare(a.businessDate))},
    closeBusinessDay(businessDateValue,closedBy='manual'){
      const existing=this.getDailyClosings().find(item=>item.businessDate===businessDateValue);if(existing)return existing;
      const summary=this.getDaySummary(businessDateValue),closing={...summary,closedAt:new Date().toISOString(),closedBy:closedBy==='auto'?'auto':'manual'};
      write('dailyClosings',[...read('dailyClosings',[]),closing]);return closing;
    },
    ensureAutoCloseDay(){
      if(this.getSettings().autoCloseDay!==true)return [];
      const current=this.getCurrentBusinessDate(),closedDates=new Set(this.getDailyClosings().map(item=>item.businessDate));
      const pendingDates=[...new Set(this.getOrders().map(order=>this.getBusinessDate(order.createdAt)).filter(date=>date&&date<current&&!closedDates.has(date)))].sort();
      return pendingDates.map(date=>this.closeBusinessDay(date,'auto'));
    },
    restockItemToDailyTarget(itemId){
      const items=this.getMenu(),item=items.find(entry=>entry.id===itemId);
      if(!item||item.trackStock!==true||!Number.isInteger(item.dailyStock)||item.dailyStock<=0)return {error:'Este item não tem meta diária de estoque configurada.'};
      item.stockQty=item.dailyStock;item.soldOut=false;this.saveMenu(items);return item;
    },
    restockAllToDailyTarget(){
      const items=this.getMenu();let count=0;
      items.forEach(item=>{if(item.trackStock===true&&Number.isInteger(item.dailyStock)&&item.dailyStock>0){item.stockQty=item.dailyStock;item.soldOut=false;count++;}});
      if(count)this.saveMenu(items);return count;
    },
    cancelOrder(id){
      const orders=this.getOrders(),order=orders.find(item=>item.id===id);
      if(!order)return {error:'Pedido não encontrado.'};
      if(order.status==='Cancelado')return order;
      const quantities=new Map();(order.items||[]).forEach(item=>quantities.set(item.id,(quantities.get(item.id)||0)+(Number(item.qty)||0)));
      const menu=this.getMenu();menu.forEach(item=>{if(item.trackStock===true&&quantities.has(item.id)){item.stockQty=(Number(item.stockQty)||0)+quantities.get(item.id);if(item.stockQty>0)item.soldOut=false;}});
      order.status='Cancelado';order.updatedAt=new Date().toISOString();this.saveMenu(menu);this.saveOrders(orders);return order;
    },
    addOrder(order){
      const items=this.getMenu(),byId=new Map(items.map(item=>[item.id,item])),requested=new Map();
      for(const line of (order.items||[])){
        const qty=Number(line.qty),item=byId.get(line.id);
        if(!item)return {error:`O item “${line.name||'selecionado'}” não está mais disponível.`};
        if(!Number.isSafeInteger(qty)||qty<=0)return {error:`Quantidade inválida para ${item.name}.`};
        requested.set(item.id,(requested.get(item.id)||0)+qty);
      }
      for(const [id,qty] of requested){
        const item=byId.get(id);if(item.trackStock!==true)continue;
        const remaining=Number.isInteger(item.stockQty)?item.stockQty:0;
        if(item.soldOut||remaining<qty)return {error:item.soldOut||remaining===0?`${item.name} está esgotado (restam ${remaining}).`:`Estoque insuficiente para ${item.name} (restam ${remaining}).`};
      }
      let stockChanged=false;
      for(const [id,qty] of requested){const item=byId.get(id);if(item.trackStock===true){item.stockQty-=qty;if(item.stockQty===0)item.soldOut=true;stockChanged=true;}}
      if(stockChanged)this.saveMenu(items);
      const orders=this.getOrders(),next={id:crypto.randomUUID?crypto.randomUUID():'order-'+Date.now()+'-'+Math.random().toString(36).slice(2,7),createdAt:new Date().toISOString(),status:'Novo',...order};
      orders.push(next);this.saveOrders(orders);return next;
    },
    updateOrder(id,changes){const orders=this.getOrders().map(o=>o.id===id?{...o,...changes,updatedAt:new Date().toISOString()}:o);this.saveOrders(orders)},
    formatMoney(value){return new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(value)||0)},
    categories:['Jantinhas','Espetinhos','Porções','Bebidas']
  };
  window.JantinhaStore=Store;
  Store.ensureAutoCloseDay();
})();
