/**
 * Couche de persistance 100 % côté client via localStorage.
 * Clés relationnelles principales :
 *  - atelier_clients
 *  - atelier_dossiers
 *  - atelier_devis
 */

import { generateNextId, round2 } from './utils.js';

export const STORAGE_KEYS = {
  CLIENTS: 'atelier_clients',
  DOSSIERS: 'atelier_dossiers',
  DEVIS: 'atelier_devis',
  SETTINGS: 'atelier_parametres',
};

export const DEFAULT_SETTINGS = {
  tauxHoraireHT: 65,
  tauxTVA: 20,
  atelierNom: 'AtelierPro Informatique & Impression',
  atelierAdresse: '18 rue des Artisans, 69003 Lyon',
  atelierTelephone: '04 72 80 15 40',
  atelierEmail: 'sav@atelierpro-lyon.fr',
  atelierSiret: 'SIRET 894 312 560 00018 — TVA FR 42 894312560',
};

/**
 * Construit les données de démonstration initiales :
 * 4 clients fictifs, 2 dossiers en cours et leurs devis associés.
 */
function buildSeedData() {
  const now = new Date();
  const twoDaysAgo = new Date(now.getTime() - 2 * 24 * 60 * 60 * 1000).toISOString();
  const yesterday = new Date(now.getTime() - 1 * 24 * 60 * 60 * 1000).toISOString();
  const year = now.getFullYear();

  const clients = [
    {
      id: 'CLI-1001',
      nom: 'Claire Moreau',
      entreprise: 'Cabinet Moreau & Associés',
      telephone: '01 42 68 14 22',
      email: 'c.moreau@cabinet-moreau.fr',
    },
    {
      id: 'CLI-1002',
      nom: 'Thomas Lefèvre',
      entreprise: 'LogiTrans Express',
      telephone: '06 18 45 90 12',
      email: 't.lefevre@logitrans-express.fr',
    },
    {
      id: 'CLI-1003',
      nom: 'Sophie Bernard',
      entreprise: 'Pharmacie du Parc',
      telephone: '04 72 19 33 05',
      email: 'direction@pharmacie-duparc.fr',
    },
    {
      id: 'CLI-1004',
      nom: 'Marc Delacroix',
      entreprise: 'Studio Graphique Delacroix',
      telephone: '06 74 22 81 09',
      email: 'marc@studio-delacroix.fr',
    },
  ];

  const dossiers = [
    {
      id: `DOS-${year}-001`,
      clientId: 'CLI-1001',
      materielId: 'cat-hp-m404dn',
      numeroSerie: 'PHB8K41920',
      symptome: 'Bourrage papier récurrent en sortie et traces noires / toner non fixé',
      statut: 'En réparation',
      dateCreation: twoDaysAgo,
    },
    {
      id: `DOS-${year}-002`,
      clientId: 'CLI-1002',
      materielId: 'cat-dell-lat5530',
      numeroSerie: 'DL5530-9X82K1',
      symptome: 'Ventilateur bruyant, surchauffe et extinction brutale',
      statut: 'En attente devis',
      dateCreation: yesterday,
    },
  ];

  const devis = [
    {
      id: `DEV-${year}-001`,
      dossierId: `DOS-${year}-001`,
      lignesPieces: [
        {
          nom: 'Unité de fusion complète 220V (RM2-2555)',
          reference: 'HP-RM2-2555',
          prixHT: 139.0,
          quantite: 1,
        },
      ],
      forfaitMainOeuvre: 97.5,
      heuresMainOeuvre: 1.5,
      tauxHoraire: 65,
      remise: 0,
      tauxTVA: 20,
      totalHT: 236.5,
      totalTTC: 283.8,
      date: twoDaysAgo,
    },
    {
      id: `DEV-${year}-002`,
      dossierId: `DOS-${year}-002`,
      lignesPieces: [
        {
          nom: 'Ventilateur de refroidissement CPU Latitude 5530',
          reference: 'DEL-FAN-5530',
          prixHT: 31.5,
          quantite: 1,
        },
        {
          nom: 'Pâte thermique haute conductivité (seringue atelier)',
          reference: 'CONS-PATE-TH',
          prixHT: 9.0,
          quantite: 1,
        },
      ],
      forfaitMainOeuvre: 97.5,
      heuresMainOeuvre: 1.5,
      tauxHoraire: 65,
      remise: 5,
      tauxTVA: 20,
      totalHT: 131.1,
      totalTTC: 157.32,
      date: yesterday,
    },
  ];

  return { clients, dossiers, devis };
}

function readJSON(key, fallback) {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch (err) {
    console.error(`Erreur lecture localStorage (${key}) :`, err);
    return fallback;
  }
}

function writeJSON(key, value) {
  window.localStorage.setItem(key, JSON.stringify(value));
}

/**
 * Initialise le localStorage avec les données de démo au premier démarrage
 * (uniquement si les 3 clés relationnelles sont absentes).
 */
