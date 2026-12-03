/**
 * Onglet 2 : Nouvelle prise en charge / Demande de devis
 * - Sélection client existant ou création rapide
 * - Recherche instantanée dans data/catalogue.json (marque, modèle, symptôme)
 * - Panneau "Aide au diagnostic" avec pannes connues, cause probable, notice PDF et pièces recommandées
 * - Calculateur de devis en temps réel (pièces, heures MO, taux horaire configurable, remise, HT/TVA/TTC)
 */

import {
  getClients,
  saveClient,
  getDossierById,
  saveDossier,
  getDevisByDossierId,
  saveDevis,
  getSettings,
  computeDevisTotals,
} from '../storage.js';
import {
  getCatalogue,
  getCategories,
  getMaterielById,
  searchCatalogue,
} from '../catalogue.js';
import {
  STATUTS_DOSSIER,
  escapeHtml,
  formatCurrency,
  showToast,
} from '../utils.js';

let callbacks = {
  onSaved: () => {},
  onSavedAndPrint: () => {},
  onDataChanged: () => {},
};

const state = createFreshState();

function createFreshState() {
  const settings = getSettings();
  return {
    editingDossierId: null,
    editingDevisId: null,
    clientId: '',
    showQuickClientForm: false,
    searchQuery: '',
    selectedCategory: 'Tous',
    showAllCatalogue: false,
    selectedMaterielId: null,
    numeroSerie: '',
    symptome: '',
    statut: 'En attente devis',
    checkedPannes: new Set(),
    lignesPieces: [],
    heuresMainOeuvre: 0,
    tauxHoraire: settings.tauxHoraireHT,
    remise: 0,
    tauxTVA: settings.tauxTVA,
  };
}

export function initIntakeView(cbs) {
  callbacks = { ...callbacks, ...cbs };
}

/**
 * Réinitialise le formulaire pour une nouvelle prise en charge (avec client optionnel).
 */
export function resetIntakeForm(preselectedClientId = '') {
  Object.assign(state, createFreshState());
  if (preselectedClientId) {
    state.clientId = preselectedClientId;
  }
  renderIntakeView();
}

/**
 * Charge un dossier existant (et son devis) pour édition.
 */
export function loadDossierIntoIntake(dossierId) {
  const dossier = getDossierById(dossierId);
  if (!dossier) return;
  const devis = getDevisByDossierId(dossierId);
  const settings = getSettings();

  Object.assign(state, createFreshState());
  state.editingDossierId = dossier.id;
  state.editingDevisId = devis ? devis.id : null;
  state.clientId = dossier.clientId;
  state.selectedMaterielId = dossier.materielId;
  state.numeroSerie = dossier.numeroSerie || '';
  state.symptome = dossier.symptome || '';
  state.statut = dossier.statut || 'En attente devis';

  if (devis) {
    state.lignesPieces = (devis.lignesPieces || []).map((l) => ({ ...l }));
    state.heuresMainOeuvre = Number(devis.heuresMainOeuvre ?? 0);
    state.tauxHoraire = Number(devis.tauxHoraire ?? settings.tauxHoraireHT);
    state.remise = Number(devis.remise ?? 0);
    state.tauxTVA = Number(devis.tauxTVA ?? settings.tauxTVA);
  } else {
    const mat = getMaterielById(dossier.materielId);
    state.heuresMainOeuvre = mat ? Number(mat.tempsMainOeuvreEstime || 1) : 1;
  }

  // Coche automatiquement les pannes dont les pièces sont présentes dans le devis
  const mat = getMaterielById(state.selectedMaterielId);
  if (mat && Array.isArray(mat.pannesFrequentes)) {
    const refsInQuote = new Set(state.lignesPieces.map((l) => l.reference));
    mat.pannesFrequentes.forEach((panne, idx) => {
      const rec = panne.piecesRecommandees || [];
      if (rec.length > 0 && rec.every((p) => refsInQuote.has(p.reference))) {
        state.checkedPannes.add(idx);
      }
    });
  }

  renderIntakeView();
}

/**
 * Met à jour le taux horaire / TVA si modifié dans Paramètres (hors édition existante).
 */
export function syncIntakeSettings() {
  const settings = getSettings();
  if (!state.editingDossierId) {
    state.tauxHoraire = settings.tauxHoraireHT;
    state.tauxTVA = settings.tauxTVA;
    renderQuoteCalculator();
  }
}

