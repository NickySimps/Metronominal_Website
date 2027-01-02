/**
 * themeController.js
 * This module manages theme definitions and application.
 * NOTE: Ensure Three.js is loaded in your HTML before this script if using the global `THREE`.
 * e.g., <script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
 */
import * as SceneManager from './3D/threeDSceneManager.js'; // For accessing camera
import DOM from './domSelectors.js';
import AppState from './appState.js';
import ThreeDThemeManager from './3D/3dTheme.js'; // Import the new 3D theme manager
import { emitInteractionMotion } from './interactionMotion.js';
import { playThemeTransition } from './themeTransitions.js';
import { applySurface, mountSurfaceControls, loadSurfacePref } from './surfaceController.js';
import {
    initScrollFX,
    initCursorFX,
    initMagneticFocus,
    mountInteractionFxControls,
} from './interactionFx.js';
import { mount3DStageControls } from './theme3DStage.js';

const themes = {
    default: { // Pistachio Theme (unlabeled)
        '--Main': '#00b430', // Pistachio Green',
        '--Background': '#f3d5a5', // Warm Natural Wood Tone (matches track title wood)
        '--Accent': '#ffe0b2', // Warm Light Timber / Pale Peach Wood
        '--Highlight': '#a0faa0', // Light Green
        '--Alt1': '#4682b4', // Steel Blue
        '--Alt2': '#dc143c', // Crimson Red
        '--TextOnMain': '#000000', // White
        '--TextPrimary': '#333333', // Dark Gray
        '--TextSecondary': '#555555', // Medium Gray
        '--SubdivisionBeatColor': 'rgba(14, 75, 0, 0.85)', // OrangeRed for non-highlighted beat square (high contrast)
        '--HighlightedBeatColor': '#ffc471', // Light Orange', 
        '--ActiveBarBackground': 'rgb(255, 217, 248)', // Steel Blue with transparency
        '--BorderColor': 'transparent', // Set to transparent for flat look
        '--BorderRadius': '20px', // Slightly rounded
        '--font-family': '"Inter", sans-serif',
        '--text-shadow': '2px 2px 4px var(--Alt1)' // Added text shadow
    },
    dark: {
        '--Main': '#1c1c22', // Very Dark Gray (almost black)
        '--Background': '#0c0c0e', // Near Black
        '--Accent': '#fde047', // Bright Yellow
        '--Highlight': '#303038', // Dark Gray
        '--Alt1': '#00529b', // Dark Blue
        '--Alt2': '#4a4a5a', // Medium Dark Gray
        '--TextOnMain': '#ffffff', // Off-White
        '--TextPrimary': '#bbbbbb', // Light Gray
        '--TextSecondary': '#cccccc', // Very Light Gray
        '--SubdivisionBeatColor': '#ffffff', // OrangeRed for non-highlighted beat square (high contrast)
        '--HighlightedBeatColor': '#00ffff', // Cyan for highlighted beat square (high contrast)
        '--ActiveBarBackground': 'rgba(0, 82, 155, 0.5)', // Dark Blue with transparency
        '--BorderColor': 'var(--Accent)', // Set to transparent for flat look
        '--BorderRadius': '7px', // Sharper than default
        '--font-family': '"Roboto Mono", monospace',
        '--text-shadow': '0px 0px 0px var(--Accent)' // Added text shadow
    },
    synthwave: {
        '--Main': '#ff00ff', // Magenta
        '--Background': '#0f0241', // Deep Indigo/Dark Purple
        '--Accent': '#7b00ff', // Electric Purple
        '--Highlight': '#008090', // Teal
        '--Alt1': '#ff69b4', // Hot Pink
        '--Alt2': '#7b00ff', // Electric Purple (same as Accent)
        '--TextOnMain': '#37ff48', // White
        '--TextPrimary': '#eeeeee', // Black (often on lighter elements if any)
        '--TextSecondary': 'var(--Alt1)', // Very Dark Gray
        '--SubdivisionBeatColor': '#37ff48', // Green',
        '--HighlightedBeatColor': '#00ffff', // Cyan for highlighted beat square (high contrast)
        '--ActiveBarBackground': 'rgba(255, 105, 180, 0.5)', // Hot Pink with transparency
        '--BorderColor': 'var(--Alt1)', // Set to transparent for flat look
        '--BorderRadius': '50%', // For circular/pill shapes
        '--font-family': '"Press Start 2P", cursive',
        '--text-shadow': '0px 0px 10px var(--SubdivisionBeatColor)' // Added text shadow
    },
    gundam: {
        '--Main': '#ffd700', // Gundam Blue
        '--Background': '#e8e8e8', // Light Gray (Gundam White)
        '--Accent': '#cc0000', // Gundam Red
        '--Highlight': '#0050a0', // Gundam Yellow (Gold)
        '--Alt1': '#4a4a4a', // Dark Gray (Inner Frame/Details)
        '--Alt2': '#d04000', // Orange-Red (Thrusters/Accents)
        '--TextOnMain': '#141820', // Crisp Gunmetal Dark text on Gundam Yellow (#ffd700)
        '--TextPrimary': '#141820', // Crisp Gunmetal Dark text on Light Gray (#e8e8e8)
        '--TextSecondary': '#2d3542', // Slate Charcoal secondary text
        '--SubdivisionBeatColor': '#ff4500', // OrangeRed for non-highlighted beat square (high contrast)
        '--HighlightedBeatColor': '#37ff48', // Deep Sky Blue for highlighted beat square (high contrast)
        '--ActiveBarBackground': 'rgba(0, 80, 160, 0.5)', // Gundam Blue with transparency
        '--BorderColor': 'var(--Main)', // Set to transparent for flat look
        '--BorderRadius': '0px', // Hard squares
        '--font-family': '"Orbitron", sans-serif',
        '--text-shadow': '1px 1px 0px var(--Alt2)' // Added text shadow
    },
    helloKitty: {
        '--Main': '#ffaad5', // Vibrant Kawaii Hello Kitty Pink
        '--Background': '#ffdce9', // Soft Plush Blush Pink
        '--Accent': '#ff3366', // Bright Cherry Ribbon Pink/Red
        '--Highlight': '#66ccff', // Candy Sky Blue
        '--Alt1': '#ffeb70', // Sunny Buttercup Yellow (Nose/Bow accent)
        '--Alt2': '#ff5c99', // Deeper Berry Pink
        '--TextOnMain': '#3d0e24', // Deep berry-rose ink on Hello Kitty pink (>10:1 contrast)
        '--TextPrimary': '#330c1f', // Rich berry-charcoal on blush pink (>11:1 contrast)
        '--TextSecondary': '#6b2847', // Warm plum-rose secondary
        '--SubdivisionBeatColor': '#ff4500', // OrangeRed for non-highlighted beat square (high contrast)
        '--HighlightedBeatColor': '#ff007f', // Rose for highlighted beat square (high contrast)
        '--ActiveBarBackground': 'rgba(255, 136, 196, 0.55)', // Hello Kitty Pink with transparency
        '--BorderColor': 'transparent', // Set to transparent for flat look
        '--BorderRadius': '15px', // Cute and rounded
        '--font-family': '"Handlee", cursive',
        '--text-shadow': '0 1px 1px rgba(255, 240, 248, 0.65)' // Crisp readable edge on blush pink
    },
    beach: {
        '--Main': '#0077be', // Ocean Blue
        '--Background': '#f0e68c', // Sandy Beige
        '--Accent': '#ffcc00', // Sun Yellow
        '--Highlight': '#87ceeb', // Sky Blue
        '--Alt1': '#ff7f50', // Coral
        '--Alt2': '#20b2aa', // Light Sea Green / Turquoise
        '--TextOnMain': '#ffffff',
        '--TextPrimary': '#4a3b28', // Dark Sand/Driftwood
        '--TextSecondary': '#705c3b', // Medium Sand
        '--SubdivisionBeatColor': '#ffcc00', // OrangeRed for non-highlighted beat square (high contrast)
        '--HighlightedBeatColor': '#ff8c00', // Dark Orange for highlighted beat square (high contrast)
        '--ActiveBarBackground': 'rgba(73, 254, 242, 0.5)', // Sky Blue with transparency
        '--BorderColor': 'transparent', // Set to transparent for flat look
        '--BorderRadius': '10px', // Softly rounded
        '--font-family': '"Pacifico", cursive',
        '--text-shadow': '2px 1px 2px var(--Alt1)' // Added text shadow
    },
    iceCream: {
        '--Main': '#ffc0cb', // Strawberry Pink
        '--Background': '#eed2a4', // Soft Warm Golden Waffle Cone (high-contrast & readable)
        '--Accent': '#add8e6', // Pastel Blue (Blueberry/Mint)
        '--Highlight': '#ff69b4', // Hot Pink (Cherry/Raspberry swirl)
        '--Alt1': '#b5561a', // Caramelized Waffle Glaze
        '--Alt2': '#fff3c4', // Vanilla Custard Cream
        '--TextOnMain': '#2d1408', // Deep Espresso Chocolate on strawberry
        '--TextPrimary': '#2d1408', // Deep Espresso Chocolate on waffle cone (>10:1 contrast)
        '--TextSecondary': '#52270f', // Warm Milk Chocolate (>6.5:1 contrast)
        '--SubdivisionBeatColor': '#add8e6', // Blueberry Mint beat square
        '--HighlightedBeatColor': '#32cd32', // Lime Sherbet highlighted beat square
        '--ActiveBarBackground': 'rgba(181, 86, 26, 0.72)', // Toasted Caramel bar highlight
        '--BorderColor': 'transparent', // Set to transparent for flat look
        '--BorderRadius': '25px', // Scoopy and round
        '--font-family': '"Bubblegum Sans", cursive',
        '--text-shadow': '0 1px 0 rgba(255, 248, 232, 0.55)' // Crisp readable edge on waffle cone
    },
    tuxedo: { // Replaces Black
        '--Main': '#1a1a1a', // Very Dark Gray
        '--Background': '#f0f0f0', // Off-white
        '--Accent': '#c0c0c0', // Silver
        '--Highlight': '#333333', // Dark Gray
        '--Alt1': '#666666', // Medium Gray
        '--Alt2': '#b22222', // Firebrick Red - for strong accent/alert
        '--TextOnMain': '#ffffff',
        '--TextPrimary': '#ffffff',
        '--TextSecondary': '#333333',
        '--SubdivisionBeatColor': '#ffffff', // Gold - high contrast on dark
        '--HighlightedBeatColor': '#ff4500', // OrangeRed - distinct and high contrast
        '--ActiveBarBackground': 'rgba(51, 51, 51, 0.5)',
        '--BorderColor': '#4a4a4a',
        '--BorderRadius': '3px',
        '--font-family': '"Roboto Mono", monospace',
        '--text-shadow': '1px 1px 0px var(--Alt2)' // Added text shadow
    },
    pastel: { // Replaces White
        '--Main': '#ffe0e6', // Lighter Pink
        '--Background': '#ffffe0', // Lighter Pale Yellow
        '--Accent': '#e0f2f7', // Lighter Light Blue
        '--Highlight': '#e0ffe0', // Lighter Pale Green
        '--Alt1': '#f2e0f2', // Lighter Plum - muted purple
        '--Alt2': '#ff9980', // Lighter Tomato - for strong accent
        '--TextOnMain': '#8000ff', // Lighter Indigo
        '--TextPrimary': '#8000ff', // Lighter Indigo
        '--TextSecondary': '#c080ff', // Lighter Blue Violet
        '--SubdivisionBeatColor': '#f2e0f2', // Lighter Plum - high contrast on light
        '--HighlightedBeatColor': '#c080ff', // Lighter Blue Violet - distinct and high contrast
        '--ActiveBarBackground': 'rgba(200, 230, 240, 0.5)', // Lighter Light Blue with transparency
        '--BorderColor': 'transparent',
        '--BorderRadius': '15px',
        '--font-family': '"Inter", sans-serif',
        '--text-shadow': '0px 2px 2px var(--Alt2)' // Added text shadow
    },
    colorblind: { // Replaces Gray
        '--Main': '#0072B2', // Strong Blue
        '--Background': '#F0E442', // Yellowish Orange - high contrast with blue
        '--Accent': '#D55E00', // Orange-Red
        '--Highlight': '#009E73', // Bluish Green
        '--Alt1': '#CC79A7', // Reddish Purple
        '--Alt2': '#56B4E9', // Sky Blue
        '--TextOnMain': '#ffffff',
        '--TextPrimary': '#000000',
        '--TextSecondary': '#333333',
        '--SubdivisionBeatColor': '#E69F00', // Orange - high contrast
        '--HighlightedBeatColor': '#000000', // Black - distinct and high contrast
        '--ActiveBarBackground': 'rgba(0, 114, 178, 0.5)',
        '--BorderColor': '#0072B2',
        '--BorderRadius': '10px',
        '--font-family': '"Roboto Mono", monospace',
        '--text-shadow': '2px 2px 2px var(--Main)' // Added text shadow
    },
    hiVis: { // High Visibility Outdoor / Gig Mode Theme
        '--Main': '#eeff00', // Electric Neon Yellow
        '--Background': '#000000', // Pure Pitch Black
        '--Accent': '#00ff44', // Neon Lime Green
        '--Highlight': '#1a1a1a', // Dark Charcoal
        '--Alt1': '#00ffff', // Electric Cyan
        '--Alt2': '#ff0055', // Hot Neon Pink
        '--TextOnMain': '#000000', // Crisp Black Text on Yellow
        '--TextPrimary': '#ffffff', // High Contrast White
        '--TextSecondary': '#eeff00', // High Contrast Yellow
        '--SubdivisionBeatColor': '#00ff44', // Neon Green
        '--HighlightedBeatColor': '#eeff00', // Bright Yellow
        '--ActiveBarBackground': 'rgba(238, 255, 0, 0.45)',
        '--BorderColor': '#eeff00', // Bold High Vis Yellow Border
        '--BorderRadius': '4px',
        '--font-family': '"Roboto Mono", monospace',
        '--text-shadow': '0px 0px 8px #eeff00'
    },
    comicBook: { // Cel-Shaded Pop-Art Graphic Novel (from A Better Gallery metro.js)
        '--Main': '#d91e36',
        '--Background': '#fff7da',
        '--Accent': '#125cd8',
        '--Highlight': '#ffd428',
        '--Alt1': '#141418',
        '--Alt2': '#007b80',
        '--TextOnMain': '#ffffff',
        '--TextPrimary': '#141418',
        '--TextSecondary': '#2d2d36',
        '--SubdivisionBeatColor': '#125cd8',
        '--HighlightedBeatColor': '#ffd428',
        '--ActiveBarBackground': 'rgba(255, 212, 40, 0.45)',
        '--BorderColor': '#141418',
        '--BorderRadius': '2px',
        '--font-family': '"Inter", "Impact", sans-serif',
        '--text-shadow': 'none'
    },
    manga: { // High-Contrast Shonen Sumi-Ink & Vermilion
        '--Main': '#141418',
        '--Background': '#faf9f5',
        '--Accent': '#d41335',
        '--Highlight': '#24242b',
        '--Alt1': '#d41335',
        '--Alt2': '#4b4b57',
        '--TextOnMain': '#ffffff',
        '--TextPrimary': '#141418',
        '--TextSecondary': '#363640',
        '--SubdivisionBeatColor': '#141418',
        '--HighlightedBeatColor': '#d41335',
        '--ActiveBarBackground': 'rgba(212, 19, 53, 0.22)',
        '--BorderColor': '#141418',
        '--BorderRadius': '0px',
        '--font-family': '"Inter", "Yu Gothic", sans-serif',
        '--text-shadow': 'none'
    },
    arizonaTea: { // Iconic Pink & Turquoise Green Tea Can
        '--Main': '#b82d62',
        '--Background': '#d7f4ee',
        '--Accent': '#126e68',
        '--Highlight': '#f7b2ca',
        '--Alt1': '#9c6e11',
        '--Alt2': '#126e68',
        '--TextOnMain': '#ffffff',
        '--TextPrimary': '#0c2924',
        '--TextSecondary': '#1d453f',
        '--SubdivisionBeatColor': '#126e68',
        '--HighlightedBeatColor': '#d49b2a',
        '--ActiveBarBackground': 'rgba(247, 178, 202, 0.45)',
        '--BorderColor': '#9c6e11',
        '--BorderRadius': '14px',
        '--font-family': '"Georgia", serif',
        '--text-shadow': 'none'
    },
    nierAutomata: { // YoRHa Tactical HUD Parchment & Obsidian
        '--Main': '#454138',
        '--Background': '#dad4bb',
        '--Accent': '#b84a39',
        '--Highlight': '#c7c0a4',
        '--Alt1': '#57544a',
        '--Alt2': '#a33b2d',
        '--TextOnMain': '#f2ede0',
        '--TextPrimary': '#2b2822',
        '--TextSecondary': '#4d483d',
        '--SubdivisionBeatColor': '#57544a',
        '--HighlightedBeatColor': '#b84a39',
        '--ActiveBarBackground': 'rgba(184, 74, 57, 0.22)',
        '--BorderColor': '#454138',
        '--BorderRadius': '2px',
        '--font-family': '"Roboto Mono", "Inter", monospace',
        '--text-shadow': 'none'
    },
    evangelion01: { // Robot — NERV HQ Industrial Orange Controls on Vivid Unit-01 Royal Purple Hex Armor
        '--Main': '#e87214',
        '--Background': '#32165c',
        '--Accent': '#7dff3b',
        '--Highlight': '#f5952a',
        '--Alt1': '#c84b0c',
        '--Alt2': '#c92e1a',
        '--TextOnMain': '#120b1c',
        '--TextPrimary': '#f7f2ff',
        '--TextSecondary': '#dfceff',
        '--SubdivisionBeatColor': '#7dff3b',
        '--HighlightedBeatColor': '#ffb347',
        '--ActiveBarBackground': 'rgba(255, 140, 26, 0.22)',
        '--BorderColor': '#ff8c1a',
        '--BorderRadius': '4px',
        '--font-family': '"Orbitron", "Inter", sans-serif',
        '--text-shadow': 'none'
    },
    spiderMan: { // Spider — Manhattan Skyscraper Glass, Crimson & Cobalt Suit
        '--Main': '#c41624',
        '--Background': '#c9dcf0',
        '--Accent': '#123c8a',
        '--Highlight': '#d9202e',
        '--Alt1': '#164296',
        '--Alt2': '#12151f',
        '--TextOnMain': '#ffffff',
        '--TextPrimary': '#101828',
        '--TextSecondary': '#24324a',
        '--SubdivisionBeatColor': '#123c8a',
        '--HighlightedBeatColor': '#12151f',
        '--ActiveBarBackground': 'rgba(18, 60, 138, 0.24)',
        '--BorderColor': '#12151f',
        '--BorderRadius': '10px',
        '--font-family': '"Inter", sans-serif',
        '--text-shadow': 'none'
    }
};

