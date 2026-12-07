---
name: Antigravity Skin
description: Obsidian-and-porcelain Windows desktop theme gallery anchored by a cobalt-indigo prism accent and live interactive client previews.
colors:
  cobalt-prism: "#4c5ce6"
  cobalt-prism-deep: "#3f4fd8"
  cobalt-prism-light: "#4856e0"
  cobalt-prism-text: "#94a5ff"
  cobalt-prism-tint: "#eceeff"
  obsidian-ground: "#0a0c10"
  obsidian-surface: "#12151d"
  obsidian-elevated: "#171c27"
  obsidian-raised: "#1a1f2c"
  obsidian-field: "#0e1118"
  frost-ink: "#f3f5fa"
  slate-muted: "#9aa4bc"
  porcelain-ground: "#f6f7fa"
  porcelain-surface: "#ffffff"
  porcelain-raised: "#eceff6"
  charcoal-ink: "#111521"
  charcoal-muted: "#525c73"
  danger-ink: "#ffb8ac"
  warning-ink: "#ffe0a3"
typography:
  display:
    fontFamily: "\"Bricolage Grotesque\", \"Noto Sans SC\", \"PingFang SC\", \"Microsoft YaHei UI\", sans-serif"
    fontSize: "clamp(2.1rem, 3.8vw, 3.3rem)"
    fontWeight: 700
    lineHeight: 1.12
    letterSpacing: "-0.03em"
  headline:
    fontFamily: "\"Bricolage Grotesque\", \"Noto Sans SC\", \"PingFang SC\", \"Microsoft YaHei UI\", sans-serif"
    fontSize: "1.54rem"
    fontWeight: 650
    lineHeight: 1.2
    letterSpacing: "-0.025em"
  title:
    fontFamily: "\"Bricolage Grotesque\", \"Noto Sans SC\", \"PingFang SC\", \"Microsoft YaHei UI\", sans-serif"
    fontSize: "1.03rem"
    fontWeight: 650
    lineHeight: 1.3
    letterSpacing: "-0.015em"
  body:
    fontFamily: "\"IBM Plex Sans\", \"Noto Sans SC\", \"PingFang SC\", \"Microsoft YaHei UI\", sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.62
    letterSpacing: "0em"
  data:
    fontFamily: "\"JetBrains Mono\", ui-monospace, SFMono-Regular, Consolas, monospace"
    fontSize: "0.79rem"
    fontWeight: 500
    lineHeight: 1.3
    letterSpacing: "0em"
rounded:
  xs: "7px"
  sm: "11px"
  md: "14px"
  lg: "18px"
  xl: "20px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "14px"
  lg: "22px"
  xl: "38px"
components:
  button-primary:
    backgroundColor: "{colors.cobalt-prism}"
    textColor: "{colors.porcelain-surface}"
    rounded: "{rounded.pill}"
    padding: "12px 22px"
  button-primary-hover:
    backgroundColor: "{colors.cobalt-prism-deep}"
    textColor: "{colors.porcelain-surface}"
  button-secondary:
    backgroundColor: "{colors.obsidian-surface}"
    textColor: "{colors.frost-ink}"
    rounded: "{rounded.pill}"
    padding: "12px 22px"
  gallery-card:
    backgroundColor: "{colors.obsidian-surface}"
    textColor: "{colors.frost-ink}"
    rounded: "{rounded.lg}"
    padding: "14px 16px"
  search-input:
    backgroundColor: "{colors.obsidian-field}"
    textColor: "{colors.frost-ink}"
    rounded: "{rounded.pill}"
    padding: "9px 32px 9px 36px"
---

# Design System: Antigravity Skin

## Overview

**Creative North Star: "The Glass Gallery Showcase"**

Antigravity Skin frames 262+ diverse Windows desktop wallpapers and UI color themes—ranging from pastel anime illustrations and Chinese ink-wash landscapes to cosmic photography—inside a disciplined, neutral architectural showcase inspired by Apple macOS Wallpaper Gallery, Arc Browser, and Craft. Because user artwork carries the full chromatic spectrum, the surrounding interface stays strictly neutral in deep obsidian (dark) and luminous porcelain mist (light), reserving its single cobalt-indigo prism accent—drawn directly from `docs/images/project-icon.png`—for primary install actions, active navigation pills, and selected theme states.

The opening viewport proves the product before explaining it: a live, interactive Windows Antigravity workspace window floats directly below a concise centered headline, letting first-time visitors compare stock chrome against real community skins and switch among six curated themes with synchronized chrome colors. Below, a sticky frosted filter dock floats above an unobstructed three-column cinema artwork grid.

