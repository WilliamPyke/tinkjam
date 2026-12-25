import {
  SCRIBE_MEETINGS_MAX,
  SCRIBE_NOTE_MAX_CHARS,
  ScribeMeetingId,
  type ScribeMeeting,
  type ScribeMeetingReadResult,
  type ScribeMeetingsListResult,
  type ScribeRecordInput,
  type ScribeRecordResult,
  type ScribeSession,
  ScribeSharedNoteId,
  type ScribeSharedNote,
  type ScribeSharedNoteReadResult,
} from "@t3tools/contracts";
import { expandHomePath } from "@t3tools/provider-core/server/pathExpansion";
import * as HostProcess from "@t3tools/shared/HostProcess";
import {
  type ScribeFileHead,
  readScribeFileHead,
  scribeSharedText,
} from "@t3tools/shared/scribeNote";
import * as Clock from "effect/Clock";
import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Path from "effect/Path";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";

import * as ServerSettings from "../serverSettings.ts";
import { bootedAtMillis, isProcessAlive } from "../serverRuntimeState.ts";
import { nodeScribeApp, programOfOpenCommand, type ScribeApp } from "./scribeApp.ts";

/** Points this server at another Scribe folder, for development and tests. */
export const SCRIBE_DIR_ENV = "T3CODE_SCRIBE_DIR";
/** Points this server at another Scribe session file, for development and tests. */
const SCRIBE_SESSION_FILE_ENV = "T3CODE_SCRIBE_SESSION_FILE";

/** How much of a transcript one read gives. A few minutes of talk is a few thousand bytes. */
export const SCRIBE_TRANSCRIPT_PART_BYTES = 60_000;

/**
 * How often Scribe's session file is read while someone listens, besides each time its files
 * change: some disks never say they changed.
 */
export const SCRIBE_SESSION_POLL = Duration.seconds(5);
/** How long Scribe's files are let settle after they change before they are read: a save is several changes. */
export const SCRIBE_WATCH_SETTLE = Duration.millis(300);
/**
 * How long one read of a Scribe file may take. A file a cloud drive keeps only online (OneDrive
 * Files On-Demand) can hang on a download for hours: such a file counts as unreadable.
 */
export const SCRIBE_READ_TIMEOUT = Duration.seconds(2);
// A hung read holds one of the few threads that every file read of this server shares.
const HUNG_READS_MAX = 2;
// How long a session file that cannot be read keeps what it said last: Scribe writes it in a
// moment, so one still unreadable after a few polls was left that way, as by a crash.
const SESSION_UNREAD_KEPT = Duration.seconds(12);
// How far this computer's clock may have been set forward since it started, as at a correction.
const BOOT_CLOCK_SLACK_MS = 5 * 60_000;
/** How long Scribe is given to start or stop recording once asked, as its session file shows. */
export const SCRIBE_COMMAND_WAIT = Duration.seconds(12);
/** How often the session file is read while Scribe is given that time. */
const SCRIBE_COMMAND_POLL = Duration.millis(250);
// Where Windows keeps what opens a `scribe:` link, which Scribe's installer sets to its app.
const SCRIBE_LINK_COMMAND_KEY = "HKCU\\Software\\Classes\\scribe\\shell\\open\\command";
const SCRIBE_APP = "scribe-desktop";

// Frontmatter sits at the top of a file: a transcript is never read past this.
const HEAD_BYTES = 16_384;
const NOTE_MAX_BYTES = 1_000_000;
const SESSION_MAX_BYTES = 65_536;
const CONFIG_MAX_BYTES = 262_144;
// How many folders one listing or lookup opens, newest first.
const SCAN_FOLDERS_MAX = 400;
// The names Scribe keeps for itself at the top of its folder.
const RESERVED = new Set(["assets", "trash"]);
// Written many times a minute while a call records, and nothing a listing or session shows.
const QUIET_FILES = new Set(["transcript.md"]);
const DATED = /^\d{4}-\d{2}-\d{2}(?!\d)/;
const FRONTMATTER = /^---\r?\n[\s\S]*?\r?\n---[ \t]*(?:\r?\n|$)/;
const NEWLINE = 0x0a;

const isMeetingId = Schema.is(ScribeMeetingId);
const isSharedNoteId = Schema.is(ScribeSharedNoteId);

