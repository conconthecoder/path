# Path design profile

This file is the whole profile. Paste it into a chat or drop it in a repo and build from the values below. You do not need `path-design.css`, `tokens.json`, or a Tailwind config. If `path-design.css` is already in the project, use its `path-*` classes instead of re-deriving them. The numbers here are the spec either way.

They were taken from the Path app as it renders: `src/index.css`, and the classes on the shell, goals, steps, menus, and dialogs. A few theme slots exist and are listed so they are not mistaken for the look.

## Paste this into an AI coding agent

```
Build UI that looks like Path. This message is the spec. Do not invent a palette, font, radius, shadow, or accent. Do not use a component library's defaults (no shadcn radius, no gray cards, no light theme, no red destructive color).

Dark only. color-scheme: dark. Page, cards, menus, and dialogs are #000000. Text is #ffffff. Secondary text is #9a9a9a. Faint labels and tags are #6f6f6f. Placeholders are #8f8f8f. Text buttons are #cfcfcf. Icons are #c4c4c4.

White is the only emphasis: solid buttons (#ffffff fill, #000000 label), progress fill, selection, and the focus ring. #c8b99a is in-progress status only (check ring, hours, the "In progress" count). Never a brand color. Never use red. Delete uses the same white button as Save.

Font: "Geist Variable", ui-sans-serif, system-ui, sans-serif. If Geist is not loaded, use the rest of the stack. Weight 400 for body and text buttons. Weight 500 for titles, the wordmark, and solid buttons. No 600 or 700. Page tracking -0.011em. Wordmark and dialog titles -0.02em. Page titles, goal titles, and the next step -0.03em. Line-height 1.5 on the page, 1.625 for ledes and dialog copy, 1.375 for snug lines, 1.25 for the next step.

Type sizes: tag 12px, label/meta 13px, nav/status 14px, body/button/menu 15px, input/step 16px, dialog title 18px, secondary headline 20px, goal card 22px (24px from 640px), next step 26.4px (29.6px from 640px), page title and empty title 28px, goal name on its own screen 28px (32px from 640px).

Square corners. Radius 0 on inputs, buttons, menus, dialogs, and cards. The only rounded rectangle is a graph node at 8px. Checks are 18px circles. Lines are 1px. The progress bar is 2px. No gradients, no blur, no noise, no drop shadows. A dialog or menu ring is a 1px line (white at 25% or 20%), not a shadow. The only box-shadow is the autofill hack: 0 0 0 1000px #000000 inset.

One column, centered, max-width 40rem, left-aligned inside it. Hit targets are at least 44px (2.75rem). Breakpoints: 640px for the larger title sizes, 800px for shell padding. Below 800px, shell padding is top max(2.25rem, safe-area-inset-top), sides max(1.5rem, safe-area-insets), bottom max(4.5rem, safe-area-inset-bottom). At 800px and up, top becomes max(7.5rem, safe-area-inset-top) and bottom max(6rem, safe-area-inset-bottom). Viewport meta: width=device-width, initial-scale=1, viewport-fit=cover.

Focus-visible is outline 1px solid #ffffff, offset 3px, on everything except menu items (those fill rgba(255,255,255,0.10) and drop the outline). Buttons move down 1px while :active. Disabled buttons are opacity 0.3. Disabled inputs are opacity 0.5. Hover on a text button turns #cfcfcf into #ffffff with no fill. Hover on a solid button turns the fill into rgba(255,255,255,0.85). Links are not underlined; quiet links are #9a9a9a and turn #ffffff on hover.

Cards are type, not boxes: no border, no fill, no shadow. Tags are 12px #6f6f6f text, not pills. A toast is a 14px #9a9a9a sentence in the column, no bubble. Empty states are a 28px title and one or two gray sentences, no illustration. Copy is short, calm, sentence case, specific. No emoji, no exclamation marks, no all-caps labels, no marketing voice. Buttons are verbs.

The logo is an ellipse with an arrow through it (assets/path-logo.png). Draw it white or silver on #000000, centered, with its padding intact. Do not recolor it, crop the arrow, or put it on a white or colored tile. Header size is 26px beside a 15px/500 wordmark at tracking -0.02em. App icons and the PWA theme-color are #000000. status-bar style is black-translucent.

Motion: check pop 160ms ease-out from scale(0.7)/opacity 0.4; progress width 500ms ease-out; dialog 100ms ease-out fade plus scale from 0.95. A status sentence stays about 4200ms. If prefers-reduced-motion: reduce, collapse animations and transitions to 0.01ms.

Use the token tables and component states in the rest of this document for every value. Do not substitute a nearby gray or a Tailwind default.
```