export function renderIntakeView() {
  const container = document.getElementById('view-intake');
  if (!container) return;

  const categories = ['Tous', ...getCategories()];

  container.innerHTML = `
    <div class="page-header">
      <div>
        <h1 class="page-title">${state.editingDossierId ? `Modifier le dossier ${escapeHtml(state.editingDossierId)}` : 'Nouvelle prise en charge & Devis'}</h1>
        <p class="page-subtitle">Identifiez le client, recherchez le matériel dans le catalogue et chiffrez l'intervention en direct.</p>
      </div>
      <div class="page-actions">
        <button type="button" class="btn btn-secondary btn-sm" id="intake-btn-reset">
          Réinitialiser le formulaire
        </button>
      </div>
    </div>

    ${
      state.editingDossierId
        ? `
      <div class="edit-banner">
        <div>
          <strong>Mode édition :</strong> vous modifiez le dossier <strong>${escapeHtml(state.editingDossierId)}</strong>${state.editingDevisId ? ` et son devis <strong>${escapeHtml(state.editingDevisId)}</strong>` : ''}.
        </div>
        <button type="button" class="btn btn-secondary btn-xs" id="intake-cancel-edit">Créer un nouveau dossier à la place</button>
      </div>
    `
        : ''
    }

    <div class="intake-layout">
      <!-- COLONNE GAUCHE : Client, Catalogue, Aide au diagnostic -->
      <div class="intake-left">
        <!-- ÉTAPE 1 : CLIENT -->
        <div class="card">
          <div class="card-header">
            <div class="card-title">
              <span class="step-pill">1</span>
              <span>Client</span>
            </div>
            <button type="button" class="btn btn-soft btn-xs" id="intake-toggle-quick-client">
              ${state.showQuickClientForm ? 'Masquer création rapide' : '+ Nouveau client rapide'}
            </button>
          </div>
          <div class="card-body">
            <div class="form-group">
              <label class="form-label" for="intake-client-select">Sélectionner un client existant <span class="req">*</span></label>
              <select class="select" id="intake-client-select"></select>
            </div>
            <div id="intake-quick-client-container"></div>
          </div>
        </div>

        <!-- ÉTAPE 2 : CATALOGUE MATÉRIEL -->
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">
                <span class="step-pill">2</span>
                <span>Matériel &amp; Recherche catalogue</span>
              </div>
              <p class="card-subtitle">Recherchez instantanément par marque, modèle ou symptôme (ex. « bourrage », « écran », « surchauffe »).</p>
            </div>
          </div>
          <div class="card-body">
            <div class="toolbar-row" style="margin-bottom: 12px;">
              <div class="search-box" style="flex: 1 1 260px;">
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="8"/><line x1="21" y1="21" x2="16.65" y2="16.65"/></svg>
                <input type="search" class="input" id="intake-catalogue-search" placeholder="Ex : Latitude, HP LaserJet, bourrage papier, batterie, buse..." value="${escapeHtml(state.searchQuery)}" />
              </div>
            </div>

            <div class="filter-pills" id="intake-category-filters">
              ${categories
                .map(
                  (cat) => `
                <button type="button" class="filter-pill ${state.selectedCategory === cat ? 'is-active' : ''}" data-category="${escapeHtml(cat)}">
                  ${escapeHtml(cat)}
                </button>
              `
                )
                .join('')}
            </div>

            <div id="intake-catalogue-results"></div>

            <div class="form-grid" style="margin-top: 18px; padding-top: 16px; border-top: 1px solid var(--border-color);">
              <div class="form-group">
                <label class="form-label" for="intake-serial">Numéro de série (S/N)</label>
                <input type="text" class="input" id="intake-serial" placeholder="Ex : PHB8K41920" value="${escapeHtml(state.numeroSerie)}" />
              </div>
              <div class="form-group">
                <label class="form-label" for="intake-statut">Statut initial du dossier</label>
                <select class="select" id="intake-statut">
                  ${STATUTS_DOSSIER.map(
                    (s) => `<option value="${escapeHtml(s)}" ${s === state.statut ? 'selected' : ''}>${escapeHtml(s)}</option>`
                  ).join('')}
                </select>
              </div>
              <div class="form-group span-2">
                <label class="form-label" for="intake-symptome">Symptôme constaté / Demande client <span class="req">*</span></label>
                <textarea class="textarea" id="intake-symptome" placeholder="Décrivez la panne constatée ou cochez une panne connue ci-dessous...">${escapeHtml(state.symptome)}</textarea>
              </div>
            </div>
          </div>
        </div>

        <!-- ÉTAPE 3 : AIDE AU DIAGNOSTIC -->
        <div id="intake-diagnostic-container"></div>
      </div>

      <!-- COLONNE DROITE : CALCULATEUR DE DEVIS EN DIRECT -->
      <aside class="intake-right">
        <div class="card">
          <div class="card-header">
            <div>
              <div class="card-title">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--primary)" stroke-width="2"><rect x="4" y="2" width="16" height="20" rx="2"/><line x1="8" y1="6" x2="16" y2="6"/><line x1="8" y1="10" x2="10" y2="10"/><line x1="14" y1="10" x2="16" y2="10"/><line x1="8" y1="14" x2="10" y2="14"/><line x1="14" y1="14" x2="16" y2="14"/><line x1="8" y1="18" x2="16" y2="18"/></svg>
                <span>Calculateur de devis</span>
              </div>
              <p class="card-subtitle">Mise à jour instantanée HT / TVA / TTC</p>
            </div>
          </div>
          <div class="card-body" id="intake-quote-calculator"></div>
        </div>
      </aside>
    </div>
  `;

  bindStaticIntakeEvents();
  renderClientSelect();
  renderQuickClientBox();
  renderCatalogueResults();
  renderDiagnosticPanel();
  renderQuoteCalculator();
}

