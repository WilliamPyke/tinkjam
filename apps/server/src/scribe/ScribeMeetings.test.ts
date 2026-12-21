import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { symlinksSupported } from "@t3tools/shared/testing/symlinks";
import * as Deferred from "effect/Deferred";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Exit from "effect/Exit";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import type { ScribeSession } from "@t3tools/contracts";

import { bootedAtMillis } from "../serverRuntimeState.ts";
import * as ServerSettings from "../serverSettings.ts";
import { registryDefaultOf, type ScribeApp } from "./scribeApp.ts";
import * as ScribeMeetings from "./ScribeMeetings.ts";

const idOf = (number: number) => `0192f3a1-0000-7000-8000-${String(number).padStart(12, "0")}`;
/** A process id no running process has. */
const DEAD = 2_147_483_646;

interface Call {
  readonly id?: string;
  readonly title?: string;
  readonly created?: string;
  /** Whole seconds once the transcript is finished; absent while it records. */
  readonly duration?: string;
  readonly enhanced?: string | false;
  readonly participants?: string;
  /** What follows the transcript's frontmatter. */
  readonly said?: string;
}

/** A home folder with a Scribe folder in it, and the ways a test fills them. */
const world = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const path = yield* Path.Path;
  const home = yield* fs.makeTempDirectoryScoped({ prefix: "t3-scribe-" });
  const vault = path.join(home, "Documents", "Scribe");
  const sessionFile = path.join(home, ".local", "state", "scribe", "session.json");
  yield* fs.makeDirectory(vault, { recursive: true });
  yield* fs.makeDirectory(path.dirname(sessionFile), { recursive: true });

  // Scribe's files as this server watches them: a test says when they change.
  const sessionWrites = yield* Queue.unbounded<FileSystem.WatchEvent>();
  const folderWrites = yield* Queue.unbounded<FileSystem.WatchEvent>();
  const watching = { now: 0, recursive: new Array<boolean>() };
  // Files whose reads wait on a download that never comes, as a cloud drive's can.
  const hanging = {
    files: new Set<string>(),
    opened: new Array<string>(),
    started: yield* Deferred.make<void>(),
  };
  const hangs = (file: string) => [...hanging.files].some((end) => file.endsWith(end));
  const watchingFs: typeof fs = {
    ...fs,
    open: (file, options) =>
      Effect.suspend(() => {
        hanging.opened.push(file);
        return hangs(file)
          ? Effect.andThen(Deferred.succeed(hanging.started, undefined), Effect.never)
          : fs.open(file, options);
      }),
    watch: (dir, options) =>
      Stream.unwrap(
        Effect.sync(() => {
          watching.now += 1;
          watching.recursive.push(options?.recursive === true);
          return Stream.fromQueue(
            dir === path.dirname(sessionFile) ? sessionWrites : folderWrites,
          ).pipe(
            Stream.ensuring(
              Effect.sync(() => {
                watching.now -= 1;
              }),
            ),
          );
        }),
      ),
  };

  const callIn = Effect.fn(function* (root: string, folder: string, input: Call = {}) {
    const dir = path.join(root, folder);
    const id = input.id ?? idOf(1);
    yield* fs.makeDirectory(dir, { recursive: true });
    yield* fs.writeFileString(
      path.join(dir, "transcript.md"),
      [
        "---",
        "voice: true",
        "type: transcript",
        `meeting_id: ${id}`,
        ...(input.created === undefined ? [] : [`created: ${input.created}`]),
        ...(input.duration === undefined ? [] : [`duration_s: ${input.duration}`]),
        "---",
        "",
        input.said ?? "[00:00:01] **Me:** Hello.",
      ].join("\n"),
    );
    yield* fs.writeFileString(
      path.join(dir, "notes.md"),
      [
        "---",
        "type: meeting",
        `meeting_id: ${id}`,
        ...(input.title === undefined ? [] : [`title: "${input.title}"`]),
        ...(input.participants === undefined ? [] : [`participants: ${input.participants}`]),
        "---",
        "",
      ].join("\n"),
    );
    if (input.enhanced !== undefined && input.enhanced !== false) {
      yield* fs.writeFileString(path.join(dir, "enhanced.md"), input.enhanced);
    }
    return dir;
  });
  const call = (folder: string, input: Call = {}) => callIn(vault, folder, input);

  const run = <A, E>(
    use: Effect.Effect<A, E, ScribeMeetings.ScribeMeetings>,
    env: NodeJS.ProcessEnv = {},
    options: {
      readonly platform?: NodeJS.Platform;
      readonly scribeFolder?: string;
      /** Reads never time out unless a test says: its clock jumps while real reads go on. */
      readonly readTimeout?: Duration.Duration;
      /** Scribe's app as this server would start it. */
      readonly app?: ScribeApp;
    } = {},
  ) =>
    use.pipe(
      Effect.provide(
        ScribeMeetings.layerWithReadTimeout(
          options.readTimeout ?? Duration.infinity,
          options.app,
        ).pipe(
          Layer.provide(
            ServerSettings.layerTest(
              options.scribeFolder === undefined ? {} : { scribeFolder: options.scribeFolder },
            ),
          ),
        ),
      ),
      Effect.provideService(FileSystem.FileSystem, watchingFs),
      Effect.provideService(HostProcess.HomeDirectory, home),
      Effect.provideService(HostProcess.Environment, env),
      Effect.provideService(HostProcess.Platform, options.platform ?? "linux"),
    );
  const scribe = <A, E = never>(
    use: (service: ScribeMeetings.ScribeMeetings["Service"]) => Effect.Effect<A, E>,
  ) => run(Effect.flatMap(ScribeMeetings.ScribeMeetings, use));

  return {
    fs,
    path,
    home,
    vault,
    sessionFile,
    call,
    callIn,
    run,
    scribe,
    sessionWrites,
    folderWrites,
    watching,
    hanging,
  };
});

const ENHANCED = [
  "---",
  "type: meeting-note",
  `meeting_id: ${idOf(1)}`,
  'title: "Pricing sync"',
  "date: 2026-08-12",
  "duration_s: 1908",
  "---",
  "",
  "**Decisions**",
  "",
  "- Keep the free plan",
  "",
].join("\n");

