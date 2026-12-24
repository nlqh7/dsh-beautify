---
description: "Dream Skin appearance themes, wallpapers, cursors, and optional wallpaper-engine and balance-whale integrations for the dsh web client."
kind: "package-bundle"
---

# @nlqh/dsh-beautify

English | [中文](README.zh.md)

## Summary

This community package adds Dream Skin appearance presets, localized appearance settings, wallpaper and glass controls, high-DPI custom cursors, and settings-performance adjustments to the dsh web and Electron desktop clients. Its host side optionally serves Wallpaper Engine media, the balance-whale widget, and the whale-girl companion.

<a id="preview"></a>
## Preview

![Whale-girl companion and classic arrow-badge whale cursor in the desktop client](docs/screenshots/14-whale-girl-desktop.png)

![Dream Skin with three interactive subagent whale companions](docs/screenshots/01-three-babies.png)

![A Dream Skin chat with the whale companion](docs/screenshots/11-maid-chat-light.png)

![Pure-CSS liquid glass in light mode over the default puddle-reflection backdrop](docs/screenshots/15-liquid-glass-light.png)

![Pure-CSS liquid glass in dark mode adapting automatically to the host theme](docs/screenshots/16-liquid-glass-dark.png)

![Appearance settings with the expanded liquid-glass controls and built-in wallpaper library](docs/screenshots/17-appearance-liquid-glass.png)

![Appearance settings with the four-way cursor selector (Whale, Classic Whale, Outline, Custom)](docs/screenshots/18-appearance-cursors.png)

![Shaped 10-state Whale cursor pack in light and dark modes](docs/screenshots/19-cursor-whale-states.png)

![Outline (Obsidian Slate) 9 default-on vector cursor gestures in light and dark modes](docs/screenshots/20-cursor-minimal-states.png)

## Table of Contents

- [Preview](#preview)
- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Install through DSH Hub (`@nlqh/dsh-beautify`) or mount it in a profile targeting DSH `>=0.2.1-rc.3` (see [CHANGELOG](CHANGELOG.md) for the earlier `0.5.4` / `alpha.2` tag lineage). Users choose its features from the Appearance section in Settings. Appearance preferences persist in browser localStorage.

### Mounting

```yaml
- insert:
    - id: dsh-beautify
      name: '@nlqh/dsh-beautify'
```

The client requires theme, slot, workspace, session, and locale services. The optional host integration requires `webServer` and `credentials` and exposes feature health at `GET /dsh-beautify/status.json`.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

The client applies skin tokens directly to the document, registers a localized settings section, and keeps appearance state in browser localStorage. Built-in light, dark, and system modes continue through the theme service. Skin controllers own their DOM writes and restore them on disposal.

Appearance shows the selected theme beside its preview. ASCII Sharks draws separately tinted sharks, fish, and wakes over a faint cell grid, with a neutral gray center fading to white edges in light mode. The system's reduced-motion preference freezes the ocean. The empty conversation uses a translucent composer that softens the motion behind it.

ASCII Sharks extends the ocean behind both sidebars, with translucent tints, softened fish silhouettes, and subtle edge shadows in light and dark modes. On Windows, one continuous glass surface covers the caption corner and left sidebar. Previously saved Mist Ocean selections use this same theme. Switching to another preset removes its shell styling.

The liquid-glass layer sits inside Appearance directly below the light/dark mode switch and uses pure CSS scoped to `html[data-dsh-liquid-glass]`, with no WebGL shaders, animation loops, or document-wide MutationObservers. It adapts automatically between light and dark host themes via `body[data-ds-dark-theme]`, defaults to the built-in `builtin-6` puddle-reflection wallpaper with adjustable blur, opacity, border, and scrim controls, leaves modal masks unblurred, and falls back to opaque surfaces under `prefers-reduced-transparency: reduce`. Switching light, dark, or system mode preserves liquid glass, and Restore default turns it off and restores the previous theme.

The host registers Wallpaper Engine media routes, the balance-whale v0.4.2 widget, and a pinned `vlln/whale-girl` integration independently. The whale-girl integration serves only its companion client and assets; it excludes the upstream updater and desktop companion. A local compatibility script switches between classic and whale-girl artwork without duplicate mounts, retains reactions and subagent companions, and replays current subagent identities to a late-loaded widget. Whale-girl artwork and hit areas share one transformed interaction surface: left-click pats it, dragging moves it, and right-click opens the action menu. While whale-girl is selected, classic subagent companions and their audio stay hidden and disabled. A failure in an optional feature is recorded in the status endpoint without disabling appearance features. Host route registrations are disposed with the plugin fiber.

Four cursor styles are available in Appearance: Whale (default shaped Windows-style 10-state set), Classic Whale (archived unified arrow-badge 10-state set), Outline (Obsidian Slate 10-state vector SVG set), and Custom uploads. Hover detection maps interactive controls including `busy`, `background`, `help`, `pen`, `summary`, ARIA menu/tab/radio/switch roles, and `[data-cursor="text"]`, with `drag` opt-in across all skins. All styles expose the renderer and per-state controls, and the settings preview includes selectable text for checking the handoff. Whale and Classic Whale ship 128×128 WebP high-DPI sources under `/dsh-beautify/assets/` with 48px PNG fallbacks, and follower transforms snap to the device-pixel grid. Petting either companion restores the native hand cursor.

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Reusable UI primitives](src/client/ui/README.md) — component and token rules for appearance controls.
- [CHANGELOG](CHANGELOG.md) — release history and DSH compatibility notes.
- [NOTICE](NOTICE) — third-party code and artwork attribution.

-----

<a id="model-experience"></a>
## Model Experience

None, as this package is a browser and host UI plugin that registers nothing model-facing.

#### KV Cache effect

None; this package neither assembles nor sends a provider request.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- Appearance preferences are local to each browser and are not synchronized across browsers or devices.
- The package targets the web and Electron desktop clients; it does not provide a terminal or native mobile appearance layer.
- Wallpaper Engine media and balance information depend on their optional host services and external configuration.
- The 128×128 WebP cursor sets for Whale and Classic Whale are composited from bundled artwork sources; native CSS cursor rendering remains subject to the browser's 128×128 bitmap cap.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

This Dev Note is non-authoritative working context: notes for maintainers and open questions. Shipped behavior lives in the sections above and the package code.

- Third-party artwork attribution and license notices are preserved in `NOTICE` and the source asset modules.

</details>