## Principles

Path is a quiet black page. White type. Thin lines. A lot of air. One column.

White does the emphasizing. Gray is for anything that can wait. `#c8b99a` means “in progress” and nothing else.

Surfaces stay `#000000`. The theme declares `#141414` (`--secondary`, `--muted`) and `#161616` (`--accent`) and no screen paints with them. Do not turn those into cards.

There is no light theme, no sidebar, no sticky bar, and no second typeface.

## Do

- Use `#000000` for the page and every surface.
- Use `#ffffff` for the action, the current item, and the focus ring.
- Keep the column at most 40rem, centered, with the text inside it left-aligned.
- Keep the large desktop top padding (7.5rem, or the safe-area inset when that is larger).
- Use Geist Variable, then the system sans.
- Give every control a 44px target.
- Announce success as a gray sentence in the column. Clear it after 4.2s.
- Hide grip and “more” icons until hover on a fine pointer, and show them on touch.
- Say what happened and what to do, in one or two short sentences.

## Don’t

- Don’t add a light mode, a gray panel, a border around a goal, or a pill.
- Don’t use red, a gradient, a drop shadow, blur, or glass.
- Don’t round buttons, inputs, menus, or dialogs.
- Don’t center a marketing hero or add a subtitle under the wordmark.
- Don’t use emoji, exclamation marks, all-caps labels, or a second accent.
- Don’t redraw the mark or place it on white.

## Color

| Token | Value | Use |
| --- | --- | --- |
| background, card, popover, menu, dialog | `#000000` | Every surface |
| foreground, primary | `#ffffff` | Text, solid button fill, progress fill, focus, selection background |
| primary foreground, selection text | `#000000` | Type on white |
| muted text | `#9a9a9a` | Ledes, back links, “why”, status, the storage line |
| faint | `#6f6f6f` | Group labels (“Mine”, “Agents”) and source tags |
| placeholder, field hint | `#8f8f8f` | Placeholder and the word “optional” |
| quiet (text button) | `#cfcfcf` | Export, Cancel, Add, at rest |
| icon | `#c4c4c4` | Grip and more |
| step | `#d4d4d4` | A step title that is not current and not done |
| done | `#8f8f8f` | A finished step, struck through |
| progress (status only) | `#c8b99a` | In-progress check, hours, “In progress” count |
| edge | `#6a6a6a` | Graph edge, 1px |
| edge, blocked | `#8a8a8a` | Blocked graph edge, dashed |
| chart 1–5 | `#ffffff`, `#9a9a9a`, `#6f6f6f`, `#3a3a3a`, `#141414` | Only if a chart is unavoidable |
| secondary / muted surface | `#141414` | Theme slot. Do not paint with it |
| accent surface | `#161616` | Theme slot. Do not paint with it |
| destructive | `#ffffff` | There is no red. Confirm and delete match |
| border | `rgba(255, 255, 255, 0.16)` | Default hairline |
| input rule, line-button border | `rgba(255, 255, 255, 0.20)` | Becomes `#ffffff` on input focus |
| faint rule | `rgba(255, 255, 255, 0.10)` | Graph frame (top and bottom only) |
| soft rule | `rgba(255, 255, 255, 0.15)` | Progress track, dialog footer rule |
| dialog ring | `rgba(255, 255, 255, 0.25)` | 1px around the dialog |
| menu ring | `rgba(255, 255, 255, 0.20)` | 1px around the menu |
| menu hover | `rgba(255, 255, 255, 0.10)` | Menu row hover and focus |
| ghost hover | `rgba(255, 255, 255, 0.05)` | Line button hover fill |
| solid hover | `rgba(255, 255, 255, 0.85)` | Solid button hover fill |
| hint hover | `rgba(255, 255, 255, 0.75)` | White hint action on hover |
| check, idle | `rgba(255, 255, 255, 0.50)` | Idle and blocked check ring |
| strike | `rgba(255, 255, 255, 0.30)` | Line-through on a done step |
| overlay | `rgba(0, 0, 0, 0.70)` | Behind a dialog |
| selection | background `#ffffff`, text `#000000` | `::selection` |

