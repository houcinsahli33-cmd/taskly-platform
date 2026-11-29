'use strict';

const { createHmac, randomInt, timingSafeEqual } = require('node:crypto');
const db = require('../config/db');
const { lireSuiviPublic } = require('../models/contactModel');
const { envoyerCode, estConfigure } = require('./emailService');

const MAX_ATTEMPTS = 3;
const RESEND_SECONDS = 60;
const EMAIL_PATTERN = /^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

function dossier(value) {
  const contactId = typeof value?.contactId === 'string' && /^\d{1,10}$/.test(value.contactId.trim())
    ? Number(value.contactId) : NaN;
  const email = typeof value?.email === 'string' ? value.email.trim().toLowerCase() : '';
  if (contactId < 1 || contactId > 2147483647 || !Number.isSafeInteger(contactId) || email.length > 254 || !EMAIL_PATTERN.test(email)) {
    throw Object.assign(new Error('Saisissez un numéro de suivi et une adresse e-mail valides.'), { status: 400 });
  }
  return { contactId, email };
}

function empreinte(...composants) {
  const secret = process.env.SESSION_SECRET;
  if (!secret || Buffer.byteLength(secret) < 32) throw new Error('Configuration du suivi indisponible');
  return createHmac('sha256', secret).update(JSON.stringify(['taskly-support-follow-v3', ...composants])).digest('hex');
}

async function transaction(executer) {
  const conn = await db.promise().getConnection();
  try {
    await conn.beginTransaction();
    const resultat = await executer(conn);
    await conn.commit();
    return resultat;
  } catch (error) {
    await conn.rollback();
    throw error;
  } finally {
    conn.release();
  }
}

async function demanderCode(value) {
  const { contactId, email } = dossier(value);
  if (!estConfigure()) throw new Error('SMTP indisponible');
  const emailKey = empreinte('email', email);
  const code = String(randomInt(1000000)).padStart(6, '0');
  const codeHash = empreinte('code', emailKey, contactId, code);
  const envoyer = await transaction(async (conn) => {
    await conn.query(`INSERT INTO support_public_follow_codes (email_key, code_hash, issued_at, expires_at)
      VALUES (?, ?, '2000-01-01 00:00:00', NOW()) ON DUPLICATE KEY UPDATE email_key=email_key`, [emailKey, codeHash]);
    const [result] = await conn.query(`UPDATE support_public_follow_codes
      SET code_hash=?, attempts=0, used_at=NULL, issued_at=NOW(), expires_at=DATE_ADD(NOW(), INTERVAL 3 MINUTE)
      WHERE email_key=? AND issued_at<=DATE_SUB(NOW(), INTERVAL ? SECOND)`, [codeHash, emailKey, RESEND_SECONDS]);
    return result.affectedRows === 1;
  });
  // Le dossier n’est recherché qu’après validation du code. L’envoi ne révèle donc pas son existence.
  if (envoyer) await envoyerCode(email, code, 'support_follow');
}

async function verifierCode(value) {
  const { contactId, email } = dossier(value);
  const code = value?.code;
  if (typeof code !== 'string' || !/^\d{6}$/.test(code)) return null;
  const emailKey = empreinte('email', email);
  const recu = Buffer.from(empreinte('code', emailKey, contactId, code), 'hex');
  return transaction(async (conn) => {
    const [attempt] = await conn.query(`UPDATE support_public_follow_codes SET attempts=attempts+1
      WHERE email_key=? AND used_at IS NULL AND attempts<? AND expires_at>NOW()`, [emailKey, MAX_ATTEMPTS]);
    if (attempt.affectedRows !== 1) return null;
    const [[row]] = await conn.query('SELECT code_hash FROM support_public_follow_codes WHERE email_key=?', [emailKey]);
    const attendu = Buffer.from(row.code_hash, 'hex');
    if (attendu.length !== recu.length || !timingSafeEqual(attendu, recu)) return null;
    await conn.query('UPDATE support_public_follow_codes SET used_at=NOW() WHERE email_key=?', [emailKey]);
    return lireSuiviPublic(conn, contactId, email);
  });
}

module.exports = { demanderCode, verifierCode };
