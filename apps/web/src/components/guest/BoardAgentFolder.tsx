import type { ScopedThreadRef } from "@t3tools/contracts";
import { FolderIcon } from "lucide-react";
import { useState } from "react";

import { useProjects, useQuietThreadShell } from "~/state/entities";

import { Button } from "../ui/button";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

const stopPointer = (event: { stopPropagation: () => void }) => event.stopPropagation();

/**
 * The folder the person's own agent works in, beside a box's model. Pressing it brings the agent
 * again, in a folder picked then: the folder is chosen as an agent comes.
 */
export function BoardAgentFolder({
  shown,
  onChange,
}: {
  readonly shown: ScopedThreadRef;
  readonly onChange: () => Promise<void>;
}) {
  const shell = useQuietThreadShell(shown);
  const project = useProjects().find(
    (entry) => entry.environmentId === shown.environmentId && entry.id === shell?.projectId,
  );
  const [busy, setBusy] = useState(false);
  if (shell === null) return null;
  const name = project === undefined || project.isScratch === true ? "No folder" : project.title;
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            size="xs"
            variant="ghost-muted"
            className="min-w-0 shrink"
            aria-label={`Folder: ${name}. Change folder`}
            disabled={busy}
            onPointerDown={stopPointer}
            onClick={async () => {
              setBusy(true);
              await onChange();
              setBusy(false);
            }}
            data-agent-folder
          />
        }
      >
        <FolderIcon />
        <span className="max-w-24 truncate">{name}</span>
      </TooltipTrigger>
      <TooltipPopup side="top">
        {shell.branch === null ? "" : `On the branch ${shell.branch}. `}Change folder
      </TooltipPopup>
    </Tooltip>
  );
}
