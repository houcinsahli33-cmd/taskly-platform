'use strict';
// Acces SQL aux demandes d'assistance. Les filtres et identifiants sont parametres.
const db = require('../config/db');
const statuts = new Set(['nouveau', 'en_cours', 'traite']);
function idValide(value) { const n=Number(value); return Number.isSafeInteger(n)&&n>0?n:null; }
function parametresListe(query={}) {
  const statut=query.statut||'tous';
  if (statut!=='tous'&&!statuts.has(statut)) throw Object.assign(new Error('Statut invalide.'),{status:400});
  const recherche=String(query.recherche||'').trim().slice(0,100);
  const tri=query.tri||'recent';
  if(!['recent','ancien'].includes(tri)) throw Object.assign(new Error('Tri invalide.'),{status:400});
  const page=Math.max(1,Math.min(100000,Number.parseInt(query.page,10)||1));
  return {statut,recherche,tri,page,taille:10};
}
async function liste(query) {
  const p=parametresListe(query);
  const conditions=[],params=[];
  if(p.statut!=='tous'){conditions.push('c.statut = ?');params.push(p.statut);}
  if(p.recherche){conditions.push('(c.sujet LIKE ? OR c.nom LIKE ? OR c.email LIKE ? OR c.message LIKE ?)');const motif=`%${p.recherche.replace(/[\\%_]/g, '\\$&')}%`;params.push(motif,motif,motif,motif);}
  const clause=conditions.length?' WHERE '+conditions.join(' AND '):'';
  const q=db.promise();
  const [[{total}]]=await q.query(`SELECT COUNT(*) AS total FROM contacts_support c${clause}`,params);
  const totalPages=Math.max(1,Math.ceil(Number(total)/p.taille));
  const page=Math.min(p.page,totalPages),offset=(page-1)*p.taille;
  const ordre=p.tri==='ancien'?'ASC':'DESC';
  const [messages]=await q.query(`SELECT c.id,c.sujet,c.message,c.nom,c.email,c.statut,c.created_at,c.date_traitement,c.user_id,
    EXISTS(SELECT 1 FROM users u WHERE u.email=c.email AND BINARY LOWER(u.email)=BINARY LOWER(c.email) AND u.role IN ('client','artisan')) AS email_compte
    FROM contacts_support c${clause} ORDER BY c.created_at ${ordre},c.id ${ordre} LIMIT ? OFFSET ?`,[...params,p.taille,offset]);
  const [counts]=await q.query(`SELECT statut, COUNT(*) AS total FROM contacts_support GROUP BY statut`);
  const compteurs={tous:0,nouveau:0,en_cours:0,traite:0};
  for(const c of counts){ if(Object.prototype.hasOwnProperty.call(compteurs,c.statut))compteurs[c.statut]=Number(c.total);compteurs.tous+=Number(c.total); }
  return {messages,compteurs,pagination:{page,totalPages,total:Number(total),taille:p.taille}};
}
function migrationNonAppliquee(error) {
  return (error.code==='ER_BAD_FIELD_ERROR' || error.code==='ER_NO_SUCH_TABLE') &&
    /public_email_verified_at|public_visible|support_notes_internes|support_email_tentatives/.test(error.sqlMessage || error.message);
}

async function messageAvecCompte(q,n,{verrouiller=false,v3=true}={}) {
  const lock=verrouiller?' FOR UPDATE':'';
  const [rows]=await q.query(`SELECT id,nom,email,sujet,message,statut,created_at,date_traitement,
    user_id,contexte,login_verified_at,${v3?'public_email_verified_at':'NULL AS public_email_verified_at'}
    FROM contacts_support WHERE id=?${lock}`,[n]);
  if(!rows.length)return null;
  const m=rows[0];
  // Un rattachement de session prévaut. Une adresse partagée n'attribue jamais un profil par défaut.
  const conditions=m.user_id?' AND id=?':'';
  const [comptes]=await q.query(`SELECT id AS compte_id,nom AS compte_nom,prenom AS compte_prenom,
    email AS compte_email,role AS compte_role,statut_compte AS compte_statut,email_verified AS compte_email_verifie,
    created_at AS compte_inscription,motif_blocage AS compte_motif_blocage,date_blocage AS compte_date_blocage
    FROM users WHERE email=? AND BINARY LOWER(email)=BINARY LOWER(?) AND role IN ('client','artisan')${conditions} LIMIT 2${lock}`,
  m.user_id?[m.email,m.email,m.user_id]:[m.email,m.email]);
  if(comptes.length===1)Object.assign(m,comptes[0]);
  m.liaison_compte=comptes.length>1?'ambigu':comptes.length===0?(m.user_id?'indisponible':'aucun'):
    m.user_id?'identite_verifiee':'correspondance_email';
  return m;
}

