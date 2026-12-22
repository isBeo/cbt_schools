# Ace-Schools — Motion Design Guidelines

> Advanced motion patterns for admin dashboards. Companion to `aesthetic-improvements.md`.
> Motion should clarify hierarchy, confirm actions, and reduce cognitive load — never entertain.

---

## 1. Core principles

| Principle | Practical meaning |
|-----------|-------------------|
| **Purposeful** | Every animation answers: “What changed?” or “What can I do next?” |
| **Fast and calm** | 120–250ms for UI feedback; 300–400ms only for larger layout shifts |
| **Interruptible** | Prefer CSS transitions; avoid long JS sequences that fight the user’s next click |
| **Respect reduced motion** | Always honour `prefers-reduced-motion` |
| **Spatial consistency** | Elements enter/exit from a logical direction (sidebar from left, drawers from right, toasts from top-right) |

---

## 2. Layout and navigation motion

### Sidebar collapse / expand

- Width change: `transition-[width] duration-200 ease-[cubic-bezier(0.32,0.72,0,1)]`
- Labels: fade + slight horizontal shift, not scale
- Icons stay fixed; only text and padding animate
- Active indicator can slide between items (shared layout style) or crossfade colour

### Page / route transitions

Keep them minimal:

- Content area: opacity 0 → 1 + translateY(6px → 0) over ~180ms
- Do **not** animate the sidebar or header on every route change
- Optional: crossfade only the main pane; leave chrome static for orientation

### Sticky header

Already good (blur + border). On scroll, optional subtle shadow fade-in is enough — no height morphing.

---

## 3. Data and feedback patterns

### Stat cards and KPI tiles

- **Staggered enter** on first load: each card delayed by 40–60ms
- Number count-up only once per mount (and only if the value is meaningful); keep duration short (~600–800ms) with ease-out
- Hover: lift (`-translate-y-1`) + soft shadow; no scale on the whole card
- Value change: brief flash of success/warning colour, then settle

### Tables

- Row hover: background only (no scale)
- Expandable row: height + opacity of detail panel; use `grid-template-rows: 0fr → 1fr` for smooth open/close
- Sort indicator: rotate chevron 180° in 150ms
- Bulk selection: checkbox scale-in + row background tint together

### Charts

- Bars/lines draw once on enter (Recharts supports animation props)
- Disable re-animation on every filter change if it feels noisy; prefer crossfade of series
- Tooltip: fade + slight offset, not bounce

### Toasts and inline alerts

- Enter from the edge they live on (top-right for Sonner)
- Exit: fade + slide the same direction
- Success/error colour is the message; motion stays neutral

---

## 4. Forms and dialogs

### Dialogs / sheets

- Overlay: fade 150ms
- Panel: scale from 0.96 → 1 + fade, or slide from bottom on mobile
- Focus trap + return focus on close (accessibility first)
- Nested dialogs: only the topmost moves; avoid stacking animations

### Form validation

- Error message: height collapse/expand or simple fade; no shake on every keystroke
- Invalid field: brief border colour transition; optional one soft shake only on submit failure
- Success state after save: button → checkmark morph or short colour pulse, then idle

### Destructive actions

- Confirm dialog should feel slightly heavier (a bit more duration or a distinct enter direction)
- Still no drama — calm is professional

---

## 5. Advanced patterns worth using

### Shared element / layout transitions

When the same entity appears in list and detail:

- Morph card → detail panel (Framer Motion `layoutId` or View Transitions API)
- Best for exam cards → exam detail, student row → student profile
- Use sparingly; one shared transition per flow is enough

### Optimistic UI with motion

- On submit: immediately move the row/card to the new state with a short transition
- If the server fails: reverse the motion and show the error
- Feels faster and more trustworthy than a spinner that blocks the whole table

### Skeleton → content

