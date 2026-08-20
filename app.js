'use strict';

// --- Configuration par défaut (surchargée par les réglages sauvegardés) ---
var DEFAULTS = {
  totalKm: 50000,
  months: 49,
  start: '2026-04-01',
  rate: 0.13,
  tolerance: 2000
};
var STORAGE_KEY = 'kmleasing.settings.v1';
var REALKM_KEY = 'kmleasing.realkm.v1';
var HISTORY_KEY = 'kmleasing.history.v1';

var MS_DAY = 86400000;
var DAYS_PER_MONTH = 365.25 / 12;
// Écart en deçà duquel on considère qu'on est pile sur l'objectif.
var SEUIL_ECART = 50;
// La jauge place le repère « objectif » à 70 % de sa largeur : le remplissage
// est donc proportionnel au rapport compteur / objectif, pas au contrat entier.
var REPERE_OBJECTIF = 70;

var nf = new Intl.NumberFormat('fr-FR');
var cf = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
var df = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' });
var jf = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long' });
var mf = new Intl.DateTimeFormat('fr-FR', { month: 'short', year: '2-digit' });

function $(id) { return document.getElementById(id); }

// --- Persistance ---
function loadSettings() {
  try {
    var raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      var stored = JSON.parse(raw);
      // Migration : ancienne durée en années -> mois.
      if (stored.years != null && stored.months == null) stored.months = Math.round(stored.years * 12);
      return Object.assign({}, DEFAULTS, stored);
    }
  } catch (e) {}
  return Object.assign({}, DEFAULTS);
}
function saveSettings(s) {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify(s)); } catch (e) {}
}
function loadRealKm() {
  try { return localStorage.getItem(REALKM_KEY) || ''; } catch (e) { return ''; }
}
function saveRealKm(v) {
  try { localStorage.setItem(REALKM_KEY, v); } catch (e) {}
}

var settings = loadSettings();

// --- Calcul du contrat ---
function computeContract() {
  var start = new Date(settings.start + 'T00:00:00');
  var end = new Date(start.getTime());
  end.setMonth(end.getMonth() + Math.round(settings.months));

  var now = new Date();
  var totalDays = Math.max(1, Math.round((end - start) / MS_DAY));
  var elapsedDays = Math.round((now - start) / MS_DAY);
  var clampedElapsed = Math.max(0, Math.min(elapsedDays, totalDays));
  var frac = clampedElapsed / totalDays;

  return {
    start: start,
    end: end,
    now: now,
    totalDays: totalDays,
    elapsedDays: elapsedDays,
    clampedElapsed: clampedElapsed,
    frac: frac,
    theoKm: settings.totalKm * frac,
    targetPerMonth: settings.totalKm / (totalDays / DAYS_PER_MONTH)
  };
}

// Kilométrage saisi, ou NaN si le champ est vide / invalide.
function compteurSaisi() {
  var v = parseFloat($('realkm').value);
  return (isNaN(v) || v < 0) ? NaN : v;
}

function km(v) { return nf.format(Math.round(v)) + ' km'; }
function signe(v) {
  var r = Math.round(v);
  return (r > 0 ? '+' : r < 0 ? '−' : '') + nf.format(Math.abs(r));
}

// ---------------------------------------------------------------------------
// 1 · Verdict
// ---------------------------------------------------------------------------

function renderVerdict(c) {
  var bloc = $('verdict');
  var real = compteurSaisi();
  var gauge = $('gauge');

  bloc.classList.remove('is-over', 'is-under');

  if (c.elapsedDays < 0) {
    $('v-date').textContent = 'Le contrat démarre le ' + df.format(c.start);
    $('v-title').textContent = 'Pas encore commencé';
    $('v-value').textContent = '0 km';
    gauge.style.display = 'none';
    return;
  }

  $('v-date').textContent = c.elapsedDays >= c.totalDays
    ? 'Contrat arrivé à échéance'
    : jf.format(c.now) + ' · jour ' + nf.format(c.clampedElapsed) + ' sur ' + nf.format(c.totalDays);

  if (isNaN(real)) {
    $('v-title').textContent = 'Objectif aujourd’hui';
    $('v-value').textContent = km(c.theoKm);
    gauge.style.display = 'none';
    return;
  }

  var diff = real - c.theoKm;
  if (diff > SEUIL_ECART) {
    bloc.classList.add('is-over');
    $('v-title').textContent = 'Au-dessus de l’objectif';
  } else if (diff < -SEUIL_ECART) {
    bloc.classList.add('is-under');
    $('v-title').textContent = 'Sous l’objectif';
  } else {
    $('v-title').textContent = 'Pile sur l’objectif';
  }
  $('v-value').textContent = signe(diff) + ' km';

  gauge.style.display = c.theoKm > 0 ? 'block' : 'none';
  if (c.theoKm > 0) {
    var pct = Math.max(0, Math.min(100, real / c.theoKm * REPERE_OBJECTIF));
    $('g-fill').style.width = Math.round(pct * 10) / 10 + '%';
    $('g-real').textContent = km(real);
    $('g-theo').textContent = km(c.theoKm);
  }
}

