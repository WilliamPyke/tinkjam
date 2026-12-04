import { CLOUD_BOARD_PICTURE_MAX_BYTES } from "@t3tools/contracts";

import { openPdf } from "../../files/pdfDocument";
import { pdfPageText } from "../../files/pdfLayout";

import { SLIDE_PICTURE_MAX_SIDE } from "./slidePicture";

interface PdfPage {
  readonly image: Blob;
  readonly width: number;
  readonly height: number;
  readonly text: string;
}

interface PdfDeck {
  readonly count: number;
  readonly page: (index: number) => Promise<PdfPage | null>;
  readonly close: () => void;
}

const encode = (canvas: HTMLCanvasElement, quality: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));

/** Opens a PDF to turn each page into a picture and its text; "locked" when it has a password. */
export async function openPdfDeck(bytes: ArrayBuffer): Promise<PdfDeck | "locked"> {
  const task = openPdf(bytes);
  let pdf: Awaited<typeof task.promise>;
  try {
    pdf = await task.promise;
  } catch (cause) {
    void task.destroy();
    if (cause instanceof Error && cause.name === "PasswordException") return "locked";
    throw cause;
  }
  const page = async (index: number): Promise<PdfPage | null> => {
    const loaded = await pdf.getPage(index + 1);
    try {
      const natural = loaded.getViewport({ scale: 1 });
      if (natural.width <= 0 || natural.height <= 0) return null;
      // Sharp across the whole slide: up to the longest side the board keeps a picture at.
      const fit = Math.min(SLIDE_PICTURE_MAX_SIDE / natural.width, 1440 / natural.height);
      let image: Blob | null = null;
      let size = { width: 0, height: 0 };
      for (const [shrink, quality] of [
        [1, 0.86],
        [1, 0.7],
        [0.7, 0.7],
      ] as const) {
        const viewport = loaded.getViewport({ scale: fit * shrink });
        const canvas = document.createElement("canvas");
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        await loaded.render({ canvas, viewport, background: "white" }).promise;
        image = await encode(canvas, quality);
        size = { width: canvas.width, height: canvas.height };
        canvas.width = 0;
        canvas.height = 0;
        if (image !== null && image.size <= CLOUD_BOARD_PICTURE_MAX_BYTES) break;
      }
      if (image === null || image.size > CLOUD_BOARD_PICTURE_MAX_BYTES) return null;
      const content = await loaded.getTextContent();
      return { image, ...size, text: pdfPageText(content.items) };
    } finally {
      loaded.cleanup();
    }
  };
  return {
    count: pdf.numPages,
    page,
    close: () => void task.destroy(),
  };
}
