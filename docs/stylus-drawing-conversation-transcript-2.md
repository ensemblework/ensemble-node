# Stylus drawing — voice call, 8 December 2026

Date: Tuesday 8 December 2026.

Who: Akash (software engineer), on a voice call that continued the 7 December design conversation.

Status: decisions and open problems from the call. Nothing here is implemented. The earlier record is [stylus-drawing-conversation-notes.md](stylus-drawing-conversation-notes.md). The engineering write-up, including the two sections this call added, is [stylus-drawing-feature-plan.md](stylus-drawing-feature-plan.md).

The 7 December conversation picked the editor (`@excalidraw/excalidraw`, MIT, a dependency, not a fork), the four surfaces, text and ink on one canvas, storage as one scene per page, and a plan-first review. This call did not reopen those. It asked what happens after a drawing exists: how an agent reads it, and how an agent gives a drawing back in the person's own hand, still editable.

## Format X

Akash described Format X as an export layer for AI, not as a new thing the person edits instead of the page. Any drawing can go through it: a notes page, a diagram, a whiteboard, an annotation on a PDF or an image or a slide. The layer's job is to hand that drawing to an AI agent together with the person's own context and a query. The agent can answer a question about the drawing, or it can transform the drawing.

"Multi-format" was deliberate. He did not want one blessed file. He listed five ways out, and the call compared them rather than picking a single winner:

- A flat image of a page.
- A high-resolution long image, pages stitched in order into one tall picture.
- A PDF.
- The raw Excalidraw scene JSON.
- A custom structured format: semantic elements, text and handwriting-recognition results, relationships between shapes and arrows, page order, and what an annotation is aimed at.

The point of keeping all five on the table is that they fail in different places. An image is what a vision model can look at, and it throws away the fact that a sentence is a text object and a stroke is a list of points. A stitched long image keeps the order of a notebook in one glance and spends an unreasonable number of tokens to do it, and models often shrink the picture until the writing is gone. A PDF keeps pages and can keep typed text as text, which is a good handoff, and it is a poor way to ask an agent to move a box. Raw scene JSON is the drawing we already store, so it is the honest copy and the only one of the five that can come back as the same kind of object. It is also noisy: freedraw points dominate the token budget, and a model does not see a pen stroke just because it was given the coordinates. A custom structure is the one a model can reason about ("this arrow joins these two shapes", "this ink marks this PDF page", "the handwriting on this line might say this"), and it is an interpretation. Recognition can be wrong. If that format is the only thing we send, the agent cannot draw a stroke the person can grab.

The call treated the tradeoffs as fidelity, token cost, how well models actually understand each form, whether the result can be edited again, size, and privacy. Privacy sat with the others because every option sends the contents of a notebook to a model. The long image and the custom format make that worse in specific ways: the stitch sends the whole notebook at once, and the custom format is derived data (a reading of their notes, and a description of how they draw) that is easy to keep in a log by accident. The minimisation the call wanted is ordinary: a question about one page sends one page, and a room board does not drag in a private notebook.

What the call did not do is freeze a schema for the custom format. Akash left that undecided on purpose. The fields he named (semantic elements, recognition, arrow relationships, page order, annotation targets) are the ingredients to design against, not a spec to implement. The plan records a phased recommendation so the undecided schema does not block a useful export: questions go out as a page image plus the typed text, transforms go out as compact scene JSON and come back as elements, PDF is a later file for people and agents that already take PDF, the stitched image is opt-in and capped, and the custom structure waits until real questions show what the image-plus-JSON pair cannot carry.

The pipeline he described, end to end:

1. Export Format X for the drawing in scope, in whichever of those forms the task needs.
2. Attach the user's context (what kind of surface, which pages, titles, and for an annotation which file and page) and their query.
3. Send that to an AI agent.
4. The agent either answers, and the canvas stays as it was, or transforms, and the result has to re-enter the drawing as editable objects.

That last clause is the bridge to the rest of the call. An answer is text. A transform that comes back as a picture has failed, even if the picture is beautiful.

## Style learning and interactive output

The second topic was the agent learning a person's diagramming style and their handwriting from the drawings they already have, then generating notes and diagrams in that style.

Akash was specific about the output, and he treated it as a critical requirement rather than a nice property. The result has to be live Excalidraw elements. The person can erase them, move them, resize them, and draw over them with the pen. Static images are the wrong output. The agent emits element JSON. It does not emit pixels. When the generated mark is supposed to look like handwriting, that JSON includes freedraw stroke points, the same kind of element the pen creates, so the eraser and the selection tool have something to hold. A diagram in their style is rectangles, arrows, and text in their colours and their layout habits, again as elements. Flattening the reply to a PNG would make the style demo easy and would break the requirement the moment they tried to correct one box.

The system he asked to design, before anyone builds it, runs in this order:

- Start from historical drawings, the scenes already stored one per page.
- Extract style from them: stroke characteristics, which shapes they prefer, colours, layout habits, and handwriting samples.
- Store that as a style profile, separate from the notes themselves.
- Generate from the profile plus the person's request.
- Validate the element JSON before it touches the canvas.
- Insert the accepted elements as interactive objects on the open page.

