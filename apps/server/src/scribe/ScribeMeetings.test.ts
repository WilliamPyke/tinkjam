import * as NodeServices from "@effect/platform-node/NodeServices";
import { describe, expect, it } from "@effect/vitest";
import * as HostProcess from "@t3tools/shared/HostProcess";
import { symlinksSupported } from "@t3tools/shared/testing/symlinks";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import * as TestClock from "effect/testing/TestClock";

import * as ScribeMeetings from "./ScribeMeetings.ts";

const idOf = (number: number) => `0192f3a1-0000-7000-8000-${String(number).padStart(12, "0")}`;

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

  const call = Effect.fn(function* (folder: string, input: Call = {}) {
    const dir = path.join(vault, folder);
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

  const run = <A, E>(
    use: Effect.Effect<A, E, ScribeMeetings.ScribeMeetings>,
    env: NodeJS.ProcessEnv = {},
  ) =>
    use.pipe(
      Effect.provide(ScribeMeetings.layer),
      Effect.provideService(HostProcess.HomeDirectory, home),
      Effect.provideService(HostProcess.Environment, env),
      Effect.provideService(HostProcess.Platform, "linux"),
    );
  const scribe = <A>(
    use: (service: ScribeMeetings.ScribeMeetings["Service"]) => Effect.Effect<A>,
  ) => run(Effect.flatMap(ScribeMeetings.ScribeMeetings, use));

  return { fs, path, home, vault, sessionFile, call, run, scribe };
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
        });
      }),
    );

    it.effect("lists calls newest first, from their frontmatter", () =>
      Effect.gen(function* () {
        const { fs, path, vault, call, scribe } = yield* world;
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
        yield* call("2026-08-12-meeting-1900", {
          id: idOf(3),
          created: "2026-08-12T19:00:00-04:00",
        });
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
        const { fs, path, vault, call, scribe } = yield* world;
        yield* call("2026-08-12-long", {
          id: idOf(1),
          duration: "7200",
          // A finished marker far past the frontmatter is the transcript's words, not its state.
          said: `${"x".repeat(3_000_000)}\n---\nduration_s: 1\n`,
        });
        // Not a whole number of seconds: not finished.
        yield* call("2026-08-11-torn", { id: idOf(2), duration: "12.5" });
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

        // A config this cannot read names nothing: the default folder stands.
        yield* fs.writeFileString(config, '[output]\nfile_dir = "C:\\q\\notes"\n');
        expect(yield* ids()).toEqual([idOf(1)]);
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
          pid: 1,
          pending_stop: null,
          something_new: [1, 2],
        });
        expect(yield* session).toMatchObject({
          found: true,
          recording: true,
          meeting: { meetingId: idOf(1), title: "Pricing sync", finished: false },
        });

        // A dictation is not a meeting; an earlier Scribe said `mode`.
        yield* write({ active: true, kind: "dictation", file: path.join(dir, "notes.md") });
        expect(yield* session).toEqual({ found: true, recording: false, meeting: null });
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
          expect(yield* session).toEqual({ found: true, recording: false, meeting: null });
        }

        // Half a file, or something that is not a session.
        yield* fs.writeFileString(sessionFile, '{"active": tr');
        expect(yield* session).toEqual({ found: true, recording: false, meeting: null });
        yield* fs.writeFileString(sessionFile, '{"active": "yes"}');
        expect(yield* session).toEqual({ found: true, recording: false, meeting: null });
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
        }>();
        const listening = yield* scribe((service) =>
          service.sessionChanges.pipe(
            Stream.runForEach((state) =>
              Queue.offer(seen, { recording: state.recording, enhanced: state.meeting?.enhanced }),
            ),
          ),
        ).pipe(Effect.forkScoped);
        expect(yield* Queue.take(seen)).toEqual({ recording: true, enhanced: false });

        // Nothing changed: nothing is said.
        yield* TestClock.adjust(ScribeMeetings.SCRIBE_SESSION_POLL);
        yield* write({ active: false, last_file: transcript, last_ended: "2026-08-12T15:02:10Z" });
        yield* TestClock.adjust(ScribeMeetings.SCRIBE_SESSION_POLL);
        expect(yield* Queue.take(seen)).toEqual({ recording: false, enhanced: false });

        // The enhanced note arriving later is a change too.
        yield* fs.writeFileString(path.join(dir, "enhanced.md"), ENHANCED);
        yield* TestClock.adjust(ScribeMeetings.SCRIBE_SESSION_POLL);
        expect(yield* Queue.take(seen)).toEqual({ recording: false, enhanced: true });

        yield* Fiber.interrupt(listening);
        yield* write({ active: true, kind: "meeting", file: transcript });
        yield* TestClock.adjust("5 minutes");
        expect(yield* Queue.size(seen)).toBe(0);
      }),
    );
  });
});
