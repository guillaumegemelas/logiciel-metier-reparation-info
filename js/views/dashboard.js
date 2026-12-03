/**
 * Onglet 1 : Tableau de bord / Dossiers en cours
 * - Indicateurs clés (KPIs)
 * - Filtrage par statut (Tous, En attente devis, En réparation, Terminé) + recherche instantanée
 * - Changement de statut en direct, édition du dossier/devis, aperçu/impression du devis
 */

import {
  getClients,
  getDossiers,
  getDevisList,
  updateDossierStatut,
  deleteDossier,
} from '../storage.js';
import { getMaterielById } from '../catalogue.js';
import {
  STATUTS_DOSSIER,
  escapeHtml,
  formatCurrency,
  formatDate,
  getStatusCssSuffix,
  normalizeText,
  showToast,
} from '../utils.js';

const state = {
  filterStatut: 'Tous',
  searchQuery: '',
};

let callbacks = {
  onNewIntake: () => {},
  onEditDossier: () => {},
  onPrintDevis: () => {},
  onDataChanged: () => {},
};

export function initDashboardView(cbs) {
  callbacks = { ...callbacks, ...cbs };
}

export function renderDashboardView() {
  const container = document.getElementById('view-dashboard');
  if (!container) return;

  const dossiers = getDossiers();
  const clientsMap = new Map(getClients().map((c) => [c.id, c]));
  const devisByDossier = new Map(getDevisList().map((q) => [q.dossierId, q]));

  const countAttente = dossiers.filter((d) => d.statut === 'En attente devis').length;
  const countReparation = dossiers.filter((d) => d.statut === 'En réparation').length;
  const countTermine = dossiers.filter((d) => d.statut === 'Terminé').length;
  const totalDevisTTC = dossiers.reduce((sum, d) => {
    const q = devisByDossier.get(d.id);
    return sum + (q ? Number(q.totalTTC || 0) : 0);
  }, 0);

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">Tableau de bord atelier</h1>
        <p class="page-subtitle">Suivi en temps réel des matériels pris en charge et de leurs devis associés.</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-primary" id="dash-btn-new-dossier">
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>
          <span>Nouvelle prise en charge</span>
        </button>
      </div>
    </div>

    <div class="kpi-grid">
      <div class="kpi-card">
        <div class="kpi-label">
          <span>En attente devis</span>
          <span class="kpi-dot amber"></span>
        </div>
        <div class="kpi-value">${countAttente}</div>
        <div class="kpi-meta">À chiffrer ou validation client</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">
          <span>En réparation</span>
          <span class="kpi-dot blue"></span>
        </div>
        <div class="kpi-value">${countReparation}</div>
        <div class="kpi-meta">Interventions en cours à l'établi</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">
          <span>Terminés</span>
          <span class="kpi-dot green"></span>
        </div>
        <div class="kpi-value">${countTermine}</div>
        <div class="kpi-meta">Prêts pour restitution client</div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">
          <span>Volume devisé (TTC)</span>
          <span class="kpi-dot slate"></span>
        </div>
        <div class="kpi-value">${formatCurrency(totalDevisTTC)}</div>
        <div class="kpi-meta">Sur ${dossiers.length} dossier(s) enregistré(s)</div>
      </div>
    </div>

    <div class="card">
      <div class="card-header">
        <div class="toolbar-row" style="width: 100%;">
          <div class="filter-pills" id="dash-status-filters">
            ${renderFilterPill('Tous', dossiers.length)}
            ${renderFilterPill('En attente devis', countAttente)}
            ${renderFilterPill('En réparation', countReparation)}
            ${renderFilterPill('Terminé', countTermine)}
          </div>
          <div class="search-box" style="min-width: 260px; flex: 0 1 320px;">
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
            <input type="search" class="input input-sm" id="dash-search-input" placeholder="Rechercher dossier, client, modèle, N° série..." value="${escapeHtml(state.searchQuery)}" />
          </div>
        </div>
      </div>
      <div id="dash-table-container"></div>
    </div>
  `;

  document.getElementById('dash-btn-new-dossier')?.addEventListener('click', () => {
    callbacks.onNewIntake();
  });

  document.getElementById('dash-status-filters')?.addEventListener('click', (e) => {
    const pill = e.target.closest('.filter-pill');
    if (!pill) return;
    state.filterStatut = pill.dataset.statut;
    document.querySelectorAll('#dash-status-filters .filter-pill').forEach((el) => {
      el.classList.toggle('is-active', el.dataset.statut === state.filterStatut);
    });
    renderDossiersTable(dossiers, clientsMap, devisByDossier);
  });

  document.getElementById('dash-search-input')?.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    renderDossiersTable(dossiers, clientsMap, devisByDossier);
  });

  renderDossiersTable(dossiers, clientsMap, devisByDossier);
}

function renderFilterPill(label, count) {
  const activeClass = state.filterStatut === label ? 'is-active' : '';
  return `
    <button type="button" class="filter-pill ${activeClass}" data-statut="${escapeHtml(label)}">
      <span>${escapeHtml(label)}</span>
      <span class="pill-count">${count}</span>
    </button>
  `;
}

function renderDossiersTable(dossiers, clientsMap, devisByDossier) {
  const tableContainer = document.getElementById('dash-table-container');
  if (!tableContainer) return;

  const q = normalizeText(state.searchQuery);
  const filtered = dossiers
    .filter((d) => state.filterStatut === 'Tous' || d.statut === state.filterStatut)
    .filter((d) => {
      if (!q) return true;
      const client = clientsMap.get(d.clientId);
      const mat = getMaterielById(d.materielId);
      const haystack = normalizeText(
        `${d.id} ${d.numeroSerie} ${d.symptome} ${d.statut} ${client?.nom || ''} ${client?.entreprise || ''} ${mat?.marque || ''} ${mat?.modele || ''} ${mat?.categorie || ''}`
      );
      return haystack.includes(q);
    })
    .sort((a, b) => new Date(b.dateCreation) - new Date(a.dateCreation));

  if (filtered.length === 0) {
    tableContainer.innerHTML = `
      <div class="empty-state">
        <div class="empty-state-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/></svg>
        </div>
        <h3>Aucun dossier correspondant</h3>
        <p>${dossiers.length === 0 ? 'Créez votre première prise en charge matériel pour démarrer.' : 'Essayez de modifier vos filtres ou votre recherche.'}</p>
        ${dossiers.length === 0 ? '<button type="button" class="btn btn-primary btn-sm" id="dash-empty-new">+ Nouvelle prise en charge</button>' : ''}
      </div>
    `;
    document.getElementById('dash-empty-new')?.addEventListener('click', () => callbacks.onNewIntake());
    return;
  }

  tableContainer.innerHTML = `
    <div class="table-responsive">
      <table class="data-table">
        <thead>
          <tr>
            <th>Dossier</th>
            <th>Client</th>
            <th>Matériel &amp; N° Série</th>
            <th>Symptôme déclaré</th>
            <th>Statut</th>
            <th>Devis TTC</th>
            <th style="text-align: right;">Actions</th>
          </tr>
        </thead>
        <tbody>
          ${filtered
            .map((dossier) => {
              const client = clientsMap.get(dossier.clientId);
              const mat = getMaterielById(dossier.materielId);
              const devis = devisByDossier.get(dossier.id);
              const cssSuffix = getStatusCssSuffix(dossier.statut);

              return `
                <tr data-dossier-id="${escapeHtml(dossier.id)}">
                  <td>
                    <div class="cell-primary tabular-nums">${escapeHtml(dossier.id)}</div>
                    <div class="cell-secondary">${formatDate(dossier.dateCreation)}</div>
                  </td>
                  <td>
                    <div class="cell-primary">${escapeHtml(client ? client.nom : 'Client inconnu')}</div>
                    <div class="cell-secondary">${escapeHtml(client?.entreprise || client?.telephone || '—')}</div>
                  </td>
                  <td>
                    <div class="device-cell">
                      ${
                        mat
                          ? `<img class="device-thumb" src="${escapeHtml(mat.imageUrl)}" alt="${escapeHtml(mat.marque)} ${escapeHtml(mat.modele)}" />`
                          : ''
                      }
                      <div>
                        <div class="cell-primary">${escapeHtml(mat ? `${mat.marque} ${mat.modele}` : dossier.materielId)}</div>
                        <div class="cell-secondary">S/N : ${escapeHtml(dossier.numeroSerie || 'Non renseigné')}</div>
                      </div>
                    </div>
                  </td>
                  <td>
                    <div class="symptom-excerpt" title="${escapeHtml(dossier.symptome)}">
                      ${escapeHtml(dossier.symptome || '—')}
                    </div>
                  </td>
                  <td>
                    <select class="status-select status-${cssSuffix}" data-action="change-status" data-id="${escapeHtml(dossier.id)}" aria-label="Statut du dossier ${escapeHtml(dossier.id)}">
                      ${STATUTS_DOSSIER.map(
                        (s) =>
                          `<option value="${escapeHtml(s)}" ${s === dossier.statut ? 'selected' : ''}>${escapeHtml(s)}</option>`
                      ).join('')}
                    </select>
                  </td>
                  <td class="tabular-nums">
                    ${
                      devis
                        ? `<div class="cell-primary">${formatCurrency(devis.totalTTC)}</div>
                           <div class="cell-secondary">${escapeHtml(devis.id)} · HT ${formatCurrency(devis.totalHT)}</div>`
                        : `<span class="badge badge-neutral">Non chiffré</span>`
                    }
                  </td>
                  <td>
                    <div class="row-actions">
                      <button type="button" class="btn btn-soft btn-xs" data-action="print" data-id="${escapeHtml(dossier.id)}" title="Aperçu / Imprimer le devis">
                        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
                        <span>Aperçu / Imprimer Devis</span>
                      </button>
                      <button type="button" class="btn-icon" data-action="edit" data-id="${escapeHtml(dossier.id)}" title="Modifier le dossier et le devis">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"/></svg>
                      </button>
                      <button type="button" class="btn-icon danger" data-action="delete" data-id="${escapeHtml(dossier.id)}" title="Supprimer le dossier">
                        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6"/><path d="M14 11v6"/></svg>
                      </button>
                    </div>
                  </td>
                </tr>
              `;
            })
            .join('')}
        </tbody>
      </table>
    </div>
  `;

  tableContainer.querySelectorAll('[data-action="change-status"]').forEach((select) => {
    select.addEventListener('change', (e) => {
      const id = e.target.dataset.id;
      const newStatus = e.target.value;
      updateDossierStatut(id, newStatus);
      showToast(`Dossier ${id} passé au statut « ${newStatus} ».`, 'success');
      callbacks.onDataChanged();
      renderDashboardView();
    });
  });

  tableContainer.querySelectorAll('[data-action="print"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      callbacks.onPrintDevis(btn.dataset.id);
    });
  });

  tableContainer.querySelectorAll('[data-action="edit"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      callbacks.onEditDossier(btn.dataset.id);
    });
  });

  tableContainer.querySelectorAll('[data-action="delete"]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.id;
      if (window.confirm(`Supprimer définitivement le dossier ${id} et son devis associé ?`)) {
        deleteDossier(id);
        showToast(`Dossier ${id} supprimé.`, 'info');
        callbacks.onDataChanged();
        renderDashboardView();
      }
    });
  });
}
