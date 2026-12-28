const $ = s => document.querySelector(s);
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const view = $('#view'), dlg = $('#dlg');

const f = (key, label, kind = 'text', options) => ({key, label, kind, options});
const note = f('note', 'Нотатки', 'area'), link = f('link', 'Посилання', 'url');
const CURRENCIES = ['EUR', 'UAH', 'USD', 'PLN', 'CZK', 'HUF', 'RON', 'BGN', 'CHF', 'GBP', 'TRY', 'GEL', 'RSD', 'MDL'];
const TYPES = {
  trip: {one: 'подорож', fields: [f('name', 'Назва'), f('start', 'Початок', 'date'), f('end', 'Кінець', 'date'),
    f('transport', 'Транспорт', 'select', ['Авто', 'Мото', 'Авто і мото']), note]},
  day: {tab: 'Маршрут', one: 'день', fields: [f('date', 'Дата', 'date'), f('name', 'Звідки → куди'), f('km', 'Відстань, км', 'number'),
    f('stay', 'Ночівля'), link, note]},
  place: {tab: 'Місця', one: 'місце', fields: [f('name', 'Назва'), f('country', 'Країна'),
    f('category', 'Категорія', 'select', ['Цікаве місце', 'Житло', 'Їжа', 'Заправка', 'Кемпінг', 'Сервіс', 'Інше']),
    f('coords', 'Координати або повне посилання Google Maps'), link, note]},
  country: {tab: 'Кордони', one: 'країну', fields: [f('name', 'Країна'), f('border', 'Як проходити кордон', 'area'),
    f('docs', 'Потрібні документи', 'area'), f('tolls', 'Віньєтки та платні дороги', 'area'),
    f('rules', 'Правила дороги (швидкість, світло, обовʼязкове спорядження)', 'area'), link, note]},
  item: {tab: 'Речі', one: 'річ', fields: [f('name', 'Що взяти'),
    f('group', 'Група', 'select', ['Документи', 'Авто', 'Мото', 'Одяг', 'Аптечка', 'Техніка', 'Кемпінг', 'Інше']), note]},
  expense: {tab: 'Бюджет', one: 'витрату', fields: [f('name', 'На що'), f('amount', 'Сума', 'number'),
    f('currency', 'Валюта', 'select', CURRENCIES),
    f('category', 'Категорія', 'select', ['Пальне', 'Житло', 'Їжа', 'Дороги та пороми', 'Страховка', 'Розваги', 'Інше']),
    f('status', 'Стан', 'select', ['Заплановано', 'Оплачено']), f('date', 'Дата', 'date'), note]},
  doc: {tab: 'Документи', one: 'документ', fields: [f('name', 'Документ (паспорт, страховка, бронювання…)'), f('number', 'Номер'),
    f('until', 'Дійсний до', 'date'), link, note]},
  contact: {tab: 'Контакти', one: 'контакт', fields: [f('name', 'Імʼя або служба'), f('phone', 'Телефон', 'tel'), note]},
  note: {tab: 'Нотатки', one: 'нотатку', fields: [f('name', 'Заголовок'), note, link]},
};

const PACKING = {
  common: {'Документи': ['Закордонний паспорт', 'Водійське посвідчення', 'Техпаспорт', 'Страховка «Зелена карта»', 'Медична страховка', 'Банківські картки та готівка'],
    'Аптечка': ['Особисті ліки', 'Знеболювальне', 'Пластирі та бинт'],
    'Техніка': ['Зарядка для телефона', 'Павербанк', 'Тримач для телефона'],
    'Одяг': ['Дощовик', 'Теплий одяг', 'Змінне взуття']},
  'Авто': ['Аптечка автомобільна', 'Вогнегасник', 'Знак аварійної зупинки', 'Світловідбивні жилети', 'Запасне колесо та домкрат', 'Буксирний трос'],
  'Мото': ['Шолом', 'Мотокуртка і штани', 'Рукавиці', 'Мотоботи', 'Набір для ремонту проколів', 'Мастило для ланцюга', 'Набір ключів', 'Беруші'],
};

let tripId = null, tab = 'day', map = null, searchMarker = null, mapSearchResults = [], urls = [];
const save = async rec => { await Store.save(rec); render(); };
const fmtDate = d => d ? d.split('-').reverse().join('.') : '';
const safeUrl = u => /^https?:\/\//i.test(u || '') ? u : u ? 'https://' + u : '';

