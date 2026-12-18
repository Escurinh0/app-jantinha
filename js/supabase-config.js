(function(){
  const config={
    url:'https://odgcoizzjokqysccddxb.supabase.co',
    anonKey:'sb_publishable_iLNIJ3d6zEart4oBjtG2mg_D7t5-PTJ',
    isConfigured(){return this.url.startsWith('https://')&&Boolean(this.anonKey)&&!this.anonKey.startsWith('sb_secret_');}
  };
  let client=null,clientPromise=null;
  function loadSdk(){
    if(!config.isConfigured())return Promise.resolve(null);
    if(window.supabase?.createClient)return Promise.resolve(window.supabase);
    return new Promise((resolve,reject)=>{
      const existing=document.querySelector('script[data-jantinha-supabase-sdk]');
      const script=existing||document.createElement('script');
      script.addEventListener('load',()=>window.supabase?.createClient?resolve(window.supabase):reject(new Error('O SDK Supabase carregou sem disponibilizar createClient.')),{once:true});
      script.addEventListener('error',()=>reject(new Error('Não foi possível carregar o SDK Supabase.')),{once:true});
      if(!existing){script.src='https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2';script.async=true;script.dataset.jantinhaSupabaseSdk='true';document.head.appendChild(script);}
    });
  }
  config.getClient=function(){
    if(!clientPromise){
      clientPromise=loadSdk().then(sdk=>{
        if(!sdk)return null;
        client=sdk.createClient(config.url,config.anonKey,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:false,storageKey:'jantinha-supabase-auth'}});
        return client;
      }).catch(error=>{config.loadError=error;return null;});
    }
    return clientPromise;
  };
  config.ready=config.getClient();
  Object.defineProperty(config,'client',{get(){return client;}});
  window.JantinhaSupabaseConfig=config;
})();
