import type { Check, Guide } from './types.js';
import type { Ctx } from './crawl.js';
import type { BusinessFacts } from './facts.js';

/**
 * Plain-English explanation, platform-aware steps and (where useful) a ready-to-paste snippet
 * for each kind of fix. Snippets are pre-filled with the client's own details.
 */

const json = (o: unknown) => JSON.stringify(o, null, 2);
const ldScript = (o: unknown) => `<script type="application/ld+json">\n${json(o)}\n</script>`;

function platformStep(ctx: Ctx, what: 'schema' | 'meta' | 'sitemap' | 'template'): string {
  const cms = ctx.platform.cms;
  if (cms === 'WordPress')
    return what === 'schema'
      ? 'On WordPress, Yoast or Rank Math can output the basics (Settings > Site representation / Local SEO). For anything they do not cover, paste the snippet into the site header with a plugin such as WPCode.'
      : what === 'meta'
        ? 'On WordPress, edit each page and fill in the Yoast or Rank Math "SEO title" and "Meta description" fields.'
        : what === 'sitemap'
          ? 'On WordPress, Yoast and Rank Math create a sitemap automatically (check it is switched on under the plugin\'s Sitemap settings).'
          : 'On WordPress, this is usually changed in the theme or page builder template.';
  if (cms === 'Shopify')
    return what === 'schema'
      ? 'On Shopify, most themes already output Product data; add the business block to theme.liquid (Online Store > Themes > Edit code) inside <head>.'
      : what === 'meta'
        ? 'On Shopify, edit each product, collection or page and fill in "Search engine listing" at the bottom.'
        : what === 'sitemap'
          ? 'Shopify creates /sitemap.xml automatically.'
          : 'On Shopify, this is changed in the theme code (Online Store > Themes > Edit code).';
  if (cms === 'Wix' || cms === 'Squarespace' || cms === 'Webflow')
    return what === 'schema'
      ? `In ${cms}, add the snippet through the site-wide custom code / header code injection setting.`
      : what === 'meta'
        ? `In ${cms}, open each page's SEO settings and fill in the title and description.`
        : what === 'sitemap'
          ? `${cms} creates a sitemap automatically; check it is enabled in the SEO settings.`
          : `In ${cms}, this is changed in the site or page settings.`;
  return what === 'schema'
    ? 'Your developer adds the snippet to the shared page template (inside <head>) so it appears on every page. It must be in the HTML the server sends, not added later by JavaScript or Google Tag Manager, because most AI crawlers do not run JavaScript.'
    : what === 'meta'
      ? 'Your developer adds the title and meta description to each page template, ideally filled from the page\'s own data (product name, category name).'
      : what === 'sitemap'
        ? 'Your developer generates /sitemap.xml from the site\'s list of pages and products, and updates it automatically when pages are added.'
        : 'Your developer changes the shared page template.';
}

