import { readFileSync } from "node:fs";
import postcss from "postcss";
import type { AtRule, ChildNode, Container, Declaration, Rule } from "postcss";
import type { Plugin } from "vite";

// The "bahia-corporate" preview theme, derived from the app's own stylesheet instead of written by hand.
//
// The app is dark and its stylesheet has ~200 literal dark colours. Rewriting them for a light theme by hand
// would be a second stylesheet to keep in step with the first. This reads src/index.css and emits ONLY the
// declarations whose colours change (dark surfaces -> light surfaces, white-on-dark -> slate-on-white, the
// blue accent -> the brand blue), each rule scoped under html[data-theme-preview="bahia-corporate"]. The default
// theme is never touched, the preview cannot go stale when index.css changes, and none of it is loaded unless the
// preview is switched on (virtual:bahia-corporate-generated.css is imported lazily).

const PREVIEW_ATTRIBUTE = "data-theme-preview";
const PREVIEW_NAME = "bahia-corporate";
const SCOPE = `html[${PREVIEW_ATTRIBUTE}="${PREVIEW_NAME}"]`;

// Literal dark surfaces of index.css -> the light tokens declared in src/theme/bahiaCorporate.css.
const HEX: Record<string, string> = {
  "#0A0A0C": "var(--bg-app)",
  "#0E0E11": "var(--bg-surface)",
  "#131316": "var(--bg-surface)",
  "#0F0F12": "var(--bg-subtle)",
  "#15151A": "var(--bg-field)",
  "#17171B": "var(--bg-field)",
  "#1B1B20": "var(--bg-chip)",
  "#1A1A1F": "var(--bg-hover)",
  "#222228": "var(--border-subtle)",
  "#2A2A31": "var(--border-strong)",
  "#2E2E36": "var(--border-strong)",
  // Text and strokes that were white or near white.
  "#FFFFFF": "var(--text-primary)",
  "#F5F5F7": "var(--text-primary)",
  "#B4B4BC": "var(--text-secondary)",
  "#9A9AA2": "var(--text-tertiary)",
  "#8A8A93": "var(--text-quiet)",
  // The accent and the status tones: darker where they are text, so they keep their contrast on white.
  "#0A84FF": "var(--brand-primary)",
  "#1480F0": "var(--brand-primary-hover)",
  "#6CB4FF": "var(--accent-text)",
  "#8FD0FF": "var(--accent-text)",
  "#30D158": "var(--success)",
  "#8BE5A4": "var(--success-soft)",
  "#FF9F0A": "var(--warning)",
  "#FFC15C": "var(--warning-soft)",
  "#FF6B5E": "var(--brand-accent)",
};

const SLATE = "15, 23, 42";
const BRAND = "0, 56, 209";
const TEXT_PROPERTIES = new Set(["color", "fill", "stroke", "caret-color", "text-decoration-color", "-webkit-text-fill-color"]);
const RGB = /rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*(?:,\s*([\d.]+)\s*)?\)/g;
const HEX6 = /#[0-9A-Fa-f]{6}\b/g;

const alpha = (value: number): string => String(Math.round(value * 1000) / 1000);

// One colour channel triple, as the light theme wants it.
function mapRgb(property: string, r: number, g: number, b: number, a: number): string {
  const shadow = property === "box-shadow" || property === "filter" || property === "text-shadow";

  if (r === 255 && g === 255 && b === 255) {
    // White glass over dark -> slate ink over white. Text keeps its strength; fills and lines get a touch more.
    return `rgba(${SLATE}, ${alpha(TEXT_PROPERTIES.has(property) ? a : Math.min(1, a * 1.15))})`;
  }

  if (r === 0 && g === 0 && b === 0) {
    // Black shadows and scrims are far too heavy on a light page.
    return `rgba(${SLATE}, ${alpha(shadow ? a * 0.3 : a * 0.7)})`;
  }

  if (r === 10 && g === 132 && b === 255) {
    return `rgba(${BRAND}, ${alpha(a)})`;
  }

  if (Math.max(r, g, b) < 48) {
    // A translucent dark panel (the command bar, the drawer glass) becomes a translucent white one.
    return `rgba(255, 255, 255, ${alpha(Math.max(a, 0.8))})`;
  }

  return `rgba(${r}, ${g}, ${b}, ${alpha(a)})`;
}