**Key Characteristics:**
- **Neutral Artwork-First Canvas:** Pure obsidian (`#0a0c10`) and porcelain mist (`#f6f7fa`) grounds that never tint or fight community wallpapers.
- **Single-Voice Cobalt Prism Accent:** High-contrast cobalt-indigo (`#4c5ce6` dark / `#4856e0` light) derived from the project emblem, paired with luminous periwinkle text (`#94a5ff`) on dark surfaces.
- **Tactile Frosted Chrome:** Translucent top navigation and sticky filter dock with inner top-edge glass specular highlights and soft multi-layered depth shadows.
- **Self-Hosted Multilingual Type:** Geometric display voice (`Bricolage Grotesque`) harmonized with self-hosted `Noto Sans SC`, `IBM Plex Sans`, and tabular `JetBrains Mono` telemetry figures.
- **Authentic Windows Product Truth:** Native Windows caption controls (`─`, `□`, `×`) and real synchronized theme palettes inside every interactive client preview.

## Colors

The palette pairs strictly neutral obsidian/porcelain grounds with a single cobalt-indigo accent so full-color community wallpapers always remain the chromatic protagonist.

### Primary
- **Cobalt Prism** (`#4c5ce6` dark / `#4856e0` light): Primary call-to-action pills (`下载 Windows 客户端`, `一键换肤`, `导出主题 ZIP`), active comparison states, range slider thumbs, and selected theme dock borders.
- **Cobalt Prism Deep** (`#3f4fd8` dark / `#3b48ce` light): Primary button hover state, darkened rather than brightened so `#ffffff` button ink maintains WCAG AA contrast (`≥ 5.1:1`) in both themes.
- **Cobalt Prism Text** (`#94a5ff` dark / `#4250d6` light): Interactive text accents, active navigation pills, GitHub star counters, and brand wordmark highlight where dark-mode contrast needs higher luminance.

### Neutral
- **Obsidian Ground / Porcelain Ground** (`#0a0c10` dark / `#f6f7fa` light): Page canvas in dark and light appearance modes.
- **Obsidian Surface / Porcelain Surface** (`#12151d` dark / `#ffffff` light): Theme cards, inspector panels, studio control groups, and authentication cards.
- **Obsidian Raised / Porcelain Raised** (`#1a1f2c` dark / `#eceff6` light): Segmented control tracks, secondary badges, table headers, and subtle interactive backgrounds.
- **Frost Ink / Charcoal Ink** (`#f3f5fa` dark / `#111521` light): Primary headings, card titles, and control labels (`> 14:1` contrast).
- **Slate Muted / Charcoal Muted** (`#9aa4bc` dark / `#525c73` light): Secondary descriptions, author metadata, and navigation links at rest (`> 6.5:1` contrast).
- **Placeholder Neutrals** (`#838fa9` dark on `#0e1118` / `#626d85` light on `#ffffff`): Input placeholders calibrated above `5.0:1` WCAG AA contrast.

### Named Rules
**The Neutral Frame Rule.** Page backgrounds and card surfaces must remain neutral obsidian or porcelain; never wash the dark page with colored radial halos or saturated tinted backgrounds that compete with user wallpapers.

**The Single Prism Voice Rule.** Reserve Cobalt Prism strictly for primary actions, active selections, and focus rings; never use it as decorative gradients or background glows.

## Typography

**Display Font:** `Bricolage Grotesque` paired with self-hosted `Noto Sans SC` (via `next/font/google`, fallback `PingFang SC`, `Hiragino Sans GB`, `Microsoft YaHei UI`, sans-serif)
**Body Font:** `IBM Plex Sans` paired with self-hosted `Noto Sans SC` (fallback `PingFang SC`, `Microsoft YaHei UI`, `Segoe UI`, sans-serif)
**Label/Mono Font:** `JetBrains Mono` (fallback `ui-monospace`, `Consolas`, monospace)

**Character:** Expressive geometric Latin display proportions (`Bricolage Grotesque`) matched to clean modern CJK strokes (`Noto Sans SC`), grounded by technical clarity in UI copy (`IBM Plex Sans`) and crisp tabular data numerals (`JetBrains Mono`) for counts, pagination, and hex color codes.