function readableTextColor(background) {
    const hex = background.replace('#', '');
    const normalized = hex.length === 3 ? [...hex].map(value => value + value).join('') : hex;
    const channels = [0, 2, 4].map(index => Number.parseInt(normalized.slice(index, index + 2), 16) / 255)
        .map(value => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4);
    const luminance = 0.2126 * channels[0] + 0.7152 * channels[1] + 0.0722 * channels[2];
    const blackContrast = (luminance + 0.05) / 0.05;
    const whiteContrast = 1.05 / (luminance + 0.05);
    return blackContrast >= whiteContrast ? '#000000' : '#ffffff';
}

const RANDOM_THEME_STORAGE_KEY = 'randomThemePalette';
const SAVED_RANDOM_KEY = 'savedFavoriteRandomTheme';
const randomLocks = { palette: false, font: false, radius: false };

const RANDOM_FONTS = [
    '"Inter", sans-serif',
    '"Roboto Mono", monospace',
    '"Orbitron", sans-serif',
    '"Press Start 2P", cursive',
    '"Pacifico", cursive',
    '"Handlee", cursive',
    '"Bubblegum Sans", cursive'
];

const RANDOM_BORDER_RADII = [
    '0px',
    '4px',
    '8px',
    '15px',
    '25px',
    '50px'
];

