import * as NodeServices from "@effect/platform-node/NodeServices";
import { assert, it } from "@effect/vitest";
import type { ManagedPolicyDocument } from "@t3tools/contracts";
import * as RelayTracing from "@t3tools/shared/relayTracing";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import { FetchHttpClient } from "effect/http";

import * as ServerConfig from "../config.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import { ServerSettingsService } from "../serverSettings.ts";
import { layerFollowSetting, relayLayer, RelayTracingSwitch } from "./relayTracing.ts";

const telemetryOff: ManagedPolicyDocument = {
  schemaVersion: 1,
  organization: "Example Corp",
  limits: { telemetry: false },
};

const relayTracing = (policy?: ManagedPolicyDocument, relayTracingEnabled = true) =>
  layerFollowSetting.pipe(
    Layer.provideMerge(
      relayLayer(
        { serviceName: "t3code-server", runtime: "node", client: "environment-server" },
        { tracesUrl: "https://traces.example.com", tracesDataset: "relay", tracesToken: "token" },
        false,
      ),
    ),
    Layer.provide(ServerSettingsService.layerTest({ relayTracingEnabled })),
    Layer.provide(ManagedPolicy.layerTest(policy)),
    Layer.provide(
      ServerConfig.layerTest(process.cwd(), { prefix: "t3-relay-tracing-" }).pipe(
        Layer.provide(NodeServices.layer),
      ),
    ),
    Layer.provide(FetchHttpClient.layer),
  );

const tracing = Effect.map(RelayTracing.currentRelayClientTracer, Option.isSome);

it.effect("a policy with telemetry off stops relay tracing to T3 Connect", () =>
  Effect.gen(function* () {
    assert.isTrue(yield* tracing.pipe(Effect.provide(relayTracing())));
    const underPolicy = Effect.gen(function* () {
      (yield* RelayTracingSwitch).set(true);
      return yield* tracing;
    });
    assert.isFalse(yield* underPolicy.pipe(Effect.provide(relayTracing(telemetryOff))));
  }),
);

it.effect(
  "relay tracing starts from the machine's setting and stops at once when switched off",
  () =>
    Effect.gen(function* () {
      assert.isFalse(yield* tracing.pipe(Effect.provide(relayTracing(undefined, false))));
      yield* Effect.gen(function* () {
        assert.isTrue(yield* tracing);
        (yield* RelayTracingSwitch).set(false);
        assert.isFalse(yield* tracing);
      }).pipe(Effect.provide(relayTracing()));
    }),
);
