'use strict';
const $ = s => document.querySelector(s);
let DS = null, ROWS = [], CHART = null, SINK = 0;

/* ---------- PRNG deterministik (mulberry32) ---------- */
const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };

/* ---------- Dataset ---------- */
// Built-in: ID naik dengan celah acak; follower ~ Pareto (ekor panjang, maks 1045 seperti ego-Facebook).
function genBuiltin(N, seed) {
  const r = rng(seed), recs = new Array(N); let id = 0;
  for (let i = 0; i < N; i++) { id += 1 + Math.floor(r() * 3); recs[i] = { id, fol: Math.min(1045, Math.floor(8 / Math.pow(1 - r(), 1 / 1.3))) }; }
  return recs;
}
// Upload: daftar sisi (txt/csv) -> derajat tiap simpul = follower; atau JSON.
function parseText(txt, name) {
  let edges = [], recs = null;
  if (name.endsWith('.json')) {
    const j = JSON.parse(txt); if (!Array.isArray(j) || !j.length) throw Error('JSON harus berupa array tidak kosong.');
    if (Array.isArray(j[0])) edges = j;
    else if (typeof j[0] === 'object') recs = j.map(o => ({ id: +(o.id ?? o.node ?? o.user), fol: +(o.followers ?? o.degree ?? o.fol ?? 0) }));
    else recs = j.map(x => ({ id: +x, fol: 0 }));
  } else {
    for (const line of txt.split(/\r?\n/)) {
      const s = line.trim(); if (!s || s[0] === '#') continue;
      const p = s.split(/[\s,;]+/).map(Number);
      if (p.length >= 2 && p.every(Number.isFinite)) edges.push(p);
    }
  }
  if (!recs) {
    const deg = new Map(), seen = new Set();
    for (const [u, v] of edges) {
      if (u === v) continue; const k = u < v ? u + '_' + v : v + '_' + u;
      if (seen.has(k)) continue; seen.add(k);
      deg.set(u, (deg.get(u) || 0) + 1); deg.set(v, (deg.get(v) || 0) + 1);
    }
    recs = [...deg].map(([id, fol]) => ({ id, fol }));
  }
  return recs;
}
function makeDS(recs, by, label) {
  const m = new Map(); recs.forEach(x => { if (Number.isFinite(x.id) && Number.isFinite(x.fol)) m.set(x.id, x); });
  const L = [...m.values()]; if (!L.length) throw Error('Tidak ada data valid.');
  const K = L.reduce((mx, x) => Math.max(mx, x.id), 0) + 1;
  L.forEach(x => { x.k = by === 'id' ? x.id : x.fol * K + x.id; }); // kunci komposit agar unik
  L.sort((p, q) => p.k - q.k);
  const keys = Float64Array.from(L, x => x.k); let ok = true;
  for (let i = 1; i < keys.length; i++) if (keys[i] <= keys[i - 1]) { ok = false; break; }
  return { recs: L, keys, by, label, ok };
}
async function loadData() {
  try {
    const by = $('#sortBy').value; let recs, label;
    if ($('#source').value === 'file') {
      const f = $('#file').files[0]; if (!f) throw Error('Pilih file terlebih dahulu.');
      recs = parseText(await f.text(), f.name.toLowerCase()); label = 'File: ' + f.name;
    } else { recs = genBuiltin(Math.max(10, +$('#nBuiltin').value | 0), +$('#seed').value); label = 'Built-in seeded (sintetis, skema SNAP)'; }
    DS = makeDS(recs, by, label);
    const k = DS.keys, fm = DS.recs.reduce((mx, x) => Math.max(mx, x.fol), 0);
    $('#dsInfo').className = 'note';
    $('#dsInfo').textContent = `${label} | ${k.length} akun | urut menurut ${by === 'id' ? 'ID' : 'follower'} | kunci ${k[0]}..${k[k.length - 1]} | follower maks ${fm} | terurut ketat: ${DS.ok ? 'ya' : 'TIDAK'}`;
  } catch (e) { DS = null; $('#dsInfo').className = 'note err'; $('#dsInfo').textContent = 'Gagal memuat dataset: ' + e.message; }
}

