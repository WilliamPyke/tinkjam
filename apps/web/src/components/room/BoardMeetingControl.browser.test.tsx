import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { BoardMeetingControl } from "./BoardMeetingControl";
import type { BoardMeetingBadge } from "./boardMeetings.logic";

import "../../index.css";

const mine = (
  fields: Partial<Extract<BoardMeetingBadge, { kind: "mine" }>> = {},
): BoardMeetingBadge => ({
  kind: "mine",
  title: "Pricing sync",
  recording: true,
  notes: true,
  acting: false,
  ...fields,
});

it("says the board's meeting in one button named by its whole sentence, and opens Meetings", async () => {
  const onOpen = vi.fn();
  await using screen = await render(
    <BoardMeetingControl badge={{ kind: "none" }} onOpen={onOpen} />,
  );
  await userEvent.click(screen.getByRole("button", { name: "Link a meeting" }));
  expect(onOpen).toHaveBeenCalledOnce();

  await screen.rerender(
    <BoardMeetingControl badge={{ kind: "recording", title: "Pricing sync" }} onOpen={onOpen} />,
  );
  await expect
    .element(
      screen.getByRole("button", { name: 'Scribe is recording "Pricing sync". Link it here' }),
    )
    .toBeVisible();

  await screen.rerender(<BoardMeetingControl badge={mine()} onOpen={onOpen} />);
  await expect
    .element(screen.getByRole("button", { name: 'Taking notes from "Pricing sync"' }))
    .toBeVisible();

  await screen.rerender(<BoardMeetingControl badge={mine({ acting: true })} onOpen={onOpen} />);
  await expect
    .element(
      screen.getByRole("button", {
        name: 'Taking notes from "Pricing sync" · Acting on requests',
      }),
    )
    .toBeVisible();

  await screen.rerender(
    <BoardMeetingControl badge={mine({ recording: false, notes: false })} onOpen={onOpen} />,
  );
  await expect
    .element(screen.getByRole("button", { name: 'Linked: "Pricing sync"' }))
    .toBeVisible();

  await screen.rerender(
    <BoardMeetingControl
      badge={{ kind: "other", name: "Sam", title: "Pricing", face: { color: "var(--person-2)" } }}
      onOpen={onOpen}
    />,
  );
  await expect
    .element(screen.getByRole("button", { name: 'Sam is taking notes from "Pricing"' }))
    .toBeVisible();
  expect(screen.container.querySelector("[data-person-face]")).not.toBeNull();
});

it("says who takes notes to someone with no meetings of their own, and nothing else", async () => {
  await using screen = await render(
    <BoardMeetingControl
      badge={{ kind: "other", name: "Sam", title: "Pricing" }}
      onOpen={undefined}
    />,
  );
  await expect
    .element(screen.getByRole("img", { name: 'Sam is taking notes from "Pricing"' }))
    .toBeVisible();
  expect(screen.container.querySelector("button")).toBeNull();
  await screen.rerender(<BoardMeetingControl badge={{ kind: "none" }} onOpen={undefined} />);
  expect(screen.container.querySelector("[data-meeting-badge]")).toBeNull();
});
