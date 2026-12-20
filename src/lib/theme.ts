export type AccentPresetId = 'violet' | 'cobalt' | 'orchid' | 'emerald' | 'coral' | 'indigo';
export type BubbleStyleId = 'pastel' | 'vibrant' | 'minimal';
export type GlassLevelId = 'off' | 'subtle' | 'frosted' | 'crystal';
export type FontScaleId = 'compact' | 'default' | 'large';
export type RoundnessId = 'classic' | 'rounded' | 'pillowy';
export type FontFamilyId = 'dm' | 'jakarta' | 'system';

export interface ThemePreferences {
  mode: 'light' | 'dark';
  accent: AccentPresetId;
  bubbleStyle: BubbleStyleId;
  glassLevel: GlassLevelId;
  fontScale: FontScaleId;
  roundness: RoundnessId;
  fontFamily: FontFamilyId;
  scene3d: boolean;
  cursorEffects: boolean;
  calmMotion: boolean;
}

export interface AccentPalette {
  id: AccentPresetId;
  label: string;
  main: string;
  light: string;
  dark: string;
  softLight: string;
  softDark: string;
  bubbleOutBg: string;
  bubbleOutBorder: string;
  threePrimary: number;
  threeSecondary: number;
  cursorPaletteLight: string[];
  cursorPaletteDark: string[];
}

export const ACCENT_PALETTES: Record<AccentPresetId, AccentPalette> = {
  violet: {
    id: 'violet',
    label: 'Electric Violet',
    main: '#7C1CFA',
    light: '#9F4FFF',
    dark: '#610ED1',
    softLight: '#F0E6FD',
    softDark: 'rgba(139, 44, 245, 0.28)',
    bubbleOutBg: 'linear-gradient(145deg, #efe4fd 0%, #e1cbf9 100%)',
    bubbleOutBorder: 'rgba(216, 180, 254, 0.5)',
    threePrimary: 0x8b2cf5,
    threeSecondary: 0xc59bff,
    cursorPaletteLight: ['#8b2cf5', '#a855f7', '#c084fc', '#e9d5ff', '#f472b6'],
    cursorPaletteDark: ['#c084fc', '#a855f7', '#8b5cf6', '#f0abfc', '#ffffff'],
  },
  cobalt: {
    id: 'cobalt',
    label: 'Ocean Cobalt',
    main: '#2563EB',
    light: '#5B8BFF',
    dark: '#1D4ED8',
    softLight: '#E8F0FE',
    softDark: 'rgba(37, 99, 235, 0.28)',
    bubbleOutBg: 'linear-gradient(145deg, #e7f0ff 0%, #cfe0ff 100%)',
    bubbleOutBorder: 'rgba(147, 197, 253, 0.55)',
    threePrimary: 0x2563eb,
    threeSecondary: 0x93c5fd,
    cursorPaletteLight: ['#2563eb', '#3b82f6', '#60a5fa', '#bae6fd', '#818cf8'],
    cursorPaletteDark: ['#93c5fd', '#60a5fa', '#3b82f6', '#e0f2fe', '#ffffff'],
  },
  orchid: {
    id: 'orchid',
    label: 'Rose Orchid',
    main: '#D91B80',
    light: '#F45AA8',
    dark: '#A81161',
    softLight: '#FDE8F3',
    softDark: 'rgba(217, 27, 128, 0.28)',
    bubbleOutBg: 'linear-gradient(145deg, #fde8f3 0%, #facce5 100%)',
    bubbleOutBorder: 'rgba(249, 168, 212, 0.55)',
    threePrimary: 0xd91b80,
    threeSecondary: 0xf9a8d4,
    cursorPaletteLight: ['#d91b80', '#ec4899', '#f472b6', '#fbcfe8', '#c084fc'],
    cursorPaletteDark: ['#f9a8d4', '#f472b6', '#ec4899', '#fce7f3', '#ffffff'],
  },
  emerald: {
    id: 'emerald',
    label: 'Emerald Mint',
    main: '#059669',
    light: '#10B981',
    dark: '#047857',
    softLight: '#E6F8F1',
    softDark: 'rgba(5, 150, 105, 0.28)',
    bubbleOutBg: 'linear-gradient(145deg, #e4f8f0 0%, #c6eedf 100%)',
    bubbleOutBorder: 'rgba(110, 231, 183, 0.5)',
    threePrimary: 0x059669,
    threeSecondary: 0x6ee7b7,
    cursorPaletteLight: ['#059669', '#10b981', '#34d399', '#a7f3d0', '#2dd4bf'],
    cursorPaletteDark: ['#6ee7b7', '#34d399', '#10b981', '#d1fae5', '#ffffff'],
  },
  coral: {
    id: 'coral',
    label: 'Sunset Coral',
    main: '#EA580C',
    light: '#FB823C',
    dark: '#C2410C',
    softLight: '#FFF0E6',
    softDark: 'rgba(234, 88, 12, 0.28)',
    bubbleOutBg: 'linear-gradient(145deg, #ffefe4 0%, #ffd9c0 100%)',
    bubbleOutBorder: 'rgba(253, 186, 116, 0.55)',
    threePrimary: 0xea580c,
    threeSecondary: 0xfdba74,
    cursorPaletteLight: ['#ea580c', '#f97316', '#fb923c', '#fed7aa', '#fb7185'],
    cursorPaletteDark: ['#fdba74', '#fb923c', '#f97316', '#ffedd5', '#ffffff'],
  },
  indigo: {
    id: 'indigo',
    label: 'Berry Indigo',
    main: '#4F46E5',
    light: '#7871F8',
    dark: '#3730A3',
    softLight: '#ECEBFF',
    softDark: 'rgba(79, 70, 229, 0.28)',
    bubbleOutBg: 'linear-gradient(145deg, #ecebff 0%, #d5d2ff 100%)',
    bubbleOutBorder: 'rgba(165, 180, 252, 0.55)',
    threePrimary: 0x4f46e5,
    threeSecondary: 0xa5b4fc,
    cursorPaletteLight: ['#4f46e5', '#6366f1', '#818cf8', '#c7d2fe', '#a855f7'],
    cursorPaletteDark: ['#a5b4fc', '#818cf8', '#6366f1', '#e0e7ff', '#ffffff'],
  },
};

