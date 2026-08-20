'use strict';

// --- Configuration par défaut (surchargée par les réglages sauvegardés) ---
var DEFAULTS = {
  totalKm: 50000,
  months: 48,
  start: '2026-04-01',
  rate: 0.13,
  tolerance: 0
};
var STORAGE_KEY = 'kmleasing.settings.v1';
var REALKM_KEY = 'kmleasing.realkm.v1';

var MS_DAY = 86400000;
var DAYS_PER_MONTH = 365.25 / 12;

var nf = new Intl.NumberFormat('fr-FR');
var cf = new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR', maximumFractionDigits: 0 });
var df = new Intl.DateTimeFormat('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' });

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
    totalDays: totalDays,
    elapsedDays: elapsedDays,
    clampedElapsed: clampedElapsed,
    frac: frac,
    theoKm: settings.totalKm * frac,
    targetPerMonth: settings.totalKm / (totalDays / DAYS_PER_MONTH)
  };
}

// --- Rendu de l'en-tête (indépendant du km réel) ---
function renderHeader(c) {
  var theo = document.getElementById('theo');
  var theoSub = document.getElementById('theo-sub');

  document.getElementById('stat-contract').textContent = nf.format(settings.totalKm) + ' km';
  document.getElementById('stat-duration').textContent = 'sur ' + nf.format(settings.months) + ' mois';
  document.getElementById('stat-dates').textContent = df.format(c.start) + ' → ' + df.format(c.end);
  document.getElementById('target-month').textContent = nf.format(Math.round(c.targetPerMonth));

  var remainingDays = c.totalDays - c.clampedElapsed;
  document.getElementById('stat-remaining').textContent = formatRemaining(remainingDays);

  if (c.elapsedDays < 0) {
    theo.textContent = '0 km';
    theoSub.textContent = 'Le contrat démarre le ' + df.format(c.start);
  } else if (c.elapsedDays >= c.totalDays) {
    theo.textContent = nf.format(settings.totalKm) + ' km';
    theoSub.textContent = 'Contrat arrivé à échéance';
  } else {
    theo.textContent = nf.format(Math.round(c.theoKm)) + ' km';
    theoSub.textContent = 'Jour ' + nf.format(c.clampedElapsed) + ' / ' + nf.format(c.totalDays);
  }
}

// Formate un nombre de jours restants en "X mois" (ou "X j" pour les courtes durées).
function formatRemaining(days) {
  if (days <= 0) return 'échéance';
  if (days < 60) return nf.format(days) + ' j';
  var months = Math.round(days / DAYS_PER_MONTH);
  return nf.format(months) + ' mois';
}

