import { emptyBrandSizes, normalizeBrandSizes } from './brands.js';
import { CITIES, getCity, getStoreByBrand } from './cities.js';
import { normalizePurchase, requirePurchaseId } from './purchases.js';
import { normalizeStaff, requireStaffId } from './staff.js';

const STORAGE_KEY = 'maison-journal-v6';
const LEGACY_STORAGE_KEYS = ['maison-journal-v5', 'maison-journal-v4', 'maison-journal-v3', 'maison-journal-v2'];
const CITY_KEY = 'maison-journal-city';
const HOME_TAB_KEY = 'maison-journal-home-tab';
const VISITED_MENU_KEY = 'maison-journal-show-visited-menu';
export const DEFAULT_CITY_ID = 'stockholm';

function normalizeVisit(visit) {
  const at = typeof visit.at === 'number' ? visit.at : new Date(visit.at || visit.date).getTime();
  return {
    id: visit.id || createId('visit'),
    storeId: visit.storeId || '',
    at,
    note: visit.note || visit.notes || '',
  };
}

function normalizeStoreMeta(raw) {
  if (!raw || typeof raw !== 'object') return {};
  const meta = {};
  for (const [storeId, value] of Object.entries(raw)) {
    if (!value || typeof value !== 'object') continue;
    meta[storeId] = {
      image: value.image || '',
      note: value.note || '',
    };
  }
  return meta;
}

function normalizeCustomStore(store) {
  const cityId = store.cityId || DEFAULT_CITY_ID;
  const city = getCity(cityId);
  return {
    id: store.id || createId('custom'),
    cityId,
    brand: store.brand || 'Other',
    name: store.name || '',
    address: store.address || '',
    lat: typeof store.lat === 'number' ? store.lat : city.center.lat,
    lng: typeof store.lng === 'number' ? store.lng : city.center.lng,
    instagram: store.instagram || '',
    createdAt: store.createdAt || Date.now(),
  };
}

function entryToVisit(entry) {
  const store = getStoreByBrand(entry.cityId, entry.brand);
  if (!store) return null;
  const note = [entry.type, entry.notes].filter(Boolean).join(': ');
  return normalizeVisit({
    id: entry.id,
    storeId: store.id,
    at: new Date(entry.date).getTime(),
    note,
  });
}

export function emptyData() {
  return {
    staff: [],
    visits: [],
    storeMeta: {},
    brandSizes: emptyBrandSizes(),
    customStores: [],
    purchases: [],
    hiddenStoreIds: [],
  };
}

function normalizeDataModel(parsed) {
  if (!parsed || typeof parsed !== 'object') return null;

  let staff = [];
  let visits = [];

  if (Array.isArray(parsed.staff)) staff = parsed.staff.map(normalizeStaff);
  if (Array.isArray(parsed.visits)) visits = parsed.visits.map(normalizeVisit);

  const entries = parsed.entries ?? parsed.journal;
  if (!visits.length && Array.isArray(entries)) {
    visits = entries.map(entryToVisit).filter(Boolean);
    if (!staff.length && Array.isArray(parsed.staff)) {
      staff = parsed.staff.map(normalizeStaff);
    }
  }

  if (!Array.isArray(parsed.staff) && !Array.isArray(parsed.visits) && !Array.isArray(entries)) {
    return null;
  }

  return {
    staff,
    visits,
    storeMeta: normalizeStoreMeta(parsed.storeMeta),
    brandSizes: normalizeBrandSizes(parsed.brandSizes),
    customStores: Array.isArray(parsed.customStores) ? parsed.customStores.map(normalizeCustomStore) : [],
    purchases: Array.isArray(parsed.purchases) ? parsed.purchases.map(normalizePurchase) : [],
    hiddenStoreIds: Array.isArray(parsed.hiddenStoreIds)
      ? parsed.hiddenStoreIds.filter((id) => typeof id === 'string' && id)
      : [],
  };
}

