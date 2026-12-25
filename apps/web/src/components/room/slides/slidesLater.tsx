import { type ComponentProps, lazy, Suspense } from "react";

const editor = () => import("./SlideEditor");
const present = () => import("./SlidePresent");

const Editor = lazy(() => editor().then((module) => ({ default: module.SlideEditor })));
const Present = lazy(() => present().then((module) => ({ default: module.SlidePresent })));

/** The slide editor, which a board does not need in order to show. */
export const SlideEditorLater = (props: ComponentProps<typeof Editor>) => (
  <Suspense fallback={null}>
    <Editor {...props} />
  </Suspense>
);

/** The presenter, likewise. */
export const SlidePresentLater = (props: ComponentProps<typeof Present>) => (
  <Suspense fallback={null}>
    <Present {...props} />
  </Suspense>
);

/** Fetches both ahead of need. A failure is left for the time one is opened, which asks again. */
export const fetchSlidesAhead = () => {
  void editor().catch(() => undefined);
  void present().catch(() => undefined);
};
