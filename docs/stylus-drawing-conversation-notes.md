# Stylus drawing — design conversation

Date: 7 December 2026.

Who: Akash (software engineer), working through how stylus drawing should exist in Ensemble.

Status: decisions recorded here are inputs to the plan. Nothing in this conversation is implemented. The engineering plan written in parallel is [stylus-drawing-feature-plan.md](stylus-drawing-feature-plan.md). This note is the longer record of how those decisions were reached: the research, the surfaces, the late fourth use case, the Apple Notes interaction, the shape-ink gap, storage, and the agreement to stop at a plan until Akash reviews it.

Star counts below are the figures used in that conversation. They move. The license and architecture reasons are the part that should still be checked on the day someone pins a package.

## Research that led to Excalidraw

The job was a stylus-first drawing surface inside Ensemble's web app, not a new drawing company. The editor had to drop into the existing Next.js client (`@ensemble-node/web`) as a dependency, run in the browser, take a pen (Apple Pencil, Samsung S Pen, other tablet pens), and be configurable per screen so notes, diagrams, and a whiteboard could share one engine.

The bar used to judge projects:

- A license Ensemble can ship in production without a commercial key and without adopting someone else's non-standard terms.
- An embeddable editor, ideally a React component, rather than a whole product with its own accounts, sync, and information architecture.
- TypeScript, because the web app is TypeScript end to end.
- Pen input through ordinary browser pointer events, including pressure, so Apple Pencil and S Pen work without a native wrapper.
- Enough of a community that the dependency is maintained and documented.
- Room to configure a single instance (tools, default tool, chrome) so several product surfaces do not require a fork.

### Excalidraw

Excalidraw is the project the conversation settled on. At the time of the research it was the most-starred open-source drawing web app in the set, on the order of 137k GitHub stars. It is MIT licensed. The editor is React and TypeScript. The published integration path is the npm package `@excalidraw/excalidraw`: a React component the host mounts, with props for initial scene, UI options, and callbacks, plus an imperative API. That is an embed, not "run excalidraw.com in an iframe and hope."

Pen support matched the hardware Ensemble cares about. Apple Pencil and Samsung S Pen show up in the browser as pointer events. A pen pointer has `pointerType` `"pen"` and a `pressure` value. Excalidraw already listens for that, turns on a pen mode when a pen arrives, and stores pressure on freedraw strokes. A host does not have to write a hit-tester to get a line that responds to the pencil. Palm rejection has a matching stock behaviour: once pen mode is on, touch does not start a drawing stroke. The plan treats that as the base and says where Ensemble might still add a short cooldown after the pen lifts.

The package does not include Excalidraw's hosted collaboration service. That was noted in the conversation and is spelled out in the plan. Choosing Excalidraw means choosing the editor component and keeping accounts, storage, and any realtime channel in Ensemble.

Configuration is per instance. Each mount can take its own `UIOptions`, its own initial `appState` (which tool is active, colours, widths, pen mode), and host-rendered toolbar pieces. The conversation's requirement was that notes, diagrams, and the whiteboard share the dependency and differ by that configuration. A fork to delete tools from the source was rejected. Where the published `UIOptions.tools` object cannot hide a given tool (the documented switch today is narrow; the plan tells the spike to measure the pinned version), the host toolbar and the active tool carry the product, and the stock component stays intact.

### Alternatives considered

Four other projects were looked at seriously and set aside. Each is a real drawing app. The reasons are about fit with "embed one MIT React component in Ensemble," not about whether the products are good.

**AFFiNE (about 82k stars).** A large knowledge-workspace product: documents, whiteboard, and edgeless mode in one application. The star count shows a serious community. It was set aside for two structural reasons. The license is custom and non-standard, so pulling it into Ensemble is a legal review rather than a normal dependency. And it is a whole app. Embedding it would mean taking on its editor framework, its data model, and its product shell to get a pen. That is the opposite of adding a component to `@ensemble-node/web`. The conversation treated "too heavy to embed" as decisive even before a line-by-line license reading.

**tldraw (about 52k stars).** A strong embeddable whiteboard SDK, React, with a real multiplayer story and a clean infinite canvas. It was the closest competitor on "drop a React editor into our page." It was set aside because production use needs a paid licence key. Ensemble would be buying an SDK seat for a feature that the MIT option already covers. The conversation did not dispute tldraw's quality. The requirement was an open component Ensemble can ship as a normal dependency of the web package.

