import * as Cause from "effect/Cause";
import { expect, it } from "vite-plus/test";

import { syncLacksMethod } from "./boardVoiceLink.logic";

it("tells a Tinkjam Sync that predates a method from a computer that is only away", () => {
  expect(syncLacksMethod(Cause.die("Unknown request tag: boardVoice.start"))).toBe(true);
  expect(syncLacksMethod(Cause.die(new Error("Unknown request tag: boardVoice.start")))).toBe(true);
  // A dropped connection, a refusal, a cancelled call and any other defect say nothing of its age.
  expect(syncLacksMethod(Cause.fail({ _tag: "RpcClientError", message: "socket closed" }))).toBe(
    false,
  );
  expect(syncLacksMethod(Cause.fail(new Error("Unknown request tag: x")))).toBe(false);
  expect(syncLacksMethod(Cause.interrupt())).toBe(false);
  expect(syncLacksMethod(Cause.die("out of memory"))).toBe(false);
});
