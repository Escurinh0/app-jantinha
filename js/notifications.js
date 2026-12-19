(function(){
  const notificationIcon='./assets/icon-192.png?v=logo2';
  const VAPID_PUBLIC_KEY='BLEKu-iqpoCAzAt982S47JO84YCOGeChsop3-WgUzUFlu5Vk3I3mHVFcLthqrgLX2A5JJ_631feykChxuJcvC_M';
  const PUSH_FUNCTION_URL='https://odgcoizzjokqysccddxb.supabase.co/functions/v1/send-order-push';
  function read(key){try{return localStorage.getItem(key)==='true';}catch(error){return false;}}
  function write(key,value){try{localStorage.setItem(key,String(Boolean(value)));}catch(error){}}
  const panels={kitchen:{key:'jantinha:kitchen:notifications',name:'kitchen'},waiter:{key:'jantinha:waiter:notifications',name:'waiter'}};
  // Os painéis compartilham uma inscrição do navegador. Ordene gravações e remoções.
  let changes=Promise.resolve(),signingOut=false,restoring=null;
  function queueChange(task){
    const result=changes.then(task);
    changes=result.catch(()=>{});
    return result;
  }
  function urlBase64ToUint8Array(value){const padding='='.repeat((4-value.length%4)%4),base64=(value+padding).replace(/-/g,'+').replace(/_/g,'/'),raw=atob(base64);return Uint8Array.from(raw,char=>char.charCodeAt(0));}
  function panelRoleAllowed(panel){const role=window.JantinhaAuth?.getRole?.();return panel==='kitchen'?role==='admin'||role==='kitchen':panel==='waiter'?role==='admin'||role==='waiter':false;}
  async function pushContext(){
    const store=window.JantinhaStore;
    if(!store||store.mode!=='supabase'||!store.client||!('serviceWorker'in navigator)||!('PushManager'in window))return null;
    const registration=await navigator.serviceWorker.ready;
    return {store,registration};
  }
  async function saveSubscription(panel,sectorFilter){
    if(!panelRoleAllowed(panel))return {ok:false,reason:'not-authenticated'};
    const context=await pushContext();if(!context)return {ok:false,reason:'unsupported'};
    const {store,registration}=context,subscription=await registration.pushManager.getSubscription()||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:urlBase64ToUint8Array(VAPID_PUBLIC_KEY)}),json=subscription.toJSON();
    if(!json.endpoint||!json.keys?.p256dh||!json.keys?.auth)return {ok:false,reason:'invalid-subscription'};
    const savedSector=sectorFilter??localStorage.getItem('jantinha:kitchen:sector')??'Todos';
    const {error}=await store.client.rpc('upsert_push_subscription',{p_endpoint:json.endpoint,p_p256dh:json.keys.p256dh,p_auth:json.keys.auth,p_panel:panel,p_sector_filter:panel==='kitchen'?savedSector:null,p_user_agent:navigator.userAgent||null});
    if(error)throw error;
    return {ok:true};
  }
  async function removeSubscription(panel){
    const context=await pushContext();if(!context)return {ok:false,reason:'unsupported'};
    const subscription=await context.registration.pushManager.getSubscription();if(!subscription)return {ok:true,removed:false};
    const {error}=await context.store.client.rpc('remove_push_subscription',{p_endpoint:subscription.endpoint,p_panel:panel||null});if(error)throw error;
    if(panel===null){await subscription.unsubscribe();return {ok:true,removed:true};}
    return {ok:true,removed:true};
  }
  async function syncPanel(panel,sectorFilter){
    const prefs=panels[panel];if(!prefs||!read(prefs.key)||!('Notification'in window)||Notification.permission!=='granted')return {ok:false,reason:'disabled'};
    try{
      return await queueChange(()=>{
        if(signingOut||!read(prefs.key)||Notification.permission!=='granted')return {ok:false,reason:'disabled'};
        return saveSubscription(panel,sectorFilter);
      });
    }catch(error){return {ok:false,reason:error?.message||'subscription-sync-failed',error};}
  }
  async function enableNotifications(key,panel,sectorFilter){
    write(key,true);
    if(!('Notification'in window))return {permission:'unsupported'};
    let permission=Notification.permission;
    if(permission==='default'){
      try{permission=await Notification.requestPermission();}catch(error){permission='denied';}
    }
    let push=null;if(permission==='granted'&&panel)push=await syncPanel(panel,sectorFilter);
    return {permission,push};
  }
  function setNotificationsEnabled(key,value){write(key,value);}
  async function disablePush(panel){try{return await queueChange(()=>removeSubscription(panel));}catch(error){return {ok:false,reason:error?.message||'unsubscribe-failed',error};}}
  async function updateSectorFilter(value){return syncPanel('kitchen',value);}
  function isIOSStandalone(){return !navigator.standalone&&/iPhone|iPad|iPod/i.test(navigator.userAgent||'');}
  async function testPush(panel){
    if(!['kitchen','waiter'].includes(panel))return {attempted:false,ok:false,reason:'invalid-panel'};
    const context=await pushContext();if(!context)return {attempted:false,ok:false,reason:'local-or-offline'};
    const subscription=await context.registration.pushManager.getSubscription();if(!subscription)return {attempted:true,ok:false,reason:'no-subscription'};
    try{
      const {data,error}=await context.store.client.functions.invoke('send-order-push',{body:{action:'test',panel,endpoint:subscription.endpoint}});
      if(error){
        const status=Number(error.context?.status||error.status)||null;let detail='';
        try{const response=error.context?.clone?error.context.clone():error.context,body=await response?.json?.();detail=body?.error||body?.message||'';}catch(readError){}
        if(status)return {attempted:true,ok:false,status,reason:`HTTP ${status}${detail?`: ${detail}`:''}`};
        const kind=/FunctionsFetchError|TypeError/i.test(`${error.name||''} ${error.message||''}`)?'CORS/rede sem resposta HTTP':'Falha sem resposta HTTP';
        return {attempted:true,ok:false,reason:`${kind}${error.name?` (${error.name})`:''}: ${error.message||'erro desconhecido'}`};
      }
      return {attempted:true,...(data||{ok:false,reason:'empty-response'})};
    }catch(error){
      const kind=/FunctionsFetchError|TypeError/i.test(`${error?.name||''} ${error?.message||''}`)?'CORS/rede sem resposta HTTP':'Falha sem resposta HTTP';
      return {attempted:true,ok:false,reason:`${kind}${error?.name?` (${error.name})`:''}: ${error?.message||'erro desconhecido'}`};
    }
  }
  const alertPattern=[400,150,400,150,400];
  function vibrateAlert(){
    try{navigator.vibrate?.(alertPattern);}catch{/* O alerta visual continua disponível. */}
  }
  async function show({enabledKey,title,body='',tag,url='./cozinha.html',dedupeTag}){
    if(!read(enabledKey))return false;
    vibrateAlert();
    if(!('Notification'in window)||Notification.permission!=='granted')return false;
    const options={body,icon:notificationIcon,badge:notificationIcon,vibrate:alertPattern,silent:false,tag:String(dedupeTag||tag||`jantinha-${Date.now()}`),renotify:true,data:{url}};
    try{
      if('serviceWorker'in navigator){const registration=await navigator.serviceWorker.ready;await registration.showNotification(title,options);return true;}
      new Notification(title,options);return true;
    }catch(error){return false;}
  }
  function createWakeLock(key,onState=()=>{}){
    let lock=null,enabled=read(key),available='wakeLock'in navigator,failed=false;
    function report(){onState({enabled,available,active:Boolean(lock),failed});}
    async function request(){
      if(!enabled||!available||document.visibilityState!=='visible'||lock)return;
      try{lock=await navigator.wakeLock.request('screen');failed=false;lock.addEventListener('release',()=>{lock=null;report();});}
      catch(error){failed=true;lock=null;}
      report();
    }
    async function set(value){
      enabled=Boolean(value);write(key,enabled);failed=false;
      if(enabled)await request();else if(lock){try{await lock.release();}catch(error){}lock=null;}
      report();return enabled;
    }
    document.addEventListener('visibilitychange',()=>{if(enabled&&document.visibilityState==='visible'){lock=null;request();}});
    if(enabled)request();report();
    return {get enabled(){return enabled;},set};
  }
  function restorePush(){
    const role=window.JantinhaAuth?.getRole?.(),page=document.body.dataset.teamRole;
    if(signingOut||window.JantinhaStore?.mode!=='supabase'||!['admin','kitchen','waiter'].includes(page))return;
    if(role!=='admin'&&role!==page)return;
    if(restoring)return restoring;
    // Revalide também ao entrar pelo Admin, sem pedir permissão ou reativar alertas desligados.
    const enabled=Object.keys(panels).filter(panel=>panelRoleAllowed(panel)&&read(panels[panel].key));
    restoring=Promise.all(enabled.map(async panel=>{
      const result=await syncPanel(panel);
      if(!result.ok&&!['disabled','not-authenticated'].includes(result.reason)){
        console.info('Não foi possível sincronizar os alertas do painel.',panel);
      }
    })).finally(()=>{restoring=null;});
    return restoring;
  }
  function handleRoleChange(role){
    if(!role)return;
    signingOut=false;
    return restorePush();
  }
  document.addEventListener('visibilitychange',()=>{if(document.visibilityState==='visible')restorePush();});
  window.addEventListener('pageshow',event=>{if(event.persisted)restorePush();});
  window.addEventListener('online',restorePush);
  async function removeOnSignOut(){
    signingOut=true;
    return disablePush(null);
  }
  function addIOSHint(){
    if(!isIOSStandalone())return;
    const anchor=document.querySelector('#soundHint')||document.querySelector('#waiterAlertHint');if(!anchor||document.querySelector('#iosPushHint'))return;
    const hint=document.createElement('small');hint.id='iosPushHint';hint.className='muted small ios-push-hint';hint.textContent='No iPhone, instale o app na Tela de Início pelo Safari (iOS 16.4+) para receber notificações com a tela bloqueada.';anchor.insertAdjacentElement('afterend',hint);
  }
  addIOSHint();
  window.JantinhaNotifications={read,enableNotifications,setNotificationsEnabled,show,vibrateAlert,createWakeLock,syncPanel,updateSectorFilter,disablePush,testPush,isIOSStandalone,removeOnSignOut,handleRoleChange,VAPID_PUBLIC_KEY};
})();
