/* Adaptador opcional, desligado por padrão. Configure URL e anon key via
   window.JANTINHA_SUPABASE antes de carregar este módulo. Nunca use service_role.
   Para ativar: carregue o SDK Supabase v2, crie tabelas orders/menu/settings,
   configure RLS e políticas restritas, então inicialize o canal Realtime abaixo.
   O modo local usa localStorage + BroadcastChannel e funciona sem este arquivo. */
(function(){
  const config=window.JANTINHA_SUPABASE;
  if(!config||!config.url||!config.anonKey){window.JANTINHA_SUPABASE_ADAPTER={enabled:false,reason:'Não configurado; modo local ativo.'};return}
  if(!window.supabase||!window.supabase.createClient){window.JANTINHA_SUPABASE_ADAPTER={enabled:false,reason:'Carregue o SDK Supabase v2 antes deste arquivo.'};return}
  const client=window.supabase.createClient(config.url,config.anonKey);
  window.JANTINHA_SUPABASE_ADAPTER={enabled:true,client,channel(name='orders'){return client.channel(name)}};
})();
