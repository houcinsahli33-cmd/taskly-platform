'use strict';
// Vérifie uniquement connexion, TLS et authentification SMTP. Aucun message envoyé.
function optionsSMTP(env) {
  for (const name of ['SMTP_HOST','SMTP_USER','SMTP_PASS','MAIL_FROM']) {
    if (!String(env[name]||'').trim()) throw Object.assign(new Error('Configuration SMTP incomplète'),{code:'CONFIG_'+name});
  }
  const port=Number(env.SMTP_PORT||587);
  if (!Number.isInteger(port)||port<1||port>65535) throw Object.assign(new Error('Port invalide'),{code:'CONFIG_SMTP_PORT'});
  if (env.SMTP_SECURE && !['true','false'].includes(env.SMTP_SECURE)) throw Object.assign(new Error('Mode TLS invalide'),{code:'CONFIG_SMTP_SECURE'});
  const secure=env.SMTP_SECURE==='true';
  if ((port===465&&!secure)||(port===587&&secure)) throw Object.assign(new Error('Port et TLS incompatibles'),{code:'CONFIG_SMTP_TLS'});
  return {host:env.SMTP_HOST,port,secure,requireTLS:!secure,connectionTimeout:8000,greetingTimeout:8000,socketTimeout:10000,auth:{user:env.SMTP_USER,pass:env.SMTP_PASS}};
}
async function verifierSMTP(env, nodemailer) {
  const transport=nodemailer.createTransport(optionsSMTP(env));
  try { await transport.verify(); }
  finally { transport.close(); }
}
async function main() {
  require('dotenv').config({path:require('path').join(__dirname,'../server/.env'),quiet:true});
  try {
    await verifierSMTP(process.env,require('nodemailer'));
    console.log('SMTP : connexion, TLS et authentification OK. Aucun e-mail envoyé. Tester ensuite la réception réelle du code.');
  } catch(e) {
    // Ne pas afficher le message SMTP brut : il peut contenir des données privées.
    const code=String(e.code||'ERREUR_SMTP');
    console.error('SMTP : échec ('+(/^[A-Z0-9_]+$/.test(code)?code:'ERREUR_SMTP')+').');
    if (code==='EAUTH') console.error('Vérifier l’identifiant et la clé SMTP Brevo, pas la clé API.');
    process.exitCode=1;
  }
}
if (require.main===module) main();
module.exports={optionsSMTP,verifierSMTP};
