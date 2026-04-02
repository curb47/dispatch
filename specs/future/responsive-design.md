# Responsive Design System

## Core Principle

Dispatch is a terminal-aesthetic agent platform. On mobile, it should feel like a purpose-built tool -- not a desktop app crammed into a phone. Every adaptation removes friction; none adds UI chrome.

The mental model stays constant across breakpoints: you are either **chatting with agents** or **managing resources**. The responsive system preserves this binary with zero mode confusion.

---

## Breakpoints

Three breakpoints. No more.

| Token | Width | Mental Model |
|-------|-------|-------------|
| `sm` | < 640px | Phone held in one hand. Single column. No side-by-side. |
| `md` | 640-1023px | Tablet or narrow browser. Sidebar can overlay. |
| `lg` | >= 1024px | Desktop. Current layout as-is. |

Tailwind v4 already defines `sm:640px` and `lg:1024px`. Add `md:` at 768px only if tablet-specific overrides are needed; prefer collapsing to just `sm` and `lg`.

---

## 1. Header

### Current (lg)

```
+--------------------------------------------------------------+
|  DISPATCH          [Chat] [Admin]        Auto . Sonnet  [gear]|
+--------------------------------------------------------------+
```

### Phone (sm)

```
+----------------------------------------------+
|  DISPATCH    [Chat|Admin]            [gear]  |
+----------------------------------------------+
```

**Changes at `sm`:**

- Wordmark stays left-aligned. Already compact at `text-sm`.
- Chat/Admin toggle stays centered. Already small (`px-3 py-1 text-xs`). No change needed.
- Settings summary text (e.g. "Auto . Sonnet 4") is already `hidden sm:inline` -- correct. Only the gear icon shows on phones.
- Horizontal padding drops from `px-8` to `px-4`. Already handled via `px-4 sm:px-8`.
- Vertical padding drops from `py-5` to `py-4`. Already handled via `py-4 sm:py-5`.

**No new components needed.** The header is already responsive. Confirm the touch target on the gear icon meets 44x44px minimum (currently 16x16 SVG -- the button itself needs `min-w-[44px] min-h-[44px]` or equivalent padding).

### Implementation

File: `ui/src/components/settings-button.tsx`

Add touch-friendly padding to the button:
```
- className="flex items-center gap-2 text-text-muted ..."
+ className="flex items-center gap-2 text-text-muted ... p-2 -m-2 sm:p-0 sm:m-0"
```

This gives a generous tap target on phones without affecting desktop layout.

---

## 2. Chat Mode

### Current (lg)

```
+--------------------------------------------------------------+
| Header                                                       |
+--------------------------------------------------------------+
|                                                              |
|   [User message, right-offset]                               |
|   [Assistant message, left-offset with tool cards]           |
|                                                              |
+--------------------------------------------------------------+
| [Ask anything...                                    ] [Send] |
+--------------------------------------------------------------+
```

Messages sit in a `max-w-2xl mx-auto` container. User messages have `sm:pl-16`, assistant messages have `sm:pr-16`. This offset creates visual asymmetry showing who is speaking.

### Phone (sm)

```
+----------------------------------------------+
| Header                                       |
+----------------------------------------------+
|                                              |
| [User message, full width]                   |
| [Assistant message, full width]              |
|                                              |
+----------------------------------------------+
| [Ask anything...                     ] [Send]|
+----------------------------------------------+
```

**Changes at `sm`:**

- **Message offset removed.** The `sm:pl-16` / `sm:pr-16` classes already do this correctly -- at `< 640px`, no offset is applied, so messages use full width. No change needed.
- **Message container padding.** Currently `px-4 sm:px-8`. Correct as-is.
- **Input area.** Currently `px-4 sm:px-8 py-4 sm:py-5`. Correct as-is. The input is full-width with a fixed Send button. This works on phones.
- **Empty state.** The `>_` prompt and "Ready for input" text center naturally. No change.
- **Auto-scroll.** Works the same. No change.

### Tool Call Cards on Mobile

