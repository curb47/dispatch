# Responsive Implementation Guide

A comprehensive reference for developers implementing responsive designs across Dispatch. This guide combines design system principles, breakpoint architecture, component patterns, and implementation best practices.

---

## Table of Contents

1. [Design Tokens](#design-tokens)
2. [Responsive Breakpoints](#responsive-breakpoints)
3. [Mobile-First Philosophy](#mobile-first-philosophy)
4. [Component Adaptation Patterns](#component-adaptation-patterns)
5. [Common Patterns](#common-patterns)
6. [Layout Architecture](#layout-architecture)
7. [Touch Interactions & Accessibility](#touch-interactions--accessibility)
8. [Implementation Checklist](#implementation-checklist)
9. [Visual Design Guidelines](#visual-design-guidelines)

---

## Design Tokens

### Color System

While explicit color variables were not yet defined in the design file, the following semantic color tokens should be used throughout the application:

| Token | Purpose | Usage |
|-------|---------|-------|
| `bg-primary` | Main background | Page backgrounds, primary containers |
| `bg-elevated` | Elevated surfaces | Cards, modals, panels |
| `bg-hover` | Hover state | Interactive element states |
| `border` | Default border color | Dividers, component edges |
| `text-primary` | Primary text | Body copy, headlines |
| `text-secondary` | Secondary text | Descriptions, metadata |
| `text-muted` | Muted text | Disabled states, hints |
| `accent` | Primary action color | Buttons, active states, highlights |

### Typography

The project uses a **terminal-aesthetic** design language with pixel-perfect fonts:

| Element | Font | Size | Weight | Usage |
|---------|------|------|--------|-------|
| Branding | `font-pixel` | 14px | 400 | Logo, wordmark |
| Headings | System font | 24px | 600 | Page titles |
| Body | System font | 15px | 400 | Default content, `leading-relaxed` |
| Labels | System font | 14px | 500 | Form labels, captions |
| Monospace | `font-mono` | 13px | 400 | Code, tool output |
| Monospace (mobile) | `font-mono` | 11px | 400 | Code blocks on small screens |
| Tab labels | `font-pixel` | 10px | 500-600 | Navigation tabs (uppercase) |

### Spacing Scale

Use consistent spacing based on 4px units:

| Token | Value | Usage |
|-------|-------|-------|
| `gap-1` | 4px | Minimal gap between tightly related items |
| `gap-2` | 8px | Small gap between sibling elements |
| `gap-3` | 12px | Default gap in vertical/horizontal stacks |
| `gap-4` | 16px | Gap between major content sections |
| `gap-6` | 24px | Large separation between distinct sections |
| `gap-8` | 32px | Extra-large separation (rare) |

Padding follows the same scale:
- `px-2`, `px-3`, `px-4` for horizontal padding
- `py-2`, `py-3`, `py-4` for vertical padding

### Corner Radius

| Value | Usage |
|-------|-------|
| `0px` | Sharp edges (buttons, cards in terminal aesthetic) |
| `4px` | Subtle rounding (input fields) |
| `8px` | Modal/panel rounding |
| `36px` | Pill-shaped buttons and badges |

---

## Responsive Breakpoints

Dispatch uses a **three-tier breakpoint system** aligned with Tailwind CSS v4:

| Breakpoint | Range | Alias | Mental Model |
|-----------|-------|-------|-------------|
| **Mobile** | < 640px | `sm` | Phone held in one hand. Single column. No side-by-side. |
| **Tablet** | 640-1023px | `md` | Tablet or narrow browser. Sidebar can overlay or become horizontal tabs. |
| **Desktop** | >= 1024px | `lg` | Desktop. Full multi-column layout. No restrictions. |

### Responsive Prefix Usage

Use Tailwind's responsive prefixes consistently:

```tsx
// Default (mobile first) applies to all breakpoints
className="px-4"

// Tablet breakpoint (640px+)
className="md:px-6"

// Desktop breakpoint (1024px+)
className="lg:px-8 lg:flex-row"

// Stacking multiple overrides
className="flex-col sm:flex-row lg:grid lg:grid-cols-3"
```

### What NOT to do

- Do not use `sm:` prefix for mobile overrides — `sm:` applies at 640px and above
- Do not add tablet-specific overrides at `md:` unless truly necessary
- Prefer collapsing `md:` rules into either `sm:` (default) or `lg:` (desktop)
- Example: Use `px-4 lg:px-8` (not `px-4 sm:px-6 lg:px-8`)

---

## Mobile-First Philosophy

Dispatch designs are **mobile-first**, meaning:

1. **Default styles apply to mobile** (all breakpoints)
2. **Larger breakpoint overrides** refine the layout for tablets and desktops
3. **Never hide content on mobile** — adapt the presentation instead

### Example: Responsive Header

```tsx
// Mobile: compact, centered toggle
// Desktop: full-width, elements spread across
<header className="px-4 sm:px-8 py-4 sm:py-5">
  <div className="flex items-center justify-between">
    <Wordmark className="text-sm" />                    {/* Small on mobile, stays small */}
    <ChatAdminToggle className="px-3 py-2" />          {/* Touch-friendly on mobile */}
    <SettingsButton className="p-2 -m-2 sm:p-0" />     {/* Generous tap target on mobile */}
  </div>
</header>
```

---

## Component Adaptation Patterns

### 1. Flex Direction Stacking

Use `flex-col` by default, switch to `flex-row` at larger breakpoints:

```tsx
// Mobile: stacked vertically
// Tablet+: side-by-side
<div className="flex flex-col gap-3 sm:flex-row sm:gap-4">
  <button className="flex-1">Primary Action</button>
  <button className="flex-1">Secondary Action</button>
</div>
```

### 2. Width & Sizing Patterns

#### Full-Width on Mobile, Constrained on Desktop

```tsx
<div className="w-full lg:max-w-2xl lg:mx-auto">
  {/* Content expands to edges on mobile, centered on desktop */}
</div>
```

#### Sidebar Visibility Patterns

```tsx
// Desktop: vertical sidebar
// Mobile/Tablet: horizontal tabs or hidden
<aside className="hidden lg:flex lg:flex-col lg:w-[180px]">
  {/* Sidebar content */}
</aside>

<nav className="lg:hidden flex flex-row gap-0 overflow-x-auto">
  {/* Horizontal tab bar */}
</nav>
```

### 3. Grid Adaptation

Single column on mobile, multi-column on desktop:

```tsx
// Mobile: 1 column
// Tablet: 2 columns
// Desktop: 3 columns
<div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
  {items.map(item => <Card key={item.id} {...item} />)}
</div>
```

### 4. Modal Behavior

```tsx
// Mobile: full-screen bottom sheet
// Desktop: centered modal with fixed width
<div className="fixed inset-0 flex items-end sm:items-center sm:justify-center">
  <div className="w-full h-full sm:h-auto sm:max-w-lg bg-bg-elevated">
    {/* Modal content */}
  </div>
</div>
```

### 5. Touch Target Expansion

Expand hit areas on mobile without affecting desktop layout:

```tsx
// Button with generous tap target on mobile, normal padding on desktop
<button className="p-2 -m-2 sm:p-0 sm:m-0 hover:bg-bg-hover">
  {/* Expands hitbox by 2px padding with -2px negative margin */}
</button>
```

---

## Common Patterns

### Pattern 1: Chat Messages with Offset

**Desktop**: User messages offset right, assistant messages offset left (shows who's speaking)
**Mobile**: Full-width messages (offset would waste space)

```tsx
<div className="max-w-2xl mx-auto">
  <div className="flex flex-col gap-4 px-4 sm:px-8">
    {/* User message */}
    <div className="sm:ml-16">
      {/* Message content */}
    </div>
    
    {/* Assistant message */}
    <div className="sm:mr-16">
      {/* Message content */}
    </div>
  </div>
</div>
```

### Pattern 2: Admin Sidebar to Horizontal Tabs

**Desktop (lg)**: Vertical 180px sidebar
**Mobile/Tablet (< lg)**: Horizontal scrollable tab bar below header

```tsx
<nav className="flex flex-row overflow-x-auto border-b gap-0 px-2 py-2
                lg:flex-col lg:w-[180px] lg:border-b-0 lg:border-r lg:p-4 lg:gap-1">
  {NAV_ITEMS.map(item => (
    <button
      key={item.path}
      className="px-3 py-2.5 text-sm whitespace-nowrap
                 lg:w-full lg:text-left lg:px-2 lg:py-2"
    >
      {item.label}
    </button>
  ))}
</nav>
```

### Pattern 3: Form Field Stacking

**Mobile**: Single column, full-width fields
**Desktop**: Two-column layout where natural

```tsx
<div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
  <div className="sm:col-span-1">
    <input type="text" placeholder="First Name" />
  </div>
  <div className="sm:col-span-1">
    <input type="text" placeholder="Last Name" />
  </div>
  <div className="sm:col-span-2">
    <input type="email" placeholder="Email" />
  </div>
</div>
```

### Pattern 4: Approval Input Stacking

**Mobile**: Input stacks above button (full-width button for easy tapping)
**Desktop**: Input and button inline

```tsx
<form className="flex flex-col sm:flex-row sm:items-center gap-3">
  <input
    type="text"
    placeholder="Enter decision..."
    className="flex-1"
  />
  <button
    type="submit"
    className="w-full sm:w-auto py-3 sm:py-2 font-pixel px-4"
  >
    Approve
  </button>
</form>
```

### Pattern 5: Collapsible Sections

Tool call cards, workflow steps, and form sections are collapsible by default. This works identically on all breakpoints — no responsive changes needed.

```tsx
<button
  onClick={() => setExpanded(!expanded)}
  className="w-full flex items-center justify-between p-4 hover:bg-bg-hover"
>
  <span className="font-semibold">Tool: fetch_weather</span>
  <ChevronIcon className={expanded ? "rotate-180" : ""} />
</button>

{expanded && (
  <div className="px-4 py-3 bg-bg-hover">
    {/* Tool arguments, result, etc. */}
  </div>
)}
```

---

## Layout Architecture

### Single-Column Foundation

Dispatch uses **single-column layouts** as the foundation:

1. **Mobile (< 640px)**: Content flows in one vertical column
2. **Tablet (640-1023px)**: Still primarily single column, but navigation moves to horizontal tabs
3. **Desktop (>= 1024px)**: Adds sidebar (180px) for navigation

This means:
- Never use multiple columns on mobile
- Sidebar content becomes horizontal tabs or overlays on tablet
- Desktop gains the sidebar — it's not a responsive overlay, it's a permanent structural element

### Common Layouts

#### Chat Mode Layout

```
┌─────────────────────────────────────┐
│ Header: DISPATCH | Chat/Admin | ⚙️  │
├─────────────────────────────────────┤
│                                     │
│ Chat messages (full-width on mobile)│
│                                     │
├─────────────────────────────────────┤
│ [Input field          ] [Send]      │
└─────────────────────────────────────┘
```

#### Admin Mode Layout

**Mobile/Tablet (< 1024px):**
```
┌─────────────────────────────────────┐
│ Header: DISPATCH | Chat/Admin | ⚙️  │
├─────────────────────────────────────┤
│ [Agents][Tools][Skills][Workflows]  │ ← Horizontal tabs
├─────────────────────────────────────┤
│ Content Area (list or form)         │
│                                     │
└─────────────────────────────────────┘
```

**Desktop (>= 1024px):**
```
┌─────────────────────────────────────────────────┐
│ Header: DISPATCH | Chat/Admin | ⚙️            │
├──────────┬────────────────────────────────────┤
│ MANAGE   │ Content Area                        │
│ Agents   │ (list or form)                      │
│ Tools    │                                     │
│ Skills   │                                     │
│ Workflows│                                     │
├──────────┴────────────────────────────────────┤
```

### Container Constraints

Use max-width constraints to prevent content from stretching too wide on large screens:

```tsx
// For chat messages
<div className="max-w-2xl mx-auto">
  {/* Messages stay readable at 2xl max-width */}
</div>

// For forms and content
<main className="max-w-4xl mx-auto px-4">
  {/* Content stays centered and readable */}
</main>
```

---

## Touch Interactions & Accessibility

### Minimum Touch Target Sizes

Apple HIG requires **44x44px minimum** for touch targets. Audit every interactive element:

| Element | Current Size | Mobile Fix | Notes |
|---------|-------------|-----------|-------|
| Settings gear | 16x16px SVG | Add `p-2 -m-2` | Creates 32x32px hit area |
| Chat/Admin toggle | `px-3 py-1` (~48x28px) | Add `py-2 sm:py-1` | Ensure 44px height on mobile |
| Tool card toggle | Full-width, `py-2.5` | Already adequate | 44px+ height |
| Admin nav items | `px-3 py-2.5` | Add `py-3 sm:py-2` | 44px+ height on mobile tabs |
| Form section toggle | Full-width, `py-2` | Add `py-3 sm:py-2` | Minimum 44px |
| List row "Edit" button | Text-only | Wrap in `py-2 px-3 -my-1` | Creates 44x44px area |
| Send button | `px-5 py-3` | Already adequate | 44px height |
| Workflow "Add Step" | Variable | Ensure 44px `h-` or `py-` | Stack vertically on mobile |

### Touch Target Example

```tsx
// Good: Uses padding + negative margin to expand hit area without affecting layout
<button className="p-2 -m-2 sm:p-0 sm:m-0">
  <Icon size={16} />
</button>

// Bad: Increases padding affects layout, may break alignment
<button className="p-6">
  <Icon size={16} />
</button>
```

### Keyboard Behavior

- **Chat input**: Virtual keyboard pushes viewport up. Use `h-dvh` (dynamic viewport height) not `h-screen`
- **Admin forms**: Browser default scroll-into-view on focus is sufficient
- **Input focus**: Ensure focused input receives visual focus indicator (outline, background change)

### Avoiding Horizontal Scroll

- Never force horizontal scroll on phones
- Code blocks (`<pre>`) in tool cards use `overflow-x-auto` — reduce font size on mobile (`text-[11px] sm:text-xs`)
- Forms, messages, and navigation should never require horizontal scroll

---

## Implementation Checklist

Use this checklist when implementing responsive features or new components:

### Phase 1: Foundation (Before Writing UI)

- [ ] Identify the primary content (what should be above the fold on mobile)
- [ ] Sketch the single-column mobile layout
- [ ] Identify what changes at tablet breakpoint (if anything)
- [ ] Identify what changes at desktop breakpoint
- [ ] Document your breakpoint decisions (why does X change at `lg:` vs `sm:`?)

### Phase 2: Mobile-First HTML

- [ ] All styles default to mobile (no `sm:` prefix on first style)
- [ ] Build HTML/JSX without any responsive prefixes — it should work on mobile
- [ ] Verify content order makes sense on mobile (top to bottom, most important first)
- [ ] Check that all text is readable (no text overflow, font size >= 16px for inputs)

### Phase 3: Touch Targets

- [ ] Every interactive element has >= 44px in at least one dimension on mobile
- [ ] Buttons with icons: add `p-2 -m-2 sm:p-0 sm:m-0` if needed
- [ ] Form fields: ensure `py-3` or `py-4` on mobile
- [ ] List item rows: ensure full-width, `py-4 sm:py-3`

### Phase 4: Breakpoint Overrides

- [ ] At `lg:` (desktop), add layout changes (sidebar appears, forms go 2-column, etc.)
- [ ] At `md:` (tablet), only add rules if tablet truly differs from mobile behavior
- [ ] Test at 640px breakpoint — do `sm:` overrides look correct?
- [ ] Test at 1024px breakpoint — does `lg:` layout appear correctly?

### Phase 5: Content Verification

- [ ] No horizontal scrolling on mobile
- [ ] No text cutoff at any breakpoint
- [ ] Images scale appropriately (use `max-w-full` or `w-full`)
- [ ] Modals on mobile are full-screen or cover most of viewport
- [ ] Forms on mobile are single-column with full-width fields

### Phase 6: Visual Testing

- [ ] Chrome DevTools: test on iPhone SE (375px), iPhone 15 (393px), iPad (768px), Desktop (1440px)
- [ ] Verify no layout shift when moving between breakpoints
- [ ] Check line-height and paragraph spacing — is text comfortably readable?
- [ ] Verify color contrast meets WCAG AA standards

### Phase 7: Interactions

- [ ] Tap targets: use Inspector to verify >= 44x44px hit areas
- [ ] Keyboard: tab order makes sense, focus visible, no keyboard traps
- [ ] Touch: test on actual device if possible (simulator ≠ real touch)
- [ ] Swipe: only on horizontal scrollable areas, never full-screen navigation

### Phase 8: Final Review

- [ ] No `sm:` prefix on "default" styles — prefix only changes, not baseline
- [ ] No hardcoded pixel widths unless truly necessary (prefer `max-w-`, `flex-1`, `fill-*`)
- [ ] All spacing uses the 4px scale (`gap-3`, `px-4`, `py-3`)
- [ ] Typography uses project font scale (no arbitrary `text-[19px]` unless justified)
- [ ] No separate mobile components — all adaptation is via Tailwind utilities

---

## Visual Design Guidelines

### Mobile-First Message Hierarchy

**Mobile (< 640px):**
- Large, bold titles (24px+)
- Short, punchy descriptions
- One primary action per section
- Secondary actions in overflow menus or lower on page
- Full-width buttons with generous padding

**Desktop (>= 1024px):**
- Same visual hierarchy, but can be denser
- Sidebars provide secondary navigation
- More actions visible without scrolling
- Buttons can be icon-only if context is clear

### Color and Contrast

Terminal-aesthetic design uses **high contrast**:

- Text on backgrounds must have >= 4.5:1 contrast ratio (WCAG AA)
- Active states: use accent color (not just opacity change)
- Hover/focus states: background change, not just color shift
- Disabled states: reduced opacity + gray text

### Spacing and Density

**Mobile**: Generous spacing
- Buttons: `px-4 py-3` minimum
- Lists: `py-4` per row
- Cards: `p-4` inner padding, `gap-4` between cards
- Sections: `gap-6` between major sections

**Desktop**: Can be slightly denser, but maintain clarity
- Buttons: `px-4 py-2` (same horizontal, tighter vertical)
- Lists: `py-3` per row (slightly less than mobile)
- Cards: `p-4` inner padding (same as mobile)
- Sections: `gap-6` between major sections (same as mobile)

### Typography Scale

```
Title (H1):        24px / 32px line-height
Subtitle (H2):     18px / 28px line-height
Body:              15px / 24px line-height (leading-relaxed)
Label:             14px / 20px line-height
Small text:        12px / 18px line-height
Monospace:         13px / 20px line-height (code blocks)
Monospace (mobile):11px / 16px line-height (to prevent horizontal scroll)
```

### Animation & Transitions

- Modal entrance: `animate-in` slide-up on mobile, fade on desktop
- State changes: 200-300ms transitions (not instant)
- Loading states: gentle spinner or skeleton (don't freeze UI)
- No parallax or complex animations on mobile (battery impact)

### Dark Mode Considerations

While the project uses a terminal-aesthetic theme, ensure:
- Text colors are semantic (use `text-primary`, `text-secondary`)
- Background colors adapt (use `bg-primary`, `bg-elevated`)
- Borders adapt (use `border` token, not hardcoded `#333`)
- All color changes should be theme-driven, not breakpoint-driven

---

## Real-World Implementation Examples

### Example 1: Responsive Admin Sidebar

```tsx
// components/admin/admin-sidebar.tsx
export default function AdminSidebar({ currentPath, navigate }: AdminSidebarProps) {
  return (
    <nav className={[
      // Shared styles
      'bg-bg-elevated border-border',
      // Mobile/tablet: horizontal scrollable tabs
      'flex flex-row overflow-x-auto border-b',
      'gap-0 px-2 py-2',
      // Desktop: vertical sidebar
      'lg:flex-col lg:w-[180px] lg:shrink-0 lg:border-b-0 lg:border-r lg:p-4 lg:gap-1',
    ].join(' ')}>
      {/* Hide "MANAGE" label on mobile */}
      <span className="hidden lg:block font-pixel text-[8px] uppercase tracking-wider text-text-muted mb-3 px-2">
        Manage
      </span>
      
      {NAV_ITEMS.map(({ path, label, icon }) => {
        const active = currentPath.startsWith(path);
        return (
          <button
            key={path}
            onClick={() => navigate(path)}
            className={[
              // Shared mobile/tablet styles
              'flex items-center gap-2 px-3 py-2.5 text-sm whitespace-nowrap',
              // Desktop overrides
              'lg:w-full lg:text-left lg:rounded-sm lg:px-2 lg:py-2',
              // Active/inactive states
              active
                ? 'text-accent bg-accent/10'
                : 'text-text-secondary hover:text-text-primary hover:bg-bg-hover',
            ].join(' ')}
          >
            <span className="text-xs">{icon}</span>
            {label}
          </button>
        );
      })}
    </nav>
  );
}
```

### Example 2: Responsive Form with Stacked Fields

```tsx
// Mobile: single column
// Desktop: two-column with full-width email
<form className="flex flex-col gap-4">
  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
    <div>
      <label className="block text-sm font-medium mb-2">First Name</label>
      <input type="text" placeholder="John" className="w-full px-3 py-3 sm:py-2 rounded border border-border" />
    </div>
    <div>
      <label className="block text-sm font-medium mb-2">Last Name</label>
      <input type="text" placeholder="Doe" className="w-full px-3 py-3 sm:py-2 rounded border border-border" />
    </div>
  </div>
  
  <div className="sm:col-span-2">
    <label className="block text-sm font-medium mb-2">Email</label>
    <input type="email" placeholder="john@example.com" className="w-full px-3 py-3 sm:py-2 rounded border border-border" />
  </div>

  <div className="flex flex-col sm:flex-row gap-3 mt-4">
    <button type="submit" className="w-full sm:w-auto px-4 py-3 sm:py-2 font-pixel">
      Submit
    </button>
    <button type="reset" className="w-full sm:w-auto px-4 py-3 sm:py-2 font-pixel">
      Reset
    </button>
  </div>
</form>
```

### Example 3: Full-Screen Modal on Mobile, Centered on Desktop

```tsx
// components/settings-modal.tsx
<div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center bg-black/50">
  <div className="modal-enter relative z-10 w-full h-full sm:h-auto sm:max-w-lg sm:mx-4 sm:max-h-[85vh] 
                  flex flex-col bg-bg-elevated border-0 sm:border border-border rounded-t-lg sm:rounded-lg">
    
    {/* Header */}
    <div className="flex items-center justify-between p-4 sm:p-5 border-b border-border">
      <h2 className="text-lg font-semibold">Settings</h2>
      <button className="p-2 -m-2 sm:p-0 sm:m-0 hover:bg-bg-hover">
        <XIcon size={16} />
      </button>
    </div>

    {/* Content */}
    <div className="flex-1 overflow-y-auto p-4 sm:p-5">
      {/* Settings sections */}
    </div>
  </div>
</div>

/* CSS in index.css */
@keyframes sheet-enter {
  from { transform: translateY(100%); }
  to { transform: translateY(0); }
}

@media (max-width: 639px) {
  .modal-enter {
    animation: sheet-enter 0.25s ease-out;
  }
}
```

---

## Debugging Responsive Issues

### Common Problems and Solutions

| Problem | Cause | Solution |
|---------|-------|----------|
| Horizontal scroll on mobile | Content wider than viewport | Use `w-full`, `max-w-full`, check overflowing text/images |
| Layout shift at breakpoint | Hardcoded widths, conflicting prefixes | Use `flex-1`, `fill-container`, verify prefix precedence |
| Touch target too small | Button padding insufficient | Add `p-2 -m-2` or increase `py-` value |
| Text unreadable on mobile | Font size too small (< 16px), line height too tight | Ensure 16px+ base size, use `leading-relaxed` |
| Sidebar not appearing on desktop | Missing `lg:` prefix | Check `hidden lg:block` or `lg:flex` |
| Modal covering content | Not using fixed positioning | Use `fixed inset-0` for overlay, position modal inside |
| Form too narrow on tablet | Sidebar not responsive | Convert sidebar to tabs at `lg:` only |

### Testing Tools

- **Chrome DevTools**: Device emulation, responsive mode (Ctrl+Shift+M / Cmd+Shift+M)
- **Safari**: Responsive Design Mode (Cmd+Option+R)
- **React DevTools**: Check component props, breakpoint values
- **Lighthouse**: Performance, accessibility audits

### Quick Verification Steps

1. Open DevTools, toggle device emulation
2. Test on iPhone SE (375px), iPhone 15 (393px), iPad (768px), Desktop (1440px)
3. Scroll vertically — should not require horizontal scroll
4. Tap all buttons — should have >= 44px hit area
5. Rotate to landscape — layout should adapt without breaking
6. Change font size (browser zoom) — text should remain readable

---

## Design System Integration

When creating new components or pages:

1. **Use existing color tokens** (`bg-primary`, `text-muted`, etc.)
2. **Follow the spacing scale** (4px units: `gap-3`, `p-4`)
3. **Apply typography scale** (use defined font sizes, not arbitrary values)
4. **Implement mobile-first** (default styles on mobile, overrides at larger breakpoints)
5. **Ensure touch targets** (minimum 44x44px on mobile)
6. **Test at three breakpoints** (< 640px, 640-1023px, >= 1024px)

---

## References

- [Tailwind CSS Responsive Design](https://tailwindcss.com/docs/responsive-design)
- [Apple Human Interface Guidelines - Touch Targets](https://developer.apple.com/design/human-interface-guidelines/ios)
- [Project Responsive Design Spec](../specs/future/responsive-design.md)
- [Architecture Documentation](./ARCHITECTURE.md)
- [Best Practices](./BEST-PRACTICES.md)

---

**Last Updated**: April 2, 2026  
**Author**: Claude Code  
**Status**: Reference Document
