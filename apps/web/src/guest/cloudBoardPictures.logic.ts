import { CLOUD_BOARD_PICTURES_ROUTE } from "@t3tools/contracts";

const ROUTE = CLOUD_BOARD_PICTURES_ROUTE.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
const addresses = () =>
  new RegExp(`https://([^/\\s"'<>()]+)${ROUTE}/([A-Za-z0-9-]{8,64})/([A-Za-z0-9_-]{22})`, "g");

/**
 * The images these pages show that are kept with another board on the cloud board host (`hosts`,
 * under any of its names), by that board: what a paste on board `own` has to bring with it.
 */
export function cloudPicturesElsewhere(
  pages: ReadonlyArray<string>,
  own: string,
  hosts: ReadonlyArray<string>,
): ReadonlyMap<string, ReadonlyArray<string>> {
  const found = new Map<string, Set<string>>();
  for (const page of pages) {
    for (const [, host = "", board = "", id = ""] of page.matchAll(addresses())) {
      if (board === own || !hosts.includes(host)) continue;
      found.set(board, (found.get(board) ?? new Set()).add(id));
    }
  }
  return new Map([...found].map(([board, ids]) => [board, [...ids]]));
}

/** The pages naming board `to`'s copies of the images of board `from` it now keeps (`kept`). */
export function cloudPicturesMoved(
  pages: ReadonlyArray<string>,
  from: string,
  to: string,
  kept: ReadonlySet<string>,
  hosts: ReadonlyArray<string>,
): ReadonlyArray<string> {
  return pages.map((page) =>
    page.replace(addresses(), (address, host: string, board: string, id: string) =>
      board === from && kept.has(id) && hosts.includes(host)
        ? `https://${host}${CLOUD_BOARD_PICTURES_ROUTE}/${to}/${id}`
        : address,
    ),
  );
}
