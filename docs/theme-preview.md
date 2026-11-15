# Theme "bahia-corporate" (default since Sprint 28.5)

The light theme in the corporate palette (royal blue, white, action red, yellow detail) is now the **default look of the
whole app**. The original dark theme is still there, one switch away. Nothing about persistence, the sync engine or
accounts is involved.

## Switching

```js
window.toggleThemePreview(true)    // corporate theme (the default), no reload
window.toggleThemePreview(false)   // the original dark theme, no reload
```

The choice is `localStorage["devlife.theme.preview"]`: absent or `"bahia-corporate"` is the corporate theme, `"dark"` is the
original. `index.html` sets `<html data-theme-preview="bahia-corporate">` before the first paint (no flash). The key
belongs to the browser, not the learner: `localOwnership` leaves it alone when another user signs in.

## Brand

- The logo is `images/unigcb.png` (Uni Grupo Casas Bahia), used **everywhere**: the sidebar, the login page and the browser tab
  (`public/favicon.png`, the "U" emblem, legible at 16-32 px). `src/assets/brand/unigcb.png` is the same image cropped to its content (it has a
  transparent background, so it sits on any surface; on the dark theme it gets a white plate). `components/brand/BrandLogo.tsx` is the one component.
- Login: the left panel is the institutional blue; logo and name ("UNIGCB") are one centred signature with a short yellow rule.
- Blue is the navigation (the active item is solid blue), the secondary buttons, the login panel and the welcome banner; red is
  the single call to action (the primary button) and the "in review" nodes of the graph; white is the surface; yellow is a detail.
- **Buttons keep every effect** (orbiting ring, shine sweep on hover, glow, press). Only the variables change, never the animation:
  the secondary buttons are blue with a **red** arc, the red button has a **blue** arc, so the ring stays visible on both.
  `subtle` buttons have no ring by design (as before).

## How it is built (and why)

| piece | what it is |
|---|---|
| `src/theme/bahiaCorporate.css` | the **tokens** (`--brand-primary #0038D1`, `--brand-accent #E51E2B`, `--brand-subtle #FFD000`, `--bg-app #F4F7FC`, `--bg-surface #FFFFFF`, `--border-subtle #E2E8F0`, `--text-primary #0F172A`, `--text-secondary #475569`, plus derived surfaces), the app's own tokens pointed at them, the mascot styles, and the few places the app paints with inline styles |
| `vite/themePreview.ts` | a Vite plugin that **generates** the rest from `src/index.css`: every declaration with a dark literal colour (about 200) is rewritten for light and emitted under `html[data-theme-preview=...]`. It cannot go stale when `index.css` changes, and there is no second stylesheet to keep in step |
| `src/platform/theme/themePreview.ts` | the choice, the attribute, `window.toggleThemePreview`, `useThemePreview()`. The stylesheets are part of the main bundle (imported in `main.tsx`); every rule is scoped to the attribute |
| `src/theme/brand.css` | the logo and the login signature (both themes) |
| `src/components/mascot/MascotSpotlight.tsx` | the mascot: `hero` (home banner), `empty-state` (Conflict Center with no conflicts) and `achievement` (a completed lesson). Renders only in the corporate theme |
| `src/assets/mascot/` | drop `cb-hero.png`, `cb-congrats.png` (and optionally `cb-empty.png`) here; `.webp`/`.svg` work too. Until then each variant shows a labelled dashed slot, never a broken image |

Colour use: the **red is only the primary button** (the one thing to do on a screen) and the "in review" nodes of the
graph; **blue** is selection and the institution; **yellow** is a detail (XP bar, the mascot's card), never text or a surface.

## Verified

- `npx tsc -b`, `eslint`, `npm run test:contract` pass (contrast: every text/surface pair of the palette meets WCAG AA 4.5:1; white on red and on blue too).
- Browser, real login on a test stack: a fresh browser (no key) opens corporate; the logo and favicon load; `toggleThemePreview(false)` gives the dark theme with the logo on a plate and `(true)` brings it back; no horizontal overflow at 1440, 1100, 820, 560, 390 and 320 (login, home, graph, concept, review).
- Button hover measured on the real elements (pointer confirmed on top): background and border change, the ring animates (`btn-orbit`), the shine sweeps (120% to -20%), the press scales to 0.985; same on the red and the blue buttons.

## To judge

- Long sessions: dark ink on a bright page is more tiring at night; the dark theme is one call away.
- Mascot: the slots are still dashed placeholders until `cb-hero.png` / `cb-congrats.png` are added to `src/assets/mascot/`.
- Debt: the inline-style overrides in `bahiaCorporate.css` (`[style*="rgb(19, 19, 22)"]`...) exist because `theme/colors.ts` and the graph's SVG attributes are literals; turning those into tokens removes them.