// ---------------------------------------------------------------------------
// 3 · Échéance · 4 · Rythme
// ---------------------------------------------------------------------------

function renderResult(c) {
  var result = $('result');
  var real = compteurSaisi();

  if (isNaN(real) || c.clampedElapsed <= 0) {
    result.classList.remove('on');
    return;
  }
  result.classList.add('on');

  var perMonth = real / (c.clampedElapsed / DAYS_PER_MONTH);
  var proj = real / c.clampedElapsed * c.totalDays;
  var extra = proj - settings.totalKm;
  var tol = settings.tolerance || 0;
  // Règle de tolérance : sous le plafond + tolérance -> 0 €.
  // Au-delà de la tolérance -> on facture TOUT l'excédent (depuis le plafond).
  var cost = extra > tol ? extra * settings.rate : 0;

  $('proj').textContent = km(proj);
  var delta = $('proj-delta');
  if (extra > 0) {
    delta.textContent = '+' + km(extra) + ' au-dessus du forfait';
    delta.className = 'sub is-over-txt';
  } else {
    delta.textContent = km(-extra) + ' de marge sous le forfait';
    delta.className = 'sub is-under-txt';
  }

  var costCard = $('cost-card');
  costCard.classList.remove('is-over', 'is-under');
  $('cost').textContent = cf.format(cost);
  if (extra > tol) {
    costCard.classList.add('is-over');
    $('cost-sub').textContent = tol > 0
      ? 'tolérance de ' + km(tol) + ' dépassée'
      : 'au tarif de ' + euroPerKm(settings.rate);
  } else if (extra > 0) {
    $('cost-sub').textContent = 'dans la tolérance de ' + km(tol);
  } else {
    costCard.classList.add('is-under');
    $('cost-sub').textContent = 'sous le plafond';
  }

  $('target-month').textContent = nf.format(Math.round(c.targetPerMonth));
  var pm = $('permonth');
  pm.textContent = nf.format(Math.round(perMonth)) + ' km/mois';
  pm.className = 'big num ' + (perMonth > c.targetPerMonth ? 'is-over-txt' : 'is-under-txt');
  var ecartRythme = c.targetPerMonth > 0 ? (perMonth / c.targetPerMonth - 1) * 100 : 0;
  $('permonth-delta').textContent = signe(ecartRythme) + ' % vs cible';
}

function euroPerKm(rate) {
  return new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(rate) + ' €/km';
}

// ---------------------------------------------------------------------------
// 7 · Contrat (lecture seule) et pied de page
// ---------------------------------------------------------------------------

function renderContract(c) {
  $('stat-contract').textContent = km(settings.totalKm);
  $('stat-duration').textContent = nf.format(settings.months) + ' mois';
  $('stat-dates').textContent = moisCourt(c.start) + ' → ' + moisCourt(c.end);
  $('stat-remaining').textContent = formatRemaining(c.totalDays - c.clampedElapsed);
  $('footer-note').textContent = 'Répartition linéaire · tolérance ' + km(settings.tolerance || 0) +
    ' · ' + euroPerKm(settings.rate);
}

// 01/04/2026 -> "04/26" : la période tient sur une ligne dans sa colonne.
function moisCourt(d) {
  var m = String(d.getMonth() + 1);
  return (m.length < 2 ? '0' + m : m) + '/' + String(d.getFullYear()).slice(2);
}

