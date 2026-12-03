import type { ContentGaps, ContentTopic, SearchData } from './types.js';
import type { Ctx } from './crawl.js';
import type { SiteCrawl } from './seo/sitecrawl.js';

interface TopicDef {
  id: string;
  label: string;
  why: string;
  re: RegExp;
  suggestion: string;
}

const T = {
  pricing: { id: 'pricing', label: 'Prices', why: 'The most common question people ask AI about any business.', re: /(?:S\$|SGD|\$)\s?\d|\bpric(e|es|ing)\b|\bfees?\b|\brates?\b/i, suggestion: 'Publish starting prices or typical ranges on a pricing page and on relevant pages.' },
  about: { id: 'about', label: 'About the business', why: 'AI uses this to describe who you are and why to trust you.', re: /\babout us\b|\bour story\b|\bwho we are\b|\bfounded in\b|\bsince (19|20)\d\d\b|\bestablished in\b/i, suggestion: 'Add an About page: who you are, how long you have operated, what makes you different.' },
  faq: { id: 'faq', label: 'Frequently asked questions', why: 'AI answers questions, and favours pages that already contain clear question-and-answer pairs.', re: /\bfaqs?\b|\bfrequently asked\b|\bcommon questions\b/i, suggestion: 'Add a FAQ page with 8 to 12 real customer questions and short answers.' },
  reviews: { id: 'reviews', label: 'Reviews and testimonials', why: 'AI recommendations lean on evidence that customers are happy.', re: /\breviews?\b|\btestimonials?\b|\bwhat (our )?(customers|clients|members|parents|patients) say\b|\brated \d/i, suggestion: 'Show a few real testimonials or link to your Google reviews.' },
  contact: { id: 'contact', label: 'Contact details', why: 'Needed for "how do I contact" and "where is" questions.', re: /\+65|\b[689]\d{3}[\s-]?\d{4}\b|@[\w-]+\.\w+|\bwhatsapp\b/i, suggestion: 'Show phone, WhatsApp and email as text in the footer and on a contact page.' },
  location: { id: 'location', label: 'Address and how to get there', why: 'Local questions ("near me", "in Tampines") need a readable address.', re: /\bSingapore\s?\d{6}\b|\b\d{6}\b.*\bMRT\b|\bMRT\b|\bparking\b/i, suggestion: 'Show your full address, nearest MRT and parking information.' },
  hours: { id: 'hours', label: 'Opening hours', why: 'Answers "are they open now / on Sunday?".', re: /\b(mon|tue|wed|thu|fri|sat|sun)[a-z]*\b[^.]{0,40}\b\d{1,2}(:\d\d|\.\d\d)?\s?(am|pm)\b|\bopening hours\b|\bopen daily\b/i, suggestion: 'List opening hours in plain text on the contact page and footer.' },
} satisfies Record<string, TopicDef>;

