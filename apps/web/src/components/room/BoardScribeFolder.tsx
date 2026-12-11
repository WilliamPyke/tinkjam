import type { EnvironmentId } from "@t3tools/contracts";
import { useId, useState } from "react";

import { useEnvironment } from "~/state/environments";
import { serverEnvironment } from "~/state/server";
import { useAtomCommand } from "~/state/use-atom-command";

import { Button } from "../ui/button";
import { Input } from "../ui/input";

/**
 * Where the person can say which folder Scribe writes to on their computer, when Tinkjam did not
 * find it. Saved in that computer's own settings; a Tinkjam Sync that predates it shows nothing.
 */
export function BoardScribeFolder({
  computerId,
  onSaved,
}: {
  readonly computerId: EnvironmentId;
  /** Called once the computer took the folder, to look for meetings again. */
  readonly onSaved: () => void;
}) {
  const config = useEnvironment(computerId)?.serverConfig;
  const saved = config?.settings.scribeFolder ?? "";
  const [folder, setFolder] = useState(saved);
  const [saving, setSaving] = useState(false);
  const updateSettings = useAtomCommand(serverEnvironment.updateSettings, {
    reportFailure: true,
  });
  const id = useId();
  const unchanged = folder.trim() === saved;
  if (config?.environment.capabilities.scribeFolderSetting !== true) return null;

  const save = async () => {
    setSaving(true);
    const result = await updateSettings({
      environmentId: computerId,
      input: { patch: { scribeFolder: folder.trim() } },
    });
    setSaving(false);
    if (result._tag === "Success") onSaved();
  };
  return (
    <form
      className="mt-2 flex flex-col gap-2"
      data-scribe-folder
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <label htmlFor={id} className="text-sm font-medium">
        Your Scribe folder
      </label>
      <div className="flex min-w-0 gap-2">
        <Input
          id={id}
          className="min-w-0 flex-1"
          value={folder}
          placeholder="~/OneDrive/Documents/Scribe"
          spellCheck={false}
          onChange={(event) => setFolder(event.target.value)}
        />
        <Button type="submit" size="sm" variant="ghost" disabled={saving || unchanged}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </form>
  );
}
