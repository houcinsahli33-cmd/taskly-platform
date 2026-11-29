/* Comportements visuels des pages admin; les mutations utilisent admin-settings.js + API securisee. */
(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const current = document.body?.dataset.workspacePage;
  const keys = ['email', 'facebook', 'instagram', 'twitter', 'linkedin'];
  const socials = {facebook:'Facebook', instagram:'Instagram', twitter:'X', linkedin:'LinkedIn'};
  const socialLink = value => {
    value = String(value||'').trim();
    try {
      const url=new URL(value);
      return url.protocol==='https:' && !url.username && !url.password && url.hostname.includes('.') && !/[\s<>]/.test(value) && value.length<=500 ? url.href : null;
    } catch {return null;}
  };
  function showPreview(publicSettings){
    const form=$('site-settings-form');if(!form)return;
    const emailField=form.elements.namedItem('email');
    const email=String(publicSettings?.email??emailField.value).trim();
    const emailValide=email.length<=254 && /^[^\s@<>]{1,64}@[^\s@<>]+\.[^\s@<>]{2,}$/.test(email);
    if(!publicSettings)emailField.setCustomValidity(email&&!emailValide?'Saisissez une adresse e-mail de contact valide.':'');
    const contact=$('t-preview-email');
    if(contact){
      contact.textContent=emailValide?email:'Adresse e-mail à renseigner';
      contact.removeAttribute('href');
      if(email===contact.textContent)contact.href='mailto:'+email;
    }
    const target=$('t-preview-social');if(!target)return;
    target.replaceChildren();let count=0;
    Object.entries(socials).forEach(([name,label])=>{
      const champ=form.elements.namedItem(name);
      const valeur=String(publicSettings?.[name]??champ.value).trim();
      const url=socialLink(valeur);
      if(!publicSettings)champ.setCustomValidity(valeur&&!url?'Utilisez une URL HTTPS publique sans identifiants.':'');
      if(!url)return;
      const link=document.createElement('a');
      const image=document.createElement('img');
      image.src='/images/icons/'+name+'.png';image.alt='';
      link.href=url;link.setAttribute('aria-label',label);link.title=label;link.target='_blank';link.rel='noopener noreferrer';
      link.append(image);target.append(link);count++;
    });
    if(!count){const placeholder=document.createElement('span');placeholder.className='t-admin-placeholder-social';placeholder.textContent='Liens à renseigner';target.append(placeholder);}
  }
  function sitePage(){
    const form=$('site-settings-form');if(!form)return;
    const fieldset=form.querySelector('fieldset');
    $('t-admin-year').textContent=String(new Date().getFullYear());
    form.addEventListener('input',()=>showPreview());
    form.addEventListener('change',()=>showPreview());
    $('site-settings-reload')?.addEventListener('click',async()=>{
      if(fieldset.disabled)return;
      const status=$('site-settings-status');
      fieldset.disabled=true;
      status.classList.remove('error');
      try {
        const {parametres}=await requeteAPI('/api/admin-settings/site');
        keys.forEach(key=>{form.elements.namedItem(key).value=parametres[key]||'';});
        showPreview();
        status.textContent='Dernières coordonnées enregistrées rechargées.';
      }
      catch(error){status.textContent=error.message;status.classList.add('error');}
      finally{fieldset.disabled=false;}
    });
    showPreview();
    let formCharge = !fieldset.disabled;
    // Les valeurs chargées ou enregistrées par site-settings.js rafraîchissent aussi l’aperçu.
    const observer=new MutationObserver(()=>{
      if(fieldset.disabled)return;
      formCharge=true;
      showPreview();
    });
    observer.observe(fieldset,{attributes:true,attributeFilter:['disabled']});
    if(!formCharge){
      // L’aperçu peut déjà montrer le pied de page public pendant le chargement du formulaire principal.
      requeteAPI('/api/site-settings').then(({parametres})=>{
        if(!formCharge && fieldset.disabled)showPreview(parametres);
      }).catch(()=>{});
    }
  }
  function text(id,value){const target=$(id);if(target)target.textContent=String(value===null||value===undefined||value===''?'—':value);}
  function accountDetails(compte){
    const name=[compte.prenom,compte.nom].filter(Boolean).join(' ').trim();
    const initials=[compte.prenom?.[0],compte.nom?.[0]].filter(Boolean).join('').toUpperCase();
    text('t-admin-name',name);text('t-admin-display-name',name);
    text('t-admin-avatar',initials);text('t-admin-display-email',compte.email);
    text('t-admin-display-role',compte.niveau==='principal'?'Administrateur principal':'Administrateur secondaire');
    const badge=$('t-admin-account-status');if(badge){const blocked=compte.statut_compte==='bloque';badge.textContent=blocked?'●  Compte desactive':'●  Compte actif';badge.classList.toggle('is-blocked',blocked);}
  }
  function accountPage(){
    const dialog=$('t-admin-account-dialog');if(!dialog)return;
    const names={profile:'Modifier mes informations',password:'Changer mon mot de passe',email:'Changer mon adresse e-mail'};
    document.querySelectorAll('[data-account-open]').forEach(button=>button.addEventListener('click',()=>{
      const pane=button.dataset.accountOpen;
      if(!Object.hasOwn(names,pane))return;
      document.querySelectorAll('[data-account-panel]').forEach(el=>{el.hidden=el.dataset.accountPanel!==pane;});
      text('t-admin-dialog-title',names[pane]);
      if(!dialog.open)dialog.showModal();
      dialog.querySelector(`[data-account-panel="${pane}"] input`)?.focus();
    }));
    dialog.querySelector('[data-account-close]')?.addEventListener('click',()=>dialog.close());
    dialog.addEventListener('click',event=>{if(event.target===dialog)dialog.close();});
    dialog.addEventListener('close',()=>{
      ['admin-password-old','admin-password-new','admin-password-repeat','admin-email-password','admin-email-code'].forEach(id=>{if($(id))$(id).value='';});
    });
    document.addEventListener('taskly:admin-account-loaded',event=>accountDetails(event.detail.compte));
    document.addEventListener('taskly:admin-saved',async event=>{
      if(event.detail.url==='/api/admin-settings/me'){
        try{const {compte}=await requeteAPI('/api/admin-settings/me');accountDetails(compte);}
        catch{/* message d'erreur gere par admin-settings.js */}
        dialog.close();
      }
    });
  }
  function applyAdminSearch(){
    const needle=String($('t-admin-search')?.value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim();
    document.querySelectorAll('#admin-admins-list .admin-settings-list-entry').forEach(row=>{
      const text=row.textContent.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
      row.hidden=!text.includes(needle);
    });
  }
  function adminsPage(){
    $('t-admin-search')?.addEventListener('input',applyAdminSearch);
    document.addEventListener('taskly:admin-list-loaded',event=>{
      const {admins=[],invitations=[],historique=[]}=event.detail;
      text('t-admin-count-total',admins.length);
      text('t-admin-count-active',admins.filter(a=>a.statut_compte==='actif').length);
      text('t-admin-count-invites',invitations.length);
      text('t-admin-count-history',historique.length);
      text('t-admin-list-caption',`${admins.length} compte${admins.length===1?'':'s'}`);
      text('t-admin-invite-caption',`${invitations.length} en attente`);
      applyAdminSearch();
    });
  }
  document.addEventListener('DOMContentLoaded',async()=>{
    await attendreSession();
    if(window.utilisateurCourant?.role!=='admin')return;
    if(current==='site')sitePage();
    if(current==='account')accountPage();
    if(current==='admins')adminsPage();
  });
})();
