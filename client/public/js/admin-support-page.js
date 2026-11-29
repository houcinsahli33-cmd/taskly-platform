'use strict';
// UI isolee de la rubrique Support. API requeteAPI fournit CSRF + cookies.
(() => {
 const $=id=>document.getElementById(id);
 const e=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#39;');
 const state={statut:'tous',recherche:'',tri:'recent',page:1,pagination:null,dialog:null,activeId:null,historyOpen:false,requis:{}};
 const demandesParPage=3;
 let lastFocus=null,seq=0,detailSeq=0,searchTimer=null,working=false;
 const statusNames={nouveau:'Nouveau',en_cours:'En cours',traite:'Traité'};
 const date=v=>{if(!v)return '—';const d=new Date(v);return isNaN(d.getTime())?'—':d.toLocaleDateString('fr-FR',{day:'numeric',month:'short',year:'numeric'});};
 const heure=v=>{if(!v)return '';const d=new Date(v);return isNaN(d.getTime())?'':d.toLocaleTimeString('fr-FR',{hour:'2-digit',minute:'2-digit'});};
 const badge=v=>`<span class="support-badge ${e(v)}">${e(statusNames[v]||v||'Inconnu')}</span>`;
 const id=v=>Number.isSafeInteger(Number(v))&&Number(v)>0?Number(v):0;
 function feedback(m,isError=false){const node=$('support-notice');node.textContent=m||'';node.style.color=isError?'#b13c36':'';}
 function initials(n){return String(n||'?').split(/\s+/).slice(0,2).map(w=>w[0]?.toUpperCase()||'').join('');}
 const icone=nom=>`<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><use href="/images/icons/client-workspace-actions.svg#${nom}"></use></svg>`;
 function avatar(anonyme,classe,nomAdmin){return `<span class="${classe}${anonyme?' support-avatar-anonyme':''}" aria-hidden="true">${nomAdmin?e(initials(nomAdmin)):icone('i-user')}</span>`;}
 function params(page=state.page){return new URLSearchParams({statut:state.statut,recherche:state.recherche,tri:state.tri,page:String(page)});}
 function toggleFilters(){
   document.querySelectorAll('[data-support-status]').forEach(b=>{b.classList.toggle('active',b.dataset.supportStatus===state.statut);b.setAttribute('aria-pressed',String(b.dataset.supportStatus===state.statut));});
   document.querySelectorAll('[data-support-card]').forEach(b=>b.classList.toggle('active',b.dataset.supportCard===state.statut));
 }
 async function lirePageAffichee(recherche){
   const pageAPI=n=>requeteAPI('/api/admin/support/messages?'+new URLSearchParams({...Object.fromEntries(recherche),page:String(n)}));
   const premierePage=await pageAPI(1);
   const tailleAPI=premierePage.pagination.taille;
   const pageDemandee=Number(recherche.get('page'));
   // Translate display offsets across the existing API page boundaries.
   const indexDemandee=(pageDemandee-1)*demandesParPage;
   const numeroAPI=Math.floor(indexDemandee/tailleAPI)+1;
   let data=numeroAPI===1?premierePage:await pageAPI(numeroAPI);
   const {total,taille}=data.pagination;
   const totalPages=Math.max(1,Math.ceil(total/demandesParPage));
   const page=Math.min(pageDemandee,totalPages);
   const index=(page-1)*demandesParPage;
   const premier=Math.floor(index/taille)+1;
   const decalage=index%taille;
   if(numeroAPI!==premier)data=premier===1?premierePage:await pageAPI(premier);
   let messages=data.messages.slice(decalage,decalage+demandesParPage);
   if(messages.length<demandesParPage&&index+messages.length<total){
     const suivante=await pageAPI(premier+1);
     messages=messages.concat(suivante.messages.slice(0,demandesParPage-messages.length));
   }
   return {...data,messages,pagination:{page,total,totalPages,taille:demandesParPage}};
 }
 async function load(){
   const current=++seq;const rows=$('support-rows');rows.innerHTML='<p class="support-loading" role="status">Chargement des messages…</p>';
   try{
    const data=await lirePageAffichee(params());
    if(current!==seq)return;
    state.pagination=data.pagination;
    for(const k of ['tous','nouveau','en_cours','traite']) {const target=$(k==='en_cours'?'support-en-cours':`support-${k==='tous'?'total':k}`);if(target)target.textContent=String(data.compteurs[k]??0);}
    $('support-list-total').textContent=String(data.messages.length);
    $('support-pagination-label').textContent=`(${data.pagination.total} élément${data.pagination.total!==1?'s':''}, ${demandesParPage} par page)`;
    $('support-page-number').textContent=`${data.pagination.page} / ${data.pagination.totalPages}`;
    $('support-prev').disabled=data.pagination.page<=1;
    $('support-next').disabled=data.pagination.page>=data.pagination.totalPages;
    state.page=data.pagination.page;
    rows.innerHTML=data.messages.length?data.messages.map(m=>{
      const anonyme=!m.user_id&&Number(m.email_compte)===0;
      const nom=anonyme?'Utilisateur anonyme':m.nom;
      const selected=state.activeId===id(m.id);
      return `<button type="button" class="support-ticket-row${selected?' support-selected':''}" data-support-examine="${id(m.id)}" aria-pressed="${selected}">
        ${avatar(anonyme,'support-ticket-avatar')}<span class="support-ticket-content"><strong>${e(nom)}</strong><time>${e(horodatage(m.created_at))}</time><span class="support-ticket-sub">${e(m.sujet)}</span></span>${badge(m.statut)}
      </button>`;
    }).join(''):'<p class="support-loading">Aucun message pour ces filtres.</p>';
    toggleFilters();
    if(data.messages.length && (!state.activeId || !data.messages.some(m=>id(m.id)===state.activeId))) examine(id(data.messages[0].id));
    else if(!data.messages.length){++detailSeq;state.activeId=null;state.dialog=null;emptyPane('Aucune demande avec ces filtres.');}
   }catch(err){if(current===seq){rows.innerHTML=`<p class="support-loading" role="alert">${e(err.message)}</p>`;feedback(err.message,true);}}
 }
 function modalFeedback(text,err=false){const el=$('support-modal-feedback');if(el){el.textContent=text;el.classList.toggle('error',err);}}
 function emptyPane(message='Sélectionnez une demande dans la liste à gauche.'){
   $('support-history')?.remove();$('support-dialog-root').innerHTML=`<div class="support-inline-empty"><strong>Demande de support</strong><p>${e(message)}</p></div><section class="support-detail-side support-inline-empty"><h3>${icone('i-help')} Détails de la demande</h3><p>Aucune demande sélectionnée.</p></section>`;
 }
 function close(){
   if(working)return;++detailSeq;state.dialog=null;state.activeId=null;
   emptyPane();document.querySelectorAll('.support-selected').forEach(row=>{row.classList.remove('support-selected');row.setAttribute('aria-pressed','false');});
   lastFocus?.focus?.();
 }
 function show(html){
   $('support-history')?.remove();
   $('support-dialog-root').innerHTML=html;
   const historique=$('support-history');
   if(historique){
     $('support-workspace').append(historique);
     historique.addEventListener('toggle',()=>{state.historyOpen=historique.open;});
   }
 }
 const emailLabels={sent:'E-mail accepté par le serveur SMTP',failed:'Échec de l’e-mail',unknown:'Résultat de l’e-mail non confirmé',sending:'E-mail en cours ou résultat non confirmé',pending:'E-mail en attente',unavailable:'E-mail indisponible · adresse non vérifiée'};
 const horodatage=v=>v?[date(v),heure(v)].filter(Boolean).join(', '):'—';
 const adminName=x=>[x.admin_prenom,x.admin_nom].filter(Boolean).join(' ')||'Administration';
 function history(d,nom,number){
   const tentatives=d.tentatives||[];
   const items=[
     {when:d.message.created_at,action:'Création de la demande',author:nom,detail:`Ouverture du dossier ${number}`,type:'creation'},
     ...(d.historique||[]).map(h=>({when:h.created_at,action:'Changement de statut',author:adminName(h),detail:`${statusNames[h.ancien_statut]||'—'} → ${statusNames[h.nouveau_statut]||'—'}`,type:'statut'})),
     ...(d.reponses||[]).map(r=>({when:r.created_at,action:'Réponse enregistrée',author:adminName(r),detail:r.sujet,type:'reponse'})),
     ...(d.reponses||[]).filter(r=>emailLabels[r.statut]&&!tentatives.some(t=>String(t.reponse_id)===String(r.id))).map(r=>({when:r.envoyee_at||r.created_at,action:emailLabels[r.statut],author:adminName(r),detail:r.sujet,type:'email'})),
     ...tentatives.map(t=>({when:t.terminee_at||t.created_at,action:emailLabels[t.statut],author:adminName(t),detail:`Réponse n° ${t.reponse_id}`,type:'email'})),
     ...(d.notes||[]).map(n=>({when:n.created_at,action:'Note interne ajoutée',author:adminName(n),detail:n.corps,type:'note'}))
   ].sort((a,b)=>new Date(a.when)-new Date(b.when));
   return `<details id="support-history" class="support-history-v3"${state.historyOpen?' open':''}>
     <summary><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.7"><path d="m12 3 9 5-9 5-9-5 9-5Zm-9 9 9 5 9-5M3 16l9 5 9-5"/></svg><span><strong>Historique administratif (${items.length})</strong><small>Suivi des actions, réponses et notes internes liées à cette demande.</small></span><span class="support-history-chevron" aria-hidden="true"></span></summary>
     <div class="support-history-content"><ol class="support-timeline">${items.map(item=>`<li data-event-type="${e(item.type)}"><strong>${e(item.action)}</strong><small>${e(horodatage(item.when))} · ${e(item.author)}</small></li>`).join('')}</ol>
       <div class="support-history-table" tabindex="0" aria-label="Tableau des événements"><table><thead><tr><th>Date et heure</th><th>Action</th><th>Auteur</th><th>Détails</th></tr></thead><tbody>${items.map(item=>`<tr><td>${e(horodatage(item.when))}</td><td>${e(item.action)}</td><td>${e(item.author)}</td><td>${e(item.detail)}</td></tr>`).join('')}</tbody></table></div></div>
   </details>`;
 }
 function renderDialog(d){
   const m=d.message;
   const anonyme=m.liaison_compte==='aucun',linked=m.liaison_compte==='identite_verifiee';
   const bloque=Boolean(m.compte_id)&&m.compte_statut==='bloque';
   const fullname=linked?[m.compte_prenom,m.compte_nom].filter(Boolean).join(' '):anonyme?'Utilisateur anonyme':m.nom;
   const roleLabel=m.compte_role==='artisan'?'Artisan':m.compte_role==='client'?'Client':'Visiteur';
   const accountLabel=bloque?'Bloqué':m.compte_statut==='actif'?(m.compte_email_verifie?'Actif':'E-mail non vérifié'):(m.compte_statut||'—');
   const warning={correspondance_email:'Un compte correspond à l’adresse renseignée. L’identité de l’expéditeur reste à confirmer.',ambigu:'Plusieurs profils correspondent à cette adresse. Aucun profil sélectionné.',indisponible:'Le rattachement au compte ne correspond plus à l’adresse du dossier.',aucun:'Visiteur sans compte Taskly associé.'}[m.liaison_compte];
   const reference='#SUP-'+String(id(m.id)).padStart(5,'0');
   const userBubble=`<article class="support-chat-message user"><div class="support-chat-meta">${avatar(anonyme,'support-chat-avatar')}<div><strong>${e(fullname)}</strong><time>${e(horodatage(m.created_at))}</time></div></div><p>${e(m.message)}</p></article>`;
   const replyBubbles=[...(d.reponses||[])].reverse().map(r=>`<article class="support-chat-message admin"><div class="support-chat-meta">${avatar(false,'support-chat-avatar',adminName(r))}<div><strong>${e(adminName(r))}</strong><time>${e(horodatage(r.created_at))}</time></div></div><p>${e(r.corps)}</p>
   ${emailLabels[r.statut]?`<small class="support-mail-state" data-state="${e(r.statut)}">${e(emailLabels[r.statut])}</small>`:''}${d.v3&&d.canaux.emailPossible&&['failed','pending'].includes(r.statut)?`<button type="button" class="support-retry-mail" data-retry-mail="${id(r.id)}">${r.statut==='pending'?'Envoyer l’e-mail':'Relancer l’e-mail'}</button>`:''}</article>`).join('');
   const canReply=d.v3&&(d.canaux.suiviPublic||d.canaux.emailPossible);
   const canalSuivi=linked&&!bloque?'Espace Support Taskly':'Suivi public vérifié';
   const canaux=d.canaux.emailAutomatique?`${d.canaux.suiviPublic?`${canalSuivi} + `:''}${d.canaux.emailPossible?'e-mail vérifié':'e-mail indisponible, adresse non vérifiée'}`:canalSuivi;
   const actions=`<footer class="support-dialog-footer"><div><button type="button" data-support-close>Fermer</button>${m.statut!=='en_cours'?`<button type="button" data-support-set-status="en_cours">${m.statut==='traite'?'Rouvrir':'Mettre en cours'}</button>`:''}${m.statut!=='traite'?`<button type="button" class="support-mark-treated" data-support-set-status="traite">Marquer comme traité</button>`:''}</div></footer>`;
   show(`<div class="support-dialog" role="region" aria-labelledby="support-dialog-title" tabindex="-1">
     <section class="support-dialog-body"><header class="support-dialog-header"><h2 id="support-dialog-title">${icone('i-chat')} Demande de support</h2><div class="support-dialog-top"><span class="support-reference">${reference}</span>${badge(m.statut)}</div></header><div class="support-chat-stream" tabindex="0" aria-label="Conversation">${userBubble}${replyBubbles}</div>
     ${canReply?`<form id="support-reply-form" class="support-compose"><label class="support-compose-label" for="support-reply-body">Répondre à cette demande</label><input id="support-reply-subject" type="hidden" value="${e(('Re : '+m.sujet).slice(0,160))}"><textarea id="support-reply-body" maxlength="5000" minlength="5" required placeholder="Rédigez votre réponse ici…"></textarea><div class="support-compose-bottom">${!linked||d.canaux.emailAutomatique?`<small class="support-channel">${e(canaux)}</small>`:''}${d.canaux.emailPossible&&!d.canaux.emailAutomatique?'<label class="support-email-option"><input id="support-reply-email" type="checkbox"> Envoyer aussi par e-mail</label>':''}<button type="submit" class="support-send" id="support-send-btn">${icone('i-send')} Envoyer la réponse</button></div></form>`:`<p class="support-caution">${d.v3?'Aucun canal de réponse disponible pour ce dossier.':'La migration du support V3 est requise pour enregistrer les réponses.'}</p>`}
     <p class="support-form-feedback" id="support-modal-feedback" role="status"></p>
     </section>
     <aside class="support-detail-side"><h3>${icone('i-help')} Détails de la demande</h3><div class="support-detail-scroll" tabindex="0" aria-label="Profil et notes internes"><div class="support-contact-identity">${avatar(anonyme,'support-chat-avatar')}<strong>${e(fullname)}</strong>${bloque?'<span class="support-account-blocked">Compte bloqué</span>':''}</div>
     <dl><dt>Source</dt><dd>${m.contexte==='artisan_activation'?'Activation artisan':linked?'Espace Support Taskly':'Support public'}</dd><dt>Adresse renseignée</dt><dd>${e(m.email)}${m.public_email_verified_at?'<small>Adresse confirmée pour le suivi</small>':''}</dd>
     <dt>Espace concerné</dt><dd><span class="support-role-chip">${e(roleLabel)}</span></dd>
     ${m.compte_id?`<dt>Inscription</dt><dd>${e(date(m.compte_inscription))}</dd><dt>État du compte</dt><dd>${e(accountLabel)}</dd>`:`<dt>Compte associé</dt><dd>${anonyme?'Aucun compte trouvé':'Association à confirmer'}</dd>`}
     ${bloque?`<dt>Date du blocage</dt><dd>${e(horodatage(m.compte_date_blocage))}</dd>`:''}<dt>Demande créée</dt><dd>${e(horodatage(m.created_at))}</dd><dt>Statut de la demande</dt><dd>${badge(m.statut)}</dd></dl>
     ${bloque?`<section class="support-block-reason"><h4>Motif du blocage</h4><p>${e(m.compte_motif_blocage||'Motif non renseigné')}</p></section>`:''}${warning?`<div class="support-caution"><strong>${anonyme?'Compte non associé':'Association à confirmer'}</strong><p>${e(warning)}</p></div>`:''}
     ${d.v3?`<details class="support-note-zone"><summary>Notes internes</summary><form id="support-note-form"><label for="support-note-body">Note interne (administration)</label><textarea id="support-note-body" required minlength="5" maxlength="5000" placeholder="Écrivez une note administrative…"></textarea><small>Visible uniquement dans l’administration.</small><button type="submit">Ajouter la note</button></form></details>`:''}</div>${actions}</aside>
   </div>${history(d,fullname,reference)}`);
 }
 const chemin=contactId=>`/api/admin/support/messages/${contactId}`;
 async function examine(contactId){
   if(!contactId||working)return;
   const current=++detailSeq;
   lastFocus=document.activeElement;state.activeId=contactId;state.dialog=null;state.historyOpen=false;state.requis={};
   document.querySelectorAll('[data-support-examine]').forEach(row=>{
     const selection=id(row.dataset.supportExamine)===contactId;
     row.classList.toggle('support-selected',selection);
     row.setAttribute('aria-pressed',String(selection));
   });
   show('<div class="support-dialog support-dialog-loading" role="status">Chargement du message… <button type="button" data-support-close>Fermer</button></div>');
   try{
     const d=await requeteAPI(chemin(contactId));
     if(current!==detailSeq)return;
     state.dialog=d;renderDialog(d);
   }catch(err){
     if(current===detailSeq)show(`<div class="support-dialog support-dialog-loading"><p role="alert">${e(err.message)}</p><button type="button" data-support-close>Fermer</button></div>`);
   }
 }

 async function action(suffix,payload,method,button,libelle,cle){
   if(!state.dialog||working)return false;
   const contactId=id(state.dialog.message.id);
   working=true;button.disabled=true;modalFeedback('Enregistrement…');
   try{
     const result=await requeteAPI(chemin(contactId)+suffix,{method,body:JSON.stringify(payload)});
     if(cle){
       delete state.requis[cle];
       const champ=$(cle==='reponse'?'support-reply-body':'support-note-body');
       if(champ)champ.value='';
     }
     const message=libelle(result);
     feedback(message);
     try {
       const item=await requeteAPI(chemin(contactId));
       if(state.activeId===contactId){state.dialog=item;renderDialog(item);modalFeedback(message);}
     } catch {
       modalFeedback(`${message} Actualisation du dossier indisponible.`);
     }
     return true;
   }catch(err){modalFeedback(err.message,true);return false;}
   finally{working=false;button.disabled=false;}
 }

 function identifiant(type,payload){
   const empreinte=JSON.stringify(payload);
   if(state.requis[type]?.empreinte!==empreinte)state.requis[type]={empreinte,cle:crypto.randomUUID()};
   return state.requis[type].cle;
 }

 async function mark(button){
   if(await action('',{statut:button.dataset.supportSetStatus},'PATCH',button,()=> 'Statut du message enregistré.'))await load();
 }
 async function send(form){
   if(!form.reportValidity())return;
   const payload={sujet:$('support-reply-subject').value,corps:$('support-reply-body').value,email:Boolean($('support-reply-email')?.checked)};
   const cle=identifiant('reponse',payload);
   await action('/reponses-internes',{...payload,cle},'POST',$('support-send-btn'),
     result=>['Réponse enregistrée.',emailLabels[result.email]].filter(Boolean).join(' '),'reponse');
 }
 async function note(form){
   if(!form.reportValidity())return;
   const payload={corps:$('support-note-body').value};
   const cle=identifiant('note',payload);
   await action('/notes',{...payload,cle},'POST',form.querySelector('button'),()=> 'Note interne enregistrée.','note');
 }
 async function retry(button){
   const replyId=id(button.dataset.retryMail);
   if(!replyId)return;
   await action(`/reponses/${replyId}/relancer-email`,{},'POST',button,
     result=>emailLabels[result.email]||'Aucun envoi à relancer.');
 }
 async function exportCSV(){
   const button=$('support-export');button.disabled=true;
   try {let page=1,pages=1,all=[];do{const data=await requeteAPI('/api/admin/support/messages?'+params(page));all.push(...data.messages);pages=data.pagination.totalPages;page++;if(pages>100)throw new Error('Export trop volumineux : utilisez des filtres plus précis.');}while(page<=pages);
     const csvValue=v=>{let s=String(v??'');if(/^[\s]*[=+\-@]/.test(s))s="'"+s;return '"'+s.replaceAll('"','""')+'"';};
     const lines=[['ID','Sujet','Nom','Email','Message','Statut','Recu le','Traite le'],...all.map(m=>[m.id,m.sujet,m.nom,m.email,m.message,statusNames[m.statut]||m.statut,m.created_at,m.date_traitement])];
     const blob=new Blob(['\uFEFF'+lines.map(cols=>cols.map(csvValue).join(';')).join('\r\n')],{type:'text/csv;charset=utf-8;'}),link=document.createElement('a');const url=URL.createObjectURL(blob);link.href=url;link.download='taskly-support.csv';document.body.append(link);link.click();link.remove();URL.revokeObjectURL(url);
     feedback(`${all.length} messages exportés (filtres appliqués).`);
   }catch(err){feedback(err.message,true);}finally{button.disabled=false;}
 }
 document.addEventListener('DOMContentLoaded',async()=>{
   await attendreSession();if(window.utilisateurCourant?.role!=='admin')return;
   document.querySelectorAll('[data-support-status],[data-support-card]').forEach(btn=>btn.addEventListener('click',()=>{state.statut=btn.dataset.supportStatus||btn.dataset.supportCard;state.page=1;state.activeId=null;toggleFilters();load();}));
   $('support-search').addEventListener('input',ev=>{clearTimeout(searchTimer);searchTimer=setTimeout(()=>{state.recherche=ev.target.value.trim();state.page=1;load();},250);});
   $('support-sort').addEventListener('change',ev=>{state.tri=ev.target.value;state.page=1;load();});
   $('support-prev').addEventListener('click',()=>{if(state.pagination?.page>1){state.page--;load();}});
   $('support-next').addEventListener('click',()=>{if(state.pagination?.page<state.pagination?.totalPages){state.page++;load();}});
   $('support-export').addEventListener('click',exportCSV);
   $('support-rows').addEventListener('click',ev=>{const btn=ev.target.closest('[data-support-examine]');if(btn)examine(id(btn.dataset.supportExamine));});
   const root=$('support-workspace');root.addEventListener('click',ev=>{
     const button=ev.target.closest('button');
     if(!button)return;
     if(button.hasAttribute('data-support-close'))close();
     else if(button.hasAttribute('data-support-set-status'))mark(button);
     else if(button.hasAttribute('data-retry-mail'))retry(button);
   });
   document.addEventListener('keydown',ev=>{if(ev.key==='Escape'&&state.activeId)close();});
   root.addEventListener('submit',ev=>{
     if(ev.target.id==='support-reply-form'){ev.preventDefault();send(ev.target);}
     if(ev.target.id==='support-note-form'){ev.preventDefault();note(ev.target);}
   });
   await load();
 });
})();
