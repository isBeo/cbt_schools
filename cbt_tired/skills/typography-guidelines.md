# Ace-Schools — Typography & Multi-Device Readability

> Companion to `aesthetic-improvements.md` and `motion-guidelines.md`.
> Goal: readable, comfortable type on phones, tablets, and desktops — especially for students taking exams and staff using the admin on mobile.

---

## Current state

### What the codebase does today

| Layer | Current value | Notes |
|-------|---------------|--------|
| `body` font size | `0.9375rem` (15px) | Fixed for all breakpoints |
| Line height | `1.55` | Good |
| Font | Geist Sans | Good choice |
| Inputs | `text-base` → `md:text-sm` | Correct (avoids iOS zoom) |
| Buttons | default `text-sm`, height `h-9` | A bit tight on phones |
| Login actions | `h-11` / `h-12` | Good pattern to reuse |
| Dashboard main padding | `px-3` on small screens | Slightly tight |
| Report UI | Fixed 7–12px in places | Print-oriented; not for general UI |

There is **no responsive type scale**. Everything inherits 15px, then many labels and secondary lines use `text-xs` (12px) and `text-sm` (14px). On a phone that feels small.

### Is 15px okay?

| Context | Verdict |
|---------|---------|
| Desktop admin | Acceptable (many dashboards use 14–15px) |
| Mobile browsing / forms | Prefer **16px** base |
| Student exam / high-stakes reading | Prefer **16–18px** for primary content |

Conclusion: desktop can stay relatively tight; **mobile should step up**.

---

## Design targets

### Type roles (use these instead of ad-hoc sizes)

| Role | Mobile | Desktop | Purpose |
|------|--------|---------|---------|
| Body | 16px (`1rem`) | 15–16px | Default copy |
| Secondary / meta | 14px | 13–14px | Descriptions, helper text |
| Caption / badge | 13px | 12px | Badges, timestamps only |
| Section title | 20–22px | 24px | Card / section headings |
| Page title | 24–28px | 30–32px | Top-level page headings |
| Display (login hero) | 28–32px | 40–48px | Marketing / brand lines |

**Rule:** avoid `text-xs` (12px) for anything the user must read. Keep it for badges, units, and dense table chrome only.

### Touch and control sizes

| Control | Mobile minimum | Notes |
|---------|----------------|--------|
| Primary button | ~44px height (`h-11`) | Match login CTAs |
| Text field | 16px text, ≥40–44px height | Already partly done |
| List / option row (exam) | ≥48px tap area | Large, clear selected state |
| Icon-only control | ≥40×40px | With visible focus ring |

### Spacing on small screens

- Prefer `px-4` over `px-3` for main content gutters on mobile
- Section gaps: `gap-6` between major blocks
- Do not compensate for small type by packing more on screen — increase type first, then density

---

## Implementation approaches (best → good)

### Approach A — Responsive body + semantic utilities (recommended)

**Idea:** one base size that changes by breakpoint, plus a small set of semantic classes so pages stay consistent.

#### 1. Base styles in `globals.css`

```css
@layer base {
  html {
    @apply font-sans;
    font-feature-settings: "ss01" on, "cv11" on;
    text-rendering: optimizeLegibility;
    /* Optional: prevents awkward text inflation on some WebViews */
    -webkit-text-size-adjust: 100%;
    text-size-adjust: 100%;
  }

  body {
    @apply bg-background text-foreground;
    font-family: var(--font-geist-sans), ui-sans-serif, system-ui, sans-serif;
    font-size: 1rem; /* 16px mobile-first */
    line-height: 1.55;
  }

  @media (min-width: 768px) {
    body {
      font-size: 0.9375rem; /* 15px tablet/desktop admin density */
    }
  }

  button,
  input,
  textarea,
  select {
    font: inherit;
  }
}
```

#### 2. Optional design tokens

```css
:root {
  --text-body: 1rem;
  --text-meta: 0.875rem;
  --text-caption: 0.8125rem;
  --text-title: 1.25rem;
  --text-page: 1.5rem;
}

@media (min-width: 768px) {
  :root {
    --text-body: 0.9375rem;
    --text-meta: 0.8125rem;
    --text-caption: 0.75rem;
    --text-title: 1.5rem;
    --text-page: 1.875rem;
  }
}
```

#### 3. Semantic utility classes (optional but useful)

```css
@layer utilities {
  .text-body {
    font-size: var(--text-body);
    line-height: 1.55;
  }
  .text-meta {
    font-size: var(--text-meta);
    line-height: 1.45;
    color: var(--muted-foreground);
  }
  .text-caption {
    font-size: var(--text-caption);
    line-height: 1.4;
  }
  .text-title {
    font-size: var(--text-title);
    line-height: 1.25;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
  .text-page {
    font-size: var(--text-page);
    line-height: 1.2;
    font-weight: 700;
    letter-spacing: -0.02em;
  }
}
```

**Pros:** one place to tune; pages become more consistent; works without new dependencies.  
**Cons:** existing `text-xs` / `text-sm` still need a light audit.

---

### Approach B — Fluid type with `clamp()`

**Idea:** type scales smoothly with viewport instead of jumping at breakpoints.

```css
body {
  font-size: clamp(1rem, 0.95rem + 0.2vw, 1.0625rem);
  line-height: 1.55;
}

/* Example page title */
.page-heading {
  font-size: clamp(1.5rem, 1.2rem + 1.2vw, 1.875rem);
  line-height: 1.2;
  font-weight: 700;
  letter-spacing: -0.02em;
}
```