/** Topics customers commonly ask about, per business type. */
const BY_PROFILE: Record<string, TopicDef[]> = {
  ecommerce: [
    { id: 'delivery', label: 'Delivery areas, fees and minimum order', why: 'Online shoppers ask "do they deliver to my area, and how much?" before anything else.', re: /\bdeliver(y|ies)\b.{0,80}\b(fee|free|minimum|charge|island-?wide|areas?)\b|\bfree (delivery|shipping)\b|\bshipping (fee|cost|rate)s?\b/i, suggestion: 'A delivery page covering areas served, fees, free-delivery threshold and minimum order.' },
    { id: 'delivery-time', label: 'Delivery times', why: 'Answers "how fast can I get it?" and "same-day delivery?".', re: /\b(same|next)[- ]day\b|\bwithin \d+\s?(working |business )?days\b|\bdelivery (slots?|times?|windows?|schedule)\b|\border by \d/i, suggestion: 'State delivery days, time slots and cut-off times in plain text.' },
    { id: 'returns', label: 'Returns and refunds', why: 'A key trust question before buying online.', re: /\breturns?\b|\brefunds?\b|\bexchange policy\b/i, suggestion: 'A clear returns and refunds page, linked from the footer and product pages.' },
    { id: 'payment', label: 'Payment methods', why: 'Answers "can I pay with PayNow / GrabPay / card?".', re: /\bpaynow\b|\bgrabpay\b|\bvisa\b|\bmastercard\b|\bapple pay\b|\bpayment (methods?|options?)\b|\bcredit card\b/i, suggestion: 'List accepted payment methods on the checkout help or FAQ page.' },
    { id: 'quality', label: 'Product origin, quality and certifications', why: 'People ask AI which brand is best quality, halal, organic or locally produced.', re: /\b(origin|sourced|farms?|certified|certification|halal|organic|antibiotic|hormone|quality assur|haccp|iso \d)/i, suggestion: 'Explain where products come from, how they are produced and any certifications, in text (not only logos).' },
    { id: 'product-care', label: 'Storage, use and product care', why: 'Common follow-up questions ("how long does it keep?", "how do I store it?").', re: /\bstor(e|age|ing)\b.{0,40}\b(fridge|freez|refrigerat|cool|dry)|\bshelf life\b|\bthaw|\bdefrost|\bcare instructions\b|\bhow to use\b/i, suggestion: 'Add storage and usage guidance to product pages or a guide page.' },
    { id: 'bulk', label: 'Bulk, corporate or wholesale orders', why: 'Captures business buyers asking AI for suppliers.', re: /\bbulk\b|\bcorporate (orders?|gifts?)\b|\bwholesale\b|\bb2b\b|\bcatering\b/i, suggestion: 'A short page on bulk or corporate orders with how to enquire.' },
    T.faq, T.about, T.reviews, T.contact,
  ],
  retail: [
    { id: 'products', label: 'Product range and prices', why: 'Answers "where can I buy X and how much?".', re: /(?:S\$|SGD|\$)\s?\d|\bcollections?\b|\brange\b/i, suggestion: 'Product or category pages with prices in plain text.' },
    { id: 'delivery', label: 'Delivery and collection', why: 'Answers "do they deliver?" and "can I pick up?".', re: /\bdeliver(y|ies)\b|\bself[- ]collect|\bpick[- ]?up\b|\bshipping\b/i, suggestion: 'Explain delivery options, fees and collection.' },
    { id: 'returns', label: 'Returns, warranty and exchanges', why: 'A key trust question before buying.', re: /\breturns?\b|\brefunds?\b|\bwarranty\b|\bexchange\b/i, suggestion: 'A clear returns and warranty page.' },
    T.hours, T.location, T.faq, T.about, T.reviews, T.contact,
  ],
  fitness: [
    { id: 'classes', label: 'Class or programme types', why: 'Answers "do they do pilates / HIIT / strength?".', re: /\bclass(es)?\b|\bprogram(me)?s?\b|\bsessions?\b/i, suggestion: 'A page per programme explaining what it is and who it suits.' },
    { id: 'schedule', label: 'Timetable and class times', why: 'Answers "early morning classes?" and "weekend sessions?".', re: /\btimetable\b|\bschedule\b|\b\d{1,2}(:\d\d|\.\d\d)?\s?(am|pm)\b/i, suggestion: 'A readable weekly timetable summary next to the booking widget.' },
    { id: 'beginners', label: 'Beginners and first visit', why: 'A very common question: "is it suitable for beginners?".', re: /\bbeginners?\b|\bfirst[- ](timer|class|visit|session)\b|\bno experience\b|\bwhat to (bring|expect)\b/i, suggestion: 'A "New here?" page: what to expect, what to bring, how to start.' },
    { id: 'trial', label: 'Trial or intro offer', why: 'Answers "is there a free or trial class?".', re: /\btrial\b|\bintro(ductory)? (offer|pack|class)\b|\bfirst class\b/i, suggestion: 'State the trial offer and price clearly.' },
    { id: 'coaches', label: 'Coaches and their credentials', why: 'Trust: people ask who the trainers are.', re: /\bcoach(es)?\b|\btrainers?\b|\binstructors?\b|\bcertified\b/i, suggestion: 'A team page with each coach\'s background and certifications.' },
    { id: 'membership', label: 'Membership terms', why: 'Answers "can I freeze or cancel?" and "is there a contract?".', re: /\bmembership\b.{0,80}\b(cancel|freeze|contract|commitment|terms)\b|\bno (lock-?in|contract)\b/i, suggestion: 'Explain membership options, commitment, freezing and cancellation.' },
    T.pricing, T.location, T.faq, T.reviews,
  ],
  food: [
    { id: 'menu', label: 'Menu with prices', why: 'Answers "what do they serve and how much?".', re: /\bmenu\b|(?:S\$|\$)\s?\d/i, suggestion: 'A text menu (not only a PDF or image) with prices.' },
    { id: 'reservations', label: 'Reservations', why: 'Answers "can I book a table?".', re: /\breserv(e|ation)s?\b|\bbook a table\b|\bwalk-?ins?\b/i, suggestion: 'Explain how to book and whether walk-ins are welcome.' },
    { id: 'dietary', label: 'Dietary options (halal, vegetarian)', why: 'A very common filter in Singapore searches.', re: /\bhalal\b|\bvegetarian\b|\bvegan\b|\bgluten\b|\bmuslim[- ]friendly\b/i, suggestion: 'State halal status and vegetarian or allergy options.' },
    { id: 'events', label: 'Private events and catering', why: 'Captures group and corporate searches.', re: /\bprivate (dining|events?|room)\b|\bcatering\b|\bbuyouts?\b|\bgroup bookings?\b/i, suggestion: 'A page for private events, groups or catering.' },
    T.hours, T.location, T.reviews, T.contact,
  ],
  beauty: [
    { id: 'treatments', label: 'Treatment menu', why: 'Answers "do they do X?".', re: /\btreatments?\b|\bservices?\b|\bfacials?\b/i, suggestion: 'A page per treatment: what it is, how long, who it suits.' },
    { id: 'first-visit', label: 'First visit and trial price', why: 'Answers "is there a first-trial offer?".', re: /\bfirst[- ](trial|visit|time)\b|\btrial\b|\bnew (clients?|customers?)\b/i, suggestion: 'State first-visit offers and what to expect.' },
    { id: 'aftercare', label: 'Suitability and aftercare', why: 'Answers "suitable for sensitive skin?" and "downtime?".', re: /\bsensitive\b|\baftercare\b|\bdowntime\b|\bside effects?\b|\bsuitable for\b/i, suggestion: 'Explain suitability, downtime and aftercare for each treatment.' },
    T.pricing, T.hours, T.location, T.faq, T.reviews,
  ],
  health: [
    { id: 'conditions', label: 'Conditions and services', why: 'Answers "do they treat X?".', re: /\btreat(s|ment|ing)?\b|\bconditions?\b|\bservices?\b/i, suggestion: 'A page per main service or condition treated.' },
    { id: 'doctors', label: 'Doctors and credentials', why: 'Trust: people ask who will treat them.', re: /\bdr\.?\s[A-Z]|\bdoctors?\b|\bphysiotherapists?\b|\bqualifications?\b|\bMBBS\b|\bregistered\b/i, suggestion: 'A team page with credentials and specialties.' },
    { id: 'insurance', label: 'Insurance, Medisave and CHAS', why: 'A key question for Singapore patients.', re: /\binsurance\b|\bmedisave\b|\bchas\b|\bclaims?\b|\bintegrated shield\b/i, suggestion: 'Explain what can be claimed and how.' },
    { id: 'appointments', label: 'Appointments and referrals', why: 'Answers "do I need a referral?" and "how do I book?".', re: /\bappointments?\b|\breferral\b|\bwalk-?in\b|\bbook\b/i, suggestion: 'Explain how to book and whether a referral is needed.' },
    T.pricing, T.hours, T.location, T.faq,
  ],
  education: [
    { id: 'levels', label: 'Levels and subjects', why: 'Answers "do they teach P5 maths?".', re: /\b(primary|secondary|P[1-6]|Sec\s?[1-5]|PSLE|O[- ]level|A[- ]level|IB|JC)\b/i, suggestion: 'A page per level or subject.' },
    { id: 'class-size', label: 'Class size and format', why: 'A common parent question.', re: /\bclass size\b|\bsmall[- ]group\b|\b\d+\s?(students|pax)\b|\bone[- ]to[- ]one\b|\b1:1\b/i, suggestion: 'State class sizes and format.' },
    { id: 'tutors', label: 'Tutors and qualifications', why: 'Trust: parents ask about tutors.', re: /\btutors?\b|\bteachers?\b|\bqualifications?\b|\bMOE\b|\bNIE\b/i, suggestion: 'A team page with each tutor\'s background.' },
    { id: 'results', label: 'Results and track record', why: 'Parents ask which centres get results.', re: /\bresults?\b|\bimprove(d|ment)\b|\bdistinctions?\b|\bA\*|\bgrades?\b/i, suggestion: 'Share results and testimonials.' },
    { id: 'trial', label: 'Trial lesson', why: 'Answers "is there a trial lesson?".', re: /\btrial\b/i, suggestion: 'State the trial lesson offer.' },
    T.pricing, T.location, T.faq,
  ],
  hospitality: [
    { id: 'rooms', label: 'Rooms and rates', why: 'Answers "what rooms, how much?".', re: /\brooms?\b|\bsuites?\b|(?:S\$|\$)\s?\d/i, suggestion: 'A page per room type with rates from.' },
    { id: 'amenities', label: 'Amenities', why: 'Answers "pool? gym? breakfast?".', re: /\bpool\b|\bgym\b|\bbreakfast\b|\bwi-?fi\b|\bamenities\b/i, suggestion: 'List amenities clearly.' },
    { id: 'policies', label: 'Check-in and policies', why: 'Answers "what time is check-in?" and "pets allowed?".', re: /\bcheck-?in\b|\bcheck-?out\b|\bcancellation\b|\bpets?\b/i, suggestion: 'State check-in times and key policies.' },
    T.location, T.faq, T.reviews,
  ],
  saas: [
    { id: 'features', label: 'Features and how it works', why: 'Answers "can it do X?".', re: /\bfeatures?\b|\bhow it works\b/i, suggestion: 'A features page in plain language.' },
    { id: 'plans', label: 'Plans and pricing', why: 'The most common buying question.', re: /\bplans?\b|\bpricing\b|\bper (user|month)\b|(?:S\$|US\$|\$)\s?\d/i, suggestion: 'A public pricing page.' },
    { id: 'integrations', label: 'Integrations', why: 'Answers "does it work with Xero / Shopify?".', re: /\bintegrat(es|ions?)\b|\bconnects? with\b|\bapi\b/i, suggestion: 'An integrations page.' },
    { id: 'security', label: 'Security and data location', why: 'A key question for business buyers.', re: /\bsecurity\b|\bpdpa\b|\bgdpr\b|\bencrypt|\bdata (is )?stored\b|\bsoc ?2\b|\biso 27001\b/i, suggestion: 'A security page covering data location and compliance.' },
    { id: 'trial', label: 'Free trial or demo', why: 'Answers "can I try it?".', re: /\bfree trial\b|\bbook a demo\b|\brequest a demo\b|\btry (it )?free\b/i, suggestion: 'Make the trial or demo offer clear.' },
    { id: 'customers', label: 'Customer stories', why: 'Evidence AI uses when comparing tools.', re: /\bcase stud(y|ies)\b|\bcustomer stories\b|\btrusted by\b/i, suggestion: 'Publish customer stories with results.' },
    T.faq,
  ],
  professional: [
    { id: 'services', label: 'Services in detail', why: 'Answers "do they do X?".', re: /\bservices?\b|\bwhat we do\b|\bsolutions\b/i, suggestion: 'A page per service.' },
    { id: 'who', label: 'Who you work with', why: 'Answers "do they work with startups / SMEs / my industry?".', re: /\b(startups?|smes?|small businesses|enterprises?|industries|clients include|we work with)\b/i, suggestion: 'State the clients and industries you serve.' },
    { id: 'process', label: 'How an engagement works', why: 'Reduces uncertainty for new clients.', re: /\bour process\b|\bhow (it|we) works?\b|\bsteps?\b|\bonboarding\b/i, suggestion: 'Explain the process from first call to delivery.' },
    { id: 'cases', label: 'Case studies and results', why: 'Evidence AI uses when recommending firms.', re: /\bcase stud(y|ies)\b|\bour work\b|\bportfolio\b|\bresults\b/i, suggestion: 'Publish case studies with outcomes.' },
    { id: 'fees', label: 'Fees or how pricing works', why: 'A common question even when fees vary.', re: /\bfees?\b|\bpricing\b|\bpackages?\b|(?:S\$|\$)\s?\d/i, suggestion: 'Give starting fees or explain how fees are set.' },
    T.about, T.faq, T.contact,
  ],
  home: [
    { id: 'services', label: 'Services list', why: 'Answers "do they do X?".', re: /\bservices?\b|\brepairs?\b|\binstallation\b|\bservicing\b/i, suggestion: 'A page per service.' },
    { id: 'areas', label: 'Areas covered', why: 'Answers "do they cover my area?".', re: /\bisland-?wide\b|\bareas? (we )?(cover|serve)\b|\bnorth|\beast|\bwest\b/i, suggestion: 'State areas covered.' },
    { id: 'warranty', label: 'Warranty or guarantee', why: 'A key trust question.', re: /\bwarranty\b|\bguarantee\b/i, suggestion: 'State your warranty terms.' },
    { id: 'response', label: 'Response time and same-day service', why: 'Answers "can they come today?".', re: /\bsame[- ]day\b|\b24\/7\b|\bemergency\b|\bwithin \d+ hours\b/i, suggestion: 'State typical response times.' },
    { id: 'licences', label: 'Licences and certifications', why: 'Trust: people ask if a contractor is licensed.', re: /\blicen[cs]ed?\b|\bcertified\b|\bBCA\b|\bregistered\b/i, suggestion: 'List licences and certifications in text.' },
    T.pricing, T.reviews, T.faq, T.contact,
  ],
};
BY_PROFILE.general = [
  { id: 'offer', label: 'What you offer', why: 'The basis of every AI description of a business.', re: /\bservices?\b|\bproducts?\b|\bwhat we do\b/i, suggestion: 'Explain clearly what you offer and for whom.' },
  T.pricing, T.about, T.faq, T.reviews, T.contact,
];