### Hierarchy
- **Display** (700, `clamp(2.1rem, 3.8vw, 3.3rem)`, line-height `1.12`, tracking `-0.03em`): Centered opening thesis on `/gallery` and primary page headings with `text-wrap: balance`.
- **Headline** (650, `1.54rem`, line-height `1.2`, tracking `-0.025em`): Major catalog and inspector section headings (`社区主题画廊`, detail page titles).
- **Title** (650, `1.03rem`, line-height `1.3`, tracking `-0.015em`): Gallery card theme titles, truncated cleanly with ellipsis on single line.
- **Body** (400, `1rem`, line-height `1.62`): Descriptions, subtitles, and help copy capped at `44–62ch` with `text-wrap: pretty`.
- **Data / Code** (500, `0.78–0.83rem` / `1.35rem` on detail stats, `tabular-nums`): Theme count pills, download/favorite counters, pagination status, and hex color codes rendered in `JetBrains Mono`.

### Named Rules
**The Self-Hosted CJK Parity Rule.** Chinese headings and body copy must render via self-hosted `Noto Sans SC` bundled into Next.js static media rather than falling back to legacy system CJK faces, keeping Latin and Chinese glyph weights visually unified.

## Layout

- **Container:** Centered `.frame` constrained to `min(1280px, calc(100% - 80px))` on desktop, tightening to `calc(100% - 48px)` at `≤ 1080px` and `calc(100% - 32px)` at `≤ 760px`.
- **First-Viewport Showcase:** Centered opener (`max-width: 780px`) over a centered floating `960px` interactive Windows Antigravity preview stage (`aspect-ratio: 16 / 6.75`) and 6-column tactile theme dock (`3` columns at `≤ 1080px`, `2` columns at `≤ 760px`), leaving the catalog heading visible above the `900px` desktop fold.
- **Wide Cinema Gallery:** 3-column grid (`repeat(3, minmax(0, 1fr))`, `22px` gap) on desktop for generous `16:10` artwork scale, reflowing cleanly to 2 columns at `≤ 960px` and 1 column at `≤ 560px`.
- **Detail & Studio Split:** Asymmetric 2-column layouts (`1.42fr / 1fr` on theme detail, `1.78fr / 1fr` on Studio) with sticky right/left inspection panels (`top: 82px`), collapsing to single-column vertical flow at `≤ 760px`.
- **Mobile Header Compression:** 64px single-row bar on desktop (`> 960px`) collapsing cleanly into a compact 2-row header on phones (`≤ 560px`) by condensing GitHub and appearance toggles to crisp icon controls while preserving every navigation destination.

## Elevation & Depth

Depth combines soft diffused multi-layered drop shadows (strictly neutral—never colored neon glows), translucent glass layers that actively refract scrolling content behind them, and delicate `1px` top-edge inner specular rim highlights (`inset 0 1px 0`).

### Shadow Vocabulary
- **Stage Elevation** (`inset 0 1px 0 rgb(255 255 255 / 0.16), 0 28px 72px rgb(0 0 0 / 0.56), 0 2px 10px rgb(0 0 0 / 0.32)` dark; `inset 0 1px 0 rgb(255 255 255 / 0.85), 0 26px 68px rgb(17 21 33 / 0.14), 0 4px 16px rgb(17 21 33 / 0.06)` light): Floating interactive Antigravity client preview window and detail showcase frames.
- **Card Resting** (`inset 0 1px 0 rgb(255 255 255 / 0.08), 0 12px 32px rgb(0 0 0 / 0.34)` dark; `inset 0 1px 0 rgb(255 255 255 / 0.9), 0 6px 20px rgb(17 21 33 / 0.06)` light): Wide gallery cards and the sticky frosted filter dock.
- **Card Hover** (`inset 0 1px 0 rgb(255 255 255 / 0.14), 0 22px 48px rgb(0 0 0 / 0.48)` dark; `inset 0 1px 0 rgb(255 255 255 / 0.95), 0 20px 44px rgb(17 21 33 / 0.12)` light): Applied alongside `translateY(-4px)` on hovered gallery cards.

### Named Rules
**The Functional Blur Rule.** Only apply `backdrop-filter: blur()` to surfaces that genuinely float over changing imagery or scrolling content (sticky header, sticky filter dock, live window glass overlays); disable blur when a surface becomes static on mobile.

## Shapes

Generous, tactile Apple/Craft corner curvature scales smoothly with element hierarchy:
- **Outer Showcase Frames:** `20px` radius on interactive desktop preview stages and detail artwork frames.
- **Primary Cards & Docks:** `18px` radius on wide gallery cards, inspector panels, and the sticky filter dock.
- **Nested Interactive Tiles:** `13–14px` radius on dock theme switchers, chat bubbles, and studio controls.
- **Interactive Pills:** Full capsule (`999px`) on primary hero/detail buttons, active navigation items, segmented controls, search inputs, and filter dropdowns.