function coords(s = '') {
  const m = s.match(/!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/) || s.match(/(?:@|[?&](?:q|query|ll)=)(-?\d+\.\d+)(?:,|%2C)(-?\d+\.\d+)/i)
    || s.match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/);
  return m && Math.abs(m[1]) <= 90 && Math.abs(m[2]) <= 180 ? [+m[1], +m[2]] : null;
}

function summary(r) {
  const parts = {
    trip: [r.start && `${fmtDate(r.start)} – ${fmtDate(r.end)}`, r.transport],
    day: [fmtDate(r.date), r.km && `${r.km} км`, r.stay && `🛏 ${r.stay}`],
    place: [r.category, r.country],
    expense: [r.amount && `${r.amount} ${r.currency}`, r.category, r.status, fmtDate(r.date)],
    doc: [r.number, r.until && `дійсний до ${fmtDate(r.until)}`],
  }[r.type] || [];
  return parts.filter(Boolean).map(esc).join(' · ');
}

function card(r) {
  const long = TYPES[r.type].fields.filter(x => x.kind === 'area' && r[x.key])
    .map(x => `<p>${x.key === 'note' ? '' : `<b>${esc(x.label)}:</b> `}${esc(r[x.key])}</p>`).join('');
  const at = r.type === 'place' && coords(r.coords);
  const links = [
    r.link && `<a href="${esc(safeUrl(r.link))}" target="_blank" rel="noopener">Відкрити посилання</a>`,
    at && `<a href="https://www.google.com/maps/search/?api=1&query=${at}" target="_blank" rel="noopener">Навігація</a>`,
    r.phone && `<a href="tel:${esc(r.phone.replace(/[^+\d]/g, ''))}">📞 ${esc(r.phone)}</a>`,
  ].filter(Boolean).join(' · ');
  return `<div class="card row ${r.done ? 'done' : ''}" data-id="${r.id}">
    ${r.type === 'item' ? `<input type="checkbox" data-check="${r.id}" ${r.done ? 'checked' : ''} aria-label="Взято">` : ''}
    <div><h3>${esc(r.name || 'Без назви')}</h3><div class="meta">${summary(r)}</div>${long}${links && `<p>${links}</p>`}
    <div class="thumbs" data-files="${(r.files || []).join(',')}"></div></div></div>`;
}

async function showFiles(root) {
  for (const box of root.querySelectorAll('[data-files]')) {
    for (const id of box.dataset.files.split(',').filter(Boolean)) {
      const meta = Store.get(id), blob = await Store.getBlob(id);
      const a = document.createElement('a');
      if (blob) {
        a.href = URL.createObjectURL(blob); urls.push(a.href);
        a.target = '_blank'; a.download = meta?.mime?.startsWith('image/') ? '' : meta?.name || 'file';
        if (!a.download) a.removeAttribute('download');
        if (meta?.mime?.startsWith('image/')) { const i = new Image(); i.src = a.href; i.alt = meta.name; a.append(i); }
        else a.textContent = '📎 ' + meta?.name;
      } else a.textContent = '📎 ще не завантажено';
      box.append(a);
    }
  }
}

const grouped = (list, key) => list.reduce((m, r) => ((m[r[key] || 'Інше'] ||= []).push(r), m), {});
const byName = (a, b) => (a.name || '').localeCompare(b.name || '', 'uk');

