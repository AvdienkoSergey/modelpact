/**
 * Stage one: is there a model for this request?
 *
 * `open` exists only on the branches that can open, so code that opens an
 * unavailable model does not compile. A modality or tools the backend does not
 * serve are refused here, before `availability` runs.
 *
 * The stages run on `../types/backend.ts`; `../providers/create.ts` joins them.
 */

import type { Modality, ModelRequest } from "../types/messages.js";
import type { ModelAccess } from "../types/session.js";
import type { ModelBackend } from "../types/backend.js";
import { ignoreProgress } from "../helpers/monitor.js";
import { openAfterDownload } from "./02_download.js";
import { openSession } from "./03_open.js";

const findUnsupportedModalities = (
  request: ModelRequest,
  supported: readonly Modality[],
): readonly Modality[] => {
  const expectations = [...(request.inputs ?? []), ...(request.outputs ?? [])];
  const modalities = expectations.map((expectation) => expectation.type);
  const unsupported = modalities.filter(
    (modality) => !supported.includes(modality),
  );
  return unsupported;
};

export const checkAccess = async (
  backend: ModelBackend,
  request: ModelRequest = {},
): Promise<ModelAccess> => {
  const unsupportedModalities = findUnsupportedModalities(
    request,
    backend.modalities,
  );
  if (unsupportedModalities.length > 0) {
    return {
      kind: "unavailable",
      reason: {
        kind: "unsupported-config",
        languages: [],
        modalities: unsupportedModalities,
      },
    };
  }
  const asksForTools = (request.tools?.length ?? 0) > 0;
  if (asksForTools && backend.tools !== true) {
    return {
      kind: "unavailable",
      reason: { kind: "unsupported-config", languages: [], tools: true },
    };
  }
  const availability = await backend.availability(request);
  if (availability.kind === "unavailable") return availability;
  if (availability.kind === "needs-download") {
    return {
      kind: "needs-download",
      started: availability.started,
      open: (subscribe, options) =>
        openAfterDownload(backend, request, subscribe, options),
    };
  }
  return {
    kind: "ready",
    open: (options) => openSession(backend, request, options, ignoreProgress),
  };
};