function businessBlock(f: BusinessFacts) {
  const o: Record<string, unknown> = {
    '@context': 'https://schema.org',
    '@type': f.schemaType,
    '@id': `${f.url}#business`,
    name: f.name,
    url: f.url,
  };
  if (f.logo) o.logo = f.logo;
  if (f.logo && f.physical) o.image = f.logo;
  if (f.description) o.description = f.description;
  if (f.phones[0]) o.telephone = f.phones[f.phones.length > 1 && !f.physical ? 1 : 0];
  if (f.emails[0]) o.email = f.emails[0];
  if (f.street || f.postalCode)
    o.address = { '@type': 'PostalAddress', streetAddress: f.street ?? '[street and unit number]', addressLocality: 'Singapore', postalCode: f.postalCode ?? '[postal code]', addressCountry: 'SG' };
  if (f.physical) {
    o.openingHoursSpecification = [{ '@type': 'OpeningHoursSpecification', dayOfWeek: ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday'], opens: '[09:00]', closes: '[18:00]' }];
    o.priceRange = '[$$]';
  } else {
    if (f.phones[0] || f.emails[0]) o.contactPoint = { '@type': 'ContactPoint', contactType: 'customer service', ...(f.phones[0] ? { telephone: f.phones[0] } : {}), ...(f.emails[0] ? { email: f.emails[0] } : {}), areaServed: 'SG' };
    o.areaServed = { '@type': 'Country', name: 'Singapore' };
  }
  if (f.socials.length) o.sameAs = f.socials;
  return o;
}

export function guideFor(c: Check, ctx: Ctx, f: BusinessFacts): Guide | undefined {
  const cdn = ctx.platform.cdn;
  const sitemapUrl = ctx.sitemap.url ?? `${ctx.origin}/sitemap.xml`;
  const placeholders = 'Replace anything in [square brackets] with your real details before publishing, and remove lines that do not apply.';
  const multiLocation = f.phones.length > 2 && f.physical;

  switch (c.id) {
    case 'schema-present':
    case 'business-type':
    case 'business-details':
    case 'seo-schema':
      return {
        what: 'Structured data is a small block of code in the page that visitors never see. It states facts about your business (name, address, contact details, logo, social profiles) in a standard format that Google and AI assistants read directly, so they do not have to guess from the page design.',
        steps: [
          'Check the details in the snippet below; we filled them in from your website.',
          platformStep(ctx, 'schema'),
          multiLocation ? 'You have more than one location: use one block per location, each with its own address, phone and opening hours.' : '',
          'Do not add star ratings unless real customer reviews are shown on the site; Google does not allow businesses to mark up ratings about themselves.',
          'Test it with Google\'s Rich Results Test (search.google.com/test/rich-results) and the Schema Markup Validator (validator.schema.org).',
        ].filter(Boolean),
        snippet: { label: `Business details (${f.schemaType}), pre-filled from your website`, lang: 'html', code: ldScript(businessBlock(f)), note: placeholders },
      };
    case 'offer-schema': {
      const ecommerce = ['ecommerce', 'retail'].includes(ctx.profile.id);
      const code = ecommerce
        ? ldScript({ '@context': 'https://schema.org', '@type': 'Product', name: '[Product name]', image: '[https://... product photo]', description: '[Short description]', brand: { '@type': 'Brand', name: f.name }, offers: { '@type': 'Offer', price: '[12.90]', priceCurrency: 'SGD', availability: 'https://schema.org/InStock', url: '[https://... product page]' } })
        : ldScript({ '@context': 'https://schema.org', '@type': 'Service', name: '[Service name]', provider: { '@id': `${f.url}#business` }, areaServed: 'Singapore', offers: { '@type': 'Offer', price: '[from price]', priceCurrency: 'SGD' } });
      return {
        what: ecommerce
          ? 'Product structured data describes each product (name, photo, price, stock) in a standard format. It lets Google show price and availability in results and lets AI assistants quote your products accurately.'
          : 'Service and Offer structured data describe what you sell and from what price, so search engines and AI can answer "what do they offer" and "how much" with confidence.',
        steps: ecommerce
          ? ['Add one Product block to every product page, generated from the same product data the page already uses (so prices stay in sync).', ctx.platform.cms === 'Shopify' ? 'Most Shopify themes already do this; check with the Rich Results Test and switch it on if missing.' : platformStep(ctx, 'template'), 'Test a few product pages with the Rich Results Test.']
          : ['Add a block for each main service or package on its page.', platformStep(ctx, 'schema'), 'Test with the Rich Results Test.'],
        snippet: { label: ecommerce ? 'Product (one per product page)' : 'Service (one per main service)', lang: 'html', code, note: placeholders },
      };
    }
    case 'faq-schema':
    case 'faq-content':
      return {
        what: 'A FAQ answers the questions customers actually ask, in their words. AI assistants answer questions, so they favour pages that already contain clear question-and-answer pairs. FAQ structured data marks those pairs up in a machine-readable way.',
        steps: [
          'Collect 8 to 12 real questions from customer emails, WhatsApp and calls.',
          'Answer each in 1 to 3 plain sentences on a FAQ page (and on relevant product or service pages).',
          'Add the FAQ structured data below to the FAQ page, with the same questions and answers as the visible text.',
        ],
        snippet: { label: 'FAQ page structured data', lang: 'html', code: ldScript({ '@context': 'https://schema.org', '@type': 'FAQPage', mainEntity: ctx.profile.faqExamples.slice(0, 3).map((q) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: '[Your answer, exactly as shown on the page]' } })) }), note: 'The questions and answers must match what is visible on the page.' },
      };
    case 'robots-file':
    case 'answer-bots-robots':
    case 'training-bots':
      return {
        what: 'robots.txt is a small file at the root of your site that tells crawlers (Google, Bing, ChatGPT, Claude and others) what they may visit, and where your sitemap is. It is not required, but if it exists it must load correctly and must not block crawlers you want.',
        steps: [
          'Make sure yoursite/robots.txt loads directly with a 200 status (no redirects).',
          'Use the simple version below unless you have a reason to block specific areas.',
          c.id === 'training-bots' ? 'Blocking AI training crawlers (GPTBot, ClaudeBot, Google-Extended, CCBot) is a business choice. If you want AI models to know about your brand, allow them.' : 'Do not block the AI search crawlers (OAI-SearchBot, ChatGPT-User, Claude-SearchBot, PerplexityBot) or Googlebot and Bingbot.',
          cdn === 'Cloudflare' ? 'In Cloudflare, check that "Managed robots.txt" (under AI Crawl Control) is not adding blocks you do not want.' : '',
        ].filter(Boolean),
        snippet: {
          label: 'Recommended robots.txt',
          lang: 'text',
          code: `User-agent: *\n${ctx.platform.cms === 'WordPress' ? 'Disallow: /wp-admin/\nAllow: /wp-admin/admin-ajax.php' : 'Disallow:'}\n\nSitemap: ${sitemapUrl}`,
        },
      };
    case 'live-access':
      return {
        what: 'Many CDNs and firewalls now block AI crawlers by default, even when robots.txt allows them. A blocked crawler sees an error page instead of your content, so that AI assistant cannot read or cite you.',
        steps: cdn === 'Cloudflare'
          ? ['Log in to Cloudflare and open AI Crawl Control (or Security > Bots).', 'Set the AI search crawlers (OAI-SearchBot, ChatGPT-User, Claude-SearchBot, PerplexityBot) to Allow.', 'Check Security > WAF custom rules for any rule blocking these user agents.', 'Re-run this audit to confirm.']
          : [`Check your ${cdn ?? 'firewall, CDN or hosting'} bot settings for rules blocking AI crawlers.`, 'Allow the AI search crawlers listed in the audit.', 'Re-run this audit to confirm.'],
      };
    case 'bot-challenge':
      return {
        what: 'Some visits get a "please wait" or "checking your browser" page instead of your content. People wait for it to clear; crawlers do not. Whenever a crawler hits it, your site looks empty.',
        steps: [cdn === 'Cloudflare' ? 'In Cloudflare, check Security > Settings: turn off "Under Attack" mode and review Bot Fight Mode and rate limiting rules.' : `Review bot protection and rate limiting${cdn ? ` in ${cdn}` : ''}.`, ctx.platform.cms === 'WordPress' ? 'Check WordPress security plugins and any page "loader" or preloader plugin.' : 'Check for any page loader or waiting screen in the site itself.', 'Make sure verified crawlers (Googlebot, Bingbot, AI search crawlers) are allowed through.'],
      };
    case 'sitemap':
    case 'seo-sitemap':
      return {
        what: 'An XML sitemap is a list of every page you want search engines and AI crawlers to find. It matters most for sites with many products or pages that are not all linked from the menu.',
        steps: [platformStep(ctx, 'sitemap'), 'List only live, indexable pages (no redirects, errors or noindexed pages).', 'Add the Sitemap line below to robots.txt.', 'Submit the sitemap in Google Search Console and Bing Webmaster Tools.'],
        snippet: { label: 'Line to add to robots.txt', lang: 'text', code: `Sitemap: ${sitemapUrl}` },
      };
    case 'js-content':
    case 'hidden-facts':
    case 'booking-widget':
    case 'conflicting-facts':
    case 'seo-thin':
      return {
        what: 'Your server sends a page, and then JavaScript in the browser adds more content (products, prices, widgets). People see everything; most AI crawlers only read what the server sent. Content that only appears after JavaScript runs is invisible to them.',
        steps: [
          'Have the server include the important content (names, descriptions, prices, hours, contact details) in the HTML it sends. Developers call this server-side rendering.',
          'If that is not possible straight away, add a plain-text summary of the key details to each affected page.',
          'Use the "AI vs visitors" view in this audit to see exactly what is missing per page, then re-run to confirm.',
        ],
      };
    case 'titles':
    case 'seo-titles': {
      const t = (ctx.examples?.titleExample ?? `[What you offer] | ${f.name}`).replace(/"/g, '&quot;');
      return {
        what: 'The page title is the headline Google shows in search results and one of the strongest signals of what a page is about. Every page needs a unique one.',
        steps: [platformStep(ctx, 'meta'), 'Lead with what the page offers, then the brand. Keep it under 65 characters.', 'Use the Affected URLs list in the audit to work through each page.'],
        snippet: { label: 'Example title', lang: 'html', code: `<title>${t}</title>` },
      };
    }
    case 'meta-desc':
    case 'seo-meta':
      return {
        what: 'The meta description is the short summary Google often shows under your title in search results. A good one gets more clicks; without one, Google picks random text from the page.',
        steps: [platformStep(ctx, 'meta'), 'Write 120 to 155 characters per page: what it offers, for whom, and why to click.', 'Make each one unique.'],
        snippet: { label: 'Example', lang: 'html', code: `<meta name="description" content="${(f.description ?? `[What this page offers, who it is for and why to choose ${f.name}.]`).replace(/"/g, '&quot;').slice(0, 155)}">` },
      };
    case 'h1':
    case 'seo-h1':
      return {
        what: 'The H1 is the main heading of a page. Search engines and AI use it to understand the page\'s topic. Each page should have exactly one, with H2s for sections.',
        steps: [platformStep(ctx, 'template'), 'Make the page\'s main visible heading an H1 (often it is styled text or an H2 instead).', 'Turn any other H1s on the page into H2s.'],
        snippet: { label: 'Example', lang: 'html', code: `<h1>${ctx.examples?.offering ? ctx.examples.offering.replace(/^./, (x) => x.toUpperCase()) : '[What this page is about]'}</h1>` },
      };
    case 'alt-text':
    case 'seo-alt':
      return {
        what: 'Alt text is a short description of an image in the HTML. Search engines and AI cannot see images, so alt text is how they learn what a photo shows. It also helps visually impaired visitors.',
        steps: ['Add alt text to product, service, team and premises photos; skip purely decorative images.', 'Describe what is in the image in a few words, naturally.', platformStep(ctx, 'template')],
        snippet: { label: 'Example', lang: 'html', code: `<img src="[photo.jpg]" alt="[What the photo shows, e.g. the product or the place]">` },
      };
    case 'lang':
    case 'seo-lang':
      return { what: 'The language attribute tells browsers, search engines and screen readers which language the page is in.', steps: [platformStep(ctx, 'template')], snippet: { label: 'Change the opening html tag to', lang: 'html', code: '<html lang="en-SG">' } };
    case 'pricing':
      return { what: '"How much does it cost?" is one of the most common questions people ask AI. If your prices are not on the site, AI either says "contact them for a quote" or recommends a competitor whose prices it can see.', steps: [`Publish at least starting prices: ${ctx.profile.pricingGuide}.`, 'Put them in plain text on a pricing page and on the relevant product or service pages.'] };
    case 'hours':
      return { what: 'Opening hours answer questions like "open on Sundays?" or "open late tonight?". AI can only answer if the hours are written as text on your site.', steps: ['Write your hours in plain text on the contact page and in the footer.', 'Add them to your business structured data as well.'] };
    case 'location':
      return { what: 'Many searches are local ("near me", "in Tampines"). A clear address lets search engines and AI place you on the map and include you in local answers.', steps: ['Show the full address (street, unit, postal code) in plain text in the footer and on the contact page.', 'Mention the neighbourhood and nearest MRT.', 'Keep it identical to your Google Business Profile.'] };
    case 'contact':
      return { what: 'Contact details written as text (not only icons or images) can be read and repeated by search engines and AI.', steps: ['Show phone and email as text in the footer and on the contact page.'] };
    case 'key-pages':
      return { what: 'People and AI look for the same core pages on any site. Dedicated pages for each topic make the right answer easy to find and link to.', steps: ['Create the missing pages listed in the finding.', 'Link them from the main menu or footer.'] };
    case 'home-depth':
      return { what: 'AI builds its description of a business mostly from the homepage. Image-heavy homepages with little text leave it guessing.', steps: ['Add a short plain-text section: what you offer, who it is for, where you are and what makes you different.'] };
    case 'seo-broken':
      return { what: 'Broken pages return an error instead of content. Links to them are dead ends for visitors and waste the time search engines spend on your site.', steps: ['Open the Affected URLs list in the audit.', 'For each URL: restore the page, or redirect it (301) to the closest live page.', 'Update internal links that point to it.'] };
    case 'seo-redirects':
      return { what: 'When a link points at a URL that redirects, the browser and crawlers take an extra step. Chains of redirects slow things down and leak ranking value.', steps: ['Update menus, footers and in-content links to point straight at the final URL (see Affected URLs).', 'Replace redirect chains with a single redirect.'] };
    case 'seo-canonical':
      return { what: 'A canonical tag tells Google which URL is the main version of a page, so filters, tracking codes and duplicates do not compete with it.', steps: ['Add a self-referencing canonical tag to every page.', 'Only point a canonical at a different URL when the page really is a duplicate of it.', platformStep(ctx, 'template')], snippet: { label: 'Example (on each page, pointing to itself)', lang: 'html', code: `<link rel="canonical" href="${ctx.origin}/[this-page-path]">` } };
    case 'seo-noindex':
    case 'indexable':
      return { what: '"noindex" tells Google not to show a page in search results. It is useful for thank-you or admin pages, but a mistake on pages you want found.', steps: ['Check each page in Affected URLs.', 'Remove noindex from pages that should be found, or remove them from the sitemap if not.'] };
    case 'seo-variants':
      return { what: 'Your site can be typed in several ways (http or https, with or without www). All of them should land on one main version, or Google may index duplicates and visitors may hit errors.', steps: [cdn === 'Cloudflare' ? 'In Cloudflare, add a Redirect Rule sending the other versions to the main address with a 301 (permanent) redirect, and turn on "Always Use HTTPS".' : 'Set up permanent (301) redirects from every other version to the main address, at your host or CDN.', 'Test by typing each version into a browser.'] };
    case 'seo-duplicates':
      return { what: 'When several URLs show the same content, Google picks one to rank, and it may not be the one you want.', steps: ['Check the duplicate groups in Affected URLs.', 'If the pages should be different (e.g. category pages), make sure their content is in the HTML the server sends.', 'If they are true duplicates, point them at the main version with a canonical tag or redirect them.'] };
    case 'seo-depth':
    case 'seo-orphans':
    case 'seo-inlinks':
      return { what: 'Search engines find and rank pages through links. Pages that are buried deep, or that nothing links to, are crawled less and treated as less important.', steps: ['Link important pages from the menu, category pages or the homepage.', 'Add "related products" or "related services" links between pages.', 'Use Affected URLs to find the pages concerned.'] };
    case 'seo-speed':
    case 'seo-cwv':
    case 'seo-weight':
    case 'speed':
      return {
        what: 'Speed is measured by how fast the main content appears (LCP), how responsive the page is (INP) and how much it jumps around while loading (CLS). Slow mobile pages rank lower and lose visitors.',
        steps: ['Compress and resize images, and serve them as WebP.', 'Lazy-load images further down the page.', 'Remove or delay scripts the page does not need straight away (chat widgets, trackers).', cdn ? `Enable caching in ${cdn} for pages and images.` : 'Use page caching and a CDN.', 'Reserve space for images and banners so the page does not jump.'],
      };
    case 'seo-mobile':
      return { what: 'The viewport tag tells phones to show the page at mobile size. Without it, phones display a zoomed-out desktop page.', steps: [platformStep(ctx, 'template')], snippet: { label: 'Add inside <head> on every page', lang: 'html', code: '<meta name="viewport" content="width=device-width, initial-scale=1">' } };
    case 'seo-https':
    case 'https':
      return { what: 'HTTPS encrypts the connection. Insecure (http://) images or scripts on an https page trigger browser warnings and can be blocked.', steps: ['Change any http:// links to images, scripts and styles to https://.', cdn === 'Cloudflare' ? 'Turn on "Always Use HTTPS" and "Automatic HTTPS Rewrites" in Cloudflare.' : 'Redirect all http traffic to https.'] };
    case 'seo-hsts':
      return { what: 'HSTS is a security header that tells browsers to always use HTTPS for your site.', steps: [cdn === 'Cloudflare' ? 'In Cloudflare: SSL/TLS > Edge Certificates > HTTP Strict Transport Security (HSTS) > Enable.' : 'Ask your host or developer to add the header below.'], snippet: { label: 'Header', lang: 'text', code: 'Strict-Transport-Security: max-age=31536000; includeSubDomains' } };
    case 'seo-urls':
      return { what: 'Short, lowercase, hyphenated URLs are easier to read, share and rank.', steps: ['Use this format for new pages.', 'Only change existing URLs if you also set up 301 redirects from the old ones.'] };
    case 'canonical':
      return guideFor({ ...c, id: 'seo-canonical' }, ctx, f);
    case 'og':
      return { what: 'Open Graph tags control the title, description and image shown when a page is shared on social media or messaging apps, and are read by some AI tools.', steps: [platformStep(ctx, 'meta')], snippet: { label: 'Add inside <head>', lang: 'html', code: `<meta property="og:title" content="[Page title]">\n<meta property="og:description" content="[Page description]">\n<meta property="og:image" content="${f.logo ?? '[https://... share image, 1200x630]'}">` } };
    default:
      return undefined;
  }
}
