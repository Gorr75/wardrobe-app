import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const locate = await import(new URL('../src/map-locate.js', import.meta.url));

assert.equal(locate.shouldUseWebGeolocation({ native: true, platform: 'ios' }), false, 'iOS never uses web geolocation');
assert.equal(locate.shouldUseWebGeolocation({ native: true, platform: 'android' }), false, 'Android never uses web geolocation');
assert.equal(locate.shouldUseWebGeolocation({ native: false, platform: 'web' }), true, 'A browser may use web geolocation');

const camera = locate.locateCamera(59.33, 18.07);
assert.equal(camera.zoom, 15);
assert.equal(camera.span, 0.015);
assert.equal(camera.fitMarkers, false);
assert.equal(locate.shouldRefitBoutiquePins(true), false, 'A later fit must not zoom back out');
assert.equal(locate.shouldRefitBoutiquePins(false), true, 'Before locate, boutique pins still fit the map');

assert.equal(locate.locateOutcome(null).clear, true);
assert.equal(locate.locateOutcome(null).kind, 'ok');
assert.equal(locate.locateOutcome({ code: 1, message: 'denied' }).kind, 'denied');
assert.equal(locate.locateOutcome({ code: 'denied', message: 'Location permission denied' }).kind, 'denied');
assert.equal(locate.locateOutcome({ code: 3, message: 'timeout' }).kind, 'timeout');
assert.equal(locate.locateOutcome({ code: 'timeout', message: 'Location request timed out' }).kind, 'timeout');
assert.equal(locate.locateOutcome({ code: 2, message: 'unavailable' }).kind, 'unavailable');
assert.equal(locate.locateOutcome({ message: 'nope' }).clear, true);

let webCalled = false;
const nativeFix = await locate.readPosition({
  native: true,
  platform: 'ios',
  readNative: async () => ({ lat: 59.3, lng: 18.0, accuracy: 12 }),
  geolocation: {
    getCurrentPosition: () => {
      webCalled = true;
    },
  },
});
assert.equal(webCalled, false, 'The iOS path does not call navigator.geolocation');
assert.deepEqual(nativeFix, { lat: 59.3, lng: 18.0, accuracy: 12 });

await assert.rejects(
  () =>
    locate.readPosition({
      native: true,
      platform: 'ios',
      readNative: async () => {
        const err = new Error('denied');
        err.code = 1;
        throw err;
      },
      geolocation: {
        getCurrentPosition: () => {
          webCalled = true;
        },
      },
    }),
  (err) => err.code === 1 && webCalled === false,
  'A native denial does not fall back to the web view',
);

const phone = {
  safeTop: 59,
  safeBottom: 34,
  sidebar: false,
  mapHeight: 844,
  tabTop: 754,
  grabHeight: 70,
};
const parked = locate.attributionInset(phone);
assert.equal(parked.left, 12);
assert.equal(parked.right, 12);
assert.equal(parked.top, 131);
assert.equal(parked.bottom, 180, 'logo clears the collapsed sheet and tab bar');
assert.deepEqual(
  locate.attributionInset({ ...phone, sheetTop: 120 }),
  locate.attributionInset({ ...phone, sheetTop: 700 }),
  'sheet position is not an input, so the logo does not travel with the drawer',
);
const sidebar = locate.attributionInset({ ...phone, sidebar: true });
assert.equal(sidebar.bottom, 12, 'a side list does not lift the logo');

const maps = readFileSync(join(root, 'src/maps.js'), 'utf8');
const locateFn = maps.slice(maps.indexOf('function locateUser'), maps.indexOf('export async function initStoreMap'));
assert.match(locateFn, /readPosition/);
assert.doesNotMatch(locateFn, /getCurrentPosition/);
assert.match(locateFn, /Finding your location/);
assert.match(maps, /mapFollowsUser/);
assert.match(maps, /showItems/);
const paddingFn = maps.slice(maps.indexOf('function applyMapPadding'), maps.indexOf('function loadMapKit'));
assert.doesNotMatch(paddingFn, /mapInstance\.padding\s*=/);
assert.match(paddingFn, /showItems/);
assert.match(paddingFn, /applyLogoPadding/);

const frame = readFileSync(join(root, 'src/frame.js'), 'utf8');
assert.match(frame, /input, textarea, select, button, a, label, \[role="button"\]/);
const css = readFileSync(join(root, 'src/stay-sheet.css'), 'utf8');
assert.match(css, /\.stay-sheet \{[^}]*touch-action:\s*pan-y/);
assert.match(css, /\.stay-sheet-grab \{[^}]*touch-action:\s*none/);

const bridge = readFileSync(join(root, 'src/native-bridge.js'), 'utf8');
assert.match(bridge, /currentPosition/);
assert.match(bridge, /platform:/);
assert.match(bridge, /BoutiqueLocation/);

const pbx = readFileSync(join(root, 'ios/App/App.xcodeproj/project.pbxproj'), 'utf8');
assert.match(pbx, /BoutiqueLocationPlugin\.swift in Sources/);
assert.match(pbx, /isa = PBXFileReference; lastKnownFileType = sourcecode\.swift; path = BoutiqueLocationPlugin\.swift;/);
assert.match(pbx, /isa = PBXBuildFile; fileRef = A7C4E1B02FEB11010072D4E9 \/\* BoutiqueLocationPlugin\.swift \*\//);
const sources = pbx.slice(pbx.indexOf('Begin PBXSourcesBuildPhase'), pbx.indexOf('End PBXSourcesBuildPhase'));
assert.match(sources, /BoutiqueLocationPlugin\.swift in Sources/);
const appGroup = pbx.slice(pbx.indexOf('504EC3061FED79650016851F /* App */'), pbx.indexOf('End PBXGroup'));
assert.match(appGroup, /BoutiqueLocationPlugin\.swift/);
assert.equal((pbx.match(/ASSETCATALOG_COMPILER_APPICON_NAME = AppIcon;/g) || []).length, 2);
assert.match(pbx, /Assets\.xcassets in Resources/);

const iconDir = join(root, 'ios/App/App/Assets.xcassets/AppIcon.appiconset');
const contents = JSON.parse(readFileSync(join(iconDir, 'Contents.json'), 'utf8'));
const filenames = contents.images.map((image) => image.filename);
assert.deepEqual(filenames, ['AppIcon-512@2x.png', 'AppIcon-dark.png', 'AppIcon-tinted.png']);
for (const image of contents.images) {
  assert.equal(image.size, '1024x1024');
  const png = readFileSync(join(iconDir, image.filename));
  assert.equal(png.readUInt32BE(16), 1024);
  assert.equal(png.readUInt32BE(20), 1024);
  const colorType = png[25];
  if (image.filename !== 'AppIcon-tinted.png') {
    assert.equal(colorType, 2, `${image.filename} stays RGB without an alpha channel`);
  }
}

const timed = locate.withTimeout(new Promise(() => {}), 20);
await assert.rejects(timed, (err) => err.code === 3);

console.log('map locate tests passed');