## Components

### Buttons
- **Shape:** Full capsule pills (`999px`) for hero, detail, and compact header/toolbar actions; soft rounded rectangles (`11px`) for stacked full-width form and login buttons.
- **Primary:** Solid Cobalt Prism (`#4c5ce6` dark / `#4856e0` light) with crisp white ink (`#ffffff`), neutral depth shadow, and darkened hover (`#3f4fd8` / `#3b48ce`) maintaining ≥ 5.1:1 contrast.
- **Secondary:** Layered surface fill (`var(--surface)`) with subtle hairline border (`var(--control-line)`), transitioning to raised fill and cobalt-tinted border on hover.

### Navigation & Sticky Filter Dock
- **Top Bar:** 64px sticky translucent bar (`backdrop-filter: blur(20px) saturate(160%)`), Arc-style capsule highlight (`var(--accent-surface)` + `var(--accent-text)`) on the current route, uniform `1.75px`-stroke drawn SVG icons (`web/components/icons.tsx`), and compact Sun/Moon appearance toggle.
- **Filter Dock:** Sticky frosted capsule bar (`top: 72px`) uniting segmented source tabs, rounded search field with inline clear button, and custom single-chevron `<select>` controls (`select::picker-icon { display: none }`).

### Gallery Cards
- **Anatomy:** Unobstructed `16:10` full-bleed artwork upper plate (`border-radius: 18px` clipped cleanly by card) with hover-reveal frosted `"查看并换肤 ↗"` pill (`rgb(10 12 16 / 0.86)` + `#ffffff`), paired with a quiet two-row footer displaying title + mode pill on row one and author + palette swatches + `JetBrains Mono` download/favorite counts on row two.
- **Motion:** Exponential ease-out card lift (`translateY(-4px)`) and artwork scale (`scale(1.04)` at `380ms`), completely disabled under `prefers-reduced-motion: reduce`.

### Live Antigravity Client Stage (Signature Component)
- **Anatomy:** Authentic Windows Antigravity desktop frame featuring app emblem, title, `原版默认 ↔ 换肤效果` comparison pill, direct detail link, and minimal Windows caption icons (`─`, `□`, `×`).
- **Behavior:** Synchronizes sidebar, topbar, chat card, and composer colors directly from each theme's real `palette` / `accent` (`web/lib/preview-palette.ts`), crossfading layered wallpapers with exponential opacity/scale/blur transitions (`420ms cubic-bezier(0.16, 1, 0.3, 1)`). Paired with a 6-theme tactile thumbnail dock underneath on `/gallery` and a `壁纸原画 ↔ 工作区实机效果` toggle on `/gallery/[id]`.

### Inputs, Sliders & Swatch Wells
- **Fields:** `11px` radius (`999px` for search), WCAG AA+ placeholder contrast (`var(--placeholder)`), themed `caret-color`, and visible `2px` cobalt focus rings.
- **Studio Controls:** Custom `5px` pill range tracks with `16px` Cobalt Prism circular thumbs and rounded `24×24px` color swatch wells paired with uppercase `JetBrains Mono` hex readouts.

## Do's and Don'ts

### Do:
- **Do** keep dark (`#0a0c10`) and light (`#f6f7fa`) grounds strictly neutral so all 262+ community artworks render true to color.
- **Do** use Windows caption controls (`─`, `□`, `×`) and real theme palette tokens (`resolvePreviewChrome`) inside every Antigravity client preview.
- **Do** keep every text, placeholder, and hover state at or above WCAG AA contrast (`≥ 4.5:1` for body/controls, `≥ 3:1` for large headings).
- **Do** use drawn `1.75px`-stroke SVG icons from `web/components/icons.tsx` and bundle self-hosted fonts under `web/app/` so Docker standalone images serve them locally.
- **Do** honor `prefers-reduced-motion: reduce` across all hover lifts and wallpaper crossfades.

### Don't:
- **Don't** add eyebrow kickers above display headings, decorative colored radial halos, or colored box-shadow glows on dark surfaces.
- **Don't** place macOS traffic-light dots on Windows client mockups or hardcode one static panel tint across different theme previews.
- **Don't** nest bordered rounded cards inside another bordered card (`detail-panel` uses hairline dividers for stats and footnotes).
- **Don't** substitute Unicode symbols (`★`, `●`, `↑`) for icons or rely on `Inter` / unhosted system display fonts.
