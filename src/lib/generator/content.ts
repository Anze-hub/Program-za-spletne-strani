import { z } from 'zod';
import { industryLabel } from '../slovenia';
import type { SiteStyle } from '../constants';

export const PLACEHOLDER_RE = /\[\[([^\]]{1,120})\]\]/g;

export const siteContentSchema = z.object({
  businessName: z.string().max(200),
  tagline: z.string().max(300),
  heroTitle: z.string().max(200),
  heroSubtitle: z.string().max(500),
  aboutTitle: z.string().max(120),
  about: z.string().max(3000),
  servicesTitle: z.string().max(120),
  services: z.array(z.object({ title: z.string().max(150), description: z.string().max(600) })).max(12),
  contactTitle: z.string().max(120),
  contactIntro: z.string().max(600),
  contact: z.object({
    address: z.string().max(300),
    phone: z.string().max(100),
    email: z.string().max(200),
    hours: z.string().max(300),
  }),
  ctaLabel: z.string().max(60),
  footerNote: z.string().max(300),
});

export type SiteContent = z.infer<typeof siteContentSchema>;

export function ph(label: string) {
  return `[[${label}]]`;
}

/** Contact details always come from the verified record; missing values become placeholders. */
export function verifiedContact(b: { address: string | null; postal_code: string | null; city: string | null; phone: string | null; email: string | null }) {
  const addr = [b.address, [b.postal_code, b.city].filter(Boolean).join(' ')].filter(Boolean).join(', ');
  return {
    address: addr || ph('Address'),
    phone: b.phone || ph('Phone number'),
    email: b.email || ph('Email address'),
    hours: ph('Opening hours'),
  };
}

/**
 * Deterministic draft built only from verified data (used when no AI provider is configured,
 * or when the user chooses template mode). Everything unknown is a visible placeholder.
 */
export function templateContent(
  b: { name: string; industry: string | null; activity_description: string | null; municipality: string | null; city: string | null; address: string | null; postal_code: string | null; phone: string | null; email: string | null },
  verifiedServices: string[],
): SiteContent {
  const place = b.municipality || b.city;
  const industry = b.industry ? industryLabel(b.industry) : null;
  const services = verifiedServices.length
    ? verifiedServices.slice(0, 6).map((s) => ({ title: s, description: ph(`Short description of ${s}`) }))
    : [1, 2, 3].map((i) => ({ title: ph(`Service ${i}`), description: ph(`Description of service ${i}`) }));
  return {
    businessName: b.name,
    tagline: industry && place ? `${industry} · ${place}` : place || industry || ph('Tagline'),
    heroTitle: b.name,
    heroSubtitle: ph('One sentence on what makes this business special'),
    aboutTitle: 'About us',
    about: b.activity_description
      ? `${b.name}${place ? ` operates in ${place}` : ''}. Registered activity: ${b.activity_description}. ${ph('Add the story of the business, team and experience')}`
      : `${ph('Add the story of the business, team and experience')}`,
    servicesTitle: 'Services',
    services,
    contactTitle: 'Contact',
    contactIntro: 'Get in touch with us.',
    contact: verifiedContact(b),
    ctaLabel: 'Contact us',
    footerNote: `© ${new Date().getFullYear()} ${b.name}`,
  };
}

export function countPlaceholders(c: SiteContent): string[] {
  const all = JSON.stringify(c).match(PLACEHOLDER_RE) ?? [];
  return Array.from(new Set(all.map((s) => s.slice(2, -2))));
}

export interface StyleTheme {
  label: string;
  bg: string;
  surface: string;
  text: string;
  muted: string;
  accent: string;
  accentText: string;
  heading: string;
  body: string;
  radius: string;
  heroBg: string;
  fontsHref: string;
}

