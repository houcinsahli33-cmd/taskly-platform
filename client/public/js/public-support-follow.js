(() => {
  'use strict';

  const get = id => document.getElementById(id);
  const dialog = get('public-follow-dialog');
  const lookup = get('follow-form');
  const codeForm = get('public-follow-code-form');
  const result = get('public-follow-result');
  const feedback = get('public-follow-feedback');
  const input = get('public-follow-code');
  const resend = get('public-follow-resend');
  const verify = codeForm.querySelector('button[type="submit"]');
  const states = new Map([
    ['nouveau', ['Nouveau', 'received', 'i-send']],
    ['en_attente', ['En attente', 'pending', 'clock']],
    ['en_cours', ['En cours', 'pending', 'clock']],
    ['traite', ['Traité', 'resolved', 'check']]
  ]);
  let origin;
  let dossier;
  let request;

  function post(path, payload, signal) {
    return requeteAPI('/api/contact/suivi/' + path, { method: 'POST', body: JSON.stringify(payload), signal });
  }

  function element(tag, cssClass, content) {
    const node = document.createElement(tag);
    if (cssClass) node.className = cssClass;
    if (content !== undefined) node.textContent = content;
    return node;
  }

  function icone(nom) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    const use = document.createElementNS(svg.namespaceURI, 'use');
    use.setAttribute('href', '/images/icons/client-workspace-actions.svg#' + nom);
    svg.setAttribute('aria-hidden', 'true');
    svg.append(use);
    return svg;
  }

  function annonce(message, erreur = false) {
    feedback.textContent = message;
    feedback.hidden = !message;
    feedback.classList.toggle('is-error', erreur);
  }

  function afficherSuivi({ contact, historique, reponses }) {
    const statut = get('public-follow-status');
    const [libelle, couleur] = states.get(contact.statut) || ['Statut indisponible', 'unknown'];
    statut.textContent = libelle;
    statut.dataset.state = couleur;
    get('public-follow-id').textContent = contact.id;
    get('public-follow-date').textContent = formatDateHeure(contact.created_at);
    get('public-follow-subject').textContent = contact.sujet;

    const etapes = [{ nouveau_statut: 'nouveau', created_at: contact.created_at }, ...historique];
    if (states.has(contact.statut) && etapes.at(-1).nouveau_statut !== contact.statut) {
      etapes.push({ nouveau_statut: contact.statut, created_at: contact.statut === 'traite' ? contact.date_traitement : null });
    }
    const progress = get('public-follow-progress');
    progress.replaceChildren();
    for (const etape of etapes) {
      if (!states.has(etape.nouveau_statut)) continue;
      const [nom, etat, iconeEtape] = states.get(etape.nouveau_statut);
      const li = element('li');
      li.dataset.state = etat;
      const marque = element('span', 'public-follow-progress-icon');
      marque.append(icone(iconeEtape));
      li.append(marque, element('strong', null, nom));
      if (etape.created_at) li.append(element('small', null, formatDateHeure(etape.created_at)));
      if (etape === etapes.at(-1) && etape.nouveau_statut === contact.statut) li.setAttribute('aria-current', 'step');
      progress.append(li);
    }

    const liste = get('public-follow-messages');
    liste.replaceChildren(message('Vous', contact.message, contact.created_at, false));
    for (const reponse of reponses) liste.append(message('Administration Taskly', reponse.corps, reponse.created_at, true));
    get('public-follow-exchange-count').textContent = `Échanges (${1 + reponses.length})`;
    get('public-follow-empty').hidden = reponses.length > 0;
  }

  function message(auteur, corps, date, admin) {
    const li = element('li', 'public-follow-message');
    if (admin) li.classList.add('is-admin');
    const avatar = element('span', 'public-follow-avatar');
    avatar.append(icone(admin ? 'i-chat' : 'i-user'));
    const contenu = element('div', 'public-follow-message-text');
    const meta = element('div', 'public-follow-message-meta');
    meta.append(element('strong', null, auteur), element('small', null, formatDateHeure(date)));
    contenu.append(meta, element('p', null, corps));
    li.append(avatar, contenu);
    return li;
  }

  async function envoyer() {
    resend.disabled = verify.disabled = true;
    const signal = request.signal;
    annonce('Envoi du code de consultation…');
    try {
      const response = await post('code', dossier, signal);
      if (signal.aborted) return;
      codeForm.hidden = false;
      input.value = '';
      annonce(response.message);
      input.focus();
    } catch (error) {
      if (!signal.aborted) annonce(error.message, true);
    } finally {
      if (!signal.aborted) resend.disabled = verify.disabled = false;
    }
  }

  lookup.addEventListener('submit', event => {
    event.preventDefault();
    if (dialog.open) return;
    origin = event.submitter || lookup.querySelector('button[type="submit"]');
    dossier = { contactId: get('follow-id').value.trim(), email: get('follow-email').value.trim() };
    request = new AbortController();
    codeForm.hidden = true;
    result.hidden = true;
    dialog.showModal();
    get('public-follow-title').focus();
    void envoyer();
  });

  resend.addEventListener('click', envoyer);
  codeForm.addEventListener('submit', async event => {
    event.preventDefault();
    resend.disabled = verify.disabled = true;
    const signal = request.signal;
    annonce('Vérification du code…');
    try {
      const data = await post('confirmation', { ...dossier, code: input.value }, signal);
      if (signal.aborted) return;
      afficherSuivi(data);
      codeForm.hidden = true;
      result.hidden = false;
      annonce('');
      get('public-follow-title').focus();
    } catch (error) {
      if (!signal.aborted) annonce(error.message, true);
    } finally {
      if (!signal.aborted) verify.disabled = resend.disabled = false;
    }
  });

  dialog.addEventListener('close', () => {
    if (dialog.open) return;
    request.abort();
    input.value = '';
    for (const id of ['public-follow-id', 'public-follow-date', 'public-follow-status', 'public-follow-subject', 'public-follow-messages', 'public-follow-progress']) get(id).replaceChildren();
    origin?.focus();
  });
})();
