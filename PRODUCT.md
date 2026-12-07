# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Primary (first-time visitors):** Windows users of Google Antigravity discovering Antigravity Skin for the first time. They need to immediately understand what Antigravity Skin visually transforms inside the desktop client (wallpaper, sidebar, topbar, chat area, input composer, and startup effect), decide whether to install the Windows client, and explore themes that fit their taste.
- **Secondary (installed desktop users):** Existing Windows Antigravity Skin users returning to browse, search, filter, favorite, download ZIP theme packs, or trigger one-click `antigravity-skin://` installation.
- **Secondary (theme creators & reviewers):** Community contributors designing custom wallpaper + light/dark color themes in `/studio` and submitting them for moderation, plus reviewers managing submissions and featured themes in `/admin`.

## Product Purpose

Antigravity Skin is a Windows desktop skinning tool and community theme gallery for Google Antigravity. The website exists to:
1. Show first-time visitors unmistakably how Antigravity Skin transforms the Google Antigravity workspace.
2. Guide visitors smoothly into downloading the Windows client (`Releases/latest`) or browsing and applying themes from the community catalog.
3. Provide a full catalog experience (search, source/appearance filters, sorting, pagination, theme details, favorites, ZIP downloads, one-click protocol install), an in-browser live theme studio (`/studio`), submission tracking (`/account`), and moderation tools (`/admin`).

## Positioning

Unlike generic wallpaper sites or static IDE theme lists, Antigravity Skin pairs real full-bleed community artwork with synchronized Antigravity desktop UI palettes (topbar, sidebar, chat cards, composer, and startup screen), offering both zero-friction browser-to-desktop one-click skinning (`antigravity-skin://`) and an interactive live theme studio that exports installable theme packs directly from the browser.

## Operating Context

- Desktop-first Windows users browsing in either daylight or dim evening rooms, with mobile browsing supported for sharing and quick discovery.
- Website runs as a Next.js 16 App Router application backed by Supabase/PostgreSQL (community submissions, favorites, downloads, gallery settings) and bundled legacy/library theme assets.
- All routes and functional flows must remain intact: `/gallery`, `/gallery/[id]`, `/studio`, `/account`, `/login`, `/admin`, `/admin/gallery`, `/admin/gallery/[id]`, `/admin/users`.

## Capabilities and Constraints

- **Must preserve:** All existing routes, database/API functionality, GitHub/Linux DO authentication, `antigravity-skin://` one-click install links, ZIP downloads, local draft saving and export in `/studio`, light/dark website appearance toggle (`localStorage` key `antigravity-skin.site-appearance`), and existing `docs/images/project-icon.png` icon asset.
- **Open for full visual replacement:** Entire palette, typography, first-viewport composition, navigation chrome, filter controls, card morphology, detail showcase, studio styling, and auth/admin surfaces may be redesigned from scratch.
- **Deployment constraint:** Docker standalone build serves `.next/standalone` and `.next/static` (static assets like self-hosted fonts must live under `web/app/` so Next.js bundles them into `.next/static/media/`).

## Brand Commitments

- Brand name: **Antigravity Skin** (`zh-CN` primary UI language).
- Existing app icon asset: `docs/images/project-icon.png` (luminescent indigo/violet prism emblem).
- Must support both light and dark website appearances cleanly.
- Standing visual preference & craft bar: **Modern Showcase Storefront (Canon)** aligned to the craft quality of **Apple macOS Wallpaper Gallery**, **Arc Browser**, and **Craft** — large-format visual impact, soft tactile rounded frosted surfaces, and immersive live preview interaction.

## Evidence on Hand

- Live community catalog: 262+ public themes (12 built-in themes, 50 library themes, 200+ published community themes; 250+ with ZIP downloads) with real high-resolution artwork previews, wallpapers, download counts, favorite counts, and theme palettes.
- Real desktop screenshots in `docs/images/` (`theme-morning-mist.jpg`, `theme-lucy.jpg`, `theme-home.jpg`, `theme-reze.jpg`, `theme-shin-chan.jpg`, `theme-deepseek.jpg`, `theme-picker.png`, `startup-effects.png`).
- Real GitHub repository & live stargazer count (`huaiyuechusan/Antigravity-Skin`) and real latest release download link.
- No fabricated testimonials, fake metrics, or invented enterprise claims.

## Product Principles

1. **Show the transformation before explaining it:** A first-time visitor must see how a theme actually looks applied to the Google Antigravity desktop workspace within seconds of landing.
2. **Artwork leads, chrome recedes:** 262 diverse community artworks (anime, ink landscape, cosmic, minimal) are the hero material; UI chrome must frame and elevate them without competing visually.
3. **Clear dual funnel without clutter:** Downloading the Windows client and picking/trying a theme should work together as one coherent journey rather than competing buttons.
4. **Operational reliability on tool screens:** Studio, submission tracking, and admin workflows must remain clear, fast, and predictable while sharing the redesigned visual identity.
5. **Dual-mode parity:** Both dark and light website appearances must feel intentionally authored rather than inverted afterthoughts.