**Drawnix (about 15k stars).** MIT licensed, so the license bar was met, and it is aimed at whiteboard-style drawing. It was set aside because the community is much smaller than Excalidraw's. For a dependency that will sit under notes, diagrams, boards, and annotation, the conversation wanted the project with the deeper maintenance history, the published npm component, and the existing pen-mode behaviour. Drawnix stayed on the list as a credible MIT whiteboard, and it lost on adoption and on how directly it embeds into an app that already has its own pages, files, and accounts.

**OpenNotes (on the order of 1 GitHub star).** This one was the closest product analogy and still the easiest to decline. It is a Next.js app, MIT licensed, and it is the nearest thing in the survey to a GoodNotes-style notebook on the web: pages, pressure-sensitive ink, and palm rejection. Those ideas are the right ideas for Ensemble's notes surface, and the conversation kept them (pages, pressure, palm rejection, stylus-first writing). The adoption is negligible. Depending on a one-star app for the editor would mean owning its bugs, its browser quirks, and its future alone. The decision was to take the ideas and to take Excalidraw as the engine. OpenNotes is a reference for what the notes surface should feel like, not a package to install.

### What the research decided

Install `@excalidraw/excalidraw` as a dependency of `@ensemble-node/web`. Do not fork it. Do not embed AFFiNE, do not take a tldraw production key, do not adopt Drawnix or OpenNotes as the editor. Configure each product surface by passing different props into a new instance. Load it only on the client. The plan turns that last sentence into the concrete Next.js constraint: `next/dynamic` with `ssr: false`, because this app is Next.js 15 App Router and Excalidraw cannot render on the server.

## Three initial surfaces

Akash's first cut was three surfaces. They are different jobs. They share the engine so Ensemble does not carry three drawing stacks, three stroke formats, and three pen implementations. They do not share a toolbar. A person taking notes and a person connecting boxes are not doing the same thing, and the chrome should say so.

The plan maps the three onto tabs of one drawing home (Notes, Diagram, Board), each document locked to one surface so the configuration cannot change under a live scene. That mapping came while fitting the conversation to the app. The product distinction below is the part the conversation itself fixed.

### Notes and pages

A notebook, in the spirit of a Notion page you can draw on directly. The page is the place. The person writes with the pen on that page: sentences, arrows in the margin, a box around a phrase, a highlighter over a line they just wrote. Stylus-first. Apple Pencil, S Pen, and any other pen the browser reports as a pen are the input the screen is designed around. Finger drawing is allowed and discouraged: a finger can draw when the person asks for it, and the resting palm must not leave marks while the pen is in use. Palm rejection means ignoring touch for as long as a pen is the active instrument.

The tools that have to be easy to reach are the writing tools. Pen, highlighter, eraser, colours, stroke width. Shapes exist, because a note sometimes wants a box, and they are secondary. They do not lead the toolbar.

