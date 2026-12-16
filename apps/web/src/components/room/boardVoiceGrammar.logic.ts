/** A card as speech can name it. */
export interface VoiceCard {
  readonly ref: string;
  readonly label: string;
}

export interface VoiceGrammarContext {
  readonly cards: ReadonlyArray<VoiceCard>;
  /** Slides are on screen, so a bare "next" turns the slide. */
  readonly presenting: boolean;
}

/**
 * What a spoken phrase does at once, with no model. "This", "these" and "that" are not resolved
 * here: a command that acts on them says so with `pointed`, and whoever runs it picks the
 * selection, or else the card under the pointer.
 */
export type VoiceCommand =
  | { readonly type: "zoom"; readonly factor: number }
  | { readonly type: "fit" }
  | { readonly type: "zoom-to"; readonly ref: string }
  | { readonly type: "zoom-selection" }
  | { readonly type: "pan"; readonly dx: number; readonly dy: number }
  | { readonly type: "select-all" }
  | { readonly type: "clear-selection" }
  | { readonly type: "undo" }
  | { readonly type: "redo" }
  | { readonly type: "undo-agent" }
  | { readonly type: "step"; readonly direction: 1 | -1 }
  | { readonly type: "add"; readonly kind: "note" | "task"; readonly text: string }
  | { readonly type: "section"; readonly name: string }
  | { readonly type: "connect" }
  | { readonly type: "group" }
  | { readonly type: "tidy" }
  | { readonly type: "duplicate" }
  | { readonly type: "delete" }
  | { readonly type: "move"; readonly dx: number; readonly dy: number }
  | { readonly type: "present" }
  | { readonly type: "slide"; readonly direction: 1 | -1 }
  | { readonly type: "stop" }
  | { readonly type: "ask-agent"; readonly text: string };

/** Commands that only move the view or the selection: safe to run before a sentence settles. */
const VIEW_ONLY: ReadonlySet<VoiceCommand["type"]> = new Set([
  "zoom",
  "fit",
  "zoom-to",
  "zoom-selection",
  "pan",
  "select-all",
  "clear-selection",
  "step",
  "slide",
  "stop",
]);

export const voiceCommandIsViewOnly = (command: VoiceCommand): boolean =>
  VIEW_ONLY.has(command.type);

const LEAD =
  /^(?:(?:please|hey|ok|okay|so|um+|uh+|er+|now|right|well|and|then|just|let's|lets|can you|could you|would you|will you|can we|could we|i want to|i want you to|i'd like to|i'd like you to|i would like to|go ahead and|tinkjam)\b[\s,]*)+/i;
const TAIL = /[\s,]*\b(?:please|thanks|thank you|for me|now|right now)\b[\s.!?,]*$/i;

function stripped(text: string, tail: boolean): string {
  let plain = text.trim().replace(/\s+/g, " ");
  for (let pass = 0; pass < 3; pass += 1) {
    const led = plain.replace(LEAD, "");
    const next = (tail ? led.replace(TAIL, "") : led).replace(/[\s.!?,;:]+$/, "").trim();
    if (next === plain) break;
    plain = next;
  }
  return plain;
}

/** The words without the politeness round them and the punctuation speech-to-text ends them with. */
const voicePlainWords = (text: string): string => stripped(text, true);
// Words to write down keep how they end: "say thank you" is not politeness.
const voiceLedWords = (text: string): string => stripped(text, false);

const nameKey = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:the|a|an|my|our) /, "");

function editDistance(left: string, right: string): number {
  let previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let row = 1; row <= left.length; row += 1) {
    const current = [row];
    for (let column = 1; column <= right.length; column += 1) {
      current[column] = Math.min(
        (previous[column] ?? 0) + 1,
        (current[column - 1] ?? 0) + 1,
        (previous[column - 1] ?? 0) + (left[row - 1] === right[column - 1] ? 0 : 1),
      );
    }
    previous = current;
  }
  return previous[right.length] ?? 0;
}

/** How alike two names are, 0 to 1, forgiving a letter or two that speech got wrong. */
function alike(spoken: string, label: string): number {
  if (spoken === label) return 1;
  const longest = Math.max(spoken.length, label.length);
  return longest === 0 ? 0 : 1 - editDistance(spoken, label) / longest;
}