export function initStorageIfEmpty() {
  const hasClients = window.localStorage.getItem(STORAGE_KEYS.CLIENTS) !== null;
  const hasDossiers = window.localStorage.getItem(STORAGE_KEYS.DOSSIERS) !== null;
  const hasDevis = window.localStorage.getItem(STORAGE_KEYS.DEVIS) !== null;

  if (!hasClients && !hasDossiers && !hasDevis) {
    resetDemoData();
  }
}

/**
 * Réinitialise les 3 clés relationnelles avec le jeu de démonstration.
 */
export function resetDemoData() {
  const seed = buildSeedData();
  writeJSON(STORAGE_KEYS.CLIENTS, seed.clients);
  writeJSON(STORAGE_KEYS.DOSSIERS, seed.dossiers);
  writeJSON(STORAGE_KEYS.DEVIS, seed.devis);
}

/* ==========================================================================
   Paramètres de l'atelier
   ========================================================================== */

export function getSettings() {
  const saved = readJSON(STORAGE_KEYS.SETTINGS, null);
  return { ...DEFAULT_SETTINGS, ...(saved || {}) };
}

export function saveSettings(partial) {
  const merged = { ...getSettings(), ...partial };
  writeJSON(STORAGE_KEYS.SETTINGS, merged);
  return merged;
}

/* ==========================================================================
   CRUD Clients (atelier_clients)
   ========================================================================== */

export function getClients() {
  return readJSON(STORAGE_KEYS.CLIENTS, []);
}

export function getClientById(id) {
  return getClients().find((c) => c.id === id) || null;
}

export function saveClient(clientData) {
  const clients = getClients();
  if (clientData.id) {
    const idx = clients.findIndex((c) => c.id === clientData.id);
    if (idx !== -1) {
      clients[idx] = {
        id: clientData.id,
        nom: clientData.nom.trim(),
        entreprise: (clientData.entreprise || '').trim(),
        telephone: (clientData.telephone || '').trim(),
        email: (clientData.email || '').trim(),
      };
      writeJSON(STORAGE_KEYS.CLIENTS, clients);
      return clients[idx];
    }
  }

  const newClient = {
    id: generateNextId('CLI', clients),
    nom: clientData.nom.trim(),
    entreprise: (clientData.entreprise || '').trim(),
    telephone: (clientData.telephone || '').trim(),
    email: (clientData.email || '').trim(),
  };
  clients.unshift(newClient);
  writeJSON(STORAGE_KEYS.CLIENTS, clients);
  return newClient;
}

export function deleteClient(clientId) {
  const dossiers = getDossiers().filter((d) => d.clientId === clientId);
  if (dossiers.length > 0) {
    return {
      ok: false,
      reason: `Impossible de supprimer ce client : ${dossiers.length} dossier(s) SAV lui sont rattachés.`,
    };
  }
  const updated = getClients().filter((c) => c.id !== clientId);
  writeJSON(STORAGE_KEYS.CLIENTS, updated);
  return { ok: true };
}

/* ==========================================================================
   CRUD Dossiers (atelier_dossiers)
   ========================================================================== */

export function getDossiers() {
  return readJSON(STORAGE_KEYS.DOSSIERS, []);
}

export function getDossierById(id) {
  return getDossiers().find((d) => d.id === id) || null;
}

export function getDossiersByClientId(clientId) {
  return getDossiers()
    .filter((d) => d.clientId === clientId)
    .sort((a, b) => new Date(b.dateCreation) - new Date(a.dateCreation));
}

export function saveDossier(dossierData) {
  const dossiers = getDossiers();
  if (dossierData.id) {
    const idx = dossiers.findIndex((d) => d.id === dossierData.id);
    if (idx !== -1) {
      dossiers[idx] = {
        ...dossiers[idx],
        clientId: dossierData.clientId,
        materielId: dossierData.materielId,
        numeroSerie: (dossierData.numeroSerie || '').trim(),
        symptome: (dossierData.symptome || '').trim(),
        statut: dossierData.statut || dossiers[idx].statut,
      };
      writeJSON(STORAGE_KEYS.DOSSIERS, dossiers);
      return dossiers[idx];
    }
  }

  const newDossier = {
    id: generateNextId('DOS', dossiers),
    clientId: dossierData.clientId,
    materielId: dossierData.materielId,
    numeroSerie: (dossierData.numeroSerie || '').trim(),
    symptome: (dossierData.symptome || '').trim(),
    statut: dossierData.statut || 'En attente devis',
    dateCreation: new Date().toISOString(),
  };
  dossiers.unshift(newDossier);
  writeJSON(STORAGE_KEYS.DOSSIERS, dossiers);
  return newDossier;
}

export function updateDossierStatut(dossierId, nouveauStatut) {
  const dossiers = getDossiers();
  const target = dossiers.find((d) => d.id === dossierId);
  if (!target) return null;
  target.statut = nouveauStatut;
  writeJSON(STORAGE_KEYS.DOSSIERS, dossiers);
  return target;
}