`color-scheme` is `dark` on the document, including date pickers.

## Type

Family, in order: `"Geist Variable"`, `ui-sans-serif`, `system-ui`, `sans-serif`.

Path loads Geist with `@fontsource-variable/geist` at 5.3 (weight axis 100–900, `font-display: swap`). Use that package, or the same family from a font host. If the face is missing, the system sans is the correct fallback. Do not swap in Inter, SF as a branded face, or a serif.

Smoothing: `-webkit-font-smoothing: antialiased`, `-moz-osx-font-smoothing: grayscale`, `text-rendering: optimizeLegibility`.

Weights: 400 regular, 500 medium. Nothing heavier.

Tracking: `-0.011em` on the page. `-0.02em` on the wordmark and dialog titles. `-0.03em` on page titles, goal titles, card titles, and the next step.

Line-height: `1.5` page default, `1.625` ledes and dialog descriptions, `1.375` snug lines (a “next” line, an activity summary), `1.25` the next-step headline. Counts, dates, and hours use `font-variant-numeric: tabular-nums`.

| Role | Size | Weight | Tracking | Line-height |
| --- | --- | --- | --- | --- |
| Source tag | 12px / 0.75rem | 400 | -0.011em | 1.5 |
| Label, meta, hint, group label | 13px / 0.8125rem | 400 | -0.011em | 1.5, or 1.625 when the hint wraps |
| Back link, footer nav, toast | 14px / 0.875rem | 400 | -0.011em | 1.5 |
| Body, button, menu, “why” | 15px / 0.9375rem | 400 | -0.011em | 1.625 for prose, 1.5 otherwise |
| Wordmark | 15px / 0.9375rem | 500 | -0.02em | 1.5 |
| Input, step title | 16px / 1rem | 400, or 500 if it is the current step | -0.011em | 1.5 |
| Dialog title | 18px / 1.125rem | 500 | -0.02em | 1.5 |
| Secondary headline, map link, composer field | 20px / 1.25rem | 500 for a headline, 400 for the field | -0.03em on a headline | 1.25 for a short headline |
| “Now” step title | 21.6px / 1.35rem | 500 | -0.03em | 1.375 |
| Goal card title | 22px / 1.375rem, 24px / 1.5rem from 640px | 500 | -0.03em | 1.5 |
| Next step | 26.4px / 1.65rem, 29.6px / 1.85rem from 640px | 500 | -0.03em | 1.25 |
| Page title, empty title | 28px / 1.75rem | 500 | -0.03em | 1.5 |
| Goal name on its screen | 28px / 1.75rem, 32px / 2rem from 640px | 500 | -0.03em | 1.5 |

Titles wrap with `overflow-wrap: break-word` and `text-wrap: balance`. A “why” line uses `text-wrap: pretty`. Ledes and empty copy stay within 24rem (384px). A longer note can go to 28rem (448px).

Headings do not get the browser’s bold default. They inherit the stack and take weight 500 only when the table says so.

## Space

| Token | Value | px |
| --- | --- | --- |
| 1 | 0.25rem | 4 |
| 2 | 0.5rem | 8 |
| 3 | 0.75rem | 12 |
| 4 | 1rem | 16 |
| 5 | 1.25rem | 20 |
| 6 | 1.5rem | 24 |
| 8 | 2rem | 32 |
| 9 | 2.25rem | 36 |
| 10 | 2.5rem | 40 |
| 12 | 3rem | 48 |
| 14 | 3.5rem | 56 |
| 16 | 4rem | 64 |
| 18 | 4.5rem | 72 |
| 20 | 5rem | 80 |
| 24 | 6rem | 96 |
| 30 | 7.5rem | 120 |

How those show up:

