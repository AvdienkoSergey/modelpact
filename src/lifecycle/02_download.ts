/** Stage two, on the `needs-download` branch only: subscribe the monitor, then let the backend fetch and connect. */

import { subscribeProgress } from "../helpers/monitor.js";
import type { Result } from "../types/foundations.js";
import type { AiFailure } from "../types/failures.js";
import type { ModelRequest } from "../types/messages.js";
import type {
  AiSession,
  DownloadMonitor,
  SessionOptions,
} from "../types/session.js";
import type { ModelBackend } from "../types/backend.js";
import { openSession } from "./03_open.js";

export const openAfterDownload = (
  backend: ModelBackend,
  request: ModelRequest,
  subscribe: (monitor: DownloadMonitor) => void,
  options?: SessionOptions,
): Promise<Result<AiSession, AiFailure>> => {
  const reportProgress = subscribeProgress(subscribe);
  return openSession(backend, request, options, reportProgress);
};