Tool call cards (`ToolCallCard.tsx`) are already collapsible -- header shows tool name, expand to see args/result. This is the correct pattern for mobile.

**One refinement:** The `pre` blocks inside tool cards use `overflow-x-auto`, which creates horizontal scrolling for wide JSON. On phones, add `text-[11px]` to the pre blocks at `sm` to reduce the likelihood of overflow:

File: `ui/src/components/ToolCallCard.tsx`

```
- <pre className="text-xs font-mono ..."
+ <pre className="text-[11px] sm:text-xs font-mono ..."
```

This is a minor typography adjustment. The collapsible pattern is already the right mobile solution -- no architectural change needed.

### Streaming Responses on Mobile

Streaming works identically. The `text-[15px]` body text with `leading-relaxed` is comfortable on phone screens (roughly 16px equivalent). The streaming cursor animation is lightweight. No changes needed.

### Workflow Progress on Mobile

The timeline component (`WorkflowProgress.tsx`) uses a vertical timeline with status icons on the left and content on the right. This is already a single-column layout.

**One refinement:** Step cards that expand to show agent output use `px-4 py-3` which is fine. But on phones, the gap between the timeline track and the step content (`gap-4`) could be tightened:

File: `ui/src/components/WorkflowProgress.tsx`

```
- <div className="flex gap-4">
+ <div className="flex gap-3 sm:gap-4">
```

### Approval Gates on Mobile

The `ApprovalInput` component is a form with a text input and an "Approve" button. On phones, this should stack vertically when the input text would be uncomfortably narrow:

File: `ui/src/components/WorkflowProgress.tsx` (ApprovalInput)

```
- <form onSubmit={handleSubmit} className="flex items-center gap-3 px-4 py-3">
+ <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row sm:items-center gap-3 px-4 py-3">
```

And the Approve button should go full-width on phones:

```
- className="font-pixel ... px-4 py-2 ..."
+ className="font-pixel ... px-4 py-3 sm:py-2 w-full sm:w-auto ..."
```

This gives the button a larger touch target (full-width, taller) and makes it visually distinct as a primary action.

### Agent Picker on Mobile

The agent picker currently lives in the Settings modal. On phones, it is accessed via the gear icon. This is the correct pattern -- no floating picker cluttering the chat view. The picker items (`PickerItem`) already use `px-3 py-2.5` which meets touch target guidelines.

No changes needed.

---

## 3. Admin Mode

### Current (lg)

```
+--------------------------------------------------------------+
| Header                                                       |
+------+-------------------------------------------------------+
| NAV  |  Content (list or form)                               |
| 180px|                                                       |
|      |                                                       |
+------+-------------------------------------------------------+
```

The sidebar (`AdminSidebar`) is a fixed 180px `<nav>` with four items: Agents, Tools, Skills, Workflows.

### Phone (sm)

The sidebar disappears. Navigation moves to a **horizontal tab bar below the header**.

```
+----------------------------------------------+
| Header                                       |
+----------------------------------------------+
| [Agents] [Tools] [Skills] [Workflows]        |
+----------------------------------------------+
|                                              |
|  Content (list or form)                      |
|                                              |
+----------------------------------------------+
```

**Why a tab bar, not a hamburger or bottom sheet:**

