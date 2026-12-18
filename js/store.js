(function(){
  const PREFIX='jantinha:v1:',CHANNEL='jantinha:v1';
  const seedMenu=[
    ['Jantinha de carne','Arroz, feijão tropeiro, mandioca, vinagrete e bife na brasa.',29.90,'Churrasqueira/Cozinha'],['Jantinha de frango','Arroz, feijão tropeiro, mandioca, vinagrete e filé de frango.',27.90,'Churrasqueira/Cozinha'],['Jantinha de linguiça','Arroz, feijão tropeiro, mandioca, vinagrete e linguiça artesanal.',26.90,'Churrasqueira/Cozinha'],['Jantinha mista','Bife, frango e linguiça com acompanhamentos da casa.',34.90,'Churrasqueira/Cozinha'],['Jantinha vegetariana','Arroz, feijão, mandioca, legumes grelhados e vinagrete.',24.90,'Churrasqueira/Cozinha'],
    ['Espetinho de carne','Corte bovino macio, temperado da casa.',10.00,'Churrasqueira/Cozinha'],['Espetinho de frango','Cubos de frango marinados e grelhados.',8.00,'Churrasqueira/Cozinha'],['Espetinho de coração','Coração de frango na brasa.',9.00,'Churrasqueira/Cozinha'],['Espetinho de queijo coalho','Queijo douradinho com melado à parte.',10.00,'Churrasqueira/Cozinha'],['Espetinho de linguiça','Linguiça artesanal, assada na brasa.',8.00,'Churrasqueira/Cozinha'],['Espetinho misto','Carne, frango e linguiça.',12.00,'Churrasqueira/Cozinha'],
    ['Mandioca na manteiga','Porção individual, macia por dentro e dourada por fora.',12.00,'Churrasqueira/Cozinha'],['Fritas da casa','Batatas crocantes com páprica.',18.00,'Churrasqueira/Cozinha'],['Porção de vinagrete','Vinagrete fresco feito diariamente.',6.00,'Churrasqueira/Cozinha'],['Farofa crocante','Farofa da casa com alho e manteiga.',5.00,'Churrasqueira/Cozinha'],
    ['Água mineral','Com ou sem gás — informe na observação.',4.00,'Bebidas'],['Refrigerante lata','350 ml. Consulte sabores disponíveis.',6.00,'Bebidas'],['Suco natural','Copo 400 ml. Consulte os sabores do dia.',9.00,'Bebidas'],['Cerveja long neck','Consulte opções disponíveis.',10.00,'Bebidas'],['Limonada da casa','Limão espremido na hora.',8.00,'Bebidas']
  ].map((v,i)=>({id:'item-'+(i+1),name:v[0],description:v[1],price:v[2],sector:v[3],category:i<5?'Jantinhas':i<11?'Espetinhos':i<15?'Porções':'Bebidas',soldOut:false,trackStock:false,stockQty:null,dailyStock:null,lowStockAlert:5}));
  const defaults={settings:{name:'Jantinha do Quintal',tables:20,pin:'1234',logo:'assets/logo.jpg',openTime:'18:00',dayCutoffTime:'08:00',autoCloseDay:true},menu:seedMenu,orders:[],dailyClosings:[]};
  const state={settings:{...defaults.settings},menu:seedMenu.map(item=>({...item})),orders:[],dailyClosings:[]};
  const config=window.JantinhaSupabaseConfig;
  let mode='local',client=null,activeRole=null,remoteChannel=null;
  let captureStartupOrderEvents=true;
  const startupOrderEvents=new Map();
  const clientId=(crypto.randomUUID?crypto.randomUUID():Math.random().toString(36).slice(2));
  let localChannel=null;

  function read(key,fallback){try{const value=localStorage.getItem(PREFIX+key);return value?JSON.parse(value):fallback}catch(e){return fallback}}
  function publish(message){if(localChannel)localChannel.postMessage(message)}
  function emit(){window.dispatchEvent(new CustomEvent('jantinha:change'))}
  function recordStartupOrderEvent(eventType,row,oldRow,order){
    if(!captureStartupOrderEvents)return;
    const rawId=row?.id??oldRow?.id??order?.id;if(rawId===undefined||rawId===null)return;
    const id=String(rawId),existing=startupOrderEvents.get(id);
    const entry=existing||{id,eventType,createdByInsert:eventType==='INSERT',becameReady:false,deleted:false,order:null};
    if(eventType==='DELETE'){entry.deleted=true;entry.order=null;}else if(order){entry.order={...order};entry.deleted=false;}
    if(row?.status==='Pronto'&&oldRow?.status!=='Pronto'&&!order?.closedAt)entry.becameReady=true;
    startupOrderEvents.set(id,entry);
  }
  let knownLocalOrders=new Map();
  function observeLocalOrders(){const orders=read('orders',[]),current=new Map();orders.forEach(order=>{const id=String(order.id??'');if(!id)return;current.set(id,order);const previous=knownLocalOrders.get(id);if(!previous)recordStartupOrderEvent('INSERT',null,null,order);else if(previous.status!==order.status||previous.closedAt!==order.closedAt)recordStartupOrderEvent('UPDATE',{id,status:order.status,closed_at:order.closedAt},{id,status:previous.status},order);});knownLocalOrders=current;}
  function writeLocal(key,value){localStorage.setItem(PREFIX+key,JSON.stringify(value));if(key==='orders')observeLocalOrders();publish({key,value,at:Date.now(),source:clientId});emit()}
  function initLocal(){Object.keys(defaults).forEach(key=>{if(localStorage.getItem(PREFIX+key)===null)localStorage.setItem(PREFIX+key,JSON.stringify(defaults[key]))});knownLocalOrders=new Map(read('orders',[]).map(order=>[String(order.id??''),order]));try{if('BroadcastChannel'in window)localChannel=new BroadcastChannel(CHANNEL)}catch(e){}if(localChannel)localChannel.addEventListener('message',event=>{if(event.data&&event.data.source!==clientId){if(event.data.key==='orders')observeLocalOrders();emit()}});window.addEventListener('storage',event=>{if(event.key&&event.key.startsWith(PREFIX)){if(event.key===PREFIX+'orders')observeLocalOrders();emit()}})}

  function clockMinutes(value,fallback){const match=/^(\d{2}):(\d{2})$/.exec(String(value||fallback));if(!match)return clockMinutes(fallback,'00:00');const hour=Number(match[1]),minute=Number(match[2]);return hour<=23&&minute<=59?hour*60+minute:clockMinutes(fallback,'00:00');}
  function businessDate(isoString,cutoffTime,openTime){
    const date=isoString instanceof Date?new Date(isoString.getTime()):new Date(isoString);if(Number.isNaN(date.getTime()))return null;
    const cutoff=clockMinutes(cutoffTime,'08:00'),opening=clockMinutes(openTime,'18:00');
    if(cutoff<opening&&date.getHours()*60+date.getMinutes()<cutoff)date.setDate(date.getDate()-1);
    return `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
  }
  function settingsFromRow(row){return {name:row.name,tables:Number(row.tables),logo:row.logo||'assets/logo.jpg',openTime:row.open_time,dayCutoffTime:row.day_cutoff_time,autoCloseDay:row.auto_close_day};}
  function settingsToRow(value){const row={};if('name'in value)row.name=value.name;if('tables'in value)row.tables=value.tables;if('logo'in value)row.logo=value.logo;if('openTime'in value)row.open_time=value.openTime;if('dayCutoffTime'in value)row.day_cutoff_time=value.dayCutoffTime;if('autoCloseDay'in value)row.auto_close_day=value.autoCloseDay;return row;}
  function menuFromRow(row){return {id:row.id,name:row.name,category:row.category,price:Number(row.price),sector:row.sector,description:row.description||'',soldOut:row.sold_out,trackStock:row.track_stock,stockQty:row.stock_qty,dailyStock:row.daily_stock,lowStockAlert:row.low_stock_alert??5};}
  function menuToRow(item){return {id:item.id,name:item.name,category:item.category,price:item.price,sector:item.sector,description:item.description||'',sold_out:Boolean(item.soldOut),track_stock:Boolean(item.trackStock),stock_qty:item.stockQty??null,daily_stock:item.dailyStock??null,low_stock_alert:item.lowStockAlert??5};}
  function orderFromRow(row){return {id:row.id,table:Number(row.table_number),items:Array.isArray(row.items)?row.items:[],notes:row.notes||'',total:Number(row.total)||0,status:row.status,createdAt:row.created_at,closedAt:row.closed_at||null,paymentMethod:row.payment_method||null,updatedAt:row.updated_at};}
  function orderToRowPatch(patch){const row={};if('table'in patch)row.table_number=patch.table;if('items'in patch)row.items=patch.items;if('notes'in patch)row.notes=patch.notes;if('total'in patch)row.total=patch.total;if('status'in patch)row.status=patch.status;if('paymentMethod'in patch)row.payment_method=patch.paymentMethod;if('createdAt'in patch)row.created_at=patch.createdAt;if('closedAt'in patch)row.closed_at=patch.closedAt;return row;}
  function closingFromRow(row){const distinct=Array.isArray(row.distinct_tables)?row.distinct_tables.length:Number(row.distinct_tables)||0;return {businessDate:row.business_date,closedAt:row.closed_at,closedBy:row.closed_by,orderCount:Number(row.order_count)||0,canceledCount:Number(row.canceled_count)||0,closedOrdersCount:Number(row.closed_orders_count)||0,openOrdersPending:Number(row.open_orders_pending)||0,tablesServed:Number(row.tables_served)||0,distinctTables:distinct,totalRevenue:Number(row.total_revenue)||0,byPaymentMethod:row.by_payment_method||{},itemsSold:row.items_sold||[],stockSnapshot:row.stock_snapshot||[]};}
  function ensureNoError(result){if(result?.error)throw result.error;return result?.data;}
  function asError(error){return {error:error?.message||String(error||'Falha ao comunicar com o Supabase.')}}
  function sortOrders(){state.orders.sort((a,b)=>String(a.createdAt||'').localeCompare(String(b.createdAt||'')));}
  function sortClosings(){state.dailyClosings.sort((a,b)=>String(b.businessDate||'').localeCompare(String(a.businessDate||'')));}

  async function fetchSettingsAndMenu(){
    const [settingsResult,menuResult]=await Promise.all([
      client.from('settings').select('id,name,tables,logo,open_time,day_cutoff_time,auto_close_day').eq('id',1).maybeSingle(),
      client.from('menu').select('*').order('name',{ascending:true})
    ]);
    const settingsRow=ensureNoError(settingsResult),menuRows=ensureNoError(menuResult)||[];
    if(settingsRow)state.settings=settingsFromRow(settingsRow);
    state.menu=menuRows.map(menuFromRow);
  }
  async function fetchOrders(){const result=await client.from('orders').select('*').order('created_at',{ascending:true});const fetched=(ensureNoError(result)||[]).map(orderFromRow),merged=new Map(fetched.map(order=>[String(order.id),order]));startupOrderEvents.forEach(event=>{if(event.deleted)merged.delete(event.id);else if(event.order)merged.set(event.id,{...event.order});});state.orders=[...merged.values()];sortOrders();}
  async function fetchClosings(){const result=await client.from('daily_closings').select('*').order('business_date',{ascending:false});state.dailyClosings=(ensureNoError(result)||[]).map(closingFromRow);sortClosings();}
  function applyRealtime(table,payload){
    const event=payload.eventType,newRow=payload.new,oldRow=payload.old;
    if(table==='settings'){
      if(event==='DELETE')state.settings={...defaults.settings};else if(newRow)state.settings={...state.settings,...settingsFromRow(newRow)};
    }else if(table==='menu'){
      const id=(event==='DELETE'?oldRow:newRow)?.id;if(!id)return;
      const at=state.menu.findIndex(item=>item.id===id);
      if(event==='DELETE'){if(at>=0)state.menu.splice(at,1)}else if(newRow){const item=menuFromRow(newRow);if(at>=0)state.menu[at]=item;else state.menu.push(item)}
      state.menu.sort((a,b)=>a.name.localeCompare(b.name,'pt-BR'));
    }else if(table==='orders'){
      const id=(event==='DELETE'?oldRow:newRow)?.id;if(!id)return;
      const order=newRow?orderFromRow(newRow):null;recordStartupOrderEvent(event,newRow,oldRow,order);
      const at=state.orders.findIndex(entry=>String(entry.id)===String(id));
      if(event==='DELETE'){if(at>=0)state.orders.splice(at,1)}else if(order){if(at>=0)state.orders[at]=order;else state.orders.push(order)}sortOrders();
    }else if(table==='daily_closings'){
      const row=event==='DELETE'?oldRow:newRow;if(!row)return;const date=row.business_date,at=state.dailyClosings.findIndex(item=>item.businessDate===date);
      if(event==='DELETE'){if(at>=0)state.dailyClosings.splice(at,1)}else{const closing=closingFromRow(row);if(at>=0)state.dailyClosings[at]=closing;else state.dailyClosings.push(closing)}sortClosings();
    }
    emit();
  }
  function subscribe(tables){
    if(remoteChannel){client.removeChannel(remoteChannel);remoteChannel=null;}
    if(!tables.length)return Promise.resolve();
    let channel=client.channel(`jantinha-${activeRole||'public'}-${Date.now()}`);
    tables.forEach(table=>{channel=channel.on('postgres_changes',{event:'*',schema:'public',table},payload=>applyRealtime(table,payload))});
    return new Promise(resolve=>{
      let settled=false;const finish=()=>{if(settled)return;settled=true;clearTimeout(timeout);resolve();};
      const timeout=setTimeout(finish,4000);
      remoteChannel=channel.subscribe(status=>{if(status==='SUBSCRIBED')finish();if(status==='CHANNEL_ERROR'||status==='TIMED_OUT'){console.info('Supabase Realtime reconectando:',status);setTimeout(finish,900);}});
    });
  }
  function isPublicMenuPage(){const path=location.pathname;return path.endsWith('/index.html')||path.endsWith('/')||path==='/';}
  let ready;
  if(config?.isConfigured?.()){
    mode='supabase';
    ready=Promise.resolve(config.ready).then(value=>{
      client=value||config.client;
      if(!client)throw new Error(config.loadError?.message||'O SDK Supabase não está disponível.');
      if(isPublicMenuPage())return fetchSettingsAndMenu().then(()=>subscribe(['settings','menu']));
    });
  }else{
    initLocal();ready=Promise.resolve();
  }

  const Store={
    get mode(){return mode;},get ready(){return ready;},get client(){return client;},
    getSettings(){if(mode==='local')return {...defaults.settings,...read('settings',defaults.settings)};return {...defaults.settings,...state.settings,logo:state.settings.logo||'assets/logo.jpg',pin:undefined};},
    getMenu(){if(mode==='local')return read('menu',seedMenu).map(item=>({trackStock:false,stockQty:null,dailyStock:null,lowStockAlert:5,...item}));return state.menu.map(item=>({...item}));},
    getOrders(){return mode==='local'?read('orders',[]):state.orders.map(order=>({...order}));},
    getStartupOrderEvents(){return [...startupOrderEvents.values()].map(event=>({...event,order:event.order?{...event.order,items:(event.order.items||[]).map(item=>({...item}))}:null}));},
    clearStartupOrderEvents(){startupOrderEvents.clear();captureStartupOrderEvents=false;},
    getDailyClosings(){return mode==='local'?read('dailyClosings',[]).slice().sort((a,b)=>b.businessDate.localeCompare(a.businessDate)):state.dailyClosings.map(item=>({...item}));},
    onChange(fn){window.addEventListener('jantinha:change',fn);return()=>window.removeEventListener('jantinha:change',fn);},
    async activateTeam(role){
      await ready;if(mode!=='supabase')return {ok:true};if(!client)return asError(new Error('Supabase não está disponível.'));
      activeRole=role;
      try{
        const tables=['settings','menu','orders'];
        if(role==='admin')tables.push('daily_closings');
        startupOrderEvents.clear();captureStartupOrderEvents=role==='waiter'||role==='kitchen';
        await subscribe(tables);await fetchSettingsAndMenu();if(role==='admin')await fetchClosings();await fetchOrders();emit();
        if(role==='admin')await this.ensureAutoCloseDay();
        return {ok:true};
      }catch(error){return asError(error);}
    },
    async deactivateTeam(){if(remoteChannel&&client){await client.removeChannel(remoteChannel);remoteChannel=null;}activeRole=null;state.orders=[];state.dailyClosings=[];emit();},
    async signIn(email,password){await ready;if(mode!=='supabase')return {error:'O modo Supabase não está configurado.'};const {data,error}=await client.auth.signInWithPassword({email,password});return error?{error:error.message}:data;},
    async signOut(){await ready;if(mode!=='supabase')return {error:'O modo Supabase não está configurado.'};const {error}=await client.auth.signOut();await this.deactivateTeam();return error?{error:error.message}:{};},
    async getSession(){await ready;if(mode!=='supabase')return null;const {data,error}=await client.auth.getSession();if(error)throw error;return data.session;},
    async getRole(userId){await ready;if(mode!=='supabase')return null;const session=await this.getSession(),id=userId||session?.user?.id;if(!id)return null;const {data,error}=await client.from('staff_roles').select('role').eq('user_id',id).maybeSingle();if(error)throw error;return data?.role||null;},
    getBusinessDate(isoString,cutoffTime,openTime){const settings=this.getSettings();return businessDate(isoString,cutoffTime===undefined?settings.dayCutoffTime:cutoffTime,openTime===undefined?settings.openTime:openTime);},
    getCurrentBusinessDate(){const settings=this.getSettings();return businessDate(new Date(),settings.dayCutoffTime,settings.openTime);},
    getDaySummary(targetDate){
      const settings=this.getSettings(),date=targetDate||this.getCurrentBusinessDate(),dayOrders=this.getOrders().filter(order=>this.getBusinessDate(order.createdAt,settings.dayCutoffTime,settings.openTime)===date);
      const valid=dayOrders.filter(order=>order.status!=='Cancelado'),canceled=dayOrders.filter(order=>order.status==='Cancelado'),closed=valid.filter(order=>Boolean(order.closedAt)),open=valid.filter(order=>!order.closedAt);
      const sessions=new Set(closed.map(order=>`${order.table}|${order.closedAt}`)),distinctTables=new Set(closed.map(order=>String(order.table)));
      const byPaymentMethod={'Pix':0,'Dinheiro':0,'Cartão de Crédito':0,'Cartão de Débito':0,'Não informado':0},sold=new Map();let totalRevenue=0;
      valid.forEach(order=>{const amount=Number(order.total)||0;totalRevenue+=amount;const method=['Pix','Dinheiro','Cartão de Crédito','Cartão de Débito'].includes(order.paymentMethod)?order.paymentMethod:'Não informado';byPaymentMethod[method]+=amount;(order.items||[]).forEach(item=>{const id=item.id||`name:${item.name||'Item'}`,qty=Number(item.qty)||0,current=sold.get(id)||{id:item.id||null,name:item.name||'Item',qty:0,revenue:0};current.qty+=qty;current.revenue+=(Number(item.price)||0)*qty;sold.set(id,current)})});
      const itemsSold=[...sold.values()].sort((a,b)=>b.qty-a.qty||a.name.localeCompare(b.name,'pt-BR')),soldById=new Map(itemsSold.filter(item=>item.id!==null).map(item=>[item.id,item.qty]));
      const stockSnapshot=this.getMenu().filter(item=>item.trackStock===true).map(item=>{const remainingQty=Number.isInteger(item.stockQty)?item.stockQty:null,dailyStock=Number.isInteger(item.dailyStock)?item.dailyStock:null;return {id:item.id,name:item.name,soldQty:soldById.get(item.id)||0,remainingQty,dailyStock,suggestedRestock:Math.max(0,(dailyStock||0)-(remainingQty||0))}});
      return {businessDate:date,orderCount:valid.length,canceledCount:canceled.length,closedOrdersCount:closed.length,openOrdersPending:open.length,tablesServed:sessions.size,distinctTables:distinctTables.size,totalRevenue,byPaymentMethod,itemsSold,stockSnapshot};
    },
    saveSettings(value){
      if(mode==='local'){const current=this.getSettings(),next={...current,...value,logo:value.logo||current.logo||'assets/logo.jpg'};writeLocal('settings',next);return next;}
      return (async()=>{try{const current=this.getSettings(),patch={...value,logo:value.logo||current.logo||'assets/logo.jpg'},row=settingsToRow(patch);const {data,error}=await client.from('settings').update(row).eq('id',1).select('id,name,tables,logo,open_time,day_cutoff_time,auto_close_day').single();if(error)throw error;state.settings=settingsFromRow(data);emit();return this.getSettings()}catch(error){return asError(error)}})();
    },
    saveMenu(items){
      if(mode==='local'){writeLocal('menu',items.map(item=>{const next={trackStock:false,stockQty:null,dailyStock:null,lowStockAlert:5,...item};if(next.trackStock&&Number.isInteger(next.stockQty)&&next.stockQty<=0)next.soldOut=true;return next}));return items;}
      return (async()=>{try{
        const next=items.map(item=>({trackStock:false,stockQty:null,dailyStock:null,lowStockAlert:5,...item}));
        const oldIds=new Set(state.menu.map(item=>item.id)),newIds=new Set(next.map(item=>item.id));
        const upsert=next.filter(item=>!oldIds.has(item.id)||JSON.stringify(menuToRow(state.menu.find(old=>old.id===item.id)))!==JSON.stringify(menuToRow(item)));
        if(upsert.length){const {error}=await client.from('menu').upsert(upsert.map(menuToRow),{onConflict:'id'});if(error)throw error;}
        const removed=[...oldIds].filter(id=>!newIds.has(id));if(removed.length){const {error}=await client.from('menu').delete().in('id',removed);if(error)throw error;}
        state.menu=next;emit();return this.getMenu();
      }catch(error){return asError(error)}})();
    },
    saveOrders(items){if(mode==='local'){writeLocal('orders',items);return items;}return {error:'As comandas remotas só podem ser alteradas pelas operações do sistema.'};},
    async addOrder(order){
      if(mode==='local'){
        const items=this.getMenu(),byId=new Map(items.map(item=>[item.id,item])),requested=new Map();
        for(const line of (order.items||[])){const qty=Number(line.qty),item=byId.get(line.id);if(!item)return {error:`O item “${line.name||'selecionado'}” não está mais disponível.`};if(!Number.isSafeInteger(qty)||qty<=0)return {error:`Quantidade inválida para ${item.name}.`};requested.set(item.id,(requested.get(item.id)||0)+qty)}
        for(const [id,qty] of requested){const item=byId.get(id);if(item.trackStock!==true)continue;const remaining=Number.isInteger(item.stockQty)?item.stockQty:0;if(item.soldOut||remaining<qty)return {error:item.soldOut||remaining===0?`${item.name} está esgotado (restam ${remaining}).`:`Estoque insuficiente para ${item.name} (restam ${remaining}).`}}
        let stockChanged=false;for(const [id,qty] of requested){const item=byId.get(id);if(item.trackStock===true){item.stockQty-=qty;if(item.stockQty===0)item.soldOut=true;stockChanged=true}}if(stockChanged)this.saveMenu(items);
        const orders=this.getOrders(),next={id:crypto.randomUUID?crypto.randomUUID():'order-'+Date.now()+'-'+Math.random().toString(36).slice(2,7),createdAt:new Date().toISOString(),status:'Novo',...order};orders.push(next);this.saveOrders(orders);return next;
      }
      try{const {data,error}=await client.rpc('create_order',{p_table:Number(order.table),p_items:(order.items||[]).map(({id,qty})=>({id,qty})),p_notes:order.notes||''});if(error)throw error;const raw=Array.isArray(data)?data[0]:data;if(!raw)return {error:'O banco não retornou o pedido criado.'};const created=orderFromRow(raw);const at=state.orders.findIndex(item=>item.id===created.id);if(at>=0)state.orders[at]=created;else state.orders.push(created);sortOrders();emit();return created;}catch(error){return asError(error)}
    },
    async updateOrder(id,patch){
      if(patch.status==='Cancelado')return this.cancelOrder(id);
      if(mode==='local'){const orders=this.getOrders().map(order=>order.id===id?{...order,...patch,updatedAt:new Date().toISOString()}:order);this.saveOrders(orders);return orders.find(order=>order.id===id)||{error:'Pedido não encontrado.'};}
      try{const {data,error}=await client.from('orders').update(orderToRowPatch(patch)).eq('id',id).select('*').single();if(error)throw error;const updated=orderFromRow(data),at=state.orders.findIndex(item=>item.id===id);if(at>=0)state.orders[at]=updated;else state.orders.push(updated);sortOrders();emit();return updated;}catch(error){return asError(error)}
    },
    async closeTableOrders(table,paymentMethod,orderIds){
      if(mode==='local'){const idSet=new Set(orderIds||[]),orders=this.getOrders(),timestamp=new Date().toISOString();const changed=[];orders.forEach(order=>{if(Number(order.table)===Number(table)&&(!idSet.size||idSet.has(order.id))&&order.status!=='Cancelado'&&!order.closedAt){Object.assign(order,{status:'Entregue',closedAt:timestamp,paymentMethod});changed.push(order)}});this.saveOrders(orders);return changed;}
      try{const {error}=await client.rpc('close_table_orders',{p_table:Number(table),p_payment_method:paymentMethod,p_order_ids:orderIds||[]});if(error)throw error;if(orderIds?.length){const {data,fetchError}=await client.from('orders').select('*').in('id',orderIds);if(fetchError)throw fetchError;(data||[]).forEach(row=>{const order=orderFromRow(row),at=state.orders.findIndex(item=>item.id===order.id);if(at>=0)state.orders[at]=order;else state.orders.push(order)});sortOrders();emit()}return orderIds?.map(id=>state.orders.find(order=>order.id===id)).filter(Boolean)||[];}catch(error){return asError(error)}
    },
    async cancelOrder(id){
      if(mode==='local'){const orders=this.getOrders(),order=orders.find(item=>item.id===id);if(!order)return {error:'Pedido não encontrado.'};if(order.status==='Cancelado')return order;const quantities=new Map();(order.items||[]).forEach(item=>quantities.set(item.id,(quantities.get(item.id)||0)+(Number(item.qty)||0)));const menu=this.getMenu();menu.forEach(item=>{if(item.trackStock===true&&quantities.has(item.id)){item.stockQty=(Number(item.stockQty)||0)+quantities.get(item.id);if(item.stockQty>0)item.soldOut=false}});order.status='Cancelado';order.updatedAt=new Date().toISOString();this.saveMenu(menu);this.saveOrders(orders);return order;}
      try{const {data,error}=await client.rpc('cancel_order',{p_order_id:id});if(error)throw error;const row=Array.isArray(data)?data[0]:data;if(row){const order=orderFromRow(row),at=state.orders.findIndex(item=>item.id===id);if(at>=0)state.orders[at]=order;else state.orders.push(order);sortOrders();emit();return order}return {error:'O banco não retornou o pedido cancelado.'};}catch(error){return asError(error)}
    },
    async restockItemToDailyTarget(itemId){
      if(mode==='local'){const items=this.getMenu(),item=items.find(entry=>entry.id===itemId);if(!item||item.trackStock!==true||!Number.isInteger(item.dailyStock)||item.dailyStock<=0)return {error:'Este item não tem meta diária de estoque configurada.'};item.stockQty=item.dailyStock;item.soldOut=false;this.saveMenu(items);return item;}
      try{const {data,error}=await client.rpc('restock_item_to_daily_target',{p_item_id:itemId});if(error)throw error;if(data){const item=menuFromRow(Array.isArray(data)?data[0]:data),at=state.menu.findIndex(entry=>entry.id===item.id);if(at>=0)state.menu[at]=item;else state.menu.push(item);emit();return item}return {error:'O banco não retornou o item reposto.'};}catch(error){return asError(error)}
    },
    async restockAllToDailyTarget(){
      if(mode==='local'){const items=this.getMenu();let count=0;items.forEach(item=>{if(item.trackStock===true&&Number.isInteger(item.dailyStock)&&item.dailyStock>0){item.stockQty=item.dailyStock;item.soldOut=false;count++}});if(count)this.saveMenu(items);return count;}
      try{const {data,error}=await client.rpc('restock_all_to_daily_target');if(error)throw error;const result=await client.from('menu').select('*').order('name',{ascending:true});if(result.error)throw result.error;state.menu=(result.data||[]).map(menuFromRow);emit();return Number(data)||0;}catch(error){return asError(error)}
    },
    async closeBusinessDay(date,closedBy='manual'){
      if(mode==='local'){const existing=this.getDailyClosings().find(item=>item.businessDate===date);if(existing)return existing;const summary=this.getDaySummary(date),closing={...summary,closedAt:new Date().toISOString(),closedBy:closedBy==='auto'?'auto':'manual'};writeLocal('dailyClosings',[...read('dailyClosings',[]),closing]);return closing;}
      try{const {data,error}=await client.rpc('close_business_day',{p_business_date:date,p_closed_by:closedBy==='auto'?'auto':'manual'});if(error)throw error;const row=Array.isArray(data)?data[0]:data;if(row){const closing=closingFromRow(row),at=state.dailyClosings.findIndex(item=>item.businessDate===closing.businessDate);if(at>=0)state.dailyClosings[at]=closing;else state.dailyClosings.push(closing);sortClosings();emit();return closing}return {error:'O banco não retornou o fechamento do dia.'};}catch(error){return asError(error)}
    },
    async ensureAutoCloseDay(){
      if(mode==='local'){if(this.getSettings().autoCloseDay!==true)return [];const current=this.getCurrentBusinessDate(),closedDates=new Set(this.getDailyClosings().map(item=>item.businessDate));const dates=[...new Set(this.getOrders().map(order=>this.getBusinessDate(order.createdAt)).filter(date=>date&&date<current&&!closedDates.has(date)))].sort();return dates.map(date=>this.closeBusinessDay(date,'auto'));}
      if(activeRole!=='admin'||this.getSettings().autoCloseDay!==true)return [];
      const current=this.getCurrentBusinessDate(),closedDates=new Set(this.getDailyClosings().map(item=>item.businessDate)),dates=[...new Set(this.getOrders().map(order=>this.getBusinessDate(order.createdAt)).filter(date=>date&&date<current&&!closedDates.has(date)))].sort(),results=[];
      for(const date of dates){const result=await this.closeBusinessDay(date,'auto');if(result?.error)return result;results.push(result)}return results;
    },
    formatMoney(value){return new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(value)||0);},
    categories:['Jantinhas','Espetinhos','Porções','Bebidas']
  };
  window.JantinhaStore=Store;
})();