// Formate un nombre de jours restants en "X mois" (ou "X j" pour les courtes durées).
function formatRemaining(days) {
  if (days <= 0) return 'échéance';
  if (days < 60) return nf.format(days) + ' j';
  return nf.format(Math.round(days / DAYS_PER_MONTH)) + ' mois';
}

// --- Rendu global ---
function renderAll() {
  var c = computeContract();
  renderVerdict(c);
  renderResult(c);
  renderContract(c);
  renderChart(c);
  renderHistory(c);
  renderHint();
}

// ---------------------------------------------------------------------------
// Réglages
// ---------------------------------------------------------------------------

var dialogSettings = $('settings');
var dialogHistory = $('history');

function openDialog(d) {
  if (typeof d.showModal === 'function') d.showModal();
  else d.setAttribute('open', '');
}
function closeDialog(d) {
  if (typeof d.close === 'function') d.close();
  else d.removeAttribute('open');
}

function openSettings() {
  $('set-km').value = settings.totalKm;
  $('set-months').value = settings.months;
  $('set-start').value = settings.start;
  $('set-tolerance').value = settings.tolerance;
  $('set-rate').value = settings.rate;
  renderTargetHint();
  updateStorageStatus();
  openDialog(dialogSettings);
}

// Rappelle d'où sort l'objectif du jour, recalculé pendant la saisie.
function renderTargetHint() {
  var totalKm = parseFloat($('set-km').value);
  var months = parseFloat($('set-months').value);
  var el = $('set-target-hint');
  if (isNaN(totalKm) || isNaN(months) || totalKm <= 0 || months <= 0) {
    el.textContent = 'L’objectif du jour est réparti linéairement sur toute la durée du contrat.';
    return;
  }
  var start = new Date(($('set-start').value || settings.start) + 'T00:00:00');
  var end = new Date(start.getTime());
  end.setMonth(end.getMonth() + Math.round(months));
  var days = Math.max(1, Math.round((end - start) / MS_DAY));
  el.textContent = 'L’objectif du jour est réparti linéairement sur toute la durée : ' +
    km(totalKm) + ' sur ' + nf.format(Math.round(months)) + ' mois = ' +
    nf.format(Math.round(totalKm / (days / DAYS_PER_MONTH))) + ' km/mois.';
}

function applySettings() {
  var totalKm = parseFloat($('set-km').value);
  var months = parseFloat($('set-months').value);
  var start = $('set-start').value;
  var tolerance = parseFloat($('set-tolerance').value);
  var rate = parseFloat($('set-rate').value);

  if (!isNaN(totalKm) && totalKm > 0) settings.totalKm = totalKm;
  if (!isNaN(months) && months > 0) settings.months = Math.round(months);
  if (start) settings.start = start;
  settings.tolerance = (!isNaN(tolerance) && tolerance >= 0) ? tolerance : 0;
  if (!isNaN(rate) && rate >= 0) settings.rate = rate;

  saveSettings(settings);
  closeDialog(dialogSettings);
  renderAll();
}

// ---------------------------------------------------------------------------
// Initialisation
// ---------------------------------------------------------------------------

document.addEventListener('DOMContentLoaded', function () {
  var input = $('realkm');
  input.value = loadRealKm();
  input.addEventListener('input', function () {
    saveRealKm(input.value);
    renderAll();
  });

  $('add-reading').addEventListener('click', function () {
    var v = compteurSaisi();
    if (isNaN(v)) return;
    addReading(todayISO(), v);
    renderAll();
  });

  // Le graphe et la carte des 3 derniers relevés ouvrent l'historique complet.
  ['chart-card', 'last-card'].forEach(function (id) {
    var el = $(id);
    el.addEventListener('click', openHistory);
    // <button> ne peut pas contenir de <ul> ni de <p> : ce sont des div,
    // donc l'activation au clavier est à recâbler à la main.
    el.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openHistory(); }
    });
  });
  $('open-history').addEventListener('click', openHistory);
  $('close-history').addEventListener('click', function () { closeDialog(dialogHistory); });
  $('hist-list').addEventListener('click', function (e) {
    var btn = e.target.closest ? e.target.closest('.hist-del') : null;
    if (!btn) return;
    deleteReading(btn.getAttribute('data-date'));
    renderAll();
  });

  $('export-data').addEventListener('click', exportData);
  $('import-data').addEventListener('click', function () { $('import-file').click(); });
  $('import-file').addEventListener('change', function (e) {
    if (e.target.files && e.target.files[0]) importData(e.target.files[0]);
    e.target.value = '';
  });

  $('open-settings').addEventListener('click', openSettings);
  $('cancel-settings').addEventListener('click', function () { closeDialog(dialogSettings); });
  $('cancel-settings-2').addEventListener('click', function () { closeDialog(dialogSettings); });
  $('save-settings').addEventListener('click', applySettings);
  ['set-km', 'set-months', 'set-start'].forEach(function (id) {
    $(id).addEventListener('input', renderTargetHint);
  });

  // Un clic sur le fond sombre ferme la feuille.
  [dialogHistory, dialogSettings].forEach(function (d) {
    d.addEventListener('click', function (e) { if (e.target === d) closeDialog(d); });
  });

  requestPersistence();
  renderAll();
});

