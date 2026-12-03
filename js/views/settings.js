/**
 * Modale Paramètres & Démo :
 * - Taux horaire par défaut (€ HT/h) et TVA
 * - Coordonnées de l'atelier pour l'en-tête des devis imprimables
 * - Bouton "Exporter sauvegarde JSON", "Importer sauvegarde JSON" et "Réinitialiser les données de démo"
 */

import {
  getSettings,
  saveSettings,
  getClients,
  getDossiers,
  getDevisList,
  buildBackupPayload,
  importBackupPayload,
  resetDemoData,
} from '../storage.js';
import { escapeHtml, showToast } from '../utils.js';

let callbacks = {
  onSettingsUpdated: () => {},
  onDataResetOrImported: () => {},
};

export function initSettingsModal(cbs) {
  callbacks = { ...callbacks, ...cbs };
}

export function openSettingsModal() {
  const modal = document.getElementById('modal-settings');
  const body = document.getElementById('settings-modal-body');
  if (!modal || !body) return;

  const settings = getSettings();
  const nbClients = getClients().length;
  const nbDossiers = getDossiers().length;
  const nbDevis = getDevisList().length;

  body.innerHTML = `
    <form id="settings-form">
      <div class="settings-section">
        <div class="settings-section-title">Tarification par défaut</div>
        <div class="form-grid">
          <div class="form-group">
            <label class="form-label" for="set-taux">Taux horaire main d'œuvre (€ HT/h)</label>
            <input type="number" min="0" step="1" class="input" id="set-taux" value="${settings.tauxHoraireHT}" required />
          </div>
          <div class="form-group">
            <label class="form-label" for="set-tva">Taux de TVA (%)</label>
            <input type="number" min="0" max="100" step="0.5" class="input" id="set-tva" value="${settings.tauxTVA}" required />
          </div>
        </div>
      </div>

      <div class="settings-section">
        <div class="settings-section-title">En-tête atelier (affiché sur les devis imprimables)</div>
        <div class="form-grid">
          <div class="form-group span-2">
            <label class="form-label" for="set-nom">Raison sociale / Nom de l'atelier</label>
            <input type="text" class="input" id="set-nom" value="${escapeHtml(settings.atelierNom)}" required />
          </div>
          <div class="form-group span-2">
            <label class="form-label" for="set-adresse">Adresse postale</label>
            <input type="text" class="input" id="set-adresse" value="${escapeHtml(settings.atelierAdresse)}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="set-tel">Téléphone</label>
            <input type="text" class="input" id="set-tel" value="${escapeHtml(settings.atelierTelephone)}" />
          </div>
          <div class="form-group">
            <label class="form-label" for="set-email">Email SAV</label>
            <input type="email" class="input" id="set-email" value="${escapeHtml(settings.atelierEmail)}" />
          </div>
          <div class="form-group span-2">
            <label class="form-label" for="set-siret">Mentions légales (SIRET / N° TVA)</label>
            <input type="text" class="input" id="set-siret" value="${escapeHtml(settings.atelierSiret)}" />
          </div>
        </div>
        <div style="margin-top: 12px; display: flex; justify-content: flex-end;">
          <button type="submit" class="btn btn-primary btn-sm">Enregistrer les paramètres</button>
        </div>
      </div>
    </form>

    <div class="settings-section">
      <div class="settings-section-title">Sauvegarde locale &amp; Mode Démo (localStorage)</div>
      <div class="storage-stats">
        <span class="storage-pill"><strong>atelier_clients :</strong> ${nbClients}</span>
        <span class="storage-pill"><strong>atelier_dossiers :</strong> ${nbDossiers}</span>
        <span class="storage-pill"><strong>atelier_devis :</strong> ${nbDevis}</span>
      </div>
      <div class="demo-tools-grid">
        <button type="button" class="btn btn-secondary" id="btn-export-json">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>
          <span>Exporter sauvegarde JSON</span>
        </button>
        <label class="btn btn-secondary" for="input-import-json" style="cursor: pointer;">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="17 8 12 3 7 8"/><line x1="12" y1="3" x2="12" y2="15"/></svg>
          <span>Importer sauvegarde JSON</span>
          <input type="file" id="input-import-json" accept="application/json,.json" class="hidden" />
        </label>
        <button type="button" class="btn btn-danger-soft" id="btn-reset-demo">
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>
          <span>Réinitialiser les données de démo</span>
        </button>
      </div>
    </div>
  `;

  modal.classList.remove('hidden');

  document.getElementById('settings-form')?.addEventListener('submit', (e) => {
    e.preventDefault();
    saveSettings({
      tauxHoraireHT: Math.max(0, parseFloat(document.getElementById('set-taux').value) || 65),
      tauxTVA: Math.min(100, Math.max(0, parseFloat(document.getElementById('set-tva').value) || 20)),
      atelierNom: document.getElementById('set-nom').value.trim(),
      atelierAdresse: document.getElementById('set-adresse').value.trim(),
      atelierTelephone: document.getElementById('set-tel').value.trim(),
      atelierEmail: document.getElementById('set-email').value.trim(),
      atelierSiret: document.getElementById('set-siret').value.trim(),
    });
    showToast('Paramètres de l\'atelier enregistrés.', 'success');
    callbacks.onSettingsUpdated();
    modal.classList.add('hidden');
  });

  document.getElementById('btn-export-json')?.addEventListener('click', () => {
    const payload = buildBackupPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    const dateStamp = new Date().toISOString().slice(0, 10);
    link.href = url;
    link.download = `atelierpro-sauvegarde-${dateStamp}.json`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    showToast('Sauvegarde JSON exportée avec succès.', 'success');
  });

  document.getElementById('input-import-json')?.addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      importBackupPayload(text);
      showToast('Sauvegarde JSON importée et restaurée.', 'success');
      modal.classList.add('hidden');
      callbacks.onDataResetOrImported();
    } catch (err) {
      showToast(err.message || 'Impossible de lire ce fichier JSON.', 'error');
    }
  });

  document.getElementById('btn-reset-demo')?.addEventListener('click', () => {
    if (
      !window.confirm(
        'Réinitialiser toutes les données locales avec le jeu de démonstration (4 clients et 2 dossiers en cours) ?'
      )
    ) {
      return;
    }
    resetDemoData();
    showToast('Données de démonstration restaurées (4 clients, 2 dossiers).', 'success');
    modal.classList.add('hidden');
    callbacks.onDataResetOrImported();
  });
}
