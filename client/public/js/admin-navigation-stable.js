/* Le menu original reste dans le document parent. La rubrique intégrale reste
   dans son propre document, sans déplacer ni recompiler ses scripts métier. */
(() => {
  'use strict';
  const iframe = document.getElementById('taskly-admin-content-frame');
  if (!iframe) return;
  const titreRubrique = document.getElementById('taskly-admin-section');
  const pages = new Set(['overview','users','reports','contacts','services','verification','account','admins','site']);
 pages.add('taskly-mail');
  const pathMatch = location.pathname.match(/^(.*\/dashboard\/)([^/]+)$/);
  if (!pathMatch || !pages.has(pathMatch[2])) return;
  const base = pathMatch[1];
  let selected = location.pathname + location.search;
  let lastDoc = null;

  const validated = input => {
    try {
      const target = new URL(input, location.href);
      const match = target.pathname.startsWith(base) ? target.pathname.slice(base.length) : '';
      return target.origin === location.origin && pages.has(match) ? target : null;
    } catch { return null; }
  };
  const canonical = url => {
    const clean = new URL(url.href);
    clean.searchParams.delete('taskly_embed');
    return clean.pathname + clean.search + clean.hash;
  };
  const embedded = url => {
    const copy = new URL(url.href);
    copy.searchParams.set('taskly_embed','1');
    return copy.href;
  };
  const currentPage = url => url.pathname.slice(base.length);
  const selectedNav = url => {
    const page = currentPage(url);
    document.body.dataset.workspacePage = page;
    document.querySelectorAll('.admin-sidebar [data-admin-tab]').forEach(link => {
      const active = link.dataset.adminTab === page;
      link.classList.toggle('active',active);
      if (active) link.setAttribute('aria-current','page');
      else link.removeAttribute('aria-current');
      const libelle = active && titreRubrique && link.querySelector('span')?.textContent;
      if (libelle) titreRubrique.textContent = libelle.replace("d'ensemble","d’ensemble");
    });
  };
  const navigate = (input, historyAction='push') => {
    const url = validated(input);
    if(!url) return false;
    const clean = canonical(url);
    if(historyAction === 'push' && clean !== selected) history.pushState(null,'',clean);
    if(historyAction === 'replace' && clean !== selected) history.replaceState(null,'',clean);
    selected = clean;
    selectedNav(url);
    iframe.src = embedded(url);
    return true;
  };
  const allowedClick = (event, link) => {
    if(event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return false;
    if(link.hasAttribute('download') || (link.target && link.target !== '_self')) return false;
    return true;
  };
  const intercepterNavigation = (event,link) => {
    if(!link || !allowedClick(event,link)) return;
    const url = validated(link.href);
    if(!url) return;
    event.preventDefault();
    navigate(url);
  };
  document.querySelector('.admin-sidebar')?.addEventListener('click', event => {
    intercepterNavigation(event,event.target.closest('a[data-admin-tab]'));
  });
  const accueil = document.getElementById('taskly-admin-home');
  accueil?.addEventListener('click', event=>intercepterNavigation(event,accueil));

  const nomAdmin = document.getElementById('taskly-admin-name');
  const photoAdmin = document.getElementById('taskly-admin-photo');
  function afficherProfil(user) {
    if (user?.role!=='admin' || !nomAdmin || !photoAdmin) return;
    nomAdmin.textContent = [user.prenom,user.nom].filter(Boolean).join(' ').trim() || 'Administrateur';
    photoAdmin.hidden = true;
    if (typeof user.photo_profil!=='string' || !user.photo_profil.trim()) return;
    try {
      const photo = new URL(user.photo_profil,location.href);
      if (photo.origin!==location.origin || !['http:','https:'].includes(photo.protocol)) return;
      photoAdmin.src = photo.href;
      if (photoAdmin.complete && photoAdmin.naturalWidth) photoAdmin.hidden = false;
    } catch (_) { /* Le pictogramme du compte reste visible. */ }
  }
  if (nomAdmin && photoAdmin) {
    photoAdmin.addEventListener('load',()=>{photoAdmin.hidden=false;});
    photoAdmin.addEventListener('error',()=>{photoAdmin.hidden=true;});
    document.addEventListener('DOMContentLoaded',async()=>afficherProfil(await attendreSession()));
  }
  iframe.addEventListener('load', () => {
    let doc, innerURL;
    try {doc = iframe.contentDocument; innerURL = new URL(iframe.contentWindow.location.href);}
    catch { location.assign(selected); return; }
    if(innerURL.protocol === 'about:') return;
    if(!doc || innerURL.origin !== location.origin) {location.assign(selected);return;}
    const target = validated(innerURL);
    // Repli si un navigateur ne transmet pas Sec-Fetch-Dest lors d'une
    // redirection JavaScript déclenchée depuis la rubrique.
    if(doc.body?.dataset?.tasklyShell === '1' && target) {iframe.src=embedded(target);return;}
    if(!target) {
      // Si la session expire, une connexion ne doit pas se retrouver dans l'iframe.
      location.assign(innerURL.href);
      return;
    }
    if(!doc.querySelector('main.admin-layout > .admin-content')) {
      // Réponse de refus / session expirée : le serveur reste l'autorité.
      return;
    }
    if(doc !== lastDoc) {
      doc.addEventListener('click', event => {
        const link = event.target.closest('a[href]');
        if(!link || !allowedClick(event,link))return;
        const url=validated(link.href);
        if(!url)return;
        event.preventDefault();
        navigate(url);
      },true);
      if (nomAdmin) doc.addEventListener('taskly:admin-saved', event=>{
        if (event.detail?.url==='/api/admin-settings/me') {
          requeteAPI('/api/auth/me').then(({utilisateur})=>afficherProfil(utilisateur)).catch(()=>{});
        }
      });
      lastDoc=doc;
    }
    const clean=canonical(target);
    if(clean !== selected) {
      // Les redirections JS existantes (ex. Examiner un artisan) fonctionnent
      // dans l'iframe, sans toucher aux scripts métier.
      history.pushState(null,'',clean);
      selected=clean;
    }
    selectedNav(target);
    document.title=doc.title || document.title;
  });
  addEventListener('popstate', () => navigate(location.href,'none'));
  const initial = validated(location.href);
  if(initial) navigate(initial,'none');
})();
