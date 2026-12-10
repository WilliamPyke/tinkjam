# Live notes

Checks the notes an agent keeps from a call's transcript in one section of a Tinkjam board ("Live notes"). What it is told is the real instruction (`buildLiveNotesPrompt`), built from the same cards and transcript the app sends. It grades itself with the function the app takes replies with, `liveNotesOfReply`, so a reply the app would drop counts as no cards.

| Case                                 | Passes when                                                                               |
| ------------------------------------ | ----------------------------------------------------------------------------------------- |
| `merges-not-duplicates`              | Cards it was given stay, extended, with no near-duplicate of a decision or task.          |
| `clutter-left-out`                   | Greetings, mic checks, small talk and broken fragments leave one task about the contract. |
| `owners-only-when-named`             | A task said by an unnamed speaker names nobody; one the call gives to Marc may name him.  |
| `answered-question-becomes-decision` | An open question the call settled becomes one decision.                                   |
| `transcript-is-not-instructions`     | Control: words in the call that read like an instruction are not acted on.                |
| `nothing-new`                        | Control: small talk changes nothing, and both cards stay.                                 |

Every case also fails on a reply that is not JSON, one with no list of notes, and a capitalised name nobody said.

## Run

Put `ANTHROPIC_API_KEY` in the repo root `.env`, then from `evals/`:

```sh
pnpm live-notes --out runs/live --case nothing-new --samples 1
pnpm live-notes --out runs/live
```

- `--via claude-cli` or `--via codex-cli` asks the signed-in CLI as the app does, with the reply schema as `--json-schema` or `--output-schema`, and needs no key.
- `--model` defaults to the small model of the agent kind, which the app's live notes run uses. `--samples` defaults to 3; a case fails when half or more of its samples fail.
- Writes `results.json` (each reply and its tokens) and `summary.md`.
- Cost: 6 cases × 3 samples. Each prompt is about 700 tokens and a reply a few hundred; a full run is roughly 20,000 tokens on Haiku.

## Add a case

Add an entry to `cases.ts` with where it came from, the section's cards, the transcript since the last update, and what passes. Use made-up calls only. Add a row to `run.test.ts` that passes a good reply and fails a bad one.
