// Ce fichier contient les routes liées au formulaire de contact/support.

const express = require("express");
const contactController = require("../controllers/contactController");
const { limiter } = require('../middleware/securityMiddleware');

const router = express.Router();

// Envoyer un message au support
router.post("/",limiter({max:8}),contactController.envoyerMessageContact);

// Historique des messages du seul compte client/artisan connecte.
// Les anciens messages anonymes restent consultables par code e-mail.
router.get('/mes-messages',require('../middleware/authMiddleware').verifierConnexion,contactController.mesMessagesSupport);

// Consulter uniquement sa propre demande et les reponses admin envoyees.
router.get('/mes-messages/:id',require('../middleware/authMiddleware').verifierConnexion,contactController.detailsMessageSupport);

// Le GET historique demande une session valide et vérifie le propriétaire.
router.get("/suivi",require('../middleware/authMiddleware').verifierConnexion,contactController.consulterMessageContact);
router.post('/suivi/code',limiter({max:5}),contactController.demanderCodeSuivi);
router.post('/suivi/confirmation',limiter({max:15}),contactController.confirmerCodeSuivi);

module.exports = router;
