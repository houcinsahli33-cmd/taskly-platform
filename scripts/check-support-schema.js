'use strict';
// Lecture seule : aucune ligne métier ni secret n'est lu ou affiché.
const attendus = {
  contacts_support: ['id','nom','email','sujet','message','statut','created_at','date_traitement','user_id','contexte','login_verified_at','public_email_verified_at'],
  support_reponses: ['id','contact_id','admin_user_id','destination','sujet','corps','request_key','statut','created_at','envoyee_at','public_visible'],
  support_suivi_historique: ['id','contact_id','admin_user_id','ancien_statut','nouveau_statut','created_at'],
  support_email_tentatives: ['id','reponse_id','admin_user_id','statut','created_at','terminee_at'],
  support_notes_internes: ['id','contact_id','admin_user_id','corps','request_key','created_at'],
  support_public_follow_codes: ['email_key','code_hash','attempts','issued_at','expires_at','used_at'],
  users: ['id','nom','prenom','email','role','statut_compte','email_verified','created_at','motif_blocage','date_blocage']
};
const statuts = {
  contacts_support: ['nouveau','en_cours','traite'],
  support_reponses: ['sending','sent','failed','not_required','pending','unknown','unavailable'],
  support_email_tentatives: ['sending','sent','failed','unknown']
};
function manquants(rows) {
  const colonnes = new Map(rows.map(r => [`${r.TABLE_NAME}.${r.COLUMN_NAME}`, String(r.COLUMN_TYPE || '')]));
  const erreurs = [];
  for (const [table, champs] of Object.entries(attendus)) {
    for (const champ of champs) if (!colonnes.has(`${table}.${champ}`)) erreurs.push(`${table}.${champ}`);
  }
  for (const [table, valeurs] of Object.entries(statuts)) {
    const type = colonnes.get(`${table}.statut`);
    if (type !== undefined) for (const valeur of valeurs) if (!type.includes(`'${valeur}'`)) erreurs.push(`${table}.statut : ${valeur}`);
  }
  return erreurs;
}
async function verifier(pool) {
  const [rows] = await pool.query('SELECT TABLE_NAME,COLUMN_NAME,COLUMN_TYPE FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=DATABASE()');
  return manquants(rows);
}
async function main() {
  require('dotenv').config({path:require('path').join(__dirname,'../server/.env'),quiet:true});
  const pool = require('../server/config/db').promise();
  try {
    const erreurs = await verifier(pool);
    for (const e of erreurs) console.error('MANQUANT : ' + e);
    if (erreurs.length) { console.error('Schéma support incomplet. Sauvegarder la base et vérifier sa cible avant la migration.'); process.exitCode=1; }
    else console.log('Schéma support V3 : colonnes et statuts requis présents (lecture seule).');
  } catch(e) { console.error('Diagnostic support impossible :',e.code || e.name); process.exitCode=1; }
  finally { await pool.end(); }
}
if (require.main===module) main().catch(e=>{console.error('Diagnostic support impossible :',e.code||e.name);process.exitCode=1;});
module.exports={manquants,verifier,attendus,statuts};
