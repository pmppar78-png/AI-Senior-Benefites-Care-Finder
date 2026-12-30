'use strict';
const path = require('path');
const fs = require('fs');

const intros = {
  'medicaid/application': 'If you need to apply for Medicaid in LOC, start by checking whether you qualify and gathering the documents your application will require. This guide explains where to apply, how to get help paying for care, and what to do if your application is denied.',
  'medicaid/eligibility': 'You can use the income and asset information in this guide to check whether you may qualify for Medicaid in LOC. It also explains how to apply, which documents to gather, and where to find help with care costs.',
  'medicaid/spend-down': 'If your income or assets are too high for Medicaid in LOC, a spend-down may help you qualify. This guide covers eligibility, the documents you may need, and other ways to get help with care costs.',
  'medicaid/waiver-programs': 'Medicaid waivers can help eligible people in LOC receive care without moving into a nursing home. Read about who qualifies, how to apply, and what other help is available while you wait.',
  'medicaid/home-care-waivers': 'Families in LOC who want an older adult to receive care at home can check whether a Medicaid home-care waiver applies to them. This guide explains eligibility, available help with costs, and how to get started.',
  'long-term-care/nursing-homes': 'Choosing a nursing home in LOC means comparing both the care and the cost. This guide covers what to ask facilities, how Medicaid and other programs can help pay, and where caregivers can find support.',
  'long-term-care/insurance': 'Before buying or using long-term care insurance in LOC, compare what a policy covers with the cost of the care you may need. This guide explains coverage, costs, and other ways to pay for long-term care.',
  'long-term-care/medicaid-planning': 'Planning ahead for Medicaid can help families in LOC prepare for long-term care expenses. This guide explains eligibility rules, records to keep, and ways to pay for care while you prepare.',
  'veterans-benefits/health-care': 'Veterans in LOC may be able to get health care through the VA or combine VA care with other coverage. This guide explains who is eligible, what care may cost, and where to start.',
  'social-security/retirement-planning': 'When you claim Social Security can affect the monthly income you live on in retirement in LOC. This guide covers claiming decisions, other benefits to consider, and steps for planning your retirement income.',
  'social-security/disability': 'If a disability limits your ability to work, you may qualify for Social Security Disability Insurance in LOC. This guide explains eligibility requirements, supporting documents, and how to apply.',
  'social-security/survivors': 'After the death of a spouse or other family member, you may be entitled to Social Security survivor benefits in LOC. This guide explains who can receive them, which documents to collect, and how to apply.',
  'social-security/retirement': 'Social Security retirement benefits in LOC depend on your work history and the age at which you claim them. This guide explains eligibility, claiming options, and other assistance that may supplement your income.',
  'prescription-assistance/patient-assistance': 'Some drug manufacturers offer free or discounted medication to patients in LOC who meet their requirements. This guide explains how to find patient assistance programs, check eligibility, and prepare an application.',
  'prescription-assistance/discount-cards': 'A prescription discount card may lower what you pay for medication in LOC. This guide explains how discount cards work, what to compare, and which other prescription assistance programs to consider.',
  'prescription-assistance/programs': 'Several programs can help people in LOC pay for prescription drugs. This guide compares the main options and explains who qualifies, what documents you need, and how to apply.',
  'assisted-living/memory-care': 'Memory care communities in LOC provide specialized support for people with dementia. This guide helps families compare care and costs, prepare for a move, and find financial assistance.',
  'assisted-living/types': 'Assisted living communities in LOC offer different levels of support, depending on the residents they serve. This guide explains the options and how to compare their costs and payment assistance.',
  'disability-benefits/ssi': 'Supplemental Security Income provides monthly assistance to some older adults and people with disabilities in LOC who have limited income and resources. This guide explains eligibility, required documents, and how to apply.',
  'low-income-programs/housing-assistance': 'Seniors in LOC may qualify for affordable housing or help with housing costs. This guide describes the available assistance, who is eligible, and how to apply.',
  'medicare/enrollment': 'Enrolling in Medicare in LOC depends on when you become eligible and whether you qualify for a special enrollment period. This guide explains enrollment timing, coverage choices, costs, and help paying for care.',
  'medicare/supplement': 'Medigap policies can help people in LOC pay some of the costs that Original Medicare leaves to them. This guide explains how to compare policies, when to enroll, and what to consider about premiums.',
  'medicare/supplement-plans': 'If you are comparing Medicare Supplement plans in LOC, look at both monthly premiums and the medical costs each plan covers. This guide explains plan choices, enrollment, and where to get free counseling.',
  'medicare/eligibility': 'Medicare eligibility in LOC generally depends on age, disability, or certain medical conditions. This guide explains who qualifies, what coverage costs, and how to enroll.',
  'senior-legal/elder-abuse': 'If you suspect that an older adult in LOC is being abused, neglected, or financially exploited, this guide explains where to report it. It also describes legal help and other support available to seniors and caregivers.',
  'senior-legal/estate-planning': 'Estate planning helps people in LOC decide who will make decisions and manage their affairs if they become ill or die. This guide explains common documents, costs, and where to find legal assistance.',
  'home-care/palliative': 'Palliative care can ease symptoms and support people with serious illnesses who are living at home in LOC. This guide explains which services are available, how they are paid for, and how to arrange care.',
  'home-care/services': 'Home care services can help older adults in LOC with personal care, household tasks, or medical needs at home. This guide explains the different services, their costs, and programs that may help pay.',
  'home-care/agencies': 'When choosing a home care agency in LOC, compare the services offered, staff qualifications, and hourly rates. This guide lists questions to ask and explains how families may get help paying for care.',
  'assisted-living/cost': 'Assisted living costs in LOC vary with the community and the level of care a resident needs. This guide explains typical costs, additional fees, and programs that may help families pay.',
};

function makeIntro(rel, loc) {
  const key = String(rel).replace(/^\/+/, '').split('/').slice(0, 2).join('/');
  if (intros[key]) return intros[key].replace('LOC', loc);
  return null;
}

function finishIntros(root, walk) {
  const files = [];
  walk(root, files);
  const rx = /<p class="engine-intro">Use this guide to decide what to check next for ([\s\S]*?)\. It focuses on eligibility, costs, documents, payment-help options, and practical next steps so seniors and caregivers can move from research to action without guessing\.<\/p>/g;
  let count = 0;
  for (const file of files) {
    const h = fs.readFileSync(file, 'utf8');
    if (!h.includes('Use this guide to decide what to check next for ')) continue;
    const rel = path.relative(root, file).split(path.sep).join('/');
    if (!rel.startsWith('medicaid/')) continue;
    const n = h.replace(rx, (all, body) => {
      const at = body.lastIndexOf(' in ');
      if (at < 0) return all;
      const intro = makeIntro(rel, body.slice(at + 4));
      return intro ? '<p class="engine-intro">' + intro + '</p>' : all;
    });
    if (n !== h) {
      fs.writeFileSync(file, n);
      count++;
    }
  }
  console.log('[audit] rewrote generic introductions on', count, 'pages');
}
module.exports = { makeIntro, finishIntros };
