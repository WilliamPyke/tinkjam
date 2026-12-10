import { expect, it, vi } from "vite-plus/test";
import { userEvent } from "vite-plus/test/browser";

import { render } from "../../../test/render";
import { BoardMeetingControl } from "./BoardMeetingControl";

import "../../index.css";

it("says the board's meeting at a glance, and opens Meetings from it", async () => {
  const onOpen = vi.fn();
  await using screen = await render(
    <BoardMeetingControl badge={{ kind: "none" }} onOpen={onOpen} />,
  );
  await userEvent.click(screen.getByRole("button", { name: "Link a meeting to this board" }));
  expect(onOpen).toHaveBeenCalledOnce();

  await screen.rerender(
    <BoardMeetingControl badge={{ kind: "recording", title: "Pricing sync" }} onOpen={onOpen} />,
  );
  await expect
    .element(
      screen.getByRole("button", {
        name: 'Scribe is recording "Pricing sync". Link it to this board',
      }),
    )
    .toBeVisible();

  await screen.rerender(
    <BoardMeetingControl
      badge={{ kind: "mine", title: "Pricing sync", recording: true }}
      onOpen={onOpen}
    />,
  );
  await expect
    .element(
      screen.getByRole("button", {
        name: 'You\'re taking notes from "Pricing sync", recording now',
      }),
    )
    .toBeVisible();

  await screen.rerender(
    <BoardMeetingControl
      badge={{ kind: "other", name: "Sam", title: "Pricing" }}
      onOpen={onOpen}
    />,
  );
  await expect
    .element(screen.getByRole("button", { name: 'Sam is taking notes from "Pricing"' }))
    .toBeVisible();

  // Someone with no meetings of their own still sees who takes notes, as words only.
  await screen.rerender(
    <BoardMeetingControl
      badge={{ kind: "other", name: "Sam", title: "Pricing" }}
      onOpen={undefined}
    />,
  );
  await expect.element(screen.getByText("Sam is taking notes")).toBeVisible();
  expect(screen.container.querySelector("button")).toBeNull();
  await screen.rerender(<BoardMeetingControl badge={{ kind: "none" }} onOpen={undefined} />);
  expect(screen.container.querySelector("[data-meeting-badge]")).toBeNull();
});