export const DEFAULT_THEME_PREFS: ThemePreferences = {
  mode: 'light',
  accent: 'violet',
  bubbleStyle: 'pastel',
  glassLevel: 'frosted',
  fontScale: 'default',
  roundness: 'pillowy',
  fontFamily: 'dm',
  scene3d: true,
  cursorEffects: true,
  calmMotion: false,
};

const VALID_GLASS_LEVELS: GlassLevelId[] = ['off', 'subtle', 'frosted', 'crystal'];
const STORAGE_KEY = 'wechat_theme_prefs';

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  const full = clean.length === 3 ? clean.split('').map((c) => c + c).join('') : clean;
  const num = parseInt(full, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

export function loadThemePrefs(): ThemePreferences {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    const legacyMode = localStorage.getItem('harbor_theme');
    const legacy3d = localStorage.getItem('wechat_3d_fx');
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<ThemePreferences>;
      return {
        ...DEFAULT_THEME_PREFS,
        ...parsed,
        accent: parsed.accent && parsed.accent in ACCENT_PALETTES ? parsed.accent : 'violet',
        glassLevel:
          parsed.glassLevel && VALID_GLASS_LEVELS.includes(parsed.glassLevel)
            ? parsed.glassLevel
            : DEFAULT_THEME_PREFS.glassLevel,
      };
    }
    return {
      ...DEFAULT_THEME_PREFS,
      mode: legacyMode === 'dark' ? 'dark' : 'light',
      scene3d: legacy3d !== 'off',
      cursorEffects: legacy3d !== 'off',
    };
  } catch {
    return DEFAULT_THEME_PREFS;
  }
}

export function saveThemePrefs(prefs: ThemePreferences): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
    localStorage.setItem('harbor_theme', prefs.mode);
    localStorage.setItem('wechat_3d_fx', prefs.scene3d ? 'on' : 'off');
  } catch {
    // ignore storage errors
  }
}