export function mapColors(property: string, value: string): string {
  return value
    .replace(RGB, (whole, r: string, g: string, b: string, a?: string) => mapRgb(property, Number(r), Number(g), Number(b), a === undefined ? 1 : Number(a)) || whole)
    .replace(HEX6, (hex) => HEX[hex.toUpperCase()] ?? hex);
}

// The page-level rules (:root, html, body) are the theme's tokens, written by hand in bahiaCorporate.css.
const PAGE_SELECTOR = /^(:root|html|body)$/;

function scoped(selector: string): string {
  const trimmed = selector.trim();

  if (trimmed === ":root" || trimmed === "html") {
    return SCOPE;
  }

  if (trimmed === "body") {
    return `${SCOPE} body`;
  }

  return `${SCOPE} ${trimmed}`;
}

// The at-rules (media queries...) a rule is inside, outermost first. Keyframes and font faces are not restyled.
function ancestry(rule: Rule): AtRule[] | null {
  const chain: AtRule[] = [];

  for (let parent: Rule["parent"] = rule.parent; parent !== undefined && parent.type !== "root"; parent = parent.parent) {
    if (parent.type !== "atrule") {
      return null;
    }

    const at = parent;

    if (/keyframes|font-face/i.test(at.name)) {
      return null;
    }

    chain.unshift(at);
  }

  return chain;
}

export function themePreviewCss(source: string): string {
  const root = postcss.parse(source);
  const out = postcss.root();
  // media/supports wrappers are opened once per distinct condition and reused, so the output stays compact.
  const wrappers = new Map<string, Container>();

  const wrapperFor = (chain: AtRule[]): Container => {
    let parent: Container = out;
    let key = "";

    for (const at of chain) {
      key += `@${at.name} ${at.params}|`;

      let existing = wrappers.get(key);

      if (existing === undefined) {
        existing = postcss.atRule({ name: at.name, params: at.params });
        parent.append(existing as ChildNode);
        wrappers.set(key, existing);
      }

      parent = existing;
    }

    return parent;
  };

  root.walkRules((rule: Rule) => {
    const chain = ancestry(rule);

    if (chain === null) {
      return;
    }

    const selectors = rule.selectors;
    const pageRule = selectors.every((selector) => PAGE_SELECTOR.test(selector.trim()));
    const changed: Declaration[] = [];

    rule.each((node) => {
      if (node.type !== "decl") {
        return;
      }

      // Custom properties of the page rules are the tokens; everywhere else they carry colours like any other value.
      if (pageRule && node.prop.startsWith("--")) {
        return;
      }

      const mapped = mapColors(node.prop, node.value);

      if (mapped !== node.value) {
        changed.push(postcss.decl({ prop: node.prop, value: mapped, important: node.important }));
      }
    });

    if (changed.length === 0) {
      return;
    }

    const copy = postcss.rule({ selectors: selectors.map(scoped) });

    changed.forEach((decl) => copy.append(decl));
    wrapperFor(chain).append(copy);
  });

  return `/* Generated from src/index.css by vite/themePreview.ts. Do not edit. */\n${out.toString()}\n`;
}

const VIRTUAL_ID = "virtual:bahia-corporate-generated.css";

export function themePreviewPlugin(stylesheet: string): Plugin {
  const resolved = `\0${VIRTUAL_ID}`;

  return {
    name: "devlife-theme-preview",
    resolveId: (id) => (id === VIRTUAL_ID ? resolved : null),
    load(id) {
      if (id !== resolved) {
        return null;
      }

      this.addWatchFile(stylesheet);

      return themePreviewCss(readFileSync(stylesheet, "utf8"));
    },
    handleHotUpdate({ file, server }) {
      if (file === stylesheet) {
        const module = server.moduleGraph.getModuleById(resolved);

        return module === undefined ? undefined : [module];
      }

      return undefined;
    },
  };
}
