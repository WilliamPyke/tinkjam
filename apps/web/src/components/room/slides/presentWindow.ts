const AUDIENCE_WINDOW = "tinkjam-audience";

/**
 * Opens (or takes back) the audience window: an empty page of this site, so Present can draw the
 * same stage into it, with the app's styles copied over. Null when the browser blocked it.
 */
export function openAudienceWindow(title: string): Window | null {
  const width = Math.min(1280, window.screen.availWidth);
  const height = Math.round((width * 9) / 16);
  let popup: Window | null = null;
  try {
    popup = window.open("", AUDIENCE_WINDOW, `popup=yes,width=${width},height=${height}`);
  } catch {
    return null;
  }
  if (popup === null) return null;
  let doc: Document;
  try {
    doc = popup.document;
  } catch {
    popup.close();
    return null;
  }
  doc.title = `${title} · Audience`;
  doc.documentElement.className = document.documentElement.className;
  doc.documentElement.lang = document.documentElement.lang;
  for (const old of Array.from(doc.head.querySelectorAll("[data-present-copied]"))) old.remove();
  for (const style of Array.from(
    document.head.querySelectorAll<HTMLElement>("link[rel=stylesheet], style"),
  )) {
    const copy = doc.importNode(style, true);
    copy.setAttribute("data-present-copied", "");
    doc.head.append(copy);
  }
  doc.body.replaceChildren();
  doc.body.style.cssText = "margin:0;background:#000;overflow:hidden;height:100vh";
  popup.focus();
  return popup;
}
