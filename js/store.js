(function(){
  const PREFIX='jantinha:v1:', CHANNEL='jantinha:v1';
  const seedMenu=[
    ['Jantinha de carne','Arroz, feijão tropeiro, mandioca, vinagrete e bife na brasa.',29.90,'Churrasqueira/Cozinha'],['Jantinha de frango','Arroz, feijão tropeiro, mandioca, vinagrete e filé de frango.',27.90,'Churrasqueira/Cozinha'],['Jantinha de linguiça','Arroz, feijão tropeiro, mandioca, vinagrete e linguiça artesanal.',26.90,'Churrasqueira/Cozinha'],['Jantinha mista','Bife, frango e linguiça com acompanhamentos da casa.',34.90,'Churrasqueira/Cozinha'],['Jantinha vegetariana','Arroz, feijão, mandioca, legumes grelhados e vinagrete.',24.90,'Churrasqueira/Cozinha'],
    ['Espetinho de carne','Corte bovino macio, temperado da casa.',10.00,'Churrasqueira/Cozinha'],['Espetinho de frango','Cubos de frango marinados e grelhados.',8.00,'Churrasqueira/Cozinha'],['Espetinho de coração','Coração de frango na brasa.',9.00,'Churrasqueira/Cozinha'],['Espetinho de queijo coalho','Queijo douradinho com melado à parte.',10.00,'Churrasqueira/Cozinha'],['Espetinho de linguiça','Linguiça artesanal, assada na brasa.',8.00,'Churrasqueira/Cozinha'],['Espetinho misto','Carne, frango e linguiça.',12.00,'Churrasqueira/Cozinha'],
    ['Mandioca na manteiga','Porção individual, macia por dentro e dourada por fora.',12.00,'Churrasqueira/Cozinha'],['Fritas da casa','Batatas crocantes com páprica.',18.00,'Churrasqueira/Cozinha'],['Porção de vinagrete','Vinagrete fresco feito diariamente.',6.00,'Churrasqueira/Cozinha'],['Farofa crocante','Farofa da casa com alho e manteiga.',5.00,'Churrasqueira/Cozinha'],
    ['Água mineral','Com ou sem gás — informe na observação.',4.00,'Bebidas'],['Refrigerante lata','350 ml. Consulte sabores disponíveis.',6.00,'Bebidas'],['Suco natural','Copo 400 ml. Consulte os sabores do dia.',9.00,'Bebidas'],['Cerveja long neck','Consulte opções disponíveis.',10.00,'Bebidas'],['Limonada da casa','Limão espremido na hora.',8.00,'Bebidas']
  ].map((v,i)=>({id:'item-'+(i+1),name:v[0],description:v[1],price:v[2],sector:v[3],category:i<5?'Jantinhas':i<11?'Espetinhos':i<15?'Porções':'Bebidas',soldOut:false}));
  const defaults={settings:{name:'Jantinha do Quintal',tables:20,pin:'1234',logo:'assets/logo.jpg'},menu:seedMenu,orders:[]};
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
  const Store={
    onChange(fn){window.addEventListener('jantinha:change',fn);return()=>window.removeEventListener('jantinha:change',fn)},
    getSettings(){return read('settings',defaults.settings)},saveSettings(value){write('settings',{...this.getSettings(),...value})},
    getMenu(){return read('menu',seedMenu)},saveMenu(items){write('menu',items)},
    getOrders(){return read('orders',[])},saveOrders(items){write('orders',items)},
    addOrder(order){const orders=this.getOrders();const next={id:crypto.randomUUID?crypto.randomUUID():'order-'+Date.now()+'-'+Math.random().toString(36).slice(2,7),createdAt:new Date().toISOString(),status:'Novo',...order};orders.push(next);this.saveOrders(orders);return next},
    updateOrder(id,changes){const orders=this.getOrders().map(o=>o.id===id?{...o,...changes,updatedAt:new Date().toISOString()}:o);this.saveOrders(orders)},
    formatMoney(value){return new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(value)||0)},
    categories:['Jantinhas','Espetinhos','Porções','Bebidas']
  };
  window.JantinhaStore=Store;
})();