function bindStaticIntakeEvents() {
  document.getElementById('intake-btn-reset')?.addEventListener('click', () => {
    resetIntakeForm();
    showToast('Formulaire réinitialisé.', 'info');
  });

  document.getElementById('intake-cancel-edit')?.addEventListener('click', () => {
    resetIntakeForm();
  });

  document.getElementById('intake-toggle-quick-client')?.addEventListener('click', () => {
    state.showQuickClientForm = !state.showQuickClientForm;
    const btn = document.getElementById('intake-toggle-quick-client');
    if (btn) {
      btn.textContent = state.showQuickClientForm
        ? 'Masquer création rapide'
        : '+ Nouveau client rapide';
    }
    renderQuickClientBox();
  });

  document.getElementById('intake-client-select')?.addEventListener('change', (e) => {
    state.clientId = e.target.value;
  });

  document.getElementById('intake-catalogue-search')?.addEventListener('input', (e) => {
    state.searchQuery = e.target.value;
    state.showAllCatalogue = false;
    renderCatalogueResults();
  });

  document.getElementById('intake-category-filters')?.addEventListener('click', (e) => {
    const pill = e.target.closest('.filter-pill');
    if (!pill) return;
    state.selectedCategory = pill.dataset.category;
    state.showAllCatalogue = false;
    document.querySelectorAll('#intake-category-filters .filter-pill').forEach((el) => {
      el.classList.toggle('is-active', el.dataset.category === state.selectedCategory);
    });
    renderCatalogueResults();
  });

  document.getElementById('intake-serial')?.addEventListener('input', (e) => {
    state.numeroSerie = e.target.value;
  });

  document.getElementById('intake-statut')?.addEventListener('change', (e) => {
    state.statut = e.target.value;
  });

  document.getElementById('intake-symptome')?.addEventListener('input', (e) => {
    state.symptome = e.target.value;
  });
}

function renderClientSelect() {
  const select = document.getElementById('intake-client-select');
  if (!select) return;
  const clients = getClients();
  select.innerHTML = `
    <option value="">— Choisir un client —</option>
    ${clients
      .map(
        (c) => `
      <option value="${escapeHtml(c.id)}" ${c.id === state.clientId ? 'selected' : ''}>
        ${escapeHtml(c.nom)}${c.entreprise ? ` — ${escapeHtml(c.entreprise)}` : ''} (${escapeHtml(c.telephone || c.email || c.id)})
      </option>
    `
      )
      .join('')}
  `;
}

