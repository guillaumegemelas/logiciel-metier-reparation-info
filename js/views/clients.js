/**
 * Onglet 3 : Base Clients
 * - Recherche instantanée (nom, entreprise, email, téléphone)
 * - Ajout, édition et suppression de clients
 * - Fiche client détaillée avec historique complet des matériels déposés
 */

import {
  getClients,
  getClientById,
  saveClient,
  deleteClient,
  getDossiersByClientId,
  getDevisByDossierId,
} from '../storage.js';
import { getMaterielById } from '../catalogue.js';
import {
  escapeHtml,
  formatCurrency,
  formatDate,
  getInitials,
  getStatusCssSuffix,
  normalizeText,
  showToast,
} from '../utils.js';

const state = {
  searchQuery: '',
  selectedClientId: null,
};

let callbacks = {
  onNewIntakeForClient: () => {},
  onEditDossier: () => {},
  onPrintDevis: () => {},
  onDataChanged: () => {},
};

export function initClientsView(cbs) {
  callbacks = { ...callbacks, ...cbs };
}

export function renderClientsView() {
  const container = document.getElementById('view-clients');
  if (!container) return;

  const clients = getClients();
  if (!state.selectedClientId && clients.length > 0) {
    state.selectedClientId = clients[0].id;
  } else if (state.selectedClientId && !clients.some((c) => c.id === state.selectedClientId)) {
    state.selectedClientId = clients[0]?.id || null;
  }

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Base Clients</h1>
        <p class="page-subtitle">Annuaire clients, coordonnées professionnelles et historique des dépôts en atelier.</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-primary" id="clients-btn-add">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          <span>Nouveau client</span>
        </button>
      </div>
    </div>

    <div class="clients-layout">
      <!-- LISTE DES CLIENTS -->
      <div class="card">
        <div class="card-header">
          <div class="card-title">Clients enregistrés (${clients.length})</div>
          <div class="search-box" style="min-width: 240px; flex: 0 1 280px;">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input type="search" class="input input-sm" id="clients-search-input" placeholder="Nom, entreprise, email, tél..." value="${escapeHtml(state.searchQuery)}" />
          </div>
        </div>
        <div id="clients-list-container"></div>
      </div>

      <!-- FICHE CLIENT & HISTORIQUE -->
      <div id="client-detail-container"></div>
    </div>
  `;

  document.getElementById('clients-btn-add')?.addEventListener('click', () => {
    openClientModal(null);
  });

  document.getElementById('clients-search-input')?.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderClientsList();
  });

  renderClientsList();
  renderClientDetail();
}

function renderClientsList() {
  const container = document.getElementById('clients-list-container');
  if (!container) return;

  const q = normalizeText(state.searchQuery);
  const clients = getClients().filter((c) => {
    if (!q) return true;
    return normalizeText(`${c.id} ${c.nom} ${c.entreprise} ${c.telephone} ${c.email}`).includes(q);
  });

  if (clients.length === 0) {
    container.innerHTML = `
      <div class="empty-state">
        <h3>Aucun client trouvé</h3>
        <p>Ajustez votre recherche ou ajoutez un nouveau client.</p>
      </div>
    `;
    return;
  }

  container.innerHTML = clients
    .map((client) => {
      const dossiersCount = getDossiersByClientId(client.id).length;
      const isSelected = client.id === state.selectedClientId;
      return `
        <div class="client-list-item ${isSelected ? 'is-selected' : ''}" data-client-id="${escapeHtml(client.id)}">
          <div class="client-list-left">
            <div class="client-avatar">${escapeHtml(getInitials(client.nom))}</div>
            <div style="min-width: 0;">
              <div class="cell-primary">${escapeHtml(client.nom)}</div>
              <div class="cell-secondary">${escapeHtml(client.entreprise || 'Particulier')} · ${escapeHtml(client.telephone || client.email || '—')}</div>
            </div>
          </div>
          <span class="badge badge-neutral">${dossiersCount} dépôt${dossiersCount > 1 ? 's' : ''}</span>
        </div>
      `;
    })
    .join('');

  container.querySelectorAll('.client-list-item').forEach((item) => {
    item.addEventListener('click', () => {
      state.selectedClientId = item.dataset.clientId;
      renderClientsList();
      renderClientDetail();
    });
  });
}

function renderClientDetail() {
  const container = document.getElementById('client-detail-container');
  if (!container) return;

  const client = state.selectedClientId ? getClientById(state.selectedClientId) : null;
  if (!client) {
    container.innerHTML = `
      <div class="card">
        <div class="card-body">
          <div class="empty-state">
            <h3>Sélectionnez un client</h3>
            <p>Cliquez sur un client dans la liste pour consulter ses coordonnées et son historique de réparations.</p>
          </div>
        </div>
      </div>
    `;
    return;
  }

  const dossiers = getDossiersByClientId(client.id);
  const totalFacture = dossiers.reduce((sum, d) => {
    const q = getDevisByDossierId(d.id);
    return sum + (q ? Number(q.totalTTC || 0) : 0);
  }, 0);

  container.innerHTML = `
    <div class="card">
      <div class="card-header">
        <div style="display: flex; align-items: center; gap: 12px;">
          <div class="client-avatar">${escapeHtml(getInitials(client.nom))}</div>
          <div>
            <div class="card-title">${escapeHtml(client.nom)}</div>
            <div class="card-subtitle">${escapeHtml(client.entreprise || 'Client particulier')} · ${escapeHtml(client.id)}</div>
          </div>
        </div>
        <div style="display: flex; gap: 6px;">
          <button type="button" class="btn btn-secondary btn-xs" id="client-btn-edit">Modifier</button>
          <button type="button" class="btn btn-danger-soft btn-xs" id="client-btn-delete">Supprimer</button>
        </div>
      </div>

      <div class="card-body">
        <div class="client-detail-meta">
          <div>
            <div class="meta-item-label">Téléphone</div>
            <div class="meta-item-value">${escapeHtml(client.telephone || 'Non renseigné')}</div>
          </div>
          <div>
            <div class="meta-item-label">Email</div>
            <div class="meta-item-value">${escapeHtml(client.email || 'Non renseigné')}</div>
          </div>
          <div>
            <div class="meta-item-label">Matériels déposés</div>
            <div class="meta-item-value">${dossiers.length} dossier(s)</div>
          </div>
          <div>
            <div class="meta-item-label">Total devisé TTC</div>
            <div class="meta-item-value tabular-nums">${formatCurrency(totalFacture)}</div>
          </div>
        </div>

        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px;">
          <h3 style="font-size: 14px; font-weight: 600;">Historique des matériels déposés</h3>
          <button type="button" class="btn btn-soft btn-xs" id="client-btn-new-intake">+ Nouvelle prise en charge</button>
        </div>

        ${
          dossiers.length === 0
            ? `<div class="quote-empty-lines" style="margin-bottom: 0;">Aucun matériel déposé pour ce client à ce jour.</div>`
            : `
          <div class="history-list">
            ${dossiers
              .map((dossier) => {
                const mat = getMaterielById(dossier.materielId);
                const devis = getDevisByDossierId(dossier.id);
                const statusClass = `badge-${getStatusCssSuffix(dossier.statut)}`;
                return `
                  <div class="history-card">
                    <div class="history-card-top">
                      <div class="cell-primary">${escapeHtml(mat ? `${mat.marque} ${mat.modele}` : dossier.materielId)}</div>
                      <span class="badge ${statusClass}">${escapeHtml(dossier.statut)}</span>
                    </div>
                    <div class="cell-secondary">
                      ${escapeHtml(dossier.id)} · Déposé le ${formatDate(dossier.dateCreation)} · S/N : ${escapeHtml(dossier.numeroSerie || 'N/A')}
                    </div>
                    <p style="font-size: 12.5px; color: var(--text-secondary); margin-top: 6px;">
                      ${escapeHtml(dossier.symptome || '—')}
                    </p>
                    <div class="history-card-actions">
                      <strong class="tabular-nums" style="font-size: 13px;">
                        ${devis ? `${formatCurrency(devis.totalTTC)} TTC` : 'Devis non chiffré'}
                      </strong>
                      <div style="display: flex; gap: 6px;">
                        <button type="button" class="btn btn-secondary btn-xs" data-hist-edit="${escapeHtml(dossier.id)}">Ouvrir</button>
                        <button type="button" class="btn btn-soft btn-xs" data-hist-print="${escapeHtml(dossier.id)}">Devis PDF</button>
                      </div>
                    </div>
                  </div>
                `;
              })
              .join('')}
          </div>
        `
        }
      </div>
    </div>
  `;

  document.getElementById('client-btn-edit')?.addEventListener('click', () => {
    openClientModal(client);
  });

  document.getElementById('client-btn-delete')?.addEventListener('click', () => {
    if (!window.confirm(`Supprimer le client « ${client.nom} » ?`)) return;
    const result = deleteClient(client.id);
    if (!result.ok) {
      showToast(result.reason, 'error');
      return;
    }
    state.selectedClientId = null;
    showToast(`Client « ${client.nom} » supprimé.`, 'info');
    callbacks.onDataChanged();
    renderClientsView();
  });

  document.getElementById('client-btn-new-intake')?.addEventListener('click', () => {
    callbacks.onNewIntakeForClient(client.id);
  });

  container.querySelectorAll('[data-hist-edit]').forEach((btn) => {
    btn.addEventListener('click', () => callbacks.onEditDossier(btn.dataset.histEdit));
  });

  container.querySelectorAll('[data-hist-print]').forEach((btn) => {
    btn.addEventListener('click', () => callbacks.onPrintDevis(btn.dataset.histPrint));
  });
}

/**
 * Ouvre la modale d'ajout ou de modification d'un client.
 */
export function openClientModal(clientToEdit = null) {
  const modal = document.getElementById('modal-client');
  const titleEl = document.getElementById('modal-client-title');
  const bodyEl = document.getElementById('client-modal-body');
  if (!modal || !titleEl || !bodyEl) return;

  titleEl.textContent = clientToEdit
    ? `Modifier le client (${clientToEdit.id})`
    : 'Nouveau client';

  bodyEl.innerHTML = `
    <form id="client-modal-form">
      <div class="form-grid">
        <div class="form-group span-2">
          <label class="form-label" for="cm-nom">Nom complet <span class="req">*</span></label>
          <input type="text" class="input" id="cm-nom" required value="${escapeHtml(clientToEdit?.nom || '')}" placeholder="Ex : Claire Moreau" />
        </div>
        <div class="form-group span-2">
          <label class="form-label" for="cm-entreprise">Entreprise / Société</label>
          <input type="text" class="input" id="cm-entreprise" value="${escapeHtml(clientToEdit?.entreprise || '')}" placeholder="Ex : Cabinet Moreau & Associés" />
        </div>
        <div class="form-group">
          <label class="form-label" for="cm-tel">Téléphone</label>
          <input type="tel" class="input" id="cm-tel" value="${escapeHtml(clientToEdit?.telephone || '')}" placeholder="01 42 68 14 22" />
        </div>
        <div class="form-group">
          <label class="form-label" for="cm-email">Email</label>
          <input type="email" class="input" id="cm-email" value="${escapeHtml(clientToEdit?.email || '')}" placeholder="nom@entreprise.fr" />
        </div>
      </div>

      <div class="modal-footer">
        <button type="button" class="btn btn-secondary" data-close-modal="modal-client">Annuler</button>
        <button type="submit" class="btn btn-primary">${clientToEdit ? 'Enregistrer' : 'Créer le client'}</button>
      </div>
    </form>
  `;

  modal.classList.remove('hidden');
  document.getElementById('cm-nom')?.focus();

  bodyEl.querySelector('[data-close-modal]')?.addEventListener('click', () => {
    modal.classList.add('hidden');
  });

  document.getElementById('client-modal-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const saved = saveClient({
      id: clientToEdit?.id || null,
      nom: document.getElementById('cm-nom').value,
      entreprise: document.getElementById('cm-entreprise').value,
      telephone: document.getElementById('cm-tel').value,
      email: document.getElementById('cm-email').value,
    });

    state.selectedClientId = saved.id;
    modal.classList.add('hidden');
    showToast(
      clientToEdit
        ? `Fiche client « ${saved.nom} » mise à jour.`
        : `Client « ${saved.nom} » ajouté.`,
      'success'
    );
    callbacks.onDataChanged();
    renderClientsView();
  });
}