/* ---------- Binary Search ---------- */
// Versi lean (untuk pengukuran waktu): mengembalikan indeks atau -1.
function iterL(a, t, lo, hi) {
  while (lo <= hi) { const m = (lo + hi) >>> 1, v = a[m]; if (v === t) return m; if (v < t) lo = m + 1; else hi = m - 1; }
  return -1;
}
function recL(a, t, lo, hi) {
  if (lo > hi) return -1;
  const m = (lo + hi) >>> 1, v = a[m];
  if (v === t) return m;
  return v < t ? recL(a, t, m + 1, hi) : recL(a, t, lo, m - 1);
}
// Versi terinstrumentasi: indeks, found, steps (jumlah probe/perbandingan tengah), depth (frame rekursi, 0 untuk iteratif).
function iterS(a, t, n) {
  let lo = 0, hi = n - 1, s = 0;
  while (lo <= hi) { const m = (lo + hi) >>> 1; s++; if (a[m] === t) return { i: m, found: true, steps: s, depth: 0 }; if (a[m] < t) lo = m + 1; else hi = m - 1; }
  return { i: -1, found: false, steps: s, depth: 0 };
}
function recS(a, t, lo, hi, d = 1, st = { steps: 0, depth: 0 }) {
  st.depth = Math.max(st.depth, d);
  if (lo > hi) return { i: -1, found: false, steps: st.steps, depth: st.depth };
  const m = (lo + hi) >>> 1; st.steps++;
  if (a[m] === t) return { i: m, found: true, steps: st.steps, depth: st.depth };
  return a[m] < t ? recS(a, t, m + 1, hi, d + 1, st) : recS(a, t, lo, m - 1, d + 1, st);
}

/* ---------- Pengukuran ---------- */
function targets(a, n, sc) {
  if (sc === 'best') return [a[(n - 1) >>> 1]];          // elemen tengah: ketemu di probe pertama
  if (sc === 'worst') return [a[n - 1] + 1];             // kunci lebih besar dari maksimum: tidak ada, selalu ke kanan
  const r = rng(2026 + n), T = new Array(1000);          // average: 1000 kunci acak yang ada (seeded)
  for (let i = 0; i < T.length; i++) T[i] = a[Math.floor(r() * n)];
  return T;
}
function batch(fn, a, n, T, reps) {
  const L = T.length; let s = 0; const t0 = performance.now();
  for (let r = 0; r < reps; r++) s += fn(a, T[r % L], 0, n - 1);
  const dt = performance.now() - t0; SINK += s;
  return dt * 1e6 / reps; // ns per pencarian
}
const summ = arr => { const s = [...arr].sort((x, y) => x - y); return { mean: arr.reduce((p, q) => p + q, 0) / arr.length, med: s[s.length >> 1] }; };
function timerRes() { let min = Infinity; for (let i = 0; i < 200; i++) { const a = performance.now(); let b; while ((b = performance.now()) === a); min = Math.min(min, b - a); } return min; }
const tick = () => new Promise(r => setTimeout(r, 0));

async function run() {
  if (!DS) await loadData(); if (!DS) return;
  const alg = document.querySelector('input[name=alg]:checked').value;
  const scs = [...document.querySelectorAll('.sc:checked')].map(c => c.value);
  const N = DS.keys.length;
  const sizes = [...new Set($('#sizes').value.split(/[\s,;]+/).map(Number).filter(x => Number.isFinite(x) && x >= 1).map(x => Math.min(Math.floor(x), N)))].sort((p, q) => p - q);
  const reps = Math.max(100, +$('#reps').value | 0), trials = Math.max(3, +$('#trials').value | 0);
  if (!sizes.length || !scs.length) { $('#status').className = 'note err'; $('#status').textContent = 'Isi minimal satu ukuran input dan satu skenario.'; return; }
  $('#status').className = 'note'; $('#btnRun').disabled = true; ROWS = [];
  const algs = alg === 'both' ? ['iter', 'rec'] : [alg], fns = { iter: iterL, rec: recL }, a = DS.keys;
  const total = sizes.length * scs.length; let done = 0;
  for (const n of sizes) for (const sc of scs) {
    const T = targets(a, n, sc), tm = { iter: [], rec: [] };
    algs.forEach(k => batch(fns[k], a, n, T, Math.min(reps, 2000))); // warm-up (JIT)
    for (let t = 0; t < trials; t++) { // urutan algoritma bergantian tiap batch untuk mengurangi bias
      const order = t % 2 ? [...algs].reverse() : algs;
      for (const k of order) tm[k].push(batch(fns[k], a, n, T, reps));
    }
    let steps = 0, depth = 0;
    for (const t of T) { steps += iterS(a, t, n).steps; depth = Math.max(depth, recS(a, t, 0, n - 1).depth); }
    ROWS.push({ n, sc, it: tm.iter.length ? summ(tm.iter) : null, rc: tm.rec.length ? summ(tm.rec) : null, steps: steps / T.length, ref: Math.floor(Math.log2(n)) + 1, depth });
    $('#status').textContent = `Mengukur... ${++done}/${total} (n=${n}, ${sc})`; await tick();
  }
  $('#status').textContent = `Selesai: ${ROWS.length} baris. ${reps} pencarian/batch x ${trials} batch; nilai = rata-rata antar batch.`;
  $('#btnRun').disabled = false; renderTable(); draw();
}