const NAME_MATCH = 0.78;

/**
 * The card a spoken name means: its label said whole, or its first words, or near enough either
 * that a small speech error does not lose it. Null when nothing is close, or two cards are as close.
 */
export function voiceCardNamed(spoken: string, cards: ReadonlyArray<VoiceCard>): string | null {
  const wanted = nameKey(spoken);
  if (wanted === "") return null;
  const count = wanted.split(" ").length;
  let best: { readonly ref: string; readonly score: number } | null = null;
  let tied = false;
  for (const card of cards) {
    const label = nameKey(card.label);
    if (label === "") continue;
    const words = label.split(" ");
    const starts = words.slice(0, count).join(" ");
    const whole = alike(wanted, label);
    // A long label is named by how it starts; a little less sure than the whole of it.
    const start = words.length > count ? alike(wanted, starts) * 0.95 : 0;
    const within = words.length > count && ` ${label} `.includes(` ${wanted} `) ? 0.85 : 0;
    const score = Math.max(whole, start, within);
    if (score < NAME_MATCH) continue;
    if (best === null || score > best.score) {
      best = { ref: card.ref, score };
      tied = false;
    } else if (score === best.score) tied = true;
  }
  return best === null || tied ? null : best.ref;
}

const THESE = "(?:this|these|those|them|that|it|the selection|the selected(?: (?:cards?|notes?))?)";
const SIZES: Readonly<Record<string, number>> = {
  "a bit": 12,
  "a little": 12,
  "a little bit": 12,
  slightly: 12,
  more: 48,
  "a lot": 192,
  far: 192,
};
const MOVE_STEP = 48;
const PAN_STEP = 320;
const DIRECTIONS: Readonly<Record<string, readonly [number, number]>> = {
  left: [-1, 0],
  right: [1, 0],
  up: [0, -1],
  down: [0, 1],
};

// A second thing to do after the first: the model's, which can do both in order.
const SECOND_ASK =
  /\b(?:and|then|,)\s+(?:then\s+)?(?:put|move|make|add|connect|link|group|delete|remove|give|assign|turn|zoom|select|tidy|create|colou?r|mark|set|change|show|summari[sz]e|draw|rename|call)\b/i;
// Words that ask for thought, not for the words themselves to be written down.
const TASK_LIKE =
  /^(?:summari[sz]ing|listing|explaining|describing|comparing|with (?:a |the |some |my |our |all )?(?:summary|list|key|main|ideas|points|pros|next steps|action)|for each|for every|per |each |every |of (?:this|these|that|the|each|every)\b)|\b(?:each|every) (?:card|note|task|section|slide|one|person)\b/i;

const ADD =
  /^(?:(?:add|make|create|write|put|start|take|jot)(?: me)?(?: down)? (?:a |an |another |one )?(?:new )?|new )(?:sticky[ -]?)?(note|task|sticky|to-?do)\b[\s:,.–—-]*(?:(?:that |which )?(?:says?|saying|about|called|titled|named|with the text|to)\b\s*[:,]?\s*)?(.*)$/i;
const ADD_SHORT = /^(note|task|to-?do)\s*[:,]\s*(.+)$/i;
const SECTION =
  /^(?:(?:add|make|create|start)(?: me)? (?:a |another )?(?:new )?|new )section\b[\s:,.–—-]*(?:(?:called|named|titled|for|about)\b\s*[:,]?\s*)?(.*)$/i;
// A section asked for with cards in it: the model's, which makes both.
const SECTION_FILLED =
  /\b(?:with|containing|holding|and)\b.*\b(?:notes?|tasks?|cards?|stick(?:y|ies))\b|:/i;
const ASK = /^(?:ask|tell) (?:my |the )?(?:big |main )?agent\b\s*[:,-]?\s*(?:to |that )?(.+)$/i;

/** A note or task being dictated: its kind and the words so far, or null when it is something else. */
export function voiceDictation(
  text: string,
): { readonly kind: "note" | "task"; readonly text: string } | null {
  const plain = voiceLedWords(text);
  const match = ADD.exec(plain) ?? ADD_SHORT.exec(plain);
  if (match === null) return null;
  const words = (match[2] ?? "").trim();
  if (SECOND_ASK.test(words) || TASK_LIKE.test(words)) return null;
  const kind = /^note$|^sticky$/i.test(match[1] ?? "") ? "note" : "task";
  return { kind, text: sentence(words) };
}

