/**
 * sb-events.js
 * GA4 interaction tracking for Senior Benefits Care Finder (G-VPTSD1B3P0).
 * Injected sitewide at build time by scripts/add-event-tracking.cjs.
 *
 * Events:
 *  - quick_pill_click   { pill_label, destination }            Screen 1 quick-action pills under the homepage H1
 *  - binder_cta_click   { location: nav|quick_pill|homepage_card|page, link_url }
 *  - calculator_use     { tool_name, interaction: submit|calculate|print|input }  once per tool per page view
 *  - cta_click          { cta_label, destination, cta_type }
 *  - outbound_click     { link_url, link_domain, link_text }    external links (checkout links excluded; they fire binder_cta_click)
 */
(function () {
  'use strict';
  if (window.__SBCF_EVENTS_LOADED) return;
  window.__SBCF_EVENTS_LOADED = true;

  function send(name, params) {
    try {
      if (typeof window.gtag === 'function') {
        params = params || {};
        params.page_path = window.location.pathname;
        params.transport_type = 'beacon';
        window.gtag('event', name, params);
      }
    } catch (e) { /* never break the page */ }
  }

  function text(el) {
    return ((el && (el.innerText || el.textContent)) || '').replace(/\s+/g, ' ').trim().slice(0, 100);
  }

  function pathOf(href) {
    try { return new URL(href, window.location.href).pathname; } catch (e) { return href || ''; }
  }

  var TOOL_NAMES = {
    '/tools/benefits-screener/': 'household_benefits_screener',
    '/tools/medicare-penalty-calculator/': 'medicare_penalty_calculator',
    '/tools/senior-care-cost-explorer/': 'senior_care_cost_explorer',
    '/tools/caseworker-prep-sheet/': 'caseworker_prep_sheet',
    '/chat': 'ai_benefits_guide'
  };

  function currentTool() {
    var p = window.location.pathname;
    if (p === '/chat/' || p === '/chat.html') p = '/chat';
    if (TOOL_NAMES[p]) return TOOL_NAMES[p];
    if (p.slice(-1) !== '/' && TOOL_NAMES[p + '/']) return TOOL_NAMES[p + '/'];
    return null;
  }

  var usedTools = {};
  function toolUse(interaction) {
    var tool = currentTool();
    if (!tool || usedTools[tool]) return;
    usedTools[tool] = true;
    send('calculator_use', { tool_name: tool, interaction: interaction });
  }

  function binderLocation(a) {
    if (a.closest('.hero-quickbar')) return 'quick_pill';
    if (a.closest('.desktop-nav, .mobile-menu, header')) return 'nav';
    if (a.closest('.home-binder-card, #home-binder-card')) return 'homepage_card';
    return 'page';
  }

  function isBinderLink(a) {
    var href = a.getAttribute('href') || '';
    if (a.id === 'binderBuyBtn' || a.classList.contains('btn-checkout')) return true;
    if (/gumroad\.com\/l\/senior-benefits-binder/i.test(href)) return true;
    var p = pathOf(href);
    if (p === '/senior-benefits-binder/' || p === '/senior-benefits-binder') {
      // Ignore the breadcrumb/self link on the binder page itself.
      if (a.closest('nav[aria-label="Breadcrumb"], .breadcrumb, .breadcrumbs')) return false;
      if ((p === window.location.pathname) && a.closest('nav[aria-label="Breadcrumb"], .breadcrumb, .breadcrumbs')) return false;
      return true;
    }
    return false;
  }

  // GA4 batches hits for a few seconds; a same-tab link click would unload the page
  // before the batch is sent. Dispatching pagehide makes GA4 flush queued hits right
  // away (beacon), then we continue to the clicked link after a very short pause.
  var replaying = false;
  function flushThenGo(a, ev) {
    var href = a.href;
    ev.preventDefault();
    try { window.dispatchEvent(new Event('pagehide')); } catch (e) {}
    setTimeout(function () {
      replaying = true;
      window.location.href = href;
    }, 180);
  }

  function willNavigateSameTab(a, ev) {
    if (ev.defaultPrevented || ev.button !== 0 || ev.metaKey || ev.ctrlKey || ev.shiftKey || ev.altKey) return false;
    if (a.hasAttribute('download')) return false;
    var target = (a.getAttribute('target') || '').toLowerCase();
    if (target && target !== '_self') return false;
    var raw = a.getAttribute('href') || '';
    if (!raw || raw.charAt(0) === '#') return false;
    var url;
    try { url = new URL(a.href, window.location.href); } catch (e) { return false; }
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return false;
    if (url.origin === window.location.origin && url.pathname === window.location.pathname && url.search === window.location.search && url.hash) return false;
    return true;
  }

  document.addEventListener('click', function (ev) {
    if (replaying) return;
    var t = ev.target;
    if (!t || !t.closest) return;
    var tracked = false;

    // Calculator buttons that are not form submits
    var calcBtn = t.closest('#exploreBtn, #printSheetBtn');
    if (calcBtn) toolUse(calcBtn.id === 'printSheetBtn' ? 'print' : 'calculate');

    var a = t.closest('a[href]');
    if (!a) return;
    var href = a.getAttribute('href') || '';
    var label = text(a);

    // Quick-action pills (homepage Screen 1)
    var pill = a.closest('.hero-quickbar');
    if (pill) { send('quick_pill_click', { pill_label: label, destination: href }); tracked = true; }

    // $24 Benefits Binder links and checkout CTA
    if (isBinderLink(a)) {
      send('binder_cta_click', { location: binderLocation(a), link_url: /gumroad\.com/i.test(href) ? 'checkout' : pathOf(href) });
      if (willNavigateSameTab(a, ev)) flushThenGo(a, ev);
      return;
    }

    var url;
    try { url = new URL(href, window.location.href); } catch (e) { return; }

    // External links
    if (/^https?:$/.test(url.protocol) && url.hostname && url.hostname !== window.location.hostname) {
      send('outbound_click', { link_url: url.href.slice(0, 200), link_domain: url.hostname, link_text: label });
      if (willNavigateSameTab(a, ev)) flushThenGo(a, ev);
      return;
    }

    // Key internal CTAs
    var dest = url.pathname;
    var ctaType = null;
    if (a.matches('.hero-cta, .btn-ai-pill, .btn-primary, .btn-primary-tool, .binder-cta, .home-binder-btn') ) ctaType = 'button';
    else if (dest === '/chat' || dest === '/chat/') ctaType = 'ai_guide';
    else if (/^\/tools\//.test(dest) && !/^\/tools\//.test(window.location.pathname)) ctaType = 'tool_link';
    if (ctaType && !pill) { send('cta_click', { cta_label: label, destination: dest, cta_type: ctaType }); tracked = true; }
    if (tracked && willNavigateSameTab(a, ev)) flushThenGo(a, ev);
  }, true);

  document.addEventListener('submit', function (ev) {
    var f = ev.target;
    if (!f || !f.id) { toolUse('submit'); return; }
    if (f.id === 'screenerForm' || f.id === 'medicareForm' || f.id === 'costExplorerForm' || f.id === 'chatForm') toolUse('submit');
  }, true);

  // First real interaction with a tool's inputs (covers tools used without pressing submit)
  function onField(ev) {
    var el = ev.target;
    if (!el || !el.closest) return;
    if (!currentTool()) return;
    if (el.closest('header, .mobile-menu')) return;
    if (el.matches('input, select, textarea')) toolUse('input');
  }
  document.addEventListener('change', onField, true);
  document.addEventListener('input', onField, true);
})();
