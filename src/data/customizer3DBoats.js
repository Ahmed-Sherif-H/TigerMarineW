import { getAvailableColors } from './customizerColors';
import { resolveCustomizerKey } from './customizerConfig';

const ORIGINAL_PARTS = ['upholestry', 'tubeDecoration', 'tube', 'fiberglass', 'sideFender', 'deckFloor'];

const ORIGINAL_LABELS = {
  upholestry: 'Upholstery',
  tubeDecoration: 'Tube Decoration',
  tube: 'Tube',
  fiberglass: 'Fiberglass',
  sideFender: 'Side Fender',
  deckFloor: 'Deck Floor',
};

const originalColors = () => {
  const next = {};
  ORIGINAL_PARTS.forEach((key) => {
    const colors = getAvailableColors(key);
    const hasBeige = colors.includes('Beige');
    next[key] = colors.filter((color) => !(color === 'Baige' && hasBeige));
  });
  return next;
};

export const INFINITY_280_3D = {
  id: 'infinity-280',
  title: 'Infinity 280',
  subtitle: 'Customize your boat',
  modelUrl: '/glb-test/test-web.glb',
  missingMessage: 'The Infinity 280 3D model could not be found. Please refresh and try again.',
  lookStorageKey: 'tm-infinity-280-studio-look-v3',
  draft: false,
  noindex: true,
  cloneMaterials: false,
  partMode: 'material',
  parts: ['fiberglass', 'deckFloor', 'upholestry'],
  colors: {
    fiberglass: ['White', 'Dark Gray', 'Black'],
    deckFloor: ['Beige', 'Black', 'Brown', 'Gray'],
    upholestry: ['Beige', 'Black', 'Brown', 'Dark Red', 'Gray', 'White'],
  },
  defaults: {
    upholestry: 'Beige',
    tubeDecoration: 'White',
    tube: 'Black',
    fiberglass: 'White',
    sideFender: 'Black',
    deckFloor: 'Beige',
  },
  partMatch: {
    upholestry: /cushion|upholst|havan/i,
    tubeDecoration: /tube decoration|decoration|accent/i,
    tube: /^(black)$/i,
    fiberglass: /^(white)$/i,
    sideFender: /fender|black - matt|black \[imported\]/i,
    deckFloor: /teak|deck|foat/i,
  },
  labels: {
    fiberglass: 'Fiberglass',
    deckFloor: 'Floor',
    upholestry: 'Upholstery',
  },
  callouts: [
    { key: 'upholestry', side: 'left', left: 0.055, top: 0.38 },
    { key: 'fiberglass', side: 'right', left: 0.88, top: 0.26 },
    { key: 'deckFloor', side: 'right', left: 0.89, top: 0.62 },
  ],
  resolveBackModel: (models) =>
    (models || []).find((model) => String(model.name || '').replace(/\s+/g, '').toLowerCase() === 'infinity280'),
};

export const TL650_3D = {
  id: 'tl650',
  title: 'TopLine 650',
  subtitle: 'Customize your boat',
  modelUrl: '/glb-test/tl650-web.glb?v=10',
  missingMessage: 'The TopLine 650 3D model could not be found. Please refresh and try again.',
  lookStorageKey: 'tm-tl650-studio-look-v1',
  draft: false,
  noindex: false,
  cloneMaterials: true,
  partMode: 'material',
  bowAsTube: false,
  performance: {
    logDepth: false,
    maxPixelRatio: 2,
    doubleSide: false,
    frustumCulled: true,
    shadows: 'parts',
  },
  partMatch: {
    fiberglass: /^tm_fiberglass_/i,
    deckFloor: /^tm_deckFloor_/i,
    sideFender: /^tm_sideFender_/i,
    tubeDecoration: /^tm_tubeDecoration_/i,
    tube: /^tm_tube_/i,
    upholestry: /^tm_upholestry_/i,
  },
  parts: ORIGINAL_PARTS,
  colors: originalColors(),
  defaults: {
    deckFloor: 'Beige',
    sideFender: 'Gray',
    tubeDecoration: 'Black',
    fiberglass: 'White',
    tube: 'White',
    upholestry: 'Beige',
  },
  labels: ORIGINAL_LABELS,
  callouts: [
    { key: 'upholestry', side: 'left', left: 0.055, top: 0.22 },
    { key: 'tubeDecoration', side: 'left', left: 0.045, top: 0.46 },
    { key: 'tube', side: 'left', left: 0.07, top: 0.72 },
    { key: 'fiberglass', side: 'right', left: 0.88, top: 0.20 },
    { key: 'sideFender', side: 'right', left: 0.91, top: 0.46 },
    { key: 'deckFloor', side: 'right', left: 0.89, top: 0.72 },
  ],
  resolveBackModel: (models) =>
    (models || []).find((model) => resolveCustomizerKey(model.name) === 'TL650'),
};

export const TL650_3D_CUSTOMIZER_PATH = '/customizer/topline-650';
export const TL650_3D_DRAFT_PATH = '/customizer-draft-3d/tl650';

export function get3DCustomizerBoat(modelName) {
  const collapsed = String(modelName || '').replace(/\s+/g, '').toLowerCase();
  const key = String(resolveCustomizerKey(modelName) || '').replace(/\s+/g, '').toLowerCase();
  if (key === 'tl650' || collapsed === 'topline650') return TL650_3D;
  if (collapsed === 'infinity280') return INFINITY_280_3D;
  return null;
}
