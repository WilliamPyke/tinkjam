import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Path from "effect/Path";

import { resolveUserDataPath } from "./DesktopUserData.ts";

it.effect.each(["t3code", "t3code-v2", "T3 Code (Alpha)"])(
  "leaves a T3 Code profile in %s alone",
  (sourceName) =>
    Effect.gen(function* () {
      const fs = yield* FileSystem.FileSystem;
      const path = yield* Path.Path;
      const directory = yield* fs.makeTempDirectoryScoped({ prefix: "tinkjam-profile-" });
      const source = path.join(directory, sourceName);
      yield* fs.makeDirectory(source, { recursive: true });
      yield* fs.writeFileString(path.join(source, "Local State"), "T3 Code's keys");

      const userData = yield* resolveUserDataPath({
        appDataDirectory: directory,
        isDevelopment: false,
      });

      assert.equal(userData, path.join(directory, "tinkjam-desktop"));
      assert.isFalse(yield* fs.exists(userData));
      assert.deepEqual(yield* fs.readDirectory(source), ["Local State"]);
    }).pipe(Effect.scoped, Effect.provide(NodeServices.layer)),
);
