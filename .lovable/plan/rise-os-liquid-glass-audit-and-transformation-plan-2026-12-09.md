# Rise OS — Liquid Glass Audit and Transformation Plan

## 1. Current state (verified)
- Signed-in screens use `components/rise/AppShell`: Home, Routines, Learn, Max, Progress in a 5-slot mobile bar with a raised centre AI button, plus Profile in the desktop sidebar and header avatar. The bar is `bg-card/95 backdrop-blur-md` and full-width, not floating.
- `components/rise/ui.tsx` is the real design system (Card, StatCard, ProgressRing, SegmentedTabs, TaskItem, HabitItem, GoalItem, ChatBubble/Composer, Empty/Loading/Error states).
- `/quiz` is the working engine for `mode=daily|mock|practice`, linked from Home, Learn, Progress and Max.
- `/practice` and `/tests` are placeholders ("This section is being built"). `/tests` still says "SSC CGL Tier-I". They duplicate what `/quiz` already does.
- `/current-affairs` works, but the active shell doesn't link to it anywhere. The only link is in the unused `components/rk/AppShell.tsx`.
- There are two parallel UI kits: `components/rk/*` (old) and `components/rise/*`. The public pages (landing, auth, about, legal) and three authenticated routes still import `rk`.
- Old exam-focused text remains: the landing page's title and copy say "SSC CGL Preparation", README.md is the pasted RK Study brief, the north-star says "SSC CGL aspirants", the migration files have `rk_study` names, and SSC/RK wording appears in about, auth, disclaimer, profile, quiz, current-affairs, max.server and content.server.
- Theme: the light tokens are blue/violet. The dark tokens are still the older teal palette, so the two modes don't match. The theme key is `rk-theme`. Blur appears only in the two shells, the quiz sticky footer and Max.

## 2. Liquid Glass visual system
- **Base:** a solid canvas (light oklch(0.975 0.008 255), dark oklch(0.16 0.02 265)) with 2–3 large, slow-moving radial blobs in the accent colours (indigo, violet, cyan) at 8–14% opacity, painted once on a fixed `body::before` layer. This is what gives the glass something to refract.
- **Glass tiers (tokens):**
  - `--glass-clear`: bg 8–12% white, blur 12px, saturate 160%
  - `--glass-frost`: 55–65% surface, blur 20px, saturate 180%
  - `--glass-tint`: frost plus a 10% accent mix
  - Dark mode uses 6–10% white over a 40–55% dark surface.
- **Rim/specular:** a 1px inner border at white/40 (white/12 in dark), a top inset highlight `inset 0 1px 0 white/60`, and a faint gradient stroke (top-left bright to bottom-right transparent) drawn with a mask on `::before`.
- **Edge lens:** a subtle `inset 0 0 0 0.5px` plus an inner radial glow at the edges. Real refraction applies only to the active-dock lens (see 8).
- **Shadow:** a single soft elevation for floating layers, `0 8px 32px -12px` with an accent tint. Content cards use a flat low shadow.
- **Type:** keep Plus Jakarta Sans. Scale is 12/13/15/17/22/28 with tabular numbers for stats. Weights stay at 600/700; avoid 800.
- **Spacing and radii:** 4-pt grid. Radii are 14 (controls), 20 (cards), 28 (sheets), and full pills for the dock and chips.
- **Icons:** Lucide at 1.75 stroke, 20px in navigation, 18px inline. The active state uses fill or tint, never emoji.
- **Motion:** 180–240ms, cubic-bezier(.2,.8,.2,1), with a spring-like overshoot only on the dock lens.

## 3. Glass and solid surfaces
- **Glass:** the floating dock, the compact top bar (shown on scroll), the Max FAB and composer, bottom sheets and dialogs (frost), the quiz action bar, toasts, segmented-tab tracks, and floating timer controls.
- **Solid or near-opaque (≥92%):** task, habit and goal lists, forms and inputs, notes and article reading, the question text and options, charts and the results breakdown, and the profile rows. Don't blur individual cards.

