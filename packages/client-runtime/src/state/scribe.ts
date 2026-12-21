import { WS_METHODS } from "@t3tools/contracts";
import type { Atom } from "effect/reactivity";

import type { EnvironmentRegistry } from "../connection/registry.ts";
import {
  createEnvironmentRpcCommand,
  createEnvironmentRpcSubscriptionAtomFamily,
} from "./runtime.ts";

/** The person's meetings in Scribe on one of their computers. Each read asks that computer. */
export function createScribeEnvironmentAtoms<R, E>(
  runtime: Atom.AtomRuntime<EnvironmentRegistry | R, E>,
) {
  return {
    listMeetings: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:scribe:list-meetings",
      tag: WS_METHODS.scribeListMeetings,
    }),
    readMeeting: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:scribe:read-meeting",
      tag: WS_METHODS.scribeReadMeeting,
    }),
    readSharedNote: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:scribe:read-shared-note",
      tag: WS_METHODS.scribeReadSharedNote,
    }),
    // Runs the person's own agent once, with every tool off, on that computer.
    updateLiveNotes: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:scribe:update-live-notes",
      tag: WS_METHODS.scribeUpdateLiveNotes,
    }),
    // Only on the person's own press: Scribe records their microphone on that computer.
    record: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:scribe:record",
      tag: WS_METHODS.scribeRecord,
    }),
    stopRecording: createEnvironmentRpcCommand(runtime, {
      label: "environment-data:scribe:stop-recording",
      tag: WS_METHODS.scribeStopRecording,
    }),
    // The computer reads Scribe's session file only while this is mounted.
    session: createEnvironmentRpcSubscriptionAtomFamily(runtime, {
      label: "environment-data:scribe:session",
      tag: WS_METHODS.subscribeScribeSession,
    }),
  };
}
