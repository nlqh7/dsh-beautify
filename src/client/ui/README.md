# ui/ — Reusable primitives

English | [中文](README.zh.md)

The shadcn philosophy: components are **owned source** (copy-paste and customize), adapted through DSH `--dsw-*` tokens, with **no Tailwind, hardcoded colors, or component library**. New feature UI must compose these components.

## Component catalog (AI contract)

| Component | props | Purpose |
|---|---|---|
| `Button` | `children`, `onClick?`, `selected?`, `variant?`(`default`/`ghost`), `className?` | Token-based button with selected state |
| `Slider` | `value`, `min?`(0), `max?`(1), `step?`(0.01), `label`, `onChange` | Token-based slider with percentage display |
| `Knob` | `label`, `value`, `min?`(0), `max?`(1), `step?`(0.01), `unit?`, `onChange`, `disabled?` | Slider with numeric input and unit (appearance-row recipe) |
| `Segmented` | `label`, `value`, `options`, `onSelect` | Equal-width hairline selector with a semantic tint on the selected segment |
| `Modal` | `open`, `title`, `closeLabel`, `onClose`, `children`, `className?` | Body-portaled picker with focus containment, Escape dismissal, and return focus |

## Rules for AI

1. New UI must **compose** `ui/` components rather than invent another styling layer.
2. Colors must use `--dsw-*` tokens (`var(--dsw-alias-*)`), never literal values.
3. Component prop changes must update this directory's README and `index.ts` `UI_CATALOG` together.
4. Keep one feature per file under `features/`; do not put business logic in `ui/`.
5. Read `UI_CATALOG` before choosing a component; never invent props from memory.
