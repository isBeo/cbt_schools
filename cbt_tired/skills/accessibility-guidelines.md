# Ace-Schools — Accessibility Guidelines

> WCAG-oriented guidance for the school management and CBT platform.
> Companion to `aesthetic-improvements.md`, `motion-guidelines.md`, and `typography-guidelines.md`.
>
> This is a **code and pattern review**, not a full formal audit with a screen reader on every route.

---

## Target standard

| Standard | Recommendation |
|----------|----------------|
| **WCAG 2.2 Level AA** | Primary target for a school product (staff + students) |
| **EN 301 549 / Section 508** | Largely aligned with WCAG AA if AA is met |
| **Mobile** | Same criteria; touch targets and text size matter more |

Aim for **AA** on all critical flows: login, dashboard chrome, exam taking, score entry, and results.

---

## Current strengths in the codebase

| Area | Evidence |
|------|----------|
| **Page language** | `<html lang="en">` in root layout |
| **Focus styles** | Global `:focus-visible` outline using `--ring`; buttons/inputs use focus rings |
| **Labeled login fields** | `htmlFor` + `id` on staff and student fields |
| **Error announcement** | Login error uses `role="alert"` |
| **Toggle state** | Login type buttons use `aria-pressed` |
| **Icon-only controls** | Theme toggle has clear `aria-label`; spinner has `role="status"` + `aria-label` |
| **Sidebar** | Mobile sheet has `sr-only` title/description; trigger has `sr-only` text; tooltips when collapsed |
| **Landmarks / labels** | Stats section `aria-label`; pagination `nav` labels; report sections labeled |
| **Score grids** | Inputs labeled per learner/component; progressbar with `aria-*` valuemin pattern |
| **Input zoom (iOS)** | Inputs use `text-base` on small screens (`md:text-sm`) |

Several flows already follow solid patterns. The gaps below are the highest-value improvements.

---

## Gaps vs WCAG AA (priority order)

### 1. Skip link — missing

**WCAG 2.4.1 Bypass Blocks**

No “Skip to main content” link found. Keyboard users must tab through the full sidebar/header on every page.

**Fix:** First focusable element in the root or dashboard layout:

```html
<a
  href="#main-content"
  class="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:shadow"
>
  Skip to main content
</a>
```

Put `id="main-content"` (and preferably `tabIndex={-1}`) on the main content wrapper — e.g. `SidebarInset` / dashboard `<main>`.

---

### 2. Reduced motion — missing

**WCAG 2.3.3 Animation from Interactions** (AAA, but expected for education products) + vestibular best practice

No `prefers-reduced-motion` rules found in CSS. Hover lifts, spins, and transitions always run.

**Fix:** Global CSS (align with `motion-guidelines.md`):

```css
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.01ms !important;
    scroll-behavior: auto !important;
  }
}
```

In JS animation libraries, use a reduced-motion hook and skip enter choreography when true.

---

### 3. Text size on mobile — borderline

**WCAG 1.4.4 Resize Text** / practical readability

Body is fixed at **15px**. That does not automatically fail AA, but small secondary text (`text-xs` = 12px) and dense UI hurt readability and effective touch use.

**Guidance:**

- Mobile body: **16px** (`1rem`)
- Desktop admin may stay **15px** if desired
- Exam primary content: **16–18px**
- Avoid `text-xs` for anything the user must read

See `typography-guidelines.md` for implementation approaches.

---

### 4. Touch target size — mixed

**WCAG 2.5.8 Target Size (Minimum)** — AA in WCAG 2.2: **24×24 CSS px** minimum.  
**Practical mobile target:** **44×44** (also aligns with common platform guidelines).

| Control | Current | Risk |
|---------|---------|------|
| Default button | `h-9` (36px) | Meets AA minimum; tight for thumbs |
| Icon buttons | `size-9` / `icon-sm` | Verify actual hit area |
| Sidebar menu | `h-9` | Acceptable |
| Login CTAs | `h-11` / `h-12` | Good — reuse this pattern |