He also named the open problems and did not resolve them. Privacy: a profile of someone's hand is personal, and the design has to say who can read it, whether a shared board may use one member's style (the leaning in the plan is no), and how little raw ink is sent to a model. How many samples are needed: unknown. The call did not invent a number of pages after which the imitation "works". Opt-in, consent, and deletion: the feature studies existing drawings, so it stays off until the person agrees, the agreement has to say what is read and what is sent, and deletion of the profile has to be real. Deleting the profile is not the same act as deleting their notes.

The plan turns that list into a data-flow section and leaves the three problems open there. It also splits the proof into a spike: first insert a fixture of element JSON, including a freedraw stroke, and check erase, move, resize, and draw-over with the pen; then, separately, see whether a model reply survives validation. The call's position is that this spike is required. Interactive output is not a milestone until the spike has been seen.

## Design and plan before implementation

The call's method was the same mandate as 7 December, applied to the new material. Design the system and write the plan first. Do not start the export, the profile job, or the insert path in the product.

Two items were called out so they would not get implemented under the guise of "the obvious version":

- The Format X schema is undecided. Comparing the five forms and recommending a phase order is the work. Picking the custom format's fields and coding them is not.
- The interactive-output approach needs a prototype spike. Describing element JSON in a doc is not evidence that a freedraw payload from a model becomes a stroke the pen can edit. The spike is the evidence. It comes after this plan is accepted, and it is still a spike, not the feature.

Privacy, sample count, and opt-in stay open inside the design. They are not deferred as afterthoughts. A style feature that extracted every notebook in the background, with no delete, would be a different product from the one discussed, and the plan is written so that version is visible as a refusal.

This matches the earlier plan-only line: the 7 December documents were for review before `@excalidraw/excalidraw` is added. The 8 December additions are further planning on top of that. They assume the scenes and the canvas from the first plan, and they do not pull implementation forward.

## Use Cursor for planning

Akash's instruction on the call was to do this planning in Cursor. The voice call is the source. The record of it, and the updates to the plan, live in the repository as markdown, on a branch, in a pull request he can read and merge. The call itself is not the spec. Cursor is where the spec is written down, cross-linked, and reviewed.

That is why this transcript exists next to the plan rather than as a chat log left in the call. The plan's new sections ([Format X](stylus-drawing-feature-plan.md#format-x) and [Style learning and interactive output](stylus-drawing-feature-plan.md#style-learning-and-interactive-output)) are the engineering form of the call. This file is the call. The 7 December notes stay the record of the editor choice and the four surfaces. Later work should be able to open any of the three and see which day a decision came from.

## Where this sits with the earlier notes

[stylus-drawing-conversation-notes.md](stylus-drawing-conversation-notes.md) still holds the decisions this call relied on and did not reopen:

- The engine is the Excalidraw npm component, MIT, configured per surface, not forked.
- Notes, a draw tab, and a diagram tab, plus annotation of PDF, images, and slides, with Word left out.
- Typed text and ink share one scene, in the manner of Apple Notes, and someone without a stylus never sees stylus-specific UI.
- Freehand writing inside a diagram shape is still an open custom layer.
- One Excalidraw scene per page, in Ensemble's own storage, with a page list.

Format X reads those scenes. Style learning reads them only after an opt-in, and writes new elements back into them. Annotation targets in the custom format are the same "ink over a picture of the page" model from 7 December: the export can name the file and the page, and it still does not edit the PDF. Interactive output has to respect the text-and-ink rule from the first notes. An agent-drawn circle around a typed sentence is a freedraw element in the same scene, not a second layer.

The plan file is the place those threads are specified for implementation later: paths in `apps/node-web`, storage in hub-api, validation in the tested helpers, and the open-question entries for the undecided schema and the spike.

## Decision log

| # | From the 8 December call | Where it is carried |
| --- | --- | --- |
| 1 | Format X is a multi-format export for agents: flat image, stitched long image, PDF, raw scene JSON, or a custom structured format. Context and a query are attached. The agent answers or transforms | This note, Format X. Plan, [Format X](stylus-drawing-feature-plan.md#format-x) |
| 2 | The custom format's schema stays undecided. A phased recommendation can ship image-plus-text for questions and scene JSON for transforms without freezing that schema | This note, Format X. Plan, open question [Format X schema](stylus-drawing-feature-plan.md#format-x-schema) |
| 3 | Style learning studies handwriting and diagramming habits and generates in that style | This note, Style learning. Plan, [Style learning and interactive output](stylus-drawing-feature-plan.md#style-learning-and-interactive-output) |
| 4 | Output is live Excalidraw elements the person can erase, move, resize, and draw over. The agent emits element JSON, including freedraw points for handwriting. Pixels are a rejected output | This note, Style learning. Plan, the same section |
| 5 | Design and plan first. Interactive output needs a prototype spike before it is a milestone. Privacy, sample count, and opt-in / deletion stay open | This note, Design and plan. Plan, [Interactive output spike](stylus-drawing-feature-plan.md#interactive-output-spike) and the style section's open questions |
| 6 | Do the planning in Cursor: write it into the repo, in the plan and in this transcript, and review it as a pull request | This note, Use Cursor for planning |
