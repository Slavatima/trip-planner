// Синхронізація через приватний репозиторій GitHub: data.json + files/<id>
const Sync = (() => {
  const KEY = 'trip-sync';
  const config = () => { try { return JSON.parse(localStorage.getItem(KEY)); } catch { return null; } };
  const setConfig = c => c ? localStorage.setItem(KEY, JSON.stringify(c)) : localStorage.removeItem(KEY);

  async function api(path, opts = {}) {
    const {repo, token} = config();
    const res = await fetch(`https://api.github.com/repos/${repo}${path}`, {
      cache: 'no-store', ...opts,
      headers: {Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json'},
    });
    if (res.status === 404 && !opts.method) return null;
    if (!res.ok) {
      const e = new Error(res.status === 401 ? 'токен недійсний або прострочений'
        : res.status === 403 ? 'немає доступу (перевірте права токена)' : `помилка GitHub ${res.status}`);
      e.status = res.status; throw e;
    }
    return res.json();
  }
  const toB64 = async blob => new Promise(ok => {
    const r = new FileReader(); r.onload = () => ok(r.result.split(',')[1] || ''); r.readAsDataURL(blob);
  });
  const fromB64 = s => Uint8Array.from(atob(s.replace(/\s/g, '')), c => c.charCodeAt(0));
  const put = (path, content, sha) => api(`/contents/${path}`, {method: 'PUT', body: JSON.stringify({message: 'sync', content, sha})});
  // Contents API не віддає вміст файлів понад 1 МБ, тоді беремо blob.
  const bytes = async f => fromB64(f.content || (await api(`/git/blobs/${f.sha}`)).content);

  async function once() {
    const info = await api('');
    if (!info) throw new Error('репозиторій не знайдено');
    if (!info.private) throw new Error('репозиторій публічний. Для даних потрібен приватний');

    // спочатку файли, щоб data.json не посилався на відсутні
    const remoteFiles = new Map(((await api('/contents/files')) || []).map(f => [f.name, f]));
    for (const rec of Store.list('file')) {
      const local = await Store.getBlob(rec.id), remote = remoteFiles.get(rec.id);
      if (local && !remote) await put(`files/${rec.id}`, await toB64(local));
    }

    const file = await api('/contents/data.json');
    const remote = file ? JSON.parse(new TextDecoder().decode(await bytes(file))) : [];
    const changed = await Store.merge(remote);
    const theirs = new Map(remote.map(r => [r.id, r.updated]));
    if (Store.all().some(r => theirs.get(r.id) !== r.updated))
      await put('data.json', await toB64(new Blob([JSON.stringify(Store.all())])), file?.sha);

    for (const rec of Store.list('file')) {
      if (await Store.getBlob(rec.id)) continue;
      const f = await api(`/contents/files/${rec.id}`);
      if (f) await Store.putBlob(rec.id, new Blob([await bytes(f)], {type: rec.mime}));
    }
    return changed;
  }

  let running = null;
  function run() {
    if (!config()) return Promise.resolve(false);
    return running ||= (async () => {
      try {
        try { return await once(); }
        catch (e) { if (e.status === 409 || e.status === 422) return await once(); throw e; }
      } finally { running = null; }
    })();
  }
  return {config, setConfig, run};
})();
