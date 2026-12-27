# Taskly

Plateforme web de mise en relation entre **clients** et **artisans** en Algérie. Taskly facilite la recherche de services locaux et la communication entre les deux parties, avec un espace d'administration pour la modération et le support.

Projet de fin d'études de Licence en Informatique — Université Mouloud Mammeri de Tizi Ouzou.

- Démo : https://taskly-platform-sigma.vercel.app/

## Fonctionnalités

- Inscription, connexion et gestion des comptes (clients, artisans, administrateurs), avec vérification des comptes
- Gestion des artisans et de leurs services, modération des artisans
- Publication, suivi et gestion des demandes
- Créneaux d'intervention, cycle d'intervention et confirmation de prestation
- Messagerie client–artisan avec pièces jointes et indicateur de présence
- Appels audio et vidéo (LiveKit) avec chiffrement de bout en bout en cours de développement
- Système d'avis et signalements des utilisateurs
- Notifications
- Espace d'administration : utilisateurs, support, messagerie interne « Taskly Mail »
- Contact et support

## Technologies

| Couche | Outils |
| --- | --- |
| Serveur | Node.js (≥ 22), Express 5 |
| Base de données | MySQL (`mysql2`) |
| Sessions | `express-session`, Redis |
| Sécurité | `bcrypt` (mots de passe) |
| Appels audio/vidéo | LiveKit |
| E-mails | Nodemailer (SMTP) |
| Envoi de fichiers | Multer |
| Interface | HTML, CSS, JavaScript |
| Déploiement | Vercel |

## Structure du projet

```
client/      Interface (pages publiques et espaces privés)
server/      Application Express : routes, contrôleurs, modèles, services
database/    Schéma (taskly_db.sql) et migrations SQL
scripts/     Utilitaires : migrations, création d'administrateur, vérifications
tests/       Tests automatisés
docs/        Audits et notes de performance
```

## Installation

Prérequis : Node.js 22 ou plus, MySQL, Redis.

```bash
git clone https://github.com/houcinsahli33-cmd/taskly-platform.git
cd taskly-platform
npm install
```

1. Créer un fichier `.env` à la racine avec les paramètres de la base MySQL, de Redis, du SMTP et de LiveKit.
2. Créer la base et appliquer le schéma : importer `database/taskly_db.sql`, puis lancer `npm run db:migrate`.
3. Créer un compte administrateur : `npm run admin:create`.
4. Démarrer : `npm start` (ou `npm run dev` pour le rechargement automatique).

## Commandes utiles

| Commande | Rôle |
| --- | --- |
| `npm start` | Démarre le serveur |
| `npm run dev` | Démarre avec rechargement automatique |
| `npm test` | Lance les tests |
| `npm run check` | Vérifie la syntaxe du code |
| `npm run db:migrate` | Applique les migrations de la base |
| `npm run admin:create` | Crée un administrateur |
| `npm run perf:budget` | Contrôle le budget de performance |

## Auteur

Sahli Redha — [GitHub](https://github.com/houcinsahli33-cmd)
