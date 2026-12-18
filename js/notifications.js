(function(){
  const notificationIcon='./assets/icon-192.png?v=logo2';
  function read(key){try{return localStorage.getItem(key)==='true';}catch(error){return false;}}
  function write(key,value){try{localStorage.setItem(key,String(Boolean(value)));}catch(error){}}
  async function enableNotifications(key){
    write(key,true);
    if(!('Notification'in window))return {permission:'unsupported'};
    let permission=Notification.permission;
    if(permission==='default'){
      try{permission=await Notification.requestPermission();}catch(error){permission='denied';}
    }
    return {permission};
  }
  function setNotificationsEnabled(key,value){write(key,value);}
  async function show({enabledKey,title,body='',tag,url='./cozinha.html'}){
    if(!read(enabledKey)||!('Notification'in window)||Notification.permission!=='granted')return false;
    const options={body,icon:notificationIcon,badge:notificationIcon,vibrate:[200,100,200],tag:String(tag||`jantinha-${Date.now()}`),renotify:true,data:{url}};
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
  window.JantinhaNotifications={read,enableNotifications,setNotificationsEnabled,show,createWakeLock};
})();