function hslToHex(hue, saturation, lightness) {
    const saturationRatio = saturation / 100;
    const lightnessRatio = lightness / 100;
    const chroma = (1 - Math.abs(2 * lightnessRatio - 1)) * saturationRatio;
    const hueSegment = ((hue % 360) + 360) % 360 / 60;
    const secondComponent = chroma * (1 - Math.abs((hueSegment % 2) - 1));
    const [red, green, blue] = hueSegment < 1 ? [chroma, secondComponent, 0]
        : hueSegment < 2 ? [secondComponent, chroma, 0]
        : hueSegment < 3 ? [0, chroma, secondComponent]
        : hueSegment < 4 ? [0, secondComponent, chroma]
        : hueSegment < 5 ? [secondComponent, 0, chroma]
        : [chroma, 0, secondComponent];
    const match = lightnessRatio - chroma / 2;
    return `#${[red, green, blue].map(channel => Math.round((channel + match) * 255).toString(16).padStart(2, '0')).join('')}`;
}

function createRandomTheme(previous = null) {
    const hue = Math.floor(Math.random() * 360);
    const dark = Math.random() < 0.5;
    const roleHue = offset => (hue + offset) % 360;
    const background = hslToHex(roleHue(288), dark ? 34 : 44, dark ? 9 : 94);
    const highlight = hslToHex(roleHue(72), 92, dark ? 22 : 82);
    const main = hslToHex(roleHue(0), 96, dark ? 30 : 64);
    const accent = hslToHex(roleHue(144), 96, dark ? 24 : 80);
    const alt1 = hslToHex(roleHue(288), 96, dark ? 64 : 38);
    const alt2 = hslToHex(roleHue(216), 96, dark ? 32 : 62);
    const text = readableTextColor(background);

    // Randomize font, border radius, text shadow, and border color
    const font = RANDOM_FONTS[Math.floor(Math.random() * RANDOM_FONTS.length)];
    const borderRadius = RANDOM_BORDER_RADII[Math.floor(Math.random() * RANDOM_BORDER_RADII.length)];
    
    const shadowTypes = [
        'none',
        `0px 0px 8px ${accent}`,
        `2px 2px 0px ${alt2}`,
        `1px 1px 4px rgba(0,0,0,0.6)`,
        `0px 0px 12px ${main}`
    ];
    const textShadow = shadowTypes[Math.floor(Math.random() * shadowTypes.length)];

    const borderOptions = [
        'transparent',
        accent,
        main,
        alt1
    ];
    const borderColor = borderOptions[Math.floor(Math.random() * borderOptions.length)];

    const rolled = {
        ...themes.default,
        '--Main': main,
        '--Background': background,
        '--Accent': accent,
        '--Highlight': highlight,
        '--Alt1': alt1,
        '--Alt2': alt2,
        '--TextOnMain': readableTextColor(main),
        '--TextPrimary': text,
        '--TextSecondary': text,
        '--SubdivisionBeatColor': alt2,
        '--HighlightedBeatColor': main,
        '--ActiveBarBackground': `${alt2}80`,
        '--BorderColor': borderColor,
        '--BorderRadius': borderRadius,
        '--font-family': font,
        '--text-shadow': textShadow
    };
    if (previous) {
        if (randomLocks.palette) {
            for (const key of ['--Main', '--Background', '--Accent', '--Highlight', '--Alt1', '--Alt2', '--TextOnMain', '--TextPrimary', '--TextSecondary', '--SubdivisionBeatColor', '--HighlightedBeatColor', '--ActiveBarBackground', '--BorderColor']) {
                rolled[key] = previous[key];
            }
        }
        if (randomLocks.font) rolled['--font-family'] = previous['--font-family'];
        if (randomLocks.radius) rolled['--BorderRadius'] = previous['--BorderRadius'];
    }
    return rolled;
}