const STOP = new Set(['in', 'the', 'a', 'an', 'and', 'for', 'of', 'to', 'best', 'near', 'me', 'singapore', 'sg', 'online', 'buy', 'cheap', '&']);

export function analyseContentGaps(ctx: Ctx, crawl: SiteCrawl | undefined, search: SearchData | undefined): ContentGaps {
  const defs = BY_PROFILE[ctx.profile.id] ?? BY_PROFILE.general;
  // AI-visible text: raw HTML of key pages plus every crawled page. Hidden text: only after JavaScript.
  const raw = new Map<string, string>();
  ctx.pages.forEach((p) => raw.set(p.url, p.raw.text));
  crawl?.pages.filter((p) => p.isHtml && !p.challenged).forEach((p) => !raw.has(p.url) && raw.set(p.url, p.text));
  const rendered = new Map<string, string>();
  ctx.pages.forEach((p) => p.rendered && !p.challenged && rendered.set(p.url, p.rendered.text));
  const path = (u: string) => {
    const x = new URL(u).pathname;
    return x === '/' ? 'Homepage' : decodeURI(x);
  };

  const topics: ContentTopic[] = defs.map((d) => {
    const inRaw = [...raw].filter(([, t]) => d.re.test(t)).map(([u]) => u);
    // A topic found on many pages is usually in the menu or footer; still covered.
    if (inRaw.length) return { id: d.id, label: d.label, why: d.why, status: 'covered', pages: inRaw.slice(0, 4).map(path), suggestion: d.suggestion };
    const inRendered = [...rendered].filter(([, t]) => d.re.test(t)).map(([u]) => u);
    if (inRendered.length) return { id: d.id, label: d.label, why: d.why, status: 'hidden', pages: inRendered.slice(0, 4).map(path), suggestion: `${d.suggestion} It exists, but only appears after JavaScript runs, so most AI crawlers cannot see it.` };
    return { id: d.id, label: d.label, why: d.why, status: 'missing', pages: [], suggestion: d.suggestion };
  });

  // Search demand with no page targeting it: every meaningful word of the phrase missing from all titles/H1s.
  const targets = [
    ...ctx.pages.map((p) => `${p.raw.title} ${p.raw.h1.join(' ')} ${p.raw.metaDescription}`),
    ...(crawl?.pages.filter((p) => p.isHtml).map((p) => `${p.title} ${p.h1.join(' ')} ${p.metaDescription}`) ?? []),
  ].map((t) => t.toLowerCase());
  const stem = (w: string) => w.replace(/(es|s)$/, '');
  const covered = (phrase: string) => {
    const words = phrase.toLowerCase().split(/\s+/).filter((w) => !STOP.has(w) && w.length > 2).map(stem);
    return words.length > 0 && targets.some((t) => words.every((w) => t.includes(w)));
  };
  const keywordGaps = (search?.keywordIdeas ?? [])
    .filter((k) => (k.volume ?? 0) >= 30 && !covered(k.phrase))
    .slice(0, 10)
    .map((k) => ({ phrase: k.phrase, volume: k.volume, difficulty: typeof k.difficulty === 'number' ? k.difficulty : undefined }));

  return { topics, keywordGaps, pagesChecked: raw.size };
}