function canauxReponse(m) {
  const publicVisible=m.contexte==='public';
  const adresseValide=v=>typeof v==='string'&&/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
  const bloque=m.compte_statut==='bloque';
  const activation=m.contexte==='artisan_activation'&&m.liaison_compte==='identite_verifiee';
  const notificationRequise=bloque||activation;
  const compteVerifie=Number(m.compte_email_verifie)===1&&adresseValide(m.compte_email);
  const visiteurVerifie=m.liaison_compte==='aucun'&&m.public_email_verified_at&&adresseValide(m.email);
  return {
    publicVisible,
    destination:notificationRequise?(compteVerifie?m.compte_email:null):(visiteurVerifie?m.email:null),
    notificationRequise
  };
}

async function detail(id) {
  const n=idValide(id);if(!n)return null;
  const q=db.promise();let v3=true,m;
  try {m=await messageAvecCompte(q,n);}
  catch(err){if(!migrationNonAppliquee(err))throw err;v3=false;m=await messageAvecCompte(q,n,{v3:false});}
  if(!m)return null;
  const [reponses]=await q.query(`SELECT r.id,r.sujet,r.corps,r.statut,r.created_at,r.envoyee_at,
    a.nom AS admin_nom,a.prenom AS admin_prenom
    FROM support_reponses r LEFT JOIN users a ON a.id=r.admin_user_id
    WHERE r.contact_id=? ORDER BY r.id DESC LIMIT 100`,[n]);
  const [historique]=await q.query(`SELECT h.ancien_statut,h.nouveau_statut,h.created_at,
    a.nom AS admin_nom,a.prenom AS admin_prenom
    FROM support_suivi_historique h LEFT JOIN users a ON a.id=h.admin_user_id
    WHERE h.contact_id=? ORDER BY h.id DESC LIMIT 100`,[n]);
  let notes=[],tentatives=[];
  if(v3){
    try{
      [[notes],[tentatives]]=await Promise.all([
        q.query(`SELECT n.id,n.corps,n.created_at,a.nom AS admin_nom,a.prenom AS admin_prenom
          FROM support_notes_internes n LEFT JOIN users a ON a.id=n.admin_user_id
          WHERE n.contact_id=? ORDER BY n.id DESC LIMIT 100`,[n]),
        q.query(`SELECT t.id,t.reponse_id,t.statut,t.created_at,t.terminee_at,a.nom AS admin_nom,a.prenom AS admin_prenom
          FROM support_email_tentatives t JOIN support_reponses r ON r.id=t.reponse_id LEFT JOIN users a ON a.id=t.admin_user_id
          WHERE r.contact_id=? ORDER BY t.id DESC LIMIT 100`,[n])
      ]);
    }catch(err){if(!migrationNonAppliquee(err))throw err;v3=false;}
  }
  const canaux=canauxReponse(m);
  return {message:m,reponses,historique,notes,tentatives,v3,canaux:{
    suiviPublic:canaux.publicVisible,
    emailPossible:Boolean(canaux.destination),
    emailAutomatique:canaux.notificationRequise
  }};
}
async function statut(id,statut,adminId) {
  const n=idValide(id),admin=idValide(adminId);
  if(!n||!admin||!statuts.has(statut))throw Object.assign(new Error('Parametres invalides.'),{status:400});
  const conn=await db.promise().getConnection();
  try {
    await conn.beginTransaction();
    const [rows]=await conn.query('SELECT statut FROM contacts_support WHERE id=? FOR UPDATE',[n]);
    if(!rows.length){await conn.rollback();return false;}
    const precedent=rows[0].statut;
    if(precedent!==statut){
      await conn.query(`UPDATE contacts_support SET statut=?, date_traitement=CASE WHEN ?='traite' THEN NOW() ELSE NULL END WHERE id=?`,[statut,statut,n]);
      await conn.query('INSERT INTO support_suivi_historique(contact_id,admin_user_id,ancien_statut,nouveau_statut) VALUES(?,?,?,?)',[n,admin,precedent,statut]);
    }
    await conn.commit();return true;
  } catch(e){await conn.rollback();throw e;}finally{conn.release();}
}
async function preparerReponse({contactId,adminId,destination,sujet,corps,cle}) {
  const [existing]=await db.promise().query('SELECT id,statut FROM support_reponses WHERE contact_id=? AND request_key=? LIMIT 1',[contactId,cle]);
  if(existing.length)return {envoi:false,statut:existing[0].statut};
  try {
    const [result]=await db.promise().query(`INSERT INTO support_reponses
      (contact_id,admin_user_id,destination,sujet,corps,request_key,statut)
      VALUES(?,?,?,?,?,?,'sending')`,[contactId,adminId,destination,sujet,corps,cle]);
    return {envoi:true,id:result.insertId};
  } catch(error){
    if(error.code!=='ER_DUP_ENTRY')throw error;
    const [rows]=await db.promise().query('SELECT statut FROM support_reponses WHERE contact_id=? AND request_key=? LIMIT 1',[contactId,cle]);
    return {envoi:false,statut:rows[0]?.statut||'sending'};
  }
}
async function resultatEnvoi(id,succes) {
  return db.promise().query(`UPDATE support_reponses SET statut=?,envoyee_at=CASE WHEN ?='sent' THEN NOW() ELSE NULL END WHERE id=? AND statut='sending'`,[succes?'sent':'failed',succes?'sent':'failed',id]);
}

function erreur(status,message){return Object.assign(new Error(message),{status});}