function saveRandomTheme(theme) {
    localStorage.setItem(RANDOM_THEME_STORAGE_KEY, JSON.stringify(theme));
}

function loadRandomTheme() {
    try {
        const saved = JSON.parse(localStorage.getItem(RANDOM_THEME_STORAGE_KEY));
        if (!saved || typeof saved !== 'object' || typeof saved['--Background'] !== 'string') return null;
        return { ...themes.default, ...saved };
    } catch {
        return null;
    }
}

function ensureRandomTheme(regenerate = false) {
    if (regenerate || !themes.random) {
        const previous = themes.random || loadRandomTheme();
        themes.random = regenerate ? createRandomTheme(previous) : previous || createRandomTheme();
        saveRandomTheme(themes.random);
    }
    return themes.random;
}

let mainContainerRef = null; // To store reference to the main 2D UI container
let surfaceControlsApi = { sync() {} };

function syncViewportHeight() {
    const h = Math.round(window.visualViewport?.height || window.innerHeight || 720);
    document.documentElement.style.setProperty('--app-vh', `${h}px`);
}

function syncThemeMenuPressed(themeName) {
    const menu = document.getElementById('theme-menu');
    if (!menu) return;
    menu.querySelectorAll('button[data-theme]').forEach(btn => {
        btn.setAttribute('aria-pressed', String(btn.dataset.theme === themeName));
    });
}