export function deleteDossier(dossierId) {
  const dossiers = getDossiers().filter((d) => d.id !== dossierId);
  writeJSON(STORAGE_KEYS.DOSSIERS, dossiers);

  // Suppression en cascade des devis rattachés
  const devis = getDevisList().filter((q) => q.dossierId !== dossierId);
  writeJSON(STORAGE_KEYS.DEVIS, devis);
}

/* ==========================================================================
   CRUD Devis (atelier_devis)
   ========================================================================== */

export function getDevisList() {
  return readJSON(STORAGE_KEYS.DEVIS, []);
}

export function getDevisByDossierId(dossierId) {
  return getDevisList().find((q) => q.dossierId === dossierId) || null;
}

/**
 * Calcule de manière cohérente les totaux HT/TVA/TTC d'un devis.
 */
export function computeDevisTotals({
  lignesPieces = [],
  heuresMainOeuvre = 0,
  tauxHoraire = 65,
  remise = 0,
  tauxTVA = 20,
}) {
  const totalPiecesHT = round2(
    lignesPieces.reduce(
      (sum, line) => sum + Number(line.prixHT || 0) * Number(line.quantite || 1),
      0
    )
  );
  const forfaitMainOeuvre = round2(Number(heuresMainOeuvre || 0) * Number(tauxHoraire || 0));
  const sousTotalBrutHT = round2(totalPiecesHT + forfaitMainOeuvre);
  const remisePct = Math.min(100, Math.max(0, Number(remise || 0)));
  const montantRemiseHT = round2(sousTotalBrutHT * (remisePct / 100));
  const totalHT = round2(Math.max(0, sousTotalBrutHT - montantRemiseHT));
  const montantTVA = round2(totalHT * (Number(tauxTVA || 20) / 100));
  const totalTTC = round2(totalHT + montantTVA);

  return {
    totalPiecesHT,
    forfaitMainOeuvre,
    sousTotalBrutHT,
    remisePct,
    montantRemiseHT,
    totalHT,
    montantTVA,
    totalTTC,
  };
}

export function saveDevis(devisData) {
  const list = getDevisList();
  const totals = computeDevisTotals({
    lignesPieces: devisData.lignesPieces,
    heuresMainOeuvre: devisData.heuresMainOeuvre,
    tauxHoraire: devisData.tauxHoraire,
    remise: devisData.remise,
    tauxTVA: devisData.tauxTVA,
  });

  const existingIndex = devisData.id
    ? list.findIndex((q) => q.id === devisData.id)
    : list.findIndex((q) => q.dossierId === devisData.dossierId);

  const record = {
    id:
      existingIndex !== -1
        ? list[existingIndex].id
        : generateNextId('DEV', list),
    dossierId: devisData.dossierId,
    lignesPieces: (devisData.lignesPieces || []).map((l) => ({
      nom: String(l.nom || '').trim(),
      reference: String(l.reference || '').trim(),
      prixHT: round2(Number(l.prixHT || 0)),
      quantite: Math.max(1, parseInt(l.quantite, 10) || 1),
    })),
    forfaitMainOeuvre: totals.forfaitMainOeuvre,
    heuresMainOeuvre: round2(Number(devisData.heuresMainOeuvre || 0)),
    tauxHoraire: round2(Number(devisData.tauxHoraire || 65)),
    remise: totals.remisePct,
    tauxTVA: round2(Number(devisData.tauxTVA ?? 20)),
    totalHT: totals.totalHT,
    totalTTC: totals.totalTTC,
    date: new Date().toISOString(),
  };

  if (existingIndex !== -1) {
    list[existingIndex] = record;
  } else {
    list.unshift(record);
  }

  writeJSON(STORAGE_KEYS.DEVIS, list);
  return record;
}

/* ==========================================================================
   Export / Import sauvegarde JSON
   ========================================================================== */

export function buildBackupPayload() {
  return {
    exportDate: new Date().toISOString(),
    appVersion: '1.0.0',
    atelier_clients: getClients(),
    atelier_dossiers: getDossiers(),
    atelier_devis: getDevisList(),
    atelier_parametres: getSettings(),
  };
}

export function importBackupPayload(rawJsonText) {
  const parsed = JSON.parse(rawJsonText);
  if (
    !parsed ||
    !Array.isArray(parsed.atelier_clients) ||
    !Array.isArray(parsed.atelier_dossiers) ||
    !Array.isArray(parsed.atelier_devis)
  ) {
    throw new Error(
      'Format de sauvegarde invalide : les clés atelier_clients, atelier_dossiers et atelier_devis sont requises.'
    );
  }

  writeJSON(STORAGE_KEYS.CLIENTS, parsed.atelier_clients);
  writeJSON(STORAGE_KEYS.DOSSIERS, parsed.atelier_dossiers);
  writeJSON(STORAGE_KEYS.DEVIS, parsed.atelier_devis);

  if (parsed.atelier_parametres && typeof parsed.atelier_parametres === 'object') {
    saveSettings(parsed.atelier_parametres);
  }
}