function renderQuickClientBox() {
  const container = document.getElementById('intake-quick-client-container');
  if (!container) return;

  if (!state.showQuickClientForm) {
    container.innerHTML = '';
    return;
  }

  container.innerHTML = `
    <form class="quick-client-box" id="quick-client-form">
      <h4>Création rapide d'un nouveau client</h4>
      <div class="form-grid">
        <div class="form-group">
          <label class="form-label" for="qc-nom">Nom complet <span class="req">*</span></label>
          <input type="text" class="input input-sm" id="qc-nom" required placeholder="Ex : Julien Martin" />
        </div>
        <div class="form-group">
          <label class="form-label" for="qc-entreprise">Entreprise / Organisation</label>
          <input type="text" class="input input-sm" id="qc-entreprise" placeholder="Ex : SARL Martin Conseil" />
        </div>
        <div class="form-group">
          <label class="form-label" for="qc-tel">Téléphone</label>
          <input type="tel" class="input input-sm" id="qc-tel" placeholder="06 12 34 56 78" />
        </div>
        <div class="form-group">
          <label class="form-label" for="qc-email">Email</label>
          <input type="email" class="input input-sm" id="qc-email" placeholder="contact@entreprise.fr" />
        </div>
      </div>
      <div style="margin-top: 12px; display: flex; justify-content: flex-end; gap: 8px;">
        <button type="button" class="btn btn-ghost btn-sm" id="qc-cancel">Annuler</button>
        <button type="submit" class="btn btn-primary btn-sm">Enregistrer &amp; sélectionner</button>
      </div>
    </form>
  `;

  document.getElementById('qc-cancel')?.addEventListener('click', () => {
    state.showQuickClientForm = false;
    const toggleBtn = document.getElementById('intake-toggle-quick-client');
    if (toggleBtn) toggleBtn.textContent = '+ Nouveau client rapide';
    renderQuickClientBox();
  });

  document.getElementById('quick-client-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const nom = document.getElementById('qc-nom').value.trim();
    if (!nom) return;
    const created = saveClient({
      nom,
      entreprise: document.getElementById('qc-entreprise').value,
      telephone: document.getElementById('qc-tel').value,
      email: document.getElementById('qc-email').value,
    });
    state.clientId = created.id;
    state.showQuickClientForm = false;
    const toggleBtn = document.getElementById('intake-toggle-quick-client');
    if (toggleBtn) toggleBtn.textContent = '+ Nouveau client rapide';
    renderClientSelect();
    renderQuickClientBox();
    callbacks.onDataChanged();
    showToast(`Client « ${created.nom} » ajouté et sélectionné.`, 'success');
  });
}

function renderCatalogueResults() {
  const container = document.getElementById('intake-catalogue-results');
  if (!container) return;

  const totalCatalog = getCatalogue().length;
  const matches = searchCatalogue(state.searchQuery, state.selectedCategory);

  if (matches.length === 0) {
    container.innerHTML = `
      <div class="catalogue-results-bar">
        <span>0 résultat sur ${totalCatalog} références du catalogue</span>
      </div>
      <div class="quote-empty-lines" style="margin-top: 8px; margin-bottom: 0;">
        Aucun matériel ne correspond à « ${escapeHtml(state.searchQuery)} ». Essayez un autre mot-clé (marque, modèle ou symptôme).
      </div>
    `;
    return;
  }

  // Place le modèle actuellement sélectionné en tête pour qu'il reste visible
  const ordered = [...matches];
  if (state.selectedMaterielId) {
    const selIdx = ordered.findIndex((m) => m.item.id === state.selectedMaterielId);
    if (selIdx > 0) {
      const [selectedMatch] = ordered.splice(selIdx, 1);
      ordered.unshift(selectedMatch);
    }
  }

  const INITIAL_LIMIT = 12;
  const isTruncated = !state.showAllCatalogue && ordered.length > INITIAL_LIMIT;
  const visible = isTruncated ? ordered.slice(0, INITIAL_LIMIT) : ordered;

  container.innerHTML = `
    <div class="catalogue-results-bar">
      <span>
        <strong>${matches.length}</strong> modèle${matches.length > 1 ? 's' : ''} affiché${matches.length > 1 ? 's' : ''}
        ${matches.length < totalCatalog ? `sur ${totalCatalog} références` : `(${totalCatalog} références en base)`}
      </span>
      ${
        state.showAllCatalogue && ordered.length > INITIAL_LIMIT
          ? `<button type="button" class="btn btn-ghost btn-xs" id="btn-collapse-catalogue">Réduire la liste</button>`
          : ''
      }
    </div>
    <div class="catalogue-scroll-wrap">
      <div class="catalogue-grid">
        ${visible
          .map(({ item, matchedSymptome }) => {
            const isSelected = item.id === state.selectedMaterielId;
            return `
              <button type="button" class="catalogue-card ${isSelected ? 'is-selected' : ''}" data-materiel-id="${escapeHtml(item.id)}">
                <div class="catalogue-card-top">
                  <img class="catalogue-card-img" loading="lazy" src="${escapeHtml(item.imageUrl)}" alt="${escapeHtml(item.marque)} ${escapeHtml(item.modele)}" />
                  <div>
                    <div class="catalogue-card-cat">${escapeHtml(item.categorie)}</div>
                    <div class="catalogue-card-name">${escapeHtml(item.marque)} ${escapeHtml(item.modele)}</div>
                  </div>
                </div>
                ${
                  matchedSymptome
                    ? `<div class="catalogue-match-hint">Symptôme associé : ${escapeHtml(matchedSymptome)}</div>`
                    : ''
                }
                <div class="catalogue-card-meta">
                  <span>${(item.pannesFrequentes || []).length} pannes connues</span>
                  <span>MO estimée : ${item.tempsMainOeuvreEstime} h</span>
                </div>
              </button>
            `;
          })
          .join('')}
      </div>
    </div>
    ${
      isTruncated
        ? `
      <div class="catalogue-more-row">
        <button type="button" class="btn btn-secondary btn-sm" id="btn-expand-catalogue">
          Afficher les ${ordered.length - INITIAL_LIMIT} autres modèles (${ordered.length} au total)
        </button>
      </div>
    `
        : ''
    }
  `;

  container.querySelectorAll('.catalogue-card').forEach((card) => {
    card.addEventListener('click', () => {
      selectMateriel(card.dataset.materielId);
    });
  });

  document.getElementById('btn-expand-catalogue')?.addEventListener('click', () => {
    state.showAllCatalogue = true;
    renderCatalogueResults();
  });

  document.getElementById('btn-collapse-catalogue')?.addEventListener('click', () => {
    state.showAllCatalogue = false;
    renderCatalogueResults();
  });
}