function openHistory() {
  renderHistory(computeContract());
  openDialog(dialogHistory);
}

// Rappelle ce que fera le bouton « Relever ».
function renderHint() {
  var h = loadHistory();
  var aujourdhui = todayISO();
  var dejaAujourdhui = h.some(function (e) { return e.d === aujourdhui; });
  $('add-hint').textContent = dejaAujourdhui
    ? 'Relevé du jour enregistré — un nouveau relevé aujourd’hui remplacera celui-ci.'
    : 'Enregistre le relevé du jour pour alimenter le suivi.';
}

// --- PWA : installation ---
var deferredPrompt = null;
var installBtn = $('install-btn');
window.addEventListener('beforeinstallprompt', function (e) {
  e.preventDefault();
  deferredPrompt = e;
  if (installBtn) installBtn.style.display = 'flex';
});
if (installBtn) {
  installBtn.addEventListener('click', function () {
    if (!deferredPrompt) return;
    deferredPrompt.prompt();
    deferredPrompt.userChoice.finally(function () {
      deferredPrompt = null;
      installBtn.style.display = 'none';
    });
  });
}
window.addEventListener('appinstalled', function () {
  if (installBtn) installBtn.style.display = 'none';
});

// --- PWA : service worker ---
if ('serviceWorker' in navigator) {
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').catch(function () {});
  });
}

// ---------------------------------------------------------------------------
// Historique des relevés
// ---------------------------------------------------------------------------

function todayISO() {
  var d = new Date();
  var m = String(d.getMonth() + 1);
  var day = String(d.getDate());
  return d.getFullYear() + '-' + (m.length < 2 ? '0' + m : m) + '-' + (day.length < 2 ? '0' + day : day);
}

function loadHistory() {
  try {
    var raw = localStorage.getItem(HISTORY_KEY);
    if (!raw) return [];
    var h = JSON.parse(raw);
    if (!Array.isArray(h)) return [];
    // Ne garde que les entrées exploitables, triées par date croissante.
    return h.filter(function (e) {
      return e && typeof e.d === 'string' && typeof e.km === 'number' && isFinite(e.km);
    }).sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
  } catch (e) { return []; }
}
function saveHistory(h) {
  try { localStorage.setItem(HISTORY_KEY, JSON.stringify(h)); } catch (e) {}
}

// Un seul relevé par date : une nouvelle saisie du jour remplace la précédente.
function addReading(dateStr, value) {
  var h = loadHistory();
  var found = false;
  for (var i = 0; i < h.length; i++) {
    if (h[i].d === dateStr) { h[i].km = value; found = true; break; }
  }
  if (!found) h.push({ d: dateStr, km: value });
  h.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
  saveHistory(h);
}

function deleteReading(dateStr) {
  saveHistory(loadHistory().filter(function (e) { return e.d !== dateStr; }));
}

// Nombre de jours écoulés depuis le début du contrat pour une date ISO.
function dayOffset(c, dateStr) {
  return (new Date(dateStr + 'T00:00:00') - c.start) / MS_DAY;
}

// Points du graphe, bornés à la période du contrat.
// On préfixe l'origine (jour 0, 0 km) pour que la courbe parte du début du contrat.
function buildSeries(c) {
  var h = loadHistory();
  var pts = [];
  for (var i = 0; i < h.length; i++) {
    var d = Math.max(0, Math.min(dayOffset(c, h[i].d), c.totalDays));
    pts.push({ day: d, km: h[i].km });
  }
  pts.sort(function (a, b) { return a.day - b.day; });
  if (!pts.length || pts[0].day > 0) pts.unshift({ day: 0, km: 0 });
  return pts;
}

