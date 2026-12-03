/**
 * Chargement, pré-indexation et moteur de recherche instantanée
 * du catalogue matériel (data/catalogue.json).
 */

import { normalizeText } from './utils.js';

let catalogueCache = [];
let searchIndex = [];

/**
 * Charge le catalogue depuis data/catalogue.json et construit l'index de recherche
 * pour garantir des filtrages < 1 ms même sur 100+ références.
 * @returns {Promise<Array>}
 */
export async function loadCatalogue() {
  const response = await fetch('./data/catalogue.json', { cache: 'no-cache' });
  if (!response.ok) {
    throw new Error(`Impossible de charger data/catalogue.json (HTTP ${response.status})`);
  }
  const data = await response.json();
  if (!Array.isArray(data)) {
    throw new Error('Le fichier data/catalogue.json doit contenir un tableau de matériels.');
  }

  catalogueCache = data;
  searchIndex = data.map((item) => ({
    item,
    identityText: normalizeText(`${item.marque} ${item.modele} ${item.categorie}`),
    pannesIndex: (item.pannesFrequentes || []).map((panne) => ({
      symptome: panne.symptome,
      text: normalizeText(
        `${panne.symptome} ${panne.causeProbable} ${(panne.piecesRecommandees || [])
          .map((p) => `${p.nom} ${p.reference}`)
          .join(' ')}`
      ),
    })),
  }));

  return catalogueCache;
}

/**
 * Retourne l'ensemble des matériels chargés.
 * @returns {Array}
 */
export function getCatalogue() {
  return catalogueCache;
}

/**
 * Retourne un matériel par son identifiant.
 * @param {string} id
 * @returns {Object|null}
 */
export function getMaterielById(id) {
  return catalogueCache.find((item) => item.id === id) || null;
}

/**
 * Retourne la liste unique des catégories du catalogue.
 * @returns {string[]}
 */
export function getCategories() {
  return [...new Set(catalogueCache.map((item) => item.categorie))];
}

/**
 * Recherche instantanée par marque, modèle, catégorie ou symptôme/cause connue.
 * Retourne un tableau d'objets `{ item, matchedSymptome }`.
 * @param {string} query
 * @param {string} [category='Tous']
 * @returns {Array<{ item: Object, matchedSymptome: string|null }>}
 */
export function searchCatalogue(query = '', category = 'Tous') {
  const q = normalizeText(query);
  const tokens = q ? q.split(/\s+/).filter(Boolean) : [];
  const results = [];

  for (let i = 0; i < searchIndex.length; i += 1) {
    const entry = searchIndex[i];
    if (category !== 'Tous' && entry.item.categorie !== category) {
      continue;
    }

    if (tokens.length === 0) {
      results.push({ item: entry.item, matchedSymptome: null });
      continue;
    }

    if (tokens.every((t) => entry.identityText.includes(t))) {
      results.push({ item: entry.item, matchedSymptome: null });
      continue;
    }

    const matchingPanne = entry.pannesIndex.find((p) =>
      tokens.every((t) => entry.identityText.includes(t) || p.text.includes(t))
    );

    if (matchingPanne) {
      results.push({ item: entry.item, matchedSymptome: matchingPanne.symptome });
    }
  }

  return results;
}