- Skeleton shapes should match final layout (same card grid, same row height)
- Crossfade skeleton → real content (opacity) instead of a hard cut
- Avoid shimmer that runs forever; stop when data arrives

### Progress and long tasks

- Determinate progress bars: smooth width transitions
- Indeterminate: subtle, continuous, not bouncing
- Exam timer: colour shift only when urgency changes (e.g. last 5 minutes) — no pulsing until critical

### Command palette / search

- Backdrop fade + panel scale from top
- Result list: stagger items lightly (20–30ms)
- Keyboard highlight moves with no lag

---

## 6. Timing and easing cheatsheet

| Use case | Duration | Easing |
|----------|----------|--------|
| Hover / colour / border | 120–150ms | `ease` or `ease-out` |
| Button press | 80–100ms | `ease-out` |
| Dropdown / popover | 150–200ms | `cubic-bezier(0.16, 1, 0.3, 1)` |
| Sidebar width | 200–250ms | `cubic-bezier(0.32, 0.72, 0, 1)` |
| Page content enter | 180–220ms | `ease-out` |
| Dialog enter | 200–250ms | `cubic-bezier(0.16, 1, 0.3, 1)` |
| Layout expand (row/detail) | 250–350ms | same spring-like curve |
| Number count-up | 600–800ms | `ease-out` |

Avoid linear for UI; avoid long bounce/spring on admin chrome.

---

## 7. Reduced motion

Always provide a path that removes or flattens animation:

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

In JS libraries (Framer Motion, etc.), use their `useReducedMotion` hook and skip enter animations when true.

---

## 8. Stack-friendly implementation notes (Ace-Schools)

Stack: Next.js 16, React 19, Tailwind CSS 4, shadcn/ui, `tw-animate-css`, Recharts, Sonner.

**Prefer in this order:**

1. **CSS / Tailwind transitions** for hover, focus, colour, width, opacity
2. **View Transitions API** (Next.js supports experimental view transitions) for page-level crossfades
3. **Framer Motion** (or Motion One) only where you need layout animations, shared elements, or staggered lists

### Performance rules

- Prefer `transform` and `opacity` (compositor-friendly)
- Avoid animating `height: auto` directly; use `grid-template-rows: 0fr / 1fr` or measure once
- Do not animate layout on every filter keystroke

### Exam screen specifics

- Question change: short crossfade or horizontal slide (direction matching “next/previous”)
- Option select: instant border/background change (≤100ms) so it feels responsive under stress
- Timer warning: colour only until the final minute, then optional gentle pulse

---

## 9. What to avoid in admin UIs

- Parallax and scroll-jacking
- Large entrance choreography on every page load
- Continuous ambient animation (floating orbs, endless shimmer)
- Bouncy springs on tables, forms, or destructive confirms
- Animating layout on every filter keystroke

---

## 10. Practical adoption path for Ace-Schools

| Step | Work | Priority |
|------|------|----------|
| 1 | Global reduced-motion media query + duration tokens in CSS | First |
| 2 | Sidebar width + active indicator; header shadow on scroll | High |
| 3 | Staggered stat cards + calm page enter | High |
| 4 | Tables: row expand, sort chevron, selection feedback | Medium |
| 5 | Exam flow: question transition + option select + timer urgency | High (student-facing) |
| 6 | Optional later: shared element list → detail, View Transitions between major routes | Later |

---

## Suggested CSS duration tokens

Add to the design system (e.g. in `globals.css` under `@theme` or `:root`):

```css
:root {
  --motion-fast: 120ms;
  --motion-normal: 180ms;
  --motion-slow: 250ms;
  --motion-count: 700ms;

  --ease-out-soft: cubic-bezier(0.16, 1, 0.3, 1);
  --ease-sidebar: cubic-bezier(0.32, 0.72, 0, 1);
}
```

Use these instead of one-off values so timing stays consistent across the app.

---

## Related documents

- `aesthetic-improvements.md` — broader visual and identity recommendations