**Fix:**

- Primary mobile actions ≥ `h-11` (44px)
- Ensure icon buttons have adequate padding or expanded hit areas (sidebar already uses `after:-inset-2` in places)

---

### 5. Color contrast — needs measurement

**WCAG 1.4.3 Contrast (Minimum)** — 4.5:1 normal text, 3:1 large text and UI components  
**WCAG 1.4.1 Use of Color** — do not convey meaning by colour alone

OKLCH tokens are a solid base. Still **measure** these pairs in light and dark mode:

- `muted-foreground` on `background` / `card`
- `primary` on white and on tinted chips
- Status colours (success / warning / destructive) used as **text**
- Sidebar inactive labels (`text-sidebar-foreground/70`)
- Badge and pill text
- Chart series if status is colour-only

**Tools:** browser DevTools contrast, axe, Stark, or similar.

Status meaning should also use text, icons, or patterns — not colour alone.

---

### 6. Images and non-text content

**WCAG 1.1.1 Non-text Content**

- Login hero uses a meaningful `alt` — good
- School logos and passport placeholders need accessible names or appropriate empty-state text
- Decorative icons: `aria-hidden="true"` **or** ensure the parent control has an accessible name (visible text or `aria-label`)

---

### 7. Keyboard and focus order

**WCAG 2.1.1 Keyboard · 2.4.3 Focus Order · 2.4.7 Focus Visible**

**Strengths:** focus-visible rings; sidebar shortcut (Ctrl/Cmd+B).

**Verify and fix:**

- Modals/sheets: focus trap and return focus on close (shadcn Sheet usually handles this — confirm in product)
- Stats carousel: prev/next are labeled; ensure controls are keyboard reachable
- No custom controls that are only mouse-operable
- Avoid leaving disabled controls in the tab order without reason
- Do not remove focus outlines without an equivalent visible focus style

---

### 8. Name, role, value

**WCAG 4.1.2 Name, Role, Value**

**Good examples already present:** spinner, theme toggle, progressbar, pagination `nav`, score inputs with per-cell labels.

**Audit regularly:**

- Every `size="icon"` button has an `aria-label` (or visible text)
- Data tables use `<th scope="col">` (or row scopes) for score/result grids
- Critical async feedback (exam submit, save) is announced — toasts alone may not be reliable; prefer `aria-live="polite"` for essential confirmations

---

### 9. Forms and errors

**WCAG 3.3.1 Error Identification · 3.3.2 Labels or Instructions · 3.3.3 Error Suggestion**

Login is a strong reference: visible labels, `role="alert"` on errors.

**Everywhere else:**

- Associate every input with a visible `<label>` (not placeholder-only)
- On validation failure: identify the field, describe the error, preserve the value
- Prefer `aria-invalid` + `aria-describedby` pointing at the error message over colour-only indication

---

### 10. Structure and headings

**WCAG 1.3.1 Info and Relationships · 2.4.6 Headings and Labels**

- One logical `h1` per page
- Do not skip heading levels for styling
- Primary navigation should live in a `<nav>` (or a labeled region)
- Use lists for list-like menus where appropriate

---

### 11. Exam-specific requirements (high impact)

CBT flows need stricter care than generic admin screens.

| Risk | Guidance |
|------|----------|
| Timer updates | Show urgency with text + colour; avoid live-region spam; announce critical state changes carefully |
| Question navigation | Clear “Question X of Y”; full keyboard path between questions and options |
| Options | Native radios/checkboxes (or correct ARIA), labeled; selected state not colour-only |
| Submit | Accessible confirm dialog; focus moves into the dialog and returns on cancel |
| Time-up / auto-submit | Explicit message and status so the student knows what happened |

Exam primary text and options should stay at **≥16px** with large tap rows on mobile.

---

## Compliance baseline