// ---------------------------------------------------------------------------
// Graphe (SVG généré à la main, sans dépendance)
// ---------------------------------------------------------------------------

function renderChart(c) {
  var svg = $('chart');
  var legend = $('chart-legend');
  var empty = $('chart-empty');
  var range = $('chart-range');
  if (!svg) return;

  if (!loadHistory().length) {
    svg.innerHTML = '';
    svg.style.display = 'none';
    legend.style.display = 'none';
    empty.style.display = 'block';
    range.textContent = '';
    return;
  }
  svg.style.display = 'block';
  legend.style.display = 'flex';
  empty.style.display = 'none';

  var W = 310, H = 130, padL = 34, padR = 8, padT = 16, padB = 16;

  // Fenêtre d'affichage : on s'arrête 2 mois après aujourd'hui plutôt qu'à
  // l'échéance, sinon l'échelle est écrasée par les années encore vides.
  var viewDays = Math.min(c.totalDays, c.clampedElapsed + Math.round(2 * DAYS_PER_MONTH));
  viewDays = Math.max(viewDays, 1);
  var viewEnd = new Date(c.start.getTime() + viewDays * MS_DAY);
  range.textContent = mf.format(c.start) + ' → ' + mf.format(viewEnd);

  function theoAt(day) { return settings.totalKm * day / c.totalDays; }

  // Seuls les relevés compris dans la fenêtre sont tracés.
  var pts = buildSeries(c).filter(function (p) { return p.day <= viewDays; });

  // L'échelle verticale suit la fenêtre, pas le kilométrage total du contrat.
  var maxKm = theoAt(viewDays);
  for (var i = 0; i < pts.length; i++) if (pts[i].km > maxKm) maxKm = pts[i].km;
  var yMax = maxKm * 1.08 || 1;

  function X(day) { return padL + (day / viewDays) * (W - padL - padR); }
  function Y(v) { return H - padB - (v / yMax) * (H - padT - padB); }
  function n(v) { return Math.round(v * 100) / 100; }

  var s = '';

  // Graduations horizontales à pas « rond », recalculées pour la fenêtre.
  var step = niceStep(yMax, 4);
  for (var v = 0; v <= yMax + step * 0.001; v += step) {
    var ty = Y(v);
    s += '<line class="s-grid" x1="' + padL + '" y1="' + n(ty) + '" x2="' + (W - padR) + '" y2="' + n(ty) + '" stroke-width="1" stroke-dasharray="2 3"/>';
    s += '<text class="s-label" x="' + (padL - 6) + '" y="' + n(ty + 3) + '" text-anchor="end">' + kmShort(v) + '</text>';
  }

  // Axes.
  s += '<line class="s-axis" x1="' + padL + '" y1="' + padT + '" x2="' + padL + '" y2="' + (H - padB) + '" stroke-width="1"/>';
  s += '<line class="s-axis" x1="' + padL + '" y1="' + (H - padB) + '" x2="' + (W - padR) + '" y2="' + (H - padB) + '" stroke-width="1"/>';

  // Objectif linéaire : même pente que sur toute la durée du contrat, tronquée à la fenêtre.
  s += '<line class="s-theo" x1="' + n(X(0)) + '" y1="' + n(Y(0)) + '" x2="' + n(X(viewDays)) + '" y2="' + n(Y(theoAt(viewDays))) +
       '" stroke-width="1.4" stroke-dasharray="5 4"/>';

  // Repère "aujourd'hui".
  if (c.elapsedDays >= 0 && c.clampedElapsed <= viewDays) {
    var tx = X(c.clampedElapsed);
    s += '<line class="s-today" x1="' + n(tx) + '" y1="' + padT + '" x2="' + n(tx) + '" y2="' + (H - padB) + '" stroke-width="1.4"/>';
    s += '<text class="s-label" x="' + n(tx) + '" y="' + (padT - 6) + '" text-anchor="middle">auj.</text>';
  }

  // Courbe réelle, découpée en segments rouges (au-dessus) / verts (en dessous).
  // Un segment qui croise l'objectif est coupé au point d'intersection exact.
  var segs = [];
  for (var j = 1; j < pts.length; j++) {
    var a = pts[j - 1], b = pts[j];
    var da = a.km - theoAt(a.day), db = b.km - theoAt(b.day);
    if ((da > 0 && db < 0) || (da < 0 && db > 0)) {
      var k = da / (da - db);
      var mid = { day: a.day + k * (b.day - a.day), km: a.km + k * (b.km - a.km) };
      segs.push({ a: a, b: mid, up: da > 0 });
      segs.push({ a: mid, b: b, up: db > 0 });
    } else {
      segs.push({ a: a, b: b, up: (da + db) > 0 });
    }
  }
  for (var m = 0; m < segs.length; m++) {
    var sg = segs[m];
    s += '<line class="' + (sg.up ? 's-up' : 's-down') + '" x1="' + n(X(sg.a.day)) + '" y1="' + n(Y(sg.a.km)) +
         '" x2="' + n(X(sg.b.day)) + '" y2="' + n(Y(sg.b.km)) + '" stroke-width="2.2" stroke-linecap="round"/>';
  }

  // Points de relevé (l'origine ajoutée automatiquement n'en est pas un).
  for (var q = 1; q < pts.length; q++) {
    var up = pts[q].km > theoAt(pts[q].day);
    var r = q === pts.length - 1 ? 3.6 : 2.6;
    s += '<circle class="' + (up ? 'f-up' : 'f-down') + '" cx="' + n(X(pts[q].day)) + '" cy="' + n(Y(pts[q].km)) + '" r="' + r + '"/>';
  }

  svg.innerHTML = s;
}

