import {
  AuthOrchestrationOperateScope,
  managedRuntimeModeDenial,
  type RuntimeMode,
  type ScopedThreadRef,
} from "@t3tools/contracts";
import { LockIcon, PenLineIcon, ShieldOffIcon, SparklesIcon } from "lucide-react";
import { useState } from "react";

import { useManagedPolicy } from "~/state/managedPolicy";
import { useQuietThreadShell } from "~/state/entities";
import { useEnvironmentProviders } from "~/state/environments";
import { useEnvironmentScope } from "~/state/session";
import { threadEnvironment } from "~/state/threads";
import { useAtomCommand } from "~/state/use-atom-command";

import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "../ui/alert-dialog";
import { Button } from "../ui/button";
import { Menu, MenuPopup, MenuRadioGroup, MenuRadioItem, MenuTrigger } from "../ui/menu";
import { toastManager } from "../ui/toast";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { BOARD_ACCESS_LABELS, boardAccessMenu } from "./boardAccess.logic";

const ACCESS_ICONS = {
  "approval-required": LockIcon,
  "auto-accept-edits": PenLineIcon,
  auto: SparklesIcon,
  "full-access": ShieldOffIcon,
} as const;

const stopPointer = (event: { stopPropagation: () => void }) => event.stopPropagation();

/**
 * What the person's own agent may do on their computer, beside a box's model, and the way to
 * change it. Changing it changes every thread of their agent on this board, on their computer,
 * so a new box starts with it too. Only the person whose agent it is ever gets this control.
 */
export function BoardAgentAccess({
  shown,
  threads,
}: {
  /** The thread whose access the box runs with: its own, or the board's while it has none. */
  readonly shown: ScopedThreadRef;
  /** Every thread of this person's agent on the board, on the computer that runs them. */
  readonly threads: ReadonlyArray<ScopedThreadRef>;
}) {
  const shell = useQuietThreadShell(shown);
  const providers = useEnvironmentProviders().get(shown.environmentId);
  const policy = useManagedPolicy(shown.environmentId);
  const canChange = useEnvironmentScope(shown.environmentId, AuthOrchestrationOperateScope);
  const setRuntimeMode = useAtomCommand(threadEnvironment.setRuntimeMode, {
    reportFailure: false,
  });
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  if (shell === null) return null;
  const supported = providers?.find(
    (provider) => provider.instanceId === shell.modelSelection.instanceId,
  )?.supportedRuntimeModes;
  const menu = boardAccessMenu({ mode: shell.runtimeMode, supported, policy });
  const current = BOARD_ACCESS_LABELS[menu.shown];
  const Icon = ACCESS_ICONS[menu.shown];

  const apply = async (mode: RuntimeMode) => {
    setBusy(true);
    const results = await Promise.all(
      threads.map((ref) =>
        setRuntimeMode({
          environmentId: ref.environmentId,
          input: { threadId: ref.threadId, runtimeMode: mode },
        }),
      ),
    );
    setBusy(false);
    if (results.some((result) => result._tag === "Failure")) {
      toastManager.add({
        type: "error",
        title: "Could not change what your agent may do",
        description: "Check that your computer is connected, then try again.",
      });
    }
  };

  return (
    <>
      <Menu>
        <Tooltip>
          <TooltipTrigger
            render={
              <MenuTrigger
                render={
                  <Button
                    size="xs"
                    variant="ghost-muted"
                    className="min-w-0 shrink"
                    aria-label={`Your agent: ${current.label}`}
                    disabled={busy || !canChange}
                    onPointerDown={stopPointer}
                  />
                }
              />
            }
          >
            {/* Full access is marked in red: the agent runs without asking. */}
            <Icon className={menu.shown === "full-access" ? "text-board-danger" : undefined} />
            <span className="truncate">{current.label}</span>
          </TooltipTrigger>
          <TooltipPopup side="top">{current.description}</TooltipPopup>
        </Tooltip>
        <MenuPopup align="start" side="top" onPointerDown={stopPointer}>
          {menu.blocked ? (
            <p className="max-w-64 px-2 py-1.5 text-xs font-medium text-foreground">
              {managedRuntimeModeDenial(policy, shell.runtimeMode)} Pick one below so your agent can
              work.
            </p>
          ) : null}
          <MenuRadioGroup
            value={shell.runtimeMode}
            onValueChange={(mode: RuntimeMode) => {
              if (mode === shell.runtimeMode) return;
              if (mode === "full-access") setConfirming(true);
              else void apply(mode);
            }}
          >
            {menu.choices.map((mode) => {
              const ChoiceIcon = ACCESS_ICONS[mode];
              return (
                <MenuRadioItem key={mode} value={mode}>
                  <span className="flex items-start gap-2 py-0.5">
                    <ChoiceIcon className="mt-0.5" />
                    <span className="flex max-w-60 flex-col">
                      <span>{BOARD_ACCESS_LABELS[mode].label}</span>
                      <span className="text-xs text-muted-foreground">
                        {BOARD_ACCESS_LABELS[mode].description}
                      </span>
                    </span>
                  </span>
                </MenuRadioItem>
              );
            })}
          </MenuRadioGroup>
        </MenuPopup>
      </Menu>
      <AlertDialog open={confirming} onOpenChange={setConfirming}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Give your agent full access?</AlertDialogTitle>
            <AlertDialogDescription>
              Your agent can run any command and change any file on your computer without asking.
              Cards other people write on this board reach it when you press Send.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="outline" size="sm" />}>
              Cancel
            </AlertDialogClose>
            <Button
              size="sm"
              variant="destructive"
              disabled={busy}
              onClick={() => {
                setConfirming(false);
                void apply("full-access");
              }}
            >
              Give full access
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </>
  );
}
