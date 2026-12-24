import { localeTag, t } from './i18n.js';
import { isNativeApp } from './native.js';
import { normalizeImportedData } from './store.js';

const LAST_EXPORT_KEY = 'maison-journal-last-export';
const LAST_AUTO_EXPORT_KEY = 'maison-journal-last-auto-export';
const BACKUP_REMINDER_DISMISSED_KEY = 'maison-journal-backup-dismissed';
const AUTO_BACKUP_KEY = 'maison-journal-auto-backup';
const FIRST_USE_KEY = 'maison-journal-first-use';

export const APP_VERSION = '1.0';
export const APP_BUILD = 4;
export const SUPPORT_URL = 'https://tableside2.netlify.app/boutique/support.html';
export const PRIVACY_URL = 'https://tableside2.netlify.app/boutique/privacy.html';
export const BACKUP_REMINDER_DAYS = 30;

export function appVersionLabel() {
  return `${APP_VERSION} (${APP_BUILD})`;
}

let weeklyAutoExportDoneThisSession = false;

function todayDateString() {
  return new Date().toISOString().slice(0, 10);
}

export function formatBackupDate(ts) {
  return new Date(ts).toLocaleDateString(localeTag(), {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });
}

export function getLastExportLabel() {
  const lastExport = parseInt(localStorage.getItem(LAST_EXPORT_KEY) || '0', 10);
  return lastExport
    ? t('Last backup: {date}', { date: formatBackupDate(lastExport) })
    : t('No backup exported yet');
}

export function getAutoBackupMode() {
  return localStorage.getItem(AUTO_BACKUP_KEY) || 'off';
}

export function setAutoBackupMode(mode) {
  localStorage.setItem(AUTO_BACKUP_KEY, mode);
}

export function buildBackupPayload(data) {
  return {
    app: 'maison-journal',
    version: 5,
    appVersion: APP_VERSION,
    appBuild: APP_BUILD,
    exportedAt: new Date().toISOString(),
    staff: data.staff,
    visits: data.visits,
    storeMeta: data.storeMeta || {},
    brandSizes: data.brandSizes || {},
    customStores: data.customStores || [],
    purchases: data.purchases || [],
    hiddenStoreIds: data.hiddenStoreIds || [],
  };
}

export async function exportAllData(data, { silent = false, auto = false } = {}) {
  const payload = buildBackupPayload(data);
  const jsonText = JSON.stringify(payload, null, 2);
  const fileName = `boutique-journal-backup-${todayDateString()}.json`;

  try {
    if (isNativeApp()) {
      const result = await window.BoutiqueNative.saveBackupFile(jsonText, fileName, { share: !silent });
      if (silent && result?.shared === false) {
        /* user dismissed share sheet — backup still in Documents */
      }
    } else {
      const blob = new Blob([jsonText], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    }
  } catch (err) {
    console.error(err);
    if (!silent) alert(t('Could not save the backup. Please try again.'));
    throw err;
  }

  const now = Date.now();
  localStorage.setItem(LAST_EXPORT_KEY, String(now));
  if (auto) localStorage.setItem(LAST_AUTO_EXPORT_KEY, String(now));

  if (silent) {
    if (auto) {
      alert(
        isNativeApp()
          ? t('Automatic backup saved to Files → On My iPhone → Boutique Journal.')
          : t('Automatic backup saved to your downloads folder.'),
      );
    }
  } else {
    alert(
      isNativeApp()
        ? `${t('Backup saved. Use Save to Files in the share sheet (iCloud Drive), or find it in Files → On My iPhone → Boutique Journal.')}\n\n${fileName}`
        : `${t('Backup saved.')}\n\n${fileName}`,
    );
  }
}

export async function importAllData(file) {
  let text;
  try {
    text = await file.text();
  } catch {
    throw new Error('Could not read the backup file');
  }
  let parsed;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new Error('Could not parse JSON file');
  }
  return normalizeImportedData(parsed);
}

export async function maybeAutoExport(data, trigger) {
  const mode = getAutoBackupMode();
  if (trigger === 'visit' && mode === 'visit') {
    await exportAllData(data, { silent: true, auto: true });
  }
}

export async function checkWeeklyAutoBackup(data) {
  const mode = getAutoBackupMode();
  if (mode !== 'weekly' || weeklyAutoExportDoneThisSession) return;
  const last = parseInt(localStorage.getItem(LAST_AUTO_EXPORT_KEY) || '0', 10);
  if (Date.now() - last < 7 * 86400000) return;
  weeklyAutoExportDoneThisSession = true;
  await exportAllData(data, { silent: true, auto: true });
}

export function shouldShowBackupReminder() {
  const dismissed = parseInt(localStorage.getItem(BACKUP_REMINDER_DISMISSED_KEY) || '0', 10);
  if (Date.now() - dismissed < 7 * 86400000) return false;

  const lastExport = parseInt(localStorage.getItem(LAST_EXPORT_KEY) || '0', 10);
  const threshold = BACKUP_REMINDER_DAYS * 86400000;
  if (lastExport) return Date.now() - lastExport >= threshold;

  const firstUse = parseInt(localStorage.getItem(FIRST_USE_KEY) || '0', 10);
  if (!firstUse) {
    localStorage.setItem(FIRST_USE_KEY, String(Date.now()));
    return false;
  }
  return Date.now() - firstUse >= threshold;
}

export function dismissBackupReminder() {
  localStorage.setItem(BACKUP_REMINDER_DISMISSED_KEY, String(Date.now()));
}
