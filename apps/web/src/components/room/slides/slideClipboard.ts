import type { ClipboardEvent } from "react";

import {
  SLIDE_CLIP_MIME,
  type SlideClip,
  type SlidePasteData,
  slideClipRead,
  slideClipWrite,
  slidePastedBox,
  slideStyleCopied,
} from "./slideClipboard.logic";
import type { SlideStyleChange } from "./SlideDesign";
import type { SlideSelection } from "./slideEdit.logic";
import { pictureFileOf } from "./slidePicture";

/**
 * This tab's own copy of the last thing copied in the slide editor, for when the browser keeps
 * the system clipboard from us. It outlives the editor, so a copy survives closing it.
 */
let kept: { readonly clip: SlideClip; readonly from: string | null } | null = null;
let keptLook: SlideStyleChange | null = null;

/** Whether a style was copied to paste. */
export const slideLookKept = () => keptLook !== null;

const NOTHING: SlidePasteData = { custom: "", html: "", text: "" };

/** A clip as a paste reads it back, so one copied here can be told from another. */
const canonical = (clip: SlideClip): SlideClip =>
  slideClipRead({ custom: slideClipWrite(clip).custom, html: "" }) ?? clip;
const same = (a: SlideClip, b: SlideClip) =>
  a.kind === b.kind &&
  a.items.length === b.items.length &&
  a.items.every((item, index) => item === b.items[index]);

const dataOf = (data: DataTransfer | null): SlidePasteData =>
  data === null
    ? NOTHING
    : {
        custom: data.getData(SLIDE_CLIP_MIME),
        html: data.getData("text/html"),
        text: data.getData("text/plain"),
      };

const hasAny = (data: SlidePasteData) =>
  data.custom !== "" || data.html.trim() !== "" || data.text.trim() !== "";

/** Writes a clip to the system clipboard without a clipboard event; a refusal is no matter. */
function writeSystem(clip: SlideClip) {
  const forms = slideClipWrite(clip);
  try {
    void navigator.clipboard
      ?.write([
        new ClipboardItem({
          "text/html": new Blob([forms.html], { type: "text/html" }),
          "text/plain": new Blob([forms.text], { type: "text/plain" }),
        }),
      ])
      .catch(() => {});
  } catch {
    // The copy kept in this tab still pastes.
  }
}

/** What the system clipboard holds, when the browser lets us read it; null when it does not. */
async function readSystem(): Promise<{ data: SlidePasteData; file: Blob | null } | null> {
  try {
    const items = await navigator.clipboard.read();
    let html = "";
    let text = "";
    let file: Blob | null = null;
    for (const item of items) {
      const image = item.types.find((type) => type.startsWith("image/"));
      if (image !== undefined && file === null) file = await item.getType(image);
      if (item.types.includes("text/html") && html === "") {
        html = await (await item.getType("text/html")).text();
      }
      if (item.types.includes("text/plain") && text === "") {
        text = await (await item.getType("text/plain")).text();
      }
    }
    return { data: { custom: "", html, text }, file };
  } catch {
    return null;
  }
}

interface SlideClipboardContext {
  /** The slide open now. */
  readonly slideId: string;
  /** Whether the open slide follows a theme, so a new text box takes its fonts and colours. */
  readonly themed: () => boolean;
  /** The selected elements' markup, read from the slide's page; null when none can be copied. */
  readonly selectedElements: () => ReadonlyArray<string> | null;
  readonly selection: SlideSelection | null;
  /** Puts elements on the open slide: `keep` where they are, `offset` a little down and right. */
  readonly insert: (html: string, place: "keep" | "offset" | "centre") => void;
  readonly style: (change: SlideStyleChange) => void;
  readonly addPicture: (file: Blob) => void;
  /** Adds whole slides after the open one. */
  readonly pasteSlides: (pages: ReadonlyArray<string>) => void;
  readonly notify: (text: string) => void;
}

/**
 * Copy and paste in the slide editor: Tinkjam's own elements and slides through the system
 * clipboard, so they paste in another deck, board or tab, with this tab's copy behind it; text,
 * links and pictures from other apps; and copying a look from one element onto others.
 */
