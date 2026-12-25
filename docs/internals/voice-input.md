# Voice input

Dictation edits a draft. It does not submit an agent turn. Audio is temporary
client input, and only normal message submission sends the resulting text to the
agent. Mobile defaults to on-device transcription. Sending audio off the device
requires an explicit grant naming one environment and, for cloud transcription,
one provider.

[Talking to a board](#talking-to-a-board) is the one place where speech acts
without a second step.

The [shared controller](../../packages/client-runtime/src/voice-input/controller.ts)
owns the operation while the client supplies capture and transcription. Preparation
binds the transcriber and resolved locale for the whole recording. Draft ownership,
text, and revision are captured before recording and checked before insertion, so
a late transcript cannot overwrite a draft that was edited or replaced. A
transcriber may expose a streaming session, in which case audio leaves during
capture and `finish` replaces the file-based `transcribe`.

## Where audio may go

On mobile, on-device transcription needs no audio grant. Environment and cloud
transcription share a recorder and upload only finished recordings. The client
keeps the grant in device-bound secure storage, outside preference backups, and
rechecks it after native decoding and before upload.

The [web grant](../../apps/web/src/speech/voiceConsent.ts) lives outside the preferences snapshot so another
window saving unrelated settings cannot resurrect a revoked grant. Each new choice
gets a distinct grant, even if the destination was previously selected. The
[web hook](../../apps/web/src/speech/useEnvironmentSpeechInput.ts) binds the
controller to that grant and the selected environment's connection. It requires
`voiceTranscription` to use the environment's model or `cloudVoiceTranscription`
to forward audio to the selected provider. Changing the grant or losing the
connection, permission, or required capability discards both the active recording
and any recording retained for retry. It never chooses a fallback destination.
The settings page's transcription test uses the same hook. The microphone loopback
test captures separately for local playback and sends nothing. The transport
refuses redirects so credentials and audio cannot follow one to another host.

Transcript cleanup requires its own grant, off by default.
It sends text, never audio, to the text generation model of the draft's
own environment, because that is where its credentials live.

A cloud destination binds both the forwarding environment and the named provider.
It uses a separate, batch-only endpoint: changing a server key cannot upgrade
an environment-local grant, and a cloud recording never uses the streaming
socket or falls back to another provider or the environment's native model.

OpenRouter routes to many upstreams, so its grant also names the exact model and
the model travels with every upload as a query parameter. The server accepts only
ids present in OpenRouter's public ZDR-eligible transcription catalog,
which it caches for ten minutes after a successful read;
router aliases such as `openrouter/auto` or `:nitro` fail schema validation before
that. Requests set `provider.zdr` and carry no `models` fallback list. OpenRouter
applies the account's safety-retention policy when choosing an endpoint. The catalog
holds no credential or consent state, which is why it may be cached while key
presence is read fresh on every request.

## Server side

The [speech service](../../apps/server/src/speech/SpeechService.ts) runs
transcribe-cpp in a child process so a hung native call can be killed without
taking the server down; see [native.ts](../../apps/server/src/speech/native.ts)
for the packaging constraints (Node SEA, Electron ASAR). One native request runs
at a time. Batch uploads carry their options in the body framing defined in
[shared/speech.ts](../../packages/shared/src/speech.ts); streaming sends them in
the socket's first command. Model files and the selected model, hardware
placement, and unload timeout are environment state in server settings.

The Silero silence detector is optional. If its download fails, recordings use
raw audio during the retry cooldown so a detector outage cannot block dictation.
Explicitly installing a speech model also retries the detector without waiting.

## Talking to a board

Chosen by the maintainer on 16 Dec 2026: on a board, a person's own tap on the
microphone is their Send for what they say until they tap again. This does not
loosen the Send rule in `AGENTS.md`; it is that rule's own terms, held narrowly:

- Only the microphone of that person's own browser, on the page they tapped.
  Never call audio, Scribe audio, tab audio, or words another person said or wrote.
- Only that person's own agent: the small model on their own computer, or their
  own agent box. Board text other people wrote travels as background, never as
  instructions.
- The audio grant is dictation's, unchanged: the sound goes to the one computer
  they chose and nowhere else. The browser's own speech recognition sends sound to
  the browser's maker, so it is only ever started by the person choosing it, after
  a sentence that says so.
- The microphone goes off when the board leaves the screen, so nothing is heard
  that the person cannot see acted on.

The [capture](../../apps/web/src/components/room/boardVoiceSpeech.ts) keeps one
microphone open and hands the five-minute recording on the computer over to a new
one at a pause. The [clause detector](../../apps/web/src/components/room/boardVoiceClauses.logic.ts)
decides when what was said is ready to act on. Both rest on how the recogniser
behaves, which is not what its interface suggests:

- **The default model reads speech a second at a time.** Parakeet Unified's stock
  window is about 1 s of audio plus 1 s of lookahead, so words reach the page about
  2 s late and several at once. That suits dictation, where only the final text
  matters. A live stream sets `speechLowLatency`, which asks for the model's
  160 ms window with 320 ms of lookahead: words about 0.6 s behind the voice, at
  about six times the decoding work. A graphics card takes that easily. A processor
  alone cannot keep up, so it gets the 560 ms window instead. Only the board sets
  it. Models that refuse the window fall back to their own cadence without an error.
- **Nothing is tentative, and full stops come late.** This model commits every word
  as it shows it, and ends a sentence with a full stop only once the next sentence
  has begun, or never. A clause therefore ends on a pause, and the pause is counted
  from the voice (the microphone's level) and not from the words, which arrive
  late. Counting from the words is what cut "summarise this section / in one note"
  in two.
- **The last word is the latest.** It can arrive 0.8 s after the voice stops and
  0.4 s after the word before it. So the words must also have stood still for
  longer than one of the recogniser's steps, which the detector times as it goes.
  Running a command the moment it matches is not safe: "Next" ran, and "slide" went
  to the agent as a request of its own. With this model nothing acts sooner than
  about 0.9 s after the voice stops.
- **A comma is 400 ms of silence.** In natural speech the gap at a comma or colon is
  about 0.4 to 0.5 s, so a pause shorter than that cannot end a clause. It is
  700 ms. The meter also decays for some 0.4 s after a sound stops; that fall is
  not counted as voice.
- **Silence filtering must outlast the model's window.** With filtering on, audio
  stops reaching the model 1.65 s after the voice does. The stock window needs
  about 2 s of audio after a word, so the last word of a sentence waits for the
  next one. Dictation never notices, because finishing flushes it. A live stream
  never finishes, which is the second reason it needs the short window.

What the grammar and the small model do not take goes to the person's own agent
box, and there the unit is a request, not a clause:

- **One request per stretch of talk.** Clauses for the box are joined in the
  browser and sent as one prompt once the voice has been quiet for 2 s, with no
  words still to settle and no clause still with the small model. That is the
  0.7 s that ends a clause plus room for a breath between two sentences of one
  thought. A typed sentence goes at once. Stop, Esc and switching the microphone
  off drop what is gathered: nothing is sent that the pause or Enter did not send.
- **A box at work takes nothing more.** A second prompt to a running box is a new
  run queued behind it; nothing can be added to the run in flight. So what is said
  meanwhile is held in the browser and sent as one request when that run ends,
  never as a queue of runs.
- **The run's end is read, not timed.** The session watches the box's live
  progress and the end its computer recorded, and takes what the run changed from
  the board's own record of agent work, which is also what Undo takes back. A
  computer that reports neither is let go of after 20 s with a line that says only
  that the request was sent.
- **The view is the person's.** A request from voice does not bring the box into
  view, as asking from the box does. The agent's own cursor on the board shows
  where its work lands, and the strip offers to show it.

The first transcription after a model loads on a GPU can stall for several seconds
while the driver compiles; it happens once per machine and driver.

## Cancellation and resource ownership

Cancellation invalidates a result immediately, but resources stay owned until the
underlying work settles. Apple's native transcription call cannot be interrupted
once started. Releasing the session or deleting its recording when the abort signal
fires would race that work. The [transcription contract](../../packages/client-runtime/src/voice-input/transcription.ts)
therefore requires implementations to settle only after their work has stopped;
the [Apple binding](../../apps/mobile/src/native/voiceTranscription.ios.ts) checks
cancellation between native calls and discards late results. On the server,
interrupting a batch request kills the worker process instead; the next request
reloads the model.
