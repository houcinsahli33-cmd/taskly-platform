'use strict';
const path=require('path');
const fs=require('node:fs/promises');
const sidebarTemplate=require('node:fs').readFileSync(path.join(__dirname,'../../client/private/admin-sidebar.html'),'utf8');
const {verifierConnexion,verifierAdmin}=require('../middleware/authMiddleware');
const pages={client:['accueil','demandes','profil','support'],artisan:['accueil','demandes','avis','profil','support'],admin:['overview','users','reports','contacts','services','verification','account','admins','site']};
if(process.env.TASKLY_CHAT_WORKSPACE_ENABLED==='true'){pages.client.push('messagerie');pages.artisan.push('messagerie');}
if(process.env.TASKLY_MAIL_PILOT_ENABLED==='true')pages.admin.push('taskly-mail');
function barreLaterale(page){
 let sidebar=sidebarTemplate;
 if(pages.admin.includes('taskly-mail')){
  sidebar=sidebar.replace('<button type="button" class="admin-nav-logout"', '<a data-admin-tab="taskly-mail" href="taskly-mail"><svg aria-hidden="true" viewBox="0 0 24 24"><use href="/images/icons/client-workspace-actions.svg#i-mail"></use></svg><span>Taskly Mail</span></a><button type="button" class="admin-nav-logout"');
 }
 return sidebar.replace(`<a data-admin-tab="${page}"`,`<a class="active" aria-current="page" data-admin-tab="${page}"`);
}

// Load the original shared sidebar styles in their existing order on every route.
const shellStyles=['style.css','admin-settings.css','admin-integrated.css','admin-forms.css',
 'admin-workspace.css','taskly-workspace-forms.css','workspace-pro.css','admin-users-page.css',
 'admin-polish.css?v=3','admin-navigation-stable.css?v=topbar-1'];

function enteteAdmin(titre){
 return `<header class="admin-topbar" id="taskly-admin-topbar">
  <nav class="admin-topbar-breadcrumb" aria-label="Fil d’Ariane">
    <a href="overview" id="taskly-admin-home"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#nav-home"></use></svg>Accueil</a>
    <span class="admin-topbar-divider" aria-hidden="true">/</span>
    <span id="taskly-admin-section" aria-current="location">${titre}</span>
  </nav>
  <span class="admin-topbar-profile">
    <span class="admin-topbar-avatar" aria-hidden="true"><svg viewBox="0 0 24 24"><use href="#nav-user"></use></svg><img id="taskly-admin-photo" alt="" hidden></span>
    <span id="taskly-admin-name">Administrateur</span>
  </span>
 </header>`;
}
function preparerCadreAdmin(original) {
 const page=original.match(/<body\b[^>]*\bdata-workspace-page="([a-z-]+)"/i)?.[1];
 const title=original.match(/<title>[^<]*<\/title>/i)?.[0];
 if(!pages.admin.includes(page)||!title)throw Error('Structure de rubrique administrateur inconnue.');
 const styles=shellStyles.map(file=>`<link rel="stylesheet" href="/css/${file}">`).join('');
 return '<!DOCTYPE html>\n<html lang="fr"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">'+title+
  '<link rel="icon" type="image/svg+xml" href="/images/icons/favicon.svg">'+styles+
  '<script defer src="/js/api.js"></script><script defer src="/js/auth.js"></script>'+
  '<script defer src="/js/admin-settings.js?v=sidebar-1"></script><script defer src="/js/admin-navigation-stable.js?v=topbar-1"></script></head>'+
  `<body class="dashboard-page admin-users-page" data-require-role="admin" data-workspace-page="${page}" data-taskly-shell="1">`+
  '<main class="admin-layout">'+barreLaterale(page)+
  '<div class="admin-main">'+enteteAdmin(title.slice(7,-8).replace(/ — Taskly$/,''))+
  '<iframe id="taskly-admin-content-frame" title="Contenu de la rubrique administrateur"></iframe></div></main></body></html>';
}
module.exports=function monterPages(app,{adminEntryPath,headersAdminPrive}){
 const root=path.join(__dirname,'../../client/private');
 app.get(['/artisan-dashboard.html','/client-dashboard.html'],verifierConnexion,(req,res)=>{
  const role=req.path.startsWith('/artisan-')?'artisan':'client';
  if(req.session.utilisateur.role!==role)return res.status(403).send('Accès refusé.');
  const page=pages[role].includes(req.query.page)?req.query.page:'accueil';
  res.redirect(302,`/espace/${role}/${page}`);
 });
 app.get('/espace/:role/:page',verifierConnexion,(req,res)=>{
  const {role,page}=req.params;
  if(!['client','artisan'].includes(role)||!pages[role].includes(page))return res.status(404).send('Page introuvable.');
  if(req.session.utilisateur.role!==role)return res.status(403).send('Accès refusé.');
  res.set('Cache-Control','no-store, private');
  res.sendFile(path.join(root,role,page+'.html'),{dotfiles:'allow'});
 });
 app.get(adminEntryPath+'/dashboard',headersAdminPrive,verifierConnexion,verifierAdmin,(req,res)=>{
  res.redirect(302,adminEntryPath+'/dashboard/'+(pages.admin.includes(req.query.page)?req.query.page:'overview'));
 });
 app.get(adminEntryPath+'/dashboard/:page',headersAdminPrive,verifierConnexion,verifierAdmin,async(req,res)=>{
  const {page}=req.params;
  if(!pages.admin.includes(page))return res.status(404).send('Page introuvable.');
  if(['site','admins'].includes(page)){
   try {const [rows]=await require('../config/db').promise().query('SELECT niveau FROM admin_roles WHERE user_id=?',[req.session.utilisateur.id]);
    if(rows[0]?.niveau!=='principal')return res.status(403).send('Cette page est réservée à l’administrateur principal.');
   }catch(error){return res.status(503).send('Vérification des autorisations indisponible.');}
  }
  // The shell alone owns navigation. Embedded responses render the selected view.
  if(req.query.taskly_embed==='1' || req.get('Sec-Fetch-Dest')==='iframe') {
   res.set('X-Frame-Options','SAMEORIGIN');
   res.set('Content-Security-Policy',"frame-ancestors 'self'");
   try {
    const original=await fs.readFile(path.join(root,'admin',page+'.html'),'utf8');
    res.set('Cache-Control','no-store, private');
    return res.type('html').send(preparerPageIntegree(original));
   }catch(error){return res.status(503).send('Impossible de charger cette rubrique administrateur.');}
  }
  try {
   const original=await fs.readFile(path.join(root,'admin',page+'.html'),'utf8');
   res.type('html').send(preparerCadreAdmin(original));
  }catch(error) {
   res.status(503).send('Impossible de charger cette rubrique administrateur.');
  }
 });
};
module.exports.pages=pages;

function preparerPageIntegree(original) {
 if(!/<\/head>/i.test(original)||!/<body\b/i.test(original))throw Error('Document admin invalide.');
 return original.replace(/<\/head>/i,
  '<link rel="stylesheet" href="/css/admin-navigation-embedded.css?v=sidebar-1"></head>')
  .replace(/<body\b([^>]*)>/i,'<body$1 data-taskly-embed="1">');
}
module.exports.preparerCadreAdmin=preparerCadreAdmin;
module.exports.preparerPageIntegree=preparerPageIntegree;
