# Stylus-first drawing

Status: plan for review. No implementation in this change. Written 7 December 2026 alongside the [design conversation notes](stylus-drawing-conversation-notes.md).

This is a plan for engineers and product. It says where the feature sits in this repository, what each surface must do, what `@excalidraw/excalidraw` already provides, and what Ensemble has to build around it.

## Overview and goals

Ensemble Node (`@ensemble-node/web`, `apps/node-web`) is the website at [https://node.ensemblework.com/chat](https://node.ensemblework.com/chat). It is a Next.js 15 App Router client (React 19, TypeScript, Tailwind 3, TanStack Query 5) in a pnpm workspace (`pnpm@12.6.0`, Node 22). The package has no database of its own. `app/health/route.ts` is the only server route. Every other page talks to Ensemble's API (`NEXT_PUBLIC_ENSEMBLE_API`, production `https://api.ensemblework.com`) with the shared session cookie. Persistence, auth, and live events already live there: hub-api (Fastify, Prisma, PostgreSQL, Redis), described in [02 · Tech stack](02_TECH_STACK_AND_ENVIRONMENT.md) and [01 · Implementation guide](01_IMPLEMENTATION_GUIDE.md).

Stylus drawing is a new surface on that client. The editor is the published React component `@excalidraw/excalidraw` (MIT), added as a dependency of `@ensemble-node/web`. Ensemble does not fork Excalidraw. One engine serves four surfaces. Each surface passes its own configuration into a fresh instance: `UIOptions`, initial `appState` (including the active tool), hidden tools where the pinned release allows it, and a host toolbar through Excalidraw's render props and children.

People draw with a stylus first: Apple Pencil, Samsung S Pen, and other tablet pens that the browser exposes as pointer events with `pointerType === "pen"` and a pressure value. A mouse, trackpad, or finger still works. Stylus-only chrome stays hidden until a pen is actually present (see [Typed text and ink](#typed-text-and-ink-on-one-canvas)).

### Goals

- A person can keep a notebook of drawing pages, each page one Excalidraw scene, listed with order, title, and thumbnail.
- On a page they can type real text and draw ink in the same scene, then circle or underline that text with the pen. Text stays an object. Ink annotates it. Moving the text carries the ink that belongs to it.
- The same component, configured per surface, also covers hand-drawn diagrams, a freeform collaborative board, and annotation of a PDF, image, or slide deck.
- Scenes persist in Ensemble's own storage (hub-api plus Ensemble Files), with autosave and a revision the client can conflict on.
- The drawing code loads only in the browser, the same way the PDF, Word, and slide viewers already do.

### Non-goals

- Forking Excalidraw, or copying its collab server (the Firebase/`excalidraw-room` example upstream).
- Editing the bytes of a PDF, image, or slide. Annotation is an ink layer over a picture of the page.
- Word documents (`.doc`, `.docx`) and anything else the docx viewer handles. Annotation does not apply to them.
- A second ink canvas stacked above an HTML editor, a contenteditable note, or an Ensemble Hub page body. Typed text and ink share one Excalidraw scene.
- Replacing Ensemble Hub pages (`RoomPage` in `apps/node-web/lib/types.ts`, opened in the Hub via `ENSEMBLE_LINKS.inSpace`). Those stay Hub documents. A drawing page is a new record.
- Nodes reading or writing scenes in the first milestones. Exporting a snapshot into chat can follow later.
- Building the hub-api tables in this repository. This repo only gains the client. The API change is a companion change in Ensemble's `src/node/` module.

### Where this lives

| Piece | Path |
| --- | --- |
| Dependency | `apps/node-web/package.json` (`@excalidraw/excalidraw`) |
| Client canvas, loaded with `next/dynamic` and `ssr: false` | `apps/node-web/components/draw/excalidraw-canvas.tsx`, imported from a thin shell the way `apps/node-web/components/files/document-preview.tsx` loads PDF, Word, and slides |
| Surface configs, scene snapshot helpers, pen classification | `apps/node-web/lib/draw.ts`, tests in `apps/node-web/lib/draw.test.ts` (`node --import tsx --test`, the existing `pnpm test` pattern) |
| Drawing home and editor | `apps/node-web/app/(app)/draw/page.tsx`, `apps/node-web/app/(app)/draw/[pageId]/page.tsx` inside the signed-in shell (`app/(app)/layout.tsx` → `components/shell.tsx`) |
| Annotation of a file | `apps/node-web/app/(app)/draw/annotate/[fileId]/page.tsx`, opened from `components/files/document-preview.tsx` / `components/files/workspace.tsx` |
| Workspace menu entry | a `NavLink` beside Routines and Sessions in `components/shell.tsx` |
| API client | new functions next to `uploadFile` and `fileOriginal` in `apps/node-web/lib/api.ts`, queried with TanStack Query in `apps/node-web/lib/hooks.ts` |
| Scene rows, revisions, file pointers | new `/api/node/...` routes in Ensemble hub-api (other repository). This website stores nothing of its own |

The drawing home uses three tabs, in the same spirit as Room / My crew / Board in `components/chat/room-view.tsx`: Notes, Diagram, Board. A document has one surface for its whole life, so the toolbar does not change underneath a scene. Annotation is opened from a file, with one scene per source page.

Host chrome (page list, titles, save state, the custom tool row) uses the tokens in `apps/node-web/DESIGN.md` and follows light/dark from `components/appearance-provider.tsx`. Excalidraw's `theme` prop tracks that appearance. The canvas itself can keep Excalidraw's own drawing colours in the first version.

Drawing stays inside the one Node window. `components/active-place-gate.tsx` already admits a single place per account. The editor is a route in that place, including when Node is framed in Ensemble's Nodes tab (`components/embed-bridge.tsx`). Pointer events have to work in that frame. `next.config.ts` already sets `frame-ancestors` and a Permissions-Policy that leaves pen input alone (it only disables camera, microphone, and geolocation).

## Use cases and surfaces

Each surface is one Excalidraw instance plus host chrome. Requirements below are product behaviour. How much of it is stock Excalidraw is called out in [Shared foundation](#shared-foundation) and [Custom work](#custom-work-beyond-stock-excalidraw).

### 1. Draw to take notes

A notebook of pages. The person writes and draws on the page the way they would on a sheet of paper in a notes app, and they also type.

**Page list**

- The list shows every page of the open notebook: title, order, thumbnail, and a quiet updated time.
- Reorder by dragging. Order is a fractional index on the server so a move writes one row.
- Create, rename, duplicate, and archive. A new page opens on the pen for a stylus session and on the text tool when no pen has been seen (progressive enhancement, below).
- Empty notebook: one action, "New page", and a short line of what the page is for. No stylus lecture on a machine that has never sent a pen event.
- The list is a column on a wide window and a drawer on a phone, so the canvas keeps the width. The shell already collapses to a phone sheet; the canvas page fills the main column with `min-h-0`, the same constraint as the document viewers.

**Writing on the page**

- Stylus-first. Apple Pencil, S Pen, and any pen the browser reports as `pointerType: "pen"` draw immediately, with pressure when the device sends it.
- Finger drawing works. Once a pen is active, finger and palm touches do not draw (palm rejection). A control can turn finger drawing back on, and the label says that palms will draw too.
- Mouse and trackpad draw with the same tools. They are normal input, not a degraded mode.
- Front row, easy to hit with a pen and hard to cover with a palm: pen, highlighter, eraser, colour, stroke width, and the text tool. Hit targets at least 44px. The row sits on the top or leading edge, not under the writing hand.
- Shapes (rectangle, ellipse, diamond, arrow, line) are secondary, in an overflow. They stay available. Notes are still one Excalidraw scene, so a box is allowed.
- Highlighter is a preset, not a separate engine: freedraw with a wide stroke and low opacity (around 40%). Colour and width still apply.
- Default tool in a stylus session is freedraw, locked so it stays down between strokes. Default tool before any pen is seen is selection, with text one tap away, so a laptop user can type without hunting past a pen.

**Typed text and ink together**

This is the Apple Notes behaviour Akash asked for, and it is a requirement of this surface.

- The text tool inserts a real Excalidraw text element. It is editable, selectable, and resizable. It is an object in the scene, with its own id, box, and z-order.
- After typing, the person picks up the pen and circles, underlines, or highlights that text. The stroke is ink in the same scene, in the same coordinates, drawn above the text. The text can be edited again afterwards. The ink is still there.
- Ink that annotates a text block stays with that block. Moving or resizing the text moves the strokes that were committed against it. A stroke that clearly overlaps a single text element is attached to it when the pen lifts. A stroke that hits nothing stays ordinary ink. A stroke that hits two blocks stays unattached until the person groups it, so we never guess across two objects.
- The attachment is visible: selecting the text shows the ink that belongs to it, and selecting the ink shows which text it marks. Detach is an action on the selection.
- A separate ink layer over an HTML note fails this requirement. Both kinds of content have to hit-test, undo, and save as one scene.

Stock Excalidraw already stores text and freedraw as siblings, so circling works on day one. Carrying the ink when the text moves is custom. It is specified here and designed in [Custom work](#custom-work-beyond-stock-excalidraw). Milestone 1 ships the single scene and the attach-on-lift behaviour for the unambiguous case. Ambiguous overlaps stay unattached.

**Progressive enhancement**

- Stylus-specific UI renders only after this page (or this browser, for the session) has seen `pointerType === "pen"`, or when the saved page was last edited with a pen. That UI is: the pen-mode state, the palm-rejection hint, the "finger drawing will also draw palms" warning, and pressure coaching.
- A person with only a mouse, trackpad, or finger never sees that UI. They get the canvas, the text tool, the pen tool (it draws with the pointer they have), colour, width, eraser, and shapes in the overflow.
- The upgrade happens in place when a pen arrives. The page does not reload, and tools already in use stay put.
- Keyboard shortcuts for tools stay for everyone.

**Save and reopen**

- Autosave while they write. Reopen puts the page back at the same viewport (scroll and zoom) and the same elements.
- Thumbnail updates after the scene settles, not on every point of a stroke.

### 2. Draw to make hand-drawn diagrams

A diagram tab. The person builds a picture out of shapes, connects the shapes with arrows they draw with the pencil, and writes freehand inside the blocks.

**Toolbar and defaults**

- Shapes are the front row: rectangle, ellipse, diamond, arrow, line, text, and the pen. Eraser, colour, and stroke width sit with them.
- The pen is for connectors and for writing inside blocks, so it is present, and it is not the only thing on the bar.
- Default tool is selection, so a tap moves a shape instead of leaving a stray stroke. The arrow tool and the pen are locked while the person is using them.
- Arrow binding to shapes is stock Excalidraw (`startBinding` / `endBinding`) and is the way a connector sticks to a block. Typed labels use stock text-in-container where the pinned release supports it (text bound to a rectangle).

**Freehand inside a shape**

The person writes with the pen inside a block, and that ink belongs to the block. Moving the block moves the writing. Resizing the block keeps the writing inside it. The ink does not spill into the next block.

That behaviour is not stock Excalidraw. Freedraw elements are independent. They do not bind to a container, they do not clip to a diamond or ellipse, and resizing a parent does not reliably scale freedraw points. Frames and groups cover only part of this. The diagram surface must not pretend otherwise.

Requirements, once the research in [Custom work](#custom-work-beyond-stock-excalidraw) picks an approach:

- A stroke that starts and ends inside a block attaches to that block.
- A stroke that crosses the block's boundary stays outside and unattached.
- Move, duplicate, and delete of the block include its ink.
- Resize keeps the ink inside the outline. Scaling the strokes with the block is the desired result. Clipping without scaling is acceptable only as a documented fallback if scaling proves lossy, and the plan review should see a picture of that fallback before it ships.
- Undo reverses the stroke and the attachment together.
- Typed text inside a block uses Excalidraw's text container. Freehand inside a block is the custom part. Both can be present in one block: a typed title and handwritten notes under it.

Until that layer exists, the diagram tab can still ship shapes, bound arrows, typed labels, and ordinary freedraw on the canvas. The page says, in the empty state, that writing inside a shape is the point of the tab, and the milestone does not call itself done while ink is left behind when a shape moves.

### 3. Draw to collaborate

A board tab: a freeform whiteboard. Pen, shapes, text, and eraser are all first-class, none of them tucked away. Several people work on the same board.

**Single player, which ships first**

- Mixed tools on one bar: select, pen, text, shapes, arrow, eraser, colour, width. Image insert stays available (`UIOptions.tools.image` left on).
- One scene per board page, same page list as notes (a board can have more than one page; the first version can be a single page if the list is shared code).
- A board is either private to the account or attached to a Node room (`roomId`). Room members are the people who will later see it live. Membership already exists on rooms; the board reuses it.
- The same text-and-ink rule as notes: typed labels and pen marks share the scene.

**Live collaboration, which is research before it is a milestone**

Excalidraw's realtime collab is not in the npm package. The public component exposes a boolean `isCollaborating`, an `onPointerUpdate` callback, and (via the imperative API) a way to supply collaborator state. The socket server, room protocol, and Firebase example live upstream of the package and are out of scope to adopt.

What the board needs once collab is built:

- Two or more members of a room see the same elements within a short interval (target: a stroke appears for others as it finishes, and presence moves immediately).
- Cursors: each other person's pointer, with their name and a stable colour. Local pointer updates come from `onPointerUpdate`. Remote pointers are ours to broadcast and to feed back into the editor.
- Identity is the Ensemble account already on the session cookie. A person who is not a member of the room gets the same refusal the room's messages would give them. Visibility stays a security boundary, as in [01 · Implementation guide](01_IMPLEMENTATION_GUIDE.md).
- Reconciliation uses Excalidraw's per-element `version` and `versionNonce`. Deleted elements stay in the stored scene as tombstones (`isDeleted`) for as long as a session is live. `serializeAsJSON` in database mode drops deleted elements and omits binary files, so the collab snapshot is a deliberate shape, not that helper's database export.
- The existing stream `GET /api/node/events` (`eventsUrl` in `apps/node-web/lib/api.ts`, consumed in `lib/hooks.ts`) is one-way and carries node activity. Ink does not go on that stream. Collab wants its own channel on hub-api, with Redis already in that process as the fan-out. Options are listed under [Open questions](#collaboration).
- One Node window per account (`active-place`) means the same person does not edit a board in two windows. Other people are other accounts, so the lease does not block a room.
- Offline or a dropped socket: keep the local buffer (the same autosave buffer as notes) and reconcile on reconnect. A conflict the element versions cannot merge becomes a visible copy of the page, not a silent overwrite.

Single-player boards are useful before any of that exists. The tab should not wait on the socket to let one person draw.

### 4. Draw to annotate

The person opens a PDF, an image, or a slide deck they already have, and draws on it with the stylus. The file's content stays as it was. Ink and typed labels sit on top.

**In scope**

- PDF. `packages/document-viewers/src/pdf-viewer.tsx` already rasterises pages with pdf.js onto canvases, loaded from `components/files/document-preview.tsx` through `next/dynamic` (`@ensemble-node/document-viewers/pdf`, `ssr: false`). Annotation reuses that render, then places each page as a locked image in its own Excalidraw scene. Locked means Excalidraw `locked: true` on the image element: it cannot be moved, resized, or deleted from the canvas. The host can still change pages.
- Images the preview already shows: png, jpeg, gif, webp, avif, bmp (`document-preview.tsx` branches on the mime). One scene, the image locked as the background.
- One Excalidraw scene per source page, matching the storage rule. A 20-page PDF is 20 scenes under one annotation document, with the page list as the page scrubber. Page size follows the rendered page, including the viewer's zoom only as a display scale. The stored scene is in page coordinates.
- Tools: pen, highlighter, eraser, colour, width, text. Shapes in an overflow, as on notes. The Apple Notes rule applies: a typed callout is a text element, and a circle around it is ink in the same scene, attached when the overlap is unambiguous.
- The original file is never rewritten. Download of the original, from the existing file header, still returns the untouched bytes (`GET /api/documents/:id/original` via `fileOriginal`, or the evidence/original paths the preview already uses).
- Entry points: an Annotate action on a previewable PDF or image in the file workspace (`components/files/workspace.tsx`). The action is absent for Word files.

**Slides**

`packages/document-viewers/src/pptx-viewer.tsx` reconstructs a deck as HTML and CSS from `parsePptx`. It does not produce a bitmap. An ink layer needs a picture of each slide to lock as the background.

That conversion is research, called out in [Custom work](#custom-work-beyond-stock-excalidraw). Likely path: render the deck to PDF or to one image per slide, then use the PDF/image pipeline above. Legacy `.ppt` is already refused by the preview ("Legacy .doc and .ppt files must be converted to .docx or .pptx first" in `document-preview.tsx`). Keynote and OpenDocument slides are out of this milestone.

**Out of scope**

- `.doc` and `.docx`, and the docx viewer (`packages/document-viewers/src/docx-viewer.tsx`). No annotate action, no scene, no "coming soon" on those files.
- Selecting text inside the PDF to copy it, reflowing a slide, or editing an image's pixels.
- Annotating a file the person cannot already preview.

## Shared foundation

### Excalidraw integration

Add `@excalidraw/excalidraw` to `apps/node-web` with pnpm (`pnpm --filter @ensemble-node/web add @excalidraw/excalidraw`). Pin an exact version after the spike. The spike's exit is: the package's peer dependency accepts React 19 (the app is `react@^19.1.1`), a canvas renders in `next dev` on port 3300, and `next build` succeeds. React 19 support in Excalidraw has moved slowly (upstream issue 9186). If the current release's peer range is React 18 only, stop and report that. Downgrading Node's React, and forking Excalidraw to patch it, are both refusals.

Load path, matching Excalidraw's own Next.js App Router notes and this repo's viewers:

1. A wrapper module marked `"use client"` imports `Excalidraw`, the CSS (`@excalidraw/excalidraw/index.css`), and any utils (`serializeAsJSON`, `exportToBlob`, and the rest). Utils are not imported from a server module or from `components/shell.tsx`. Importing them pulls the client bundle into the module graph.
2. The route imports that wrapper with `next/dynamic` and `{ ssr: false }`, plus a loading state consistent with `document-preview.tsx` (the existing `Spinner`).
3. The wrapper's parent has a real height. Excalidraw fills its parent; an unsized flex child collapses to nothing.

`next.config.ts` already transpiles workspace packages. The spike checks whether `@excalidraw/excalidraw` needs to be added to `transpilePackages` or needs a webpack alias. The file already customises `webpack`. Any alias stays local to that config and is written down in the spike notes.

The component is uncontrolled after mount. `initialData` (elements, appState, files) applies on mount. Later edits go through `onChange` and the imperative API from the `excalidrawAPI` callback (`updateScene`, `addFiles`, `setActiveTool`). Remounting to push a new `initialData` is reserved for switching pages (`key={pageId}`), the same pattern as `app/(app)/r/[roomId]/page.tsx` keying `RoomView` on `roomId`.

`onChange` fires for points inside a stroke. The host buffers the latest elements, appState, and files in memory and saves on a debounce. It does not put the scene in the TanStack Query cache and does not write it to `localStorage`. `lib/file-buffers.ts` is the precedent: source text "lives only in this tab's memory, never in web storage or the query cache."

Theme follows `appearance-provider.tsx`. `UIOptions.canvasActions` turns off Excalidraw's own load/save/export menu items that would write a `.excalidraw` file to the person's disk as the primary save. Ensemble is the store. Export to PNG, for a thumbnail or a later chat attachment, stays available through our code (`exportToBlob`), not as a second source of truth.

`window.EXCALIDRAW_EXPORT_SOURCE` is set to `https://node.ensemblework.com` so exported JSON names Ensemble.

### Per-surface configuration

One wrapper, four config objects, defined as data in `lib/draw.ts` and tested. The wrapper reads the document's surface and passes:

| Knob | What it controls | Notes limit |
| --- | --- | --- |
| `initialData.appState.activeTool` | Tool selected on mount, and `locked` | Notes + stylus: `{ type: "freedraw", locked: true }`. Notes without a pen: selection. Diagram: selection. Board: selection. Annotate: freedraw when a pen is present |
| `initialData.appState.currentItemStrokeColor`, `currentItemStrokeWidth`, `currentItemOpacity` | Pen colour, width, highlighter opacity | Highlighter is these fields plus freedraw, applied by the host toolbar |
| `initialData.appState.penMode` | Stock palm rejection | `true` only after a pen has been seen |
| `UIOptions.canvasActions` | Menu entries: load scene, save to disk, clear canvas, background colour, theme toggle | Theme toggle off when the host controls `theme`. Load/save off |
| `UIOptions.tools` | Tools the editor itself hides | The published type currently documents `image` only. The editor source also skips a tool when `UIOptions.tools[name] === false`. The spike records which keys the pinned version honours. Keys it ignores are not relied on |
| `UIOptions.getFormFactor` | Compact (tablet) vs desktop chrome | Use Excalidraw's tablet form on a narrow editor so the stock bar stays usable beside our row |
| `activeTool` prop | Controlled tool, on releases that include it (upstream work around PR 11665) | Optional. If absent, `setActiveTool` from the imperative API is enough |
| Children and render props | Host UI | `Footer` or a top slot via `renderTopRightUI` for the writing tools. `MainMenu` only for Ensemble actions (duplicate page, archive). `WelcomeScreen` off |

When the pinned `UIOptions.tools` cannot hide rectangle, diamond, and the rest, the host toolbar is the product UI and the stock bar stays. Hiding the stock bar with CSS against Excalidraw's class names is a last resort, written down as fragile, and only used if a surface review says the duplicate bars are confusing. It is not the plan of record, and it is not a reason to fork.

Surface configs are plain data: `{ id, defaultTool, tools, overflowTools, canvasActions, penModeWhenPenSeen }`. Adding a surface is a new object and a route, not a boolean prop on one canvas (`isNotes`, `isDiagram`, …). That matches how this codebase wants variation to work: a notes page composes the notes toolbar, a diagram page composes the diagram toolbar, both inside the same provider of scene state.

Suggested component split:

- `DrawProvider` holds the page id, the buffer, save status, and the Excalidraw API ref. Children anywhere under it can rename the page or show "Saved".
- `DrawFrame` is the sized canvas plus the host toolbar for that surface.
- `PageList`, `SaveState`, and `AnnotatePager` sit beside the frame and read the provider.

State management stays in the provider. The Excalidraw wrapper does not know whether the bytes came from Postgres or from a fixture.

### Stylus, pen input, and palm rejection

Excalidraw already listens to pointer events. On the first event with `pointerType === "pen"` it sets `penDetected` and `penMode`, and switches stroke variability to variable so the stroke uses the pen's pressure (`pressures[]` on freedraw elements, `simulatePressure` when the device does not send a useful value). With `penMode` on, a touch pointer does not start a drawing tool. Upstream `handleCanvasPointerDown` returns early when `penMode` is set, the event is `touch`, and the active tool is a drawing tool. Selection, lasso, text, and image still accept touch, so a finger can move a shape or place a caret while the pen is the drawing instrument. A second touch during a short freedraw is discarded as a palm spike.

That is the base. The host adds:

- A session flag, `penSeen`, set from a pointer listener on the frame (capture phase) the first time `pointerType === "pen"` arrives. This drives progressive enhancement and is stored on the page when a pen stroke is saved (`lastInput: "pen" | "pointer"`).
- A short cooldown after the pen lifts (on the order of 300ms, tuned on device). Palm touches often arrive just after the pen leaves the glass, which is a moment stock `penMode` can miss if it has been toggled or if the pen pointer cancelled. During the cooldown, `pointerType === "touch"` does not start freedraw. The spike verifies whether stock `penMode` is enough; the cooldown ships only if a device shows the hole.
- `touch-action: none` on the frame so the browser does not scroll the page under a stroke. Excalidraw sets this on its own canvas; the host shell must not be the scroll parent of an in-progress stroke. The app viewport is already `viewportFit: "cover"` in `app/layout.tsx`.
- Hover (`pointerType === "pen"` with pressure 0 and no buttons) does not start a stroke. Excalidraw's own pointer-down path is the authority; the host does not synthesize a down from hover.
- Apple Pencil double-tap and squeeze stay with the OS. Mapping them to eraser is a later enhancement, not a requirement.

Finger drawing is allowed whenever `penMode` is off. The control that turns `penMode` off is one of the stylus-specific controls, so it appears only after a pen has been seen. Its label tells the truth: fingers will draw, and so will a resting palm.

**Device matrix for the spike and for milestone 1**

| Device | What to check |
| --- | --- |
| iPad, Safari, Apple Pencil | `pointerType === "pen"`, pressure varies across a stroke, palm ignored, page does not scroll, works inside the Ensemble iframe |
| Android tablet, Chrome, S Pen | Same, plus a note of whether Samsung Internet differs |
| Desktop mouse and trackpad | Drawing and text, no stylus chrome |
| Phone, finger only | Page list drawer, tools reachable, no stylus chrome |
| Pen then finger | Palm rejected; explicit "draw with finger" restores touch drawing |

iPadOS also rejects palms before events reach the page. The browser fallback still matters for devices and browsers that forward the palm as touch.

### Typed text and ink on one canvas

Shared by every surface that has both a text tool and a pen. Notes are the strictest case. Diagrams, boards, and annotation follow the same rule so the four surfaces do not invent four text models.

- Text is an Excalidraw text element created by the text tool. It has a box, it accepts the keyboard, and it participates in undo.
- Ink is a freedraw element (or a highlighter preset of one) in the same `elements` array.
- Z-order puts a new stroke above the text it crosses, which is Excalidraw's normal "new element on top".
- Hit testing stays Excalidraw's: the selection tool can pick the text or the stroke. The text tool edits the text even when a stroke sits visually on it. If a stroke makes the text hard to hit, the person selects the text from the attached-ink affordance (select text from its ink, and the reverse).
- On pointer-up, a pure helper `attachmentForStroke(stroke, textElements)` in `lib/draw.ts` decides. It returns a text id when the stroke's bounds overlap exactly one text element and the overlap is more than a sliver. It returns nothing otherwise. The helper is unit-tested with boxes, including a miss, a single hit, a two-text hit, and a highlighter that only clips a corner.
- The attachment is stored with the scene (see data model). Applying it on move/resize is custom work. The helper is stock-data in, stock-data out, and is safe to land with the first notes milestone.
- Progressive enhancement wraps the chrome, not the capability. Without a pen, the person types and can still draw a circle with the mouse. The relationship between the text object and the stroke is the same.

## Custom work beyond stock Excalidraw

These are the gaps to design explicitly. Everything else in the requirements should stay on the public component API.

**1. Ink that moves with the text it annotates**

Stock behaviour: text and freedraw are siblings. Circling a sentence works. Dragging the text leaves the circle where it was.

Approach to prototype in milestone 1, in this order:

1. On attach, put the text and the stroke in a shared Excalidraw group (`groupIds`). Grouped elements move together, and undo knows them. Risk: the person can ungroup from Excalidraw's own menu, and a group also scales together, which may be what we want for a circle around a sentence and wrong for a long underline under text that reflows.
2. If reflow breaks groups, keep a sidecar `{ strokeId, textId }` and, on text move, translate the freedraw points by the text's delta via the imperative API inside one history entry. Resize of the text box reflows glyphs inside Excalidraw; the underline's width has to be updated by us. That is the unknown: how much of the stroke to stretch vs leave as a mark that no longer fits.

Unknowns: a stroke that underlines one line of a multi-line text element; editing the text so the words move out from under the ink; collab, where both clients must apply the same attachment. The sidecar is part of the scene document so a reload keeps it. It is not a second store.

**2. Freehand ink bound inside a shape**

Stock behaviour does not do this. Options to research before the diagram milestone commits. The spike writes a short note with a screenshot of each viable option.

| Option | What it gives | What it does not give | Unknown |
| --- | --- | --- | --- |
| Frame (`frameId` on children) | Elements dropped in a frame move with the frame. Frames clip to a rectangle | Clip follows the frame rectangle, not a diamond or ellipse. Resizing a frame does not, on current upstream behaviour, scale children. Confirm on the pinned version | Whether freedraw dropped inside a frame survives duplicate, undo, and collab without extra code |
| Group (`groupIds`) | Move and scale together, including freedraw points | No clip. A stroke can visually leave the shape. Ungroup is one gesture | Scale quality of freedraw (point spacing, pressure) |
| Misuse text-container binding (`containerId`) | Text already binds this way | The renderer ignores `containerId` for freedraw. This would be depending on an accident | Likely a dead end. Record it so nobody retries it quietly |
| Sidecar plus a transform on `onChange` | Host records `{ shapeId, strokeIds, clip }`. On move, translate points. On resize, scale points to the shape's new box and refuse points outside the outline | Fights the editor's own mutations if we are not careful. Must be one undo step. Ellipse/diamond clip is a geometry test we write | History coalescing, collab versions, and rotated shapes |
| Custom element type or a fork of the renderer | Full clip and hit testing | Requires a fork or a private element the next upgrade will drop. Refused as the plan of record | — |

Recommendation to test, not to assume: frame or group for a rectangular block in the first diagram increment, sidecar transform if the review wants ink to stay inside non-rectangular shapes. A custom element type is the escalation if both of those fail the resize requirement, and it is an explicit decision because it raises the cost of every Excalidraw upgrade.

**3. Highlighter and the notes tool row**

No highlighter tool in the package. The host sets `currentItemOpacity`, `currentItemStrokeWidth`, and `setActiveTool({ type: "freedraw", locked: true })`. The row is host React, using the buttons in `components/ui.tsx` where they fit, with pen-sized targets. Colour is a short palette (the node colours already in `DESIGN.md` are a reasonable starting set, plus black and a highlighter yellow). Full Excalidraw colour picker can live behind the palette.

**4. Annotation backgrounds**

Render a PDF page (or an image) to a bitmap, cap pixels the way `pdf-viewer.tsx` already does (`MAX_PIXELS = 16_000_000`), encode a PNG, register it as an Excalidraw binary file, and insert a locked image element the size of the page. The scene's viewport is the only camera, so ink and the page zoom together. Do not stack a second Excalidraw camera on top of the pdf.js canvas; two live canvases of a large page are the memory risk on iPad.

The pdf.js worker (`packages/document-viewers/src/pdf-worker.ts`) and Excalidraw's canvas have to coexist. The spike measures memory on a 50-page text PDF and on a scan-heavy PDF.

**5. Slides to pictures**

Research item. `pptx-viewer.tsx` is a DOM reconstruction, so a screenshot of that DOM (foreignObject or a library that walks it) will miss fonts Ensemble does not load. A conversion to PDF, done where Ensemble already converts documents, produces pages the PDF path understands. Owner of that conversion is hub-api or the existing viewer pipeline, decided in the research note. Until it exists, the Annotate action does not appear on `.pptx`.

**6. Presence and scene sync**

Covered under collaboration. None of it is imported from the npm package. `isCollaborating={true}` only changes Excalidraw's UI chrome.

**7. Thumbnails**

`exportToBlob` at a small max width, from the client, after save settles, scheduled on idle. Upload the PNG through Files and store the file id on the page row. A missing thumbnail shows a neutral page mark. Failure to thumbnail does not fail the scene save.

## Persistence and data model

Ensemble stores the scenes. This website is the editor. The companion API lives in hub-api's Node module (`/api/node/...`), next to rooms and messages, with `user_id` on every row so account export and deletion pick it up (the rule in [01](01_IMPLEMENTATION_GUIDE.md)).

Drawing pages are not Ensemble Hub pages. Hub pages stay the block documents the Board already links to (`components/chat/room-board.tsx`, `RoomPage`). A later question, left open, is whether a drawing can be pinned on that Board the way a Hub page can.

### Records

Names are proposals for the Ensemble schema, not a migration in this repo.

**drawing_documents**

| Column | Purpose |
| --- | --- |
| `id` | Public id |
| `account_id` | Owner. Matches the session |
| `room_id` | Null for a private notebook or diagram. Set when a board (or a shared notebook) belongs to a room |
| `surface` | `notes`, `diagram`, `board`, or `annotation` |
| `title` | Notebook / diagram / board / "Notes on &lt;filename&gt;" |
| `source_file_id` | For `annotation`, the Ensemble file that was marked up. Null otherwise |
| `created_at`, `updated_at`, `archived_at` | List and archive |

**drawing_pages**

| Column | Purpose |
| --- | --- |
| `id` | Page id, used in `/draw/[pageId]` |
| `document_id` | Parent |
| `position` | Fractional index as text. Reorder updates one row |
| `title` | Default "Page 1", "Page 2", or the source page number for annotation |
| `scene` | JSON document, below. `jsonb` |
| `attachments` | JSON array of `{ strokeId, targetId, targetKind: "text" \| "shape" }`. Kept beside `scene` so a future Excalidraw import of raw scene JSON does not have to understand it, and so we can load a scene even if we ignore attachments |
| `revision` | Integer, starts at 1, increments on each successful save |
| `thumbnail_file_id` | Ensemble Files id of the small PNG. Null until the first thumbnail |
| `last_input` | `pen` or `pointer`, for progressive enhancement on reopen |
| `updated_at`, `updated_by` | Conflict copy and presence |

**drawing_files**

| Column | Purpose |
| --- | --- |
| `page_id` | Page that references the file |
| `file_id` | Excalidraw file id (the key in `BinaryFiles`) |
| `document_id` | Ensemble Files id (`FileRecord.id` from `POST /api/documents`) |
| `mime` | From the binary file |
| `created_at` | |

One scene per page. A notebook is an ordered list of pages. Annotation of a 12-page PDF is one document and 12 pages, each scene holding one locked background image plus the ink and text on that page.

### Scene JSON

Stored shape:

```json
{
  "type": "excalidraw",
  "version": 2,
  "source": "https://node.ensemblework.com",
  "elements": [],
  "appState": {
    "viewBackgroundColor": "#ffffff",
    "scrollX": 0,
    "scrollY": 0,
    "zoom": { "value": 1 },
    "gridSize": null
  }
}
```

`elements` are Excalidraw elements as the editor produces them, including `version`, `versionNonce`, and freedraw `points` / `pressures`. While a board is single-player, deleted elements may be stripped on save. While a board is collaborative, `isDeleted` tombstones stay until the session compacts them.

`appState` keeps the viewport and the background so reopen feels like the same page. It omits selection, the open menu, collaborators, the cursor, and the in-progress `newElement`. Tool choices (colour, width) may be stored so the pen comes back as the person left it; they are preferences, and losing them is acceptable.

Binary files are not inside this JSON. Image elements reference a `fileId`. The bytes live in Ensemble Files, one object per file id, pointed at by `drawing_files`. On load, the client resolves those ids to the `dataURL` values Excalidraw wants and passes them in `initialData.files` (or `addFiles` if the scene must paint first). A scene that references a missing file shows Excalidraw's broken-image placeholder for that element and still shows the ink.

Why split them: `uploadFile` in `apps/node-web/lib/api.ts` posts `dataBase64` inside a JSON body to `POST /api/documents`. The client surfaces the server's 413 text when Files refuses a large body (tests include a sample hosted-plan message). A scene with images inlined as data URLs would hit that path twice, once in Postgres and once through that JSON upload. Bytes go to Files. The scene stays small enough for a normal JSON request.

`serializeAsJSON(..., "database")` omits files and strips appState. Use it only as a reference for which appState keys are ephemeral. The save payload is the explicit shape above plus the files map, built by a tested helper `toStoredScene(elements, appState)`.

### Versioning

- Each save sends `baseRevision`. The server writes the new scene and `revision + 1` when `baseRevision` matches. A mismatch is 409 with the current scene and revision.
- The client treats 409 the way `FileBuffers` treats a hash conflict: keep the local strokes, show the page as in conflict, and offer to reload or to save a copy. Silent overwrite is refused.
- Element `version` / `versionNonce` stay intact inside `elements` so collab can later merge element by element without a second history model.
- Named history (scrubbable versions) is a later table, `drawing_page_revisions`, written on a coarse cadence (a checkpoint every few minutes of continuous editing, plus an explicit checkpoint). It is not written on every autosave. Retention has a cap. It is out of milestone 1.

### Autosave

Follow `FileBuffers` (`apps/node-web/lib/file-buffers.ts`, debounce `700`):

- The live scene sits in a page buffer in the provider. Status is `loading`, `saved`, `modified`, `saving`, `error`, or `conflict`.
- `onChange` marks the buffer modified and resets a 700ms timer. A stroke's pointer-up flushes soon after, so a finished mark is saved even if the next thought takes a while. Points inside an active stroke do not each cause a request.
- `visibilitychange` to hidden, `pagehide`, and `beforeunload` flush. `beforeunload` warns when the buffer is dirty, as the file workspace does.
- The save status is a line in the page chrome ("Saving", "Saved", the error in the server's words). It uses the same tone as the rest of Node: the server's message, not a generic failure.
- Thumbnails are a second, slower pass and never block the scene save.
- Switching pages flushes the open page first, then mounts the next scene with `key={pageId}`.

### Page list API, sketched

- `GET /api/node/drawings?surface=notes` → documents for the account.
- `POST /api/node/drawings` → create a document and its first page.
- `GET /api/node/drawings/:documentId/pages` → ordered pages with title, revision, thumbnail id, `last_input`. Scene bodies are not in the list response.
- `GET /api/node/drawings/pages/:pageId` → scene, attachments, files (as Files ids), revision.
- `PUT /api/node/drawings/pages/:pageId` → `{ baseRevision, scene, attachments, lastInput }`.
- `PATCH` for title, position, archive.
- Annotation create takes `sourceFileId` and a page count, and creates that many empty scenes. Backgrounds upload as the person opens each page, not all at once.

Authorization matches `/api/node/*`: the signed-in account, and room membership when `room_id` is set. Shareable-item work (`ShareableItem` in `lib/types.ts`) is a later decision, not part of the first schema.

## Open questions and risks

### Licensing

`@excalidraw/excalidraw` is MIT. Depending on the npm package, without copying the source into this repo, is the intended use. The spike confirms the published license file and the licenses of bundled fonts (Virgil and any others the package draws with). MIT attribution stays with the package; we do not add a fork's `NOTICE` because there is no fork.

Excalidraw+ (the hosted paid product and its SDK docs) is a different offering. This plan uses the open-source package only.

The upstream collab example has its own deployment and third-party services. We do not ship it, and we do not copy its credentials or its Firebase schema.

A custom element implementation, if the diagram research ever went that far, would be Ensemble code on top of the public API. The moment it requires a patched copy of the package, the work stops for a review. That review's default answer is to wait or to narrow the requirement.

### Mobile Safari and Android performance

- iPad Safari is the primary stylus target. Known sharp edges: the page scrolling under the canvas, `100vh` vs `100dvh` with the keyboard, pencil hover synthesising extra moves, and memory stalls when a canvas plus a PDF page are both live. The annotation design uses one canvas (the scene) to avoid the second.
- Android Chrome with an S Pen is the second target. Some WebViews report the pen as `touch`. If `pointerType` is never `pen`, pressure and palm rejection cannot tell the pen from a finger. The spike records the actual `pointerType` and `pressure` on a Galaxy tablet. If the pen arrives as touch, palm rejection cannot be promised on that browser, and the UI does not claim it.
- Freedraw points grow without bound on a long page. Save payload size and frame time on a dense notes page are measured in the spike (a few thousand strokes). Simplifying points on save is allowed if the visual change is invisible at 1x; it is a measured follow-up, not a guess in milestone 1.
- The Ensemble iframe (Nodes tab) gets its own pass. A parent that captures touch will steal the pen. `embed-bridge.tsx` is the place to confirm the host does not do that.

### Pressure support

- When the pen sends `pressure` between 0 and 1, Excalidraw stores it on the freedraw element and varies width (`currentItemStrokeVariability: "variable"` after pen detection).
- When the browser sends a constant (often `0.5`) or `0`, the stroke falls back to `simulatePressure`, which tapers by speed. The stroke still appears. The UI does not promise pressure sensitivity on a device that failed the spike.
- Mouse input uses the simulated taper. That is acceptable.
- Highlighter preset forces a stable width (variability off) so a highlighter does not turn into a brush.

### Bundle size

Excalidraw is a large client bundle (the editor, rough.js, perfect-freehand, fonts, and CSS). It must not load on `/chat`.

- The dynamic import is the boundary. Nothing under `components/chat/`, `components/shell.tsx`, or `app/layout.tsx` may import `@excalidraw/excalidraw` or the wrapper module.
- The spike records the route's first-load JS for `/draw/[pageId]` and confirms `/chat` is unchanged (compare `next build` output before and after the dependency).
- Preload on intent: when the workspace menu opens, or when a pointer enters the Draw link, start the dynamic import. That is the pattern in the repo's performance notes (preload on hover/focus) and it stays a one-liner beside the `NavLink`.
- CSS is imported from the wrapper only, so it is in the async chunk.

### Server-side rendering

App Router pre-renders client components on the server unless they are behind `ssr: false`. Excalidraw touches `document`, `canvas`, and `Path2D` at import time. A direct import from a route file fails the build or the prerender.

The rule: the only module that imports `@excalidraw/excalidraw` is the client wrapper, and the only way a route reaches the wrapper is `next/dynamic(..., { ssr: false })`. This is the same rule `document-preview.tsx` already follows for pdf.js, docx-preview, and the pptx parser. Utils used in tests (`toStoredScene`, `attachmentForStroke`) live in `lib/draw.ts` and do not import the package. If a test needs a type, import the type with `import type` from `@excalidraw/excalidraw/types` only after confirming that path does not pull the canvas into the test runner. If it does, duplicate the small structural types the helper needs.

`app/(app)/draw/...` pages can be `"use client"` route files, like `app/(app)/r/[roomId]/page.tsx`, and still must dynamic-import the canvas. `"use client"` alone is not enough. Excalidraw's Next.js notes say the same: the App Router prerenders client modules unless the dynamic import opts out.

### Collaboration

Open until a short design note picks one:

| Approach | Fit | Cost |
| --- | --- | --- |
| Element last-write-wins on `version` / `versionNonce`, broadcast on a new websocket from hub-api, Redis pub/sub between API processes | Matches Excalidraw's own data. Small protocol. Good enough for strokes that finish, weaker for the same element edited on both sides at once | New websocket next to the SSE stream. Need auth on the upgrade, room checks, and backpressure |
| Yjs (or another CRDT) as the transport, with a binding that writes Excalidraw elements | Stronger under simultaneous edits | A second source of truth beside the scene JSON. Easy to get element identity wrong. Heavier dependency |
| Polling `GET` the scene on an interval | Few moving parts | Poor presence, slow ink, extra load. Acceptable only as a prototype, not as the board's collab |
| Adopt upstream `excalidraw-room` | Already speaks Excalidraw | Separate service, Firebase in the reference deployment, another auth system. Refused |

Cursors are the same channel as elements, throttled, and rendered by passing collaborators into the editor. If the pinned API cannot display remote cursors, a thin overlay in page coordinates is the fallback, and it has to track Excalidraw's scroll and zoom (`onScrollChange`).

Also open: whether a board attached to a room should appear on the room Board (`components/chat/room-board.tsx`) or only in the Draw tab. Product call, after single-player boards exist.

Also open: maximum scene size and maximum collaborators. Propose a soft cap (for example a few megabytes of scene JSON, eight live cursors) and measure before freezing it.

### Format X schema

The export schema is undecided. [Format X](#format-x) compares image, stitched long image, PDF, raw scene JSON, and a custom structured format, and recommends a phased pair (picture plus scene JSON) until real questions show what that pair cannot carry. The custom format's fields stay open on purpose. Do not freeze a schema in the first export milestone.

### Interactive output spike

Generating in the person's style needs a prototype spike before it is a milestone. The spike has to insert real Excalidraw elements, including freedraw points, and show that those elements erase, move, resize, and accept new ink. A raster reply from the model fails the spike. Privacy, how many drawings are enough, and opt-in / deletion are still open inside [Style learning and interactive output](#style-learning-and-interactive-output).

## Suggested build sequence

Each milestone is reviewable on its own. None of them starts until this plan is accepted. The spike is the first code; it is still behind that review.

**Milestone 0 — Spike, behind a flag, no nav entry**

- Pin `@excalidraw/excalidraw`. Confirm the license, the React 19 peer range, and a production `next build`.
- One dev-only route renders the dynamic canvas. Confirm pen `pointerType` and pressure on an iPad and on an S Pen tablet. Confirm `UIOptions.tools` hiding on that exact version. Record bundle delta for `/chat` (expected: no change) and for the draw route.
- Exit: a one-page note in the PR or in `docs/` with versions, peer deps, which tools can be hidden, and the device matrix filled in. No schema yet.

**Milestone 1 — Notes**

- API: documents, pages, scene JSON, revisions, autosave, conflict 409. Files for binaries only if the first notes milestone allows image insert; otherwise `drawing_files` can land with annotation.
- UI: page list, editor, host tool row (pen, highlighter, eraser, colour, width, text), shapes in the overflow, save state, thumbnails.
- Text and ink in one scene. `attachmentForStroke` plus group-on-attach for the unambiguous case. Progressive enhancement: no stylus chrome until a pen is seen.
- Palm rejection via `penMode`, plus the cooldown only if milestone 0 showed a hole.
- Tests: `lib/draw.test.ts` for the stored-scene helper, the attachment helper, and the surface config objects.

**Milestone 2 — Annotate PDF and images**

- Locked background image, one scene per page, Annotate action on PDF and images, absent on Word.
- Original bytes unchanged. Memory check on a long PDF.
- Text callouts follow the milestone 1 attachment rule.

**Milestone 3 — Diagrams**

- Shape-first toolbar, stock arrow binding, stock text containers.
- Research note, with pictures, of frame vs group vs sidecar for ink inside a shape. Implement the option the note recommends. The milestone is not done while moving a shape leaves its handwriting behind.
- Non-rectangular clip is explicitly in or explicitly deferred in that note.

**Milestone 4 — Boards, single player**

- Mixed toolbar, private boards and room-attached boards, same save path.
- No websocket yet. The empty state does not promise live cursors.

**Milestone 5 — Collaboration**

- The design note from [Collaboration](#collaboration) is accepted first.
- Channel, element merge, cursors, reconnect, tombstones. Auth and room membership covered by tests on the API side.
- `isCollaborating` set only when the socket is up.

**Milestone 6 — The rest, in any order**

- PPTX (and only PPTX) once a page can be turned into an image without a hand-built exporter in the client.
- Coarse version history.
- Share a PNG snapshot into a room message via the existing `uploadFile` path.
- A drawing pinned on the room Board, if product wants it.

Manual device passes ride along with milestones 1, 2, and 5. Automated tests stay on the pure helpers; stylus behaviour is checked on hardware, not mocked as a green unit test.

## Format X

Format X is an export of any drawing — a notes page, a diagram, a whiteboard, or an annotation — made so an AI agent can answer a question about it or transform it. The call on 8 December 2026 is recorded in [stylus-drawing-conversation-transcript-2.md](stylus-drawing-conversation-transcript-2.md). This section is the engineering shape of that call. It does not add a route or a dependency.

The export is a layer in front of the agent, not a new file format the canvas edits. The scene in Ensemble storage stays the source of truth. Format X is a view of that scene, chosen for the question, with the person's context and their query attached. The same layer covers every surface, because every surface is already one Excalidraw scene per page.

### Options

Five candidates. They can be combined. The table is the comparison the call asked for.

| Option | Fidelity | Token cost | How well models read it | Editability | Size | Privacy |
| --- | --- | --- | --- | --- | --- | --- |
| Flat image | One page as pixels. Pressure, ids, and "this sentence is a text element" are gone. Typed text is only as readable as the raster. | One vision image per page. Moderate for a single page. A notebook of separate images multiplies it. | Vision models see layout and rough handwriting. They miss small writing and they invent words when the ink is ambiguous. They cannot point at an element id. | A picture cannot be erased or moved on the canvas. Round-trip is a new drawing. | A PNG at the thumbnail size we already plan is small. A page at the annotation pixel cap (`MAX_PIXELS` in `packages/document-viewers/src/pdf-viewer.tsx`) is large. | The drawing content goes to the model provider. Little extra metadata, unless we leave EXIF. Easy to send one page and hold the rest back. |
| High-res long image | Pages stitched in order into one tall image. Cross-page flow is visible. Fine strokes shrink or the file becomes enormous. | The worst of the set. One giant image is often downscaled by the model, so the resolution we paid for is discarded. Tiling it is many images again. | Useful for "what is this notebook about" at a glance. Poor for a word in the margin on page 7. | Pixels. The stitch is not a scene. | Largest visual artifact. A 30-page note can exceed what Files and the model both accept. | The whole notebook leaves in one blob. Harder to minimise. A shared board stitched this way mixes every author's ink. |
| PDF | Page order kept. Text elements can be real PDF text. Ink is vectors or an embedded image of the strokes. Annotation backgrounds can be the page images we already render. | Often better than a long image: the agent reads extracted text and only rasters pages it must see. Depends on the agent's PDF tool. Some pipelines turn every page into an image anyway, and then the cost matches flat images. | Strong for summaries and for typed notes. Weak for "move the third box" and for handwriting we did not transcribe. Ensemble already knows how to show a PDF (`pdf-viewer.tsx`); that does not mean the model sees the same canvas. | A PDF is a handoff file. It is not the live scene. Importing it back into Excalidraw loses groups, bindings, pressure, and our text-ink attachments. | Moderate when text is text and ink is compressed. Large when every page is a full-resolution scan plus ink. | Same content as the drawing, plus document metadata (titles, page count). Strip author and account ids from PDF info. |
| Raw Excalidraw scene JSON | The editor's own elements: text, shapes, arrows, freedraw points, pressures, ids, bindings. Wrapped with page order, this is a complete copy of what we store. | High on ink-heavy pages. A freedraw stroke is dozens or hundreds of points, and a notes page can hold thousands. Shape-and-text diagrams are cheap. Viewport chrome and binary `dataURL`s add cost and must be omitted. | A capable model can follow a short schema we document in the prompt. It reads text elements and arrow bindings well. It does not "see" a stroke from coordinates the way a vision model sees a PNG, so handwriting questions fail unless we also send a picture or a transcription. Our own agent can be taught the wrapper. A general model will drift from the schema. | The best of the set for a transform. The agent can return elements in the same shape, and we insert them. A lossy rewrite of points still comes back as elements, which the person can fix with the pen. | Small for diagrams. Large for notebooks. Still smaller than a high-res stitch if we drop deleted elements and files. | The full structured drawing, including wording in text elements and the shape of someone's handwriting as points. Tombstones and file ids must be stripped so we do not send deleted content or storage keys. |
| Custom structured format | Whatever we decide to lift out: page order, typed text, recognised handwriting, shapes, which arrows connect which shapes, colours, annotation targets (source file, page index, the text element an ink stroke marks). Recognition is an interpretation and can be wrong. | Lowest when it is a summary. Rises if we keep geometry and recognition together. This is the format to use when the question is semantic and the points are noise. | Best for questions a person would ask in words ("what points at the database", "summarise page 2"). Worst when the schema is unstable or the model trusts a bad transcription. Handwriting recognition has to be labelled as uncertain in the payload. | A graph of meanings is not a canvas. Turning it back into elements is a second generation step. It complements scene JSON. It cannot be the only artifact when the agent is supposed to draw. | Smallest. | The most sensitive derived form. Building it may send ink to a model once to recognise it and again to answer. The result is easy to log. It also describes how the person draws, which is the input to style learning. Treat it as derived personal data. |

### Phased recommendation

The schema of a custom format stays undecided until we have seen real questions. Shipping it first would freeze the wrong fields.

1. **Ask path, first.** For a question, send one PNG per page the person included (the same `exportToBlob` path as thumbnails, at a reading size, not the annotation pixel cap) plus the typed text elements in order, verbatim. Attach the context envelope below and the query. Vision covers layout and handwriting-as-a-picture. The text list covers words the model would otherwise misread. Do not stitch pages. A multi-page question sends several images with their titles, or asks the person to narrow the selection when the count is high.
2. **Transform path, beside it.** When the person wants the agent to add or change drawing, send a compact scene JSON (elements we would store via `toStoredScene`, deleted elements removed, files referenced by id and not inlined) and accept element JSON back. The PNG can ride along so the model sees what the points look like. Insertion is specified in [Style learning and interactive output](#style-learning-and-interactive-output) and is the same pipe for a one-off transform that does not use a style profile.
3. **PDF, when a file is the point.** A downloadable PDF of a notebook or of an annotated document, for a person or an agent that already takes PDF. Build it after annotation can raster a page, so notes and markup share one renderer. It is a handoff, not the edit format.
4. **Long image, on request only.** Offer a stitched image if a specific agent has no per-page vision and no PDF tool. It is not the default. Cap height and page count, and refuse the stitch past the cap with a clear message.
5. **Custom structure, after evidence.** Add it when ask-path failures are about relationships the JSON already has but the model is not using, or about handwriting we need as text. Likely fields, still not a schema: page order and titles, text elements verbatim, arrow `startBinding` / `endBinding` as named endpoints, shape labels, annotation target (`source_file_id`, page index), text-ink attachments from `drawing_pages.attachments`, and an optional handwriting transcription marked uncertain. Freedraw points stay out of this format. They remain in the scene JSON for anything that must draw.

### Pipeline

The person is on a drawing, or has selected pages in the list. They choose Ask or Transform and type a query. The host builds Format X from the live buffer when the page is open, otherwise from the stored scene (`GET /api/node/drawings/pages/:pageId`). A pure helper in `apps/node-web/lib/draw.ts` builds the payload and is unit-tested. It does not import `@excalidraw/excalidraw`.

The context envelope is small and always present:

- Surface (`notes`, `diagram`, `board`, `annotation`) and document title.
- Pages in list order: id, title, index. Only the pages in scope.
- For an annotation: the source file name and id, and the page index inside that file. The original PDF bytes are not attached unless the query cannot be answered from the ink plus the page image.
- The person's query, unchanged.
- Who is asking: the signed-in account. On a room board, the agent sees only what that account may see. The visibility rule in [01 · Implementation guide](01_IMPLEMENTATION_GUIDE.md) applies to drawings the same way it applies to messages.

The envelope and the artifact go to Ensemble as a node turn. This website still has no model of its own. The call uses the account's included AI through the existing assistant path (hub-api `runAssistantTurn`), with credentials, the way a node turn already does. The browser does not post the drawing to a new vendor.

Two results:

- **Answer.** Text comes back. It is shown beside the canvas, or as a message when the drawing is attached to a room. The scene revision does not change. The answer may name page titles. It does not write elements.
- **Transform.** Element JSON comes back. It is validated and inserted as live objects, one undo step, and only after the person confirms. A transform that fails validation is shown as an error and leaves the page untouched. The details of validation and insertion are in the next section, so Ask and Transform share one door and do not grow two parsers.

Minimisation is part of the pipeline. A question about the open page sends that page. Sending the whole notebook is a choice the person makes. Room drawings do not include another member's private notebook. Binary files in Ensemble Files are fetched only when the chosen format needs those pixels.

## Style learning and interactive output

The second half of the 8 December call: the agent studies how a person draws, then produces notes and diagrams in that style. The output has to be the drawing, alive on the canvas. The person erases a stroke, moves a box, resizes it, and draws over it with the pen. Those are ordinary Excalidraw elements. A static image, a PDF, or a flattened PNG from the model is the wrong output, including when the picture looks right. The agent emits Excalidraw element JSON. Handwriting-like marks are `freedraw` elements with `points` and, when we have a pressure habit, `pressures`. Shapes, arrows, and typed labels are the matching element types. The canvas inserts that JSON. It does not paint pixels the person cannot pick up.

This depends on Format X's transform path and on scenes already stored per page. It waits on a prototype spike ([Interactive output spike](#interactive-output-spike)). It is not one of milestones 0–6.

### Data flow

**1. Historical drawings.** The corpus is `drawing_pages.scene` for documents the account owns and has included. Notes and diagrams are the useful body of work: they show handwriting, shape choices, and layout. Whiteboard pages are included when the person says so. Annotation ink is a weak sample (the marks follow someone else's page) and stays out unless they opt in per document. Private notebooks are never read to style a drawing on a shared room board.

**2. Feature and style extraction.** A job reads the included scenes and writes a profile. It prefers counts it can compute from the JSON without a model:

- Strokes: typical width, whether pressure varies or falls back to simulated taper, point density, stroke length, highlighter opacity, how often the pen is locked.
- Shapes: which primitives they reach for, fill versus stroke, arrowhead, how often a label is a text element inside a container versus freehand inside the box.
- Colours: a short palette in rank order, separate from the highlighter colour.
- Layout: where titles sit, spacing between shapes, alignment, whether a page is a column of writing or a scattered board.
- Handwriting samples: a capped set of freedraw elements that look like words (short, mostly horizontal). Store the element JSON, not a render. Keep the typed text from the same pages so a later prompt can see words they are willing to type as well as strokes they drew.

Handwriting recognition, if we add it, is a label on the sample ("uncertain text"), produced by the included model, and stored only when the person has agreed to that extra pass. Extraction that can be done with arithmetic stays in hub-api and does not send strokes out.

**3. Style profile storage.** One profile per account, in hub-api, versioned, with `user_id` so account export and deletion include it (the rule in [01](01_IMPLEMENTATION_GUIDE.md)). The row holds the summary stats, the palette, and the capped samples (or Files ids for samples if the JSON is awkward in the row). It does not duplicate every scene. Scenes remain the notes. The profile records which page revisions it was built from, so a rebuild is repeatable. A size cap on the sample set is part of the schema we have not picked. A number to test, not to promise: on the order of a few dozen strokes and one palette, small enough to put in a prompt.

**4. Generation.** The person asks for a diagram or a note on the open page (or a new page). The request carries the query, the compact style profile, and the current page's elements so the agent adds to the page instead of inventing a second coordinate space. The prompt tells the agent the element types it may return and tells it to match width, colour, roughness, and layout from the profile. Handwriting in the reply is freedraw point lists, coloured and sized like the samples. The prompt refuses image URLs, SVG files, and PNG output. Format X's transform envelope is the request. The reply is a JSON array of elements, nothing else.

**5. Validation.** A pure function, tested in `lib/draw.test.ts`, accepts or rejects the array before the canvas sees it. It checks: the value is an array under a max length, every item has a known Excalidraw `type`, coordinates and dimensions are finite numbers inside a bound, freedraw `points` are pairs of finite numbers and the point count is under a bound, `pressures` is absent or the same length as `points`, ids are new and do not collide with the open page, `fileId` is present only for an image we already have, and the payload contains no binary `dataURL`. On any failure the whole payload is refused. We do not insert the valid prefix of a broken reply. The error on screen is the first check that failed, in words.

**6. Insertion.** On confirm, the host assigns ids if the model left them empty, sets `version` and `versionNonce`, and adds the elements through the imperative API (`updateScene`) in a single history entry. They sit in the same scene as the person's ink. Selection, eraser, resize, and the pen work because they are normal elements. The text-and-ink rule applies: a freedraw circle the agent placed on an existing text element can run through `attachmentForStroke` so it stays with that text. The person can draw over the new marks immediately. Autosave then stores the page the usual way, with `baseRevision`, so a rejected race does not drop their drawing.

The spike that has to succeed before this is scheduled: a fixture of element JSON, including one freedraw word and one rectangle with an arrow, inserted on a dev canvas, then erased, moved, resized, and drawn over with the pen. No model in that half. The second half of the spike sends one prompt with a tiny hand-built profile and checks that validation accepts the reply and the canvas can host it. Screenshots of both halves belong in the spike note.

### Open questions on privacy, samples, and consent

**Privacy.** A style profile is a description of how a particular person writes and lays out a page. It is personal data even when the summary is a few numbers. Default: only that account can read it, and a node acting in a shared room does not apply one member's hand to the shared board. Stats are computed in hub-api from scenes the account already stored. Raw strokes go to the model provider when, and only when, the person asks for a generation and the prompt includes the capped samples. Recognition of handwriting is a separate send and stays off until they opt into it. Logs of node turns must not grow a second copy of the profile. Retention matches the profile row: delete the row and the samples are gone.

**How many samples.** Unknown, and the plan will not invent a minimum that we have not measured. Working hypothesis for the spike: palette, stroke width, and shape preferences settle after a handful of real pages (think on the order of ten pages, or a few hundred strokes), and imitating handwriting needs more and may stay approximate. The spike should show the same prompt against an empty profile, a small profile, and a large one. If the large one is not visibly closer, we stop claiming handwriting and keep the profile to colours, widths, and layout. The product copy should say "in the style of your drawings" only after that comparison exists.

**Opt-in, consent, and deletion.** The feature is off until the person turns it on. The control sits with account settings (the Node settings page already links account matters to Ensemble). The copy names both effects: existing drawings they include will be read to build a profile, and a generation sends that profile to the included model. They choose which documents are in the corpus. Turning the feature off stops new extractions and stops putting the profile in prompts. Deleting the profile removes the row and the samples and leaves the drawings themselves, which are their notes. Account export includes the profile because it is a Node table with `user_id`. Account deletion removes it with the rest. None of this runs in the background on drawings they have not included.

