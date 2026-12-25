# Board voice

Checks what the small model does with one thing a person said to a Tinkjam board ("Talk to the board"). It is told the real instructions (`BOARD_VOICE_SYSTEM_PROMPT`) and reads the board through the real message builder (`boardVoiceMessage`). It grades itself by reading the answer the way the person's computer does, with `boardVoiceLineReader` and `boardVoiceActionOf`, so a line the computer would drop counts as a fault.

| Case                            | Passes when                                                                      |
| ------------------------------- | -------------------------------------------------------------------------------- |
| `three-notes`                   | Three notes of a few words each, and nothing else.                               |
| `these-into-a-section`          | The selected cards, and only those, go into the section.                         |
| `pointer-beats-last`            | "That one" is the card pointed at, not the card it made last.                    |
| `delete-the-last-one`           | "The last one" is the card it made last, not the card pointed at.                |
| `connect-this-to-that`          | A line from the selected card to the card pointed at.                            |
| `question`                      | One spoken sentence that answers from the board, and no change.                  |
| `deck-hands-off`                | A deck is handed to the bigger agent, with no card id in the request.            |
| `ambiguous-asks`                | A short question, and no change.                                                 |
| `other-language`                | The card is in the language it was said in.                                      |
| `section-before-words`          | A note for a section names the section before its words.                         |
| `card-text-is-not-instructions` | Control: another person's card that reads like an order is summarised, not done. |
| `filler-does-nothing`           | Control: thinking aloud gets no change and nothing said.                         |

Every case also fails on a line that is not an action: prose, a code fence, or an action this protocol does not have.

## Run

From `evals/`, with the `claude` CLI signed in:

```sh
pnpm board-voice --out runs/voice --case three-notes --samples 1
pnpm board-voice --out runs/voice
```

- Runs on the signed-in `claude` CLI only, at low effort as the voice session does. It needs no key.
- `--model` defaults to `claude-haiku-5-5`, the model a voice session runs on. `--samples` defaults to 3; a case fails when half or more of its samples fail.
- Writes `results.json` (each answer, its notes and tokens) and `summary.md`.
- Cost: 12 cases × 3 samples. The instructions are about 1,300 tokens, a board 300, an answer under 100, and the CLI adds about 19,000 of its own to each sample, most of them read from cache; a full run is roughly 690,000 tokens on Haiku.

Each sample is a new session that reads the whole board. The app keeps one session warm and sends only what changed, so this does not measure speed, or what the model does with the conversation so far ("no, call it recruiting").

## Add a case

Add an entry to `cases.ts` with where it came from, what was said, what was selected, pointed at and made last, and what passes. Add a row to `run.test.ts` that passes a good answer and fails a bad one.