/** The fields of `session.json` read here. Absent and null mean the same; others are ignored. */
const SessionFile = Schema.Struct({
  active: Schema.optional(Schema.NullOr(Schema.Boolean)),
  kind: Schema.optional(Schema.NullOr(Schema.String)),
  mode: Schema.optional(Schema.NullOr(Schema.String)),
  file: Schema.optional(Schema.NullOr(Schema.String)),
  last_file: Schema.optional(Schema.NullOr(Schema.String)),
  last_ended: Schema.optional(Schema.NullOr(Schema.String)),
  pid: Schema.optional(Schema.NullOr(Schema.Number)),
  started: Schema.optional(Schema.NullOr(Schema.String)),
});
const decodeSession = Schema.decodeUnknownOption(Schema.fromJsonString(SessionFile));

/** The session file as it was read: `Unread` when it could not be, or Scribe was partway through it. */
type SessionRead =
  | { readonly _tag: "Unread" }
  | { readonly _tag: "Missing" }
  | { readonly _tag: "TooLarge" }
  | {
      readonly _tag: "Read";
      readonly state: typeof SessionFile.Type;
      /** It says Scribe records, but Scribe quit or crashed since. */
      readonly stale: boolean;
    };

const recordsIn = (read: SessionRead): boolean =>
  read._tag === "Read" && read.state.active === true && !read.stale;

const tomlString = (value: string): string | null => {
  const basic = /^"((?:[^"\\]|\\.)*)"\s*(?:#.*)?$/.exec(value);
  if (basic?.[1] !== undefined) {
    // Only the escapes a path uses. A Windows path is often written with bare backslashes,
    // which TOML does not allow but people do: those stay as they are.
    return basic[1].replace(/\\(["\\])/g, "$1");
  }
  return /^'([^']*)'\s*(?:#.*)?$/.exec(value)?.[1] ?? null;
};