// --- Rendu du résultat (dépend du km réel) ---
function renderResult(c) {
  var input = document.getElementById('realkm');
  var result = document.getElementById('result');
  var real = parseFloat(input.value);

  if (isNaN(real) || real < 0 || c.clampedElapsed <= 0) {
    result.style.display = 'none';
    return;
  }
  result.style.display = 'block';

  var elapsedMonths = c.clampedElapsed / DAYS_PER_MONTH;
  var perMonth = real / elapsedMonths;
  var perDay = real / c.clampedElapsed;
  var proj = perDay * c.totalDays;
  var extra = proj - settings.totalKm;
  var tol = settings.tolerance || 0;
  // Règle de tolérance : sous le plafond + tolérance -> 0 €.
  // Au-delà de la tolérance -> on facture TOUT l'excédent (depuis le plafond).
  var billable = extra > tol ? extra : 0;
  var cost = billable * settings.rate;
  var diff = real - c.theoKm;

  // Moyenne réelle
  var pmEl = document.getElementById('permonth');
  pmEl.textContent = nf.format(Math.round(perMonth)) + ' km/mois';
  pmEl.style.color = perMonth > c.targetPerMonth ? 'var(--danger)' : 'var(--success)';

  // Projection
  document.getElementById('proj').textContent = nf.format(Math.round(proj)) + ' km';

  // Coût
  var costCard = document.getElementById('cost-card');
  var costEl = document.getElementById('cost');
  var costLabel = document.getElementById('cost-label');
  var costSub = document.getElementById('cost-sub');
  if (extra > tol) {
    costCard.style.background = 'var(--danger-bg)';
    costEl.style.color = 'var(--danger)';
    costLabel.textContent = '+' + nf.format(Math.round(extra)) + ' km sup.';
    costEl.textContent = cf.format(cost);
    costSub.textContent = 'à ' + euroPerKm(settings.rate) + (tol > 0 ? ' · tolérance dépassée' : '');
  } else if (extra > 0) {
    costCard.style.background = 'var(--accent-bg)';
    costEl.style.color = 'var(--accent)';
    costLabel.textContent = '+' + nf.format(Math.round(extra)) + ' km';
    costEl.textContent = cf.format(0);
    costSub.textContent = 'dans la tolérance (' + nf.format(Math.round(tol)) + ' km)';
  } else {
    costCard.style.background = 'var(--success-bg)';
    costEl.style.color = 'var(--success)';
    costLabel.textContent = nf.format(Math.round(-extra)) + ' km de marge';
    costEl.textContent = cf.format(0);
    costSub.textContent = 'sous le plafond';
  }

  // Statut avance / retard
  var status = document.getElementById('status');
  var em = document.getElementById('status-em');
  var title = document.getElementById('status-title');
  var desc = document.getElementById('status-desc');
  var absd = nf.format(Math.round(Math.abs(diff)));
  if (diff > 50) {
    status.style.background = 'var(--danger-bg)';
    title.style.color = desc.style.color = 'var(--danger)';
    em.textContent = '📈';
    title.textContent = 'En avance de ' + absd + ' km';
    desc.textContent = 'Tu roules plus que prévu';
  } else if (diff < -50) {
    status.style.background = 'var(--success-bg)';
    title.style.color = desc.style.color = 'var(--success)';
    em.textContent = '📉';
    title.textContent = 'En retard de ' + absd + ' km';
    desc.textContent = 'Tu roules moins que prévu';
  } else {
    status.style.background = 'var(--accent-bg)';
    title.style.color = desc.style.color = 'var(--accent)';
    em.textContent = '✅';
    title.textContent = 'Pile dans les temps';
    desc.textContent = 'Rythme conforme au contrat';
  }
}

function euroPerKm(rate) {
  return new Intl.NumberFormat('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 3 }).format(rate) + ' €/km';
}

// --- Rendu global ---
function renderAll() {
  var c = computeContract();
  renderHeader(c);
  renderResult(c);
}

// --- Réglages (dialog) ---
var dialog = document.getElementById('settings');
function openSettings() {
  document.getElementById('set-km').value = settings.totalKm;
  document.getElementById('set-months').value = settings.months;
  document.getElementById('set-start').value = settings.start;
  document.getElementById('set-tolerance').value = settings.tolerance;
  document.getElementById('set-rate').value = settings.rate;
  if (typeof dialog.showModal === 'function') dialog.showModal();
  else dialog.setAttribute('open', '');
}
function closeSettings() {
  if (typeof dialog.close === 'function') dialog.close();
  else dialog.removeAttribute('open');
}
function applySettings() {
  var km = parseFloat(document.getElementById('set-km').value);
  var months = parseFloat(document.getElementById('set-months').value);
  var start = document.getElementById('set-start').value;
  var tolerance = parseFloat(document.getElementById('set-tolerance').value);
  var rate = parseFloat(document.getElementById('set-rate').value);

  if (!isNaN(km) && km > 0) settings.totalKm = km;
  if (!isNaN(months) && months > 0) settings.months = Math.round(months);
  if (start) settings.start = start;
  settings.tolerance = (!isNaN(tolerance) && tolerance >= 0) ? tolerance : 0;
  if (!isNaN(rate) && rate >= 0) settings.rate = rate;

  saveSettings(settings);
  closeSettings();
  renderAll();
}

// --- Initialisation ---
document.addEventListener('DOMContentLoaded', function () {
  var input = document.getElementById('realkm');
  input.value = loadRealKm();
  input.addEventListener('input', function () {
    saveRealKm(input.value);
    renderAll();
  });

  document.getElementById('open-settings').addEventListener('click', openSettings);
  document.getElementById('edit-link').addEventListener('click', function (e) { e.preventDefault(); openSettings(); });
  document.getElementById('cancel-settings').addEventListener('click', closeSettings);
  document.getElementById('save-settings').addEventListener('click', applySettings);

  renderAll();
});

// --- PWA : installation ---
var deferredPrompt = null;
var installBtn = document.getElementById('install-btn');
window.addEventListener('beforeinstallprompt', function (e) {
  e.preventDefault();
  deferredPrompt = e;
  if (installBtn) installBtn.style.display = 'block';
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
