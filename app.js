'use strict';
const $ = s => document.querySelector(s), $$ = s => [...document.querySelectorAll(s)];
const N = SNAP_ADJ.length, MAXSYN = 10000000;
let SINK = 0, ROWS = [], CHART = null, CANCEL = false;

/* ---------- Data SNAP: ID terurut & jumlah teman terurut ---------- */
const IDS = Int32Array.from({ length: N }, (_, i) => i);
const DEGC = Int32Array.from(SNAP_ADJ, a => a.length);
const ORDER = [...Array(N).keys()].sort((x, y) => DEGC[x] - DEGC[y] || x - y); // urut jumlah teman, tie-break ID
const DEGSORT = Int32Array.from(ORDER, i => DEGC[i]);

const rng = seed => { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
const mkSynth = n => { const r = rng(42), a = new Int32Array(n); let x = 0; for (let i = 0; i < n; i++) { x += 1 + (r() * 3 | 0); a[i] = x; } return a; };

/* ---------- Binary search: versi cepat (untuk diukur) ---------- */
function iterL(a, t, lo, hi) { while (lo <= hi) { const m = (lo + hi) >>> 1, v = a[m]; if (v === t) return m; if (v < t) lo = m + 1; else hi = m - 1; } return -1; }
function recL(a, t, lo, hi) { if (lo > hi) return -1; const m = (lo + hi) >>> 1, v = a[m]; if (v === t) return m; return v < t ? recL(a, t, m + 1, hi) : recL(a, t, lo, m - 1); }

/* ---------- Versi terinstrumentasi: langkah, kedalaman, jejak (untuk demo & tabel) ---------- */
function iterS(a, t, tr) {
  let lo = 0, hi = a.length - 1, s = 0;
  while (lo <= hi) {
    const m = (lo + hi) >>> 1, v = a[m]; s++;
    if (v === t) { tr && tr.push({ lo, mid: m, hi, v, act: 'ketemu!' }); return { i: m, steps: s, depth: 0 }; }
    tr && tr.push({ lo, mid: m, hi, v, act: v < t ? `${v} < ${t} → buang kiri, geser ke kanan` : `${v} > ${t} → buang kanan, geser ke kiri` });
    if (v < t) lo = m + 1; else hi = m - 1;
  }
  tr && tr.push({ lo, hi, end: 1, act: 'low > high → tidak ditemukan' });
  return { i: -1, steps: s, depth: 0 };
}
function recS(a, t, lo, hi, d, st, tr) {
  st.depth = Math.max(st.depth, d);
  if (lo > hi) { tr && tr.push({ lo, hi, end: 1, act: 'low > high → tidak ditemukan' }); return -1; }
  const m = (lo + hi) >>> 1, v = a[m]; st.steps++;
  if (v === t) { tr && tr.push({ lo, mid: m, hi, v, act: 'ketemu!' }); return m; }
  tr && tr.push({ lo, mid: m, hi, v, act: v < t ? `${v} < ${t} → panggil ulang ke kanan` : `${v} > ${t} → panggil ulang ke kiri` });
  return v < t ? recS(a, t, m + 1, hi, d + 1, st, tr) : recS(a, t, lo, m - 1, d + 1, st, tr);
}
const recW = (a, t) => { const st = { steps: 0, depth: 0 }; st.i = recS(a, t, 0, a.length - 1, 1, st); return st; };

/* ---------- Demo ---------- */
let TR = [], VI = 0, VT = null, VN = 0;
function target(c) { return c === 'id' ? { a: IDS, id: i => i, nm: 'ID' } : { a: DEGSORT, id: i => ORDER[i], nm: 'jumlah teman' }; }
function card(nm, cls, r, extra) {
  return `<div class="res ${cls}"><h3>${nm} <span class="badge ${r.i < 0 ? 'no' : ''}">${r.i < 0 ? 'Tidak ditemukan' : 'Ditemukan'}</span></h3><dl><dt>Indeks</dt><dd>${r.i}</dd><dt>Langkah (perbandingan)</dt><dd>${r.steps}</dd><dt>Kedalaman rekursi</dt><dd>${cls ? r.depth + ' frame' : '– (loop, memori O(1))'}</dd></dl></div>`;
}
function demo(a, t, info) {
  const tr = [], I = iterS(a, t, tr), R = recW(a, t);
  $('#dres').innerHTML = card('Iteratif', '', I) + card('Rekursif', 'r', R);
  $('#dmsg').innerHTML = info(I) ? `<div class="msg" style="background:var(--ok);color:var(--okt)">${info(I)}</div>` : '';
  TR = tr; VI = 0; VN = a.length; $('#vizbox').hidden = false; stopPlay(); viz();
}
function viz() {
  const s = TR[VI], n = VN;
  $('#vwin').style.left = s.lo / n * 100 + '%'; $('#vwin').style.width = Math.max(0, s.hi - s.lo + 1) / n * 100 + '%';
  $('#vmid').style.left = s.mid != null ? s.mid / n * 100 + '%' : '-10px';
  $('#vinfo').innerHTML = `<b>Langkah ${Math.min(VI + 1, TR.filter(x => !x.end).length)} dari ${TR.filter(x => !x.end).length}</b>: low=${s.lo}, ${s.mid != null ? `mid=${s.mid}, high=${s.hi}, nilai[mid]=${s.v}` : `high=${s.hi}`} → ${s.act}`;
  $('#vstack').innerHTML = '<b>Tumpukan pemanggilan (rekursif):</b> ' + TR.slice(0, VI + 1).map(x => `<code>bs(${x.lo},${x.hi})</code>`).join(' → ');
}
const stopPlay = () => { clearInterval(VT); VT = null; $('#vplay').textContent = '▶ Putar'; };
$('#vn').onclick = () => { if (VI < TR.length - 1) { VI++; viz(); } };
$('#vp').onclick = () => { if (VI > 0) { VI--; viz(); } };
$('#v0').onclick = () => { stopPlay(); VI = 0; viz(); };
$('#vplay').onclick = () => {
  if (VT) return stopPlay(); if (VI >= TR.length - 1) VI = 0; $('#vplay').textContent = '⏸ Jeda';
  VT = setInterval(() => { if (VI >= TR.length - 1) return stopPlay(); VI++; viz(); }, 850);
};
function setMsg(t) { $('#dmsg').innerHTML = `<div class="msg err">${t}</div>`; $('#dres').innerHTML = ''; $('#vizbox').hidden = true; }
function findAccount() {
  const { a, id, nm } = target($('#crit').value), q = $('#dq').value;
  if (q === '' || !Number.isInteger(+q)) return setMsg('Isi bilangan bulat yang dicari.');
  demo(a, +q, I => {
    if (I.i < 0) return '';
    let l = I.i, r = I.i; while (l > 0 && a[l - 1] === +q) l--; while (r < a.length - 1 && a[r + 1] === +q) r++;
    return `Akun ID ${id(I.i)} memiliki ${nm} = ${q}.` + (r > l ? ` Ada ${r - l + 1} akun dengan nilai yang sama; binary search mengembalikan salah satunya.` : '');
  });
}
function randomKey(has) {
  const { a } = target($('#crit').value);
  if (has) return a[Math.floor(Math.random() * a.length)];
  const set = new Set(a), miss = []; for (let v = 0; v <= a[a.length - 1] + 1; v++) if (!set.has(v)) miss.push(v);
  return miss[Math.floor(Math.random() * miss.length)];
}
$('#bFind').onclick = findAccount;
$('#bYes').onclick = () => { $('#dq').value = randomKey(true); findAccount(); };
$('#bNo').onclick = () => { $('#dq').value = randomKey(false); findAccount(); };
$('#crit').onchange = () => { $('#dq').value = ''; };
$('#bFr').onclick = () => {
  const A = $('#fa').value, B = $('#fb').value, ok = x => x !== '' && Number.isInteger(+x) && +x >= 0 && +x < N;
  if (!ok(A) || !ok(B)) return setMsg(`ID harus bilangan bulat 0–${N - 1}.`);
  const list = SNAP_ADJ[+A];
  demo(list, +B, I => I.i >= 0 ? `Berteman: ID ${B} ada di daftar teman ID ${A} (ID ${A} punya ${list.length} teman).` : `Tidak berteman: ID ${B} tidak ada di daftar ${list.length} teman milik ID ${A}.`);
};
const tab = (on, off, pOn, pOff) => { $(on).classList.add('on'); $(off).classList.remove('on'); $(pOn).hidden = false; $(pOff).hidden = true; $('#dmsg').innerHTML = ''; $('#dres').innerHTML = ''; $('#vizbox').hidden = true; stopPlay(); };
$('#tAkun').onclick = () => tab('#tAkun', '#tTeman', '#pAkun', '#pTeman');
$('#tTeman').onclick = () => tab('#tTeman', '#tAkun', '#pTeman', '#pAkun');

/* ---------- Pengukuran ---------- */
function targets(a, n, sc) {
  const T = new Int32Array(1024);
  if (sc === 'best') T.fill(a[(n - 1) >>> 1]);          // elemen tengah: ketemu di probe pertama
  else if (sc === 'worst') T.fill(a[n - 1] + 1);        // lebih besar dari maksimum: tidak ada
  else { const r = rng(2026 + n); for (let i = 0; i < 1024; i++) T[i] = a[Math.floor(r() * n)]; } // acak, selalu ada
  return T;
}
function bI(a, n, T, reps) { let s = 0; const t0 = performance.now(); for (let r = 0; r < reps; r++) s += iterL(a, T[r & 1023], 0, n - 1); const d = performance.now() - t0; SINK += s; return d; }
function bR(a, n, T, reps) { let s = 0; const t0 = performance.now(); for (let r = 0; r < reps; r++) s += recL(a, T[r & 1023], 0, n - 1); const d = performance.now() - t0; SINK += s; return d; }
// Naikkan jumlah pencarian per batch sampai satu batch >= 30 ms, agar resolusi timer browser tidak mengganggu.
function calibrate(f, a, n, T) { let reps = 2048; while (f(a, n, T, reps) < 30 && reps < 2e9) reps *= 2; return reps; }
const stat = arr => { const s = [...arr].sort((x, y) => x - y); return { med: s[s.length >> 1], min: s[0], max: s[s.length - 1] }; };
const tick = () => new Promise(r => setTimeout(r, 0));

function parseSizes(src) {
  const lim = src === 'snap' ? N : MAXSYN, out = [];
  for (const tok of $('#sizes').value.split(/[\s,;]+/).filter(Boolean)) {
    const x = Number(tok.replace(/\./g, ''));
    if (!Number.isInteger(x) || x < 1) throw Error(`Ukuran "${tok}" tidak valid. Gunakan bilangan bulat positif.`);
    if (x > lim) throw Error(`n = ${x.toLocaleString('id-ID')} melebihi batas sumber data (${lim.toLocaleString('id-ID')}). ${src === 'snap' ? 'Pilih "Data generate" untuk n lebih besar.' : ''}`);
    out.push(x);
  }
  if (!out.length) throw Error('Isi minimal satu ukuran input n.');
  return [...new Set(out)].sort((p, q) => p - q);
}
async function run() {
  $('#err').innerHTML = '';
  let sizes; const src = $('#src').value;
  try { sizes = parseSizes(src); } catch (e) { $('#err').innerHTML = `<div class="msg err">${e.message}</div>`; return; }
  const alg = document.querySelector('input[name=alg]:checked').value, algs = alg === 'both' ? ['iter', 'rec'] : [alg];
  const scs = $('#sc').value === 'all' ? ['best', 'average', 'worst'] : [$('#sc').value];
  const trials = Math.min(15, Math.max(3, +$('#trials').value | 0)), maxN = sizes[sizes.length - 1];
  const a = src === 'snap' ? DEGSORT : mkSynth(maxN), F = { iter: bI, rec: bR };
  CANCEL = false; ROWS = []; CFG = { src, trials, alg }; $('#bRun').disabled = true; $('#bStop').disabled = false; $('#prog').hidden = false; $('#prog').max = sizes.length * scs.length; $('#prog').value = 0;
  $('#stat').textContent = 'Pemanasan mesin JavaScript...'; await tick();
  { const n = Math.min(maxN, 100000), T = targets(a, n, 'average'); for (let i = 0; i < 3; i++) { bI(a, n, T, 200000); bR(a, n, T, 200000); } }
  let done = 0;
  outer: for (const n of sizes) for (const sc of scs) {
    if (CANCEL) break outer;
    $('#stat').textContent = `Mengukur n = ${n.toLocaleString('id-ID')} (${sc}) – ${done + 1}/${sizes.length * scs.length}`; await tick();
    const T = targets(a, n, sc), reps = {}, tm = { iter: [], rec: [] };
    for (const k of algs) reps[k] = calibrate(F[k], a, n, T);
    for (let t = 0; t < trials; t++) for (const k of (t % 2 ? [...algs].reverse() : algs)) tm[k].push(F[k](a, n, T, reps[k]) * 1e6 / reps[k]); // ns/pencarian, urutan bergantian
    let st = 0, dp = 0; for (let i = 0; i < 1024; i++) { st += iterS(a.subarray(0, n), T[i]).steps; dp = Math.max(dp, recW(a.subarray(0, n), T[i]).depth); }
    ROWS.push({ n, sc, it: tm.iter.length ? stat(tm.iter) : null, rc: tm.rec.length ? stat(tm.rec) : null, steps: st / 1024, ref: Math.floor(Math.log2(n)) + 1, depth: dp });
    $('#prog').value = ++done; await tick();
  }
  $('#bRun').disabled = false; $('#bStop').disabled = true; $('#prog').hidden = true;
  $('#stat').textContent = CANCEL ? `Dibatalkan. ${ROWS.length} baris selesai.` : `Selesai: ${ROWS.length} baris, tiap titik = median ${trials} batch.`;
  if (ROWS.length) { render(); $('#hasil').scrollIntoView({ behavior: 'smooth' }); }
}
$('#bRun').onclick = run; $('#bStop').onclick = () => { CANCEL = true; };
$('#pc').onclick = () => { $('#sizes').value = '1000,10000,100000,1000000'; };
$('#pl').onclick = () => { $('#sizes').value = '1000,10000,100000,1000000,5000000,10000000'; };
$('#src').onchange = () => { if ($('#src').value === 'snap') $('#sizes').value = '100,500,1000,2000,4039'; else $('#pc').click(); };

/* ---------- Hasil: semua teks perbandingan dihitung dari ROWS ---------- */
let CFG = {};
const SCN = { best: 'Terbaik', average: 'Rata-rata', worst: 'Terburuk' };
const MIN_REL = 0.05; // selisih median < 5% dianggap kecil
const nf = (x, d = 2) => x.toLocaleString('id-ID', { minimumFractionDigits: d, maximumFractionDigits: d });
const f1 = x => x == null ? '-' : x < 100 ? x.toFixed(1) : x.toFixed(0);
const cell = o => o ? `<td title="min–maks: ${f1(o.min)}–${f1(o.max)}">${f1(o.med)}</td>` : '<td>-</td>';
const VT_ = { iter: 'Iteratif lebih cepat', rec: 'Rekursif lebih cepat', sama: 'Tidak berbeda bermakna' };
// Bermakna hanya bila rentang min–maks tidak tumpang tindih DAN selisih median >= 5%.
function verdict(r) {
  if (!r.it || !r.rc) return null;
  const sep = r.it.max < r.rc.min ? 'iter' : r.rc.max < r.it.min ? 'rec' : 'sama';
  if (sep === 'sama') return 'sama';
  return Math.abs(r.rc.med - r.it.med) / Math.min(r.it.med, r.rc.med) < MIN_REL ? 'sama' : sep;
}
function summarize(rows) {
  const b = rows.filter(r => r.it && r.rc); if (!b.length) return null;
  const cnt = { iter: 0, rec: 0, sama: 0 }; b.forEach(r => cnt[verdict(r)]++);
  const ratios = b.map(r => r.rc.med / r.it.med);
  const gm = Math.exp(ratios.reduce((s, x) => s + Math.log(x), 0) / b.length);
  const diff = b.reduce((s, r) => s + (r.rc.med - r.it.med), 0) / b.length;
  const head = Math.abs(gm - 1) < MIN_REL ? 'sama' : cnt.iter >= b.length * .75 ? 'iter' : cnt.rec >= b.length * .75 ? 'rec' : 'sama';
  return { n: b.length, cnt, gm, diff, head, lo: Math.min(...ratios), hi: Math.max(...ratios) };
}
const sgn = x => (x > 0 ? '+' : x < 0 ? '−' : '') + nf(Math.abs(x), 1);
function render() {
  $('#empty').hidden = true; $('#out').hidden = false; $('#bCsv').disabled = false;
  $('#tbl tbody').innerHTML = ROWS.map(r => {
    const v = verdict(r);
    return `<tr>
    <td>${r.n.toLocaleString('id-ID')}</td>
    <td>${SCN[r.sc]}</td>
    ${cell(r.it)}
    ${cell(r.rc)}
    <td>${r.it && r.rc ? sgn(r.rc.med - r.it.med) : '-'}</td>
    <td>${r.it && r.rc ? nf(r.rc.med / r.it.med) + '×' : '-'}</td>
    <td>${nf(r.steps, 1)}</td>
    <td>${r.depth}</td>
    <td>${v ? `<span class="badge ${v}">${VT_[v]}</span>` : '-'}</td>
  </tr>`;
  }).join('');

  const keep = $('#chSc').value;
  $('#chSc').innerHTML = [...new Set(ROWS.map(r => r.sc))].map(s => `<option value="${s}">${SCN[s]}</option>`).join('');
  const has = v => [...$('#chSc').options].some(o => o.value === v);
  $('#chSc').value = keep && has(keep) ? keep : has('average') ? 'average' : $('#chSc').value;
  draw(); conclude();
}
function draw() {
  const sc = $('#chSc').value, rs = ROWS.filter(r => r.sc === sc), ds = [], S = summarize(rs);
  if (rs.some(r => r.it)) ds.push({
    label: 'Iteratif',
    data: rs.map(r => ({ x: r.n, y: r.it.med })),
    borderColor: '#5C4CC0',
    backgroundColor: '#5C4CC0',
    pointRadius: 5,
    borderWidth: 3,
    tension: 0
  });
  if (rs.some(r => r.rc)) ds.push({
    label: 'Rekursif',
    data: rs.map(r => ({ x: r.n, y: r.rc.med })),
    borderColor: '#FF9452',
    backgroundColor: '#FF9452',
    borderDash: [7, 4],
    pointRadius: 5,
    borderWidth: 3,
    tension: 0
  });
  CHART?.destroy();
  CHART = new Chart($('#ch'), { type: 'line', data: { datasets: ds }, options: { responsive: true, maintainAspectRatio: false, interaction: { mode: 'nearest', intersect: false }, plugins: { legend: { position: 'top', align: 'end', labels: { usePointStyle: true } } }, scales: { x: { type: 'logarithmic', title: { display: true, text: 'Ukuran input n (skala log)' }, grid: { color: '#ECE9F6' } }, y: { beginAtZero: true, title: { display: true, text: 'Waktu per pencarian (ns, median)' }, grid: { color: '#ECE9F6' } } } } });
  const V = $('#vd');
  if (!S) { V.innerHTML = `<div><small>Perbandingan</small><div class="big">Belum bisa dibandingkan</div><small>Pilih “Keduanya” pada algoritma untuk membandingkan.</small></div>`; return; }
  const head = { iter: 'Iteratif lebih cepat', rec: 'Rekursif lebih cepat', sama: 'Tidak berbeda bermakna' }[S.head];
  V.innerHTML = `<div><small>Skenario ${SCN[sc]} · ${S.n} titik</small><div class="big">${head}</div><small>Iteratif menang bermakna ${S.cnt.iter}×, rekursif ${S.cnt.rec}×, tidak berbeda ${S.cnt.sama}×</small></div>
  <div class="fig"><div><small>Selisih rata-rata (rek − iter)</small><b>${sgn(S.diff)} ns</b></div><div><small>Rasio rata-rata rek/iter</small><b>${nf(S.gm)}×</b></div></div>`;
}
$('#chSc').onchange = draw;

/* ---------- Kesimpulan: ditulis ulang dari ROWS setiap kali pengujian selesai ---------- */
function conclude() {
  const ns = ROWS.map(r => r.n), nmin = Math.min(...ns), nmax = Math.max(...ns), L = x => x.toLocaleString('id-ID');
  const srcT = CFG.src === 'snap' ? 'data SNAP asli' : 'data generate terurut';
  const mx = Math.max(...ROWS.map(r => r.steps)), ref = Math.max(...ROWS.map(r => r.ref)), dp = Math.max(...ROWS.map(r => r.depth));
  const within = ROWS.every(r => r.steps <= r.ref + 1e-9);
  const P = [`<p><b>Cakupan.</b> ${ROWS.length} titik pengukuran, n = ${L(nmin)}${nmax > nmin ? '–' + L(nmax) : ''}, memakai ${srcT}; tiap titik adalah median dari ${CFG.trials} batch.</p>`];
  P.push(`<p><b>Langkah.</b> Rata-rata perbandingan terbesar yang terukur ${nf(mx, 1)} langkah; ${within ? `tidak ada titik yang melewati batas teori ⌊log₂ n⌋+1 (maksimum ${ref}), jadi pertumbuhan langkah sesuai Θ(log n)` : 'ada titik yang melewati batas ⌊log₂ n⌋+1, perlu dicek ulang'}. Kedalaman rekursi terukur maksimum ${dp} frame, sedangkan versi iteratif hanya memakai loop.</p>`);
  const all = summarize(ROWS), scs = [...new Set(ROWS.map(r => r.sc))];
  let rec;
  if (!all) { P.push('<p><b>Kecepatan.</b> Hanya satu algoritma yang diukur, sehingga belum ada dasar untuk menyimpulkan mana yang lebih cepat. Jalankan lagi dengan pilihan “Keduanya”.</p>'); rec = ''; }
  else {
    const li = scs.map(sc => { const S = summarize(ROWS.filter(r => r.sc === sc)); return `<li>${SCN[sc]}: <b>${{ iter: 'iteratif lebih cepat', rec: 'rekursif lebih cepat', sama: 'tidak berbeda bermakna' }[S.head]}</b>, rasio rek/iter ${nf(S.gm)}× (rentang ${nf(S.lo)}–${nf(S.hi)}×), selisih rata-rata ${sgn(S.diff)} ns per pencarian.</li>`; }).join('');
    P.push(`<p><b>Kecepatan.</b> Hasil per skenario:</p><ul>${li}</ul>`);
    const heads = scs.map(sc => ({ sc, h: summarize(ROWS.filter(r => r.sc === sc)).head })), kinds = [...new Set(heads.map(x => x.h))];
    const names = k => heads.filter(x => x.h === k).map(x => SCN[x.sc]).join(', ');
    const W = { iter: 'iteratif lebih cepat', rec: 'rekursif lebih cepat', sama: 'tidak berbeda bermakna' };
    if (kinds.length === 1) rec = { iter: 'Pada semua skenario yang diukur, iteratif terbukti lebih cepat, dan secara teori juga memakai memori Θ(1), sehingga iteratif adalah pilihan yang lebih aman.', rec: 'Pada semua skenario yang diukur, rekursif terukur lebih cepat. Tetap perhatikan bahwa rekursif memakai tumpukan Θ(log n), dan hasil bisa berubah di mesin atau browser lain.', sama: 'Pada semua skenario yang diukur, kecepatan kedua versi tidak berbeda bermakna, jadi perbedaan praktisnya kecil. Pemilihan bisa didasarkan pada memori (iteratif Θ(1) vs rekursif Θ(log n); ini fakta teori, bukan hasil ukur) dan keterbacaan kode.' }[kinds[0]];
    else rec = `Tidak ada pemenang tunggal; hasilnya bergantung skenario: ${kinds.map(k => `${W[k]} pada ${names(k)}`).join('; ')}. Skenario Terbaik hanya butuh satu pembandingan sehingga lebih mencerminkan biaya awal pemanggilan daripada proses pencarian, jadi skenario Rata-rata dan Terburuk lebih mewakili pencarian sebenarnya.`;
    P.push(`<p><b>Kesimpulan.</b> ${rec}</p>`);
  }
  const lim = [`angka hanya berlaku untuk browser, perangkat, dan beban sistem saat pengujian ini (resolusi timer dan JIT memengaruhi hasil)`, `selisih di bawah 5% atau dengan rentang min–maks yang tumpang tindih tidak dianggap bermakna`];
  if (CFG.src === 'snap') lim.push('sumber SNAP memakai awalan array terurut jumlah teman dengan banyak nilai kembar, jadi bukan sebaran data yang seragam');
  if (nmax < 100000) lim.push(`n terbesar hanya ${L(nmax)}; selisih pada n yang lebih besar belum teruji`);
  P.push(`<p><b>Keterbatasan.</b> ${lim.join('; ')}. Binary search juga mensyaratkan data terurut.</p>`);
  $('#live').innerHTML = P.join('');
}
$('#live').innerHTML = '<p>Belum ada pengukuran. Jalankan pengujian di bagian Uji Kecepatan; kesimpulan ditulis otomatis dari hasilnya.</p>';

/* ---------- Unduh CSV ---------- */
$('#bCsv').onclick = () => {
  if (!ROWS.length) return;
  const g = o => o ? [o.med, o.min, o.max].map(x => x.toFixed(2)).join(',') : ',,';
  const head = 'n,skenario,iter_median_ns,iter_min_ns,iter_max_ns,rec_median_ns,rec_min_ns,rec_max_ns,selisih_rek_minus_iter_ns,rasio_rek_per_iter,langkah_rata2,floor_log2n_plus1,kedalaman_rekursi_frame,keterangan';
  const body = ROWS.map(r => { const both = r.it && r.rc, v = verdict(r); return [r.n, r.sc, g(r.it), g(r.rc), both ? (r.rc.med - r.it.med).toFixed(2) : '', both ? (r.rc.med / r.it.med).toFixed(3) : '', r.steps.toFixed(3), r.ref, r.depth, v ? VT_[v] : ''].join(','); });
  const l = document.createElement('a'); l.href = URL.createObjectURL(new Blob(['\ufeff' + [head, ...body].join('\r\n')], { type: 'text/csv;charset=utf-8' }));
  l.download = 'running_time_binary_search.csv'; document.body.appendChild(l); l.click(); l.remove(); setTimeout(() => URL.revokeObjectURL(l.href), 1000);
};
$$('[data-a]').forEach(b => b.onclick = () => { $$('[data-a]').forEach(x => x.classList.toggle('on', x === b));['a1', 'a2', 'a3'].forEach(id => $('#' + id).hidden = id !== b.dataset.a); });

/* ---------- Init ---------- */
(() => { let m = 1e9; for (let i = 0; i < 100; i++) { const t0 = performance.now(); let t1; while ((t1 = performance.now()) === t0); m = Math.min(m, t1 - t0); } $('#tnote').textContent = `Resolusi timer browser ini ±${(m * 1000).toFixed(0)} µs, jadi satu batch dibuat ≥ 30 ms sebelum diukur. Tutup tab lain agar hasil lebih stabil.`; })();
$('#sA').textContent = N.toLocaleString('id-ID'); $('#sE').textContent = (SNAP_ADJ.reduce((s, a) => s + a.length, 0) / 2).toLocaleString('id-ID'); $('#sS').textContent = Math.floor(Math.log2(N)) + 1;
const secs = ['beranda', 'demo', 'uji', 'hasil', 'analisis'].map(id => document.getElementById(id));
secs.forEach(s => new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) $$('.links a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === '#' + s.id)); }), { rootMargin: '-40% 0px -55% 0px' }).observe(s));
findAccount();