// Pas de graduation "rond" (1 / 1,5 / 2 / 2,5 / 3 / 5 x 10^n) pour ~count intervalles.
// La palette de multiplicateurs est volontairement fine : avec seulement 1/2/5,
// une amplitude comme 37 800 tombe sur un pas de 20 000 et ne laisse que 2 graduations.
var STEP_MULTIPLIERS = [1, 1.5, 2, 2.5, 3, 5, 10];
function niceStep(range, count) {
  var raw = range / count;
  var mag = Math.pow(10, Math.floor(Math.log(raw) / Math.LN10));
  var norm = raw / mag;
  for (var i = 0; i < STEP_MULTIPLIERS.length; i++) {
    if (norm <= STEP_MULTIPLIERS[i]) return STEP_MULTIPLIERS[i] * mag;
  }
  return 10 * mag;
}

// 12 000 -> "12k", 2 500 -> "2,5k" ; les petites valeurs restent en clair.
function kmShort(v) {
  if (v < 1000) return String(Math.round(v));
  var k = v / 1000;
  return (k % 1 === 0 ? String(k) : k.toFixed(1).replace('.', ',')) + 'k';
}

// ---------------------------------------------------------------------------
// Relevés : les 3 derniers sur l'écran, tout l'historique dans la modale
// ---------------------------------------------------------------------------

function renderHistory(c) {
  var h = loadHistory();
  var empty = $('hist-empty');
  var last = $('hist-last');
  var list = $('hist-list');

  if (!h.length) {
    last.innerHTML = '';
    list.innerHTML = '';
    empty.style.display = 'block';
    $('hist-count').textContent = 'Aucun relevé enregistré';
    return;
  }
  empty.style.display = 'none';
  $('hist-count').textContent = nf.format(h.length) + (h.length > 1 ? ' relevés' : ' relevé') +
    ' depuis le ' + df.format(c.start);

  var lignes = [];
  for (var i = h.length - 1; i >= 0; i--) {   // le plus récent en premier
    var e = h[i];
    var day = Math.max(0, Math.min(dayOffset(c, e.d), c.totalDays));
    var diff = e.km - (settings.totalKm * day / c.totalDays);
    lignes.push({ d: e.d, km: e.km, diff: diff });
  }

  last.innerHTML = lignes.slice(0, 3).map(function (l) { return ligne(l, false); }).join('');
  list.innerHTML = lignes.map(function (l) { return ligne(l, true); }).join('');
}