| Level | Scope |
|-------|--------|
| **Must** | WCAG 2.2 AA on login, dashboard chrome, exam take, results view |
| **Should** | Reduced motion, 44px primary targets on mobile, skip link |
| **Nice** | axe in CI, screen-reader pass on exam flow each release |

---

## Practical fix order

| Step | Work | Priority |
|------|------|----------|
| 1 | Skip to main content + stable `id` on main | High |
| 2 | `prefers-reduced-motion` global CSS | High |
| 3 | Contrast pass on muted text, badges, dark mode | High |
| 4 | Icon-button audit (`aria-label` everywhere) | High |
| 5 | Mobile type + target size (see typography guidelines) | High |
| 6 | Exam flow: keyboard, live regions, option labeling | High |
| 7 | Automated checks: axe-core or Playwright + axe on key routes | Medium |

---

## Implementation snippets

### Skip link + main landmark

```tsx
// Near the top of the dashboard or root shell
<a
  href="#main-content"
  className="sr-only focus:not-sr-only focus:absolute focus:z-50 focus:m-2 focus:rounded-md focus:bg-background focus:px-3 focus:py-2 focus:ring-2 focus:ring-ring"
>
  Skip to main content
</a>

// On the main content wrapper
<main id="main-content" tabIndex={-1} className="outline-none">
  {children}
</main>
```

### Icon-only button checklist

```tsx
<Button
  type="button"
  variant="outline"
  size="icon"
  aria-label="Delete exam"
>
  <TrashIcon aria-hidden="true" />
</Button>
```

### Form error pattern

```tsx
<label htmlFor="email">Staff email</label>
<input
  id="email"
  aria-invalid={Boolean(error)}
  aria-describedby={error ? "email-error" : undefined}
/>
{error ? (
  <p id="email-error" role="alert" className="text-sm text-destructive">
    {error}
  </p>
) : null}
```

### Live region for critical success (exam submit)

```tsx
<div aria-live="polite" aria-atomic="true" className="sr-only">
  {statusMessage}
</div>
```

---

## Verification methods

Use more than one method; automated tools catch only a subset of issues.

| Method | Use for |
|--------|---------|
| Lighthouse Accessibility / axe DevTools / WAVE | Automated baseline |
| Keyboard-only walkthrough (no mouse) | Focus order, traps, operability |
| VoiceOver (macOS/iOS) or NVDA (Windows) | Names, roles, live regions, exam flow |
| Contrast checkers | Text and UI component ratios |
| Real phone | Touch targets, text size, zoom behaviour |

**Do not** set `maximum-scale=1` or `user-scalable=no` on the viewport — that blocks accessibility zoom (**1.4.4**).

---

## Definition of done (per feature)

Before shipping a UI feature:

1. All interactive elements are reachable and operable by keyboard  
2. Focus is always visible  
3. Controls have accessible names  
4. Errors are identified in text and tied to fields  
5. Colour is not the only means of conveying state  
6. Motion respects `prefers-reduced-motion`  
7. Primary mobile controls meet practical target size  
8. Critical status changes are available to assistive tech where needed  

---

## Related documents

- `aesthetic-improvements.md` — visual identity and density  
- `motion-guidelines.md` — timing, easing, reduced motion  
- `typography-guidelines.md` — mobile type scale and touch-friendly text  

---

## Summary status

| WCAG theme | Status |
|------------|--------|
| Semantics / labels (many flows) | Partially strong |
| Focus visible | Good foundation |
| Skip link | Missing |
| Reduced motion | Missing |
| Contrast | Unverified — measure |
| Touch targets | Mixed; improve primary mobile actions |
| Text resize / mobile size | Improve body; avoid tiny content text |
| Exam AT support | Needs dedicated pass |

Closing **skip link**, **reduced motion**, **contrast verification**, and the **exam keyboard/AT path** would put Ace-Schools in solid WCAG 2.2 AA shape for a school product.