function mountRandomMixer(themeMenu) {
    if (!themeMenu || themeMenu.querySelector('.random-mixer')) return;
    const bar = document.createElement('div');
    bar.className = 'random-mixer';
    bar.setAttribute('role', 'group');
    bar.setAttribute('aria-label', 'Randomize mixer locks');

    for (const [key, label] of [['palette', 'Lock Color'], ['font', 'Lock Font'], ['radius', 'Lock Shape']]) {
        const btn = document.createElement('button');
        btn.type = 'button';
        btn.dataset.lockKey = key;
        btn.textContent = label;
        btn.setAttribute('aria-pressed', 'false');
        btn.addEventListener('click', () => {
            randomLocks[key] = !randomLocks[key];
            btn.setAttribute('aria-pressed', String(randomLocks[key]));
        });
        bar.appendChild(btn);
    }

    const saveFav = document.createElement('button');
    saveFav.type = 'button';
    saveFav.textContent = 'Save Roll';
    saveFav.addEventListener('click', () => {
        const current = themes.random || ensureRandomTheme();
        try {
            localStorage.setItem(SAVED_RANDOM_KEY, JSON.stringify(current));
            saveFav.textContent = 'Saved!';
            setTimeout(() => { saveFav.textContent = 'Save Roll'; }, 1600);
        } catch { /* ignore */ }
    });

    const loadFav = document.createElement('button');
    loadFav.type = 'button';
    loadFav.textContent = 'Load Roll';
    loadFav.addEventListener('click', () => {
        try {
            const saved = JSON.parse(localStorage.getItem(SAVED_RANDOM_KEY));
            if (!saved || !saved['--Background']) return;
            themes.random = { ...themes.default, ...saved };
            saveRandomTheme(themes.random);
            handleThemeSelection('random', { animate: true });
        } catch { /* ignore */ }
    });

    bar.append(saveFav, loadFav);
    themeMenu.appendChild(bar);
}

