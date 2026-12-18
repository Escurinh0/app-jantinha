(function(){
  const S=window.JantinhaStore,role=document.body.dataset.teamRole,modulePath=role==='waiter'?'js/waiter.js':role==='kitchen'?'js/kitchen.js':'js/admin.js';
  if(!role||!S)return;
  let pageLoaded=false,submitBusy=false,currentRole=null;
  const teamTabs=document.querySelector('#teamTabs'),roleListeners=new Set();
  const overlay=document.createElement('div');overlay.className='auth-gate-overlay hidden';overlay.setAttribute('role','presentation');
  const card=document.createElement('section');card.className='auth-gate-card';card.setAttribute('role','dialog');card.setAttribute('aria-modal','true');card.setAttribute('aria-labelledby','authGateTitle');
  card.innerHTML='<p class="eyebrow">ACESSO DA EQUIPE</p><h1 id="authGateTitle">Entrar</h1><p class="muted auth-gate-intro">Entre com seu e-mail e senha para abrir este painel.</p><form id="authGateForm" class="auth-gate-form"><label for="authGateEmail">E-mail</label><input id="authGateEmail" type="email" autocomplete="username" required><label for="authGatePassword">Senha</label><input id="authGatePassword" type="password" autocomplete="current-password" required><button id="authGateSubmit" class="button button-primary button-wide" type="submit">Entrar</button></form><p id="authGateMessage" class="auth-gate-message" role="status" aria-live="polite"></p><button id="authGateSignOut" class="button button-quiet hidden" type="button">Sair</button>';
  overlay.append(card);document.body.append(overlay);
  const form=card.querySelector('#authGateForm'),email=card.querySelector('#authGateEmail'),password=card.querySelector('#authGatePassword'),submit=card.querySelector('#authGateSubmit'),message=card.querySelector('#authGateMessage'),signOutInGate=card.querySelector('#authGateSignOut'),headerSignOut=document.querySelector('#teamSignOut');
  const permissions={admin:['admin','waiter','kitchen'],waiter:['waiter'],kitchen:['kitchen']};
  function updateTeamTabs(){
    if(!teamTabs)return;
    teamTabs.hidden=S.mode!=='local'&&currentRole!=='admin';
    teamTabs.querySelectorAll('[data-team-tab]').forEach(link=>{
      const active=link.dataset.teamTab===document.body.dataset.teamRole;
      if(active)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');
    });
  }
  function setRole(value){
    currentRole=value;
    if(value)document.body.dataset.role=value;else delete document.body.dataset.role;
    updateTeamTabs();roleListeners.forEach(listener=>listener(value));
  }
  window.JantinhaAuth={
    getRole(){return currentRole;},
    isAuthenticated(){return S.mode==='local'||Boolean(currentRole);},
    onChange(listener){roleListeners.add(listener);return()=>roleListeners.delete(listener);}
  };
  function showGate(text='',restricted=false){overlay.classList.remove('hidden');form.classList.toggle('hidden',restricted);card.querySelector('.auth-gate-intro').classList.toggle('hidden',restricted);card.querySelector('#authGateTitle').textContent=restricted?'Acesso restrito':'Entrar';message.textContent=text;signOutInGate.classList.toggle('hidden',!restricted);if(!restricted)email.focus();}
  function hideGate(){overlay.classList.add('hidden');message.textContent='';}
  function setBusy(value){submitBusy=value;submit.disabled=value;submit.textContent=value?'Aguarde…':'Entrar';email.disabled=value;password.disabled=value;}
  function loadScript(src){return new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=src;script.onload=resolve;script.onerror=()=>reject(new Error(`Não foi possível carregar ${src}.`));document.body.appendChild(script)});}
  async function loadStaffPage(){
    if(pageLoaded)return;pageLoaded=true;
    try{await loadScript('js/app.js');await loadScript(modulePath);hideGate();}
    catch(error){pageLoaded=false;showGate(`A sessão foi validada, mas o painel não carregou: ${error.message}`,true);}
  }
  async function signOut(){
    if(headerSignOut)headerSignOut.disabled=true;
    showGate('Saindo da sessão…');
    const result=await S.signOut();if(headerSignOut)headerSignOut.classList.add('hidden');
    pageLoaded=false;email.value='';password.value='';
    if(result?.error){showGate(`Não foi possível encerrar a sessão: ${result.error}`,true);return;}
    setRole(null);
    showGate('Sessão encerrada.');form.classList.remove('hidden');card.querySelector('.auth-gate-intro').classList.remove('hidden');card.querySelector('#authGateTitle').textContent='Entrar';signOutInGate.classList.add('hidden');if(headerSignOut)headerSignOut.disabled=false;
  }
  async function authorize(session){
    if(!session?.user){setRole(null);showGate();return false;}
    let actualRole;
    try{actualRole=await S.getRole(session.user.id)}catch(error){showGate(`Não foi possível validar o papel da equipe: ${error.message}`,true);return false;}
    if(!actualRole||!permissions[role]?.includes(actualRole)){setRole(null);showGate('Esta conta não tem permissão para acessar este painel.',true);return false;}
    const activated=await S.activateTeam(actualRole);
    if(activated?.error){setRole(null);showGate(`Não foi possível carregar os dados da equipe: ${activated.error}`,true);return false;}
    setRole(actualRole);
    if(headerSignOut){headerSignOut.classList.remove('hidden');headerSignOut.disabled=false;}
    await loadStaffPage();return true;
  }
  form.addEventListener('submit',async event=>{
    event.preventDefault();if(submitBusy)return;setBusy(true);message.textContent='';
    try{const result=await S.signIn(email.value.trim(),password.value);if(result?.error)throw new Error(result.error);password.value='';const session=result?.session||await S.getSession();if(!session)throw new Error('O Supabase não retornou uma sessão autenticada.');await authorize(session);}
    catch(error){showGate(error.message||'Não foi possível entrar. Confira o e-mail e a senha.');}
    finally{setBusy(false);}
  });
  signOutInGate.addEventListener('click',signOut);
  if(headerSignOut)headerSignOut.addEventListener('click',signOut);
  async function start(){
    if(S.mode==='local'){
      setRole('local');
      try{await S.ready;await loadStaffPage();}
      catch(error){showGate(`Não foi possível iniciar o modo local: ${error.message}`,true);}
      return;
    }
    updateTeamTabs();
    showGate('Verificando sessão…');
    try{await S.ready;const session=await S.getSession();if(session)await authorize(session);else showGate();}
    catch(error){showGate(`Conexão com Supabase indisponível: ${error.message}`);}
  }
  start();
})();
