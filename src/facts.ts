import type { Ctx } from './crawl.js';

/** Business details found on the site, used to pre-fill code snippets in the fix guides. */
export interface BusinessFacts {
  name: string;
  url: string;
  description?: string;
  logo?: string;
  phones: string[];
  emails: string[];
  street?: string;
  postalCode?: string;
  socials: string[];
  schemaType: string;
  physical: boolean;
}

const SOCIAL = /^https?:\/\/(www\.)?(facebook\.com|instagram\.com|tiktok\.com|linkedin\.com|youtube\.com|x\.com|twitter\.com|pinterest\.com|xiaohongshu\.com)\/(?!sharer|share|intent|dialog|plugins)[^?#]+/i;
const STREET = /(\d{1,4}[A-Za-z]?\s+[A-Z][A-Za-z0-9'’.\- ]{2,50}?(?:\s*,?\s*#\d{1,3}-\d{1,4}[A-Za-z]?)?)\s*,?\s*(?:Singapore|S)\s*\(?(\d{6})\)?/;

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, '');

/** "+65 8870 0217" / "6289 4933" -> "+65-8870-0217" */
export function e164sg(p: string): string {
  const d = p.replace(/\D/g, '').replace(/^65(?=\d{8}$)/, '');
  return d.length === 8 ? `+65-${d.slice(0, 4)}-${d.slice(4)}` : p.trim();
}

export function extractFacts(ctx: Ctx, name: string): BusinessFacts {
  const pages = ctx.pages;
  const both = pages.flatMap((p) => [p.raw, ...(p.rendered ? [p.rendered] : [])]);
  const uniq = <T,>(a: T[]) => [...new Set(a)];
  const phones = uniq(both.flatMap((p) => p.facts.phone).map(e164sg)).slice(0, 3);
  const emails = uniq(both.flatMap((p) => p.facts.email).map((e) => e.toLowerCase()).filter((e) => !/example|sentry|wixpress|@2x|\.(png|jpe?g|webp)$/i.test(e))).slice(0, 2);
  let street: string | undefined, postalCode: string | undefined;
  for (const p of both) {
    const m = p.text.match(STREET);
    if (m) {
      street = m[1].replace(/\s+/g, ' ').replace(/\s*,\s*$/, '').trim();
      postalCode = m[2];
      break;
    }
  }
  const socials = uniq(both.flatMap((p) => p.links.map((l) => l.href)).filter((h) => SOCIAL.test(h)).map((h) => h.replace(/\/$/, '')))
    .filter((h) => !/\/(p|reel|watch|status|posts|video)\//i.test(h))
    .slice(0, 6);
  // Logo: an image whose alt or file name matches the brand, preferring ones in the header.
  const home = pages[0].rendered ?? pages[0].raw;
  const brand = norm(name);
  const imgs = [...home.imgs].sort((a, b) => Number(b.inHeader) - Number(a.inHeader));
  const logo =
    imgs.find((i) => brand.length >= 3 && (norm(i.alt) === brand || norm(i.alt).includes(brand)))?.src ??
    imgs.find((i) => i.inHeader && /logo/i.test(i.src + ' ' + i.alt))?.src ??
    imgs.find((i) => /logo/i.test(i.src) && !/partner|client|cert|award|payment|visa|master/i.test(i.src))?.src;
  return {
    name,
    url: `${ctx.origin}/`,
    description: pages[0].raw.metaDescription || pages[0].rendered?.metaDescription || undefined,
    logo,
    phones,
    emails,
    street,
    postalCode,
    socials,
    schemaType: ctx.profile.schemaTypes[0],
    physical: ctx.profile.physical,
  };
}