function selectMateriel(materielId) {
  const isDifferent = state.selectedMaterielId !== materielId;
  state.selectedMaterielId = materielId;
  const mat = getMaterielById(materielId);

  if (isDifferent && mat) {
    state.checkedPannes.clear();
    // Préremplit le temps estimé de main d'œuvre du modèle
    state.heuresMainOeuvre = Number(mat.tempsMainOeuvreEstime || 1);
  }

  renderCatalogueResults();
  renderDiagnosticPanel();
  renderQuoteCalculator();
}

function renderDiagnosticPanel() {
  const container = document.getElementById('intake-diagnostic-container');
  if (!container) return;

  const mat = getMaterielById(state.selectedMaterielId);
  if (!mat) {
    container.innerHTML = `
      <div class="card">
        <div class="card-body">
          <div class="empty-state" style="padding: 26px 16px;">
            <div class="empty-state-icon">
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>
            </div>
            <h3>Aide au diagnostic</h3>
            <p style="margin-bottom: 0;">Sélectionnez un modèle ci-dessus pour afficher ses pannes fréquentes, la notice technique (Service Manual PDF) et les pièces recommandées.</p>
          </div>
        </div>
      </div>
    `;
    return;
  }

  container.innerHTML = `
    <div class="card diagnostic-panel">
      <div class="card-header">
        <div class="card-title">
          <span class="step-pill">3</span>
          <span>Aide au diagnostic — ${escapeHtml(mat.marque)} ${escapeHtml(mat.modele)}</span>
        </div>
        <a class="btn btn-secondary btn-sm" href="${escapeHtml(mat.lienNotice)}" target="_blank" rel="noopener noreferrer">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
          <span>Notice / Vue éclatée (PDF)</span>
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"/><polyline points="15 3 21 3 21 9"/><line x1="10" y1="14" x2="21" y2="3"/></svg>
        </a>
      </div>
      <div class="card-body">
        <div class="diagnostic-device-bar">
          <div class="diagnostic-device-info">
            <img src="${escapeHtml(mat.imageUrl)}" alt="${escapeHtml(mat.marque)} ${escapeHtml(mat.modele)}" />
            <div>
              <div class="cell-primary">${escapeHtml(mat.marque)} ${escapeHtml(mat.modele)}</div>
              <div class="cell-secondary">${escapeHtml(mat.categorie)} · Temps d'intervention estimé : <strong>${mat.tempsMainOeuvreEstime} h</strong></div>
            </div>
          </div>
          <span class="badge badge-neutral">Cochez une panne pour préremplir le devis</span>
        </div>

        <div class="panne-list">
          ${(mat.pannesFrequentes || [])
            .map((panne, idx) => {
              const checked = state.checkedPannes.has(idx);
              return `
                <div class="panne-card ${checked ? 'is-checked' : ''}">
                  <label class="panne-header">
                    <input type="checkbox" class="panne-checkbox" data-panne-idx="${idx}" ${checked ? 'checked' : ''} />
                    <div>
                      <div class="panne-symptome">${escapeHtml(panne.symptome)}</div>
                      <div class="panne-cause"><strong>Cause probable :</strong> ${escapeHtml(panne.causeProbable)}</div>
                    </div>
                  </label>
                  <div class="panne-parts">
                    ${(panne.piecesRecommandees || [])
                      .map(
                        (piece, pIdx) => `
                      <div class="panne-part-row">
                        <div>
                          <span>${escapeHtml(piece.nom)}</span>
                          <span class="panne-part-ref">${escapeHtml(piece.reference)}</span>
                        </div>
                        <div style="display: flex; align-items: center; gap: 8px; flex-shrink: 0;">
                          <strong class="tabular-nums">${formatCurrency(piece.prixHT)} HT</strong>
                          <button type="button" class="btn btn-soft btn-xs" data-add-piece="${idx}:${pIdx}">+ Ajouter</button>
                        </div>
                      </div>
                    `
                      )
                      .join('')}
                  </div>
                </div>
              `;
            })
            .join('')}
        </div>
      </div>
    </div>
  `;

  container.querySelectorAll('.panne-checkbox').forEach((checkbox) => {
    checkbox.addEventListener('change', (e) => {
      const idx = parseInt(e.target.dataset.panneIdx, 10);
      togglePanne(mat, idx, e.target.checked);
    });
  });

  container.querySelectorAll('[data-add-piece]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const [panneIdx, pieceIdx] = btn.dataset.addPiece.split(':').map(Number);
      const piece = mat.pannesFrequentes?.[panneIdx]?.piecesRecommandees?.[pieceIdx];
      if (!piece) return;
      addPieceToQuote(piece);
      showToast(`Pièce « ${piece.nom} » ajoutée au devis.`, 'info');
    });
  });
}

