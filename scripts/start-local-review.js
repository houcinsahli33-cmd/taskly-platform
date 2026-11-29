'use strict';

// Local UI review: use the real application and authentication without starting
// the background mail queue or session-expiry notification workers.
const path = require('node:path');
if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
  throw new Error('Ce lanceur est reserve a la revue locale, hors production et Vercel.');
}
require('dotenv').config({path: path.join(__dirname, '../server/.env'), quiet: true});
if (process.env.VERCEL || process.env.NODE_ENV === 'production') {
  throw new Error('Configuration de production interdite pour la revue locale.');
}
process.env.NODE_ENV = 'development';
// Enable existing workspaces for local review only; production keeps its own flags.
for (const flag of ['TASKLY_MAIL_PILOT_ENABLED', 'TASKLY_MAIL_INTERNAL_ENABLED',
  'TASKLY_MAIL_FOLDERS_ENABLED', 'TASKLY_MAIL_SERVICE_V3_ENABLED',
  'TASKLY_ADMIN_MAIL_V10_ENABLED', 'TASKLY_ADMIN_PRIVATE_V17_ENABLED',
  'TASKLY_MAIL_GENERAL_ENABLED', 'TASKLY_MAIL_CLIENT_ENABLED',
  'TASKLY_MAIL_AUTO_ACTIVATION']) {
  process.env[flag] = 'true';
}
process.env.TASKLY_MAIL_GATEWAY_ENABLED = 'false';

(async () => {
  const {creerSessionStore} = require('../server/config/sessionStore');
  const store = await creerSessionStore();
  const app = require('../server/app')(store);
  app.locals.localAdminPasswordOnly = true;
  const port = Number(process.env.PORT || 3000);
  const server = app.listen(port, '127.0.0.1', () => {
    console.log(`Taskly local : http://localhost:${port}`);
    console.log(`Administration : http://localhost:${port}${process.env.ADMIN_ENTRY_PATH}`);
    console.log('Revue locale : envoi automatique des e-mails et expiration automatique non demarres.');
    console.log('Connexion locale : mot de passe administrateur requis, code e-mail desactive.');
    console.log('Taskly Mail interne actif : administration, clients et artisans. Aucun SMTP requis pour les messages internes.');
  });
  server.on('error', error => {
    console.error('Demarrage local impossible :', error.message);
    process.exit(1);
  });
})().catch(error => {
  console.error('Demarrage local impossible :', error.message);
  process.exit(1);
});
