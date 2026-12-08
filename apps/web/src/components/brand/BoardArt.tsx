import {
  ArrowUpIcon,
  BotIcon,
  CheckIcon,
  CircleDashedIcon,
  CircleIcon,
  HandIcon,
  LayoutGridIcon,
  LinkIcon,
  ListIcon,
  MousePointer2Icon,
  ShieldIcon,
  StickyNoteIcon,
} from "lucide-react";
import { ProviderDriverKind } from "@t3tools/contracts";
import type { ReactNode } from "react";

import { cn } from "~/lib/utils";

import { ProviderInstanceIcon } from "../chat/ProviderInstanceIcon";
import { ART_AGENTS } from "./agentArt";

const driverOf = (name: string) =>
  ProviderDriverKind.make(ART_AGENTS.find((agent) => agent.name === name)?.driver ?? "codex");

function Person({ initial, tone }: { readonly initial: string; readonly tone: string }) {
  return (
    <span
      className={cn(
        "grid size-4 shrink-0 place-items-center rounded-full text-4xs font-medium text-white",
        tone,
      )}
    >
      {initial}
    </span>
  );
}

function Note({
  paint,
  by,
  tone,
  className,
  children,
}: {
  readonly paint: string;
  readonly by: string;
  readonly tone: string;
  readonly className?: string;
  readonly children: ReactNode;
}) {
  return (
    <div
      className={cn(
        "flex h-27 w-34 shrink-0 flex-col rounded-md p-2.5 text-2xs leading-snug text-paint-ink",
        paint,
        className,
      )}
    >
      {children}
      <span className="mt-auto flex items-center gap-1.5 text-paint-ink-muted">
        <Person initial={by.charAt(0)} tone={tone} />
        {by}
      </span>
    </div>
  );
}