**Pros:** smooth on tablets and foldables; fewer breakpoint edge cases.  
**Cons:** slightly harder to reason about exact sizes; pair with max-width containers so lines don’t get too long.

**When to use:** if you care a lot about mid-size devices (large phones, small tablets). Can be combined with Approach A (fluid body + semantic roles).

---

### Approach C — Tailwind-only, component by component

**Idea:** no global body change; fix hotspots with responsive classes.

Examples:

```tsx
/* Page title */
<h1 className="text-2xl font-bold tracking-tight md:text-3xl">

/* Helper text — avoid text-xs on mobile */
<p className="text-sm text-muted-foreground">

/* Primary button on mobile */
<Button className="h-11 w-full text-base md:h-9 md:text-sm">

/* Table cell */
<td className="text-sm md:text-xs">
```

**Pros:** surgical; low risk.  
**Cons:** easy to miss screens; inconsistent unless you enforce a checklist.

**When to use:** quick win before a full design-system pass, or for one critical flow (e.g. exam only).

---

### Approach D — Container queries for dense panels

**Idea:** type reacts to **panel width**, not only viewport (useful inside sidebars, drawers, split views).

```css
.stat-card {
  container-type: inline-size;
}

@container (max-width: 280px) {
  .stat-card .stat-value {
    font-size: 1.5rem;
  }
}
```

**Pros:** correct when the same card is narrow on desktop and full-width on mobile.  
**Cons:** more advanced; adopt after A or B are stable.

---

## Recommended plan for Ace-Schools

Prefer **Approach A**, with light fluid titles if desired, and Approach C for exam-critical UI until the global pass lands.

| Step | Work | Effort |
|------|------|--------|
| 1 | Mobile-first body `1rem` + `md: 0.9375rem` in `globals.css` | Low |
| 2 | Confirm viewport meta: `width=device-width, initial-scale=1` (no `maximum-scale=1`) | Low |
| 3 | Audit `text-xs` on user-facing copy → `text-sm` or `.text-meta` | Medium |
| 4 | Primary buttons / key actions: `h-11` (and `text-base` if needed) on mobile | Low–Medium |
| 5 | Dashboard / student main padding: `px-4` minimum on small screens | Low |
| 6 | Exam: question ≥16–18px, options ≥16px, large tap rows | Medium |
| 7 | Tables: `text-sm` minimum on mobile, or card layout below `md` | Medium |
| 8 | Optional: semantic utilities + CSS variables for long-term consistency | Low |

---

## Surface-specific guidance

### Admin dashboard

- Page titles: `text-2xl md:text-3xl` (or `.text-page`)
- Stat numbers: keep large (`text-3xl` / `text-4xl`); ensure labels are at least `text-sm`
- Sidebar labels: inherit body; do not force `text-xs`
- Dense tables: readable on phone even if horizontally scrolled

### Login

- Already stronger on mobile (brand mark, larger inputs, `h-11`/`h-12` buttons)
- Keep input at `text-base` on small screens
- Helper lines under fields: `text-sm`, not `text-xs`

### Student exam (highest priority for readability)

- Question stem: minimum **16–18px**, comfortable line length
- Options: **16px**, full-width rows, clear selected state, min height ~48px
- Timer / progress: legible at a glance; avoid caption sizes until the last minutes of urgency styling
- No reliance on pinch-zoom

### Term reports (screen preview vs print)

- Print CSS may stay compact (fixed small sizes for A4)
- **Screen** preview should use larger type than the print stylesheet
- Do not let print-oriented `7–11px` rules leak into general app UI

---

## Patterns to avoid

- Global `text-xs` for body-like content
- `user-scalable=no` / `maximum-scale=1` on the viewport (blocks accessibility zoom)
- Shrinking type further on mobile to “fit more”
- Mixing many one-off sizes (`text-[11px]`, `text-[13px]`, …) without a scale
- Using report/print font sizes as the admin or exam UI scale

---

## Quick reference — Tailwind mapping

| Intent | Prefer | Avoid for reading |
|--------|--------|-------------------|
| Body | `text-base` or body rule | `text-sm` as default on mobile |
| Helper | `text-sm text-muted-foreground` | `text-xs text-muted-foreground` |
| Badge only | `text-xs` | — |
| Page H1 | `text-2xl md:text-3xl font-bold tracking-tight` | `text-xl` only on mobile for main pages |
| Primary CTA (mobile) | `h-11 text-base` or `h-11 text-sm` | `h-8` / `h-9` only |

---

## Acceptance checks

After changes, verify on a real phone or device mode:

1. Body copy readable without zoom at arm’s length  
2. Form focus does not trigger unwanted iOS zoom (inputs stay ≥16px)  
3. Primary buttons easy to tap with thumb  
4. Exam question + options comfortable under time pressure  
5. Desktop admin still feels dense enough (not oversized)  
6. `prefers-reduced-motion` unchanged; type changes are independent of motion guidelines  

---

## Related documents

- `aesthetic-improvements.md` — visual identity, density, empty states  
- `motion-guidelines.md` — motion timing and reduced-motion rules  

---

## Suggested first commit scope

1. `globals.css` — mobile-first body size (+ optional tokens)  
2. Dashboard layout gutter `px-4` on small screens  
3. One student-facing surface (exam or login helpers) upgraded to the new scale  

Measure feedback from a real phone before a full `text-xs` sweep across every table.
