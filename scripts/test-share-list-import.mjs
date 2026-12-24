import assert from 'node:assert/strict';

globalThis.window = globalThis.window || {};
globalThis.localStorage = globalThis.localStorage || {
  getItem: () => null,
  setItem() {},
  removeItem() {},
};

const { emptyData } = await import('../src/store.js');
const {
  SHARED_LIST_MAX_BYTES,
  SHARED_LIST_MAX_ITEMS,
  importSharedList,
  readSharedListFile,
  sharedListImportErrorMessage,
} = await import('../src/share-list.js');

function journal() {
  const data = emptyData();
  data.customStores = [
    {
      id: 'custom-keep',
      cityId: 'paris',
      brand: 'Atelier',
      name: 'Atelier Keep',
      address: '1 Rue Keep',
      lat: 48.86,
      lng: 2.35,
      instagram: '',
      createdAt: 1,
    },
  ];
  data.storeMeta = { 'stockholm-hermes': { image: '', note: 'Keep note' } };
  return data;
}

function snapshot(data) {
  return JSON.stringify({
    customStores: data.customStores,
    storeMeta: data.storeMeta,
  });
}

const data = journal();
const before = snapshot(data);

assert.throws(
  () =>
    importSharedList(data, {
      type: 'boutique-journal-list',
      boutiques: [
        {
          storeId: 'stockholm-hermes',
          cityId: 'stockholm',
          brand: 'Hermès',
          name: 'Hermès Stockholm',
          note: 'Updated',
        },
        null,
      ],
    }),
  /malformed boutique entry/,
);
assert.equal(snapshot(data), before, 'a malformed later entry does not mutate the journal');

assert.throws(
  () =>
    importSharedList(data, {
      type: 'boutique-journal-list',
      boutiques: Array.from({ length: SHARED_LIST_MAX_ITEMS + 1 }, (_, index) => ({
        name: `Boutique ${index}`,
        cityId: 'paris',
        brand: 'Other',
      })),
    }),
  /too many boutiques/,
);
assert.equal(snapshot(data), before, 'an oversized list does not mutate the journal');

const imported = importSharedList(data, {
  type: 'boutique-journal-list',
  version: 1,
  name: 'Paris edit',
  boutiques: [
    {
      storeId: 'stockholm-hermes',
      cityId: 'stockholm',
      brand: 'Hermès',
      name: 'Hermès Stockholm',
      note: 'Ask for the quiet room',
    },
    {
      cityId: 'paris',
      brand: 'Atelier',
      name: 'Atelier Keep',
      address: '2 Rue Keep',
    },
    {
      cityId: 'london',
      brand: 'Other',
      name: 'New Studio',
      address: '10 Example Street',
    },
  ],
});
assert.equal(imported.total, 3);
assert.equal(imported.added, 1);
assert.equal(imported.updated, 2);
assert.equal(data.storeMeta['stockholm-hermes'].note, 'Ask for the quiet room');
assert.equal(data.customStores.find((store) => store.id === 'custom-keep').address, '2 Rue Keep');
assert.equal(data.customStores.some((store) => store.name === 'New Studio'), true);

await assert.rejects(
  () =>
    readSharedListFile({
      size: SHARED_LIST_MAX_BYTES + 1,
      text: async () => '{}',
    }),
  /too large/,
);

await assert.rejects(
  () =>
    readSharedListFile({
      size: 12,
      text: async () => {
        throw new Error('unreadable');
      },
    }),
  /Could not read that list file/,
);

await assert.rejects(
  () =>
    readSharedListFile({
      size: 4,
      text: async () => 'nope',
    }),
  /Could not parse that list file/,
);

const payload = await readSharedListFile({
  size: 80,
  text: async () => JSON.stringify({ type: 'boutique-journal-list', boutiques: [] }),
});
assert.equal(payload.type, 'boutique-journal-list');

assert.equal(
  sharedListImportErrorMessage(new Error('That list file is too large. Choose a file under 10 MB.')),
  'That list file is too large. Choose a file under 10 MB.',
);
assert.equal(sharedListImportErrorMessage(new Error('boom')), 'Could not import that list file.');

console.log('share list import tests passed');