## 4. Screen by screen
- **Home:** a greeting plus one hero "Today" glass-tint card (rings for tasks, habits and focus). Below it, solid cards for Up next, Continue learning and the Max suggestion. Stats sit in a compact two-column grid.
- **Routines:** glass segmented tabs (Tasks / Habits / Goals) that stick under the top bar, solid lists, a swipe-free check interaction with a ring fill, and a glass FAB for adding items that opens a frost sheet.
- **Learn:** a subject strip, solid topic cards, notes in a reading-optimised solid sheet, and an entry tile for Daily/Mock/Practice launchers. Current Affairs is added as a Learn tab.
- **Quiz:** a distraction-free layout with a minimal glass top strip (timer, palette button), solid question and options with 56px tap targets, a palette in a frost sheet, a glass bottom action bar, and the confirm dialog. Results use solid cards.
- **Max:** solid chat bubbles, a glass composer floating above the dock, suggestion chips as clear glass, and tool-action cards solid with a tint edge.
- **Progress:** solid charts using the existing tokens, a glass range switcher, and weak-topic rows linking to `/quiz`.
- **Profile:** a glass-tint identity header, solid grouped settings rows, and a theme picker shown as a three-option glass segmented control.

## 5. Navigation
- **Mobile:** a floating pill dock inset 12px from the edges, sitting `bottom: max(12px, safe-area)`, 64px tall, with 5 slots of ≥48px targets. The active tab gets a sliding "lens" (glass-clear blob with a stronger specular). Max stays the centre accent but sits inside the pill instead of jutting out.
- **Scroll response:** scrolling down more than 24px shrinks the dock to 56px with icons only. Scrolling up restores it. The top bar starts transparent and turns frost after 8px. A passive scroll listener is throttled with rAF.
- **Desktop:** a floating glass sidebar rail (inset 12px, rounded 28) that collapses to icons below 1280px, plus a frost top bar holding search, notifications and the account button. Content stays at max-w-4xl.

## 6. Motion, accessibility, fallback, performance
- `prefers-reduced-motion`: no lens slide (instant swap), no blob drift, no dock shrink animation.
- Contrast: text on glass sits over ≥55% opacity surfaces. Check WCAG AA in both themes over the busiest ambient area.
- `@supports not (backdrop-filter: blur(1px))` and `prefers-reduced-transparency`: switch to 96% solid surfaces.
- Performance: at most 3 blurred layers on screen, blur ≤20px, no blur inside scrolling lists, ambient blobs promoted to a single composited layer with transform-only animation (or static on low-end devices via `navigator.deviceMemory ≤ 4`), and no continuous shaders.

## 7. Phases
**Phase A — Tokens and shell (P0, visual only)**
Glass tokens and utilities in styles.css, unified light/dark palette, ambient background, floating dock and scroll behaviour, top bar, desktop rail.
Verify: 390px and 1280px screenshots in both themes, no layout overlap with safe areas, build OK, all existing routes still reachable.

**Phase B — Primitives (P0)**
Restyle `rise/ui.tsx` (Card solid, a GlassPanel variant, segmented tabs, buttons, sheets and dialogs via shadcn variants, toasts).
Verify: every screen renders without logic diffs, AA contrast spot checks.

**Phase C — Screens (P1)**
Apply the screen notes in section 4 one route at a time (Home, Routines, Learn and Quiz, Max, Progress, Profile).
Verify per route: a signed-in walkthrough (add a task, complete a habit, run a Daily Quiz to results, send a Max message).

**Phase D — Public pages (P2)**
Move the landing, auth and legal pages onto the rise kit with personal-OS copy.
Verify: logged-out flows and Google/email sign-in screens render.

**Phase E — Lens effect (P3, optional)**
An SVG `feDisplacementMap` on the active dock lens only, Chromium-only, behind a feature check.

### Functional cleanup (separate from the visual pass)
1. Remove or redirect `/practice` and `/tests` to `/learn` (or `/quiz` launchers).
2. Expose `/current-affairs` from Learn.
3. Delete the unused `components/rk/AppShell.tsx`, then retire the `rk` kit after Phase D.
4. Rewrite SSC/RK copy in the landing, about, disclaimer, auth, profile and quiz screens. Revisit the Max and content prompts so they stay framed as general study.
5. Replace README.md with a real project README and update the north-star to the personal-OS vision.
6. Rename the theme key with a fallback read of `rk-theme`.
7. Leave old migration filenames untouched (history).

## 8. Honest limitations
CSS gives convincing frosted and tinted glass with specular rims and shadows. It cannot bend the live content behind an element. True lens refraction needs SVG displacement filters on backdrop content (Chromium-only and costly) or a WebGL layer. Even then it won't match native iOS Liquid Glass rendering, so it stays scoped to the dock lens and stays optional. Backdrop blur is slower on mid-range Android devices and inside Android WebViews, so the layer cap and solid fallback matter.

## Technical details
- Only `src/styles.css`, `components/rise/*`, shadcn variant files and route JSX change in Phases A–C. Services, server functions, schema and RLS stay untouched.
- Utilities are written with `@utility glass-frost { ... }` and use standard `backdrop-filter` only.
