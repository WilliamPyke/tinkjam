import * as Effect from "effect/Effect";
import * as Path from "effect/Path";

// Tinkjam's own folder: a T3 Code profile on the same computer is never read or copied.
export const resolveUserDataPath = Effect.fn("desktop.userData.resolveUserDataPath")(
  function* (input: { readonly appDataDirectory: string; readonly isDevelopment: boolean }) {
    const path = yield* Path.Path;
    return path.join(
      input.appDataDirectory,
      input.isDevelopment ? "tinkjam-desktop-dev" : "tinkjam-desktop",
    );
  },
);
