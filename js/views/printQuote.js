/**
 * Vue Devis Imprimable A4 :
 * - En-tête atelier (paramétrable)
 * - Coordonnées client & matériel pris en charge
 * - Détail chiffré pièces + main d'œuvre + remise + HT / TVA / TTC
 * - Zone "Bon pour accord" prête à imprimer via @media print
 */

import {
  getDossierById,
  getClientById,
  getDevisByDossierId,
  getSettings,
  computeDevisTotals,
} from '../storage.js';
import { getMaterielById } from '../catalogue.js';
import { escapeHtml, formatCurrency, formatDate, showToast } from '../utils.js';

export function initPrintQuoteView() {
  const overlay = document.getElementById('print-quote-overlay');
  document.getElementById('btn-close-print')?.addEventListener('click', closePrintQuoteView);
  document.getElementById('btn-trigger-print')?.addEventListener('click', () => {
    window.print();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && overlay && !overlay.classList.contains('hidden')) {
      closePrintQuoteView();
    }
  });
}

export function closePrintQuoteView() {
  document.getElementById('print-quote-overlay')?.classList.add('hidden');
  document.body.style.overflow = '';
}

export function openPrintQuoteView(dossierId) {
  const dossier = getDossierById(dossierId);
  if (!dossier) {
    showToast('Dossier introuvable.', 'error');
    return;
  }

  const client = getClientById(dossier.clientId);
  const materiel = getMaterielById(dossier.materielId);
  const devis = getDevisByDossierId(dossier.id);
  const settings = getSettings();

  if (!devis) {
    showToast('Aucun devis chiffré pour ce dossier. Modifiez le dossier pour établir un devis.', 'info');
    return;
  }

  const heuresMO = Number(
    devis.heuresMainOeuvre ??
      (devis.tauxHoraire ? devis.forfaitMainOeuvre / devis.tauxHoraire : 0)
  );
  const tauxHoraire = Number(devis.tauxHoraire ?? settings.tauxHoraireHT);
  const tauxTVA = Number(devis.tauxTVA ?? settings.tauxTVA);

  const totals = computeDevisTotals({
    lignesPieces: devis.lignesPieces || [],
    heuresMainOeuvre: heuresMO,
    tauxHoraire,
    remise: devis.remise || 0,
    tauxTVA,
  });

  const dateEmission = new Date(devis.date || dossier.dateCreation);
  const dateValidite = new Date(dateEmission.getTime() + 30 * 24 * 60 * 60 * 1000);

  const toolbarTitle = document.getElementById('print-toolbar-title');
  if (toolbarTitle) {
    toolbarTitle.textContent = `Aperçu ${devis.id} — ${client ? client.nom : 'Client'}`;
  }

  const sheet = document.getElementById('print-quote-sheet');
  if (!sheet) return;

  sheet.innerHTML = `
    <header class="quote-doc-header">
      <div>
        <div class="quote-workshop-name">${escapeHtml(settings.atelierNom)}</div>
        <div class="quote-workshop-details">
          <div>${escapeHtml(settings.atelierAdresse)}</div>
          <div>Tél. : ${escapeHtml(settings.atelierTelephone)} · Email : ${escapeHtml(settings.atelierEmail)}</div>
          <div>${escapeHtml(settings.atelierSiret)}</div>
        </div>
      </div>
      <div class="quote-doc-badge">
        <div class="quote-doc-title">DEVIS</div>
        <div class="quote-doc-meta">
          <div><strong>N° ${escapeHtml(devis.id)}</strong></div>
          <div>Dossier SAV : ${escapeHtml(dossier.id)}</div>
          <div>Date d'émission : ${formatDate(dateEmission.toISOString())}</div>
          <div>Valable jusqu'au : ${formatDate(dateValidite.toISOString())}</div>
        </div>
      </div>
    </header>

    <section class="quote-parties-grid">
      <div class="quote-info-box">
        <h3>Client</h3>
        <p>
          ${client?.entreprise ? `<strong>${escapeHtml(client.entreprise)}</strong><br/>` : ''}
          <strong>${escapeHtml(client?.nom || 'Client inconnu')}</strong><br/>
          ${client?.telephone ? `Tél. : ${escapeHtml(client.telephone)}<br/>` : ''}
          ${client?.email ? `Email : ${escapeHtml(client.email)}` : ''}
        </p>
      </div>
      <div class="quote-info-box">
        <h3>Matériel pris en charge</h3>
        <p>
          <strong>${escapeHtml(materiel ? `${materiel.marque} ${materiel.modele}` : dossier.materielId)}</strong>
          ${materiel ? ` (${escapeHtml(materiel.categorie)})` : ''}<br/>
          N° de série : <strong>${escapeHtml(dossier.numeroSerie || 'Non communiqué')}</strong><br/>
          Symptôme : ${escapeHtml(dossier.symptome || '—')}
        </p>
      </div>
    </section>

    <table class="quote-table">
      <thead>
        <tr>
          <th style="width: 18%;">Référence</th>
          <th style="width: 44%;">Désignation des pièces &amp; prestations</th>
          <th class="num" style="width: 10%;">Qté</th>
          <th class="num" style="width: 14%;">P.U. HT</th>
          <th class="num" style="width: 14%;">Total HT</th>
        </tr>
      </thead>
      <tbody>
        ${(devis.lignesPieces || [])
          .map((line) => {
            const lineTotal = Number(line.prixHT || 0) * Number(line.quantite || 1);
            return `
              <tr>
                <td style="font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11.5px;">${escapeHtml(line.reference || '—')}</td>
                <td>${escapeHtml(line.nom)}</td>
                <td class="num">${line.quantite}</td>
                <td class="num">${formatCurrency(line.prixHT)}</td>
                <td class="num"><strong>${formatCurrency(lineTotal)}</strong></td>
              </tr>
            `;
          })
          .join('')}
        ${
          totals.forfaitMainOeuvre > 0
            ? `
          <tr>
            <td style="font-family: ui-monospace, SFMono-Regular, monospace; font-size: 11.5px;">MO-ATELIER</td>
            <td>Forfait main d'œuvre — Diagnostic, démontage, remplacement &amp; tests qualité</td>
            <td class="num">${heuresMO} h</td>
            <td class="num">${formatCurrency(tauxHoraire)}</td>
            <td class="num"><strong>${formatCurrency(totals.forfaitMainOeuvre)}</strong></td>
          </tr>
        `
            : ''
        }
      </tbody>
    </table>

    <section class="quote-summary-section">
      <div class="quote-conditions">
        <h4>Conditions de réparation &amp; validité</h4>
        <p>
          Ce devis est valable 30 jours à compter de sa date d'émission. L'intervention débutera dès réception du présent document daté et signé avec la mention « Bon pour accord ». Les pièces remplacées et la main d'œuvre sont garanties 3 mois hors dommages physiques ou oxydation. Sauvegarde des données personnelles à la charge du client avant intervention.
        </p>
      </div>

      <div class="quote-totals-box">
        <div class="quote-totals-line">
          <span>Sous-total HT</span>
          <span>${formatCurrency(totals.sousTotalBrutHT)}</span>
        </div>
        ${
          totals.remisePct > 0
            ? `
          <div class="quote-totals-line" style="color: #15803d;">
            <span>Remise (${totals.remisePct} %)</span>
            <span>− ${formatCurrency(totals.montantRemiseHT)}</span>
          </div>
        `
            : ''
        }
        <div class="quote-totals-line" style="font-weight: 600;">
          <span>Total HT net</span>
          <span>${formatCurrency(totals.totalHT)}</span>
        </div>
        <div class="quote-totals-line">
          <span>TVA (${tauxTVA} %)</span>
          <span>${formatCurrency(totals.montantTVA)}</span>
        </div>
        <div class="quote-totals-line ttc">
          <span>TOTAL TTC</span>
          <span>${formatCurrency(totals.totalTTC)}</span>
        </div>
      </div>
    </section>

    <section class="quote-signature-box">
      <div class="signature-card">
        <div class="signature-card-title">Cachet de l'atelier</div>
        <div class="signature-hint">${escapeHtml(settings.atelierNom)}</div>
      </div>
      <div class="signature-card">
        <div>
          <div class="signature-card-title">Bon pour accord — Client</div>
          <div class="signature-hint" style="margin-top: 4px;">Date, signature et mention manuscrite « Bon pour accord » :</div>
        </div>
        <div class="signature-hint">Fait le : ____ / ____ / ________</div>
      </div>
    </section>

    <footer class="quote-footer-legal">
      ${escapeHtml(settings.atelierNom)} · ${escapeHtml(settings.atelierAdresse)} · ${escapeHtml(settings.atelierSiret)}
    </footer>
  `;

  document.getElementById('print-quote-overlay')?.classList.remove('hidden');
  document.body.style.overflow = 'hidden';
}
