(function(){
  const buttons=document.querySelectorAll('[data-install-app]');
  let deferredPrompt=null,modal=null,returnFocus=null;
  const ua=navigator.userAgent||'';
  const isIOS=/iPhone|iPad|iPod/i.test(ua)||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
  const isInApp=/WhatsApp|Instagram|FBAN|FBAV|FB_IAB|Messenger/i.test(ua);
  const isSafari=/Safari/i.test(ua)&&!/CriOS|FxiOS|EdgiOS|OPiOS|Chrome|Chromium/i.test(ua);
  const standalone=()=>window.matchMedia?.('(display-mode: standalone)').matches||navigator.standalone===true;
  const hideButtons=()=>document.querySelectorAll('[data-install-app]').forEach(button=>button.classList.add('hidden'));
  if(standalone())hideButtons();

  function toast(message){
    let el=document.querySelector('#installAppToast');
    if(!el){el=document.createElement('div');el.id='installAppToast';el.className='install-app-toast';el.setAttribute('role','status');el.setAttribute('aria-live','polite');document.body.append(el);}
    el.textContent=message;el.classList.add('is-visible');clearTimeout(toast.timer);toast.timer=setTimeout(()=>el.classList.remove('is-visible'),3500);
  }
  function closeModal(){if(!modal)return;modal.remove();modal=null;if(returnFocus?.isConnected)returnFocus.focus();}
  function addStep(list,text){const item=document.createElement('li');item.textContent=text;list.append(item);}
  function showInstructions(button){
    closeModal();returnFocus=button;
    const appName=button.dataset.appName||'Jantinha do Quintal';
    const overlay=document.createElement('div');overlay.className='install-app-overlay';overlay.setAttribute('role','presentation');
    const dialog=document.createElement('section');dialog.className='install-app-dialog';dialog.setAttribute('role','dialog');dialog.setAttribute('aria-modal','true');dialog.setAttribute('aria-labelledby','installAppTitle');
    const close=document.createElement('button');close.type='button';close.className='install-app-close';close.setAttribute('aria-label','Fechar instruções');close.textContent='×';
    const eyebrow=document.createElement('p');eyebrow.className='eyebrow';eyebrow.textContent='INSTALAÇÃO';
    const title=document.createElement('h2');title.id='installAppTitle';title.textContent=`Instalar ${appName}`;
    const steps=document.createElement('ol');steps.className='install-app-steps';
    if(isInApp){
      const warning=document.createElement('p');warning.className='install-app-warning';warning.textContent=`Abra este link no ${isIOS?'Safari (iPhone/iPad)':'Chrome (Android)'} para instalar o app.`;dialog.append(warning);
    }
    const copyRow=document.createElement('div');copyRow.className='install-app-copy hidden';
    if(isIOS){
      if(isSafari){
        addStep(steps,'No Safari, toque em Compartilhar (quadrado com seta para cima).');
        addStep(steps,'Toque em “Adicionar à Tela de Início”.');
        addStep(steps,'Confirme em “Adicionar”.');
      }else{
        addStep(steps,'Copie o link e abra-o no Safari.');
        const copy=document.createElement('button');copy.type='button';copy.className='button button-secondary';copy.textContent='Copiar link';
        copy.addEventListener('click',async()=>{try{await navigator.clipboard.writeText(location.href);copy.textContent='Link copiado';}catch(error){copyRow.classList.remove('hidden');copyRow.querySelector('input').focus();copyRow.querySelector('input').select();copy.textContent='Selecione e copie o link';}});
        const field=document.createElement('input');field.type='url';field.readOnly=true;field.value=location.href;field.setAttribute('aria-label','Link do painel');copyRow.append(field);copyRow.classList.remove('hidden');copyRow.append(copy);dialog.append(copyRow);
        addStep(steps,'No Safari, toque em Compartilhar e depois em “Adicionar à Tela de Início”.');
        addStep(steps,'Confirme em “Adicionar”.');
      }
    }else{
      addStep(steps,'No menu ⋮ do Chrome ou Edge, toque em “Instalar aplicativo” ou “Adicionar à tela inicial”.');
      addStep(steps,'Confirme a instalação.');
    }
    dialog.append(eyebrow,title,steps);
    if(appName.includes('Garçom')||appName.includes('Cozinha')){const note=document.createElement('p');note.className='install-app-note';note.textContent='No iPhone, toque na tela ao abrir o app para liberar o bipe dos alertas.';dialog.append(note);}
    const done=document.createElement('button');done.type='button';done.className='button button-primary button-wide';done.textContent='Entendi';dialog.append(done);
    overlay.append(dialog);document.body.append(overlay);modal=overlay;
    close.addEventListener('click',closeModal);dialog.prepend(close);done.addEventListener('click',closeModal);
    overlay.addEventListener('click',event=>{if(event.target===overlay)closeModal();});
    dialog.querySelector('.install-app-close').focus();
  }
  function addLoginButton(){
    document.querySelectorAll('.auth-gate-card').forEach(card=>{
      if(card.querySelector('[data-install-app]'))return;
      const source=document.querySelector('.topbar [data-install-app]');if(!source)return;
      const clone=source.cloneNode(true);clone.classList.add('auth-gate-install-button');
      const form=card.querySelector('#authGateForm');if(form)card.insertBefore(clone,form);else card.append(clone);
    });
  }
  addLoginButton();
  new MutationObserver(addLoginButton).observe(document.body,{childList:true,subtree:true});
  window.addEventListener('beforeinstallprompt',event=>{event.preventDefault();deferredPrompt=event;});
  window.addEventListener('appinstalled',()=>{deferredPrompt=null;hideButtons();toast('App instalado neste dispositivo.');});
  document.addEventListener('click',async event=>{
    const button=event.target.closest('[data-install-app]');if(!button)return;
    if(standalone()){hideButtons();return;}
    if(deferredPrompt){
      const prompt=deferredPrompt;deferredPrompt=null;
      try{await prompt.prompt();const choice=await prompt.userChoice;if(choice?.outcome==='accepted')hideButtons();else showInstructions(button);}
      catch(error){showInstructions(button);}
    }else showInstructions(button);
  });
  document.addEventListener('keydown',event=>{if(event.key==='Escape'&&modal)closeModal();});
})();