function Task({
  title,
  priority,
  due,
  tone,
  started = false,
}: {
  readonly title: string;
  readonly priority: string;
  readonly due: string;
  readonly tone: string;
  readonly started?: boolean;
}) {
  return (
    <div className="flex items-start gap-2 rounded-lg bg-card px-2.5 py-2 ring-1 ring-board-hairline">
      {started ? (
        <CircleDashedIcon className="mt-0.5 size-3 shrink-0 text-primary" />
      ) : (
        <CircleIcon className="mt-0.5 size-3 shrink-0 text-faint" />
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="truncate text-2xs font-medium text-foreground">{title}</span>
        <span className="font-mono text-3xs text-faint">
          {priority} · {due}
        </span>
      </span>
      <Person initial={tone === "bg-person-2" ? "J" : "A"} tone={tone} />
    </div>
  );
}

function AgentBox({
  owner,
  agent,
  model,
  may,
  waiting = false,
  children,
  ask,
}: {
  readonly owner: string;
  readonly agent: string;
  /** Where it runs, under its name. */
  readonly model: string;
  readonly may: string;
  readonly waiting?: boolean;
  readonly children: ReactNode;
  readonly ask: string;
}) {
  return (
    <div
      className={cn(
        "flex flex-col gap-2 rounded-xl bg-card p-2.5 ring-1",
        waiting ? "ring-wait" : "ring-board-hairline",
      )}
    >
      <div className="flex items-center gap-2">
        <span className="grid size-5 shrink-0 place-items-center rounded-md bg-board-sunken">
          <ProviderInstanceIcon
            driverKind={driverOf(agent)}
            displayName={agent}
            showBadge={false}
            iconClassName="size-3"
          />
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-2xs leading-tight font-medium text-foreground">
            {owner}'s {agent}
          </span>
          <span className="font-mono text-3xs leading-tight text-faint">{model}</span>
        </span>
        <span className="flex shrink-0 items-center gap-1 rounded-sm px-1 py-0.5 text-3xs text-quiet ring-1 ring-board-hairline">
          <ShieldIcon className="size-2.5" />
          {may}
        </span>
      </div>
      {children}
      <div className="flex h-6 items-center rounded-md bg-board-sunken ps-2 pe-1 text-3xs text-faint ring-1 ring-board-hairline">
        <span className="flex-1 truncate">{ask}</span>
        <span className="grid size-4 place-items-center rounded-sm bg-card">
          <ArrowUpIcon className="size-2.5" />
        </span>
      </div>
    </div>
  );
}

const Step = ({ icon, children }: { readonly icon: ReactNode; readonly children: ReactNode }) => (
  <span className="flex items-center gap-1.5 text-3xs text-body [&>svg]:size-2.5 [&>svg]:shrink-0">
    {icon}
    <span className="min-w-0 flex-1 truncate">{children}</span>
  </span>
);

/**
 * The picture half of sign-in: a board drawn in code, with a team's notes and tasks and three
 * people's agents, one of them waiting for its person. An illustration, not product state, and
 * hidden from assistive tech but for one line saying what it shows.
 */
export function BoardArt() {
  return (
    <aside className="relative isolate hidden overflow-hidden bg-background min-[900px]:block">
      <p className="sr-only">A team's board, with their notes, their tasks and three agents.</p>
      <div aria-hidden className="pointer-events-none absolute inset-0 select-none">
        <p className="absolute top-16 left-18 font-mono text-2xs text-faint">
          A board for a team: 4 people, 3 agents
        </p>
        <div className="absolute top-28 bottom-24 left-18 flex w-220 flex-col overflow-hidden rounded-xl bg-board-canvas ring-1 ring-board-ring-strong">
          <div className="flex h-9 shrink-0 items-center gap-2 border-b border-rule bg-sidebar px-3 text-2xs">
            <span className="text-faint">Boards</span>
            <span className="text-faint">/</span>
            <span className="font-medium text-foreground">Checkout redesign</span>
            <span className="ms-3 flex items-center rounded-md p-0.5 ring-1 ring-board-hairline">
              <span className="flex items-center gap-1 rounded-sm bg-hover px-1.5 py-0.5 text-foreground">
                <LayoutGridIcon className="size-2.5" />
                Board
              </span>
              <span className="flex items-center gap-1 px-1.5 py-0.5 text-faint">
                <ListIcon className="size-2.5" />
                Plan
              </span>
            </span>
          </div>
          <div className="relative min-h-0 flex-1 brand-art-canvas">
            <div className="absolute top-12 -left-8 flex w-76 flex-col gap-2 rounded-xl p-3 ring-1 ring-board-hairline">
              <div className="flex gap-2">
                <Note paint="bg-paint-pink" by="Arjun" tone="bg-person-3">
                  Testers expect Apple Pay on the first step, not the last
                </Note>
                <Note paint="bg-paint-blue" by="Jonas" tone="bg-person-2">
                  The delivery slot picker feels like a second checkout
                </Note>
              </div>
              <div className="flex gap-2">
                <Note paint="bg-paint-green" by="Mira" tone="bg-person-1">
                  Idea: show the saving the moment a code is typed
                </Note>
                <div className="flex h-9 flex-1 items-center gap-2 self-start rounded-lg bg-card px-2 ring-1 ring-board-hairline">
                  <LinkIcon className="size-3 shrink-0 text-quiet" />
                  <span className="flex min-w-0 flex-col">
                    <span className="truncate text-2xs leading-tight font-medium text-foreground">
                      Checkout, live
                    </span>
                    <span className="truncate font-mono text-3xs leading-tight text-faint">
                      example.com/checkout
                    </span>
                  </span>
                </div>
              </div>
            </div>
            <div className="absolute top-86 left-3 flex w-64 flex-col gap-2 rounded-xl p-3 ring-1 ring-board-hairline">
              <Task
                title="One-page checkout prototype"
                priority="Urgent"
                due="Tue 15 Dec"
                tone="bg-person-2"
                started
              />
              <Task
                title="Test Apple Pay on step one"
                priority="Medium"
                due="Thu 17 Dec"
                tone="bg-person-3"
              />
            </div>
            <span className="absolute top-58 left-62 flex items-start gap-0.5">
              <MousePointer2Icon className="size-3.5 fill-person-4 text-person-4" />
              <span className="mt-3 rounded-sm bg-person-4 px-1.5 py-0.5 text-3xs font-medium text-white">
                Jonas
              </span>
            </span>
            <div className="absolute top-8 left-84 flex w-64 flex-col gap-4">
              <AgentBox
                owner="Jonas"
                agent="Codex"
                model="on Jonas's computer"
                may="Edits files"
                ask="Suggest something"
              >
                <span className="flex flex-col gap-1">
                  <Step icon={<CircleDashedIcon className="text-primary" />}>
                    <span className="font-medium text-foreground">
                      Building the one-page checkout
                    </span>
                  </Step>
                  <Step icon={<CheckIcon className="text-faint" />}>
                    Read 4 tasks in This sprint
                  </Step>
                  <Step icon={<CheckIcon className="text-faint" />}>Wrote CheckoutPage.tsx</Step>
                </span>
              </AgentBox>
              <AgentBox
                owner="Mira"
                agent="Claude"
                model="on Mira's computer"
                may="Asks first"
                waiting
                ask="Ask Claude"
              >
                <div className="flex flex-col gap-1.5 rounded-lg bg-wait-soft p-2">
                  <span className="flex items-center gap-1.5 text-3xs font-medium text-wait-foreground">
                    <HandIcon className="size-2.5 shrink-0" />
                    Waiting for you to approve
                  </span>
                  <span className="text-2xs font-medium text-foreground">Change 4 files</span>
                  <span className="flex items-center gap-1.5">
                    <span className="rounded-sm bg-wait px-1.5 py-0.5 text-3xs font-medium text-wait-ink">
                      Approve
                    </span>
                    <span className="rounded-sm px-1.5 py-0.5 text-3xs text-body ring-1 ring-board-hairline">
                      Decline
                    </span>
                  </span>
                </div>
              </AgentBox>
              <AgentBox
                owner="Arjun"
                agent="Grok"
                model="on Arjun's computer"
                may="Asks first"
                ask="Suggest something"
              >
                <Step icon={<CheckIcon className="text-success-foreground" />}>
                  Summarised 12 tester calls
                </Step>
              </AgentBox>
            </div>
            <div className="absolute bottom-3 left-84 flex items-center gap-1 rounded-lg bg-card p-1 ring-1 ring-board-hairline">
              <span className="grid size-6 place-items-center rounded-md bg-accent-tint text-accent-text">
                <MousePointer2Icon className="size-3" />
              </span>
              <span className="grid size-6 place-items-center text-quiet">
                <StickyNoteIcon className="size-3" />
              </span>
              <span className="grid size-6 place-items-center text-quiet">
                <CheckIcon className="size-3" />
              </span>
              <span className="grid size-6 place-items-center text-quiet">
                <LinkIcon className="size-3" />
              </span>
              <span className="flex h-6 items-center gap-1 rounded-md bg-foreground px-2 text-3xs font-medium text-background">
                <BotIcon className="size-3" />
                Agent
              </span>
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