export function slideClipboardOf(context: SlideClipboardContext) {
  const pasteClip = (clip: SlideClip) => {
    if (clip.kind === "slides") {
      context.pasteSlides(clip.items);
      return;
    }
    const here = kept !== null && kept.from === context.slideId && same(kept.clip, clip);
    context.insert(clip.items.join(""), here ? "offset" : "keep");
  };
  const pasteKept = (plain: boolean) => {
    if (kept === null) return;
    if (!plain) {
      pasteClip(kept.clip);
      return;
    }
    const box = slidePastedBox(
      { html: "", text: slideClipWrite(kept.clip).text },
      { plain: true, themed: context.themed() },
    );
    if (box !== null) context.insert(box, "centre");
  };
  /** A paste of what the clipboard held; this tab's copy when it held nothing we can use. */
  const pasteData = (data: SlidePasteData, plain: boolean) => {
    const clip = plain ? null : slideClipRead(data);
    if (clip !== null) {
      pasteClip(clip);
      return;
    }
    if (hasAny(data)) {
      const box = slidePastedBox(data, { plain, themed: context.themed() });
      if (box !== null) {
        context.insert(box, "centre");
        return;
      }
    }
    pasteKept(plain);
  };
  const remember = (clip: SlideClip) => {
    kept = { clip: canonical(clip), from: clip.kind === "elements" ? context.slideId : null };
  };
  return {
    /** The frame copied elements: this tab's copy, for a paste with no clipboard to read. */
    heardCopy: (html: string) => {
      const template = document.createElement("template");
      template.innerHTML = html;
      const items = Array.from(template.content.children, (el) => el.outerHTML);
      if (items.length > 0) remember({ kind: "elements", items });
    },
    /** The frame was pasted on, with what the clipboard held when the browser let it read. */
    heardPaste: (plain: boolean, data: SlidePasteData | null) =>
      data === null ? pasteKept(plain) : pasteData(data, plain),
    pasteKept,
    /** Paste chosen from a menu: no clipboard event, so the browser is asked, and may refuse. */
    pasteFromMenu: () => {
      void readSystem().then((read) => {
        if (read === null) pasteKept(false);
        else if (read.file !== null && slideClipRead(read.data) === null) {
          context.addPicture(read.file);
        } else pasteData(read.data, false);
      });
    },
    /** A paste outside the frame, as on the rail or a button; `toSlides` when on the rail. */
    pasteEvent: (event: ClipboardEvent<HTMLElement>, plain: boolean) => {
      event.preventDefault();
      const data = dataOf(event.clipboardData);
      const clip = plain ? null : slideClipRead(data);
      const file = plain || clip !== null ? null : pictureFileOf(event.clipboardData);
      if (file !== null) context.addPicture(file);
      else pasteData(data, plain);
    },
    /** A copy or cut outside the frame, of what is selected on the slide. */
    copyEvent: (event: ClipboardEvent<HTMLElement>) => {
      const items = context.selectedElements();
      if (items === null || items.length === 0 || event.clipboardData === null) return;
      const clip: SlideClip = { kind: "elements", items };
      const forms = slideClipWrite(clip);
      event.preventDefault();
      event.clipboardData.setData(SLIDE_CLIP_MIME, forms.custom);
      event.clipboardData.setData("text/html", forms.html);
      event.clipboardData.setData("text/plain", forms.text);
      remember(clip);
    },
    /** Copy chosen from a menu: no clipboard event, so it is written after. */
    copyFromMenu: () => {
      const items = context.selectedElements();
      if (items === null || items.length === 0) return;
      const clip: SlideClip = { kind: "elements", items };
      remember(clip);
      writeSystem(clip);
    },
    /** Copies whole slides, by a clipboard event when there is one. */
    copySlides: (pages: ReadonlyArray<string>, event?: ClipboardEvent<HTMLElement>) => {
      const clip: SlideClip = { kind: "slides", items: pages };
      remember(clip);
      if (event?.clipboardData == null) {
        writeSystem(clip);
        return;
      }
      const forms = slideClipWrite(clip);
      event.preventDefault();
      event.clipboardData.setData(SLIDE_CLIP_MIME, forms.custom);
      event.clipboardData.setData("text/html", forms.html);
      event.clipboardData.setData("text/plain", forms.text);
    },
    /** Ctrl+Alt+C and Ctrl+Alt+V: the selected element's look, kept and put on others. */
    lookKey: (key: string): boolean => {
      if (key === "c") {
        const look = slideStyleCopied(context.selection);
        if (look === null) context.notify("Select one thing to copy its style.");
        else keptLook = look;
        return true;
      }
      if (key === "v") {
        if (keptLook === null) {
          context.notify("Copy a style first: select something and press Ctrl+Alt+C.");
        } else if ((context.selection?.count ?? 0) > 0) context.style(keptLook);
        return true;
      }
      return false;
    },
  };
}
