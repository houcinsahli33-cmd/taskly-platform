'use strict';
// Render the genuine client/artisan mailbox with the existing admin API.
(() => {
  const base = '/api/admin/taskly-mail-v10';
  const api = (route, method = 'GET', data) => window.requeteAPI(base + route, {
    method, ...(data === undefined ? {} : {body: JSON.stringify(data)})
  });
  function message(m) {
    return {...m, copyId: String(m.id), isRead: Boolean(Number(m.isRead)),
      starred: Boolean(Number(m.starred)), archived: Boolean(Number(m.archived)),
      trashed: Boolean(Number(m.trashed))};
  }
  async function request(route, method = 'GET', data) {
    if (route.startsWith('/copies?')) {
      const result = await api('/messages?' + route.split('?')[1]);
      return {messages: result.messages.map(message), next: null};
    }
    const copy = route.match(/^\/copies\/([0-9]+)\/(read|action)$/);
    if (copy) {
      const result = await api('/messages/' + copy[1] + '/' + copy[2], method, data);
      return copy[2] === 'read' ? {message: message(result.message)} : result;
    }
    return api(route, method, data);
  }
  let mounted = false;
  async function mount() {
    const host = document.getElementById('tmv6-admin-mail');
    if (!host || mounted) return;
    mounted = true;
    const status = document.createElement('p');
    status.className = 'tm-admin-mail-status';
    status.setAttribute('role', 'status');
    status.setAttribute('aria-live', 'polite');
    status.textContent = 'Chargement de votre messagerie interne Taskly...';
    const section = document.createElement('section');
    section.setAttribute('aria-label', 'Boite mail administrateur');
    host.replaceChildren(section, status);
    try {
      await window.attendreSession();
      if (window.utilisateurCourant?.role !== 'admin') {
        throw new Error('Reconnectez-vous avec votre compte administrateur.');
      }
      const account = await api('/mailbox');
      if (account.state !== 'active') throw new Error('La boite interne administrative doit etre activee.');
      await window.afficherTasklyMailFolders(section, status,
        account,
        {request, permanentDelete: false, maxBodyLength: 10000,
          recipientSuggestions: async q => (await api('/recipients?q=' + encodeURIComponent(q))).recipients});
    } catch (error) {
      status.hidden = false;
      status.textContent = 'Chargement impossible : ' + error.message;
      const retry = document.createElement('button');
      retry.type = 'button'; retry.textContent = 'Reessayer';
      retry.addEventListener('click', () => {mounted = false; mount();});
      status.append(' ', retry);
    }
  }
  // Deferred scripts run while readyState is interactive, before auth.js starts its session.
  function startWhenSessionBegins() {
    if (document.readyState !== 'complete' && !window.tasklyAuthReady) {
      document.addEventListener('DOMContentLoaded', mount, {once: true});
      return;
    }
    return mount();
  }
  startWhenSessionBegins();
  window.addEventListener('taskly:admin-mail-visible', startWhenSessionBegins);
})();
