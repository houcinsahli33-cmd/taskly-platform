'use strict';

window.TasklyAdminMailboxDialogs = (() => {
  const accessLabels = {
    active: 'Actif', suspended: 'Désactivé',
    activation_required: 'Activation requise', waiting_provider: 'En attente'
  };

  function element(tag, text, className) {
    const node = document.createElement(tag);
    if (text) node.textContent = text;
    if (className) node.className = className;
    return node;
  }

  function icon(name) {
    const ns = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(ns, 'svg');
    const use = document.createElementNS(ns, 'use');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('aria-hidden', 'true');
    svg.setAttribute('fill', 'none');
    svg.setAttribute('stroke', 'currentColor');
    svg.setAttribute('stroke-width', '1.8');
    use.setAttribute('href', '/images/icons/client-workspace-actions.svg#' + name);
    svg.append(use);
    return svg;
  }

  function button(label, fn, variant = '') {
    const node = element('button', label, 'tmv3-box-button' + (variant ? ' tmv3-box-button--' + variant : ''));
    node.type = 'button';
    node.addEventListener('click', fn);
    return node;
  }

  function createDialog(className, titleId, trigger) {
    const dialog = element('dialog', null, className);
    dialog.setAttribute('aria-labelledby', titleId);
    dialog.addEventListener('close', () => {
      dialog.remove();
      if (trigger?.isConnected) trigger.focus();
      else document.getElementById('tmv3-tab-mailboxes')?.focus();
    });
    return dialog;
  }

  function display(dialog, initialFocus) {
    document.body.append(dialog);
    dialog.showModal();
    initialFocus?.focus();
  }

  function mailboxType(row) {
    return row.artisan_id != null ? 'Artisan' : 'Client';
  }

  function identity(row, requestStatus) {
    const card = element('div', null, 'tmv3-box-identity');
    const avatar = element('span', (row.proposed_address || '?').slice(0, 1).toUpperCase(), 'tmv3-box-avatar');
    avatar.setAttribute('aria-hidden', 'true');
    const person = element('div', null, 'tmv3-box-person');
    const badges = element('div', null, 'tmv3-box-badges');
    badges.append(element('span', mailboxType(row), 'tmv3-box-chip'),
      element('span', '#' + row.user_id, 'tmv3-box-chip tmv3-box-chip--id'));
    const status = element('span', requestStatus, 'tmv3-box-chip tmv3-box-chip--status');
    status.classList.toggle('is-approved', row.status === 'approved_pending_provider');
    badges.append(status);
    person.append(element('strong', row.proposed_address), badges);
    card.append(avatar, person);
    return card;
  }

  function createBox(mode, title, description, name, trigger) {
    const dialog = createDialog('tmv3-box-dialog tmv3-box-dialog--' + mode, 'tmv3-box-title', trigger);
    dialog.setAttribute('aria-describedby', 'tmv3-box-description');
    const header = element('header', null, mode === 'danger' ? 'tmv3-box-danger-heading' : 'tmv3-box-header');
    const symbol = element('span', null, 'tmv3-box-heading-icon');
    symbol.append(icon(name));
    const copy = element('div');
    const heading = element('h2', title); heading.id = 'tmv3-box-title';
    const desc = element('p', description); desc.id = 'tmv3-box-description';
    copy.append(heading, desc);
    const close = button('×', () => dialog.close());
    close.className = 'tmv3-box-close';
    close.setAttribute('aria-label', 'Fermer la fenêtre');
    header.append(symbol, copy, close);
    const body = element('div', null, 'tmv3-box-body');
    dialog.append(header, body);
    return {dialog, body, close};
  }

  function field(label, value, name, active = false) {
    const block = element('div', null, 'tmv3-box-field');
    const symbol = element('span', null, 'tmv3-box-field-icon');
    symbol.append(icon(name));
    const copy = element('div');
    if (typeof value === 'string') {
      copy.append(element('strong', label), element('span', value, active ? 'tmv3-box-status-good' : ''));
    } else {
      const caption = element('label', label);
      caption.htmlFor = value.id;
      copy.append(caption, value);
    }
    block.append(symbol, copy);
    return block;
  }

  function timeline(row, requestStatus, access, formatDate) {
    const list = element('ol', null, 'tmv3-box-timeline');
    list.setAttribute('aria-label', 'Parcours de la demande');
    const steps = [
      ['Demande', formatDate(row.requested_at), Boolean(row.requested_at), 'paper'],
      [row.decided_at ? requestStatus : 'Décision', formatDate(row.decided_at), row.status === 'approved_pending_provider', 'check'],
      [row.mailbox_state === 'active' ? 'Boîte active' : 'Accès à la boîte', access, row.mailbox_state === 'active', 'i-mail']
    ];
    for (const [label, value, complete, name] of steps) {
      const step = element('li', null, complete ? 'is-complete' : '');
      const symbol = element('span', null, 'tmv3-box-step-icon');
      symbol.append(icon(name));
      step.append(symbol, element('strong', label), element('span', value));
      list.append(step);
    }
    return list;
  }

  function feedback() {
    const note = element('p', null, 'tmv3-box-feedback');
    note.setAttribute('role', 'status');
    return note;
  }

  async function submit(dialog, controls, note, perform) {
    if (dialog.dataset.saving === 'true') return;
    dialog.dataset.saving = 'true';
    const disabled = controls.map(control => control.disabled);
    controls.forEach(control => { control.disabled = true; });
    const preventClose = event => event.preventDefault();
    dialog.addEventListener('cancel', preventClose);
    note.textContent = 'Enregistrement en cours…';
    try {
      await perform();
      dialog.close();
    } catch (error) {
      note.textContent = error.message || 'Impossible d’enregistrer la modification.';
    } finally {
      delete dialog.dataset.saving;
      dialog.removeEventListener('cancel', preventClose);
      controls.forEach((control, index) => { control.disabled = disabled[index]; });
    }
  }

  function open({mode, row, trigger, requestStatus, canChangeAccess, formatDate, changeAccess}) {
    if (document.getElementById('tmv3-box-title')) return;
    if (mode === 'access') return confirmAccess(row, trigger, requestStatus, changeAccess);

    const editing = mode === 'edit';
    const access = accessLabels[row.mailbox_state] || 'Non renseigné';
    const {dialog, body, close} = createBox(mode,
      editing ? 'Modifier la boîte de messagerie' : 'Détails de la boîte',
      editing ? 'Gérez l’accès à cette boîte de messagerie.' : 'Toutes les informations relatives à cette boîte de messagerie',
      editing ? 'i-edit' : 'i-mail', trigger);
    body.append(identity(row, requestStatus));

    const grid = element('div', null, 'tmv3-box-grid');
    const form = editing ? element('form') : body;
    const note = feedback();
    const footer = element('footer', null, 'tmv3-box-footer');
    const cancel = button(editing ? 'Annuler' : 'Fermer', () => dialog.close());
    let select;
    if (editing && canChangeAccess) {
      select = element('select'); select.id = 'tmv3-box-access';
      for (const state of ['active', 'suspended']) {
        const option = element('option', accessLabels[state]); option.value = state; select.append(option);
      }
      select.value = row.mailbox_state;
    }

    grid.append(field('Adresse professionnelle', row.proposed_address || '—', 'i-mail'),
      field('Type de compte', mailboxType(row), 'i-user'),
      field('Identifiant utilisateur', String(row.user_id), 'i-user'),
      field('Accès à la boîte', select || access, 'i-key', row.mailbox_state === 'active'),
      field('Profil artisan', String(row.artisan_id ?? '—'), 'i-shield'),
      editing ? field('Statut de la demande', requestStatus, 'paper') : field('Date de demande', formatDate(row.requested_at), 'clock'));
    form.append(grid, timeline(row, requestStatus, access, formatDate));

    if (editing) {
      if (!select) note.textContent = 'L’accès ne peut être modifié que pour une boîte déjà activée.';
      const history = element('details', null, 'tmv3-box-history');
      history.append(element('summary', 'Historique'),
        element('p', 'Demande reçue · ' + formatDate(row.requested_at)),
        element('p', 'Confirmation · ' + formatDate(row.confirmed_at)),
        element('p', 'Décision · ' + formatDate(row.decided_at)));
      const save = button('Enregistrer les modifications', () => {}, 'primary');
      save.type = 'submit'; save.disabled = true;
      select?.addEventListener('change', () => { save.disabled = select.value === row.mailbox_state; });
      form.addEventListener('submit', event => {
        event.preventDefault();
        if (save.disabled || !['active', 'suspended'].includes(select?.value)) return;
        const action = select.value === 'active' ? 'restore' : 'suspend';
        void submit(dialog, [close, select, save, cancel], note, () => changeAccess(action));
      });
      footer.append(history, cancel, save);
      form.append(note, footer);
      body.append(form);
    } else {
      footer.append(element('span', 'Décision · ' + formatDate(row.decided_at)), cancel);
      body.append(footer);
    }
    display(dialog, editing && select ? select : close);
  }

  function confirmAccess(row, trigger, requestStatus, changeAccess) {
    const suspended = row.mailbox_state === 'suspended';
    const {dialog, body, close} = createBox(suspended ? 'edit' : 'danger',
      suspended ? 'Réactiver la boîte de messagerie ?' : 'Désactiver la boîte de messagerie ?',
      suspended ? 'Le compte pourra de nouveau accéder à sa boîte.' : 'L’accès à la boîte sera suspendu.',
      suspended ? 'check' : 'i-trash', trigger);
    const warning = element('div', null, 'tmv3-box-warning');
    warning.append(element('strong', suspended ? 'Accès au compte' : 'À savoir'),
      element('p', suspended ? 'Le compte doit être actif et vérifié pour retrouver son accès.' : 'Les messages et l’historique sont conservés. La boîte pourra être réactivée depuis cette page.'));
    const note = feedback();
    const footer = element('footer', null, 'tmv3-box-footer');
    const cancel = button('Annuler', () => dialog.close());
    const confirm = button(suspended ? 'Réactiver la boîte' : 'Désactiver la boîte', () => {
      void submit(dialog, [close, cancel, confirm], note, () => changeAccess(suspended ? 'restore' : 'suspend'));
    }, suspended ? 'primary' : 'danger');
    footer.append(cancel, confirm);
    body.append(identity(row, requestStatus), warning, note, footer);
    display(dialog, cancel);
  }

  return {open, createDialog, display, submit};
})();
