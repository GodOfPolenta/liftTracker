# Checks

What is checked on a change, by whom and how many times. The rules themselves stay where they are, above all in
[`design.md`](design.md): this page says how each is kept, so that nobody has to ask for it again.

## Before building

Four questions, answered before the first line of code; when an answer is no, say so and propose the simpler way:

1. Is it worth it: who will use it, and how often?
2. Is there a simpler way: something already there, a better default instead of a setting, nothing at all?
3. Is it the same on phone, PC, Android, iPhone and watches, or is there a reason for the difference?
4. Does it work without sensors, without a server and without a network?

## Checked by themselves

In CI on every pull request that touches them. Nobody repeats them by hand.

| What | Where |
| --- | --- |
| The phone's back and the tabs, with the real back of a browser: a tab is found where it was left, back never changes tab, a box over the page closes alone | `web/walk/moving.test.ts`; the rules alone in `web/src/lib/tabs.test.ts` |
| Every page, on a phone in both languages and on a PC: it opens without errors, never scrolls sideways, what can be tapped is 44 high and has a name, no red words alone | `web/walk/pages.test.ts` |
| Every page is in that list | `web/walk/pages.test.ts`, from `App.tsx` |
| In the source of the web app: no box of the browser, one look for buttons that delete, pages opened only with `navigate` and `openTab`, no words outside `messages.ts`, no loose colours, "scheda" in Italian, no exclamation marks | `web/src/conventions.test.ts` |
| Web, Android, iPhone and watches: colours of the table in `design.md`, their contrast, every text in both languages, the same words | `web/src/apps.test.ts` |
| Every setting is in the list and in the search | `web/src/lib/settings.test.ts` |
| Secrets, Markdown, workflows | `ci.yml` |

A new page goes in `pages()` of `web/walk/browser.ts`; a test fails until it is there. A new way of moving, such as a box over the page or a
shortcut to something in progress, gets its own case in `moving.test.ts`. How to run them: [`web/README.md`](../web/README.md), "Walk through the app".

What they do not see: native screens and watches on a real device, and whether a page is clear or pleasant.

## Read by somebody else

A machine cannot say if a page is clear. Before the maintainer is shown a screen, or the pull request is merged, it is read by agents who did
not make it. They get the pictures or the texts, not the reasons of who made them.

| Change | Who reads |
| --- | --- |
| New page, or a page arranged differently | `screen-reviewer` twice, at the same time: once for use, once for look |
| One element, made as others already are | `screen-reviewer` once |
| New explanation, warning, question or a page of texts | `text-reader` three times, at the same time: new to the gym, trains, careful with their data |
| One or two labels | `text-reader` once |
| Nothing that is seen or read | Nobody |

The pictures come from `npm run screens -- /history` in `web/`, for Android and iPhone from the tests and scripts in their folders. Exercise
animations have their own procedure, in the `exercise-animations` repository. The golden rules are read by `rules-checker`, once per pull request.

## Once is enough

- Reviewers read the finished change, not every step of it.
- After the corrections, whoever made them looks at the new pictures. The reviewers read again only when a correction changed the arrangement of
  the page or the meaning of a text, and then only that part.
- A remark that is not followed gets its reason in the pull request, and is not asked again.
- While correcting, run only the tests that failed. A test that passed is not run again when nothing it reads has changed.
- What a test already sees is not asked to a reviewer.

## When a remark comes back

A remark made by the maintainer that holds for more than one page is written down in the same pull request that answers it: as a test when a
machine can see it, else as a line of `design.md`, or of a reviewer in `.claude/agents/` when it is about how to look. A test replaces the line for the
reviewer. A check that has not found anything useful for a long time is taken away.