export const THEMES: Record<SiteStyle, StyleTheme[]> = {
  modern: [
    { label: 'Indigo', bg: '#ffffff', surface: '#f5f7fb', text: '#0f172a', muted: '#475569', accent: '#4f46e5', accentText: '#ffffff', heading: "'Inter', sans-serif", body: "'Inter', sans-serif", radius: '14px', heroBg: 'linear-gradient(135deg,#eef2ff 0%,#ffffff 60%)', fontsHref: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;600;800&display=swap' },
    { label: 'Teal', bg: '#ffffff', surface: '#f0fdfa', text: '#0f172a', muted: '#475569', accent: '#0d9488', accentText: '#ffffff', heading: "'Inter', sans-serif", body: "'Inter', sans-serif", radius: '14px', heroBg: 'linear-gradient(135deg,#ccfbf1 0%,#ffffff 65%)', fontsHref: 'https://fonts.googleapis.com/css2?family=Inter:wght@400;600;800&display=swap' },
  ],
  minimalist: [
    { label: 'Mono', bg: '#ffffff', surface: '#fafafa', text: '#111111', muted: '#555555', accent: '#111111', accentText: '#ffffff', heading: "'DM Sans', sans-serif", body: "'DM Sans', sans-serif", radius: '0px', heroBg: '#ffffff', fontsHref: 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&display=swap' },
    { label: 'Sand', bg: '#fbfaf7', surface: '#f3f0e8', text: '#1c1b18', muted: '#6b665c', accent: '#1c1b18', accentText: '#fbfaf7', heading: "'DM Sans', sans-serif", body: "'DM Sans', sans-serif", radius: '2px', heroBg: '#fbfaf7', fontsHref: 'https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700&display=swap' },
  ],
  luxury: [
    { label: 'Noir & Gold', bg: '#0c0b09', surface: '#16140f', text: '#f4efe4', muted: '#b8ae98', accent: '#c9a55a', accentText: '#0c0b09', heading: "'Playfair Display', serif", body: "'Lato', sans-serif", radius: '2px', heroBg: 'radial-gradient(ellipse at top,#2a2418 0%,#0c0b09 70%)', fontsHref: 'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@500;700&family=Lato:wght@400;700&display=swap' },
    { label: 'Emerald', bg: '#08130f', surface: '#0f1f19', text: '#eef5f1', muted: '#a3b8ad', accent: '#d4b26a', accentText: '#08130f', heading: "'Playfair Display', serif", body: "'Lato', sans-serif", radius: '2px', heroBg: 'radial-gradient(ellipse at top,#163a2d 0%,#08130f 70%)', fontsHref: 'https://fonts.googleapis.com/css2?family=Playfair+Display:wght@500;700&family=Lato:wght@400;700&display=swap' },
  ],
  corporate: [
    { label: 'Navy', bg: '#ffffff', surface: '#f1f5f9', text: '#0b1f3a', muted: '#4b5d75', accent: '#0b4fa3', accentText: '#ffffff', heading: "'Source Sans 3', sans-serif", body: "'Source Sans 3', sans-serif", radius: '6px', heroBg: 'linear-gradient(90deg,#0b1f3a 0%,#123a6b 100%)', fontsHref: 'https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400;600;700&display=swap' },
    { label: 'Slate', bg: '#ffffff', surface: '#f4f4f5', text: '#18181b', muted: '#52525b', accent: '#b91c1c', accentText: '#ffffff', heading: "'Source Sans 3', sans-serif", body: "'Source Sans 3', sans-serif", radius: '6px', heroBg: 'linear-gradient(90deg,#18181b 0%,#3f3f46 100%)', fontsHref: 'https://fonts.googleapis.com/css2?family=Source+Sans+3:wght@400;600;700&display=swap' },
  ],
  creative: [
    { label: 'Sunset', bg: '#fffaf5', surface: '#fff1e6', text: '#2b1a12', muted: '#7a5a48', accent: '#f0542d', accentText: '#ffffff', heading: "'Space Grotesk', sans-serif", body: "'Space Grotesk', sans-serif", radius: '24px', heroBg: 'linear-gradient(120deg,#ffd6a5 0%,#ffadad 50%,#fffaf5 100%)', fontsHref: 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;700&display=swap' },
    { label: 'Electric', bg: '#0e0b1f', surface: '#1a1535', text: '#f5f3ff', muted: '#bcb4e6', accent: '#a3e635', accentText: '#0e0b1f', heading: "'Space Grotesk', sans-serif", body: "'Space Grotesk', sans-serif", radius: '24px', heroBg: 'linear-gradient(120deg,#4c1d95 0%,#0e0b1f 70%)', fontsHref: 'https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@400;500;700&display=swap' },
  ],
};