/* ---------- Tabel, CSV, grafik ---------- */
const f1 = x => x == null ? '-' : x.toFixed(1);
function renderTable() {
  $('#tbl tbody').innerHTML = ROWS.map(r => `<tr><td>${r.n}</td><td>${r.sc}</td><td>${f1(r.it?.mean)}</td><td>${f1(r.rc?.mean)}</td><td>${r.it && r.rc ? (r.rc.mean / r.it.mean).toFixed(2) : '-'}</td><td>${r.steps.toFixed(2)}</td><td>${r.ref}</td><td>${r.depth}</td></tr>`).join('');
}
function csv() {
  const h = 'n,skenario,iter_mean_ns,iter_median_ns,rec_mean_ns,rec_median_ns,rasio_rec_iter,langkah_rata2,floor_log2n_plus1,depth_rekursi_maks';
  return [h, ...ROWS.map(r => [r.n, r.sc, r.it?.mean.toFixed(2) ?? '', r.it?.med.toFixed(2) ?? '', r.rc?.mean.toFixed(2) ?? '', r.rc?.med.toFixed(2) ?? '', r.it && r.rc ? (r.rc.mean / r.it.mean).toFixed(3) : '', r.steps.toFixed(3), r.ref, r.depth].join(','))].join('\n');
}
function draw() {
  if (!ROWS.length) return;
  if (typeof Chart === 'undefined') { $('#status').className = 'note err'; $('#status').textContent = 'Chart.js gagal dimuat (cek koneksi internet / CDN).'; return; }
  const col = { best: '#1a7f37', average: '#0b6e8a', worst: '#b42318' }, ds = [];
  for (const sc of [...new Set(ROWS.map(r => r.sc))]) for (const k of ['iter', 'rec']) {
    const data = ROWS.filter(r => r.sc === sc && r[k === 'iter' ? 'it' : 'rc']).map(r => ({ x: r.n, y: r[k === 'iter' ? 'it' : 'rc'].mean }));
    if (data.length) ds.push({ label: `${k === 'iter' ? 'Iteratif' : 'Rekursif'} (${sc})`, data, borderColor: col[sc], backgroundColor: col[sc], borderDash: k === 'rec' ? [6, 4] : [], tension: .2, pointRadius: 3 });
  }
  CHART?.destroy();
  CHART = new Chart($('#chart'), { type: 'line', data: { datasets: ds }, options: { responsive: true, maintainAspectRatio: false, scales: { x: { type: 'logarithmic', title: { display: true, text: 'Ukuran input n (skala log)' } }, y: { type: $('#logY').checked ? 'logarithmic' : 'linear', title: { display: true, text: 'Waktu rata-rata per pencarian (ns)' } } } } });
}

/* ---------- Uji satu pencarian ---------- */
function demo() {
  if (!DS) { $('#demoOut').textContent = 'Muat dataset terlebih dahulu.'; return; }
  const a = DS.keys, n = a.length, k = +$('#dKey').value;
  if (!Number.isFinite(k) || $('#dKey').value === '') { $('#demoOut').textContent = 'Isi kunci atau pilih kunci acak.'; return; }
  const I = iterS(a, k, n), R = recS(a, k, 0, n - 1);
  const rec = i => i < 0 ? '-' : `akun ID ${DS.recs[i].id}, follower ${DS.recs[i].fol}`;
  $('#demoOut').innerHTML = [['Iteratif', I], ['Rekursif', R]].map(([nm, r]) => `<div><b>${nm}</b>: ditemukan=${r.found}, indeks=${r.i}, langkah=${r.steps}, kedalaman rekursi=${r.depth} (${rec(r.i)})</div>`).join('');
}

/* ---------- Event ---------- */
$('#btnLoad').onclick = loadData; $('#btnRun').onclick = run; $('#btnDemo').onclick = demo;
$('#btnRand').onclick = () => { if (DS) { $('#dKey').value = DS.keys[Math.floor(Math.random() * DS.keys.length)]; demo(); } };
$('#btnMiss').onclick = () => { if (DS) { $('#dKey').value = DS.keys[DS.keys.length - 1] + 1; demo(); } };
$('#logY').onchange = draw;
$('#btnCsv').onclick = () => {
  if (!ROWS.length) return;
  const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob([csv()], { type: 'text/csv' }));
  l.download = 'running_time_binary_search.csv'; l.click(); URL.revokeObjectURL(l.href);
};
$('#timerNote').textContent = `Catatan akurasi: resolusi performance.now() di browser ini sekitar ${(timerRes() * 1000).toFixed(1)} µs (browser dapat membulatkan timer demi keamanan). Karena itu setiap titik diukur dari ribuan pencarian per batch, bukan satu pencarian. Hasil dipengaruhi JIT, cache CPU, dan beban sistem, jadi tutup tab/aplikasi lain saat menguji.`;
loadData();