/**
 * Handles the selection of a theme, including switching to/from 3D mode.
 * @param {string} themeName - The name of the theme to apply.
 */
function handleThemeSelection(themeName, { animate = false } = {}) {
    if (!document.body) {
        console.error("Document body not found. Cannot apply theme.");
        return;
    }

    const themeJustBeforeThisCall = AppState.getCurrentTheme();

    // Remove previous theme classes from body
    const bodyClasses = Array.from(document.body.classList);
    bodyClasses.forEach(cls => {
        if (cls.endsWith('-theme') && cls !== `${themeName}-theme` && cls !== 'debug-mode') { // Keep debug-mode if present
            document.body.classList.remove(cls);
        }
    });

    // Add new theme class if not already present
    if (!document.body.classList.contains(`${themeName}-theme`)) {
        document.body.classList.add(`${themeName}-theme`);
    }
    document.body.dataset.plate = themeName;

    if (themeName === '3dRoom') {
        if (ThreeDThemeManager.isActive() && themeJustBeforeThisCall === '3dRoom') {
            // If '3dRoom' is selected again while already active, dispose and re-initialize for a clean state.
            ThreeDThemeManager.dispose();
        }
        ThreeDThemeManager.initialize(mainContainerRef); // Handles hiding mainContainerRef internally
    } else { // Switching to or staying in a 2D theme
        const wasPreviously3DManagerActive = ThreeDThemeManager.isActive(); // Check if renderer, etc., existed

        if (wasPreviously3DManagerActive) {
            // Save camera state before disposing 3D scene
            const camera = SceneManager.getCamera();
            if (camera) {
                AppState.setCameraPosition3D(camera.position);
                if (camera.userData.lookAtPoint) {
                    AppState.setCameraLookAtPoint3D(camera.userData.lookAtPoint);
                }
            }
            ThreeDThemeManager.dispose(); // Handles showing mainContainerRef internally
        }

        // Apply CSS variables for 2D themes
        const theme = themes[themeName] || themes.default;
        for (const [variable, value] of Object.entries(theme)) {
            document.documentElement.style.setProperty(variable, value);
        }
        const onBg = readableTextColor(theme['--Background']);
        document.documentElement.style.setProperty('--ReadableOnBackground', onBg);
        document.documentElement.style.setProperty('--ReadableOnHighlight', readableTextColor(theme['--Highlight']));
        document.documentElement.style.setProperty('--ReadableOnAlt2', readableTextColor(theme['--Alt2']));
        document.documentElement.style.setProperty('--ReadableOnMain', readableTextColor(theme['--Main']));
        document.documentElement.style.setProperty('--ReadableOnAccent', readableTextColor(theme['--Accent']));
        document.documentElement.style.setProperty('--ReadableOnAlt1', readableTextColor(theme['--Alt1']));
        document.body.style.colorScheme = onBg === '#000000' ? 'light' : 'dark';
        document.documentElement.style.backgroundColor = theme['--Background'];

        // If the logical theme state *before this call* was '3dRoom',
        // AND the 3D manager was actually active (renderer existed),
        // AND the new theme is a 2D theme, then we've switched from active 3D to 2D.
        if (themeJustBeforeThisCall === '3dRoom' && wasPreviously3DManagerActive && themeName !== '3dRoom') {
            document.dispatchEvent(new CustomEvent('switchedFrom3DTo2D'));
        }
    }

    localStorage.setItem('selectedTheme', themeName);
    AppState.setCurrentTheme(themeName); // Update AppState's current theme
    syncThemeMenuPressed(themeName);
    applySurface(document.body, themeName, loadSurfacePref());
    surfaceControlsApi.sync();

    console.log(`Theme applied by ThemeController: ${themeName}`);
    document.dispatchEvent(new CustomEvent('themeapplied', { detail: { themeName } }));
    if (animate && themeName !== '3dRoom') {
        playThemeTransition(themeName);
    }
}

