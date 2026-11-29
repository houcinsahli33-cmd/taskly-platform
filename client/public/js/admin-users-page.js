/* Page Utilisateurs uniquement : la navigation et les autres rubriques admin ne sont pas modifiées. */
(() => {
  'use strict';
  const etat = {page: 1, limite: 6, recherche: '', statut: 'tous', role: 'tous', tri: 'recent'};
  let numeroRequete = 0;
  let minuterieRecherche;

  const element = (id) => document.getElementById(id);
  const nombre = (valeur) => Number.isFinite(Number(valeur)) ? Number(valeur) : 0;
  const icone = nom => `<svg class="users-ui-icon" aria-hidden="true" focusable="false"><use href="#users-ui-${nom}"></use></svg>`;
  const roleLibelle = {client:'Client', artisan:'Artisan', admin:'Admin'};
  const statuts = {bloque:'Bloqué', non_traite:'Non traité', nouveau:'Nouveau', actif:'Actif'};
  let boutonMenu;
  let boutonDetails;

  function initiales(utilisateur) {
    const nom = String(utilisateur.nom || '').trim();
    const prenom = String(utilisateur.prenom || '').trim();
    return echapperHTML((prenom[0] || nom[0] || '?').toUpperCase() + (nom[0] && prenom[0] ? nom[0].toUpperCase() : ''));
  }

  function statutAffiche(utilisateur) {
    if (utilisateur.statut_compte === 'bloque') return 'bloque';
    if (utilisateur.role === 'artisan' && utilisateur.verification_statut === 'en_attente') return 'non_traite';
    const inscription = new Date(utilisateur.created_at).getTime();
    const maintenant = Date.now();
    if (inscription <= maintenant && inscription >= maintenant - 7 * 86400000) return 'nouveau';
    return utilisateur.statut_compte === 'actif' ? 'actif' : 'inconnu';
  }

  const dateInscription = valeur => valeur ? formatDateHeure(valeur) : '—';

  function actionsPour(utilisateur) {
    const id = echapperHTML(utilisateur.id);
    if (utilisateur.role === 'admin') return '<span class="admin-users-protected">Protégé</span>';
    if (utilisateur.role === 'artisan') {
      return `<button type="button" class="admin-users-action" data-examine-user="${id}">${icone('file')} Examiner le dossier</button>`;
    }
    return utilisateur.statut_compte === 'bloque'
      ? `<button type="button" class="admin-users-action" data-unblock-user="${id}">${icone('check')} Débloquer</button>`
      : `<button type="button" class="admin-users-action danger" data-open-block="${id}">${icone('block')} Bloquer</button>`;
  }

  function ligneUtilisateur(utilisateur) {
    const nom = echapperHTML(nomComplet(utilisateur));
    const role = String(utilisateur.role || '').toLowerCase();
    const roleIcone = role === 'artisan' ? 'briefcase' : role === 'admin' ? 'group' : 'person';
    const couleur = ['admin','client','artisan'].includes(role) ? role : '';
    const statut = statutAffiche(utilisateur);
    const id = echapperHTML(utilisateur.id);
    return `<tr role="row">
      <td><div class="admin-users-person"><span class="admin-users-avatar" aria-hidden="true">${initiales(utilisateur)}</span><span class="admin-users-person-text"><strong>${nom}</strong></span></div></td>
      <td class="admin-users-email"><span class="users-ref-cell-icon">${icone('mail')} <span>${echapperHTML(utilisateur.email || '—')}</span></span></td>
      <td><span class="admin-users-role ${couleur}">${icone(roleIcone)} ${echapperHTML(roleLibelle[role] || role || '—')}</span></td>
      <td><span class="admin-users-account-status ${statut}"${statut==='non_traite'?' title="Dossier artisan en attente de vérification"':statut==='nouveau'?' title="Inscrit au cours des sept derniers jours"':''}><span class="admin-users-status-dot" aria-hidden="true"></span>${statuts[statut] || 'Indisponible'}</span></td>
      <td class="admin-users-date"><span class="users-ref-cell-icon">${icone('calendar')} <span>${echapperHTML(dateInscription(utilisateur.created_at))}</span></span></td>
      <td><div class="users-ref-row-actions">${actionsPour(utilisateur)}<button type="button" class="users-ref-more" data-users-more="${id}" aria-controls="admin-users-action-menu" aria-expanded="false" aria-label="Actions pour ${nom}">${icone('dots')}</button></div></td>
    </tr>`;
  }

  function tableUtilisateurs(utilisateurs) {
    if (!utilisateurs.length) {
      return `<div class="admin-users-empty"><strong>Aucun utilisateur trouvé.</strong><p>Essayez d’autres critères de recherche ou de filtrage.</p><button type="button" id="admin-users-reset" class="btn small outline">Effacer les filtres</button></div>`;
    }
    return `<div class="table-wrap admin-users-table-wrap"><table class="admin-users-table" role="table">
      <thead role="rowgroup"><tr role="row"><th scope="col">Utilisateur</th><th scope="col">E-mail</th><th scope="col">Rôle</th><th scope="col">Statut</th><th scope="col">Inscription</th><th scope="col">Actions</th></tr></thead>
      <tbody role="rowgroup">${utilisateurs.map(ligneUtilisateur).join('')}</tbody>
    </table></div>`;
  }

  function majBoutonsFiltres() {
    document.querySelectorAll('[data-users-status]').forEach((bouton) => {
      const choisi = bouton.dataset.usersStatus === etat.statut;
      bouton.classList.toggle('is-selected', choisi);
      bouton.setAttribute('aria-pressed', String(choisi));
    });
  }

  function rendrePagination(page, pages, total, longueur) {
    const debut = total ? (page - 1) * etat.limite + 1 : 0;
    const fin = total ? debut + longueur - 1 : 0;
    element('admin-users-page-info').textContent = `${debut} – ${fin} sur ${total} utilisateur${total > 1 ? 's' : ''}`;
    const fenetre = page < 3 ? [1, 2, 3] : [page - 1, page, page + 1];
    const numeros = [...new Set([1, ...fenetre, pages])].filter(n=>n>=1&&n<=pages).sort((a,b)=>a-b);
    element('admin-users-page-numbers').innerHTML = numeros.map((n,i)=>{
      const separation = i && n>numeros[i-1]+1 ? '<span aria-hidden="true">…</span>' : '';
      return separation + `<button type="button" class="admin-users-page-button" data-users-page="${n}" aria-label="Page ${n}"${n===page?' aria-current="page"':''}>${n}</button>`;
    }).join('');
    element('admin-users-previous').disabled = page <= 1;
    element('admin-users-next').disabled = page >= pages;
    element('admin-users-pagination').hidden = false;
  }

  function fermerMenu() {
    const menu = element('admin-users-action-menu');
    if (menu.matches(':popover-open')) menu.hidePopover();
    boutonMenu?.setAttribute('aria-expanded','false');
  }

  function afficherMenu(bouton) {
    const utilisateur = adminUtilisateurs.find(u=>String(u.id)===bouton.dataset.usersMore);
    if (!utilisateur) return;
    const menu = element('admin-users-action-menu');
    const memeBouton = boutonMenu===bouton && menu.matches(':popover-open');
    fermerMenu();
    if (memeBouton) return;
    boutonMenu = bouton;
    menu.innerHTML = `<button type="button" data-users-details>${icone('person')} Consulter les informations</button>${utilisateur.role==='admin'?'':actionsPour(utilisateur)}`;
    menu.showPopover();
    const ancre = bouton.getBoundingClientRect();
    const largeur = menu.offsetWidth, hauteur = menu.offsetHeight;
    menu.style.left = `${Math.max(8, Math.min(ancre.right-largeur, window.innerWidth-largeur-8))}px`;
    menu.style.top = `${ancre.bottom+hauteur+8 <= window.innerHeight ? ancre.bottom+5 : Math.max(8, ancre.top-hauteur-5)}px`;
    bouton.setAttribute('aria-expanded','true');
    menu.querySelector('button').focus();
  }

  function consulterInformations(utilisateur) {
    const informations = [
      ['Utilisateur',nomComplet(utilisateur)],['E-mail',utilisateur.email],
      ['Rôle',roleLibelle[utilisateur.role] || utilisateur.role],
      ['État du compte',statuts[utilisateur.statut_compte] || utilisateur.statut_compte],
      ['Inscription',dateInscription(utilisateur.created_at)]
    ];
    if (utilisateur.role==='artisan') {
      const dossier={en_attente:'En attente',a_completer:'À compléter',approuve:'Approuvé',refuse:'Refusé'};
      informations.push(['Dossier artisan',dossier[utilisateur.verification_statut] || '—']);
    }
    if (utilisateur.motif_blocage) informations.push(['Motif du blocage',utilisateur.motif_blocage]);
    if (utilisateur.date_blocage) informations.push(['Date du blocage',dateInscription(utilisateur.date_blocage)]);
    element('admin-users-details-content').innerHTML=informations.map(([libelle,valeur])=>
      `<dt>${libelle}</dt><dd>${echapperHTML(valeur || '—')}</dd>`).join('');
    boutonDetails=boutonMenu;
    element('admin-users-details').showModal();
  }

  async function chargerCompteurs() {
    try {
      const {statistiques} = await requeteAPI('/api/admin/stats');
      for (const [id,cle] of [['all','totalUsers'],['clients','totalClients'],['artisans','totalArtisans']]) {
        const valeur = statistiques?.[cle];
        if (valeur!=null && Number.isSafeInteger(Number(valeur)) && Number(valeur)>=0) {
          element('admin-users-stat-'+id).textContent=Number(valeur).toLocaleString('fr-FR');
        }
      }
    } catch (_) { /* Les compteurs restent indisponibles si leur API échoue. */ }
  }

  async function chargerListe() {
    const cible = element('admin-users-table');
    if (!cible) return;
    fermerMenu();
    const requeteCourante = ++numeroRequete;
    const pagination = element('admin-users-pagination');
    const compteur = element('admin-users-count');
    cible.setAttribute('aria-busy', 'true');
    cible.classList.add('is-loading');
    compteur.textContent = 'Chargement…';
    const params = new URLSearchParams({
      page: String(etat.page), limite: String(etat.limite), recherche: etat.recherche,
      statut: etat.statut, role: etat.role, tri: etat.tri
    });
    try {
      const reponse = await requeteAPI(`/api/admin/users?${params}`);
      if (requeteCourante !== numeroRequete) return;
      const utilisateurs = Array.isArray(reponse.utilisateurs) ? reponse.utilisateurs : [];
      adminUtilisateurs = utilisateurs; // Liste courante utilisée par la modale de blocage existante.
      const total = nombre(reponse.total);
      const pages = Math.max(1, nombre(reponse.pages));
      const page = Math.max(1, nombre(reponse.page));
      etat.page = page;
      cible.innerHTML = tableUtilisateurs(utilisateurs);
      compteur.textContent = `${total} utilisateur${total > 1 ? 's' : ''}`;
      rendrePagination(page, pages, total, utilisateurs.length);
      element('admin-users-reset')?.addEventListener('click', reinitialiserFiltres);
    } catch (erreur) {
      if (requeteCourante !== numeroRequete) return;
      adminUtilisateurs = [];
      cible.innerHTML = etatVide(erreur.message || 'Impossible de charger les utilisateurs.');
      compteur.textContent = 'Indisponible';
      pagination.hidden = true;
    } finally {
      if (requeteCourante === numeroRequete) {
        cible.setAttribute('aria-busy', 'false');
        cible.classList.remove('is-loading');
      }
    }
  }

  function reinitialiserFiltres() {
    etat.page = 1;
    etat.recherche = '';
    etat.role = 'tous';
    etat.statut = 'tous';
    etat.tri = 'recent';
    element('admin-users-search').value = '';
    element('admin-users-role').value = 'tous';
    element('admin-users-sort').value = 'recent';
    clearTimeout(minuterieRecherche);
    majBoutonsFiltres();
    chargerListe();
  }

  function mettreAjourFiltre(champ, valeur) {
    clearTimeout(minuterieRecherche);
    etat[champ] = valeur;
    etat.page = 1;
    majBoutonsFiltres();
    chargerListe();
  }

  // Remplace le rendu générique UNIQUEMENT sur users.html.
  // Les boutons « Examiner », « Bloquer » et « Débloquer » conservent leurs gestionnaires existants.
  chargerUtilisateursAdmin = chargerListe;
  document.addEventListener('DOMContentLoaded', async ()=>{
    await attendreSession();
    if(window.utilisateurCourant?.role==='admin')chargerCompteurs();
  });

  element('admin-users-table').addEventListener('click', event=>{
    const bouton=event.target.closest('[data-users-more]');
    if(bouton)afficherMenu(bouton);
  });
  const menu=element('admin-users-action-menu');
  menu.addEventListener('toggle',()=>{
    if(!menu.matches(':popover-open'))boutonMenu?.setAttribute('aria-expanded','false');
  });
  menu.addEventListener('keydown',event=>{
    if(event.key!=='Escape')return;
    fermerMenu();
    boutonMenu?.focus();
  });
  window.addEventListener('resize',fermerMenu);
  menu.addEventListener('click',event=>{
    const bouton=event.target.closest('button');
    if(!bouton)return;
    fermerMenu();
    if(!bouton.hasAttribute('data-users-details'))return;
    const utilisateur=adminUtilisateurs.find(u=>String(u.id)===boutonMenu?.dataset.usersMore);
    if(utilisateur)consulterInformations(utilisateur);
  });
  element('admin-users-details').addEventListener('close',()=>boutonDetails?.focus());

  document.querySelectorAll('[data-users-status]').forEach((bouton) => {
    bouton.addEventListener('click', () => mettreAjourFiltre('statut', bouton.dataset.usersStatus));
  });
  element('admin-users-role').addEventListener('change', (event) => mettreAjourFiltre('role', event.target.value));
  element('admin-users-sort').addEventListener('change', (event) => mettreAjourFiltre('tri', event.target.value));
  element('admin-users-search').addEventListener('input', (event) => {
    clearTimeout(minuterieRecherche);
    etat.recherche = event.target.value.trim();
    etat.page = 1;
    // Invalide immédiatement une ancienne réponse pendant que la saisie continue.
    numeroRequete++;
    minuterieRecherche = setTimeout(chargerListe, 280);
  });
  element('admin-users-previous').addEventListener('click', () => {
    if (etat.page <= 1) return;
    etat.page--;
    chargerListe();
  });
  element('admin-users-next').addEventListener('click', () => {
    if (element('admin-users-next').disabled) return;
    etat.page++;
    chargerListe();
  });
  element('admin-users-page-numbers').addEventListener('click',event=>{
    const bouton=event.target.closest('[data-users-page]');
    if(!bouton||bouton.hasAttribute('aria-current'))return;
    etat.page=Number(bouton.dataset.usersPage);
    chargerListe();
  });
})();
