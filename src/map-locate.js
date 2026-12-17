/**
 * Locate-button rules for Boutique Journal.
 * Native iOS must not use the web geolocation API. The WKWebView origin is
 * localhost, so that prompt says "localhost" instead of Boutique Journal.
 */

export const LOCATE_ZOOM = 15;
export const LOCATE_SPAN = 0.015;
export const LOCATE_TIMEOUT_MS = 12000;
export const MAP_CHROME_EDGE = 12;

export function shouldUseWebGeolocation({ native, platform } = {}) {
  if (native) return false;
  if (platform === 'ios' || platform === 'android') return false;
  return true;
}

export function locateCamera(lat, lng) {
  return {
    lat: Number(lat),
    lng: Number(lng),
    zoom: LOCATE_ZOOM,
    span: LOCATE_SPAN,
    fitMarkers: false,
  };
}

/** While the map is centered on the user, a sheet resize must not fit every pin. */
export function shouldRefitBoutiquePins(followingUser) {
  return !followingUser;
}

export function locateOutcome(error) {
  if (!error) return { clear: true, tone: '', kind: 'ok' };
  const message = String(error.message || error || '');
  const code = error.code;
  const denied = code === 1 || code === 'denied' || /denied|permission/i.test(message);
  const timeout = code === 3 || code === 'timeout' || /timeout/i.test(message);
  return {
    clear: true,
    tone: 'warn',
    kind: denied ? 'denied' : timeout ? 'timeout' : 'unavailable',
  };
}

export function withTimeout(promise, ms = LOCATE_TIMEOUT_MS) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      const err = new Error('timeout');
      err.code = 3;
      reject(err);
    }, ms);
    Promise.resolve(promise).then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      },
    );
  });
}

export function readWebPosition(geolocation) {
  return new Promise((resolve, reject) => {
    if (!geolocation || typeof geolocation.getCurrentPosition !== 'function') {
      const err = new Error('unsupported');
      err.code = 0;
      reject(err);
      return;
    }
    geolocation.getCurrentPosition(
      (position) => {
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
          accuracy: Number(position.coords.accuracy) || 0,
        });
      },
      (err) => reject(err),
      { enableHighAccuracy: true, timeout: LOCATE_TIMEOUT_MS, maximumAge: 20000 },
    );
  });
}

function normalizePosition(position) {
  const lat = Number(position?.lat ?? position?.coords?.latitude);
  const lng = Number(position?.lng ?? position?.coords?.longitude);
  const accuracy = Number(position?.accuracy ?? position?.coords?.accuracy);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    const err = new Error('unavailable');
    err.code = 2;
    throw err;
  }
  return { lat, lng, accuracy: Number.isFinite(accuracy) ? accuracy : 0 };
}

/**
 * Native shells never fall through to navigator.geolocation.
 * A plain browser session (GitHub Pages) is the only web-geolocation path.
 */
export async function readPosition({ native, platform, readNative, geolocation } = {}) {
  if (!shouldUseWebGeolocation({ native, platform })) {
    if (typeof readNative !== 'function') {
      const err = new Error('unavailable');
      err.code = 2;
      throw err;
    }
    return normalizePosition(await readNative());
  }
  return readWebPosition(geolocation);
}

/**
 * Stable MapKit control padding. Apple anchors the Maps logo and Legal link
 * to the lower-left of map.padding, so this inset must not follow the sheet.
 * On a phone the bottom clearance parks the logo just above the collapsed
 * sheet and tab bar.
 */
export function attributionInset(layout) {
  const edge = MAP_CHROME_EDGE;
  const top = Math.round((Number(layout?.safeTop) || 0) + 72);
  let bottom = edge;
  if (!layout?.sidebar) {
    const height = Number(layout?.mapHeight) || 0;
    const tabTop = Number(layout?.tabTop);
    const grabH = Math.max(0, Number(layout?.grabHeight) || 0);
    if (height > 0 && Number.isFinite(tabTop) && tabTop > 0 && tabTop < height) {
      const anchor = Math.min(height - edge, Math.round(tabTop - grabH - 8));
      bottom = Math.max(edge, Math.round(height - anchor + 12));
    } else {
      bottom = Math.round((Number(layout?.safeBottom) || 0) + 72);
    }
    if (height > 0) bottom = Math.min(bottom, Math.max(edge, Math.round(height * 0.34)));
  }
  return { top, right: edge, bottom, left: edge };
}