- Header to content: 3.5rem.
- Back link to page title: 2rem. Title to lede: 0.75rem.
- Label to its field: 0.5rem. Fields in a form: 2rem apart.
- A section on a goal: 3rem below the previous block. Steps, and the archive list: 4rem.
- Goals in one group: 4rem apart. Groups on the home screen: 5rem apart.
- Page actions (a solid button beside a text button): 2rem. Dialog actions: 0.5rem. Header actions: 1.25rem. Footer links: 1.5rem, sitting 5rem below the content.
- The storage line: 4rem below the footer links.
- A hint row (install, backup): 2rem below it, gap 0.25rem by 1.25rem.
- Card title to tag: 0.25rem. Tag to “why”: 0.5rem. “Why” to the progress line: 1.25rem. Progress to the next line: 1rem.
- Dialog padding: 1.5rem. Gap from the copy to the footer rule: 1.5rem. Footer padding: 1rem 1.5rem.
- Menu padding: 0.25rem. Menu item padding: 0 0.75rem.
- Skip link padding: 0.5rem 0.75rem, parked 1rem from the top and left.

## Radius, line, shadow

| Token | Value |
| --- | --- |
| Radius on controls, menus, dialogs, inputs, cards | 0 |
| Graph node radius | 8px |
| Check | 999px (circle), 18px box |
| Hairline | 1px |
| Progress thickness | 2px |
| Check stroke | 1.4px, round caps and joins, on a 10×10 box |
| Graph edge | 1px. Blocked edges use dash `3 3`. The small blocked check uses dash `1.5 1.5` |
| Drop shadow | none |
| Dialog ring | `box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.25)` |
| Menu ring | `box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.20)` |
| Autofill only | `box-shadow: 0 0 0 1000px #000000 inset` |

The ring is a hairline, not elevation. Do not add `shadow-sm`, `shadow-md`, or a blurred shadow.

## Motion and easing

| Token | Value |
| --- | --- |
| Easing | `ease-out` |
| Check pop | 160ms. From `transform: scale(0.7); opacity: 0.4` to `transform: none; opacity: 1` |
| Progress width | 500ms ease-out |
| Dialog and overlay | 100ms ease-out. Overlay fades 0 to 1. Panel fades and scales from 0.95 to 1, while staying centered (`translate(-50%, -50%)`) |
| Status lifetime | 4200ms, then the sentence is removed. A graph note clears at 2400ms |
| Press | `transform: translateY(1px)` while `:active` |
| Reduced motion | `prefers-reduced-motion: reduce` sets animation-duration and transition-duration to 0.01ms, animation-iteration-count to 1, and scroll-behavior to auto |

No other transitions. Hover color changes are instant.

## Z-index

| Layer | Value |
| --- | --- |
| Dragging row | 2 |
| Menu, dialog, overlay | 50 |
| Skip link | 80 |

Do not add a fixed toast, a sticky header, or a layer above the skip link.

## Breakpoints

| Width | What changes |
| --- | --- |
| 0 and up | The mobile shell |
| 640px | Card title 22px → 24px. Next step 26.4px → 29.6px. Goal name on its screen 28px → 32px |
| 800px | Shell top padding 2.25rem → 7.5rem. Shell bottom 4.5rem → 6rem. Both still lose to a larger safe-area inset |

There is no other breakpoint. Do not switch layout at 768px.

`(hover: hover)` hides `.path-reveal` icons (grip, more) until the row or card is hovered or focused. Touch devices leave them visible.

## Layout

Shell: `width: min(100%, 40rem); margin-inline: auto`.

Padding:

- Top: `max(2.25rem, env(safe-area-inset-top))`
- Right: `max(1.5rem, env(safe-area-inset-right))`
- Bottom: `max(4.5rem, env(safe-area-inset-bottom))`
- Left: `max(1.5rem, env(safe-area-inset-left))`

From 800px, top is `max(7.5rem, env(safe-area-inset-top))` and bottom is `max(6rem, env(safe-area-inset-bottom))`.

`body` margin is 0, `min-height: 100svh`, background `#000000`, color `#ffffff`, `overflow-x: clip`, `-webkit-text-size-adjust: 100%`, `-webkit-tap-highlight-color: transparent`, `touch-action: manipulation`.

The header is a row: brand on the left, text buttons on the right, `gap: 1.5rem`, `align-items: center`, `margin-bottom: 3.5rem`. The brand is the 26px mark, an 8px gap, then “Path” at 15px / 500 / -0.02em in `#ffffff`.