Pages are first-class. There is a list. The person makes another page, names it, reorders it, and comes back to it. Each page is its own drawing, not a region of one infinite strip that has to be re-fetched whole. That choice is the storage decision in [Storage](#storage) as much as it is a UI choice.

This surface is also where the later Apple Notes decision lands hardest: the page is not ink-only. Typed text lives on it too. That is [Typed text and ink together](#typed-text-and-ink-together), and it changes the notes toolbar (the text tool sits in the front row with the pen).

### Draw tab

A freeform whiteboard, as its own tab. Mixed tools, none of them apologising for being there: freehand, shapes, text, eraser. This is the surface for "we need a board," including the case where more than one person is on it. The conversation separated this from notes on purpose. Notes optimise for writing and for a page you return to. The board optimises for a shared freeform canvas. Using the notes toolbar on the board, or the board's everything-at-once toolbar on a notebook page, was the failure mode the per-instance config is there to prevent.

Collaboration was part of the intent of this tab and was left as a real design problem, not a checkbox. Excalidraw's multiplayer service is not what you get when you npm-install the component. The plan records the options (a channel Ensemble owns, element versions the editor already stores, cursors from `onPointerUpdate`) and keeps single-player boards useful before that channel exists. The conversation's product point is simpler: the draw tab is the whiteboard, and "collaborate" is one of its jobs, designed with Ensemble's accounts and room membership rather than with Excalidraw's hosted rooms.

### Diagram tab

Hand-drawn diagrams, as their own tab. The person places shapes, connects them with arrows drawn with the pencil, and writes freehand inside the blocks. The toolbar leads with shapes. The pen is how an arrow gets drawn and how a box gets a handwritten label. Typed text inside a block is welcome. The thing the stock editor does not do is the handwriting that has to stay inside the shape when the shape moves. That was called out in the conversation as its own open problem, and it is [Freehand inside shapes](#freehand-inside-shapes).

### One engine, different instances

The three surfaces are not three modes of one screen with a pile of booleans (`isNotes`, `isDiagram`, `isBoard`) switching branches inside a single component. Each surface mounts Excalidraw with the config that surface needs: which tool starts active, which tools are in the front row, which sit in an overflow, whether pen mode should engage when a pen is seen, which of Excalidraw's own menu actions Ensemble replaces with its save. The React tree can share a wrapper, a save buffer, and a page list. The configuration objects differ. That is what "per-instance config" meant in the conversation, and it is why a fork was unnecessary for the toolbar question.

Optimise each surface. Share the stroke engine, the pen handling, the scene format, and the save path.

## Fourth use case: annotating documents

After the three surfaces, Akash added a fourth: draw to annotate. The person has a PDF, an image, or a slide deck, and they want the stylus on top of it. Circle a paragraph in a PDF. Mark up a screenshot. Write on a slide.

The constraint, repeated so it would not grow during implementation: keep it simple. Annotation is an ink layer over a picture of the page. The PDF is not edited. The image's pixels are not edited. The slide's objects are not edited. The original file, when downloaded, is the original file.

Slides and PowerPoint were included in the wish, and flagged in the same breath as probably needing a conversion step. The app's slide viewer rebuilds PPTX as HTML. It does not hand back a bitmap an ink layer can lock in place. Converting the deck to PDF or to images first is the likely path, and it stays research until someone proves a conversion that looks like the slide. The plan ties that to the existing viewer in `packages/document-viewers` and says the Annotate action waits for the conversion rather than inventing a third renderer.

Word was excluded by name. `.doc` and `.docx` do not get this feature. The docx viewer can keep previewing Word files. There is no ink layer on them, and no follow-up that sneaks them in as "just another document." The conversation treated that as a scope cut, not as a technical limitation to revisit in milestone one. Word's layout is a different problem (reflow, pagination, editing), and annotation was explicitly the simple overlay.

Images sit with PDFs: render the picture, lock it as the background of a scene, draw on top. One scene per page of a PDF, so a long document is a list of pages rather than one enormous canvas. That reuses the page list from notes.

The fourth surface shares the engine and the pen rules. It does not share the diagram problem of ink bound inside user-drawn shapes. The "shape" is the page image, and it does not move.

## Typed text and ink together

The key interaction decision of the conversation, added as the surfaces were made concrete:

Typed text and ink coexist on the page, interactively, the way they do in Apple Notes. The person types a sentence, then circles it or underlines it with the pen. The text is a real object. The ink annotates that object. They are in one scene together.

What this is rejecting is a two-layer design that looks similar in a screenshot and fails in the hand. Layer A, an HTML or Notion-like text document. Layer B, a transparent canvas of strokes on top. In that design the circle is paint over a foreign document. Moving the text, editing a word, or selecting the sentence does not know about the circle. Hit testing splits in two. Undo splits in two. Save splits in two. Apple Notes does not feel like that, and Ensemble's notes surface should not either.

What "a real object" commits Ensemble to:

- Typing uses the editor's text tool and produces a text element with its own identity, box, and z-order. It can be selected and edited after ink has been drawn over it.
- The pen draws in the same coordinate space. A circle around a sentence is a stroke in the same scene, above the text, not a decoration baked into a bitmap.
- The relationship survives a move. If the person drags the text, the circle and the underline that were made against it go with it. Otherwise the ink and the text have fallen back into being two layers that merely overlapped for a moment.
- The person can tell the relationship apart: selecting the text shows the ink that belongs to it, and they can detach a stroke that was attached by mistake.

The conversation did not pretend Excalidraw already binds a freedraw stroke to a text element. It set the product behaviour. The plan's notes-surface requirements state that behaviour, and the shared-foundation section states it once so diagrams, the board, and annotation use the same rule instead of growing their own text models. The custom-work section is honest that siblings-in-one-scene (stock) gets you the circle, and a group or a sidecar attachment gets you "the circle moves with the sentence." Milestone sequencing in the plan puts the unambiguous attach-on-pen-lift in the notes milestone, and leaves strokes that touch two text blocks unattached rather than guessed.

**Progressive enhancement, decided in the same breath.** A person with no stylus still has the surface. They type. They can draw with a mouse or a trackpad. They never see stylus-specific UI: no pen-mode control, no palm-rejection hint, no warning about fingers and palms, no pressure coaching. That chrome appears after the browser has actually seen a pen pointer (or when reopening a page that was last edited with a pen). The capability does not change underneath them. The lecture about pencils does. A laptop user opening notes and finding a toolbar that talks about Apple Pencil would be the bug.

This pairs with the earlier "finger drawing allowed but discouraged." The discouragement is stylus UI. It shows up when a pen is in play, because that is when a palm is a problem. Before that, touch is just another pointer, and the screen does not scold it.

The plan folds both halves into the notes requirements and into the shared foundation, so a later surface cannot ship a pen-only empty state or a second canvas "just for annotation."

## Freehand inside shapes

On the diagram tab, Akash wants handwriting inside a shape: the pencil writes in the block, and the writing is part of the block. Move the block, the words move. Resize the block, the words stay inside it.

The conversation was explicit that this is not stock Excalidraw. Freedraw strokes are their own elements. Excalidraw will bind an arrow to a shape, and it will bind typed text into a rectangle as a label. It will not bind a freehand stroke to a container, clip that stroke to a diamond or an ellipse, and scale the stroke when the shape is resized. Shipping the diagram tab on the assumption that "draw inside the box" just works would be a bug with a demo.

So the diagram requirement stands, and the mechanism is research, to be done before that part of the tab is called done. The plan lists the options the conversation expected engineering to compare, with the unknowns left visible:

- Frames. Children move with a frame, and a frame clips to a rectangle. It does not clip to an ellipse or a diamond, and resizing does not obviously scale the ink. Confirm on the version Ensemble pins.
- Groups. The shape and the strokes move and scale as a group. Nothing clips, so a stroke can sit outside the visual boundary, and ungroup breaks the relationship.
- Reusing the text-container binding for strokes. The conversation's working assumption, confirmed in the plan, is that this is a dead end: that binding is for text. It is listed so it gets tried once, deliberately, and then dropped if the renderer ignores it.
- A sidecar Ensemble stores next to the scene: which strokes belong to which shape, and a transform applied when the shape moves or resizes. This can clip by throwing away or clamping points outside the outline. It has to share Excalidraw's undo, and it has to survive a second person later if diagrams ever sync. Those are the unknowns.
- A custom element type, or a fork of the renderer. That would do clip and hit testing properly, and it would violate the decision not to fork. It stays an escalation, not the plan.

The conversation's instruction was to list options and unknowns, pick with evidence (pictures of frame, group, and sidecar on a real build), and keep the rest of the diagram tab (shapes, pencil arrows, typed labels) free to ship on stock behaviour. The plan's milestone 3 matches that: the tab is not done while moving a shape leaves the handwriting behind, and non-rectangular clip is an explicit in-or-out in the research note.

This problem is related to ink-on-text and is not the same problem. Text annotation is "a stroke overlaps one text box; keep them together." Shape ink is "a stroke is inside a region's geometry, including on resize." The notes milestone can solve the first with a group. The diagram tab needs the research for the second. They should not be collapsed into one task that blocks notebooks on ellipse clipping.

## Storage

The storage decision is short and was firm.

One Excalidraw scene per page. A page list over those scenes: order, titles, thumbnails. The scenes live in Ensemble's own storage.

"A page" here is a drawing page, one scene, one entry in the list. It is not an infinite board smuggled into a single JSON blob, and it is not a region of pixels inside a shared scene. Notes want many pages. A PDF annotation wants one scene per PDF page so the list is the scrubber. A diagram or a board can use the same list. One format, one save path.

"Ensemble's own storage" means the data stays with the account Ensemble already has. It does not mean `localStorage` in the browser, and it does not mean an Excalidraw share link or Excalidraw's collab backend. The website in this repository does not have a database. The plan, fitting that decision to the stack, puts scene rows in Ensemble's API (the hub-api Node module, PostgreSQL) and puts binary images in Ensemble Files, which the web app already uploads to. Scene JSON holds elements and the bit of app state needed to reopen the page (viewport, background). Image bytes stay out of the JSON so a page of pasted pictures does not become one giant document. Autosave, a revision number, and a conflict when two saves race are part of making "stored in Ensemble" real on a flaky network. The conversation named the rule. The plan specifies the records.

Thumbnails exist so the page list is a list of pages and not a list of ids. They are derived from the scene, stored beside it, and allowed to lag a save. Order is part of the list, not something the client invents from `updated_at`. Titles are the person's, with a dull default until they rename.

Versioning at the element level (the versions Excalidraw already writes on each shape and stroke) stays inside the scene so a future board can merge. Versioning at the page level (an integer that increments on each save) is what autosave conflicts on. Full scrubbable history was not part of the decision. The plan leaves it as a later milestone.

## Plan first

Akash's mandate at the end of the conversation: write the plan, do not implement it, and he reviews the plan first.

That means this change does not add `@excalidraw/excalidraw` to `package.json`, does not add a route, does not add a component, and does not start the hub-api schema. The spike in the plan (pin the package, check React 19, try a pen on an iPad) is the first implementation milestone, and it waits on that review. If the review changes a surface, the storage shape, or the decision to stay on stock Excalidraw, the code has not been written yet to unwind.

Review is of the plan document, against this conversation. The checks that matter:

- The four surfaces match what was asked, including Word left out and slides marked as research.
- Notes include typed text and ink as one scene, with stylus chrome hidden until a pen exists.
- Diagrams state that ink inside shapes is custom, and they list options and unknowns.
- The board's collaboration is research, because the npm package will not provide it.
- Storage is one scene per page in Ensemble storage, with a page list.
- The integration is a dependency and per-instance configuration, not a fork, loaded client-side in the Next.js app.

## The plan written in parallel

The detailed plan is [stylus-drawing-feature-plan.md](stylus-drawing-feature-plan.md). It takes the decisions above and sets them on the real client: Next.js 15 App Router in `apps/node-web`, the dynamic-import pattern the PDF and slide viewers already use, Files and `FileBuffers` as the save precedents, the document viewers as the annotation base, and hub-api as the place rows will live. Section headings there:

- Overview and goals
- Use cases and surfaces
- Shared foundation
- Custom work beyond stock Excalidraw
- Persistence and data model
- Open questions and risks
- Suggested build sequence

The Apple Notes decision (text and ink in one scene, progressive enhancement for people without a stylus) is written into that plan twice on purpose: inside the notes surface, and again in the shared foundation so the other surfaces inherit it.

## Decision log

| # | Decision | Where it is carried |
| --- | --- | --- |
| 1 | Engine is `@excalidraw/excalidraw` (MIT), a dependency of `@ensemble-node/web`, not a fork. AFFiNE, tldraw, Drawnix, and OpenNotes were considered and set aside | This note, Research. Plan, Overview and Shared foundation |
| 2 | Three surfaces — notes/pages, draw tab, diagram tab — each configured as its own Excalidraw instance | This note, Three initial surfaces. Plan, Use cases 1–3 and Per-surface configuration |
| 3 | Fourth surface: annotate PDF, images, and slides with an ink layer. No content editing. Slides likely need conversion first. Word is out | This note, Fourth use case. Plan, Use case 4 and Non-goals |
| 4 | Typed text and ink coexist like Apple Notes: text is an object ink can annotate. People without a stylus never see stylus-specific UI | This note, Typed text and ink. Plan, notes requirements and Shared foundation |
| 5 | Freehand inside diagram shapes is not stock Excalidraw. Research a custom layer; list options and unknowns | This note, Freehand inside shapes. Plan, Use case 2 and Custom work |
| 6 | One Excalidraw scene per page, stored in Ensemble's own storage, with a page list (order, titles, thumbnails) | This note, Storage. Plan, Persistence and data model |
| 7 | Plan only, until Akash reviews. No implementation in this change | This note, Plan first. Plan, status line and build sequence |