function render() {
  if (map) { map.remove(); map = null; }
  searchMarker = null; mapSearchResults = [];
  urls.forEach(URL.revokeObjectURL); urls = [];
  const trip = tripId && Store.get(tripId);
  if (!trip || trip.deleted) tripId = null;
  $('#home').hidden = !tripId;
  $('#title').textContent = tripId ? trip.name || 'Без назви' : 'Мої подорожі';
  $('#tabs').innerHTML = tripId ? Object.entries(TYPES).filter(([, t]) => t.tab)
    .map(([k, t]) => `<button data-tab="${k}" class="${k === tab ? 'on' : ''}">${t.tab}</button>`).join('') +
    `<button data-tab="map" class="${tab === 'map' ? 'on' : ''}">Карта</button>` : '';

  const type = tripId ? tab : 'trip';
  const list = Store.list(type === 'map' ? 'place' : type, tripId);
  if (type !== 'map') list.sort(type === 'day' || type === 'trip' || type === 'expense'
    ? (a, b) => (a.date || a.start || '9').localeCompare(b.date || b.start || '9') : byName);

  let html = '';
  if (tripId) html += `<div class="bar"><button data-id="${tripId}">✎ Про подорож</button></div>`;
  if (type === 'map') {
    const route = googleRouteUrl(list);
    html += `<div class="map-tools"><div><b>Карта подорожі</b><div class="meta">${list.length} місць · натисніть на позначку для деталей</div></div><form id="map-search" class="map-search"><input id="map-search-input" type="search" placeholder="Знайти місто, адресу або місце" autocomplete="off" required><button class="primary" type="submit">Знайти</button></form><div class="bar"><button data-new="place">+ Додати місце</button>${route ? `<a class="btn primary" href="${route}" target="_blank" rel="noopener">Прокласти в Google Maps ↗</a>` : ''}</div><div id="map-search-results" class="map-search-results" aria-live="polite"></div></div><div id="map" class="trip-map"></div>`;
    if (!list.some(r => coords(r.coords))) html += `<div class="empty">Додай місця з координатами або посиланнями Google Maps — вони з’являться на карті.</div>`;
  } else {
    if (type === 'place') html += `<div id="map"></div><div class="meta">Натисніть на карту, щоб додати місце.</div>`;
  if (type === 'item') {
    if (list.length) html += `<div class="meta">Зібрано ${list.filter(r => r.done).length} з ${list.length}</div>`;
    html += `<div class="bar"><button data-template>Додати стандартний список</button>${list.some(r => r.done) ? '<button data-uncheck>Зняти всі галочки</button>' : ''}</div>`;
  }
  if (type === 'expense' && list.length) {
    const totals = {};
    for (const r of list) {
      const t = totals[r.currency] ||= {Заплановано: 0, Оплачено: 0};
      t[r.status || 'Заплановано'] += +r.amount || 0;
    }
    html += Object.entries(totals).map(([c, t]) =>
      `<div class="card"><h3>${+(t.Заплановано + t.Оплачено).toFixed(2)} ${esc(c)}</h3><div class="meta">оплачено ${+t.Оплачено.toFixed(2)} · ще заплановано ${+t.Заплановано.toFixed(2)}</div></div>`).join('');
  }
  if (type === 'contact') html += `<div class="card"><h3>Екстрений виклик у ЄС</h3><p><a href="tel:112">📞 112</a></p></div>`;

  if (type === 'item') {
    for (const [g, items] of Object.entries(grouped(list, 'group'))) html += `<h2>${esc(g)}</h2>` + items.map(card).join('');
  } else html += list.map(card).join('');
  if (!list.length) html += `<div class="empty">Поки порожньо.</div>`;
  html += `<button class="primary fab" data-new="${type}">+ Додати ${TYPES[type].one}</button>`;
  }
  view.innerHTML = html;
  showFiles(view);
  if (type === 'place' || type === 'map') drawMap(list, type === 'map');
}

function googleRouteUrl(list) {
  const points = list.map(r => ({r, at: coords(r.coords)})).filter(x => x.at);
  if (!points.length) return '';
  const loc = x => `${x.at[0]},${x.at[1]}`;
  if (points.length === 1) return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(loc(points[0]))}`;
  const first = points[0], last = points[points.length - 1];
  const via = points.slice(1, -1).slice(0, 9).map(loc).join('|');
  return `https://www.google.com/maps/dir/?api=1&origin=${encodeURIComponent(loc(first))}&destination=${encodeURIComponent(loc(last))}${via ? `&waypoints=${encodeURIComponent(via)}` : ''}&travelmode=driving`;
}

