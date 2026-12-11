# Slide writing

Checks that an agent writes Tinkjam slides the way the board reads them: what it is told is the real instruction (`roomArtifactInstruction` with `ROOM_SLIDE_FORMAT`), built from the same record an ask from the board or the slide editor makes. It grades itself with the functions the board takes replies with: `roomReplySlides` and `roomReplySlidesPosted` for the slides and the partial form, and the editor's and Present's own readers (`slideCuesOf`, `slideSectionCuesOf`, the interactive pieces' kit) for motion and pieces.

| Case                   | Passes when                                                                                                 |
| ---------------------- | ----------------------------------------------------------------------------------------------------------- |
| `new-deck`             | A 6-slide deck from an empty artifact comes back as 6 slide pages.                                          |
| `tighten-one`          | One slide comes back with fewer words, its named parts kept.                                                |
| `build-and-transition` | Three items get builds that play, and the slide a fade transition.                                          |
| `connect-tiles`        | Two tiles become Connect pieces with their own ids.                                                         |
| `video-and-count`      | A box gets a click action that plays the slide's video, and its count is set to run again.                  |
| `partial-twelve`       | Asked to change slide 3 of 12, the reply touches slide 3 alone, adds nothing and does not reprint the deck. |

Every case also fails on a page over 15,000 characters and on any build, emphasis, exit, transition or piece the editor would not play.

## Run

Put `ANTHROPIC_API_KEY` in the repo root `.env`, then from `evals/`:

```sh
pnpm slide-writing --out runs/slides --case partial-twelve --samples 1
pnpm slide-writing --out runs/slides
```

- `--via claude-cli` or `--via codex-cli` asks the signed-in CLI, with every tool off, and needs no key. The CLI adds its own harness prompt, which the API run does not have. With `codex-cli`, `--model` defaults to `gpt-6-luna`.
- `--model` defaults to `claude-haiku-5-5`, the cheapest. `--samples` defaults to 2; a case fails when half or more of its samples fail.
- Writes `results.json` (each reply, its notes and tokens) and `summary.md`.
- Cost: 6 cases × 2 samples. Each prompt is 9,000 to 44,000 characters (about 2,500 to 11,000 tokens), and a reply up to a few thousand tokens; a full run is roughly 100,000 tokens on Haiku.

## Add a case

Add an entry to `cases.ts` with where it came from, the person's message, the record of what it is about, and what passes. Grade with the board's own functions in `grade.ts`, and add a row to `run.test.ts` that passes a good reply and fails a bad one.
