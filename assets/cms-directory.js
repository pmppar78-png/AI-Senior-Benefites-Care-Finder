'use strict';
(function () {
  function esc(s) {
    return String(s == null ? '' : s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }
  function displayPlaceName(s) {
    if (typeof s !== 'string') return s;
    return s.replace(/(^|[\s(-])St (?=[A-Z][A-Za-z])/g, '$1St. ');
  }
  function normalizeCity(s) {
    return String(s || '').toLowerCase().replace(/\bsaint\b/g, 'st').replace(/[^a-z0-9]/g, '');
  }
  function starBadge(v) {
    if (v === null || v === undefined || v === '') return '<span class="cms-star cms-star-na">N/R</span>';
    var n = Math.round(Number(v));
    var cls = n >= 4 ? 'cms-star-5' : n === 3 ? 'cms-star-3' : 'cms-star-1';
    return '<span class="cms-star ' + cls + '">' + esc(v) + '&#9733;</span>';
  }
  function fmtUsd(n) {
    if (!n || Number(n) <= 0) return '$0';
    return '$' + Math.round(Number(n)).toLocaleString('en-US');
  }

  document.addEventListener('DOMContentLoaded', function () {
    var widgets = document.querySelectorAll('.cms-dir-widget[data-cms-src]');
    widgets.forEach(function (w) {
      var src = w.getAttribute('data-cms-src');
      var type = w.getAttribute('data-cms-type');
      var cityFilter = (w.getAttribute('data-cms-city') || '').toLowerCase();
      var cbsaFilter = w.getAttribute('data-cms-cbsa') || '';
      var scope = w.getAttribute('data-cms-scope') || 'state';
      var qInput = w.querySelector('.cms-search-input');
      var starSel = w.querySelector('.cms-star-select');
      var medChk = w.querySelector('.cms-medicaid-check');
      var loadBtn = w.querySelector('.cms-load-all-btn');
      var statusEl = w.querySelector('.cms-filter-status');
      var tbody = w.querySelector('tbody');
      if (!tbody) return;

      var cached = null;
      var limit = 60;

      function getRows(data) {
        var rows = type === 'nh' ? (data.facilities || []) : type === 'hh' ? (data.agencies || []) : (data.providers || []);
        if (scope === 'city' && cityFilter) {
          var exact = rows.filter(function (r) { return normalizeCity(r.c) === normalizeCity(cityFilter); });
          if (exact.length > 0) return exact;
        }
        if (scope === 'metro' && cbsaFilter && type === 'nh') {
          var metro = rows.filter(function (r) { return r.cb === cbsaFilter; });
          if (metro.length > 0) return metro;
        }
        return rows;
      }

      function render(data) {
        var base = getRows(data);
        var q = qInput ? qInput.value.trim().toLowerCase() : '';
        var minStar = starSel ? parseFloat(starSel.value || '0') : 0;
        var medOnly = medChk ? medChk.checked : false;

        var filtered = base.filter(function (r) {
          if (q) {
            var hay = ((r.n || '') + ' ' + (r.c || '') + ' ' + (r.co || '') + ' ' + (r.z || '')).toLowerCase();
            if (hay.indexOf(q) === -1) return false;
          }
          if (minStar > 0) {
            var rating = type === 'nh' ? r.o : r.q;
            if (rating === null || rating === undefined || Number(rating) < minStar) return false;
          }
          if (medOnly && type === 'nh' && !r.mc) return false;
          return true;
        });

        var shown = filtered.slice(0, limit);
        var html = '';
        if (!shown.length) {
          html = '<tr><td colspan="11">No CMS-certified providers match that filter. Try clearing the search box or lowering the star rating filter.</td></tr>';
        } else if (type === 'nh') {
          html = shown.map(function (f) {
            var url = 'https://www.medicare.gov/care-compare/details/nursing-home/' + encodeURIComponent(f.id);
            return '<tr>' +
              '<td><a href="' + url + '" target="_blank" rel="noopener noreferrer">' + esc(displayPlaceName(f.n)) + '</a></td>' +
              '<td>' + esc(displayPlaceName(f.c)) + '</td>' +
              '<td>' + (f.b || '&mdash;') + '</td>' +
              '<td>' + starBadge(f.o) + '</td>' +
              '<td>' + starBadge(f.hi) + '</td>' +
              '<td>' + starBadge(f.st) + '</td>' +
              '<td>' + starBadge(f.qm) + '</td>' +
              '<td>' + (f.ab ? '<span class="cms-abuse-flag">Flagged</span>' : 'No') + '</td>' +
              '<td>' + (f.mc ? 'Yes' : 'Medicare only') + '</td>' +
              '<td>' + (f.d1 !== null && f.d1 !== undefined ? esc(f.d1) : '&mdash;') + '</td>' +
              '<td>' + fmtUsd(f.fn) + '</td>' +
              '</tr>';
          }).join('');
        } else if (type === 'hh') {
          html = shown.map(function (a) {
            var url = 'https://www.medicare.gov/care-compare/details/home-health/' + encodeURIComponent(a.id);
            return '<tr>' +
              '<td><a href="' + url + '" target="_blank" rel="noopener noreferrer">' + esc(displayPlaceName(a.n)) + '</a></td>' +
              '<td>' + esc(displayPlaceName(a.c)) + '</td>' +
              '<td>' + starBadge(a.q) + '</td>' +
              '<td>' + (a.nu ? 'Skilled Nursing' : 'See Care Compare') + '</td>' +
              '<td>' + esc(a.ow || '&mdash;') + '</td>' +
              '<td>' + esc(a.p || '&mdash;') + '</td>' +
              '</tr>';
          }).join('');
        } else {
          html = shown.map(function (h) {
            var url = 'https://www.medicare.gov/care-compare/details/hospice/' + encodeURIComponent(h.id);
            return '<tr>' +
              '<td><a href="' + url + '" target="_blank" rel="noopener noreferrer">' + esc(displayPlaceName(h.n)) + '</a></td>' +
              '<td>' + esc(displayPlaceName(h.c)) + '</td>' +
              '<td>' + esc(displayPlaceName(h.co) || '&mdash;') + '</td>' +
              '<td>' + esc(h.ow || '&mdash;') + '</td>' +
              '<td>' + esc(h.p || '&mdash;') + '</td>' +
              '</tr>';
          }).join('');
        }
        tbody.innerHTML = html;
        if (statusEl) {
          statusEl.textContent = 'Showing ' + shown.length + ' of ' + filtered.length + ' matching CMS-certified providers.';
        }
        if (loadBtn) {
          if (filtered.length > shown.length) {
            loadBtn.style.display = 'inline-block';
            loadBtn.textContent = 'Show more (' + Math.min(filtered.length, limit + 100) + ' of ' + filtered.length + ')';
          } else {
            loadBtn.style.display = 'none';
          }
        }
      }

      function ensureLoaded(cb) {
        if (cached) { cb(cached); return; }
        if (statusEl) statusEl.textContent = 'Loading full CMS Care Compare list...';
        fetch(src)
          .then(function (r) { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); })
          .then(function (data) { cached = data; cb(data); })
          .catch(function () { if (statusEl) statusEl.textContent = 'Could not load full list. Use Medicare.gov Care Compare directly.'; });
      }

      if (qInput) qInput.addEventListener('input', function () { limit = 60; ensureLoaded(render); });
      if (starSel) starSel.addEventListener('change', function () { limit = 60; ensureLoaded(render); });
      if (medChk) medChk.addEventListener('change', function () { limit = 60; ensureLoaded(render); });
      if (loadBtn) loadBtn.addEventListener('click', function () { limit += 100; ensureLoaded(render); });
    });
  });
})();

(function(){function b(){document.querySelectorAll('.faq-question').forEach(function(el){if(el.dataset.sbcfFaqBound)return;el.dataset.sbcfFaqBound='1';el.addEventListener('click',function(){var it=el.closest('.faq-item');var ex=el.getAttribute('aria-expanded')==='true';el.setAttribute('aria-expanded',ex?'false':'true');if(it)it.classList.toggle('open',!ex);});});}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',b);else b();})();