A step row is a grid of four tracks: `2.75rem 2.75rem minmax(0, 1fr) 2.75rem` (grip, check, title, more). Titles align to the center of the 44px track.

A goal card is not a container. It is a block with `padding-right: 3rem` so the more button can sit in the top-right corner. No background, no border.

Page sections stack. They do not sit in a multi-column dashboard. A graph, when present, may run wider than the column (full viewport width, 1px rules on the top and bottom at white 10%, height about 68vh and at least 360px). That is the one exception to the 40rem column.

## Mobile and PWA

Viewport: `width=device-width, initial-scale=1, viewport-fit=cover`.

Document: `<html lang="en">`, and `color-scheme: dark`. Path also puts `class="dark"` on `<html>`. The look does not depend on that class.

Meta:

- `theme-color`: `#000000`
- `color-scheme`: `dark`
- `apple-mobile-web-app-capable`: `yes`
- `mobile-web-app-capable`: `yes`
- `apple-mobile-web-app-status-bar-style`: `black-translucent`

Manifest: `background_color` and `theme_color` are `#000000`, `display` is `standalone`. Icons are the black field with the mark centered. The maskable icon uses that same frame, which already sits inside the center 80% safe zone. Bump the icon filename when the art changes so an installed app fetches it.

Safe areas are part of the shell padding above. Do not also add a home indicator color or a translucent gray bar.

Date inputs: `color-scheme: dark`, `min-height: 2.75rem`. The WebKit calendar icon is `filter: invert(1); opacity: 0.7`.

Autofill: `-webkit-text-fill-color: #ffffff`, `caret-color: #ffffff`, and the black inset shadow.

The macOS menu-bar icon is the one exception to the black tile: the mark’s alpha on a clear field, so the system tints it. The window behind it is still `#000000`.

## Logo

Source art: `assets/path-logo.png`. A thin silver ellipse with an arrow through it, on black. The traced favicon is `mark.svg`: a black rectangle and a white mark. The in-app mark is that path in `currentColor`.

- Header: 26×26px, white, 8px left of the wordmark.
- Hint: 20×20px.
- Favicon and app icon: black field, mark centered, padding kept. Do not crop the arrow. Do not put the mark on white, gray, or a color.
- Do not redraw it as a circle-and-chevron, a wordmark in another face, or a filled blob.
- Small raster sizes may thicken the hairline so it survives scaling. The shape stays the same.
- Alt text is empty when the word “Path” is next to it.

## Copy and tone

A short note, not a brand voice. Specific. Calm. Sentence case. Contractions and a real apostrophe: couldn’t, you’re, isn’t.

Patterns from the app:

- “No goals yet.”
- “Name a place you want to get to. The steps are how you get there.”
- “Nothing current.”
- “Stored in this browser.”
- “Imported 2 goals.”
- “Couldn’t import.”
- ““Call the clinic” and its steps will be removed from this browser.”

Buttons are verbs: Add goal, Save, Export, Import, Archive, Delete, Cancel, Install. Navigation is one word: Now, Map, Activity, Sync.

If a field is optional, put “optional” in the label, in `#8f8f8f`, 8px to the right of the label. Don’t sell the field in the placeholder. Placeholders are examples of the content (“Why this matters”, “Add a step”), in `#8f8f8f`.

Empty states name the absence, then the next move. No illustration, no apology paragraph.

Don’t welcome the person. Don’t explain the product under the wordmark. Don’t say “Awesome”, “Uh oh”, or “Oops”.

## Components and states

Global focus, on any control that does not say otherwise: `outline: 1px solid #ffffff; outline-offset: 3px` on `:focus-visible`. Links are not underlined. `::selection` is `#ffffff` on `#000000`.

### Text button

Export, Import, Cancel, Add, Archive, Delete when they sit in the page (not in a dialog confirm).

| State | Spec |
| --- | --- |
| Default | `min-height: 2.75rem`. Padding 0. Radius 0. Border 1px solid transparent. Background transparent. Color `#cfcfcf`. Font 15px / 400. No shadow |
| Hover | Color `#ffffff`. Background stays transparent |
| Active | `translateY(1px)` |
| Focus | The global 1px white outline, offset 3px |
| Disabled | `opacity: 0.3`. `pointer-events: none` |

