/**
 * Utilitaires partagés : formatage FR, sécurité XSS, IDs et notifications toast.
 */

export const STATUTS_DOSSIER = [
  'En attente devis',
  'En réparation',
  'Terminé',
];

/**
 * Formate un montant numérique en euros (fr-FR).
 * @param {number} amount
 * @returns {string}
 */
export function formatCurrency(amount) {
  const num = Number.isFinite(Number(amount)) ? Number(amount) : 0;
  return new Intl.NumberFormat('fr-FR', {
    style: 'currency',
    currency: 'EUR',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(num);
}

/**
 * Formate une date ISO en JJ/MM/AAAA.
 * @param {string} isoDate
 * @returns {string}
 */
export function formatDate(isoDate) {
  if (!isoDate) return '—';
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '—';
  return new Intl.DateTimeFormat('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
  }).format(date);
}

/**
 * Échappe une chaîne pour injection sûre dans le HTML.
 * @param {string|number} value
 * @returns {string}
 */
export function escapeHtml(value) {
  if (value === null || value === undefined) return '';
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Normalise une chaîne pour la recherche insensible aux accents et à la casse.
 * @param {string} str
 * @returns {string}
 */
export function normalizeText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Arrondit un nombre à 2 décimales.
 * @param {number} n
 * @returns {number}
 */
export function round2(n) {
  return Math.round((Number(n) + Number.EPSILON) * 100) / 100;
}

/**
 * Retourne la classe CSS associée à un statut de dossier.
 * @param {string} statut
 * @returns {string}
 */
export function getStatusCssSuffix(statut) {
  switch (statut) {
    case 'En attente devis':
      return 'attente';
    case 'En réparation':
      return 'reparation';
    case 'Terminé':
      return 'termine';
    default:
      return 'attente';
  }
}

/**
 * Calcule les initiales d'un nom complet.
 * @param {string} nom
 * @returns {string}
 */
export function getInitials(nom) {
  const parts = String(nom || '?').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

/**
 * Génère un identifiant lisible et unique avec préfixe (CLI, DOS, DEV).
 * @param {'CLI'|'DOS'|'DEV'} prefix
 * @param {Array<{id: string}>} existingList
 * @returns {string}
 */
export function generateNextId(prefix, existingList = []) {
  const year = new Date().getFullYear();
  if (prefix === 'CLI') {
    const nums = existingList
      .map((item) => {
        const m = String(item.id).match(/CLI-(\d+)/);
        return m ? parseInt(m[1], 10) : 1000;
      });
    const next = (nums.length ? Math.max(...nums) : 1000) + 1;
    return `CLI-${next}`;
  }

  const regex = new RegExp(`${prefix}-${year}-(\\d+)`);
  const nums = existingList.map((item) => {
    const m = String(item.id).match(regex);
    return m ? parseInt(m[1], 10) : 0;
  });
  const next = (nums.length ? Math.max(...nums) : 0) + 1;
  return `${prefix}-${year}-${String(next).padStart(3, '0')}`;
}

/**
 * Affiche une notification toast éphémère.
 * @param {string} message
 * @param {'success'|'error'|'info'} [type='info']
 */
export function showToast(message, type = 'info') {
  const container = document.getElementById('toast-container');
  if (!container) return;

  const toast = document.createElement('div');
  toast.className = `toast toast-${type}`;
  toast.textContent = message;
  container.appendChild(toast);

  window.setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transform = 'translateY(6px)';
    toast.style.transition = 'opacity 180ms ease, transform 180ms ease';
    window.setTimeout(() => toast.remove(), 200);
  }, 3200);
}