const sentence = (words: string) =>
  words === "" ? "" : `${words.charAt(0).toUpperCase()}${words.slice(1)}`;

type Rule = readonly [
  RegExp,
  (match: RegExpExecArray, context: VoiceGrammarContext) => VoiceCommand | null,
];

const direction = (word: string | undefined) => DIRECTIONS[(word ?? "").toLowerCase()] ?? [0, 0];
const amount = (word: string | undefined, step: number) =>
  word === undefined ? step : (SIZES[word.toLowerCase()] ?? step);

const RULES: ReadonlyArray<Rule> = [
  [
    /^(?:stop|cancel|halt|abort|never ?mind|stop (?:that|it|everything|all|there)|cancel (?:that|it)|wait,? stop|stop,? stop)$/i,
    () => ({ type: "stop" }),
  ],
  [
    /^undo (?:what |everything |the (?:last )?(?:thing|things|change|changes) )?(?:my|the) agent (?:just )?(?:did|made|added|changed)$/i,
    () => ({ type: "undo-agent" }),
  ],
  [
    /^undo (?:my|the) agent(?:'s|s)?(?: (?:last|latest))?(?: (?:work|change|changes|turn))?$/i,
    () => ({ type: "undo-agent" }),
  ],
  [/^(?:undo|undo (?:that|it|this)|take (?:that|it) back|scrap that)$/i, () => ({ type: "undo" })],
  [
    /^(?:redo|redo (?:that|it|this)|do (?:that|it) again|put (?:that|it) back)$/i,
    () => ({ type: "redo" }),
  ],
  [
    /^zoom (in|out)(?: (a bit|a little|a little bit|slightly|more|a lot))?$/i,
    (match) => {
      const size = (match[2] ?? "").toLowerCase();
      const by = size === "a lot" ? 2 : size === "" || size === "more" ? 1.5 : 1.2;
      return { type: "zoom", factor: (match[1] ?? "").toLowerCase() === "in" ? by : 1 / by };
    },
  ],
  [
    /^(?:fit|show(?: me)?|see|zoom (?:out )?to (?:fit|see|show)) (?:everything|all|it all|all of it|the (?:whole |entire )?board|the whole thing|all (?:the )?(?:cards|notes))$/i,
    () => ({ type: "fit" }),
  ],
  [
    /^(?:zoom to fit|fit(?: to)? (?:the )?(?:screen|view|window)|fit(?: the)? board|zoom (?:all the way out|out all the way)|show the whole board|whole board)$/i,
    () => ({ type: "fit" }),
  ],
  [
    new RegExp(`^(?:zoom (?:in )?(?:to|on|into)|focus on|show(?: me)?) ${THESE}$`, "i"),
    () => ({ type: "zoom-selection" }),
  ],
  [
    /^(?:pan|scroll|go|move the (?:board|view)) (left|right|up|down)(?: (a bit|a little|more|a lot))?$/i,
    (match) => {
      const [x, y] = direction(match[1]);
      const by = match[2] === undefined ? PAN_STEP : amount(match[2], PAN_STEP) * 4;
      return { type: "pan", dx: x * by, dy: y * by };
    },
  ],
  [
    /^select (?:all|everything|all (?:the |of the )?(?:cards|notes)|the whole board)$/i,
    () => ({ type: "select-all" }),
  ],
  [
    /^(?:(?:clear|drop|remove|cancel)(?: the| my)? selection|deselect|unselect|select (?:nothing|none)|(?:deselect|unselect) (?:all|everything|that|this|these|them|it))$/i,
    () => ({ type: "clear-selection" }),
  ],
  [
    /^(next|previous|prev) slide$|^(?:go )?(forward|back|backward|backwards)(?: (?:a|one) slide)?$/i,
    (match, context) => {
      const word = (match[1] ?? match[2] ?? "").toLowerCase();
      // "Go back" outside a presentation is not a slide: the model's to make sense of.
      if (match[1] === undefined && !context.presenting) return null;
      return { type: "slide", direction: word === "next" || word === "forward" ? 1 : -1 };
    },
  ],
  [
    /^(next|previous|prev)(?: (card|note|one|task))?$/i,
    (match, context) => {
      const forward = (match[1] ?? "").toLowerCase() === "next";
      return match[2] === undefined && context.presenting
        ? { type: "slide", direction: forward ? 1 : -1 }
        : { type: "step", direction: forward ? 1 : -1 };
    },
  ],
  [
    new RegExp(
      `^(?:connect|link|join)(?: up)? (?:${THESE}|these two|those two|the two)(?: (?:two|cards|notes))?(?: together| up)?$|^draw a line between (?:these|those|them)(?: two)?$`,
      "i",
    ),
    () => ({ type: "connect" }),
  ],
  [
    new RegExp(
      `^group ${THESE}(?: together)?(?: in(?:to)? a (?:new )?section)?$|^put ${THESE} in(?:to)? a (?:new )?section$|^(?:make|add|create) a (?:new )?section (?:for|around|from|with|out of) ${THESE}$`,
      "i",
    ),
    () => ({ type: "group" }),
  ],
  [
    new RegExp(
      `^(?:tidy|clean|neaten|straighten|arrange|organi[sz]e|sort out)(?: up)?(?: ${THESE})?(?: up)?$|^line (?:${THESE} )?up$`,
      "i",
    ),
    () => ({ type: "tidy" }),
  ],
  [
    new RegExp(
      `^(?:duplicate|copy|clone)(?: ${THESE})?$|^make (?:a|another) copy(?: of ${THESE})?$`,
      "i",
    ),
    () => ({ type: "duplicate" }),
  ],
  [
    new RegExp(`^(?:delete|remove|erase|get rid of|bin|trash)(?: ${THESE})?$`, "i"),
    () => ({ type: "delete" }),
  ],
  [
    new RegExp(
      `^(?:move|nudge|shift|push)(?: ${THESE})? (?:(?:to|towards) the )?(left|right|up|down)(?: (a bit|a little|a little bit|slightly|more|a lot|far))?$`,
      "i",
    ),
    (match) => {
      const [x, y] = direction(match[1]);
      const by = amount(match[2], MOVE_STEP);
      return { type: "move", dx: x * by, dy: y * by };
    },
  ],
  [
    /^(?:present|start presenting|present (?:this|these|it|the slides|the deck|my slides|my deck)|start (?:the |my )?(?:presentation|slides|slideshow|slide show|deck)|play (?:the |my )?(?:slides|deck|presentation))$/i,
    () => ({ type: "present" }),
  ],
];

/**
 * What a phrase does at once, or null for the model. Anything with two asks in it, or that asks
 * for thought rather than for its own words to be put down, is the model's.
 */
export function voiceCommand(text: string, context: VoiceGrammarContext): VoiceCommand | null {
  const plain = voicePlainWords(text);
  if (plain === "") return null;
  const led = voiceLedWords(text);
  const ask = ASK.exec(led);
  if (ask !== null) {
    const words = (ask[1] ?? "").trim();
    return words === "" ? null : { type: "ask-agent", text: sentence(words) };
  }
  const dictated = voiceDictation(text);
  if (dictated !== null) return { type: "add", ...dictated };
  if (ADD.test(led) || ADD_SHORT.test(led)) return null;
  for (const [pattern, make] of RULES) {
    const match = pattern.exec(plain);
    if (match !== null) return make(match, context);
  }
  const section = SECTION.exec(led);
  if (section !== null) {
    const name = (section[1] ?? "").trim();
    return SECOND_ASK.test(name) || TASK_LIKE.test(name) || SECTION_FILLED.test(name)
      ? null
      : { type: "section", name: sentence(name) };
  }
  const shown =
    /^(?:zoom (?:in )?(?:to|on|into)|go to|jump to|take me to|focus on|find|show(?: me)?|where is|where's) (.+?)$/i.exec(
      plain,
    );
  if (shown !== null) {
    const named = (shown[1] ?? "").replace(/ (?:card|note|section|task|page|slide|deck)$/i, "");
    const ref =
      voiceCardNamed(named, context.cards) ?? voiceCardNamed(shown[1] ?? "", context.cards);
    return ref === null ? null : { type: "zoom-to", ref };
  }
  return null;
}