it.layer(NodeServices.layer)("ScribeMeetings", (it) => {
  describe("list", () => {
    it.effect("answers that there is no Scribe folder", () =>
      Effect.gen(function* () {
        const { fs, vault, scribe } = yield* world;
        yield* fs.remove(vault, { recursive: true });
        expect(yield* scribe((service) => service.list)).toEqual({ found: false, meetings: [] });
        expect(yield* scribe((service) => service.read(idOf(1)))).toEqual({
          meeting: null,
          note: null,
        });
        expect(yield* scribe((service) => service.session)).toEqual({
          found: false,
          recording: false,
          meeting: null,
          folder: false,
        });
      }),
    );

    it.effect("lists calls newest first, from their frontmatter", () =>
      Effect.gen(function* () {
        const { fs, path, vault, sessionFile, call, scribe } = yield* world;
        yield* call("2026-08-11-standup", {
          id: idOf(2),
          title: "Standup",
          created: "2026-08-11T09:00:00+02:00",
          duration: "600",
        });
        yield* call("2026-08-12-pricing-sync", {
          id: idOf(1),
          created: "2026-08-12T14:30:22-04:00",
          duration: "1908",
          participants: '["Rosa <person:rosa>", "Jane Doe <jane@example.com>"]',
          enhanced: ENHANCED,
        });
        // The same day, later: a recording in progress has no `duration_s`.
        const recording = yield* call("2026-08-12-meeting-1900", {
          id: idOf(3),
          created: "2026-08-12T19:00:00-04:00",
        });
        const recordingSession = JSON.stringify({
          active: true,
          kind: "meeting",
          file: path.join(recording, "transcript.md"),
          pid: process.pid,
        });
        yield* fs.writeFileString(sessionFile, recordingSession);
        // Not calls: a note with no transcript, a flat note, and the names Scribe keeps.
        yield* fs.makeDirectory(path.join(vault, "2026-08-13-roadmap"));
        yield* fs.writeFileString(path.join(vault, "2026-08-13-roadmap", "notes.md"), "# Roadmap");
        yield* fs.writeFileString(path.join(vault, "2026-08-14-ideas.md"), "ideas");
        yield* call("Trash", { id: idOf(8) });
        yield* call(".scribe", { id: idOf(9) });

        const listed = yield* scribe((service) => service.list);
        expect(listed.found).toBe(true);
        expect(listed.meetings).toEqual([
          {
            meetingId: idOf(3),
            title: "meeting 1900",
            date: "2026-08-12",
            started: "2026-08-12T19:00:00-04:00",
            participants: [],
            enhanced: false,
            finished: false,
          },
          {
            meetingId: idOf(1),
            title: "Pricing sync",
            date: "2026-08-12",
            started: "2026-08-12T14:30:22-04:00",
            participants: ["Rosa", "Jane Doe"],
            enhanced: true,
            finished: true,
          },
          {
            meetingId: idOf(2),
            title: "Standup",
            date: "2026-08-11",
            started: "2026-08-11T09:00:00+02:00",
            participants: [],
            enhanced: false,
            finished: true,
          },
        ]);

        // Once Scribe records nothing, a transcript it never closed (it quit mid-call) is over.
        for (const state of [
          { active: false },
          { active: true, kind: "meeting", file: path.join(recording, "transcript.md"), pid: DEAD },
        ]) {
          yield* fs.writeFileString(sessionFile, JSON.stringify(state));
          const after = yield* scribe((service) => service.list);
          expect(after.meetings.map((meeting) => meeting.finished)).toEqual([true, true, true]);
        }
      }),
    );

    it.effect("gives at most fifty, the newest", () =>
      Effect.gen(function* () {
        const { call, scribe } = yield* world;
        yield* Effect.forEach(
          Array.from({ length: 60 }, (_, index) => index + 1),
          (day) =>
            call(
              `2026-${day <= 30 ? "06" : "07"}-${String(((day - 1) % 30) + 1).padStart(2, "0")}-call`,
              {
                id: idOf(day),
                duration: "60",
              },
            ),
          { concurrency: 8 },
        );
        const { meetings } = yield* scribe((service) => service.list);
        expect(meetings).toHaveLength(50);
        expect(meetings[0]?.meetingId).toBe(idOf(60));
        expect(meetings.at(-1)?.meetingId).toBe(idOf(11));
      }),
    );

    it.effect("reads only the top of a huge transcript, and survives broken files", () =>
      Effect.gen(function* () {
        const { fs, path, vault, sessionFile, call, scribe } = yield* world;
        yield* call("2026-08-12-long", {
          id: idOf(1),
          duration: "7200",
          // A finished marker far past the frontmatter is the transcript's words, not its state.
          said: `${"x".repeat(3_000_000)}\n---\nduration_s: 1\n`,
        });
        // Not a whole number of seconds: not finished, while Scribe records it.
        const torn = yield* call("2026-08-11-torn", { id: idOf(2), duration: "12.5" });
        yield* fs.writeFileString(
          sessionFile,
          JSON.stringify({ active: true, kind: "meeting", file: path.join(torn, "transcript.md") }),
        );
        // No frontmatter, an id that is not one, and a frontmatter that never closes.
        const broken = path.join(vault, "2026-08-10-broken");
        yield* fs.makeDirectory(broken);
        yield* fs.writeFileString(path.join(broken, "transcript.md"), "\u0000\u0001 not markdown");
        yield* call("2026-08-09-odd", { id: "../../etc/passwd" });
        const open = path.join(vault, "2026-08-08-open");
        yield* fs.makeDirectory(open);
        yield* fs.writeFileString(
          path.join(open, "transcript.md"),
          `---\nmeeting_id: ${idOf(5)}\n${"key: value\n".repeat(5_000)}`,
        );
        // A transcript that is a folder.
        yield* fs.makeDirectory(path.join(vault, "2026-08-07-folder", "transcript.md"), {
          recursive: true,
        });

        const { meetings } = yield* scribe((service) => service.list);
        expect(meetings.map((meeting) => [meeting.meetingId, meeting.finished])).toEqual([
          [idOf(1), true],
          [idOf(2), false],
        ]);
      }),
    );

    it.effect("lists a call whose file hangs from what else it reads, and waits on it once", () =>
      Effect.gen(function* () {
        const { path, call, run, hanging } = yield* world;
        yield* call("2026-08-12-pricing-sync", { id: idOf(1), title: "Pricing sync" });
        yield* call("2026-08-13-standup", { id: idOf(2), title: "Standup" });
        const stuck = path.join("2026-08-12-pricing-sync", "notes.md");
        hanging.files.add(stuck);

        const { first, again } = yield* run(
          Effect.scoped(
            Effect.gen(function* () {
              const service = yield* ScribeMeetings.ScribeMeetings;
              const listing = yield* service.list.pipe(Effect.forkScoped);
              yield* Deferred.await(hanging.started);
              yield* TestClock.adjust(ScribeMeetings.SCRIBE_READ_TIMEOUT);
              const first = yield* Fiber.join(listing);
              // That read still hangs: the next listing neither starts another nor waits on it.
              return { first, again: yield* service.list };
            }),
          ),
          {},
          { readTimeout: ScribeMeetings.SCRIBE_READ_TIMEOUT },
        );
        // Its title was in the note that hangs: the folder's name stands in.
        expect(first.meetings.map((meeting) => [meeting.meetingId, meeting.title])).toEqual([
          [idOf(2), "Standup"],
          [idOf(1), "pricing sync"],
        ]);
        expect(again).toEqual(first);
        expect(hanging.opened.filter((file) => file.endsWith(stuck))).toHaveLength(1);
      }),
    );

    it.effect("reads the folder Scribe's own config names, and a folder set for this server", () =>
      Effect.gen(function* () {
        const { fs, path, home, call, run } = yield* world;
        yield* call("2026-08-12-default", { id: idOf(1) });
        const other = path.join(home, "notes");
        const mine = path.join(home, "mine");
        for (const [dir, id] of [
          [other, idOf(2)],
          [mine, idOf(3)],
        ] as const) {
          yield* fs.makeDirectory(path.join(dir, "2026-08-12-call"), { recursive: true });
          yield* fs.writeFileString(
            path.join(dir, "2026-08-12-call", "transcript.md"),
            `---\nmeeting_id: ${id}\n---\n`,
          );
        }
        const ids = (env?: NodeJS.ProcessEnv) =>
          run(
            Effect.flatMap(ScribeMeetings.ScribeMeetings, (service) => service.list),
            env,
          ).pipe(Effect.map((listed) => listed.meetings.map((meeting) => meeting.meetingId)));
        expect(yield* ids()).toEqual([idOf(1)]);

        const config = path.join(home, ".config", "scribe", "config.toml");
        yield* fs.makeDirectory(path.dirname(config), { recursive: true });
        yield* fs.writeFileString(
          config,
          '[capture]\nfile_dir = "/nowhere"\n\n[output]\n# where notes go\nfile_dir = "~/notes"  # mine\n',
        );
        expect(yield* ids()).toEqual([idOf(2)]);
        expect(yield* ids({ [ScribeMeetings.SCRIBE_DIR_ENV]: mine })).toEqual([idOf(3)]);

        // A config naming a folder that is not there leaves the usual places.
        yield* fs.writeFileString(config, '[output]\nfile_dir = "C:\\q\\notes"\n');
        expect(yield* ids()).toEqual([idOf(1)]);
      }),
    );

    it.effect("finds Scribe in OneDrive's Documents on Windows, and where the person chose", () =>
      Effect.gen(function* () {
        const { fs, path, home, vault, callIn, run } = yield* world;
        yield* fs.remove(vault, { recursive: true });
        const ids = (env: NodeJS.ProcessEnv, options: { readonly scribeFolder?: string } = {}) =>
          run(
            Effect.flatMap(ScribeMeetings.ScribeMeetings, (service) => service.list),
            env,
            { platform: "win32", ...options },
          ).pipe(
            Effect.map((listed) =>
              listed.found ? listed.meetings.map((meeting) => meeting.meetingId) : null,
            ),
          );
        yield* callIn(path.join(home, "OneDrive", "Documents", "Scribe"), "2026-08-12-a", {
          id: idOf(1),
        });
        expect(yield* ids({})).toEqual([idOf(1)]);
        // Windows names the OneDrive folder, which may not be the usual one.
        yield* callIn(path.join(home, "Cloud", "Documents", "Scribe"), "2026-08-12-b", {
          id: idOf(2),
        });
        expect(yield* ids({ OneDrive: path.join(home, "Cloud") })).toEqual([idOf(2)]);

        // Scribe's config, written as people write Windows paths: `~`, either slash, no escapes.
        yield* callIn(path.join(home, "Elsewhere", "Scribe"), "2026-08-12-c", { id: idOf(3) });
        const config = path.join(home, "AppData", "Local", "scribe", "config.toml");
        yield* fs.makeDirectory(path.dirname(config), { recursive: true });
        yield* fs.writeFileString(config, '[output]\nfile_dir = "~/Elsewhere\\Scribe"\n');
        expect(yield* ids({})).toEqual([idOf(3)]);

        // The person's own choice comes first, and one that is not there finds nothing.
        yield* callIn(path.join(home, "Mine"), "2026-08-12-d", { id: idOf(4) });
        expect(yield* ids({}, { scribeFolder: "~\\Mine" })).toEqual([idOf(4)]);
        expect(yield* ids({}, { scribeFolder: "~/Missing" })).toBeNull();
      }),
    );
  });

  describe("read", () => {
    it.effect("gives a call's enhanced note, and none for a call without one", () =>
      Effect.gen(function* () {
        const { call, scribe } = yield* world;
        yield* call("2026-08-12-pricing-sync", { id: idOf(1), enhanced: ENHANCED });
        yield* call("2026-08-11-standup", { id: idOf(2) });
        const read = yield* scribe((service) => service.read(idOf(1)));
        expect(read.note).toBe(ENHANCED);
        expect(read.meeting?.title).toBe("Pricing sync");
        const plain = yield* scribe((service) => service.read(idOf(2)));
        expect(plain.meeting?.meetingId).toBe(idOf(2));
        expect(plain.note).toBeNull();
        expect(yield* scribe((service) => service.context(idOf(2)))).toBeNull();
        // Not an id, so nothing is looked for.
        for (const id of ["", "..", "../2026-08-12-pricing-sync", "a/b", `${idOf(1)}\n`]) {
          expect(yield* scribe((service) => service.read(id))).toEqual({
            meeting: null,
            note: null,
          });
        }
      }),
    );

    it.effect("lists shared notes that are no call, and reads one without its Note to Self", () =>
      Effect.gen(function* () {
        const { fs, path, vault, call, scribe } = yield* world;
        const note = (folder: string, head: ReadonlyArray<string>, body: string) =>
          Effect.gen(function* () {
            yield* fs.makeDirectory(path.join(vault, folder), { recursive: true });
            yield* fs.writeFileString(
              path.join(vault, folder, "notes.md"),
              ["---", ...head, "---", "", body].join("\n"),
            );
          });
        const live = ['collab_room: "room-1"', 'collab_live: "true"'];
        yield* note(
          "2026-08-12-pricing",
          ['title: "Pricing"', 'participants: ["Rosa <person:rosa>"]', ...live],
          "- Annual plan first\n\n## Note to Self\n\nthe secret words\n",
        );
        yield* note("2026-08-13-roadmap", ["title: Roadmap", ...live], "typed");
        yield* fs.writeFileString(
          path.join(vault, "2026-08-13-roadmap", "enhanced.md"),
          "---\ntype: enhanced-note\n---\n\nWritten by Scribe.\n\n## Notes to Self\n\nmine\n",
        );
        // Not listed: never shared, sharing stopped, a call that is shared, and a hidden folder.
        yield* note("2026-08-14-own", ["title: Own"], "mine");
        yield* note("2026-08-15-stopped", ['collab_room: "room-2"', 'collab_live: "false"'], "x");
        const shared = yield* call("2026-08-16-call", { id: idOf(1) });
        yield* fs.writeFileString(
          path.join(shared, "notes.md"),
          ["---", "type: meeting", `meeting_id: ${idOf(1)}`, ...live, "---", ""].join("\n"),
        );
        yield* note(".hidden", live, "x");

        const listed = yield* scribe((service) => service.list);
        expect(listed.shared).toEqual([
          { noteId: "2026-08-13-roadmap", title: "Roadmap", date: "2026-08-13", participants: [] },
          {
            noteId: "2026-08-12-pricing",
            title: "Pricing",
            date: "2026-08-12",
            participants: ["Rosa"],
          },
        ]);
        expect(listed.meetings.map((meeting) => meeting.meetingId)).toEqual([idOf(1)]);

        const typed = yield* scribe((service) => service.readShared("2026-08-12-pricing"));
        expect(typed.enhanced).toBe(false);
        expect(typed.text).toContain("Annual plan first");
        expect(typed.text).not.toContain("secret words");
        const written = yield* scribe((service) => service.readShared("2026-08-13-roadmap"));
        expect(written.enhanced).toBe(true);
        expect(written.text).toContain("Written by Scribe.");
        expect(written.text).not.toContain("mine");
        for (const id of ["2026-08-14-own", "2026-08-16-call", ".hidden", "..", "a/b", ""]) {
          expect(yield* scribe((service) => service.readShared(id))).toEqual({
            note: null,
            text: null,
            enhanced: false,
          });
        }
      }),
    );

    it.effect("gives an agent the note and where the transcript is, never the transcript", () =>
      Effect.gen(function* () {
        const { fs, path, call, scribe } = yield* world;
        const dir = yield* call("2026-08-12-pricing-sync", {
          id: idOf(1),
          enhanced: ENHANCED,
          said: "[00:00:01] **Them:** the secret words",
        });
        const context = yield* scribe((service) => service.context(idOf(1)));
        expect(context?.note).toBe(ENHANCED);
        expect(context?.transcriptPath).toBe(yield* fs.realPath(path.join(dir, "transcript.md")));
        expect(JSON.stringify(context)).not.toContain("secret words");
      }),
    );

    it.effect("does not read an enhanced note too long to be one", () =>
      Effect.gen(function* () {
        const { call, scribe } = yield* world;
        yield* call("2026-08-12-long", {
          id: idOf(1),
          enhanced: `${ENHANCED}${"x".repeat(1_200_000)}`,
        });
        const read = yield* scribe((service) => service.read(idOf(1)));
        expect(read.meeting?.enhanced).toBe(true);
        expect(read.note).toBeNull();
      }),
    );

    it.effect.skipIf(!symlinksSupported)(
      "opens nothing a link takes outside the Scribe folder",
      () =>
        Effect.gen(function* () {
          const { fs, path, home, vault, call, scribe } = yield* world;
          const outside = path.join(home, "outside");
          yield* fs.makeDirectory(path.join(outside, "2026-08-12-elsewhere"), { recursive: true });
          yield* fs.writeFileString(
            path.join(outside, "2026-08-12-elsewhere", "transcript.md"),
            `---\nmeeting_id: ${idOf(7)}\n---\n`,
          );
          yield* fs.writeFileString(path.join(outside, "secret.md"), ENHANCED);
          // A whole call linked in from outside, and a call whose enhanced note is a link out.
          yield* fs.symlink(
            path.join(outside, "2026-08-12-elsewhere"),
            path.join(vault, "2026-08-12-linked"),
          );
          const dir = yield* call("2026-08-11-pricing-sync", { id: idOf(1) });
          yield* fs.symlink(path.join(outside, "secret.md"), path.join(dir, "enhanced.md"));
          // A link that stays inside is the file it names.
          const kept = yield* call("2026-08-10-kept", { id: idOf(2) });
          yield* fs.writeFileString(path.join(vault, "2026-08-10-kept", "real.md"), ENHANCED);
          yield* fs.symlink(path.join(kept, "real.md"), path.join(kept, "enhanced.md"));

          const { meetings } = yield* scribe((service) => service.list);
          expect(meetings.map((meeting) => [meeting.meetingId, meeting.enhanced])).toEqual([
            [idOf(1), false],
            [idOf(2), true],
          ]);
          expect(yield* scribe((service) => service.read(idOf(7)))).toEqual({
            meeting: null,
            note: null,
          });
          expect((yield* scribe((service) => service.read(idOf(1)))).note).toBeNull();
          expect((yield* scribe((service) => service.read(idOf(2)))).note).toBe(ENHANCED);
        }),
    );
  });

  describe("transcript", () => {
    const encoder = new TextEncoder();
    const bytes = (text: string) => encoder.encode(text).length;

    it.effect(
      "reads on from where the last read stopped, in whole lines, without frontmatter",
      () =>
        Effect.gen(function* () {
          const { fs, path, call, scribe } = yield* world;
          const said =
            "[00:00:01] **Rosa:** We keep the café plan.\n[00:00:09] **Marc:** I will dra";
          const dir = yield* call("2026-08-12-live", { id: idOf(1), said });
          const file = path.join(dir, "transcript.md");
          const whole = yield* fs.readFileString(file);

          const first = yield* scribe((service) => service.transcript(idOf(1), 0, false));
          expect(first?.meeting.meetingId).toBe(idOf(1));
          expect(first?.from).toBe(0);
          // The line still being said waits. Offsets count bytes, not characters, from the end
          // of the frontmatter.
          const body = whole.slice(whole.indexOf("\n---\n") + 5);
          expect(first?.text).toBe(body.slice(0, body.indexOf("[00:00:09]")));
          expect(first?.text.trim()).toBe("[00:00:01] **Rosa:** We keep the café plan.");
          expect(first?.next).toBe(bytes(body) - bytes("[00:00:09] **Marc:** I will dra"));

          yield* fs.writeFileString(file, "ft the page.\n[00:00:15] **Rosa:** Thanks.\n", {
            flag: "a",
          });
          const second = yield* scribe((service) =>
            service.transcript(idOf(1), first?.next ?? 0, false),
          );
          expect(second?.text).toBe(
            "[00:00:09] **Marc:** I will draft the page.\n[00:00:15] **Rosa:** Thanks.\n",
          );
          const end = second?.next ?? 0;
          expect(second?.from).toBe(first?.next);
          expect(yield* scribe((service) => service.transcript(idOf(1), end, false))).toEqual({
            meeting: second?.meeting,
            from: end,
            text: "",
            next: end,
            atEnd: true,
          });

          // Once the call ended, the last line counts even with no line break after it.
          yield* fs.writeFileString(file, "[00:00:20] **Marc:** Bye", { flag: "a" });
          expect((yield* scribe((service) => service.transcript(idOf(1), end, false)))?.text).toBe(
            "",
          );
          const last = yield* scribe((service) => service.transcript(idOf(1), end, true));
          expect(last?.text).toBe("[00:00:20] **Marc:** Bye");

          // When the call ends Scribe writes the transcript again with more frontmatter: the
          // next read goes on from the same words, so nothing said is read twice.
          const ended = yield* fs.readFileString(file);
          yield* fs.writeFileString(
            file,
            [
              "---",
              "voice: true",
              "type: transcript",
              `meeting_id: ${idOf(1)}`,
              "duration_s: 21",
              "turns: 4",
              "corrected_at: 2026-08-12T15:02:10Z",
              "corrector: scribe",
              "---",
              `${ended.slice(ended.indexOf("\n---\n") + 5)}`,
              "[00:00:25] **Rosa:** One more thing.",
              "",
            ].join("\n"),
          );
          const after = yield* scribe((service) =>
            service.transcript(idOf(1), last?.next ?? 0, true),
          );
          expect(after?.text).toBe("\n[00:00:25] **Rosa:** One more thing.\n");

          // A transcript Scribe wrote anew, shorter than where the last read stopped, starts
          // over; a byte order mark before its frontmatter moves no offset.
          yield* fs.writeFileString(
            file,
            `\uFEFF---\nmeeting_id: ${idOf(1)}\n---\n[00:00:01] **Me:** Hi\n[00:00:02] **Me:** Bye`,
          );
          const again = yield* scribe((service) => service.transcript(idOf(1), end, false));
          expect(again?.from).toBe(0);
          expect(again?.text).toBe("[00:00:01] **Me:** Hi\n");
          expect(
            (yield* scribe((service) => service.transcript(idOf(1), again?.next ?? 0, true)))?.text,
          ).toBe("[00:00:02] **Me:** Bye");

          expect(yield* scribe((service) => service.transcript(idOf(9), 0, false))).toBeNull();
        }),
    );

    it.effect("fails rather than answer that nothing was said when the transcript hangs", () =>
      Effect.gen(function* () {
        const { path, call, run, hanging } = yield* world;
        yield* call("2026-08-12-live", { id: idOf(1) });
        hanging.files.add(path.join("2026-08-12-live", "transcript.md"));
        const exit = yield* run(
          Effect.scoped(
            Effect.gen(function* () {
              const service = yield* ScribeMeetings.ScribeMeetings;
              const reading = yield* service.transcript(idOf(1), 0, true).pipe(Effect.forkScoped);
              yield* Deferred.await(hanging.started);
              yield* TestClock.adjust(ScribeMeetings.SCRIBE_READ_TIMEOUT);
              return yield* Fiber.await(reading);
            }),
          ),
          {},
          { readTimeout: ScribeMeetings.SCRIBE_READ_TIMEOUT },
        );
        // An answer of nothing would end the call's live notes without its last words.
        expect(Exit.isFailure(exit)).toBe(true);
      }),
    );

    it.effect("reads a long transcript a part at a time, and never past its bound", () =>
      Effect.gen(function* () {
        const { call, scribe } = yield* world;
        const line = (n: number) =>
          `[00:${String(n % 60).padStart(2, "0")}:00] **Rosa:** ${"x".repeat(90)}\n`;
        yield* call("2026-08-12-long", {
          id: idOf(1),
          said: Array.from({ length: 2_000 }, (_, n) => line(n)).join(""),
        });
        const first = yield* scribe((service) => service.transcript(idOf(1), 0, false));
        expect(first?.next).toBeLessThanOrEqual(ScribeMeetings.SCRIBE_TRANSCRIPT_PART_BYTES);
        expect(first?.text.endsWith("\n")).toBe(true);
        expect(first?.atEnd).toBe(false);
        const second = yield* scribe((service) =>
          service.transcript(idOf(1), first?.next ?? 0, false),
        );
        expect(second?.text.startsWith("[00:")).toBe(true);
        expect((second?.next ?? 0) - (first?.next ?? 0)).toBeLessThanOrEqual(
          ScribeMeetings.SCRIBE_TRANSCRIPT_PART_BYTES,
        );
      }),
    );
  });

  describe("session", () => {
    it.effect("says what is recording, and what ended last", () =>
      Effect.gen(function* () {
        const { fs, path, home, sessionFile, call, scribe } = yield* world;
        const dir = yield* call("2026-08-12-pricing-sync", {
          id: idOf(1),
          title: "Pricing sync",
        });
        const write = (state: object) => fs.writeFileString(sessionFile, JSON.stringify(state));
        const session = scribe((service) => service.session);

        yield* write({
          active: true,
          kind: "meeting",
          file: path.join(dir, "transcript.md"),
          note: path.join(dir, "notes.md"),
          started: "2026-08-12T14:30:22-04:00",
          pid: process.pid,
          pending_stop: null,
          something_new: [1, 2],
        });
        expect(yield* session).toMatchObject({
          found: true,
          recording: true,
          meeting: { meetingId: idOf(1), title: "Pricing sync", finished: false },
          startedAt: "2026-08-12T14:30:22-04:00",
          folder: true,
          // What follows the frontmatter, counted as live notes count it.
          heard: new TextEncoder().encode("\n[00:00:01] **Me:** Hello.").length,
        });

        // Scribe quit mid-call: its process is gone, so nothing records.
        yield* write({
          active: true,
          kind: "meeting",
          file: path.join(dir, "transcript.md"),
          pid: DEAD,
        });
        expect(yield* session).toMatchObject({ recording: false, meeting: { meetingId: idOf(1) } });
        // Nor did one whose session was written before this computer started, whatever now
        // has its process id.
        yield* write({
          active: true,
          kind: "meeting",
          file: path.join(dir, "transcript.md"),
          pid: process.pid,
        });
        // @effect-diagnostics-next-line globalDateInEffect:off -- utimes takes a Date.
        const old = new Date("2020-01-01");
        yield* fs.utimes(sessionFile, old, old);
        expect(yield* session).toMatchObject({ recording: false, meeting: { meetingId: idOf(1) } });
        // A minute before, as this computer's clock had it before a correction moved it on.
        // @effect-diagnostics-next-line globalDateInEffect:off -- utimes takes a Date.
        const justBefore = new Date(bootedAtMillis() - 60_000);
        yield* fs.utimes(sessionFile, justBefore, justBefore);
        expect(yield* session).toMatchObject({ recording: true, meeting: { meetingId: idOf(1) } });

        // A dictation is not a meeting; an earlier Scribe said `mode`.
        yield* write({ active: true, kind: "dictation", file: path.join(dir, "notes.md") });
        expect(yield* session).toEqual({
          found: true,
          recording: false,
          meeting: null,
          folder: true,
        });
        yield* write({ active: true, mode: "irl", file: path.join(dir, "transcript.md") });
        expect((yield* session).recording).toBe(true);

        yield* write({
          active: false,
          last_file: path.join(dir, "transcript.md"),
          last_ended: "2026-08-12T15:02:10-04:00",
          last_duration_s: 1908,
        });
        expect(yield* session).toMatchObject({
          recording: false,
          meeting: { meetingId: idOf(1) },
          endedAt: "2026-08-12T15:02:10-04:00",
        });

        // A path outside the Scribe folder, or one that climbs out of it, names no meeting.
        const elsewhere = path.join(home, "elsewhere", "2026-08-12-pricing-sync");
        yield* fs.makeDirectory(elsewhere, { recursive: true });
        yield* fs.writeFileString(
          path.join(elsewhere, "transcript.md"),
          `---\nmeeting_id: ${idOf(7)}\n---\n`,
        );
        for (const last_file of [
          path.join(elsewhere, "transcript.md"),
          path.join(dir, "..", "..", "..", "elsewhere", "2026-08-12-pricing-sync", "transcript.md"),
          "transcript.md",
        ]) {
          yield* write({ active: false, last_file });
          expect(yield* session).toEqual({
            found: true,
            recording: false,
            meeting: null,
            folder: true,
          });
        }

        // Half a file, or something that is not a session.
        yield* fs.writeFileString(sessionFile, '{"active": tr');
        expect(yield* session).toEqual({
          found: true,
          recording: false,
          meeting: null,
          folder: true,
        });
        yield* fs.writeFileString(sessionFile, '{"active": "yes"}');
        expect(yield* session).toEqual({
          found: true,
          recording: false,
          meeting: null,
          folder: true,
        });
      }),
    );

    it.effect("tells a listener each change, and reads nothing once nobody listens", () =>
      Effect.gen(function* () {
        const { fs, path, sessionFile, call, scribe } = yield* world;
        const dir = yield* call("2026-08-12-pricing-sync", { id: idOf(1) });
        const transcript = path.join(dir, "transcript.md");
        const write = (state: object) => fs.writeFileString(sessionFile, JSON.stringify(state));
        yield* write({ active: true, kind: "meeting", file: transcript });

        const seen = yield* Queue.unbounded<{
          recording: boolean;
          enhanced: boolean | undefined;
          heard: number | undefined;
        }>();
        const listening = yield* scribe((service) =>
          service.sessionChanges.pipe(
            Stream.runForEach((state) =>
              Queue.offer(seen, {
                recording: state.recording,
                enhanced: state.meeting?.enhanced,
                heard: state.heard,
              }),
            ),
          ),
        ).pipe(Effect.forkScoped);
        const first = yield* Queue.take(seen);
        expect(first).toMatchObject({ recording: true, enhanced: false });

        // Nothing changed: nothing is said.
        yield* TestClock.adjust(ScribeMeetings.SCRIBE_SESSION_POLL);
        expect(yield* Queue.size(seen)).toBe(0);
        // The transcript growing is, so a browser whose timers a hidden tab slows hears of it.
        const more = "\n[00:00:04] **Rosa:** Hi.";
        yield* fs.writeFileString(transcript, more, { flag: "a" });
        yield* TestClock.adjust(ScribeMeetings.SCRIBE_SESSION_POLL);
        expect(yield* Queue.take(seen)).toEqual({
          recording: true,
          enhanced: false,
          heard: (first.heard ?? 0) + new TextEncoder().encode(more).length,
        });
        yield* write({ active: false, last_file: transcript, last_ended: "2026-08-12T15:02:10Z" });
        yield* TestClock.adjust(ScribeMeetings.SCRIBE_SESSION_POLL);
        expect(yield* Queue.take(seen)).toEqual({
          recording: false,
          enhanced: false,
          heard: undefined,
        });

        // The enhanced note arriving later is a change too.
        yield* fs.writeFileString(path.join(dir, "enhanced.md"), ENHANCED);
        yield* TestClock.adjust(ScribeMeetings.SCRIBE_SESSION_POLL);
        expect(yield* Queue.take(seen)).toEqual({
          recording: false,
          enhanced: true,
          heard: undefined,
        });

        yield* Fiber.interrupt(listening);
        yield* write({ active: true, kind: "meeting", file: transcript });
        yield* TestClock.adjust("5 minutes");
        expect(yield* Queue.size(seen)).toBe(0);
      }),
    );

    it.effect(
      "says at once when Scribe's files change, and stops watching once nobody listens",
      () =>
        Effect.gen(function* () {
          const { fs, path, sessionFile, call, run, sessionWrites, folderWrites, watching } =
            yield* world;
          const dir = yield* call("2026-08-12-pricing-sync", {
            id: idOf(1),
            title: "Pricing sync",
          });
          const transcript = path.join(dir, "transcript.md");
          const write = (state: object) => fs.writeFileString(sessionFile, JSON.stringify(state));
          yield* write({ active: false, last_file: transcript });

          const seen = yield* Queue.unbounded<ScribeSession>();
          const listening = yield* run(
            Effect.flatMap(ScribeMeetings.ScribeMeetings, (service) =>
              service.sessionChanges.pipe(Stream.runForEach((state) => Queue.offer(seen, state))),
            ),
            {},
            { platform: "darwin" },
          ).pipe(Effect.forkScoped);
          expect(yield* Queue.take(seen)).toMatchObject({ recording: false, folderVersion: 0 });
          // The session file's folder alone; all of Scribe's folder, where the system can watch it.
          expect(watching).toEqual({ now: 2, recursive: [false, true] });

          // A call starts: it shows as soon as the session file settles, well before the next poll.
          yield* write({
            active: true,
            kind: "meeting",
            file: transcript,
            started: "2026-08-12T14:30:22-04:00",
            pid: process.pid,
          });
          yield* Queue.offer(sessionWrites, { _tag: "Update", path: "session.json" });
          yield* TestClock.adjust(ScribeMeetings.SCRIBE_WATCH_SETTLE);
          expect(yield* Queue.take(seen)).toMatchObject({
            recording: true,
            meeting: { meetingId: idOf(1) },
            startedAt: "2026-08-12T14:30:22-04:00",
            folderVersion: 0,
          });

          // The transcript growing, or a file the system keeps, says nothing; a new meeting does.
          yield* Queue.offer(folderWrites, {
            _tag: "Update",
            path: path.join("2026-08-12-pricing-sync", "transcript.md"),
          });
          yield* Queue.offer(folderWrites, { _tag: "Create", path: ".DS_Store" });
          yield* TestClock.adjust(ScribeMeetings.SCRIBE_WATCH_SETTLE);
          yield* call("2026-08-13-standup", { id: idOf(2) });
          yield* Queue.offer(folderWrites, { _tag: "Create", path: "2026-08-13-standup" });
          yield* TestClock.adjust(ScribeMeetings.SCRIBE_WATCH_SETTLE);
          expect(yield* Queue.take(seen)).toMatchObject({ recording: true, folderVersion: 1 });

          // Half a session file, caught as Scribe writes it: the call still records.
          yield* fs.writeFileString(sessionFile, '{"active": tr');
          yield* Queue.offer(sessionWrites, { _tag: "Update", path: "session.json" });
          yield* Queue.offer(folderWrites, { _tag: "Create", path: "2026-08-14-retro" });
          yield* TestClock.adjust(ScribeMeetings.SCRIBE_WATCH_SETTLE);
          expect(yield* Queue.take(seen)).toMatchObject({
            recording: true,
            meeting: { meetingId: idOf(1) },
            folderVersion: 2,
          });
          // Left that way, as by a crash: after a few polls nothing records.
          yield* TestClock.adjust(Duration.seconds(30));
          expect(yield* Queue.take(seen)).toMatchObject({
            recording: false,
            meeting: null,
            folderVersion: 2,
          });

          yield* Fiber.interrupt(listening);
          expect(watching.now).toBe(0);
        }),
    );
  });

  describe("record", () => {
    /** Scribe's app as a test plays it: what it was asked, and what its session file then says. */
    const fakeApp = (input: {
      readonly registry?: string;
      readonly answer?: (args: ReadonlyArray<string>) => Effect.Effect<boolean>;
    }) => {
      const launches = new Array<{ exe: string; args: ReadonlyArray<string> }>();
      const keys = new Array<string>();
      const app: ScribeApp = {
        registryDefault: (key) =>
          Effect.sync(() => {
            keys.push(key);
            return input.registry === undefined ? null : registryDefaultOf(input.registry);
          }),
        launch: (exe, args) =>
          Effect.suspend(() => {
            launches.push({ exe, args });
            return input.answer?.(args) ?? Effect.succeed(true);
          }),
      };
      return { app, launches, keys };
    };

    it.effect(
      "starts Scribe's own app and says it records or stopped only once its session file says so",
      () =>
        Effect.gen(function* () {
          const { fs, path, home, sessionFile, run } = yield* world;
          const write = (state: object) =>
            fs.writeFileString(sessionFile, JSON.stringify(state)).pipe(Effect.orDie);
          const exe = path.join(home, "Apps", "Scribe", "scribe-desktop.exe");
          const env = { LOCALAPPDATA: path.join(home, "AppData", "Local"), USERPROFILE: home };
          const printed = (command: string) =>
            [
              "",
              "HKEY_CURRENT_USER\\Software\\Classes\\scribe\\shell\\open\\command",
              `    (Standard)    REG_EXPAND_SZ    ${command}`,
              "",
            ].join("\r\n");
          const scribe = (app: ScribeApp) =>
            Effect.fnUntraced(function* <A>(
              use: (service: ScribeMeetings.ScribeMeetings["Service"]) => Effect.Effect<A>,
            ) {
              return yield* run(Effect.flatMap(ScribeMeetings.ScribeMeetings, use), env, {
                platform: "win32",
                app,
              });
            });

          // Nothing installed, or `scribe:` links taken by another app: no Scribe to start.
          const other = path.join(home, "Apps", "Other", "other.exe");
          yield* fs.makeDirectory(path.dirname(other), { recursive: true });
          yield* fs.writeFileString(other, "");
          const elsewhere = fakeApp({ registry: printed(`"${other}" "%1"`) });
          expect(yield* scribe(elsewhere.app)((service) => service.record({}))).toEqual({
            status: "no_scribe",
          });
          expect(elsewhere.launches).toEqual([]);
          expect(elsewhere.keys).toEqual(["HKCU\\Software\\Classes\\scribe\\shell\\open\\command"]);

          // Where the link says, its folder named as the registry names it.
          yield* fs.makeDirectory(path.dirname(exe), { recursive: true });
          yield* fs.writeFileString(exe, "");
          const command = `"%UserProfile%${path.sep}Apps${path.sep}Scribe${path.sep}scribe-desktop.exe" "%1"`;
          const started = { at: "2026-08-12T14:30:22-04:00" };
          const scribeApp = fakeApp({
            registry: printed(command),
            answer: (args) =>
              Effect.as(
                args[0] === "--stop"
                  ? write({ active: false, last_ended: "2026-08-12T15:02:10-04:00" })
                  : write({ active: true, kind: "meeting", started: started.at, pid: process.pid }),
                true,
              ),
          });
          const service = scribe(scribeApp.app);
          yield* write({ active: false, last_ended: "2026-08-11T10:00:00-04:00" });
          expect(yield* service((one) => one.record({ inPerson: true }))).toEqual({
            status: "recording",
          });
          expect(yield* service((one) => one.record({}))).toEqual({
            status: "already_recording",
          });
          expect(yield* service((one) => one.stopRecording)).toEqual({ status: "stopped" });
          expect(yield* service((one) => one.stopRecording)).toEqual({ status: "not_recording" });
          expect(scribeApp.launches).toEqual([
            { exe, args: ["--record", "--in-person"] },
            { exe, args: ["--stop"] },
          ]);

          // A session a crashed Scribe left saying it records has to change to count.
          yield* write({ active: true, kind: "meeting", started: started.at, pid: DEAD });
          const launched = yield* Deferred.make<void>();
          const stuck = fakeApp({
            registry: printed(command),
            answer: () => Deferred.succeed(launched, undefined).pipe(Effect.as(true)),
          });
          const waiting = yield* scribe(stuck.app)((one) => one.record({})).pipe(Effect.forkScoped);
          yield* Deferred.await(launched);
          yield* TestClock.adjust(ScribeMeetings.SCRIBE_COMMAND_WAIT);
          expect(yield* Fiber.join(waiting)).toEqual({ status: "did_not_start" });
          started.at = "2026-08-12T16:00:00-04:00";
          expect(yield* service((one) => one.record({}))).toEqual({ status: "recording" });

          // An app that would not start.
          yield* write({ active: false });
          const broken = fakeApp({
            registry: printed(command),
            answer: () => Effect.succeed(false),
          });
          expect(yield* scribe(broken.app)((one) => one.record({}))).toEqual({
            status: "did_not_start",
          });
        }),
    );

    it.effect("finds Scribe's app where Mac and Linux keep it", () =>
      Effect.gen(function* () {
        const { fs, path, home, sessionFile, run } = yield* world;
        const install = Effect.fnUntraced(function* (file: string) {
          yield* fs.makeDirectory(path.dirname(file), { recursive: true });
          yield* fs.writeFileString(file, "");
          return file;
        });
        const { app, launches } = fakeApp({
          answer: () =>
            fs
              .writeFileString(sessionFile, JSON.stringify({ active: true, pid: process.pid }))
              .pipe(Effect.orDie, Effect.as(true)),
        });
        const record = (env: NodeJS.ProcessEnv, platform: NodeJS.Platform) =>
          run(
            Effect.flatMap(ScribeMeetings.ScribeMeetings, (service) => service.record({})),
            env,
            { platform, app },
          ).pipe(Effect.andThen(fs.remove(sessionFile)));

        const mac = yield* install(
          path.join(home, "Applications", "Scribe.app", "Contents", "MacOS", "scribe-desktop"),
        );
        yield* record({}, "darwin");
        const bin = yield* install(path.join(home, "bin", "scribe-desktop"));
        yield* record(
          { PATH: [path.join(home, "empty"), "relative", path.dirname(bin)].join(":") },
          "linux",
        );
        // On a Windows host the drive's colon splits PATH too, as Linux splits it.
        expect(launches.map(({ exe, args }) => ({ exe: path.resolve(exe), args }))).toEqual([
          { exe: mac, args: ["--record"] },
          { exe: bin, args: ["--record"] },
        ]);
      }),
    );
  });
});