const ThemeController = {
    applyTheme: (themeName) => {
        // Now delegates to handleThemeSelection which manages both 2D and 3D
        if (themeName === 'random') ensureRandomTheme();
        if (!themes[themeName] && themeName !== '3dRoom') {
            console.warn(`Theme "${themeName}" not found. Applying default.`);
            handleThemeSelection('default');
            return;
        }
        handleThemeSelection(themeName);
    },

    is3DSceneActive: () => {
        // Check if 3D manager is active AND current theme in AppState is '3dRoom'
        return ThreeDThemeManager.isActive() && AppState.getCurrentTheme() === '3dRoom';
    },

    initializeThemeControls: () => {
        syncViewportHeight();
        window.addEventListener('resize', syncViewportHeight, { passive: true });
        window.visualViewport?.addEventListener('resize', syncViewportHeight, { passive: true });

        mainContainerRef = document.querySelector('.main-container');
        if (!mainContainerRef) {
            // This is a critical element for hiding/showing UI.
            console.error('.main-container not found! Theme switching might not work correctly.');
        }

        // Palette popover: one compact button opens the theme grid.
        const themeMenuToggle = document.getElementById('theme-menu-toggle');
        const themeMenu = document.getElementById('theme-menu');
        const themeControls = document.querySelector('.theme-controls');
        if (themeControls && themeControls.parentElement !== document.body) {
            document.body.appendChild(themeControls);
        }
        const themeButtons = [...(themeMenu?.querySelectorAll('[data-theme]') || [])];
        themeButtons.forEach(button => {
            button.setAttribute('role', 'menuitem');
            const key = button.dataset.theme;
            if (!button.querySelector('.theme-swatch')) {
                const swatch = document.createElement('span');
                swatch.className = 'theme-swatch';
                swatch.setAttribute('aria-hidden', 'true');
                const swatchColor = key === 'random'
                    ? 'conic-gradient(cyan, magenta, yellow, cyan)'
                    : themes[key]?.['--Main'] || '#00b430';
                swatch.style.setProperty('--swatch-bg', swatchColor);
                button.prepend(swatch);
            }
            button.addEventListener('click', () => {
                const previousTheme = AppState.getCurrentTheme();
                if (key === 'random') ensureRandomTheme(true);
                handleThemeSelection(key, { animate: true });
                if (key && AppState.getCurrentTheme() === key
                    && (previousTheme !== key || key === 'random')) {
                    emitInteractionMotion(button, key === 'random' ? 'randomize' : 'theme');
                }
                // Keep the menu open so users can compare themes quickly; it closes via toggle, outside click, or Escape.
            });
        });

        mountRandomMixer(themeMenu);
        surfaceControlsApi = mountSurfaceControls(themeMenu, {
            getThemeName: () => AppState.getCurrentTheme() || 'default',
        });
        mountInteractionFxControls(themeMenu);
        mount3DStageControls(themeMenu);

        let focusBeforeMenu = null;
        const toggleThemeMenu = (open) => {
            if (!themeMenuToggle || !themeMenu) return;
            const wasOpen = !themeMenu.hidden;
            const show = open ?? themeMenu.hidden;
            if (show) {
                focusBeforeMenu = document.activeElement;
                document.dispatchEvent(new CustomEvent('floatingmenuopen', { detail: { source: 'theme' } }));
            }
            themeMenu.hidden = !show;
            themeControls?.classList.toggle('menu-open', show);
            themeMenuToggle.setAttribute('aria-expanded', String(show));
            const isOpen = !themeMenu.hidden;
            if (isOpen !== wasOpen && themeMenuToggle.getAttribute('aria-expanded') === String(isOpen)) {
                emitInteractionMotion(themeMenuToggle, isOpen ? 'open' : 'close');
            }
            if (show) requestAnimationFrame(() => themeButtons[0]?.focus());
            else if (focusBeforeMenu?.focus) focusBeforeMenu.focus();
        };
        document.addEventListener('floatingmenuopen', (e) => {
            if (e.detail?.source !== 'theme' && themeMenu && !themeMenu.hidden) {
                toggleThemeMenu(false);
            }
        });
        themeMenuToggle?.addEventListener('click', () => toggleThemeMenu());
        themeMenu?.addEventListener('keydown', (event) => {
            if (!['ArrowDown', 'ArrowUp', 'ArrowRight', 'ArrowLeft', 'Home', 'End'].includes(event.key)) return;
            if (event.target instanceof HTMLSelectElement || event.target instanceof HTMLInputElement) return;
            const focusables = [...themeMenu.querySelectorAll('button')];
            const idx = focusables.indexOf(document.activeElement);
            if (!focusables.length) return;
            event.preventDefault();
            let next = idx < 0 ? 0 : idx;
            if (event.key === 'Home') next = 0;
            else if (event.key === 'End') next = focusables.length - 1;
            else if (event.key === 'ArrowDown' || event.key === 'ArrowRight') next = (next + 1) % focusables.length;
            else next = (next - 1 + focusables.length) % focusables.length;
            focusables[next].focus();
        });
        document.addEventListener('click', (event) => {
            if (!themeMenu?.hidden && !event.target.closest('.theme-controls')) toggleThemeMenu(false);
        });
        document.addEventListener('keydown', (event) => {
            if (event.key === 'Escape') toggleThemeMenu(false);
        });

        // Load and apply saved theme or default on initialization
        const savedTheme = localStorage.getItem('selectedTheme');
        let themeToLoad = 'default'; 

        if (savedTheme === 'random') ensureRandomTheme();
        if (savedTheme && (themes[savedTheme] || savedTheme === '3dRoom')) { // If a valid theme (2D or 3D) is saved
            themeToLoad = savedTheme;
        }
        handleThemeSelection(themeToLoad, { animate: false });
        initScrollFX(document.getElementById('surface-texture'));
        initCursorFX();
        initMagneticFocus();
    },

    updatePlayheadVisuals: (containerIndex, barIndex, beatInBarWithSubdivisions, beatMultiplier) => {
        if (ThemeController.is3DSceneActive()) {
            ThreeDThemeManager.updatePlayheadVisuals(containerIndex, barIndex, beatInBarWithSubdivisions, beatMultiplier);
        }
    },

    clearAll3DVisualHighlights: () => {
        if (ThemeController.is3DSceneActive()) {
            ThreeDThemeManager.clearAllVisualHighlights();
        }
    },

    syncCurrentPageWithSelectedBar: () => {
        if (ThemeController.is3DSceneActive()) {
            return ThreeDThemeManager.syncCurrentPageWithSelectedBar();
        }
        return false; // Page did not change
    },

    /**
     * Rebuilds 3D measures. Typically called when bar settings change significantly.
     */
    rebuild3DMeasures: () => {
        if (ThemeController.is3DSceneActive()) {
            ThreeDThemeManager.rebuildMeasuresAndBeats();
        }
    },
    /**
     * Updates 3D control labels and rebuilds measures.
     * Call this after AppState changes that affect 3D display.
     * Renamed from update3DControlsPostStateChange for clarity.
     */
    update3DScenePostStateChange: () => {
        if (ThemeController.is3DSceneActive()) {
            ThreeDThemeManager.update3DScenePostStateChange();
        }
    }
};

export default ThemeController;