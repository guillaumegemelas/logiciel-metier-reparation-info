/**
 * AtelierPro — Point d'entrée principal (ES6 Modules)
 * Initialise la persistance localStorage, charge data/catalogue.json et orchestre la navigation par onglets.
 */

import { initStorageIfEmpty, getClients, getDossiers } from './storage.js';
import { loadCatalogue } from './catalogue.js';
import { initDashboardView, renderDashboardView } from './views/dashboard.js';
import {
  initIntakeView,
  renderIntakeView,
  resetIntakeForm,
  loadDossierIntoIntake,
  syncIntakeSettings,
} from './views/intake.js';
import { initClientsView, renderClientsView } from './views/clients.js';
import { initPrintQuoteView, openPrintQuoteView } from './views/printQuote.js';
import { initSettingsModal, openSettingsModal } from './views/settings.js';

let activeTab = 'dashboard';

async function bootstrap() {
  // 1. Seed automatique au premier démarrage (4 clients + 2 dossiers en cours)
  initStorageIfEmpty();

  // 2. Chargement du catalogue matériel depuis data/catalogue.json
  try {
    await loadCatalogue();
  } catch (err) {
    console.error(err);
    const banner = document.getElementById('app-alert-banner');
    if (banner) {
      banner.classList.remove('hidden');
      banner.innerHTML = `
        <strong>Chargement de <code>data/catalogue.json</code> bloqué :</strong>
        ouvrez l'application via un serveur HTTP local (ex. <code>python3 -m http.server 8080</code> ou l'extension Live Server) afin d'autoriser les modules ES6 et <code>fetch()</code>.
      `;
    }
  }

  // 3. Initialisation des contrôleurs de vues
  initDashboardView({
    onNewIntake: () => {
      resetIntakeForm();
      switchTab('intake');
    },
    onEditDossier: (dossierId) => {
      loadDossierIntoIntake(dossierId);
      switchTab('intake');
    },
    onPrintDevis: (dossierId) => {
      openPrintQuoteView(dossierId);
    },
    onDataChanged: () => {
      updateNavBadges();
    },
  });

  initIntakeView({
    onSaved: () => {
      updateNavBadges();
      switchTab('dashboard');
    },
    onSavedAndPrint: (dossierId) => {
      updateNavBadges();
      switchTab('dashboard');
      openPrintQuoteView(dossierId);
    },
    onDataChanged: () => {
      updateNavBadges();
    },
  });

  initClientsView({
    onNewIntakeForClient: (clientId) => {
      resetIntakeForm(clientId);
      switchTab('intake');
    },
    onEditDossier: (dossierId) => {
      loadDossierIntoIntake(dossierId);
      switchTab('intake');
    },
    onPrintDevis: (dossierId) => {
      openPrintQuoteView(dossierId);
    },
    onDataChanged: () => {
      updateNavBadges();
    },
  });

  initPrintQuoteView();

  initSettingsModal({
    onSettingsUpdated: () => {
      syncIntakeSettings();
    },
    onDataResetOrImported: () => {
      updateNavBadges();
      resetIntakeForm();
      renderActiveTab();
    },
  });

  // 4. Navigation & modales globales
  bindGlobalEvents();
  updateNavBadges();
  renderActiveTab();
}

function bindGlobalEvents() {
  document.querySelectorAll('.nav-tab').forEach((tabBtn) => {
    tabBtn.addEventListener('click', () => {
      switchTab(tabBtn.dataset.tab);
    });
  });

  document.getElementById('btn-open-settings')?.addEventListener('click', () => {
    openSettingsModal();
  });

  // Fermeture des modales via bouton croix ou clic sur le fond
  document.querySelectorAll('[data-close-modal]').forEach((btn) => {
    btn.addEventListener('click', () => {
      document.getElementById(btn.dataset.closeModal)?.classList.add('hidden');
    });
  });

  document.querySelectorAll('.modal-overlay').forEach((overlay) => {
    overlay.addEventListener('click', (e) => {
      if (e.target === overlay) {
        overlay.classList.add('hidden');
      }
    });
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      document.querySelectorAll('.modal-overlay').forEach((m) => m.classList.add('hidden'));
    }
  });
}

function switchTab(tabName) {
  activeTab = tabName;

  document.querySelectorAll('.nav-tab').forEach((btn) => {
    const isActive = btn.dataset.tab === tabName;
    btn.classList.toggle('is-active', isActive);
    btn.setAttribute('aria-selected', String(isActive));
  });

  document.querySelectorAll('.tab-view').forEach((section) => {
    section.classList.toggle('is-active', section.id === `view-${tabName}`);
  });

  renderActiveTab();
}

function renderActiveTab() {
  switch (activeTab) {
    case 'dashboard':
      renderDashboardView();
      break;
    case 'intake':
      renderIntakeView();
      break;
    case 'clients':
      renderClientsView();
      break;
    default:
      renderDashboardView();
  }
}

function updateNavBadges() {
  const dossiersBadge = document.getElementById('nav-badge-dossiers');
  const clientsBadge = document.getElementById('nav-badge-clients');
  if (dossiersBadge) dossiersBadge.textContent = String(getDossiers().length);
  if (clientsBadge) clientsBadge.textContent = String(getClients().length);
}

document.addEventListener('DOMContentLoaded', bootstrap);
