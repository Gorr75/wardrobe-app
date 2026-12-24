import assert from 'node:assert/strict';

const memory = new Map();
globalThis.localStorage = {
  getItem(key) {
    return memory.has(key) ? memory.get(key) : null;
  },
  setItem(key, value) {
    memory.set(String(key), String(value));
  },
  removeItem(key) {
    memory.delete(String(key));
  },
};
globalThis.window = globalThis.window || {};

const { emptyData, loadData, normalizeImportedData, saveData } = await import('../src/store.js');
const { buildBackupPayload, importAllData } = await import('../src/backup.js');

function snapshotStorage() {
  return localStorage.getItem('maison-journal-v6');
}

function seedJournal() {
  const data = emptyData();
  data.staff = [
    {
      id: 'staff-keep',
      storeId: 'stockholm-hermes',
      name: 'Ada',
      role: 'Sales Advisor',
      note: '',
      phone: '',
      email: '',
      instagram: '',
      image: '',
    },
  ];
  data.visits = [{ id: 'visit-keep', storeId: 'stockholm-hermes', at: 1, note: 'Keep me' }];
  data.purchases = [
    {
      id: 'purchase-keep',
      storeId: 'stockholm-hermes',
      name: 'Scarf',
      price: '',
      size: '',
      image: '',
      purchasedAt: 1,
    },
  ];
  saveData(data);
  return data;
}

function backupFile(payload) {
  return {
    text: async () => (typeof payload === 'string' ? payload : JSON.stringify(payload)),
  };
}

async function restoreIfValid(file) {
  const imported = await importAllData(file);
  saveData(imported);
  return imported;
}

async function expectRejected(payload, message) {
  const before = snapshotStorage();
  const beforeData = loadData();
  await assert.rejects(() => restoreIfValid(backupFile(payload)), message);
  assert.equal(snapshotStorage(), before, `${message}: localStorage stays intact`);
  assert.deepEqual(loadData().staff.map((row) => row.id), beforeData.staff.map((row) => row.id));
  assert.deepEqual(loadData().visits.map((row) => row.id), beforeData.visits.map((row) => row.id));
}

seedJournal();

const valid = buildBackupPayload({
  staff: [
    {
      id: 'staff-new',
      storeId: 'paris-chanel',
      name: 'Luc',
      role: 'Sales Associate',
      note: '',
      phone: '',
      email: '',
      instagram: '',
      image: '',
    },
  ],
  visits: [{ id: 'visit-new', storeId: 'paris-chanel', at: 2, note: 'Imported' }],
  storeMeta: {},
  brandSizes: {},
  customStores: [],
  purchases: [
    {
      id: 'purchase-new',
      storeId: 'paris-chanel',
      name: 'Bag',
      price: '',
      size: '',
      image: '',
      purchasedAt: 2,
    },
  ],
  hiddenStoreIds: [],
});

const imported = await restoreIfValid(backupFile(valid));
assert.equal(imported.staff[0].id, 'staff-new');
assert.equal(loadData().visits[0].id, 'visit-new');
assert.equal(loadData().purchases[0].id, 'purchase-new');

const legacy = normalizeImportedData({
  staff: [{ id: 'staff-legacy', storeId: 'stockholm-omega', name: 'Maja' }],
  visits: [{ id: 'visit-legacy', storeId: 'stockholm-omega', at: 3, note: '' }],
});
assert.equal(legacy.staff[0].id, 'staff-legacy');

seedJournal();

await expectRejected(
  {
    app: 'tableside',
    restaurants: [{ id: 'r1', name: 'Bistro' }],
    staff: [{ id: 's1', name: 'Chef' }],
  },
  /another app/,
);

await expectRejected({ foo: 1, bar: [] }, /Invalid backup format/);
await expectRejected('not-json', /Could not parse JSON file/);
await expectRejected(
  {
    app: 'maison-journal',
    staff: [{ name: 'No Id' }],
    visits: [],
  },
  /valid id/,
);
await expectRejected(
  {
    app: 'maison-journal',
    staff: [{ id: 12, name: 'Numeric Id' }],
    visits: [],
  },
  /valid id/,
);
await expectRejected(
  {
    app: 'maison-journal',
    staff: [],
    visits: [{ storeId: 'stockholm-hermes', at: 1 }],
  },
  /valid id/,
);
await expectRejected(
  {
    app: 'maison-journal',
    staff: [],
    visits: [],
    purchases: [{ name: 'No Id Purchase' }],
  },
  /valid id/,
);
await expectRejected(
  {
    restaurants: [{ id: 'r1', name: 'Looks like Tableside' }],
    staff: [{ id: 's1', name: 'Server' }],
  },
  /another app/,
);

await assert.rejects(
  () =>
    importAllData({
      text: async () => {
        throw new Error('disk');
      },
    }),
  /Could not read the backup file/,
);
assert.equal(loadData().staff[0].id, 'staff-keep', 'a failed restore leaves the seeded journal in place');

console.log('backup import tests passed');
