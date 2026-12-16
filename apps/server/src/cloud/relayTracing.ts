import {
  nodeProcessRuntimeAttributes,
  processServiceInstanceId,
} from "@t3tools/shared/observability";
import * as RelayTracing from "@t3tools/shared/relayTracing";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import * as ServerConfig from "../config.ts";
import * as ManagedPolicy from "../policy/ManagedPolicy.ts";
import { ServerSettingsService } from "../serverSettings.ts";
import { resolveRelayClientTracingConfig } from "./publicConfig.ts";

const relayClientTracingConfig = resolveRelayClientTracingConfig();

/** Whether this process has somewhere to send relay traces and its environment allows it. */
export const relayTracingConfigured = relayClientTracingConfig !== null;

/** Turns relay tracing on and off while the process runs. */
export class RelayTracingSwitch extends Context.Service<
  RelayTracingSwitch,
  { readonly set: (on: boolean) => void }
>()("t3/cloud/relayTracing/RelayTracingSwitch") {}

/** Relay traces leave the machine for T3 Connect, so a policy with `telemetry: false` stops them. */
export const relayLayer = (
  resource: Omit<RelayTracing.RelayClientTracingResource, "serviceInstanceId">,
  tracingConfig = relayClientTracingConfig,
  initiallyOn = true,
) =>
  Layer.unwrap(
    Effect.gen(function* () {
      const config = yield* ServerConfig.ServerConfig;
      const policy = yield* ManagedPolicy.ManagedPolicy;
      let on = initiallyOn;
      return Layer.mergeAll(
        RelayTracing.layer(
          ManagedPolicy.deniedBy(policy, "telemetry") === undefined ? tracingConfig : null,
          {
            ...resource,
            serviceInstanceId: processServiceInstanceId(config.otelEnvironment.resourceAttributes),
          },
        ),
        Layer.succeed(RelayTracing.RelayClientTracingOn, () => on),
        Layer.succeed(RelayTracingSwitch, {
          set: (next) => {
            on = next;
          },
        }),
      );
    }),
  );

/** Follows the machine's `relayTracingEnabled` setting, so a change applies without a restart. */
export const layerFollowSetting = Layer.effectDiscard(
  Effect.gen(function* () {
    const settings = yield* ServerSettingsService;
    const relaySwitch = yield* RelayTracingSwitch;
    const changes = yield* settings.subscribeChanges;
    relaySwitch.set(
      yield* settings.getSettings.pipe(
        Effect.map((current) => current.relayTracingEnabled),
        Effect.orElseSucceed(() => false),
      ),
    );
    yield* Effect.forkScoped(
      Stream.runForEach(changes, (current) =>
        Effect.sync(() => relaySwitch.set(current.relayTracingEnabled)),
      ),
    );
  }),
);

export const layerHeadlessRelayClient = relayLayer({
  serviceName: "t3code-server",
  runtime: "node",
  attributes: nodeProcessRuntimeAttributes(),
  client: "headless-cli",
});

// Off until `layerFollowSetting` has read the machine's setting.
export const layerServerRelayBroker = relayLayer(
  {
    serviceName: "t3code-server",
    runtime: "node",
    attributes: nodeProcessRuntimeAttributes(),
    client: "environment-server",
    component: "relay-broker",
  },
  relayClientTracingConfig,
  false,
);
