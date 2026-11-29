# Taskly — Prépublication support V3

La mission couvre les références 01 à 09. Elle livre le suivi public avec preuve de possession de l’adresse, le support administratif et son historique, la page Signalements et la fenêtre de vérification artisan. L’administration conserve son menu commun. Les migrations s’exécutent via une commande dédiée.

## Recette visuelle locale

Dans le dossier qui contient `package.json`, lancer la recette isolée si son serveur est arrêté.

```powershell
node .taskly-private/recette-v3/taskly-v3-server.js
```

Ouvrir [la recette V3](http://127.0.0.1:3116/). Les données de démonstration sont gardées en mémoire. Chaque redémarrage les réinitialise.

1. Ouvrir **Suivi public**, saisir le dossier `42` ou `43` et l’adresse `suivi@example.test`, puis saisir le code local `123456`. Fermer la fenêtre et vérifier que le formulaire garde les références.
2. Ouvrir **Support administration** et sélectionner les dossiers actif, bloqué et anonyme. Ouvrir l’historique. Sur le dossier bloqué, saisir une réponse, attendre l’échec simulé puis cliquer sur **Relancer l’e-mail**. Vérifier qu’une seule réponse figure dans les échanges.
3. Ouvrir **Signalements** et contrôler l’état vide, les filtres et les cinq compteurs. Ouvrir **Artisans à vérifier**, cliquer sur **Consulter le dossier** puis tester la fermeture au clavier.

La recette se connecte uniquement à ses API de démonstration. Les enregistrements métier de production, la réception SMTP, les décisions artisan et les téléchargements protégés se valident sur une base de test dédiée après préparation du schéma V3.

## Résultats du contrôle

- Suite Node exécutée fichier par fichier avec isolation des modules. 1 037 tests réussis et un test de comparaison Git ignoré dans cette archive.
- Syntaxe validée pour les 16 scripts modifiés et les quatre feuilles CSS.
- Neuf états capturés dans Chrome avec les interfaces du projet et des données de démonstration.
- Navigation contrôlée sur les dix rubriques à 1 654 px et 500 px de largeur utile. Une barre latérale, un seul lien actif et aucun débordement horizontal de page après navigation. Ouverture et fermeture des détails vérifiées pour Support, Signalements et Vérification.
- Réponse à un compte bloqué, premier envoi simulé en échec puis relance réussie. Une seule réponse affichée après la relance.
- Captures et résultats détaillés dans `.taskly-private/recette-v3/captures/`.

## 1. Contrôles hors ligne

Dans le dossier qui contient `package.json` :

```powershell
npm run check
npm run test:admin-sidebar
npm test
```

Le test Git de protection LiveKit/messagerie peut être ignoré dans une archive dépourvue de `.git`. Le rejouer dans le dépôt réel.

## 2. Diagnostic de la base

Vérifier soi-même la cible DB_HOST/DB_NAME de `server/.env` (ne pas les communiquer avec les secrets). Utiliser une base de test distincte de la production. `npm run local` ne garantit pas une base isolée.

```powershell
npm run db:check:support
```

Ce diagnostic lit uniquement les métadonnées des tables (colonnes et valeurs ENUM); il ne lit ni les messages ni les identifiants. Il ne vérifie pas tous les index, droits ou contraintes de la base.

Si des éléments manquent : sauvegarder la base et vérifier les prérequis de la base Taskly. Après validation explicite du propriétaire de la base, sur la base de test d'abord :

```powershell
npm run db:migrate:support-v3
```

Ce raccourci exécute séquentiellement le script de support administratif historique, `migration_support_administration_v3.sql`, `migration_taskly_public_support_codes_v3.sql`, puis le diagnostic en lecture seule. Chaque étape doit réussir avant la suivante. Les migrations sont additives et rejouables sur le schéma prévu, mais les DDL ne sont pas atomiques : en cas d'échec, arrêter, identifier la cause et vérifier le schéma avant de reprendre. Ne pas lancer si des tables historiques ou colonnes de `users` sont absentes sans analyser les prérequis. Aucun DDL n'a été exécuté sur TiDB lors de cet audit.

## 3. SMTP

Conserver les variables SMTP de production dans Vercel, jamais dans Git. Pour Brevo : hôte SMTP du compte, port 587, `SMTP_SECURE=false` (STARTTLS requis en production), identifiant SMTP, clé SMTP valide et expéditeur `MAIL_FROM` autorisé. Ne pas confondre clé SMTP et clé API. Si `SUPPORT_MAIL_FROM` est configuré, vérifier également son autorisation. Ne pas ajouter de secrets dans les sources. Renouveler les secrets ayant été inclus dans les archives et mettre à jour les valeurs dans les environnements autorisés.

```powershell
npm run smtp:check
```

Cette commande effectue une connexion SMTP avec authentification et TLS requis, sans envoyer d'e-mail; elle utilise la configuration locale effectivement chargée. Une erreur `EAUTH` exige des identifiants valides. Une réussite ne garantit pas la livraison ni l'autorisation de l'expéditeur. Faire ensuite un vrai test de réception du code et des notifications de support. Le diagnostic local ne lit pas les variables distantes de Vercel.

## 4. Modes de démarrage

`npm run local` : revue sur 127.0.0.1, mot de passe admin obligatoire, sans code SMTP pour l'administration. Les codes de consultation du support public restent obligatoires et requièrent SMTP. Ne pas désactiver cette preuve de possession de l'adresse e-mail.

`npm start` : démarrage normal, authentification administrative avec code e-mail. Sur Vercel, `index.js` utilise l'application normale et le mode local est interdit. Conserver `NODE_ENV=production`, Redis et les secrets de session adéquats. Ne pas publier `.env`, fichiers privés, dépendances ou archives.

## 5. Validation manuelle avant publication

- Connexion administrateur normale : recevoir et valider le code, vérifier qu'un mauvais code est refusé.
- Suivi public : envoyer le code à sa propre adresse, vérifier expiration et refus de réutilisation, vérifier Nouveau/En cours/Traité et absence de notes internes.
- Réponses support : demande anonyme vérifiée/non vérifiée, compte bloqué, compte actif, envoi SMTP réussi et refusé; aucun doublon lors d'une relance, aucun déblocage automatique. Ne pas tester sur un compte réel sans autorisation.
- Signalements, vérification artisan, barre latérale unique, navigation et fenêtres sur ordinateur et mobile.
- Sur le dépôt réel, `git status`, `git diff`, `npm test`, CI et contrôle des secrets avant commit. Vérifier les différences avec la branche distante. Ne pas forcer un push. Valider les changements de configuration et migrations avant le déploiement de production.

Les contrôles SQL et SMTP utilisent des simulations. La recette visuelle s’exécute dans Chrome avec les pages du projet et des données de démonstration. La livraison Brevo et le schéma TiDB restent à valider sur l’environnement de test.

## Fichiers de la mission

- Vues administratives et publiques
  - `client/private/admin/contacts.html`
  - `client/private/admin/reports.html`
  - `client/private/admin/verification.html`
  - `client/public/follow-message.html`
- Styles et comportements
  - `client/public/css/admin-reports-page.css`
  - `client/public/css/admin-support-polish.css`
  - `client/public/css/admin-verification-page.css`
  - `client/public/css/public-support-follow.css`
  - `client/public/js/admin-reports-page.js`
  - `client/public/js/admin-support-page.js`
  - `client/public/js/admin-verification.js`
  - `client/public/js/public-support-follow.js`
- Routes, données et services
  - `server/controllers/adminSupportController.js`
  - `server/controllers/contactController.js`
  - `server/models/adminSupportModel.js`
  - `server/models/contactModel.js`
  - `server/routes/adminRoutes.js`
  - `server/routes/adminVerificationRoutes.js`
  - `server/routes/contactRoutes.js`
  - `server/services/emailService.js`
  - `server/services/supportPublicFollow.js`
- Migrations et commandes
  - `database/migration_support_administration_v3.sql`
  - `database/migration_taskly_public_support_codes_v3.sql`
  - `package.json`
  - `scripts/check-smtp.js`
  - `scripts/check-support-schema.js`
  - `scripts/migrate.js`
- Tests
  - `tests/admin-decision.test.js`
  - `tests/admin-examiner-click.test.js`
  - `tests/admin-navigation-stable.test.js`
  - `tests/admin-reports-reference.test.js`
  - `tests/admin-support-page.test.js`
  - `tests/admin-verification-page.test.js`
  - `tests/corrections-archive.test.js`
  - `tests/public-support-follow-v3.test.js`
  - `tests/support-v3-prepublication.test.js`
- Livraison locale
  - `docs/SUPPORT-V3-PREPUBLICATION.md`
  - `.taskly-private/recette-v3/taskly-v3-server.js`
  - `.taskly-private/recette-v3/taskly-v3-run.js`
  - `.taskly-private/recette-v3/captures/` (PNG et résultats de contrôle)
