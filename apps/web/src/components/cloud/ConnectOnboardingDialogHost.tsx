import { lazy, Suspense } from "react";

import { hasCloudPublicConfig } from "~/cloud/publicConfig";
import { isElectron } from "~/env";

import { ThisComputerAutoConnect } from "../connect/ThisComputer";

const ConfiguredConnectOnboardingDialog = lazy(() =>
  import("./ConnectOnboardingDialog").then((module) => ({
    default: module.ConfiguredConnectOnboardingDialog,
  })),
);

export function ConnectOnboardingDialog() {
  if (!hasCloudPublicConfig()) return null;
  // The desktop app connects its own computer after sign-in and has no setup steps to walk through.
  if (isElectron) return <ThisComputerAutoConnect />;

  return (
    <Suspense fallback={null}>
      <ConfiguredConnectOnboardingDialog />
    </Suspense>
  );
}