export function loadSelectedCity() {
  const value = localStorage.getItem(CITY_KEY);
  if (value === null) return '';
  return value;
}

export function saveSelectedCity(cityId) {
  if (cityId) localStorage.setItem(CITY_KEY, cityId);
  else localStorage.setItem(CITY_KEY, '');
}

export function loadHomeTab() {
  const tab = localStorage.getItem(HOME_TAB_KEY) || 'stores';
  return tab === 'staff' || tab === 'map' ? tab : 'stores';
}

export function saveHomeTab(tab) {
  localStorage.setItem(HOME_TAB_KEY, tab);
}

export function getShowVisitedMenu() {
  return localStorage.getItem(VISITED_MENU_KEY) === '1';
}

export function setShowVisitedMenu(show) {
  localStorage.setItem(VISITED_MENU_KEY, show ? '1' : '0');
}

export function loadData() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const normalized = normalizeDataModel(JSON.parse(raw));
      if (normalized) return normalized;
    }

    for (const legacyKey of LEGACY_STORAGE_KEYS) {
      const legacyRaw = localStorage.getItem(legacyKey);
      if (!legacyRaw) continue;
      const migrated = normalizeDataModel(JSON.parse(legacyRaw));
      if (migrated) {
        saveData(migrated);
        return migrated;
      }
    }
  } catch {
    /* fall through */
  }

  return emptyData();
}

export function saveData(data) {
  localStorage.setItem(
    STORAGE_KEY,
    JSON.stringify({
      staff: data.staff,
      visits: data.visits,
      storeMeta: data.storeMeta || {},
      brandSizes: data.brandSizes || emptyBrandSizes(),
      customStores: data.customStores || [],
      purchases: data.purchases || [],
      hiddenStoreIds: data.hiddenStoreIds || [],
    }),
  );
}

export function createId(prefix) {
  return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
}

export function getStoreMeta(data, storeId) {
  return data.storeMeta?.[storeId] || { image: '', note: '' };
}

export function setStoreMeta(data, storeId, patch) {
  if (!data.storeMeta) data.storeMeta = {};
  data.storeMeta[storeId] = {
    ...getStoreMeta(data, storeId),
    ...patch,
  };
}

export function getVisitsForStore(visits, storeId) {
  return visits.filter((visit) => visit.storeId === storeId).sort((a, b) => b.at - a.at);
}

export function getLastVisitAt(visits, storeId) {
  const storeVisits = getVisitsForStore(visits, storeId);
  return storeVisits.length ? storeVisits[0].at : null;
}

export function getPurchasesForStore(purchases, storeId) {
  return purchases.filter((purchase) => purchase.storeId === storeId).sort((a, b) => b.purchasedAt - a.purchasedAt);
}

export function getVisitedStores(allStores, visits, cityId = '') {
  const visitedIds = new Set(visits.map((visit) => visit.storeId));
  let stores = allStores.filter((store) => visitedIds.has(store.id));
  if (cityId) stores = stores.filter((store) => store.cityId === cityId);
  return stores.sort((a, b) => {
    const aLast = getLastVisitAt(visits, a.id) || 0;
    const bLast = getLastVisitAt(visits, b.id) || 0;
    return bLast - aLast;
  });
}

export async function geocodeAddress(address) {
  if (!address.trim()) return null;
  try {
    const params = new URLSearchParams({ format: 'json', limit: '1', q: address.trim() });
    const response = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      headers: { 'User-Agent': 'maison-journal/1.0' },
    });
    if (!response.ok) return null;
    const results = await response.json();
    if (!results?.length) return null;
    return {
      lat: parseFloat(results[0].lat),
      lng: parseFloat(results[0].lon),
    };
  } catch {
    return null;
  }
}