### Solid button

Add goal, Save, and every dialog confirm, including Delete.

| State | Spec |
| --- | --- |
| Default | `min-height: 2.75rem`. Padding `0 1rem`. Radius 0. Background `#ffffff`. Color `#000000`. Font 15px / 500. Border 1px solid transparent |
| Hover | Background `rgba(255, 255, 255, 0.85)` |
| Active | `translateY(1px)` |
| Focus | Global outline |
| Disabled | `opacity: 0.3`. `pointer-events: none` |

### Line button

Dialog cancel only.

| State | Spec |
| --- | --- |
| Default | Same box as the solid button. Background transparent. Color `#cfcfcf`. Border `1px solid rgba(255, 255, 255, 0.20)`. Font 15px / 400 |
| Hover | Background `rgba(255, 255, 255, 0.05)`. Color `#ffffff` |
| Active | `translateY(1px)` |
| Focus | Global outline |
| Disabled | `opacity: 0.3` |

### Icon button

Grip and more. 2.75rem square. Color `#c4c4c4`. Background transparent. Radius 0. Hover turns the icon `#ffffff` and adds no fill. Focus uses the global outline. On `(hover: hover)`, opacity is 0 until the row or card is hovered or `:focus-within`.

### Input

| State | Spec |
| --- | --- |
| Default | Width 100%. Height 2.75rem. Padding 0. Radius 0. Background transparent. Border 0, plus `border-bottom: 1px solid rgba(255, 255, 255, 0.20)`. Color `#ffffff`. Font 16px / 400. Placeholder `#8f8f8f` |
| Hover | Unchanged |
| Focus | Bottom border `#ffffff`, plus the global outline |
| Disabled | `opacity: 0.5`. `cursor: not-allowed` |
| Autofill | Text and caret `#ffffff`. Inset shadow `0 0 0 1000px #000000` |

A title field inside a composer is the same line at 20px. A date field is `width: auto` and at least 2.75rem tall. No box, no gray fill, no inner padding.

Label: 13px `#9a9a9a`, 8px above the line. Hint “optional”: 13px `#8f8f8f`, 8px left of a gap after the label (`margin-left: 0.5rem`).

### Check

A 2.75rem hit target. Inside it, an 18px circle, 1px border, transparent fill.

| Tone | Spec |
| --- | --- |
| Idle | Border `rgba(255, 255, 255, 0.50)` |
| Active (in progress) | Border `#c8b99a`. A 6px `#c8b99a` dot in the center |
| Blocked | Same idle border, `border-style: dashed` |
| Done | Fill and border `#ffffff`. Black check, 1.4px round stroke. Plays the 160ms pop |
| Focus | The button takes the global outline |

### Progress

A row, `gap: 1rem`, `margin-top: 1.25rem`. Track flexes, height 2px, `rgba(255, 255, 255, 0.15)`. Fill is `#ffffff`, width is the ratio, transition 500ms ease-out. The label is 13px `#9a9a9a`, tabular nums, `1/3` or “No steps”.

### Tag

12px, `#6f6f6f`, inline, no background, no border, no padding, no radius. “Mine”, “Mark”, “Exec”, “T3”. Not a chip.

### Toast and hint

Toast: 14px `#9a9a9a`, in the column, `margin-bottom: 2rem`, `role="status"`. No background, border, shadow, or fixed position. Remove it after 4200ms.

An error that must stay: 14px `#ffffff`, line-height 1.625, max-width 28rem, `role="alert"`.

Hint row: 13px `#9a9a9a`, line-height 1.625, flex wrap, `gap: 0.25rem 1.25rem`, `margin-bottom: 2rem`. The action is 13px `#ffffff`, min-height 2.75rem, and hovers to `rgba(255, 255, 255, 0.75)`. Dismiss is 13px `#9a9a9a` and hovers to `#ffffff`.

### Empty

Max-width 24rem. Title 28px / 500 / -0.03em / `#ffffff`. Body 15px / 1.625 / `#9a9a9a`, 1rem below the title. No picture, no button inside the empty block. The action lives in the form under it.

### Card

