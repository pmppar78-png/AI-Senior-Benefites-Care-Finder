/**
 * affiliates.js
 * Client-side resource & affiliate recommendation engine for Senior Benefits Care Finder.
 *
 * Standards enforced:
 * - Renders at most ONE contextual recommendation block per page (never duplicates).
 * - Official .gov links and unapproved commercial links stay plain ordinary links
 *   (rel="noopener noreferrer", NO rel="sponsored", NO fake tracking parameters).
 * - Only verified approved affiliate links (currently Everyday Life via Impact)
 *   carry tracked URLs, rel="sponsored noopener noreferrer", FTC disclosure,
 *   and GA4 affiliate_click event tracking.
 * - Flipping any pending commercial partner to tracked is a 1-line update in
 *   APPROVED_AFFILIATE_URLS once its program approves.
 */
(function () {
  'use strict';

  // Verified approved affiliate URLs ONLY (1-line update as new programs approve)
  var APPROVED_AFFILIATE_URLS = {
    'everyday-life': 'https://everyday-life.sjv.io/QYogJx'
    // Pending approval (keep plain until approved):
    // 'medical-guardian': '',
    // 'bay-alarm-medical': '',
    // 'a-place-for-mom': '',
    // 'caring-com': '',
    // 'care-com': '',
    // 'goodrx': '',
    // 'ehealth': ''
  };

  function isGovOrNonprofit(url) {
    try {
      var host = new URL(url).hostname.toLowerCase();
      return (
        host.endsWith('.gov') ||
        host.endsWith('.mil') ||
        host === 'www.shiphelp.org' || host === 'shiphelp.org' ||
        host === 'www.naela.org' || host === 'naela.org' ||
        host === 'www.dav.org' || host === 'dav.org' ||
        host === 'www.rxassist.org' || host === 'rxassist.org' ||
        host === 'www.needymeds.org' || host === 'needymeds.org' ||
        host === 'www.benefitscheckup.org' || host === 'benefitscheckup.org' ||
        host === 'www.211.org' || host === '211.org'
      );
    } catch (e) {
      return false;
    }
  }

  function trackClick(partnerName, placement, isSponsored) {
    if (typeof window.gtag === 'function') {
      window.gtag('event', isSponsored ? 'affiliate_click' : 'resource_click', {
        partner_name: partnerName,
        page_path: window.location.pathname,
        placement: placement || 'contextual_card'
      });
    }
  }
  window.__SBCF_TRACK_AFFILIATE = trackClick;

  var affiliateDB = {
    medicare: {
      heading: 'Official Medicare Plan & Counseling Resources',
      subtitle: 'Start with official government plan comparison tools and free local SHIP counseling before choosing or changing Medicare coverage.',
      partners: [
        { key: 'medicare-gov', name: 'Medicare.gov', url: 'https://www.medicare.gov/', tagline: 'Official Medicare benefits, coverage, and 2027 cost information' },
        { key: 'medicare-plan-finder', name: 'Medicare.gov Plan Finder', url: 'https://www.medicare.gov/plan-compare/', tagline: 'Compare Medicare Advantage, Part D, and Medigap plans directly' },
        { key: 'ship-help', name: 'SHIP Help', url: 'https://www.shiphelp.org/', tagline: 'Free, unbiased local Medicare counseling in all 50 states' },
        { key: 'medicare-medigap', name: 'Medicare Medigap Guide', url: 'https://www.medicare.gov/health-drug-plans/medigap', tagline: 'Official Medigap (Medicare Supplement) enrollment and rights' }
      ]
    },
    medicaid: {
      heading: 'Medicaid Eligibility & Enrollment Resources',
      subtitle: 'Verify income caps, spend-down pathways, and home care waiver waitlists with official state and federal Medicaid agencies.',
      partners: [
        { key: 'medicaid-gov', name: 'Medicaid.gov', url: 'https://www.medicaid.gov/', tagline: 'Official federal Medicaid and HCBS waiver program guidance' },
        { key: 'usa-medicaid', name: 'USA.gov Medicaid & CHIP', url: 'https://www.usa.gov/medicaid-chip-insurance', tagline: 'Step-by-step federal directory to locate your state Medicaid office' },
        { key: 'eldercare', name: 'Eldercare Locator', url: 'https://eldercare.acl.gov/', tagline: 'Connect with your local Area Agency on Aging for waiver intake' },
        { key: 'everyday-life', name: 'Everyday Life Insurance', url: 'https://everyday-life.sjv.io/QYogJx', tagline: 'Compare senior life and final expense coverage options online' }
      ]
    },
    'assisted-living': {
      heading: 'Assisted Living Research Resources',
      subtitle: 'Research senior living communities, inspect state licensing records, and compare local care options before touring.',
      partners: [
        { key: 'eldercare', name: 'Eldercare Locator', url: 'https://eldercare.acl.gov/', tagline: 'Free federal referral to local Area Agencies on Aging and ombudsmen' },
        { key: 'a-place-for-mom', name: 'A Place for Mom', url: 'https://www.aplaceformom.com/', tagline: 'Senior living directory and local advisor referrals' },
        { key: 'caring-com', name: 'Caring.com', url: 'https://www.caring.com/', tagline: 'Browse assisted living communities and family reviews' },
        { key: 'medicare-care-compare', name: 'Medicare Care Compare', url: 'https://www.medicare.gov/care-compare/', tagline: 'Official CMS quality ratings for nearby nursing and rehab facilities' }
      ]
    },
    'home-care': {
      heading: 'In-Home Senior Care Resources',
      subtitle: 'Compare licensed home care agencies, verify caregiver background checks, and check Medicaid home care waiver coverage.',
      partners: [
        { key: 'medicare-home-health', name: 'Medicare Home Health Compare', url: 'https://www.medicare.gov/care-compare/?providerType=HomeHealth', tagline: 'Official CMS quality scores for Medicare-certified home health agencies' },
        { key: 'care-com', name: 'Care.com Senior Care', url: 'https://www.care.com/senior-care', tagline: 'Search local in-home caregivers and companion care providers' },
        { key: 'caring-com', name: 'Caring.com Home Care', url: 'https://www.caring.com/senior-care/in-home-care', tagline: 'Compare home care agencies and read verified reviews' },
        { key: 'medical-guardian', name: 'Medical Guardian', url: 'https://www.medicalguardian.com/', tagline: 'In-home and mobile medical alert systems for aging in place' }
      ]
    },
    'social-security': {
      heading: 'Official Social Security & Retirement Tools',
      subtitle: 'Check your personal earnings record, 2027 COLA benefit estimate, and SSI eligibility directly through SSA.gov.',
      partners: [
        { key: 'ssa-myaccount', name: 'SSA.gov my Social Security', url: 'https://www.ssa.gov/myaccount/', tagline: 'View your official benefit statement and manage payments online' },
        { key: 'ssa-ssi', name: 'SSA.gov SSI Program', url: 'https://www.ssa.gov/ssi/', tagline: 'Official 2027 Supplemental Security Income rules and application' },
        { key: 'ssa-extra-help', name: 'Medicare Part D Extra Help', url: 'https://www.ssa.gov/medicare/part-d-extra-help', tagline: 'Apply online for Low-Income Subsidy prescription cost savings' }
      ]
    },
    'veterans-benefits': {
      heading: 'Veterans Benefits & Aid and Attendance Resources',
      subtitle: 'Use official VA portals and accredited Veterans Service Organizations for free claims assistance.',
      partners: [
        { key: 'va-aid', name: 'VA Aid & Attendance', url: 'https://www.va.gov/pension/aid-attendance-housebound/', tagline: 'Official VA eligibility rules and forms for Aid and Attendance' },
        { key: 'va-status', name: 'VA.gov Claim Status', url: 'https://www.va.gov/claim-or-appeal-status/', tagline: 'Track VA pension, health care, and disability claims online' },
        { key: 'dav', name: 'DAV (Disabled American Veterans)', url: 'https://www.dav.org/', tagline: 'Free accredited representation for veterans and surviving spouses' }
      ]
    },
    'prescription-assistance': {
      heading: 'Prescription Cost-Saving Resources',
      subtitle: 'Check federal Extra Help first, then compare pharmacy cash discount prices and manufacturer patient assistance programs.',
      partners: [
        { key: 'ssa-extra-help', name: 'Medicare Part D Extra Help', url: 'https://www.ssa.gov/medicare/part-d-extra-help', tagline: 'Official federal subsidy that lowers Part D premiums and copays' },
        { key: 'goodrx', name: 'GoodRx', url: 'https://www.goodrx.com/', tagline: 'Compare local pharmacy prescription prices and discount coupons' },
        { key: 'rxassist', name: 'RxAssist', url: 'https://www.rxassist.org/', tagline: 'Search pharmaceutical manufacturer patient assistance programs' },
        { key: 'needymeds', name: 'NeedyMeds', url: 'https://www.needymeds.org/', tagline: 'Nonprofit database of medication and clinic assistance programs' }
      ]
    },
    'long-term-care': {
      heading: 'Long-Term Care & Financial Protection Resources',
      subtitle: 'Compare official long-term care planning guides alongside life and final expense protection options.',
      partners: [
        { key: 'acl-ltc', name: 'ACL LongTermCare.gov', url: 'https://acl.gov/ltc', tagline: 'Official federal guide to long-term care costs and planning' },
        { key: 'medicaid-gov', name: 'Medicaid.gov Long-Term Services', url: 'https://www.medicaid.gov/medicaid/long-term-services-supports', tagline: 'Federal overview of Medicaid nursing home and HCBS coverage' },
        { key: 'everyday-life', name: 'Everyday Life Insurance', url: 'https://everyday-life.sjv.io/QYogJx', tagline: 'Compare senior life and final expense insurance options online' },
        { key: 'naela', name: 'NAELA Elder Law Directory', url: 'https://www.naela.org/findlawyer', tagline: 'Locate a qualified elder law attorney for Medicaid planning' }
      ]
    },
    'senior-legal': {
      heading: 'Senior Legal & Estate Planning Resources',
      subtitle: 'Consult a licensed elder law attorney for Medicaid asset protection, powers of attorney, and state-specific estate documents.',
      partners: [
        { key: 'naela', name: 'National Academy of Elder Law Attorneys', url: 'https://www.naela.org/findlawyer', tagline: 'Find an accredited elder law attorney in your state' },
        { key: 'eldercare', name: 'Eldercare Locator Legal Help', url: 'https://eldercare.acl.gov/', tagline: 'Locate free Older Americans Act legal assistance programs' },
        { key: 'everyday-life', name: 'Everyday Life Insurance', url: 'https://everyday-life.sjv.io/QYogJx', tagline: 'Review affordable life insurance options for family protection' }
      ]
    },
    'low-income-programs': {
      heading: 'Low-Income Benefits & Utility Assistance Resources',
      subtitle: 'Apply directly through official federal and state portals for SNAP, LIHEAP energy aid, and subsidized senior housing.',
      partners: [
        { key: 'fns-snap', name: 'USDA FNS SNAP Directory', url: 'https://www.fns.usda.gov/snap/state-directory', tagline: 'Official state SNAP food assistance portals and hotlines' },
        { key: 'acf-liheap', name: 'LIHEAP Energy Assistance', url: 'https://www.acf.hhs.gov/ocs/programs/liheap', tagline: 'Official federal heating and cooling bill assistance guide' },
        { key: 'hud-senior', name: 'HUD Senior Housing Resources', url: 'https://www.hud.gov/topics/information_for_senior_citizens', tagline: 'Section 202 senior housing and local PHA contacts' },
        { key: 'benefitscheckup', name: 'BenefitsCheckUp (NCOA)', url: 'https://www.benefitscheckup.org/', tagline: 'Nonprofit screening tool for federal, state, and local programs' }
      ]
    },
    'disability-benefits': {
      heading: 'SSI & Disability Benefit Resources',
      subtitle: 'Verify 2027 SSI federal benefit rates ($1,029/mo individual, $1,544/mo couple) and SSDI rules directly at SSA.gov.',
      partners: [
        { key: 'ssa-ssi', name: 'SSA.gov SSI & Disability', url: 'https://www.ssa.gov/benefits/disability/', tagline: 'Official Social Security disability and SSI application portal' },
        { key: 'medicaid-gov', name: 'Medicaid.gov Eligibility', url: 'https://www.medicaid.gov/', tagline: 'Check automatic or state-linked Medicaid coverage with SSI' },
        { key: 'benefitscheckup', name: 'BenefitsCheckUp (NCOA)', url: 'https://www.benefitscheckup.org/', tagline: 'Screen for state SSI supplements, SNAP, and utility discounts' }
      ]
    },
    'senior-life-insurance': {
      heading: 'Senior Life & Final Expense Resources',
      subtitle: 'Compare coverage types carefully and review waiting periods, guaranteed-issue terms, and beneficiary designations.',
      partners: [
        { key: 'everyday-life', name: 'Everyday Life Insurance', url: 'https://everyday-life.sjv.io/QYogJx', tagline: 'Compare senior life and final expense policies online' },
        { key: 'ssa-survivors', name: 'SSA.gov Survivors Benefits', url: 'https://www.ssa.gov/benefits/survivors/', tagline: 'Official Social Security survivor benefits and $255 death payment' },
        { key: 'va-burial', name: 'VA Burial & Memorial Benefits', url: 'https://www.va.gov/burials-memorials/', tagline: 'Official VA burial allowances and national cemetery eligibility' }
      ]
    },
    'medical-alert-systems': {
      heading: 'Medical Alert & Aging-in-Place Resources',
      subtitle: 'Compare fall-detection features, battery life, and cellular monitoring before signing a monitoring agreement.',
      partners: [
        { key: 'medical-guardian', name: 'Medical Guardian', url: 'https://www.medicalguardian.com/', tagline: 'At-home and mobile GPS medical alert devices with fall detection' },
        { key: 'bay-alarm-medical', name: 'Bay Alarm Medical', url: 'https://www.bayalarmmedical.com/', tagline: 'In-home landline, cellular, and on-the-go alert monitoring' },
        { key: 'eldercare', name: 'Eldercare Locator', url: 'https://eldercare.acl.gov/', tagline: 'Check whether local Medicaid waivers cover PERS alert devices' }
      ]
    },
    'dental-vision-hearing': {
      heading: 'Dental, Vision & Hearing Resources',
      subtitle: 'Review what Original Medicare covers, check Medicare Advantage supplemental benefits, and explore community clinics.',
      partners: [
        { key: 'medicare-dental', name: 'Medicare.gov Dental Services', url: 'https://www.medicare.gov/coverage/dental-services', tagline: 'Official Medicare dental coverage rules and exceptions' },
        { key: 'medicare-hearing', name: 'Medicare.gov Hearing Aids', url: 'https://www.medicare.gov/coverage/hearing-aids', tagline: 'Official guidance on Medicare hearing exams and coverage' },
        { key: 'hrsa-clinics', name: 'HRSA Find a Health Center', url: 'https://findahealthcenter.hrsa.gov/', tagline: 'Locate sliding-scale community dental and vision clinics' }
      ]
    }
  };

  function detectCategory() {
    var p = (window.location.pathname || '/').toLowerCase();
    var keys = Object.keys(affiliateDB);
    for (var i = 0; i < keys.length; i++) {
      if (p.indexOf('/' + keys[i]) === 0) return keys[i];
    }
    if (p.indexOf('/providers/') === 0) return 'assisted-living';
    if (p.indexOf('/compare/') === 0) return 'medicare';
    if (p.indexOf('/senior-financial-assistance') === 0 || p.indexOf('/senior-care-planning') === 0) return 'long-term-care';
    return null;
  }

  function buildBlock(catKey, data) {
    var section = document.createElement('section');
    section.className = 'section affiliate-section';
    section.setAttribute('data-affiliate-category', catKey);

    var h2 = document.createElement('h2');
    h2.textContent = data.heading;
    section.appendChild(h2);

    var sub = document.createElement('p');
    sub.className = 'section-intro';
    sub.textContent = data.subtitle;
    section.appendChild(sub);

    var grid = document.createElement('div');
    grid.className = 'affiliate-grid';

    var hasSponsored = false;
    data.partners.forEach(function (partner) {
      var trackedUrl = APPROVED_AFFILIATE_URLS[partner.key];
      var isSponsored = Boolean(trackedUrl) && !isGovOrNonprofit(trackedUrl);
      var href = isSponsored ? trackedUrl : partner.url;
      if (isSponsored) hasSponsored = true;

      var a = document.createElement('a');
      a.className = 'affiliate-card';
      a.href = href;
      a.target = '_blank';
      a.rel = isSponsored ? 'sponsored noopener noreferrer' : 'noopener noreferrer';
      a.addEventListener('click', function () {
        trackClick(partner.name, 'contextual_' + catKey, isSponsored);
      });

      var nameEl = document.createElement('span');
      nameEl.className = 'affiliate-name';
      nameEl.textContent = partner.name + (isSponsored ? ' (Partner)' : '');

      var tagEl = document.createElement('span');
      tagEl.className = 'affiliate-tagline';
      tagEl.textContent = partner.tagline;

      a.appendChild(nameEl);
      a.appendChild(tagEl);
      grid.appendChild(a);
    });

    section.appendChild(grid);

    var note = document.createElement('p');
    note.className = 'affiliate-note small';
    note.textContent = hasSponsored
      ? 'Disclosure: Links marked (Partner) are affiliate links—we may earn a commission at no extra cost to you if you request information or enroll. Official government (.gov) and nonprofit links are independent resources and are never paid placements.'
      : 'Editorial note: These are independent official and consumer research links. Official government (.gov) and nonprofit links are never paid placements.';
    section.appendChild(note);

    return section;
  }

  function init() {
    // Hard guard: never inject a second affiliate block on any page
    if (document.querySelector('.affiliate-section, .affiliate-grid[data-static-affiliates="true"]')) {
      return;
    }
    var p = (window.location.pathname || '/').toLowerCase();
    // Skip home, chat, tools, legal, binder, sponsors pages
    if (
      p === '/' || p === '/index.html' ||
      p.indexOf('/chat') === 0 ||
      p.indexOf('/tools') === 0 ||
      p.indexOf('/senior-benefits-binder') === 0 ||
      p.indexOf('/ethical-local-sponsors') === 0 ||
      p.indexOf('/disclaimer') === 0 ||
      p.indexOf('/privacy-policy') === 0 ||
      p.indexOf('/terms-of-use') === 0 ||
      p.indexOf('/about') === 0 ||
      p.indexOf('/contact') === 0
    ) {
      return;
    }

    var cat = detectCategory();
    if (!cat || !affiliateDB[cat]) return;

    var main = document.querySelector('main');
    if (!main) return;

    var block = buildBlock(cat, affiliateDB[cat]);
    var cta = main.querySelector('.cta-section');
    if (cta && cta.parentNode) {
      cta.parentNode.insertBefore(block, cta);
    } else {
      main.appendChild(block);
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();

(function(){function b(){document.querySelectorAll('.faq-question').forEach(function(el){if(el.dataset.sbcfFaqBound)return;el.dataset.sbcfFaqBound='1';el.addEventListener('click',function(){var it=el.closest('.faq-item');var ex=el.getAttribute('aria-expanded')==='true';el.setAttribute('aria-expanded',ex?'false':'true');if(it)it.classList.toggle('open',!ex);});});}if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',b);else b();})();
