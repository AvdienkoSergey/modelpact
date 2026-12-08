/** Stage five: close ends the running call and refuses later ones; the model is released once, on the first close. */

import type { SessionState } from "./03_open.js";

export const closeSession = (state: SessionState): void => {
  const closeOutcome = state.lifetime.close();
  if (closeOutcome === "already-closed") return;
  state.model.dispose();
};
