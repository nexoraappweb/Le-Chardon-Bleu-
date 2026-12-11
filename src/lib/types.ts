export type Kind = 'widget' | 'format' | 'style' | 'color' | 'ambiance';

export interface CatalogItem {
  id: string; kind: Kind; label: string; description: string; emoji: string;
  meta: { hex?: string; w?: number; h?: number; needsImage?: boolean; needsText?: boolean };
  active: boolean; sort: number;
}
export interface Offer {
  id: string; name: string; tagline: string; price_cents: number; compare_cents: number | null; badge: string;
  popular: boolean; max_widgets: number; variants: boolean; features: string[]; provisional: boolean; sort: number;
}
export interface Testimonial { id: string; author: string; source: string; stars: number; body: string; verified: boolean }
export interface Faq { id: string; question: string; answer: string }

export interface PublicData {
  settings: Record<string, string | number | boolean>;
  texts: Record<string, string>;
  catalog: CatalogItem[];
  offers: Offer[];
  testimonials: Testimonial[];
  faqs: Faq[];
  assets: Record<string, string>;
  devMode: boolean;
  stripeEnabled: boolean;
  storeMode: string;
}

export interface Placement { zoom: number; x: number; y: number }

export interface Answers { sun?: boolean; ownPhotos?: boolean; dayNight?: boolean }

export interface Config {
  widgets: string[];
  format: string;
  style: string;
  color: string;
  ambiance: string;
  answers: Answers;
  customText: string;
  placements: Record<string, Placement>;
  offerId: string | null;
}

export interface Discount { label: string; percent: number; expiresAt: string; consumed: boolean; expired: boolean }
