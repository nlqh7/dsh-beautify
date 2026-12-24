<div align="center">

# @nlqh/dsh-beautify

**An all-in-one visual & companion plugin for DeepSeek Harness.**

Animated **ASCII Sharks** default ocean · Pure-CSS **Liquid Glass** · **30** built-in themes · **3 × 10-state** cursor packs · **Whale-Girl** & **Balance Whale** · Wallpaper Engine bridge

[![Version](https://img.shields.io/badge/version-0.6.1-2563eb?style=flat-square)](CHANGELOG.md)
[![DSH](https://img.shields.io/badge/dsh-%E2%89%A50.2.1--rc.3-0f172a?style=flat-square)](https://github.com/deepseek-ai/deepseek-harness)
[![Themes](https://img.shields.io/badge/themes-30_presets-0ea5e9?style=flat-square)](#30-built-in-themes--maid-atelier)
[![Cursors](https://img.shields.io/badge/cursors-3%C3%9710_states-6366f1?style=flat-square)](#three-10-state-cursor-packs)
[![License](https://img.shields.io/badge/license-MIT_%2F_CC--BY--NC--SA--4.0-64748b?style=flat-square)](#credits--license)

**English** · [简体中文](README.zh.md) · [Preview](#-live-preview) · [Liquid Glass](#-pure-css-liquid-glass) · [Cursors](#-three-10-state-cursor-packs) · [Install](#-install) · [Changelog](CHANGELOG.md)

</div>

---

## Live Preview

**ASCII Sharks** is the default theme — live ASCII sharks, schools, and wakes swim across a subtle cell grid right behind translucent sidebars and the glass composer, adapting cleanly to both light and dark modes.

<table>
  <tr>
    <th align="center" width="50%">Light Mode (Default)</th>
    <th align="center" width="50%">Dark Mode</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/01-ascii-sharks-light.gif" alt="ASCII Sharks default theme animated in light mode" width="100%" /></td>
    <td><img src="docs/screenshots/02-ascii-sharks-dark.gif" alt="ASCII Sharks default theme animated in dark mode" width="100%" /></td>
  </tr>
</table>

- Extends continuously behind both sidebars (and the Windows caption corner) with translucent glass tints and soft shadows.
- Leaves host layout and typography intact (`backgroundOnly`), and pauses automatically under `prefers-reduced-motion`.
- Previously saved `Mist Ocean` selections seamlessly migrate to **ASCII Sharks**.

<table>
  <tr>
    <th align="center" width="50%">Appearance Settings · Light</th>
    <th align="center" width="50%">Appearance Settings · Dark</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/03-appearance-sharks-light.png" alt="Appearance settings showing ASCII Sharks as default theme in light mode" width="100%" /></td>
    <td><img src="docs/screenshots/04-appearance-sharks-dark.png" alt="Appearance settings showing ASCII Sharks in dark mode" width="100%" /></td>
  </tr>
</table>

---

## Pure-CSS Liquid Glass

Lives right inside **Settings → Appearance**, directly under the Light / Dark / System switch. Pure CSS scoped to `html[data-dsh-liquid-glass]` — **no WebGL shaders, no animation loops, no document-wide `MutationObserver`**.

<table>
  <tr>
    <th align="center" width="50%">Liquid Glass · Light</th>
    <th align="center" width="50%">Liquid Glass · Dark</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/15-liquid-glass-light.png" alt="Pure-CSS liquid glass in light mode" width="100%" /></td>
    <td><img src="docs/screenshots/16-liquid-glass-dark.png" alt="Pure-CSS liquid glass in dark mode" width="100%" /></td>
  </tr>
</table>

<p align="center">
  <img src="docs/screenshots/17-appearance-liquid-glass.png" alt="Expanded liquid-glass controls and built-in wallpaper library in Appearance" width="88%" />
</p>

- Auto-adapts between light and dark via `body[data-ds-dark-theme]`; switching Light / Dark / System keeps Liquid Glass active.
- Ships with the built-in `builtin-6` puddle-reflection backdrop plus sliders for sidebar blur, composer blur, surface opacity, hairline border, and scrim.
- Keeps modal masks unblurred, falls back to opaque surfaces under `prefers-reduced-transparency: reduce`, and cleanly restores your prior theme on **Restore default**.
- Fades in a soft light/dark **hover contrast veil** behind transcript text blocks and the adjacent `turn-tail` bar when hovered or focused (pure CSS, zero layout shift).

---

## 30 Built-in Themes & Maid Atelier

Browse **30 presets** (including `ASCII Sharks`, `DeepSeek-鲸鱼娘`, `云鲸纸面 · 女仆装`, `深海女仆工坊`, `Morning Mist`, `Wukong`, `Firefly`, `Reze`, `Forest`, `Claude EVA`, and more) or build your own custom colors and wallpaper.

<table>
  <tr>
    <th align="center" width="50%">Theme Picker (30 Presets)</th>
    <th align="center" width="50%">Maid Atelier Chat View</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/05-theme-picker.png" alt="Theme picker grid showing 30 built-in presets" width="100%" /></td>
    <td><img src="docs/screenshots/11-maid-chat-light.png" alt="Maid Atelier chat view with whale companion" width="100%" /></td>
  </tr>
</table>

---

## Three 10-State Cursor Packs

Switch freely between **four styles** right in Appearance, with selectable preview text, adjustable size (`32–64 px`), follower vs. native CSS renderer switching, and per-state toggles (`drag` is opt-in across all skins).

<p align="center">
  <img src="docs/screenshots/18-appearance-cursors.png" alt="Four-way cursor selector in Appearance settings" width="88%" />
</p>

| Style | Design | Format | States |
| :--- | :--- | :--- | :---: |
| **Whale** *(default)* | Windows-style distinct silhouettes paired with the chibi whale | `128×128` WebP + `48px` PNG fallback | 10 |
| **Classic Whale** | Archived unified cobalt arrow + whale badge set | `128×128` WebP + `48px` PNG fallback | 10 |
| **Outline** | Obsidian Slate vector cursor pack | Inline crisp SVG | 10 |
| **Custom** | Upload your own artwork per state | User images | 10 |

<table>
  <tr>
    <th align="center" width="50%">Whale · 10 Shaped States (Light & Dark)</th>
    <th align="center" width="50%">Outline · 9 Default-On Gestures (Light & Dark)</th>
  </tr>
  <tr>
    <td><img src="docs/screenshots/19-cursor-whale-states.png" alt="Shaped 10-state Whale cursor pack in light and dark modes" width="100%" /></td>
    <td><img src="docs/screenshots/20-cursor-minimal-states.png" alt="Obsidian Slate outline cursor gestures in light and dark modes" width="100%" /></td>
  </tr>
</table>

Hover detection maps `default`, `link`, `text`, `busy`, `not-allowed`, `precision`, `background`, `pen`, `help`, and opt-in `drag` across interactive controls (`summary`, ARIA menus/tabs/radios/switches, `[data-cursor="text"]`, disabled elements, and canvases). Petting either companion restores the native hand cursor.

---

## Whale-Girl Companion & Balance Whale

Toggle between the **Balance Whale** (`v0.4.2` integration with Aliyun balance bubble support) and the pinned **`vlln/whale-girl`** companion without duplicate mounts.

<p align="center">
  <img src="docs/screenshots/14-whale-girl-desktop.png" alt="Whale-girl companion and classic arrow-badge whale cursor in the desktop client" width="88%" />
</p>

- **Whale-girl interaction**: left-click to pat, drag to move, right-click for the action menu; artwork and hit target share one transform surface.
- **Fault-isolated host routes**: optional **Wallpaper Engine** bridge, **Balance Whale**, and **Whale-Girl** register independently and report health at `GET /dsh-beautify/status.json`.
- **Excludes upstream updater & desktop pet**: serves only the embedded companion client and assets.

---

## Install

1. Open **DSH Hub** in DeepSeek Harness and search **`@nlqh/dsh-beautify`**, then install.
2. Open **Settings → Appearance** to switch themes, toggle **Liquid Glass**, choose cursor styles, configure **Wallpaper Engine**, or swap companions.

> **Compatibility & lineage**
> - Current release **`0.6.1`** (tag **`v0.6.1-dsh0.2.1`**) targets **DSH `>=0.2.1-rc.3`** (`dsh.manifestVersion: 1`).
> - Earlier `0.5.4` / `alpha.2` releases remain tagged with `-alpha2` (legacy `rc.8` tags `v0.4.0`–`v0.7.0` predate the contract migration — see [CHANGELOG](CHANGELOG.md)).
> - All manifests, patches, and built bundles ship **without UTF-8 BOM** and with **no `prepare` script** (no `allowBuilds` prompt).
> - Note: `package.json` still uses `"workspace:^"` matching the repo's DSH monorepo packaging convention; if an external `git+` installer fails while resolving `workspace:`, please open an issue with your `pnpm.log`.

---

## Credits & License

Integration code is licensed under **[MIT](LICENSE)**; third-party themes, character artwork, reaction GIFs, and audio retain their upstream licenses — see **[NOTICE](NOTICE)** for the full chain.

| Component | Upstream | License |
| :--- | :--- | :--- |
| ASCII Sharks ocean simulation | [stackedlol/ascii-sharks](https://github.com/stackedlol/ascii-sharks) | MIT |
| Liquid Glass baseline styles | [Rainpomelo/dsh-liquid-glass-theme](https://github.com/Rainpomelo/dsh-liquid-glass-theme) | MIT |
| Balance Whale widget (`v0.4.2`) | [MeteorNOX/DeepSeek-Balance-Whale-Widget](https://github.com/MeteorNOX/DeepSeek-Balance-Whale-Widget) | MIT (assets excluded) |
| Whale-Girl companion (`0.2.3`) | [vlln/whale-girl](https://github.com/vlln/whale-girl) · Art by ZipZipPipe | MIT (code) |
| Maid Atelier (`深海女仆工坊`) | [Small-tailqwq/dsh-deep-whale](https://github.com/Small-tailqwq/dsh-deep-whale) · 上善 / ZipZipPipe | MIT (code) / CC BY-NC-SA 4.0 (art) |
| Dream Skin & DSniang artwork | [zhu1090093659/dsh-web-ui](https://github.com/zhu1090093659/dsh-web-ui) | CC BY-NC-SA 4.0 |
| Reaction GIFs & playback ref | Bilibili「赤风RED」· [Aibie07/whale-girl-desktop-pet](https://github.com/Aibie07/whale-girl-desktop-pet) | Non-commercial display |

<div align="center">
<sub>Built & maintained by <a href="https://github.com/nlqh7">@nlqh7</a> for the DeepSeek Harness community · <a href="CHANGELOG.md">Changelog</a> · <a href="NOTICE">NOTICE</a> · <a href="LICENSE">MIT License</a></sub>
</div>