export function upsertCustomStore(data, store, existingId = null) {
  if (!data.customStores) data.customStores = [];
  const normalized = normalizeCustomStore({ ...store, id: existingId || store.id || createId('custom') });
  const index = data.customStores.findIndex((item) => item.id === normalized.id);
  if (index >= 0) data.customStores[index] = normalized;
  else data.customStores.push(normalized);
  return normalized;
}

export function deleteCustomStore(data, storeId) {
  data.customStores = (data.customStores || []).filter((store) => store.id !== storeId);
  clearStoreJournalData(data, storeId);
}

function clearStoreJournalData(data, storeId) {
  data.staff = data.staff.filter((member) => member.storeId !== storeId);
  data.visits = data.visits.filter((visit) => visit.storeId !== storeId);
  data.purchases = (data.purchases || []).filter((purchase) => purchase.storeId !== storeId);
  if (data.storeMeta?.[storeId]) delete data.storeMeta[storeId];
}

export function removeBoutiqueFromJournal(data, storeId, { isCustom = false } = {}) {
  if (isCustom) {
    deleteCustomStore(data, storeId);
    return;
  }
  if (!data.hiddenStoreIds) data.hiddenStoreIds = [];
  if (!data.hiddenStoreIds.includes(storeId)) {
    data.hiddenStoreIds.push(storeId);
  }
  clearStoreJournalData(data, storeId);
}

export function deleteStaff(data, staffId) {
  data.staff = data.staff.filter((member) => member.id !== staffId);
}

export const BACKUP_APP_ID = 'maison-journal';

function requireBackupRecordId(record, label) {
  if (!record || typeof record !== 'object' || Array.isArray(record)) {
    throw new Error(`Invalid ${label} record in backup`);
  }
  if (typeof record.id !== 'string' || !record.id.trim()) {
    throw new Error(`${label} records in a backup must have a valid id`);
  }
  return record.id.trim();
}

function assertOptionalRecordArray(parsed, key, label, requireId) {
  if (parsed[key] == null) return;
  if (!Array.isArray(parsed[key])) {
    throw new Error('Invalid backup format');
  }
  for (const record of parsed[key]) {
    requireId(record, label);
  }
}

function assertBoutiqueBackup(parsed) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid backup format');
  }
  if (Object.prototype.hasOwnProperty.call(parsed, 'app') && parsed.app !== BACKUP_APP_ID) {
    throw new Error('This backup is from another app');
  }

  const entries = parsed.entries ?? parsed.journal;
  const hasStaff = Array.isArray(parsed.staff);
  const hasVisits = Array.isArray(parsed.visits);
  const hasEntries = Array.isArray(entries);
  if (!hasStaff && !hasVisits && !hasEntries) {
    throw new Error('Invalid backup format');
  }
  if (Array.isArray(parsed.restaurants) && !hasVisits && !hasEntries) {
    throw new Error('This backup is from another app');
  }

  if (parsed.staff != null && !hasStaff) throw new Error('Invalid backup format');
  if (parsed.visits != null && !hasVisits) throw new Error('Invalid backup format');
  if (parsed.entries != null && !Array.isArray(parsed.entries)) throw new Error('Invalid backup format');
  if (parsed.journal != null && !Array.isArray(parsed.journal)) throw new Error('Invalid backup format');

  if (hasStaff) {
    for (const member of parsed.staff) requireStaffId(member);
  }
  if (hasVisits) {
    for (const visit of parsed.visits) requireBackupRecordId(visit, 'Visit');
  }
  if (hasEntries) {
    for (const entry of entries) requireBackupRecordId(entry, 'Entry');
  }
  assertOptionalRecordArray(parsed, 'purchases', 'Purchase', (record) => requirePurchaseId(record));
  assertOptionalRecordArray(parsed, 'customStores', 'Custom store', requireBackupRecordId);
}

export function normalizeImportedData(parsed) {
  assertBoutiqueBackup(parsed);
  const migrated = normalizeDataModel(parsed);
  if (!migrated) throw new Error('Invalid backup format');
  return migrated;
}

export { CITIES };
