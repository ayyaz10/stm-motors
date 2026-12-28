# STM Motors Reports design system

This is the visual reference for the standalone management report and its private owner workspace. The public report stays calm and concise; the owner workspace uses denser controls and clear workflow state. Both share colour, type, spacing, focus and control rules.

## Tokens

`src/design-system.css` is the shared source of truth. Components should use these custom properties instead of adding new standalone colour or spacing values.

| Area | Tokens / rule |
| --- | --- |
| Brand | `--stm-primary` resolves to the live report accent, default STM blue `#1763a6`; `--stm-navy` is `#10263d`. `--stm-on-primary` is selected from white or navy by relative luminance so accent buttons and marks keep readable text. |
| Semantic colour | `--stm-success`, `--stm-warning`, `--stm-error`, and `--stm-info` pair with matching `*-soft` surfaces. State labels retain text as well as colour. |
| Surfaces | `--stm-background`, `--stm-surface`, `--stm-surface-raised`, `--stm-border`, and `--stm-border-strong`. |
| Type | Page title `--stm-font-page`; section `--stm-font-section`; card `--stm-font-card`; body `--stm-font-body`; secondary `--stm-font-secondary`; caption `--stm-font-caption`; badge `--stm-font-badge`; button `--stm-font-button`. Manrope is used for display headings and DM Sans for controls and reading. |
| Spacing | 4, 8, 12, 16, 20, 24, 32 and 40 px through `--stm-space-1` to `--stm-space-10`. |
| Radius | Small 7 px controls, 10 px nested surfaces, 14 px cards and 18 px larger shells. |
| Layout | Public content up to 1280 px; owner workspace up to 1540 px; desktop sidebar 252 px. Breakpoints are 1440, 1100, 820 and 560 px. |

The report accent is supplied to `ControlShell` and inherited as `--accent`. Settings updates change the preview and token-driven controls immediately; the existing Save action persists the value. The fixed owner sidebar remains navy, with a token-driven active edge. Primary buttons, marks, progress indicators, selected rows and active filters use the accent. Foreground text on accent fills uses `--stm-on-primary` to preserve contrast.

## Component patterns

- **Buttons:** `.primary` is the single main action, `.outline` is secondary, `.text-action` is a compact row or bulk action, `.icon-button` is icon-only and requires an accessible name. Controls share a 40 px base height, visible hover/active/focus/disabled states, and loading labels where an operation is in progress.
- **Cards:** `.admin-card`, `.update-card`, `.milestone-card`, `.progress-card`, `.recent-item` and `.auth-card` use the shared border, radius and soft elevation. Recent progress uses a responsive five-item wrapping grid and keeps complete titles. Public report cards grow with their content. Selected owner rows use `--stm-selected` and an inset accent edge without changing geometry.
- **Badges:** work status and publication status remain separate. Source and Test labels stay explicit. Semantic classes use both a readable label and a colour treatment.
- **Forms:** labels remain visible, grouped editor sections describe management content, publication/display, timing and owner-only information. Internal notes use a distinct section surface. Inputs have a consistent minimum height and visible focus.
- **Feedback:** `.report-toast` is compact, top-right, dismissible and auto-dismisses after 4.5 seconds. Errors use an alert role; other notices use status. Empty report sections do not reserve large blank panels.
- **Navigation:** desktop uses a persistent labelled sidebar. At 820 px it becomes a labelled drawer with a scrim; the trigger exposes `aria-expanded`. The header keeps preview and published-report destinations visible.

## Layout and responsive rules

The owner dashboard uses an information-dense two-column grid on desktop, collapsing to one main column when the sidebar drawer takes over. Update rows keep selection, content and actions on a shared grid; action groups wrap below the content and destructive actions use the error surface. The public report uses three status columns on wide desktop, two on tablet and one on phone. Recent items use five columns on wide layouts, three at tablet widths, two on narrow tablet and one on phone. Milestones reflow independently. Lists wrap actions rather than clipping them; editor forms become one column on phone. Avoid fixed card heights and avoid reducing essential controls to unlabeled icons.

## Accessibility

Use semantic headings, forms, buttons, links, `aria-current`, `aria-pressed`, `aria-expanded` and live regions for their matching purpose. Icon-only controls need an accessible name and a short `title`. Keep a 3 px visible focus outline, keyboard reachability, explicit labels, readable state text and reduced-motion support. Do not communicate status using colour alone.

## Review checklist

- Check public and private views at phone (390 px), tablet (768 px), desktop (1280 px) and wide desktop (1600 px).
- Check loaded, empty, error, selected, disabled, dirty and saved states without exposing owner-only content publicly.
- Check that accent changes are visible before Save and remain legible with semantic state badges.
- Check focus order, keyboard activation, mobile drawer labels, toast dismissal and reduced-motion behavior.