- Only 4 items. A hamburger menu hides them behind a tap -- unnecessary friction for a small nav.
- A bottom sheet feels heavy for persistent navigation.
- Horizontal tabs are scannable, always visible, and match the Chat/Admin toggle pattern already in the header.
- The tab bar scrolls horizontally if items overflow (they won't at 4 items, but this protects against future additions like MCP Servers).

### Implementation

File: `ui/src/components/admin/admin-layout.tsx`

```tsx
export default function AdminLayout({ currentPath, navigate, children }: AdminLayoutProps) {
  return (
    <div className="flex flex-col lg:flex-row flex-1 min-h-0">
      <AdminSidebar currentPath={currentPath} navigate={navigate} />
      <main className="flex-1 overflow-y-auto p-4 sm:p-6 lg:p-8">
        {children}
      </main>
    </div>
  );
}
```

File: `ui/src/components/admin/admin-sidebar.tsx`

The sidebar becomes a responsive component:

- `lg`: Vertical sidebar, 180px wide, as today.
- `< lg`: Horizontal scroll row, full width, pinned below header.

```tsx
export default function AdminSidebar({ currentPath, navigate }: AdminSidebarProps) {
  return (
    <nav className={[
      // Shared
      'bg-bg-elevated border-border',
      // Phone/tablet: horizontal tabs
      'flex flex-row overflow-x-auto border-b lg:border-b-0',
      'gap-0 px-2 py-2',
      // Desktop: vertical sidebar
      'lg:flex-col lg:w-[180px] lg:shrink-0 lg:border-r lg:p-4 lg:gap-1',
    ].join(' ')}>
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
              'flex items-center gap-2 px-3 py-2.5 text-sm whitespace-nowrap',
              'lg:w-full lg:text-left lg:rounded-sm lg:px-2 lg:py-2',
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

### Admin List Views on Mobile

List views (agents, tools, skills, workflows) use `resource-list.tsx` which renders rows with name, status badge, and an edit button. On phones:

- Rows stack naturally since they are already block-level elements.
- The filter bar (`[All] [Draft] [Active] ...` + search) should wrap. Add `flex-wrap` to the filter container.
- The "New" button should remain in the top-right -- it already has adequate size.

**One refinement for list rows:** Add slightly more vertical padding on small screens for better tap targets:

```
- className="... py-3 ..."
+ className="... py-4 sm:py-3 ..."
```

### Admin Forms on Mobile

Forms (agent edit, tool edit, skill edit, workflow builder) already use `FormSection` which is a single-column collapsible accordion. This is inherently mobile-friendly.

**Changes:**

- Form header (back button + save/cancel) should wrap on narrow screens. The back button goes on its own row, action buttons below it:

```
- <div className="flex items-center justify-between ...">
+ <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 ...">
```

- Two-column field layouts (e.g., Provider + Model side by side in agent form) should stack on phones. Use `grid grid-cols-1 sm:grid-cols-2 gap-4`.

- The `FormSection` left padding (`pl-5`) creates slight indentation that may be wasteful on 320px screens. Consider `pl-3 sm:pl-5`.

### Workflow Step Builder on Mobile

The step builder (`workflow-step-builder.tsx`) renders numbered step cards vertically with connecting arrows. This is already a single-column layout. Each step card is a `workflow-step-card.tsx` with form fields inside.

On phones:
- Step cards should use the full available width (remove any max-width constraints).
- The "Add Agent Step" / "Add Approval Step" buttons should stack vertically:

```
- <div className="flex gap-3 mt-4">
+ <div className="flex flex-col sm:flex-row gap-3 mt-4">
```

- Each add button should be full-width on phones for easy tapping.
- Step dependency checkboxes should use generous padding (`py-3 px-4`).

---

## 4. Settings Modal

### Current (lg)

A centered modal overlay with `max-w-lg mx-4 max-h-[85vh]` containing theme picker, agent picker, and model picker.

### Phone (sm)

The modal becomes a full-screen sheet, sliding up from the bottom.

```
+----------------------------------------------+
| Settings                                [X]  |
+----------------------------------------------+
|                                              |
|  Theme                                       |
|  [Terminal Amber] [Phosphor] [Slate] ...     |
|                                              |
|  -----                                       |
|                                              |
|  Agent / Workflow                             |
|  [Auto Route]                                |
|  [weather-agent]                             |
|  ...                                         |
|                                              |
|  -----                                       |
|                                              |
|  Model Override                               |
|  [Provider v] [Model v]                      |
|                                              |
+----------------------------------------------+
```

**Why full-screen on phones:**

- The content already fills most of the viewport on a phone.
- A centered floating modal on 320px leaves unusable margins.
- Full-screen feels intentional, not cramped.
- The close button is always reachable at the top.

### Implementation

File: `ui/src/components/settings-modal.tsx`

Adjust the content container:

```
- className="modal-enter relative z-10 w-full max-w-lg mx-4 max-h-[85vh] flex flex-col bg-bg-elevated border border-border"
+ className="modal-enter relative z-10 w-full h-full sm:h-auto sm:max-w-lg sm:mx-4 sm:max-h-[85vh] flex flex-col bg-bg-elevated border-0 sm:border border-border"
```

And position the modal differently on phones:

```
- <div className="fixed inset-0 z-50 flex items-center justify-center">
+ <div className="fixed inset-0 z-50 flex items-end sm:items-center sm:justify-center">
```

This makes it slide up from the bottom on phones (items-end), centered on desktop (items-center).

### Confirm Dialog

The confirm dialog (`confirm-dialog.tsx`) is used for destructive actions (delete agent, etc.). On phones, it should remain a centered modal overlay -- it is small enough to fit. Add `min-h-[44px]` to the action buttons for touch targets.

---

## 5. Touch Interactions

### Tap Targets

The minimum touch target is 44x44px (Apple HIG). Audit every interactive element:

| Component | Current Size | Fix |
|-----------|-------------|-----|
| Settings gear icon | 16x16px SVG, padding varies | Add `p-2 -m-2` for 44px hit area |
| Chat/Admin toggle buttons | `px-3 py-1` (~48x28px) | Add `py-2 sm:py-1` for 44px height |
| Tool call expand/collapse | Full-width button, `py-2.5` | Already adequate |
| Admin nav items | `px-2 py-2` (~full-width x 36px) | Add `py-3 sm:py-2` for mobile tabs |
| Form section toggles | Full-width, `py-2` (~36px) | Add `py-3 sm:py-2` |
| Resource list "Edit" buttons | Text-only | Wrap in `py-2 px-3 -my-1` for hit area |
| Send button | `px-5 py-3` | Already adequate |

### Swipe Gestures

Do not add swipe gestures. The app has two modes (Chat/Admin) with explicit navigation. Swipe would create ambiguity -- does swiping left in chat go to admin? Does it dismiss a tool card? The terminal aesthetic demands deliberate, explicit interaction.

Exception: If a future iteration adds a conversation list sidebar in chat mode, swipe-to-reveal would be appropriate there. Not now.

### Keyboard Behavior

- Chat input: The virtual keyboard on iOS/Android pushes the viewport up. Use `h-dvh` (already in use) not `h-screen` to account for browser chrome.
- Admin forms: Long forms with the keyboard open should scroll the active input into view. Default browser behavior handles this. No custom scroll logic needed.
- The Send button in chat should remain visible above the keyboard. The `border-t` fixed footer pattern (input at the bottom of a flex column) handles this correctly with `h-dvh`.

---

## 6. CSS Additions

File: `ui/src/index.css`

```css
/* Bottom sheet entrance for settings modal on mobile */
@keyframes sheet-enter {
  from { transform: translateY(100%); }
  to { transform: translateY(0); }
}

@media (max-width: 639px) {
  .modal-enter {
    animation: sheet-enter 0.25s ease-out;
  }
}

/* Hide scrollbar on horizontal admin tabs (mobile) */
.admin-tabs-scroll {
  -ms-overflow-style: none;
  scrollbar-width: none;
}
.admin-tabs-scroll::-webkit-scrollbar {
  display: none;
}
```

---

## 7. Breakpoint Behavior Summary

| Component | Phone (< 640px) | Tablet (640-1023px) | Desktop (>= 1024px) |
|-----------|-----------------|--------------------|--------------------|
| Header | Gear icon only, no summary text | Full header | Full header |
| Chat messages | Full-width, no offset | Offset applied | Offset applied |
| Tool cards | Collapsed by default, smaller mono text | Same as desktop | Collapsible, expandable |
| Workflow steps | Tighter gap, full-width cards | Same as desktop | Current layout |
| Approval input | Stacked (input above button) | Inline (input + button) | Inline |
| Admin sidebar | Horizontal tab bar below header | Horizontal tab bar | Vertical 180px sidebar |
| Admin lists | Full-width rows, extra padding | Same as desktop | Current layout |
| Admin forms | Stacked fields, full-width buttons | Two-column where natural | Two-column |
| Settings modal | Full-screen bottom sheet | Centered modal | Centered modal |
| Confirm dialog | Centered modal, larger buttons | Centered modal | Centered modal |

---

## 8. What Not to Build

- **No hamburger menu.** Four nav items do not warrant hiding behind a hamburger.
- **No bottom navigation bar.** The app has two modes, not five tabs. A bottom bar adds chrome without value.
- **No pull-to-refresh.** Chat is real-time via SSE. Admin lists are fetched on mount. Pull-to-refresh implies stale data, which contradicts the streaming architecture.
- **No swipe gestures.** Deliberate interaction only.
- **No separate mobile components.** Every component adapts via Tailwind breakpoints. No `MobileHeader` / `DesktopHeader` duplication.
- **No horizontal scroll on chat messages.** If content overflows (e.g., wide code blocks), it wraps or scrolls within the `pre` block, not the message container.

---

## 9. Implementation Order

This is a single pass of utility-class changes across existing components. No new components, no new hooks, no new state.

1. **Settings button touch target** -- `settings-button.tsx` (5 min)
2. **Settings modal full-screen on mobile** -- `settings-modal.tsx` + `index.css` (15 min)
3. **Admin sidebar to horizontal tabs** -- `admin-sidebar.tsx` + `admin-layout.tsx` (20 min)
4. **Chat/Admin toggle touch targets** -- `App.tsx` header buttons (5 min)
5. **Approval input stacking** -- `WorkflowProgress.tsx` (10 min)
6. **Tool card font size on mobile** -- `ToolCallCard.tsx` (5 min)
7. **Admin form header wrapping** -- each form page (15 min)
8. **Admin form field stacking** -- agent-model-section, agent-limits-section (10 min)
9. **Workflow step builder button stacking** -- `workflow-step-builder.tsx` (5 min)
10. **Touch target audit pass** -- all interactive elements (15 min)

**Total: approximately 2 hours of utility-class edits.** No architectural changes. No new dependencies.

---

## 10. Verification

Test on these viewports (Chrome DevTools device emulation):

| Device | Width | Key Check |
|--------|-------|-----------|
| iPhone SE | 375px | Settings fills screen, admin tabs scroll, approval stacks |
| iPhone 15 Pro | 393px | Same as SE, verify no overflow |
| iPad Mini | 768px | Sidebar is tabs (< 1024), modal is centered |
| iPad Pro | 1024px | Sidebar is vertical, full desktop layout |
| Galaxy S21 | 360px | Narrowest common phone, verify 320px minimum works |

For each device:
1. Chat mode: Send a message, verify streaming text is readable, expand a tool card, complete a workflow approval
2. Admin mode: Navigate all four sections, open a form, verify all fields are reachable
3. Settings: Open modal, change theme, select agent, close modal
4. Orientation: Rotate to landscape, verify no layout breaks (chat input stays at bottom, admin content scrolls)

---

## Design Decision Journal

| Decision | Rationale |
|----------|-----------|
| Horizontal tabs over hamburger | 4 items; hiding them adds a tap with no space savings |
| Full-screen settings on mobile | Centered modal at 320px leaves 8px margins -- unusable |
| No swipe gestures | Terminal aesthetic demands deliberate interaction; swipe ambiguity |
| No bottom nav bar | Two modes (Chat/Admin) are served by the header toggle |
| No separate mobile components | Tailwind breakpoints keep one source of truth per component |
| Approval stacks vertically | 320px minus padding leaves ~280px; inline input + button would be 200px + 80px, too cramped |
| Smaller mono font in tool cards | JSON is dense; 11px on phones prevents horizontal scroll in most cases |
| Admin sidebar at lg (1024px) not md (768px) | 180px sidebar + content at 768px leaves only 588px for forms -- too narrow for two-column fields |