function togglePanne(mat, idx, isChecked) {
  const panne = mat.pannesFrequentes?.[idx];
  if (!panne) return;

  if (isChecked) {
    state.checkedPannes.add(idx);
    // Remplit ou complète le champ symptôme
    const symInput = document.getElementById('intake-symptome');
    if (!state.symptome.trim()) {
      state.symptome = panne.symptome;
    } else if (!state.symptome.includes(panne.symptome)) {
      state.symptome = `${state.symptome.trim()} ; ${panne.symptome}`;
    }
    if (symInput) symInput.value = state.symptome;

    // Ajoute les pièces recommandées sans créer de doublons
    (panne.piecesRecommandees || []).forEach((piece) => {
      const exists = state.lignesPieces.some((l) => l.reference === piece.reference);
      if (!exists) {
        state.lignesPieces.push({
          nom: piece.nom,
          reference: piece.reference,
          prixHT: Number(piece.prixHT),
          quantite: 1,
        });
      }
    });

    // Si heures MO à 0, applique le temps estimé du modèle
    if (!state.heuresMainOeuvre) {
      state.heuresMainOeuvre = Number(mat.tempsMainOeuvreEstime || 1);
    }
  } else {
    state.checkedPannes.delete(idx);
    const refsToRemove = new Set((panne.piecesRecommandees || []).map((p) => p.reference));
    state.lignesPieces = state.lignesPieces.filter((l) => !refsToRemove.has(l.reference));
  }

  renderDiagnosticPanel();
  renderQuoteCalculator();
}

function addPieceToQuote(piece) {
  const existing = state.lignesPieces.find(
    (l) => l.reference && piece.reference && l.reference === piece.reference
  );
  if (existing) {
    existing.quantite += 1;
  } else {
    state.lignesPieces.push({
      nom: piece.nom,
      reference: piece.reference || 'DIVERS',
      prixHT: Number(piece.prixHT || 0),
      quantite: 1,
    });
  }
  renderQuoteCalculator();
}

