// Ce fichier contient la logique métier liée au formulaire de contact/support.

const contactModel = require("../models/contactModel");
const suiviPublic = require('../services/supportPublicFollow');

// Envoyer un message au support
async function envoyerMessageContact(req, res) {
    try {
        const { nom, email, sujet, message } = req.body;

        if (typeof nom!=='string' || nom.trim().length<2 || nom.length>100 || typeof email!=='string' || email.length>255 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || typeof sujet!=='string' || !sujet.trim() || sujet.length>255 || typeof message!=='string' || message.trim().length<10 || message.length>5000) {
            return res.status(400).json({
                message: "Tous les champs sont obligatoires."
            });
        }

        let resultat;
        const identite = req.session?.utilisateur;
        // Le formulaire public conserve son fonctionnement. Dans un espace connecte,
        // l'auteur est force par la session, et jamais par les champs transmis.
        if (identite && ['client','artisan'].includes(identite.role)) {
            const user = await require('../models/userModel').trouverUtilisateurParId(identite.id);
            if (!user || user.role !== identite.role || user.statut_compte !== 'actif' || !user.email_verified)
                return res.status(401).json({message:'Veuillez vous reconnecter.'});
            resultat = await contactModel.creerMessageCompte(
                [user.prenom, user.nom].filter(Boolean).join(' '), user.email, sujet, message, user.id
            );
        } else {
            resultat = await contactModel.creerMessageContact(nom, email, sujet, message);
        }

        res.status(201).json({
            message: "Votre message a été envoyé avec succès.",
            contactId: resultat.insertId
        });

    } catch (error) {
        console.error("Erreur envoi contact :", error.message);

        res.status(500).json({
            message: "Erreur serveur."
        });
    }
}

// Conserver le trajet de suivi des espaces connectés sans exposer le dossier au public.
async function consulterMessageContact(req, res) {
    res.set('Cache-Control', 'private, no-store');
    const user = req.session?.utilisateur;
    if (!user || !['client', 'artisan'].includes(user.role)) {
        return res.status(403).json({ message: 'Espace client ou artisan requis.' });
    }
    try {
        const { contactId, email } = req.query;
        if (typeof contactId !== 'string' || !/^\d{1,10}$/.test(contactId) || Number(contactId) < 1 ||
            Number(contactId) > 2147483647 || typeof email !== 'string' || !email || email.length > 254) {
            return res.status(400).json({ message: "Le numéro de suivi et l'e-mail sont obligatoires." });
        }
        const contact = await contactModel.trouverMessageContactParIdEtEmail(Number(contactId), email.trim().toLowerCase(), Number(user.id));
        if (!contact) {
            return res.status(404).json({ message: "Message de contact introuvable." });
        }
        return res.status(200).json({ contact });
    } catch (error) {
        return erreurSuivi(res, error);
    }
}

function erreurSuivi(res, error) {
    if (error.status === 400) return res.status(400).json({ message: error.message });
    console.error('Suivi support :', error.code || error.name);
    return res.status(503).json({ message: 'Suivi du support temporairement indisponible.' });
}

async function demanderCodeSuivi(req, res) {
    res.set('Cache-Control', 'private, no-store');
    try {
        await suiviPublic.demanderCode(req.body);
        return res.status(202).json({ message: 'Vérifiez votre boîte e-mail pour retrouver le code.' });
    } catch (error) {
        return erreurSuivi(res, error);
    }
}

async function confirmerCodeSuivi(req, res) {
    res.set('Cache-Control', 'private, no-store');
    try {
        const suivi = await suiviPublic.verifierCode(req.body);
        if (suivi) return res.json(suivi);
        return res.status(400).json({ message: 'Code incorrect ou expiré, ou demande indisponible. Vérifiez vos informations.' });
    } catch (error) {
        return erreurSuivi(res, error);
    }
}

// Historique prive : seule l'identite de session est utilisee pour le filtrage.
async function mesMessagesSupport(req, res) {
    try {
        const user = req.session?.utilisateur;
        if (!user || !['client','artisan'].includes(user.role))
            return res.status(403).json({message:'Espace client ou artisan requis.'});
        const page = Number(req.query.page || 1);
        if (!Number.isSafeInteger(page) || page < 1 || page > 10000)
            return res.status(400).json({message:'Page invalide.'});
        const limit = 20;
        const rows = await contactModel.listerMessagesCompte(user.id, limit + 1, (page - 1) * limit);
        res.set('Cache-Control','no-store, private');
        res.json({messages:rows.slice(0,limit),page,hasMore:rows.length > limit});
    } catch (error) {
        console.error('Historique support indisponible :',error.code || error.name);
        res.status(503).json({message:'Historique momentanement indisponible.'});
    }
}


async function detailsMessageSupport(req,res) {
    const user=req.session?.utilisateur;
    if(!user||!['client','artisan'].includes(user.role))
        return res.status(403).json({message:'Espace client ou artisan requis.'});
    const id=Number(req.params.id);
    if(!Number.isSafeInteger(id)||id<1)return res.status(400).json({message:'Numero de demande invalide.'});
    try {
        const details=await contactModel.detailMessageCompte(user.id,id);
        res.set('Cache-Control','no-store, private');
        if(!details)return res.status(404).json({message:'Demande introuvable.'});
        return res.json(details);
    } catch(err) {
        console.error('Detail support indisponible :',err.code||err.name);
        return res.status(503).json({message:'Detail temporairement indisponible.'});
    }
}

module.exports = {
    envoyerMessageContact,
    mesMessagesSupport,
    detailsMessageSupport,
    consulterMessageContact,
    demanderCodeSuivi,
    confirmerCodeSuivi
};