// Une ligne de relevé. Le bouton de suppression n'existe que dans la modale :
// la carte des 3 derniers est elle-même un bouton, on n'y imbrique rien.
function ligne(l, avecSuppression) {
  var couleur = l.diff > 0 ? 'is-over-txt' : 'is-under-txt';
  return '<li>' +
      '<div>' +
        '<p class="d num">' + df.format(new Date(l.d + 'T00:00:00')) + '</p>' +
        '<p class="g ' + couleur + '">' + signe(l.diff) + ' km vs objectif</p>' +
      '</div>' +
      '<p class="v num">' + km(l.km) + '</p>' +
      (avecSuppression
        ? '<button class="hist-del" data-date="' + l.d + '" aria-label="Supprimer le relevé du ' + df.format(new Date(l.d + 'T00:00:00')) + '">' +
            '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#A9AAA2" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12"/><path d="M18 6L6 18"/></svg>' +
          '</button>'
        : '') +
    '</li>';
}

// ---------------------------------------------------------------------------
// Sauvegarde : export / import JSON
// ---------------------------------------------------------------------------

function exportData() {
  var payload = {
    app: 'kmleasing',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: settings,
    history: loadHistory()
  };
  var blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
  var url = URL.createObjectURL(blob);
  var a = document.createElement('a');
  a.href = url;
  a.download = 'km-leasing-' + todayISO() + '.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
}

function importData(file) {
  var reader = new FileReader();
  reader.onload = function () {
    var data;
    try { data = JSON.parse(reader.result); } catch (e) {
      alert("Fichier illisible : ce n'est pas un export valide.");
      return;
    }
    if (!data || data.app !== 'kmleasing' || !Array.isArray(data.history)) {
      alert("Ce fichier n'est pas un export Km Leasing.");
      return;
    }
    if (!confirm('Importer ' + data.history.length + ' relevé(s) ?\n\nLes réglages du contrat seront remplacés et les relevés fusionnés avec les tiens (en cas de même date, la version importée gagne).')) return;

    if (data.settings) {
      settings = Object.assign({}, DEFAULTS, data.settings);
      saveSettings(settings);
    }
    // Fusion par date : l'import écrase un relevé existant du même jour.
    var merged = {};
    var current = loadHistory();
    for (var i = 0; i < current.length; i++) merged[current[i].d] = current[i].km;
    for (var j = 0; j < data.history.length; j++) {
      var e = data.history[j];
      if (e && typeof e.d === 'string' && typeof e.km === 'number' && isFinite(e.km)) merged[e.d] = e.km;
    }
    var out = [];
    for (var d in merged) if (Object.prototype.hasOwnProperty.call(merged, d)) out.push({ d: d, km: merged[d] });
    out.sort(function (a, b) { return a.d < b.d ? -1 : a.d > b.d ? 1 : 0; });
    saveHistory(out);

    closeDialog(dialogSettings);
    renderAll();
  };
  reader.readAsText(file);
}

// ---------------------------------------------------------------------------
// Stockage persistant : empêche l'éviction automatique des données
// (Safari iOS purge les sites non installés après ~7 jours d'inactivité).
// ---------------------------------------------------------------------------

function requestPersistence() {
  if (!navigator.storage || !navigator.storage.persist) return;
  navigator.storage.persisted().then(function (already) {
    if (!already) return navigator.storage.persist();
  }).catch(function () {});
}

var ICONE_OK = '<path d="M20 6L9 17l-5-5"/>';
var ICONE_ALERTE = '<circle cx="12" cy="12" r="9"/><path d="M12 8v5"/><path d="M12 16.5v.01"/>';

function setStorageStatus(ok, texte) {
  var icone = $('storage-icon');
  icone.innerHTML = ok ? ICONE_OK : ICONE_ALERTE;
  icone.setAttribute('stroke', ok ? '#0F8069' : '#D13B30');
  $('storage-status').textContent = texte;
}

function updateStorageStatus() {
  if (!navigator.storage || !navigator.storage.persisted) {
    setStorageStatus(false, 'Données stockées dans ce navigateur. Exporte régulièrement : un effacement des données de navigation les supprimerait.');
    return;
  }
  navigator.storage.persisted().then(function (p) {
    setStorageStatus(p,
      p ? 'Stockage persistant accordé : le navigateur ne supprimera pas tes données de lui-même. Un effacement manuel reste possible — garde un export à jour.'
        : 'Stockage non persistant : le navigateur peut supprimer les données. Installe l’app sur l’écran d’accueil et garde un export à jour.');
  }).catch(function () {});
}
