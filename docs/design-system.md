# Carage design system: Workshop Pro

Chosen with the UI/UX Pro Max skill (`.claude/skills/ui-ux-pro-max`) and approved by Karthik on 20 Dec 2026.
Mockups: the "Carage UI direction" canvas (status board, phone check-in, estimate to bill).

## Who and where

Service advisors, managers, technicians and accounts staff in Indian workshops, mostly on tablets and phones,
often in daylight. So: light screens, high contrast, big touch targets, lots of information per screen.

- Style: Data-Dense Dashboard. Pattern: app shell (navigation + filters + table + detail panel).
- Navigation: navy icon rail on tablet and desktop (`md` and up), bottom bar on phones (5 items at most).

## Colour (tokens in `src/app/globals.css`)

| Token | Hex | Use |
|---|---|---|
| `primary` | #1E40AF | The one main action per screen, links, focus |
| `navy` | #1E3A8A | Side navigation, theme colour |
| `accent` | #F59E0B | Work handed to someone else: customer approval, parts. Dark text on it |
| `ink` / `ink-soft` | #0F172A / #334155 | Text |
| `muted` | #475569 | Secondary text (passes 4.5:1 on white and canvas) |
| `line` / `line-strong` | #E2E8F0 / #CBD5E1 | Dividers, input borders |
| `canvas` / `surface` | #F8FAFC / #FFFFFF | Page and card backgrounds |
| `danger` / `danger-ink` | #DC2626 / #B91C1C | Cancel, remove, overdue. Never for anything else |

## Type

- Fira Sans for everything you read. Body 16 px, labels 13 to 14 px, page titles 28 px.
- Fira Code (`num` utility, or `font-mono`) for plates, VINs, job numbers, phone numbers and money, with tabular figures.

## Controls (utilities in `globals.css`)

`btn-primary`, `btn-secondary`, `btn-accent`, `btn-sm`, `btn-link`, `btn-link-danger`, `field`, `label`, `card`, `chip`, `num`.
Buttons and fields are 48 px tall (44 px for `btn-sm`), with 8 px or more between touch targets.

## Job status

`src/components/status-chip.tsx`: Checked in, Awaiting approval, In progress, Waiting for parts, Quality check, Ready, Delivered.
Each chip has a colour, an icon and a word, so status never depends on colour alone.

## Rules

- No emoji as icons. Use `Icon` from `src/components/icons.tsx` (stroke SVG).
- Every input has a visible label. Errors sit next to the field, in `danger-ink`, with `role="alert"`.
- Respect `prefers-reduced-motion` (handled globally). Transitions are 150 ms colour changes only.
- Use the skill for new screens: `python3 .claude/skills/ui-ux-pro-max/scripts/search.py "<query>" --domain ux`.
