// Ce fichier contient les requêtes SQL liées aux messages de contact/support.

const db = require("../config/db");

// Lecture compatible avec une base académique antérieure à la migration comptes/support.
// Ne masquer ni les erreurs de connexion, ni une colonne de base réellement manquante.
const colonnesOptionnelles = ['user_id', 'contexte', 'login_verified_at'];
async function lireContacts(sql, valeurs, sqlAncien) {
    try {
        const [resultats] = await db.promise().query(sql, valeurs);
        return resultats;
    } catch (erreur) {
        const colonneManquante = erreur.code === 'ER_BAD_FIELD_ERROR' &&
            colonnesOptionnelles.some(nom => (erreur.sqlMessage || erreur.message || '').includes(nom));
        if (!colonneManquante) throw erreur;
        const [resultats] = await db.promise().query(sqlAncien, valeurs);
        return resultats;
    }
}
const champsSupport = `id, nom, email, sujet, message, statut, created_at,
            date_traitement, user_id, contexte, login_verified_at`;
const champsSupportAncien = `id, nom, email, sujet, message, statut, created_at,
            date_traitement, NULL AS user_id, 'public' AS contexte, NULL AS login_verified_at`;

// Creer un message de contact
async function creerMessageContact(nom, email, sujet, message) {
    const sql = `
        INSERT INTO contacts_support (nom, email, sujet, message)
        VALUES (?, ?, ?, ?)
    `;

    const [resultat] = await db.promise().query(sql, [nom, email, sujet, message]);
    return resultat;
}

// Pour les espaces authentifies, l'identite provient de la session serveur.
// Aucun e-mail provenant du formulaire ne sert de cle d'autorisation.
async function creerMessageCompte(nom, email, sujet, message, userId) {
    const [resultat] = await db.promise().query(
        "INSERT INTO contacts_support (nom,email,sujet,message,user_id,contexte) VALUES (?,?,?,?,?,'public')",
        [nom, email, sujet, message, userId]
    );
    return resultat;
}

async function listerMessagesCompte(userId, limite = 20, decalage = 0) {
    const [messages] = await db.promise().query(
        "SELECT id, sujet, message, statut, created_at, date_traitement FROM contacts_support " +
        "WHERE user_id=? AND contexte='public' ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?",
        [userId, limite, decalage]
    );
    return messages;
}

// Compatibilité avec le suivi dans les espaces connectés. Pour un ancien
// message anonyme, l’adresse doit aussi appartenir au compte vérifié.
async function trouverMessageContactParIdEtEmail(id, email, userId) {
    if (!Number.isSafeInteger(userId) || userId < 1) return undefined;
    const champs = 'id,sujet,message,statut,created_at,date_traitement';
    const filtre = `id=? AND BINARY LOWER(email)=BINARY ? AND contexte = 'public'`;
    const compte = `EXISTS (SELECT 1 FROM users u WHERE u.id=? AND u.email_verified=1
        AND u.statut_compte='actif' AND BINARY LOWER(u.email)=BINARY LOWER(contacts_support.email))`;
    const sql = `SELECT ${champs} FROM contacts_support WHERE ${filtre}
        AND (user_id=? OR (user_id IS NULL AND ${compte}))`;
    let resultats;
    try {
        [resultats] = await db.promise().query(sql, [id, email, userId, userId]);
    } catch (error) {
        if (error.code !== 'ER_BAD_FIELD_ERROR' || !/\buser_id\b/.test(error.sqlMessage || error.message || '')) throw error;
        [resultats] = await db.promise().query(`SELECT ${champs} FROM contacts_support WHERE ${filtre} AND ${compte}`, [id, email, userId]);
    }
    return resultats[0];
}

// Appelé uniquement dans la transaction qui consomme le code à usage unique.
async function lireSuiviPublic(conn, id, email) {
    const [[contact]] = await conn.query(`SELECT id,sujet,message,statut,created_at,date_traitement
        FROM contacts_support WHERE id=? AND BINARY LOWER(email)=BINARY ? AND contexte='public' FOR UPDATE`, [id, email]);
    if (!contact) return null;
    await conn.query(`UPDATE contacts_support SET public_email_verified_at=NOW()
        WHERE id=? AND BINARY LOWER(email)=BINARY ? AND contexte='public'`, [id, email]);
    const [reponses] = await conn.query(`SELECT corps,created_at FROM support_reponses
        WHERE contact_id=? AND public_visible=1 ORDER BY created_at,id`, [id]);
    const [historique] = await conn.query(`SELECT nouveau_statut,created_at FROM support_suivi_historique
        WHERE contact_id=? AND nouveau_statut IN ('nouveau','en_attente','en_cours','traite') ORDER BY created_at,id`, [id]);
    return { contact, reponses, historique };
}

// Lister les messages de contact par l'admin
async function listerMessagesContact(statut) {
    const condition = statut ? ' WHERE statut = ?' : '';
    const valeurs = statut ? [statut] : [];
    return lireContacts(
        `SELECT ${champsSupport} FROM contacts_support${condition} ORDER BY created_at DESC`,
        valeurs,
        `SELECT ${champsSupportAncien} FROM contacts_support${condition} ORDER BY created_at DESC`
    );
}

// Marquer un message comme traite
async function traiterMessageContact(id) {
    const sql = `
        UPDATE contacts_support
        SET statut = 'traite',
            date_traitement = NOW()
        WHERE id = ?
    `;

    const [resultat] = await db.promise().query(sql, [id]);
    return resultat;
}

// Recuperer les derniers messages de contact/support
async function derniersMessagesContact() {
    return lireContacts(
        `SELECT ${champsSupport} FROM contacts_support ORDER BY created_at DESC LIMIT 8`,
        [],
        `SELECT ${champsSupportAncien} FROM contacts_support ORDER BY created_at DESC LIMIT 8`
    );
}


// Détails accessibles exclusivement au propriétaire identifié par sa session.
async function detailMessageCompte(userId,contactId) {
    const [messages]=await db.promise().query(
        "SELECT id,sujet,message,statut,created_at FROM contacts_support WHERE id=? AND user_id=? AND contexte='public' LIMIT 1",
        [contactId,userId]
    );
    const message=messages[0];
    if(!message)return null;
    let reponses;
    try {
        [reponses] = await db.promise().query(`SELECT corps,COALESCE(envoyee_at,created_at) AS envoyee_at
            FROM support_reponses WHERE contact_id=? AND (public_visible=1 OR (statut='sent' AND envoyee_at IS NOT NULL))
            ORDER BY created_at,id LIMIT 100`, [contactId]);
    } catch (error) {
        if (error.code !== 'ER_BAD_FIELD_ERROR' || !/\bpublic_visible\b/.test(error.sqlMessage || error.message || '')) throw error;
        [reponses] = await db.promise().query(
            "SELECT corps,envoyee_at FROM support_reponses WHERE contact_id=? AND statut='sent' AND envoyee_at IS NOT NULL ORDER BY envoyee_at ASC,id ASC LIMIT 100",
            [contactId]
        );
    }
    return {message,reponses};
}

module.exports = {
    creerMessageContact,
    creerMessageCompte,
    listerMessagesCompte,
    detailMessageCompte,
    trouverMessageContactParIdEtEmail,
    lireSuiviPublic,
    listerMessagesContact,
    traiterMessageContact,
    derniersMessagesContact
};