function renderQuoteCalculator() {
  const container = document.getElementById('intake-quote-calculator');
  if (!container) return;

  const totals = computeDevisTotals({
    lignesPieces: state.lignesPieces,
    heuresMainOeuvre: state.heuresMainOeuvre,
    tauxHoraire: state.tauxHoraire,
    remise: state.remise,
    tauxTVA: state.tauxTVA,
  });

  container.innerHTML = `
    <div style="margin-bottom: 10px; display: flex; align-items: center; justify-content: space-between;">
      <span class="form-label">Pièces détachées (${state.lignesPieces.length})</span>
      <span class="cell-secondary tabular-nums" id="calc-parts-subtotal">Sous-total : ${formatCurrency(totals.totalPiecesHT)} HT</span>
    </div>

    ${
      state.lignesPieces.length === 0
        ? `<div class="quote-empty-lines">Aucune pièce ajoutée. Cochez une panne dans l'aide au diagnostic ou ajoutez une pièce libre ci-dessous.</div>`
        : `
      <div class="quote-lines-list">
        ${state.lignesPieces
          .map(
            (line, idx) => `
          <div class="quote-line-item">
            <div class="quote-line-info">
              <div class="quote-line-name" title="${escapeHtml(line.nom)}">${escapeHtml(line.nom)}</div>
              <div class="quote-line-ref">${escapeHtml(line.reference || 'SANS-REF')}</div>
            </div>
            <input type="number" min="1" step="1" class="input input-sm tabular-nums" data-line-qty="${idx}" value="${line.quantite}" title="Quantité" aria-label="Quantité" />
            <input type="number" min="0" step="0.5" class="input input-sm tabular-nums" data-line-price="${idx}" value="${line.prixHT}" title="Prix unitaire HT (€)" aria-label="Prix HT" />
            <button type="button" class="btn-icon danger" data-remove-line="${idx}" title="Retirer cette pièce" style="width: 28px; height: 28px;">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
            </button>
          </div>
        `
          )
          .join('')}
      </div>
    `
    }

    <form class="custom-part-form" id="add-custom-part-form">
      <input type="text" class="input input-sm" id="cp-nom" placeholder="Pièce libre..." required />
      <input type="text" class="input input-sm" id="cp-ref" placeholder="Réf." />
      <input type="number" min="0" step="0.5" class="input input-sm tabular-nums" id="cp-prix" placeholder="€ HT" required />
      <button type="submit" class="btn btn-secondary btn-sm" title="Ajouter cette pièce">+</button>
    </form>

    <div class="labor-box">
      <div class="labor-box-title">
        <span>Main d'œuvre &amp; Remise</span>
        <strong class="tabular-nums">${formatCurrency(totals.forfaitMainOeuvre)} HT</strong>
      </div>
      <div class="labor-inputs">
        <div class="form-group">
          <label class="form-label" for="calc-heures">Temps (h)</label>
          <input type="number" min="0" step="0.25" class="input input-sm tabular-nums" id="calc-heures" value="${state.heuresMainOeuvre}" />
        </div>
        <div class="form-group">
          <label class="form-label" for="calc-taux">Taux (€ HT/h)</label>
          <input type="number" min="0" step="1" class="input input-sm tabular-nums" id="calc-taux" value="${state.tauxHoraire}" />
        </div>
        <div class="form-group">
          <label class="form-label" for="calc-remise">Remise (%)</label>
          <input type="number" min="0" max="100" step="1" class="input input-sm tabular-nums" id="calc-remise" value="${state.remise}" />
        </div>
      </div>
    </div>

    <div class="quote-totals tabular-nums" id="calc-totals-display">
      ${renderQuoteTotalsHtml(totals)}
    </div>

    <div class="quote-actions-stack">
      <button type="button" class="btn btn-primary btn-block" id="intake-btn-save-print">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 6 2 18 2 18 9"/><path d="M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="8"/></svg>
        <span>${state.editingDossierId ? 'Mettre à jour & Aperçu Devis' : 'Enregistrer & Aperçu Devis'}</span>
      </button>
      <button type="button" class="btn btn-secondary btn-block" id="intake-btn-save-only">
        ${state.editingDossierId ? 'Enregistrer les modifications' : 'Enregistrer le dossier & le devis'}
      </button>
    </div>
  `;

  // Événements sans perte de focus sur les champs numériques
  container.querySelectorAll('[data-line-qty]').forEach((input) => {
    input.addEventListener('input', (e) => {
      const idx = parseInt(e.target.dataset.lineQty, 10);
      state.lignesPieces[idx].quantite = Math.max(1, parseInt(e.target.value, 10) || 1);
      updateTotalsDisplayOnly();
    });
  });

  container.querySelectorAll('[data-line-price]').forEach((input) => {
    input.addEventListener('input', (e) => {
      const idx = parseInt(e.target.dataset.linePrice, 10);
      state.lignesPieces[idx].prixHT = Math.max(0, parseFloat(e.target.value) || 0);
      updateTotalsDisplayOnly();
    });
  });

  container.querySelectorAll('[data-remove-line]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = parseInt(btn.dataset.removeLine, 10);
      state.lignesPieces.splice(idx, 1);
      renderQuoteCalculator();
    });
  });

  document.getElementById('add-custom-part-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    const nom = document.getElementById('cp-nom').value.trim();
    const reference = document.getElementById('cp-ref').value.trim() || 'PIECE-LIBRE';
    const prixHT = parseFloat(document.getElementById('cp-prix').value);
    if (!nom || Number.isNaN(prixHT)) return;
    state.lignesPieces.push({ nom, reference, prixHT: Math.max(0, prixHT), quantite: 1 });
    renderQuoteCalculator();
  });

  document.getElementById('calc-heures')?.addEventListener('input', (e) => {
    state.heuresMainOeuvre = Math.max(0, parseFloat(e.target.value) || 0);
    updateTotalsDisplayOnly();
  });

  document.getElementById('calc-taux')?.addEventListener('input', (e) => {
    state.tauxHoraire = Math.max(0, parseFloat(e.target.value) || 0);
    updateTotalsDisplayOnly();
  });

  document.getElementById('calc-remise')?.addEventListener('input', (e) => {
    state.remise = Math.min(100, Math.max(0, parseFloat(e.target.value) || 0));
    updateTotalsDisplayOnly();
  });

  document.getElementById('intake-btn-save-only')?.addEventListener('click', () => {
    handleSaveIntake(false);
  });

  document.getElementById('intake-btn-save-print')?.addEventListener('click', () => {
    handleSaveIntake(true);
  });
}

function renderQuoteTotalsHtml(totals) {
  return `
    <div class="quote-total-row">
      <span>Pièces détachées HT</span>
      <span>${formatCurrency(totals.totalPiecesHT)}</span>
    </div>
    <div class="quote-total-row">
      <span>Main d'œuvre (${state.heuresMainOeuvre} h × ${formatCurrency(state.tauxHoraire)})</span>
      <span>${formatCurrency(totals.forfaitMainOeuvre)}</span>
    </div>
    ${
      totals.remisePct > 0
        ? `
      <div class="quote-total-row discount">
        <span>Remise commerciale (${totals.remisePct} %)</span>
        <span>− ${formatCurrency(totals.montantRemiseHT)}</span>
      </div>
    `
        : ''
    }
    <div class="quote-total-row" style="font-weight: 600; color: var(--text-primary);">
      <span>Total HT</span>
      <span>${formatCurrency(totals.totalHT)}</span>
    </div>
    <div class="quote-total-row">
      <span>TVA (${state.tauxTVA} %)</span>
      <span>${formatCurrency(totals.montantTVA)}</span>
    </div>
    <div class="quote-total-row grand-total">
      <span>Total TTC</span>
      <span>${formatCurrency(totals.totalTTC)}</span>
    </div>
  `;
}

function updateTotalsDisplayOnly() {
  const totals = computeDevisTotals({
    lignesPieces: state.lignesPieces,
    heuresMainOeuvre: state.heuresMainOeuvre,
    tauxHoraire: state.tauxHoraire,
    remise: state.remise,
    tauxTVA: state.tauxTVA,
  });

  const totalsEl = document.getElementById('calc-totals-display');
  if (totalsEl) {
    totalsEl.innerHTML = renderQuoteTotalsHtml(totals);
  }

  const laborTotalEl = document.querySelector('.labor-box-title strong');
  if (laborTotalEl) {
    laborTotalEl.textContent = `${formatCurrency(totals.forfaitMainOeuvre)} HT`;
  }

  const partsSubtotalEl = document.getElementById('calc-parts-subtotal');
  if (partsSubtotalEl) {
    partsSubtotalEl.textContent = `Sous-total : ${formatCurrency(totals.totalPiecesHT)} HT`;
  }
}

function handleSaveIntake(openPrintAfter) {
  if (!state.clientId) {
    showToast('Veuillez sélectionner ou créer un client.', 'error');
    document.getElementById('intake-client-select')?.focus();
    return;
  }

  if (!state.selectedMaterielId) {
    showToast('Veuillez sélectionner un modèle de matériel dans le catalogue.', 'error');
    document.getElementById('intake-catalogue-search')?.focus();
    return;
  }

  if (!state.symptome.trim()) {
    showToast('Veuillez indiquer le symptôme constaté ou cocher une panne.', 'error');
    document.getElementById('intake-symptome')?.focus();
    return;
  }

  const isEditing = Boolean(state.editingDossierId);

  const savedDossier = saveDossier({
    id: state.editingDossierId,
    clientId: state.clientId,
    materielId: state.selectedMaterielId,
    numeroSerie: state.numeroSerie,
    symptome: state.symptome,
    statut: state.statut,
  });

  const savedDevis = saveDevis({
    id: state.editingDevisId,
    dossierId: savedDossier.id,
    lignesPieces: state.lignesPieces,
    heuresMainOeuvre: state.heuresMainOeuvre,
    tauxHoraire: state.tauxHoraire,
    remise: state.remise,
    tauxTVA: state.tauxTVA,
  });

  showToast(
    isEditing
      ? `Dossier ${savedDossier.id} et devis ${savedDevis.id} mis à jour.`
      : `Dossier ${savedDossier.id} et devis ${savedDevis.id} enregistrés.`,
    'success'
  );

  callbacks.onDataChanged();
  resetIntakeForm();

  if (openPrintAfter) {
    callbacks.onSavedAndPrint(savedDossier.id);
  } else {
    callbacks.onSaved();
  }
}
