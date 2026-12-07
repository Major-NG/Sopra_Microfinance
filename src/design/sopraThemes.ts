export type TemplateId = 'editorial' | 'fintech' | 'campus';
export type PaletteId = 'emeraude' | 'foret-pierre' | 'menthe-fintech' | 'sauge-sobre';
export type MockupScreen = 'public' | 'client' | 'admin' | 'ux-flows';
export type ViewportMode = 'desktop' | 'mobile';

export interface SopraPalette {
  id: PaletteId;
  name: string;
  subtitle: string;
  primaryDark: string;
  primaryHover: string;
  accent: string;
  softGreen: string;
  softGreenText: string;
  canvas: string;
  surface: string;
  surfaceAlt: string;
  border: string;
  ink: string;
  muted: string;
  statusSuccess: string;
  statusWarning: string;
  statusDanger: string;
}

export interface SopraTemplate {
  id: TemplateId;
  name: string;
  tagline: string;
  fontDisplayClass: string;
  fontBodyClass: string;
  radiusCard: string;
  radiusButton: string;
  heroLayout: 'editorial-split' | 'fintech-calculator' | 'campus-bold';
}

export const SOPRA_PALETTES: SopraPalette[] = [
  {
    id: 'emeraude',
    name: 'Émeraude Institutionnelle',
    subtitle: 'Sérieux bancaire · Vert forêt profond et gris froid',
    primaryDark: '#0F4C3A',
    primaryHover: '#0A382A',
    accent: '#156E54',
    softGreen: '#E8F3EE',
    softGreenText: '#0F4C3A',
    canvas: '#F5F7F6',
    surface: '#FFFFFF',
    surfaceAlt: '#EEF2F0',
    border: '#DCE3DF',
    ink: '#101815',
    muted: '#52605A',
    statusSuccess: '#15803D',
    statusWarning: '#B45309',
    statusDanger: '#B91C1C',
  },
  {
    id: 'foret-pierre',
    name: 'Forêt & Pierre Naturelle',
    subtitle: 'Chaleureux et organique · Vert pin et pierre claire',
    primaryDark: '#163C2B',
    primaryHover: '#0F2B1E',
    accent: '#276749',
    softGreen: '#EDF2EC',
    softGreenText: '#163C2B',
    canvas: '#F7F6F2',
    surface: '#FFFFFF',
    surfaceAlt: '#F0EFE9',
    border: '#E2E1DA',
    ink: '#1A1D1A',
    muted: '#5A6058',
    statusSuccess: '#15803D',
    statusWarning: '#B45309',
    statusDanger: '#B91C1C',
  },
  {
    id: 'menthe-fintech',
    name: 'Menthe Fintech',
    subtitle: 'Moderne et dynamique · Vert émeraude vif et ardoise',
    primaryDark: '#064E3B',
    primaryHover: '#053B2D',
    accent: '#047857',
    softGreen: '#ECFDF5',
    softGreenText: '#065F46',
    canvas: '#F4F7F9',
    surface: '#FFFFFF',
    surfaceAlt: '#EDF2F7',
    border: '#DCE3EA',
    ink: '#0F172A',
    muted: '#475569',
    statusSuccess: '#16A34A',
    statusWarning: '#D97706',
    statusDanger: '#DC2626',
  },
  {
    id: 'sauge-sobre',
    name: 'Sauge & Graphite',
    subtitle: 'Épuré et contemporain · Vert sauge foncé et papier neutre',
    primaryDark: '#1E3A2F',
    primaryHover: '#142921',
    accent: '#2F634D',
    softGreen: '#EEF3F0',
    softGreenText: '#1E3A2F',
    canvas: '#F6F7F7',
    surface: '#FFFFFF',
    surfaceAlt: '#ECEFEF',
    border: '#DFE4E1',
    ink: '#141816',
    muted: '#565E5A',
    statusSuccess: '#15803D',
    statusWarning: '#B45309',
    statusDanger: '#B91C1C',
  },
];

export const SOPRA_TEMPLATES: SopraTemplate[] = [
  {
    id: 'editorial',
    name: 'Clarté Éditoriale',
    tagline: 'Typographie Fraunces + Plus Jakarta Sans, lignes fines, posture institutionnelle rassurante',
    fontDisplayClass: 'font-display-editorial',
    fontBodyClass: 'font-body-clean',
    radiusCard: 'rounded-lg',
    radiusButton: 'rounded-md',
    heroLayout: 'editorial-split',
  },
  {
    id: 'fintech',
    name: 'Fintech Directe',
    tagline: 'Typographie Outfit + DM Sans, simulateur intégré en tête de page, lecture rapide des chiffres',
    fontDisplayClass: 'font-display-fintech',
    fontBodyClass: 'font-body-fintech',
    radiusCard: 'rounded-xl',
    radiusButton: 'rounded-lg',
    heroLayout: 'fintech-calculator',
  },
  {
    id: 'campus',
    name: 'Campus Moderne',
    tagline: 'Typographie Bricolage Grotesque, bloc d’accueil immersif vert foncé, orienté mobile & étudiants',
    fontDisplayClass: 'font-display-campus',
    fontBodyClass: 'font-body-clean',
    radiusCard: 'rounded-2xl',
    radiusButton: 'rounded-xl',
    heroLayout: 'campus-bold',
  },
];

export function roundFcfa(value: number): number {
  return Math.floor(value + 0.5);
}

export function calculateInterestFcfa(principal: number, days: number, ratePer10000For30Days = 1300): number {
  return roundFcfa((principal / 10000) * ratePer10000For30Days * (days / 30));
}

export function formatFcfa(amount: number): string {
  return `${Math.round(amount).toLocaleString('fr-FR')} FCFA`;
}

export const HERO_IMAGE_URL = '/src/assets/images/hero_sopra_students_1796578858309.jpg';
export const TRUST_IMAGE_URL = '/src/assets/images/sopra_mobile_trust_1796578859046.jpg';