No chrome. Title as in the type table. Tag 4px under the title. “Why” 8px under the tag, 15px / 1.625 / `#9a9a9a`. Progress as above. Next line 1rem under the progress, 15px / 1.375: the word “Next” or “Now” in `#9a9a9a`, then 1rem, then the step in `#ffffff`. A date line is 13px `#9a9a9a`, tabular, 8px below that.

### Row

Grid as in Layout. Current step title: 16px / 500 / `#ffffff`. Other open steps: 16px / 400 / `#d4d4d4`. Done: 16px / `#8f8f8f`, `text-decoration: line-through`, decoration color `rgba(255, 255, 255, 0.30)`. The add row under the list is the input and a text button, `gap: 1rem`, aligned to the end of the line. The button is disabled at opacity 0.3 until there is text.

### Menu

Black, radius 0, padding 4px, min-width 9rem, `box-shadow: 0 0 0 1px rgba(255, 255, 255, 0.20)`. No drop shadow.

Item: width 100%, min-height 2.75rem, padding `0 0.75rem`, radius 0, 15px `#ffffff`, text-align left, background transparent.

| State | Spec |
| --- | --- |
| Hover, focus, checked | Background `rgba(255, 255, 255, 0.10)`. Outline none (the fill is the focus) |
| Disabled | `opacity: 0.5` |
| Active | `translateY(1px)` if it is a button |

### Dialog

Overlay: fixed, inset 0, z-index 50, `rgba(0, 0, 0, 0.70)`, fade 100ms.

Panel: z-index 50, centered (`top: 50%; left: 50%; transform: translate(-50%, -50%)`), width `min(100%, 24rem)`, background `#000000`, radius 0, ring `0 0 0 1px rgba(255, 255, 255, 0.25)`. Enter: 100ms ease-out, opacity 0 and scale 0.95 to full.

Copy padding: 1.5rem 1.5rem 0. Title and description 6px apart (`gap: 0.375rem`). Title 18px / 500 / -0.02em / `#ffffff`, left. Description 15px / 1.625 / `#9a9a9a`, left.

Footer: `margin-top: 1.5rem`, padding `1rem 1.5rem`, `border-top: 1px solid rgba(255, 255, 255, 0.15)`, background transparent, flex, `justify-content: flex-end`, `gap: 0.5rem`. Cancel is the line button. Confirm is the solid button. Escape or Cancel closes it.

### Back link, nav, meta

Back link: 14px `#9a9a9a`. Hover `#ffffff`. No underline.

Footer nav: 14px, flex wrap, `gap: 0.5rem 1.5rem`, `margin-top: 5rem`. Links `#9a9a9a`. Hover and `aria-current="page"` are `#ffffff`.

Meta: 13px `#9a9a9a`, `margin-top: 4rem`. “Stored in this browser.”

### Skip link

`position: absolute; left: 1rem; top: 1rem; transform: translateY(-160%); z-index: 80`. Background `#ffffff`, color `#000000`, padding `0.5rem 0.75rem`. On `:focus`, `transform: none`.

### Header

See Layout. Text buttons in the header use the text-button states. Gap between them is 1.25rem.

## Building without the stylesheet

Set the document to the base rules (black page, the font stack, tracking -0.011em, line-height 1.5, the focus ring, selection, `color-scheme: dark`). Then apply the component tables. Use the hex and rgba values as written. A 44px target, a 1px rule, and radius 0 will get you closer than a polished component library.

If the project already has `path-design.css`, import it once and use the classes: `path-shell`, `path-header`, `path-brand`, `path-mark`, `path-btn` with `path-btn-text`, `path-btn-solid`, or `path-btn-line`, `path-input`, `path-field`, `path-card`, `path-row`, `path-check`, `path-progress`, `path-tag`, `path-toast`, `path-empty`, `path-menu`, `path-panel`, `path-dialog`. Custom properties are the `--path-*` names in the tables (`--path-muted`, `--path-space-8`, `--path-text-title`, `--path-radius`).

`tokens.json` repeats these values for tools. `tailwind.preset.js` maps them for Tailwind v3 (`presets: [require("./design/tailwind.preset.js")]`). Neither file is required to match the look. Tailwind’s `rounded-lg`, `shadow-md`, and default gray scale are not part of Path.

Path’s own React app still styles `src/` with Tailwind. Leave those screens as they are unless someone asks to migrate them. New projects, and new screens in other repos, follow this document.
