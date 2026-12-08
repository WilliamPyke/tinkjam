import { createScribeEnvironmentAtoms } from "@t3tools/client-runtime/state/scribe";

import { connectionAtomRuntime } from "../connection/runtime";

export const scribeEnvironment = createScribeEnvironmentAtoms(connectionAtomRuntime);