/** `[output] file_dir` of Scribe's config.toml, or null when it sets none this reads. */
const fileDirIn = (toml: string): string | null => {
  let table = "";
  for (const raw of toml.split(/\r?\n/, 5_000)) {
    const line = raw.trim();
    const header = /^\[\s*([^[\]]+?)\s*\]\s*(?:#.*)?$/.exec(line);
    if (header?.[1] !== undefined) {
      table = header[1];
      continue;
    }
    const entry =
      table === "output"
        ? /^file_dir\s*=\s*(.*)$/.exec(line)
        : table === ""
          ? /^output\s*\.\s*file_dir\s*=\s*(.*)$/.exec(line)
          : null;
    if (entry?.[1] !== undefined) return tomlString(entry[1]);
  }
  return null;
};

const startedAt = (meeting: ScribeMeeting): number => {
  const at = Date.parse(meeting.started === "" ? meeting.date : meeting.started);
  return Number.isNaN(at) ? 0 : at;
};

const titleOf = (folder: string): string =>
  folder.replace(DATED, "").replace(/[-_]+/g, " ").trim().slice(0, 300) || "Meeting";

/** A meeting with what an agent on this computer is given of it. */
export interface ScribeMeetingContext {
  readonly meeting: ScribeMeeting;
  /** The enhanced note's markdown. */
  readonly note: string;
  /** The transcript file, for the agent to read itself. */
  readonly transcriptPath: string;
}

/**
 * Some of a call's transcript, read on from where the last read stopped. Offsets are bytes after
 * the frontmatter, which Scribe writes again with more in it when a call ends.
 */
interface ScribeTranscriptPart {
  readonly meeting: ScribeMeeting;
  /** Where this read started: 0 again when Scribe wrote the transcript anew. */
  readonly from: number;
  /** Whole lines said from there. */
  readonly text: string;
  /** Where the next read starts. */
  readonly next: number;
  /** Whether this read reached the end of what Scribe has written so far. */
  readonly atEnd: boolean;
}

/** A call's transcript is there but could not be read now, as when a cloud drive hangs on it. */
export class ScribeTranscriptUnreadable extends Schema.TaggedError<ScribeTranscriptUnreadable>()(
  "ScribeTranscriptUnreadable",
  { meetingId: Schema.String },
) {
  override get message(): string {
    return `Could not read the transcript of call ${this.meetingId}.`;
  }
}

/** Where what follows a file's frontmatter, and any byte order mark, starts in it, in bytes. */
const bodyStartOf = (head: Uint8Array): number => {
  const bom = head[0] === 0xef && head[1] === 0xbb && head[2] === 0xbf ? 3 : 0;
  const frontmatter = FRONTMATTER.exec(new TextDecoder().decode(head.subarray(bom)))?.[0];
  return bom + (frontmatter === undefined ? 0 : new TextEncoder().encode(frontmatter).length);
};

/**
 * The person's meetings in Scribe on this computer, read from the folder Scribe writes and from
 * its session file. Read-only, and confined to that folder: nothing outside it is opened, through
 * a link or a `..`. No Scribe here is an answer, never a failure.
 */
export class ScribeMeetings extends Context.Service<
  ScribeMeetings,
  {
    /** The newest calls, from their frontmatter alone. */
    readonly list: Effect.Effect<ScribeMeetingsListResult>;
    /** One call and its enhanced note. */
    readonly read: (meetingId: string) => Effect.Effect<ScribeMeetingReadResult>;
    /**
     * One shared note that is not a call, for the person's own press to put on a board: never
     * for an agent, as other people wrote in it.
     */
    readonly readShared: (noteId: string) => Effect.Effect<ScribeSharedNoteReadResult>;
    /** One call as an agent here is given it; null when it is gone or not enhanced yet. */
    readonly context: (meetingId: string) => Effect.Effect<ScribeMeetingContext | null>;
    /**
     * A call's transcript from byte `from` on, at most `SCRIBE_TRANSCRIPT_PART_BYTES` of it and
     * only whole lines, as a call still recording may be partway through one; `toEnd` takes the
     * last line too. Null when this computer has no such call.
     */
    readonly transcript: (
      meetingId: string,
      from: number,
      toEnd: boolean,
    ) => Effect.Effect<ScribeTranscriptPart | null, ScribeTranscriptUnreadable>;
    /** What Scribe is doing now, or did last. */
    readonly session: Effect.Effect<ScribeSession>;
    /**
     * `session` now and then each time it changes: a call starting, ending, or getting its
     * enhanced note, and each time Scribe's folder changes. Watches Scribe's files, and reads
     * them, only while something listens.
     */
    readonly sessionChanges: Stream.Stream<ScribeSession>;
    /**
     * Asks Scribe's own app here to record a call, and says it does only once its session file
     * says so. Only for the person's own press in their client: never for an agent.
     */
    readonly record: (input: ScribeRecordInput) => Effect.Effect<ScribeRecordResult>;
    /** Asks Scribe to stop recording, and says it stopped only once its session file says so. */
    readonly stopRecording: Effect.Effect<ScribeRecordResult>;
  }
>()("t3/scribe/ScribeMeetings") {}

const make = Effect.fn("ScribeMeetings.make")(function* (
  readTimeout: Duration.Duration,
  app: ScribeApp,
) {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const home = yield* HostProcess.HomeDirectory;
  const env = yield* HostProcess.Environment;
  const platform = yield* HostProcess.Platform;
  const settings = yield* ServerSettings.ServerSettingsService;

  const configFile =
    platform === "win32"
      ? path.join(env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"), "scribe", "config.toml")
      : platform === "darwin"
        ? path.join(home, "Library", "Application Support", "scribe", "config.toml")
        : path.join(home, ".config", "scribe", "config.toml");
  const sessionFile =
    env[SCRIBE_SESSION_FILE_ENV] ?? path.join(home, ".local", "state", "scribe", "session.json");

  // Files with a read under way, and how many such reads outlasted the timeout.
  const reading = new Set<string>();
  let hung = 0;
  /**
   * `read`, or `unread` once it takes too long. A hung read goes on by itself, and nothing reads
   * that file again until it ends; while a few hang, no other read starts. Untraced: every read
   * of a Scribe file goes through it, many per listing.
   */
  const guarded = Effect.fnUntraced(function* <A>(file: string, read: Effect.Effect<A>, unread: A) {
    // The session file is not kept on a cloud drive, and says when a call ends.
    if (reading.has(file) || (hung >= HUNG_READS_MAX && file !== sessionFile)) return unread;
    reading.add(file);
    const state = { ended: false, late: false };
    const fiber = yield* read.pipe(
      Effect.ensuring(
        Effect.sync(() => {
          state.ended = true;
          reading.delete(file);
          if (state.late) hung -= 1;
        }),
      ),
      Effect.forkDetach,
    );
    const done = Duration.isFinite(readTimeout)
      ? yield* Fiber.await(fiber).pipe(Effect.timeoutOption(readTimeout))
      : Option.some(yield* Fiber.await(fiber));
    if (Option.isNone(done)) {
      if (!state.ended) {
        state.late = true;
        hung += 1;
      }
      return unread;
    }
    return Exit.isSuccess(done.value) ? done.value.value : unread;
  });

  const fileOfSize = (file: string, max: number) =>
    fs.stat(file).pipe(
      Effect.map((info) => info.type === "File" && Number(info.size) <= max),
      Effect.orElseSucceed(() => false),
    );

  /** A folder as a person or Scribe wrote it: `~` is their home, and Windows takes either slash. */
  const absolute = (dir: string): string | null => {
    const written = platform === "win32" ? dir.trim().replaceAll("\\", "/") : dir.trim();
    const expanded = expandHomePath(written, home);
    return expanded !== "" && path.isAbsolute(expanded) ? path.normalize(expanded) : null;
  };

  const configuredDir = Effect.gen(function* () {
    if (!(yield* fileOfSize(configFile, CONFIG_MAX_BYTES))) return null;
    const toml = yield* guarded(
      configFile,
      fs.readFileString(configFile).pipe(Effect.orElseSucceed(() => "")),
      "",
    );
    const dir = fileDirIn(toml);
    return dir === null ? null : absolute(dir);
  });

  const directory = (dir: string) =>
    fs.realPath(dir).pipe(
      Effect.flatMap((real) =>
        Effect.map(fs.stat(real), (info) => (info.type === "Directory" ? real : null)),
      ),
      Effect.orElseSucceed(() => null),
    );

  /**
   * The Scribe folder as the disk names it, or null when this computer has none: the one the
   * person chose, else where Scribe's config says, else the usual places.
   */
  const vault = Effect.gen(function* () {
    const override = env[SCRIBE_DIR_ENV];
    if (override !== undefined) return yield* directory(override);
    // The person's own choice stands alone: a folder that is not there says so.
    const chosen = yield* settings.getSettings.pipe(
      Effect.map((current) => absolute(current.scribeFolder)),
      Effect.orElseSucceed(() => null),
    );
    if (chosen !== null) return yield* directory(chosen);
    const places = [
      yield* configuredDir,
      path.join(home, "Documents", "Scribe"),
      // Windows often keeps Documents in OneDrive, whose folder it names.
      ...(platform === "win32"
        ? [
            ...(env.OneDrive === undefined ? [] : [path.join(env.OneDrive, "Documents", "Scribe")]),
            path.join(home, "OneDrive", "Documents", "Scribe"),
          ]
        : []),
    ];
    for (const place of places) {
      const found = place === null ? null : yield* directory(place);
      if (found !== null) return found;
    }
    return null;
  });

  /** `target` as the disk names it when it is inside `root`, following every link; else null. */
  const inside = (root: string, target: string) =>
    fs.realPath(target).pipe(
      Effect.map((real) => {
        const from = path.relative(root, real);
        return from === "" || from.startsWith("..") || path.isAbsolute(from) ? null : real;
      }),
      Effect.orElseSucceed(() => null),
    );

  /** A regular file inside the folder, however it is linked, or null. */
  const fileInside = Effect.fnUntraced(function* (root: string, target: string) {
    const real = yield* inside(root, target);
    if (real === null) return null;
    const info = yield* fs.stat(real).pipe(Effect.option);
    return Option.isSome(info) && info.value.type === "File"
      ? { path: real, size: Number(info.value.size) }
      : null;
  });

  // Untraced: one listing reads the top of up to three files per call.
  const headBytes = (file: string) =>
    guarded(
      file,
      Effect.scoped(
        Effect.flatMap(fs.open(file, { flag: "r" }), (opened) => opened.readAlloc(HEAD_BYTES)),
      ).pipe(Effect.orElseSucceed(() => Option.none<Uint8Array>())),
      Option.none<Uint8Array>(),
    );
  const headOf = (bytes: Option.Option<Uint8Array>) =>
    Option.isNone(bytes) ? null : readScribeFileHead(new TextDecoder().decode(bytes.value));
  const head = (file: string) => Effect.map(headBytes(file), headOf);

  /** The call a folder of the Scribe folder holds: one with a transcript, by Scribe's own rule. */
  const callIn = Effect.fnUntraced(function* (root: string, folder: string) {
    const dir = yield* inside(root, path.join(root, folder));
    // A call sits at the top of the folder: a link to one deeper, or elsewhere, is not one.
    if (dir === null || path.dirname(dir) !== root) return null;
    const transcriptFile = yield* fileInside(root, path.join(dir, "transcript.md"));
    if (transcriptFile === null) return null;
    const enhancedFile = yield* fileInside(root, path.join(dir, "enhanced.md"));
    const notesFile = yield* fileInside(root, path.join(dir, "notes.md"));
    const none: ScribeFileHead | null = null;
    const transcriptHead = yield* headBytes(transcriptFile.path);
    const transcript = headOf(transcriptHead);
    const enhanced = enhancedFile === null ? none : yield* head(enhancedFile.path);
    const notes = notesFile === null ? none : yield* head(notesFile.path);
    const heads = [enhanced, notes, transcript].flatMap((one) => (one === null ? [] : [one]));
    const first = (pick: (one: ScribeFileHead) => string) =>
      heads.map(pick).find((value) => value !== "") ?? "";
    const meetingId = first((one) => one.meetingId);
    if (!isMeetingId(meetingId)) return null;
    const meeting: ScribeMeeting = {
      meetingId,
      title: first((one) => one.title) || titleOf(folder),
      date: first((one) => one.date) || (DATED.exec(folder)?.[0] ?? ""),
      started: first((one) => one.started),
      participants: heads.map((one) => one.participants).find((names) => names.length > 0) ?? [],
      enhanced: enhancedFile !== null,
      // Only the transcript says so: an enhanced note copies the number and keeps it on a resume.
      finished: transcript?.finished === true,
    };
    // Bytes said so far, counted as `transcript` counts them: from the end of the frontmatter.
    const heard =
      transcriptFile.size === 0
        ? 0
        : Option.isNone(transcriptHead)
          ? null
          : Math.max(0, transcriptFile.size - bodyStartOf(transcriptHead.value));
    return { meeting, dir, enhancedFile, transcriptFile, heard };
  });

  /**
   * The shared note a folder of the Scribe folder holds: one whose `notes.md` is on a share and
   * that has no transcript. A call that is shared is a call, and listed as one.
   */
  const sharedIn = Effect.fnUntraced(function* (root: string, folder: string) {
    const dir = yield* inside(root, path.join(root, folder));
    if (dir === null || path.dirname(dir) !== root) return null;
    const notesFile = yield* fileInside(root, path.join(dir, "notes.md"));
    if (notesFile === null) return null;
    const notes = yield* head(notesFile.path);
    if (notes?.shared !== true) return null;
    if ((yield* fileInside(root, path.join(dir, "transcript.md"))) !== null) return null;
    const enhancedFile = yield* fileInside(root, path.join(dir, "enhanced.md"));
    const enhanced = enhancedFile === null ? null : yield* head(enhancedFile.path);
    const heads = [enhanced, notes].flatMap((one) => (one === null ? [] : [one]));
    const first = (pick: (one: ScribeFileHead) => string) =>
      heads.map(pick).find((value) => value !== "") ?? "";
    const noteId = path.basename(dir);
    if (!isSharedNoteId(noteId)) return null;
    const note: ScribeSharedNote = {
      noteId,
      title: first((one) => one.title) || titleOf(noteId),
      date: first((one) => one.date) || (DATED.exec(noteId)?.[0] ?? ""),
      participants: heads.map((one) => one.participants).find((names) => names.length > 0) ?? [],
    };
    return { note, notesFile, enhancedFile };
  });

  /** The folders that may hold a call, the newest names first. */
  const folders = (root: string) =>
    fs.readDirectory(root).pipe(
      Effect.orElseSucceed((): Array<string> => []),
      Effect.map((names) => {
        const kept = names.filter(
          (name) => !name.startsWith(".") && !RESERVED.has(name.toLowerCase()),
        );
        const dated = kept.filter((name) => DATED.test(name)).toSorted((a, b) => (a < b ? 1 : -1));
        const others = kept.filter((name) => !DATED.test(name)).toSorted();
        return [...dated, ...others].slice(0, SCAN_FOLDERS_MAX);
      }),
    );

  const list = Effect.gen(function* () {
    const root = yield* vault;
    if (root === null) return { found: false, meetings: [] };
    const meetings = new Map<string, ScribeMeeting>();
    const shared: Array<ScribeSharedNote> = [];
    for (const folder of yield* folders(root)) {
      if (meetings.size >= SCRIBE_MEETINGS_MAX) break;
      const call = yield* callIn(root, folder);
      if (call !== null && !meetings.has(call.meeting.meetingId)) {
        meetings.set(call.meeting.meetingId, call.meeting);
      }
      if (call === null && shared.length < SCRIBE_MEETINGS_MAX) {
        const one = yield* sharedIn(root, folder);
        if (one !== null) shared.push(one.note);
      }
    }
    // A transcript Scribe stopped writing without closing (it quit or crashed) says it still
    // records: only the call the session records now is unfinished.
    const now = yield* session;
    const recording = now.recording ? (now.meeting?.meetingId ?? null) : undefined;
    return {
      found: true,
      meetings: [...meetings.values()]
        .map((meeting) =>
          meeting.finished || recording === null || meeting.meetingId === recording
            ? meeting
            : { ...meeting, finished: true },
        )
        .toSorted((a, b) => startedAt(b) - startedAt(a)),
      shared: shared.toSorted((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0)),
    };
  }).pipe(Effect.withSpan("ScribeMeetings.list"));

  const find = Effect.fnUntraced(function* (meetingId: string) {
    const root = isMeetingId(meetingId) ? yield* vault : null;
    if (root === null) return null;
    for (const folder of yield* folders(root)) {
      const call = yield* callIn(root, folder);
      if (call?.meeting.meetingId === meetingId) return call;
    }
    return null;
  });

  const noteOf = Effect.fnUntraced(function* (file: { path: string; size: number } | null) {
    if (file === null || file.size > NOTE_MAX_BYTES) return null;
    const note = yield* guarded(
      file.path,
      fs.readFileString(file.path).pipe(Effect.orElseSucceed(() => null)),
      null,
    );
    return note === null || note.length > SCRIBE_NOTE_MAX_CHARS ? null : note;
  });

  const read = Effect.fn("ScribeMeetings.read")(function* (meetingId: string) {
    const call = yield* find(meetingId);
    if (call === null) return { meeting: null, note: null };
    return { meeting: call.meeting, note: yield* noteOf(call.enhancedFile) };
  });

  const readShared = Effect.fn("ScribeMeetings.readShared")(function* (noteId: string) {
    const root = isSharedNoteId(noteId) ? yield* vault : null;
    const found = root === null ? null : yield* sharedIn(root, noteId);
    if (found === null) return { note: null, text: null, enhanced: false };
    // Once Scribe wrote a note from it, that note is what the share carries.
    const enhanced = found.enhancedFile !== null;
    const written = yield* noteOf(found.enhancedFile ?? found.notesFile);
    const text = written === null ? null : scribeSharedText(written);
    return { note: found.note, text, enhanced };
  });

  const context = Effect.fn("ScribeMeetings.context")(function* (meetingId: string) {
    const call = yield* find(meetingId);
    const note = call === null ? null : yield* noteOf(call.enhancedFile);
    return call === null || note === null
      ? null
      : { meeting: call.meeting, note, transcriptPath: call.transcriptFile.path };
  });

  const transcript = Effect.fn("ScribeMeetings.transcript")(function* (
    meetingId: string,
    from: number,
    toEnd: boolean,
  ) {
    const call = yield* find(meetingId);
    if (call === null) return null;
    const { path: file, size } = call.transcriptFile;
    // `start` and `end` count bytes after the frontmatter.
    type Part = { readonly start: number; readonly read: Uint8Array; readonly end: number };
    const part =
      size === 0
        ? Option.some<Part>({ start: 0, read: new Uint8Array(), end: 0 })
        : yield* guarded(
            file,
            Effect.scoped(
              Effect.gen(function* () {
                const opened = yield* fs.open(file, { flag: "r" });
                const head = yield* opened.readAlloc(Math.min(size, HEAD_BYTES), {
                  position: 0n,
                });
                if (Option.isNone(head)) return Option.none<Part>();
                const body = bodyStartOf(head.value);
                const end = size - body;
                const start = from > end ? 0 : from;
                const length = Math.min(end - start, SCRIBE_TRANSCRIPT_PART_BYTES);
                if (length <= 0) return Option.some<Part>({ start, read: new Uint8Array(), end });
                const read = yield* opened.readAlloc(length, { position: BigInt(body + start) });
                return Option.map(read, (bytes): Part => ({ start, read: bytes, end }));
              }),
            ).pipe(Effect.orElseSucceed(() => Option.none<Part>())),
            Option.none<Part>(),
          );
    // Answering that nothing was said would end a call's live notes without its last words.
    if (Option.isNone(part)) return yield* new ScribeTranscriptUnreadable({ meetingId });
    const { start, read, end } = part.value;
    const lastLine = read.lastIndexOf(NEWLINE);
    // A line longer than a whole part would never end here, so it is taken as it is.
    const kept =
      toEnd && start + read.length >= end
        ? read.length
        : lastLine !== -1
          ? lastLine + 1
          : read.length >= SCRIBE_TRANSCRIPT_PART_BYTES
            ? read.length
            : 0;
    return {
      meeting: call.meeting,
      from: start,
      text: new TextDecoder().decode(read.subarray(0, kept)),
      next: start + kept,
      atEnd: start + kept >= end,
    };
  });

  /** The call a path in the session file is of: the folder that holds it, when it is a call. */
  const callOf = Effect.fnUntraced(function* (
    root: string | null,
    file: string | null | undefined,
  ) {
    if (root === null || file == null || !path.isAbsolute(file)) return null;
    const dir = yield* inside(root, path.dirname(file));
    return dir === null ? null : yield* callIn(root, path.relative(root, dir));
  });

  const sessionFileNow: Effect.Effect<SessionRead> = Effect.gen(function* () {
    const info = yield* fs.stat(sessionFile).pipe(
      Effect.asSome,
      Effect.catch((error) =>
        error.reason._tag === "NotFound" ? Effect.succeedNone : Effect.succeed(null),
      ),
    );
    if (info === null) return { _tag: "Unread" };
    if (Option.isNone(info) || info.value.type !== "File") return { _tag: "Missing" };
    if (Number(info.value.size) > SESSION_MAX_BYTES) return { _tag: "TooLarge" };
    const text = yield* guarded(
      sessionFile,
      fs.readFileString(sessionFile).pipe(Effect.orElseSucceed(() => null)),
      null,
    );
    const state = text === null ? Option.none() : decodeSession(text);
    if (Option.isNone(state)) return { _tag: "Unread" };
    const { pid } = state.value;
    // Scribe that quit or crashed mid-call leaves its session saying it records, and after a
    // restart another process may have its id.
    const stale =
      Option.exists(
        info.value.mtime,
        (written) => written.getTime() < bootedAtMillis() - BOOT_CLOCK_SLACK_MS,
      ) ||
      (pid != null && !isProcessAlive(pid));
    return { _tag: "Read", state: state.value, stale };
  });

  /**
   * What the session file says now, and whether it could be read: Scribe may be partway through
   * writing it, which says nothing about whether a call goes on.
   */
  const sessionNow = Effect.gen(function* () {
    const root = yield* vault;
    const none: ScribeSession = {
      found: false,
      recording: false,
      meeting: null,
      folder: root !== null,
    };
    const idle: ScribeSession = { ...none, found: true };
    const read = yield* sessionFileNow;
    if (read._tag === "Unread") return { now: idle, read: false };
    if (read._tag === "Missing") return { now: none, read: true };
    if (read._tag === "TooLarge") return { now: idle, read: true };
    const now = (session: ScribeSession) => ({ now: session, read: true });
    const { active, kind, mode, file, last_file, last_ended, started } = read.state;
    const stale = read.stale;
    if (active === true && stale) {
      const last = yield* callOf(root, file);
      return now({ ...idle, meeting: last?.meeting ?? null });
    }
    if (active !== true) {
      const last = yield* callOf(root, last_file);
      return now({
        ...idle,
        meeting: last?.meeting ?? null,
        ...(last_ended == null ? {} : { endedAt: last_ended.slice(0, 64) }),
      });
    }
    // Earlier Scribe wrote `mode`: conference and irl are meetings, the rest dictations.
    const meeting = kind == null ? mode === "conference" || mode === "irl" : kind === "meeting";
    if (!meeting) return now(idle);
    const call = yield* callOf(root, file);
    // The file may still name its call under the name it had before a rename.
    return now({
      ...idle,
      recording: true,
      meeting: call?.meeting ?? null,
      ...(started == null ? {} : { startedAt: started.slice(0, 64) }),
      ...(call?.heard == null ? {} : { heard: call.heard }),
    });
  }).pipe(Effect.withSpan("ScribeMeetings.session"));

  const session = Effect.map(sessionNow, (state) => state.now);

  // A place that cannot be watched, or stops being watched, is left to the poll.
  const changesIn = (dir: string, recursive: boolean) =>
    fs.watch(dir, { recursive }).pipe(Stream.catchCause(() => Stream.empty));

  const sessionChanges = Stream.unwrap(
    Effect.gen(function* () {
      const root = yield* vault;
      let folderVersion = 0;
      // What the session file last said when it could be read, and when.
      let last: { readonly now: ScribeSession; readonly at: number } | null = null;
      const sessionName = path.basename(sessionFile);
      const sessionWrites = changesIn(path.dirname(sessionFile), false).pipe(
        Stream.filter((event) => path.basename(event.path) === sessionName),
      );
      // Linux watches each folder below on its own, so only the top is watched there.
      const folderWrites =
        root === null
          ? Stream.empty
          : changesIn(root, platform !== "linux").pipe(
              Stream.filter((event) => {
                const names = event.path.split(/[/\\]/);
                return (
                  !names.some((name) => name.startsWith(".")) &&
                  !QUIET_FILES.has(names.at(-1)?.toLowerCase() ?? "")
                );
              }),
              Stream.tap(() =>
                Effect.sync(() => {
                  folderVersion += 1;
                }),
              ),
            );
      return Stream.merge(
        Stream.tick(SCRIBE_SESSION_POLL),
        Stream.merge(sessionWrites, folderWrites).pipe(Stream.debounce(SCRIBE_WATCH_SETTLE)),
      ).pipe(
        Stream.mapEffect(() =>
          Effect.gen(function* () {
            const state = yield* sessionNow;
            const at = yield* Clock.currentTimeMillis;
            if (state.read) last = { now: state.now, at };
            const kept =
              !state.read && last !== null && at - last.at < Duration.toMillis(SESSION_UNREAD_KEPT)
                ? last.now
                : state.now;
            return { ...kept, folderVersion };
          }),
        ),
        Stream.changesWith((left, right) => JSON.stringify(left) === JSON.stringify(right)),
      );
    }),
  );

  const isFile = (file: string) =>
    fs.stat(file).pipe(
      Effect.map((info) => info.type === "File"),
      Effect.orElseSucceed(() => false),
    );

  /** Scribe's own app on this computer, where its installer puts it; null when it is not here. */
  const appPath = Effect.gen(function* () {
    const name = platform === "win32" ? `${SCRIBE_APP}.exe` : SCRIBE_APP;
    const places: Array<string> = [];
    if (platform === "win32") {
      const command = yield* app.registryDefault(SCRIBE_LINK_COMMAND_KEY);
      const linked = command === null ? null : programOfOpenCommand(command, env);
      // Another app may have taken `scribe:` links: only Scribe's own is started.
      if (
        linked !== null &&
        path.isAbsolute(linked) &&
        path.basename(linked).toLowerCase() === name
      ) {
        places.push(linked);
      }
      places.push(
        path.join(env.LOCALAPPDATA ?? path.join(home, "AppData", "Local"), "Scribe", name),
      );
    } else if (platform === "darwin") {
      for (const apps of ["/Applications", path.join(home, "Applications")]) {
        places.push(path.join(apps, "Scribe.app", "Contents", "MacOS", name));
      }
    } else {
      for (const dir of (env.PATH ?? "").split(":")) {
        if (path.isAbsolute(dir)) places.push(path.join(dir, name));
      }
    }
    for (const place of places) {
      if (yield* isFile(place)) return place;
    }
    return null;
  });

  /** Whether the session file comes to say what `done` asks for by `until`. */
  const sessionComesTo = Effect.fnUntraced(function* (
    done: (read: SessionRead) => boolean,
    until: number,
  ) {
    while (!done(yield* sessionFileNow)) {
      if ((yield* Clock.currentTimeMillis) >= until) return false;
      yield* Effect.sleep(SCRIBE_COMMAND_POLL);
    }
    return true;
  });

  // One command to Scribe at a time: a second press waits, then finds what the first did.
  const commands = yield* Semaphore.make(1);

  /** Sends Scribe's app a command; a second launch hands it to the app already running. */
  const command = Effect.fnUntraced(function* (
    args: ReadonlyArray<string>,
    done: (read: SessionRead) => boolean,
  ) {
    const exe = yield* appPath;
    if (exe === null) return "no_scribe" as const;
    const until = (yield* Clock.currentTimeMillis) + Duration.toMillis(SCRIBE_COMMAND_WAIT);
    if (!(yield* app.launch(exe, args))) return "did_not_start" as const;
    return (yield* sessionComesTo(done, until)) ? ("done" as const) : ("did_not_start" as const);
  });

  const record = Effect.fn("ScribeMeetings.record")(function* (input: ScribeRecordInput) {
    return yield* commands.withPermits(1)(
      Effect.gen(function* () {
        const before = yield* sessionFileNow;
        if (recordsIn(before)) return { status: "already_recording" as const };
        const was = before._tag === "Read" ? before.state : null;
        // A session left saying it records by a Scribe that crashed has to change to count.
        const result = yield* command(
          input.inPerson === true ? ["--record", "--in-person"] : ["--record"],
          (now) =>
            now._tag === "Read" &&
            recordsIn(now) &&
            (was?.active !== true ||
              now.state.started !== was.started ||
              now.state.pid !== was.pid),
        );
        return { status: result === "done" ? ("recording" as const) : result };
      }),
    );
  });

  const stopRecording = commands
    .withPermits(1)(
      Effect.gen(function* () {
        if (!recordsIn(yield* sessionFileNow)) return { status: "not_recording" as const };
        const result = yield* command(["--stop"], (now) => now._tag === "Read" && !recordsIn(now));
        return { status: result === "done" ? ("stopped" as const) : result };
      }),
    )
    .pipe(Effect.withSpan("ScribeMeetings.stopRecording"));

  return ScribeMeetings.of({
    list,
    read,
    readShared,
    context,
    transcript,
    session,
    sessionChanges,
    record,
    stopRecording,
  });
});

export const layer = Layer.effect(ScribeMeetings, make(SCRIBE_READ_TIMEOUT, nodeScribeApp));

/**
 * `layer` whose reads wait this long, for tests whose clock jumps while a read is under way, and
 * that start Scribe's app through `app`.
 */
export const layerWithReadTimeout = (readTimeout: Duration.Duration, app = nodeScribeApp) =>
  Layer.effect(ScribeMeetings, make(readTimeout, app));