async function transaction(action){
  const conn=await db.promise().getConnection();
  try{await conn.beginTransaction();const resultat=await action(conn);await conn.commit();return resultat;}
  catch(error){await conn.rollback();throw error;}
  finally{conn.release();}
}

async function choisirReponse(conn,contactId,cle){
  const [[reponse]]=await conn.query(`SELECT id,admin_user_id,destination,sujet,corps,statut,public_visible
    FROM support_reponses WHERE contact_id=? AND request_key=?`,[contactId,cle]);
  return reponse;
}

async function enregistrerReponse({contactId,adminId,sujet,corps,cle,email}){
  return transaction(async conn=>{
    const message=await messageAvecCompte(conn,contactId,{verrouiller:true});
    if(!message)throw erreur(404,'Message introuvable.');
    const existante=await choisirReponse(conn,contactId,cle);
    if(existante){
      if(existante.sujet!==sujet||existante.corps!==corps||Number(existante.admin_user_id)!==adminId)
        throw erreur(409,'Cette clé correspond à une autre réponse.');
      return {id:existante.id,statut:existante.statut,public_visible:existante.public_visible,nouvelle:false};
    }
    const canaux=canauxReponse(message);
    if(!canaux.publicVisible&&!canaux.notificationRequise)throw erreur(403,'Aucun canal de réponse pour cette demande.');
    if(email&&!canaux.destination&&!canaux.notificationRequise)throw erreur(409,'L’adresse doit être vérifiée avant l’envoi d’un e-mail.');
    const destination=(canaux.notificationRequise||email)?canaux.destination:null;
    if(!canaux.publicVisible&&!destination)throw erreur(409,'Aucune adresse vérifiée pour cette demande.');
    const statut=destination?'pending':canaux.notificationRequise?'unavailable':'not_required';
    const [resultat]=await conn.query(`INSERT INTO support_reponses
      (contact_id,admin_user_id,destination,sujet,corps,request_key,statut,public_visible) VALUES (?,?,?,?,?,?,?,?)`,
    [contactId,adminId,destination||'',sujet,corps,cle,statut,Number(canaux.publicVisible)]);
    return {id:resultat.insertId,statut,public_visible:Number(canaux.publicVisible),nouvelle:true};
  });
}

async function reserverTentative(contactId,reponseId,adminId){
  return transaction(async conn=>{
    const message=await messageAvecCompte(conn,contactId,{verrouiller:true});
    if(!message)throw erreur(404,'Message introuvable.');
    const [[reponse]]=await conn.query(`SELECT id,sujet,corps,statut,destination FROM support_reponses
      WHERE id=? AND contact_id=? FOR UPDATE`,[reponseId,contactId]);
    if(!reponse)throw erreur(404,'Réponse introuvable.');
    if(!['pending','failed'].includes(reponse.statut))return {statut:reponse.statut};
    // Ne jamais transférer une ancienne réponse vers une nouvelle adresse ou un compte ambigu.
    const {destination}=canauxReponse(message);
    if(!destination||destination!==reponse.destination)throw erreur(409,'L’adresse vérifiée du destinataire a changé ou n’est plus disponible.');
    await conn.query("UPDATE support_reponses SET statut='sending' WHERE id=?",[reponse.id]);
    const [tentative]=await conn.query('INSERT INTO support_email_tentatives(reponse_id,admin_user_id) VALUES (?,?)',[reponse.id,adminId]);
    return {reponse,tentativeId:tentative.insertId};
  });
}

async function terminerTentative(tentativeId,reponseId,statut){
  return transaction(async conn=>{
    const [result]=await conn.query(`UPDATE support_email_tentatives SET statut=?,terminee_at=NOW()
      WHERE id=? AND reponse_id=? AND statut='sending'`,[statut,tentativeId,reponseId]);
    if(!result.affectedRows)throw erreur(409,'Résultat d’envoi déjà enregistré.');
    await conn.query(`UPDATE support_reponses SET statut=?,envoyee_at=CASE WHEN ?='sent' THEN NOW() ELSE NULL END
      WHERE id=? AND statut='sending'`,[statut,statut,reponseId]);
  });
}

async function enregistrerNote({contactId,adminId,corps,cle}){
  return transaction(async conn=>{
    const [[contact]]=await conn.query('SELECT id FROM contacts_support WHERE id=? FOR UPDATE',[contactId]);
    if(!contact)throw erreur(404,'Message introuvable.');
    const [[note]]=await conn.query('SELECT admin_user_id,corps FROM support_notes_internes WHERE contact_id=? AND request_key=?',[contactId,cle]);
    if(note){
      if(note.corps!==corps||Number(note.admin_user_id)!==adminId)throw erreur(409,'Cette clé correspond à une autre note.');
      return;
    }
    await conn.query('INSERT INTO support_notes_internes(contact_id,admin_user_id,corps,request_key) VALUES (?,?,?,?)',[contactId,adminId,corps,cle]);
  });
}

module.exports={idValide,parametresListe,liste,detail,statut,preparerReponse,resultatEnvoi,
  enregistrerReponse,reserverTentative,terminerTentative,enregistrerNote};
