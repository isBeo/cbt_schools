# Ace-Schools — Aesthetic Improvement Recommendations

> Captured for future reference. Based on a review of the current design system (OKLCH tokens, Geist, shadcn/ui, dashboard shell, login, and exam surfaces).

---

## Current foundation (what already works)

- OKLCH design tokens with light/dark support
- Geist + Geist Mono
- shadcn/ui primitives
- Split login with branding panel
- Sticky blurred dashboard header
- Role-aware sidebar
- Report document system (navy/gold, print-ready)

The goal is not a redesign. It is tightening hierarchy, density, identity, and motion.

---

## Priority order

1. School logo + school primary accent in sidebar/header
2. Stat card visual upgrade (icon tint + type + hover)
3. Sidebar active state + section label polish
4. Exam-taking screen layout and option states
5. Consistent spacing/density pass on dashboard pages
6. Empty states and status badges

---

## 1. Product identity (high impact)

### School-branded accents

- Surface the school report accent colour (or a school primary) in the dashboard:
  - Active sidebar item
  - Primary buttons
  - Chart accents
  - Focus rings
- Even a subtle left border or top bar in the school colour makes the product feel custom.

### Sidebar logo

- Replace the generic graduation-cap icon with the school logo when available.
- Collapsed sidebar state = logo mark only.
- Fallback to the current icon when no logo is set.

### Login hero

- Keep the split layout.
- Optional soft animated gradient or slow ken-burns on the hero image.
- Thin primary accent line under the headline so “Ace-Schools” feels intentional.

---

## 2. Stat cards and dashboard

Current `StatCard` is functional but plain (muted icon, large number, optional green arrow).

### Recommended upgrades

- Soft tinted icon background: `bg-primary/10 text-primary`
- Tighter number typography: `tabular-nums tracking-tight`
- Optional subtle top accent bar or left border in primary/success
- Hover: keep lift, add soft primary-tinted shadow (`shadow-primary/10`)

### Layout note

- Horizontal carousel is fine on mobile.
- On desktop, prefer a responsive grid so 4–6 cards sit in one row.
- Carousels for primary metrics can feel slightly marketing-oriented for an admin tool.

---

## 3. Sidebar polish

- Active item: solid primary (or `primary/15` background + primary text/icon)
- Section labels: slightly more letter-spacing and muted colour so groups read as structure
- Collapsed state: keep tooltips; ensure active state remains visible (dot or primary icon colour)
- Optional: thin bottom “school session” chip (e.g. `2025/2026 · 1st Term`) for constant context

---

## 4. Density and rhythm

- Body size (`0.9375rem`) and line-height are good.
- Standardise vertical rhythm:
  - `gap-6` between sections
  - `gap-4` inside cards
  - `p-6` on main cards
- Avoid mixing `p-8` and `p-5` randomly on the same type of surface.
- Tables: slightly stronger header background, softer row hover, sticky first column on mobile for wide tables.

---

## 5. Motion (baseline)

Already present: hover lift on cards, `tw-animate-css`.

### Add

- Page enter: short fade + 4–6px rise on main content (150–200ms)
- Sidebar active indicator: short colour/position transition
- Button press: `active:scale-[0.98]`
- Exam timer / critical actions: no bounce — only calm opacity/colour changes

Avoid large scale animations on admin screens. Reserve stronger motion for login and student exam start.

---

## 6. Student and exam experience

Admin can stay neutral. The exam-taking UI is the highest emotional surface.

- Full-width question card with clear number (“Question 4 of 40”)
- Large, tappable option rows with clear selected state (primary border + soft fill)
- Persistent, non-anxious timer (muted until last 5 minutes, then warning colour)
- Progress bar or question grid with answered / unanswered / current states
- Submit confirmation that feels final but not alarming

A calm, focused exam screen does more for perceived quality than most dashboard tweaks.

---

## 7. Micro-details

- Empty states: illustration or icon + short copy + primary CTA (not just “No data”)
- Status pills with a fixed colour map: Draft / Published / Active / Closed (use existing success/warning/info tokens)
- Toasts: keep Sonner `richColors`; keep copy brief and consistent
- Prefer `tabular-nums` on scores, times, and IDs
- Focus rings already use the ring token — ensure every interactive control inherits them

---

## 8. What not to do

- Do not add a second font family unless it is limited to marketing/display surfaces
- Do not over-round; `0.75rem` radius is soft enough
- Do not introduce heavy gradients or glassmorphism on the admin shell — keep that for login/marketing
- Do not fight the existing OKLCH system; extend it

---

## Suggested implementation sequence

| Step | Work | Effort |
|------|------|--------|
| 1 | School logo + primary accent wiring | Medium |
| 2 | StatCard visual upgrade | Low |
| 3 | Sidebar active + label polish | Low |
| 4 | Exam-taking layout and option states | Medium–High |
| 5 | Spacing/density pass on key pages | Medium |
| 6 | Empty states + status badges | Low–Medium |

---

## Related follow-ups

- Advanced motion design patterns for admin dashboards (see companion notes)
- School-themed token system (CSS variables driven by school profile)
- Term report print layout (already partially redesigned)