export function applyThemePrefs(prefs: ThemePreferences): void {
  const root = document.documentElement;
  const palette = ACCENT_PALETTES[prefs.accent] || ACCENT_PALETTES.violet;

  root.classList.toggle('dark', prefs.mode === 'dark');
  root.classList.toggle('calm-motion', prefs.calmMotion);
  root.setAttribute('data-bubble-style', prefs.bubbleStyle);
  root.setAttribute('data-glass', prefs.glassLevel);

  root.style.setProperty('--accent-main', palette.main);
  root.style.setProperty('--accent-light', palette.light);
  root.style.setProperty('--accent-dark', palette.dark);
  root.style.setProperty('--accent-soft', prefs.mode === 'dark' ? palette.softDark : palette.softLight);
  root.style.setProperty('--bubble-out-bg', palette.bubbleOutBg);
  root.style.setProperty('--bubble-out-border', palette.bubbleOutBorder);

  const glassConfig: Record<GlassLevelId, { blur: string; saturate: string; panelA: string; panelB: string; cardA: string; cardB: string; border: string; shine: string }> =
    prefs.mode === 'dark'
      ? {
          off: { blur: '0px', saturate: '1', panelA: '0.95', panelB: '0.93', cardA: '1', cardB: '1', border: '0.18', shine: '0.09' },
          subtle: { blur: '8px', saturate: '1.15', panelA: '0.84', panelB: '0.78', cardA: '0.86', cardB: '0.78', border: '0.2', shine: '0.12' },
          frosted: { blur: '14px', saturate: '1.35', panelA: '0.68', panelB: '0.58', cardA: '0.66', cardB: '0.56', border: '0.26', shine: '0.18' },
          crystal: { blur: '22px', saturate: '1.6', panelA: '0.46', panelB: '0.36', cardA: '0.44', cardB: '0.32', border: '0.34', shine: '0.24' },
        }
      : {
          off: { blur: '0px', saturate: '1', panelA: '0.96', panelB: '0.94', cardA: '1', cardB: '1', border: '0.88', shine: '0.96' },
          subtle: { blur: '8px', saturate: '1.18', panelA: '0.86', panelB: '0.8', cardA: '0.88', cardB: '0.8', border: '0.82', shine: '0.92' },
          frosted: { blur: '14px', saturate: '1.4', panelA: '0.68', panelB: '0.56', cardA: '0.72', cardB: '0.58', border: '0.78', shine: '0.95' },
          crystal: { blur: '22px', saturate: '1.65', panelA: '0.46', panelB: '0.34', cardA: '0.48', cardB: '0.34', border: '0.86', shine: '1' },
        };
  const g = glassConfig[prefs.glassLevel] || glassConfig.frosted;
  root.style.setProperty('--glass-blur', g.blur);
  root.style.setProperty('--glass-saturate', g.saturate);
  root.style.setProperty('--glass-panel-a', g.panelA);
  root.style.setProperty('--glass-panel-b', g.panelB);
  root.style.setProperty('--glass-card-a', g.cardA);
  root.style.setProperty('--glass-card-b', g.cardB);
  root.style.setProperty('--glass-border-alpha', g.border);
  root.style.setProperty('--glass-shine-alpha', g.shine);

  const scaleMap: Record<FontScaleId, string> = {
    compact: '14.75px',
    default: '16px',
    large: '17.25px',
  };
  root.style.fontSize = scaleMap[prefs.fontScale] || '16px';

  const radiusMap: Record<RoundnessId, { panel: string; bubble: string }> = {
    classic: { panel: '14px', bubble: '14px' },
    rounded: { panel: '22px', bubble: '18px' },
    pillowy: { panel: '28px', bubble: '22px' },
  };
  root.style.setProperty('--panel-radius', radiusMap[prefs.roundness].panel);
  root.style.setProperty('--bubble-radius', radiusMap[prefs.roundness].bubble);

  const fontMap: Record<FontFamilyId, string> = {
    dm: '"DM Sans", ui-sans-serif, system-ui, sans-serif',
    jakarta: '"Plus Jakarta Sans", ui-sans-serif, system-ui, sans-serif',
    system: 'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, sans-serif',
  };
  root.style.setProperty('--active-body-font', fontMap[prefs.fontFamily] || fontMap.dm);
}
