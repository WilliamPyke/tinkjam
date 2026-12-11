import { EnvironmentId, ThreadId } from "@t3tools/contracts";
import { useSyncExternalStore } from "react";
import { expect, it, vi } from "vite-plus/test";
import { page, userEvent } from "vite-plus/test/browser";

import { act, render } from "../../../test/render";
import type { WaitingAgent } from "./agentWaiting.logic";
import { AgentListedInCode, AgentWaitingBar, AgentWaitingSignals } from "./AgentWaiting";

const waitingStore = vi.hoisted(() => {
  let waiting: ReadonlyArray<unknown> = [];
  const listeners = new Set<() => void>();
  return {
    get: () => waiting,
    set: (next: ReadonlyArray<unknown>) => {
      waiting = next;
      for (const listener of listeners) listener();
    },
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
  };
});

vi.mock("~/state/agentWaiting", () => ({
  useWaitingAgents: () => useSyncExternalStore(waitingStore.subscribe, waitingStore.get),
  useAgentPlaces: () => PLACES,
  setAgentPlaces: () => {},
}));
// The request itself reads the agent's computer; here it only says which one it shows.
vi.mock("./RoomBoardThreadBox", () => ({
  BoxApproval: ({ threadRef }: { readonly threadRef: { readonly threadId: string } }) => (
    <p>Request of {threadRef.threadId}</p>
  ),
}));

const PLACES = new Map([["own\u0000box-thread", { name: "Research box", open: null }]]);

const agent = (threadId: string, wants: WaitingAgent["wants"]): WaitingAgent => ({
  key: `own\u0000${threadId}`,
  environmentId: EnvironmentId.make("own"),
  threadId: ThreadId.make(threadId),
  title: "Untitled",
  wants,
  requestId: `request-${threadId}`,
  since: "2026-12-04T10:00:00.000Z",
});

const setup = (waiting: ReadonlyArray<WaitingAgent>) => {
  waitingStore.set(waiting);
  document.title = "Board · Tinkjam";
};

it("says which agent waits and what for, until it is answered anywhere", async () => {
  setup([agent("box-thread", "command"), agent("other", "question")]);
  await using screen = await render(
    <>
      <AgentWaitingSignals />
      <AgentWaitingBar />
    </>,
  );
  await expect
    .element(screen.getByRole("status"))
    .toHaveTextContent("Research box wants to run a command and 1 more");
  expect(document.title).toMatch(/^Needs you \(2\) · /);
  await userEvent.click(screen.getByRole("button", { name: "Review" }));
  await expect.element(screen.getByText("Request of box-thread")).toBeVisible();
  await expect.element(screen.getByText("Untitled asks you a question")).toBeVisible();
  // Under the slide editor the board cannot show the box, so the bar does not offer to go there.
  await expect
    .element(screen.getByRole("region", { name: "Research box" }).getByRole("button"))
    .not.toBeInTheDocument();

  await act(() => waitingStore.set([]));
  await expect.element(screen.getByRole("status")).not.toBeInTheDocument();
  expect(document.title).not.toMatch(/Needs you/);
});

it("leaves an agent the open Code view lists to that view, which marks it there", async () => {
  setup([agent("box-thread", "command"), agent("other", "question")]);
  const bar = (listed: boolean) => (
    <>
      {listed ? <AgentListedInCode threadKey={agent("box-thread", "command").key} /> : null}
      <AgentWaitingBar />
    </>
  );
  await using screen = await render(bar(true));
  await expect.element(screen.getByText("Untitled")).toBeVisible();
  await expect.element(screen.getByText("Research box")).not.toBeInTheDocument();
  await screen.rerender(bar(false));
  await expect
    .element(screen.getByRole("status"))
    .toHaveTextContent("Research box wants to run a command and 1 more");
});

it("shows one bar: the full-screen editor's, over the app's", async () => {
  setup([agent("other", "file-change")]);
  await using _screen = await render(
    <>
      <AgentWaitingBar />
      <div data-testid="editor">
        <AgentWaitingBar />
      </div>
    </>,
  );
  await expect.element(page.getByText("Untitled wants to change files")).toBeVisible();
  expect(document.querySelectorAll("[data-agent-waiting]")).toHaveLength(1);
  expect(document.querySelector('[data-testid="editor"] [data-agent-waiting]')).not.toBeNull();
});
