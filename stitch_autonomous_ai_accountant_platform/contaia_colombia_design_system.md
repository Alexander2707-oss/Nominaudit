---
name: "Nomiaudit Design System"
description: "Dual-theme executive design system (Dark Mode default + Light Mode) for Nomiaudit, an AI-powered Colombian accounting and audit workspace."
---

## Overview

Nomiaudit is an executive autonomous AI accounting workspace ("AI Accountant with hands and eyes on the PC") designed for Colombian public accountants (Contadores Públicos) and multi-company accounting firms. The visual direction pairs the precision of institutional financial terminals with the live execution transparency of autonomous computer use.

The interface defaults to **Dark Mode** (`<html class="dark">`) with a Sun/Moon theme toggle in the top navigation bar to switch cleanly to **Light Mode**:
- **Dark Mode (Default — 4-token palette):** Full-bleed **Surface (`#0F172A`)** page and canvas background, **Outline (`#1E293B`)** card borders and subtle **Surface Card (`#131C2E`)** elevation, **Muted (`#94A3B8`)** / `#CBD5E1` text, and **Gold (`#D4AF37`)** for highlights, key financial figures, active tabs, and primary actions.
- **Light Mode (Secondary Theme):** Soft Slate White **Surface (`#F8FAFC`)** with crisp white **Surface Card (`#FFFFFF`)**, **Outline (`#E2E8F0`)** borders, deep `#0F172A` primary text, **Muted (`#64748B`)** secondary labels, and refined **Gold (`#B8922A`)** accents.

## Colors

```yaml
colors:
  dark:
    surface: "#0F172A"
    surface-card: "#131C2E"
    on-surface: "#CBD5E1"
    outline: "#1E293B"
    muted: "#94A3B8"
    gold: "#D4AF37"
    on-gold: "#0F172A"
  light:
    surface: "#F8FAFC"
    surface-card: "#FFFFFF"
    on-surface: "#0F172A"
    outline: "#E2E8F0"
    muted: "#64748B"
    gold: "#B8922A"
    on-gold: "#303030"
```

## Typography

**Plus Jakarta Sans** (or **Inter**) serves as the primary UI typeface for crisp hierarchy and high legibility across dense accounting tables, while **JetBrains Mono** renders all NITs, PUC account codes, DIAN CUFE hashes, electronic invoice numbers, and COP `$` currency figures with `tabular-nums`.

```yaml
typography:
  display-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 44px
    letterSpacing: -0.5px
  display-lg-mobile:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 36px
    letterSpacing: -0.25px
  headline-lg:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: -0.3px
  headline-md:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 20px
    fontWeight: 600
    lineHeight: 28px
    letterSpacing: -0.2px
  headline-sm:
    fontFamily: "Plus Jakarta Sans"
    fontSize: 16px
    fontWeight: 600
    lineHeight: 24px
    letterSpacing: -0.1px
  title-md:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 600
    lineHeight: 22px
    letterSpacing: 0px
  title-sm:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
  body-lg:
    fontFamily: "Inter"
    fontSize: 15px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0px
  body-md:
    fontFamily: "Inter"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0px
  body-sm:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 400
    lineHeight: 18px
    letterSpacing: 0px
  label-lg:
    fontFamily: "Inter"
    fontSize: 13px
    fontWeight: 600
    lineHeight: 18px
    letterSpacing: 0.1px
  label-md:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0.1px
  label-sm:
    fontFamily: "Inter"
    fontSize: 12px
    fontWeight: 600
    lineHeight: 14px
    letterSpacing: 0.2px
  mono-lg:
    fontFamily: "JetBrains Mono"
    fontSize: 18px
    fontWeight: 600
    lineHeight: 26px
    letterSpacing: -0.2px
  mono-md:
    fontFamily: "JetBrains Mono"
    fontSize: 13px
    fontWeight: 500
    lineHeight: 18px
    letterSpacing: 0px
  mono-sm:
    fontFamily: "JetBrains Mono"
    fontSize: 12px
    fontWeight: 500
    lineHeight: 16px
    letterSpacing: 0px
```

## Layout & Spacing

The application uses a **Full-Width Executive Workspace Grid** built on a `4px` base unit (`8px` primary rhythm). A sticky **top navigation bar** (replacing any left sidebar) houses the brand mark, "Espacio Contador" NIT switcher, dynamic mega-menu navigation tabs, AI Engine selector pill, and notification bell, leaving the full `1280px+` width for dense financial tables, Mini-PC browser viewports, and KPI grids.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 12px
  gutter-lg: 16px
  gutter-xl: 24px
  section: 32px
  page-margin: 24px
```

## Elevation & Depth

Hierarchy relies on **hairline `outline` (`#1E293B` dark / `#E2E8F0` light) borders** and tonal `surface` (`#0F172A` dark / `#F8FAFC` light) vs. `surface-card` (`#131C2E` dark / `#FFFFFF` light) layering. Refined `gold` (`#D4AF37` dark / `#B8922A` light) borders and `gold/15` highlights mark active navigation tabs, buttons, badges, and live AI Mini-PC viewports.

## Shapes

Corners are crisp and functional: `6px` for buttons, inputs, and table badges; `8px`–`12px` for KPI cards, data panels, and drawers; `9999px` for status pills and user avatars.

```yaml
rounded:
  sm: 6px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  full: 9999px
```

## Motion & Micro-interaction

Transitions are immediate and restrained (`100ms`–`150ms` `ease-out`) for hover states, tab switches, and row selection. Drawers and panels enter smoothly (`220ms` `cubic-bezier(0.2, 0, 0, 1)`). No decorative looping animations.

```yaml
motion:
  state-change:
    duration: 100ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 220ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Language & Tone:** Clear, authoritative Colombian accounting Spanish (`Causación`, `Retefuente`, `Exógena`, `NIT`, `PUC`, `NIIF Pymes`) paired with concise action verbs (`Aprobar`, `Contabilizar`, `Conciliar`, `Generar XML`).
- **Numbers & Currency:** Colombian Peso format (`$ 4.850.000`, `$ 128.450.900`) in `JetBrains Mono` with `tabular-nums`, `DD/MM/YYYY` dates, and authentic 9-digit NITs with verification digit (`901.482.310-4`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
- **Tabs** → `@components/tabs.html` — `tabs-horizontal`, `tabs-with-icon`
