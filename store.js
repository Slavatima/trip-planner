// Локальне сховище (IndexedDB). Кожен запис: {id, type, trip, updated, deleted, ...}
const Store = (() => {
  const records = new Map();
  let db, onChange = () => {};
  const req = r => new Promise((ok, no) => { r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
  const os = (name, mode = 'readonly') => db.transaction(name, mode).objectStore(name);
  const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);

  async function open() {
    const r = indexedDB.open('trips', 1);
    r.onupgradeneeded = () => { r.result.createObjectStore('records', {keyPath: 'id'}); r.result.createObjectStore('blobs'); };
    db = await req(r);
    for (const rec of await req(os('records').getAll())) records.set(rec.id, rec);
  }
  async function write(rec) { records.set(rec.id, rec); await req(os('records', 'readwrite').put(rec)); }
  async function save(rec) {
    const prev = records.get(rec.id);
    rec.id ||= uid();
    rec.updated = Math.max(Date.now(), (prev?.updated || 0) + 1);
    await write(rec); onChange(); return rec;
  }
  // Злиття: перемагає новіша версія кожного запису.
  async function merge(list) {
    let changed = false;
    for (const rec of list) {
      const mine = records.get(rec.id);
      if (!mine || rec.updated > mine.updated) { await write(rec); changed = true; }
    }
    return changed;
  }
  return {
    open, save, merge, uid,
    get: id => records.get(id),
    all: () => [...records.values()],
    list: (type, trip) => [...records.values()].filter(r => !r.deleted && r.type === type && (!trip || r.trip === trip)),
    remove: id => save({...records.get(id), deleted: true}),
    putBlob: (id, blob) => req(os('blobs', 'readwrite').put(blob, id)),
    getBlob: id => req(os('blobs').get(id)),
    set onChange(f) { onChange = f; },
  };
})();
