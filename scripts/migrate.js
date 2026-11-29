require('dotenv').config({path:require('path').join(__dirname,'../server/.env')});
const pool=require('../server/config/db');
const fs=require('fs'),path=require('path');
(async()=>{let conn;try{
 const fichier=process.argv[2]||'migration_taskly_integrated.sql';
 if(!['migration_taskly_integrated.sql','migration_comptes_support.sql','migration_parametres_site.sql','migration_multi_espaces.sql','migration_notifications_taskly.sql','migration_confirmation_prestation.sql','migration_localisation_publique.sql','migration_sessions_expirees.sql','migration_confidentialite_artisan.sql','migration_taskly_mail_pilot.sql','migration_taskly_mail_v4.sql','migration_disponibilite_artisan.sql','migration_creneaux_intervention.sql','migration_cycle_intervention.sql','migration_taskly_mail_read_links.sql','migration_taskly_mail_attachments.sql','migration_support_administration_v3.sql','migration_taskly_public_support_codes_v3.sql','migration_taskly_admin_mail_preferences.sql'].includes(fichier))throw Error('Migration inconnue.');
 conn=await pool.promise().getConnection();
 if(fichier==='migration_multi_espaces.sql'){
  const [[schema]]=await conn.query('SHOW CREATE TABLE users');
  const dossier=path.join(__dirname,'../.taskly-private/migrations');fs.mkdirSync(dossier,{recursive:true});
  const sauvegarde=path.join(dossier,'schema-users-before-multi-'+Date.now()+'.sql');
  fs.writeFileSync(sauvegarde,schema['Create Table']+';\n',{flag:'wx'});
  console.log('Schéma users sauvegardé avant migration : '+sauvegarde);
 }
 const source=fs.readFileSync(path.join(__dirname,'../database',fichier),'utf8').replace(/^--.*$/gm,'');
 for(const statement of source.split(';').map(s=>s.trim()).filter(Boolean)) await conn.query(statement);
 console.log('Migration terminée : '+fichier+'. Les comptes et rôles administrateurs existants sont conservés.');
}finally{conn?.release();await pool.promise().end();}})().catch(e=>{console.error('Migration interrompue :',e.code||(e.message==='Migration inconnue.'?e.message:'erreur'));process.exitCode=1;});
