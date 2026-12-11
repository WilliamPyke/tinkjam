import * as Schema from "effect/Schema";
import { XIcon } from "lucide-react";
import { useState } from "react";

import { getLocalStorageItem, setLocalStorageItem } from "~/hooks/useLocalStorage";
import { useHasComputer } from "~/state/environments";

import { openConnectComputer } from "../ConnectComputerDialog";
import { SYNC_NEEDS_AGENT } from "../connect/syncSteps";
import { Alert, AlertAction, AlertDescription, AlertTitle } from "../ui/alert";
import { Button } from "../ui/button";

// Per browser: the person said no thanks; the sidebar still offers it.
const DISMISSED_KEY = "t3code:connect-computer-nudge-dismissed:v1";

const readDismissed = () => {
  try {
    return getLocalStorageItem(DISMISSED_KEY, Schema.Boolean) === true;
  } catch {
    return false;
  }
};

/** On the boards home until a computer is connected: the way to Tinkjam Sync, one click away. */
export function ConnectComputerNudge() {
  const hasComputer = useHasComputer();
  const [dismissed, setDismissed] = useState(readDismissed);
  if (hasComputer || dismissed) return null;
  return (
    <Alert data-connect-computer-nudge>
      <AlertTitle>Connect your computer</AlertTitle>
      <AlertDescription>{SYNC_NEEDS_AGENT}</AlertDescription>
      <AlertAction>
        <Button size="sm" onClick={openConnectComputer}>
          Get Tinkjam Sync
        </Button>
        <Button
          size="icon-sm"
          variant="ghost"
          aria-label="Hide this"
          title="Hide this"
          onClick={() => {
            setDismissed(true);
            try {
              setLocalStorageItem(DISMISSED_KEY, true, Schema.Boolean);
            } catch {}
          }}
        >
          <XIcon />
        </Button>
      </AlertAction>
    </Alert>
  );
}