async function searchMapPlace(query) {
  const box = $('#map-search-results'), button = $('#map-search button[type="submit"]');
  if (!box || !query.trim()) return;
  button.disabled = true;
  box.textContent = 'Шукаю…';
  try {
    const params = new URLSearchParams({format:'jsonv2', q:query.trim(), limit:'6', addressdetails:'1'});
    const response = await fetch('https://nominatim.openstreetmap.org/search?' + params, {
      headers: {'Accept':'application/json', 'Accept-Language':'uk,en'}
    });
    if (!response.ok) throw new Error('Nominatim HTTP ' + response.status);
    mapSearchResults = await response.json();
    if (!mapSearchResults.length) {
      box.textContent = 'Нічого не знайдено. Спробуй уточнити назву або адресу.';
      return;
    }
    box.innerHTML = mapSearchResults.map((p, i) =>
      `<button type="button" class="map-search-result" data-geocode-index="${i}">${esc(p.display_name)}</button>`).join('');
  } catch (err) {
    box.textContent = 'Не вдалося виконати пошук. Перевір інтернет і спробуй ще раз.';
    console.error('Map search failed:', err);
  } finally {
    if (button.isConnected) button.disabled = false;
  }
}

function drawMap(list, full = false) {
  const el = $('#map'); if (!el) return;
  if (!window.L || typeof L.map !== 'function') {
    el.innerHTML = '<div class="map-error">Не завантажилася бібліотека карти. Перевір інтернет і перезавантаж сторінку.</div>';
    return;
  }
  try {
    map = L.map(el, {scrollWheelZoom: full});
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {maxZoom: 19, attribution: '© OpenStreetMap', crossOrigin: true});
    tiles.on('tileerror', () => {
      if (!el.querySelector('.map-error')) {
        const msg = document.createElement('div');
        msg.className = 'map-error';
        msg.textContent = 'Не вдалося завантажити фрагменти карти. Перевір інтернет або спробуй оновити сторінку.';
        el.append(msg);
      }
    });
    tiles.addTo(map);
  const points = [];
  const symbols = {'Житло':'🛏️','Їжа':'🍽️','Заправка':'⛽','Цікаве місце':'📍','Кемпінг':'⛺','Сервіс':'🔧','Інше':'📌'};
  for (const r of list) {
    const at = coords(r.coords); if (!at) continue;
    points.push(at);
    const symbol = symbols[r.category] || '📍';
    const icon = L.divIcon({className:'trip-marker', html:`<span>${symbol}</span>`, iconSize:[34,34], iconAnchor:[17,30]});
    const nav = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(at.join(','))}`;
    L.marker(at, {icon}).addTo(map).bindPopup(`<b>${esc(r.name || 'Місце')}</b><br><small>${esc(r.category || '')}${r.country ? ' · '+esc(r.country) : ''}</small><br><a href="${nav}" target="_blank" rel="noopener">Відкрити в Google Maps ↗</a>`);
  }
  if (points.length > 1) L.polyline(points, {color:'#167c78', weight:4, opacity:.85, dashArray:'8 7'}).addTo(map);
  points.length ? map.fitBounds(points, {padding:[full ? 42 : 30, full ? 42 : 30], maxZoom: full ? 10 : 12}) : map.setView([49,24],4);
  map.on('click', e => edit({type:'place', trip:tripId, coords:`${e.latlng.lat.toFixed(5)}, ${e.latlng.wrap().lng.toFixed(5)}`}));
  if (full) setTimeout(() => map && map.invalidateSize(), 150);
  } catch (err) {
    console.error('Map initialization failed:', err);
    el.innerHTML = '<div class="map-error">Не вдалося запустити карту. Онови сторінку; якщо проблема залишиться — повідом мені.</div>';
  }
}

// Фото зменшуємо, щоб не забивати памʼять і швидше синхронізувати.
async function shrink(file) {
  if (!/^image\/(jpeg|png|webp|heic)/.test(file.type)) return file;
  try {
    const img = await createImageBitmap(file);
    const k = Math.min(1, 1800 / Math.max(img.width, img.height));
    const c = Object.assign(document.createElement('canvas'), {width: img.width * k, height: img.height * k});
    const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(img, 0, 0, c.width, c.height);
    const out = await new Promise(ok => c.toBlob(ok, 'image/jpeg', 0.85));
    return out && out.size < file.size ? out : file;
  } catch { return file; }
}

function input({key, label, kind, options}, v = '') {
  const control = kind === 'area' ? `<textarea name="${key}">${esc(v)}</textarea>`
    : kind === 'select' ? `<select name="${key}">${options.map(o => `<option ${o === v ? 'selected' : ''}>${o}</option>`).join('')}</select>`
    : `<input name="${key}" type="${kind === 'url' ? 'text' : kind}" value="${esc(v)}" ${kind === 'number' ? 'step="any" inputmode="decimal"' : ''} ${key === 'name' ? 'required' : ''}>`;
  return `<label>${label}${control}</label>`;
}

function edit(rec) {
  const type = TYPES[rec.type];
  const files = [...(rec.files || [])];
  dlg.innerHTML = `<form>${type.fields.map(x => input(x, rec[x.key])).join('')}
    ${files.map(id => `<label class="row"><input type="checkbox" data-keep="${id}" checked><span>${esc(Store.get(id)?.name)}</span></label>`).join('')}
    <label>Фото, скріншоти, PDF<input type="file" name="upload" multiple accept="image/*,.pdf,.gpx,.doc,.docx,.txt"></label>
    <div class="bar"><button class="primary">Зберегти</button><button type="button" data-close>Скасувати</button>
    ${rec.id ? '<button type="button" class="danger" data-del>Видалити</button>' : ''}</div></form>`;
  const form = dlg.querySelector('form');
  form.onsubmit = async e => {
    e.preventDefault();
    const button = form.querySelector('.primary'); button.disabled = true;
    try {
      const data = {...(rec.id ? Store.get(rec.id) : rec)};
      for (const x of type.fields) data[x.key] = form.elements[x.key].value.trim();
      const keep = [...form.querySelectorAll('[data-keep]')].filter(c => c.checked).map(c => c.dataset.keep);
      for (const id of files) if (!keep.includes(id)) await Store.remove(id);
      for (const file of form.elements.upload.files) {
        if (file.size > 25e6) { alert(`${file.name}: файл більший за 25 МБ, пропущено`); continue; }
        const blob = await shrink(file), id = Store.uid();
        await Store.putBlob(id, blob);
        await Store.save({id, type: 'file', trip: data.trip, name: file.name, mime: blob.type});
        keep.push(id);
      }
      data.files = keep; data.deleted = false;
      const saved = await Store.save(data);
      if (saved.type === 'trip' && !rec.id) tripId = saved.id;
      dlg.close(); render();
    } catch (err) { button.disabled = false; alert('Не вдалося зберегти: ' + err.message); }
  };
  dlg.querySelector('[data-close]').onclick = () => dlg.close();
  dlg.querySelector('[data-del]')?.addEventListener('click', async () => {
    if (!confirm(rec.type === 'trip' ? 'Видалити подорож з усіма даними?' : 'Видалити?')) return;
    if (rec.type === 'trip') for (const r of Store.all()) if (r.trip === rec.id && !r.deleted) await Store.remove(r.id);
    await Store.remove(rec.id);
    dlg.close(); render();
  });
  dlg.showModal();
}

async function addTemplate() {
  const kind = Store.get(tripId).transport || 'Авто';
  const groups = {...PACKING.common};
  for (const k of ['Авто', 'Мото']) if (kind.toLowerCase().includes(k.toLowerCase())) groups[k] = PACKING[k];
  const have = new Set(Store.list('item', tripId).map(r => r.name));
  for (const [group, names] of Object.entries(groups))
    for (const name of names) if (!have.has(name)) await Store.save({type: 'item', trip: tripId, group, name});
  render();
}

function status(text) { $('#status').textContent = text; }
async function sync() {
  if (!Sync.config()) return status('Дані збережені лише на цьому пристрої');
  if (!navigator.onLine) return status('Немає інтернету. Зміни збережені та синхронізуються пізніше');
  status('Синхронізація…');
  try {
    const changed = await Sync.run();
    if (changed && !dlg.open) render();
    status('Синхронізовано о ' + new Date().toLocaleTimeString('uk', {hour: '2-digit', minute: '2-digit'}));
  } catch (e) { status('Не синхронізовано: ' + (e.status || !(e instanceof TypeError) ? e.message : 'немає звʼязку')); }
}

function settings() {
  const c = Sync.config() || {};
  dlg.innerHTML = `<form><h3>Синхронізація з GitHub</h3>
    <label>Приватний репозиторій для даних (логін/назва)<input name="repo" value="${esc(c.repo)}" autocapitalize="off" autocorrect="off" placeholder="login/trip-data"></label>
    <label>Токен доступу<input name="token" type="password" value="${esc(c.token)}" autocomplete="off"></label>
    <div class="bar"><button class="primary">Зберегти й синхронізувати</button>${c.repo ? '<button type="button" data-off>Вимкнути</button>' : ''}</div>
    <h3>Резервна копія</h3>
    <div class="bar"><button type="button" data-export>Завантажити копію</button></div>
    <label>Відновити з копії<input type="file" name="backup" accept=".json"></label>
    <div class="bar"><button type="button" data-close>Закрити</button></div></form>`;
  const form = dlg.querySelector('form');
  form.onsubmit = e => {
    e.preventDefault();
    const repo = form.elements.repo.value.trim().replace(/^https:\/\/github\.com\/|\.git$|\/$/g, ''), token = form.elements.token.value.trim();
    if (!/^[\w.-]+\/[\w.-]+$/.test(repo) || !token) return alert('Вкажіть репозиторій у форматі логін/назва і токен');
    Sync.setConfig({repo, token}); dlg.close(); sync();
  };
  dlg.querySelector('[data-close]').onclick = () => dlg.close();
  dlg.querySelector('[data-off]')?.addEventListener('click', () => { Sync.setConfig(null); dlg.close(); sync(); });
  dlg.querySelector('[data-export]').onclick = async () => {
    const blobs = {};
    for (const r of Store.list('file')) {
      const b = await Store.getBlob(r.id);
      if (b) blobs[r.id] = await new Promise(ok => { const fr = new FileReader(); fr.onload = () => ok(fr.result); fr.readAsDataURL(b); });
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([JSON.stringify({records: Store.all(), blobs})], {type: 'application/json'}));
    a.download = `podorozhi-${new Date().toISOString().slice(0, 10)}.json`; a.click();
  };
  form.elements.backup.onchange = async e => {
    try {
      const {records, blobs} = JSON.parse(await e.target.files[0].text());
      for (const [id, url] of Object.entries(blobs)) await Store.putBlob(id, await (await fetch(url)).blob());
      await Store.merge(records); dlg.close(); render(); sync();
    } catch { alert('Це не схоже на файл резервної копії'); }
  };
  dlg.showModal();
}

document.addEventListener('click', e => {
  const t = e.target;
  if (t.closest('a, input, dialog, #map')) return;
  if (t.closest('#home')) { tripId = null; tab = 'day'; return render(); }
  if (t.closest('#syncBtn')) return settings();
  const result = t.closest('[data-geocode-index]');
  if (result) {
    const p = mapSearchResults[Number(result.dataset.geocodeIndex)];
    if (p && map) {
      const at = [+p.lat, +p.lon];
      if (searchMarker) map.removeLayer(searchMarker);
      searchMarker = L.circleMarker(at, {radius:9, color:'#fff', weight:3, fillColor:'#e05b43', fillOpacity:1})
        .addTo(map).bindPopup(esc(p.display_name)).openPopup();
      map.setView(at, 15);
      $('#map-search-results')?.replaceChildren();
    }
    return;
  }
  const el = t.closest('[data-tab], [data-new], [data-template], [data-uncheck], [data-id]');
  if (!el) return;
  if (el.dataset.tab) { tab = el.dataset.tab; render(); }
  else if (el.dataset.new) edit({type: el.dataset.new, trip: tripId});
  else if ('template' in el.dataset) addTemplate();
  else if ('uncheck' in el.dataset) Promise.all(Store.list('item', tripId).filter(r => r.done).map(r => Store.save({...r, done: false}))).then(render);
  else {
    const r = Store.get(el.dataset.id);
    if (r.type === 'trip' && !tripId) { tripId = r.id; render(); } else edit(r);
  }
});
view.addEventListener('submit', e => {
  if (e.target.id !== 'map-search') return;
  e.preventDefault();
  searchMapPlace(e.target.querySelector('input').value);
});
view.addEventListener('change', e => {
  const id = e.target.dataset.check;
  if (id) save({...Store.get(id), done: e.target.checked});
});

(async () => {
  await Store.open();
  let timer;
  Store.onChange = () => { clearTimeout(timer); timer = setTimeout(sync, 3000); };
  render(); sync();
  addEventListener('online', sync);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && sync());
  navigator.storage?.persist?.();
  navigator.serviceWorker?.register('sw.js');
})();
