/**
 * A `TransformStream` that cuts decoded text into NDJSON lines.
 *
 * Why: network chunks and protocol lines do not line up. A chunk is one TCP
 * read: it can hold several frames or half of one, and it can end inside a
 * multi-byte character (that is `TextDecoderStream`'s job, upstream). So
 * `JSON.parse` on raw chunks fails on the first delta long enough to be split.
 *
 * A stream stage, not a `let buffer` in the reader loop: `flush` runs at the
 * end, so a body without a final newline still gives its last line; the stage
 * takes part in backpressure (the readable side of a `TransformStream` has
 * `highWaterMark` 0 and stops pulling while the consumer is behind); and a
 * cancel anywhere in a `pipeThrough` chain closes the whole chain, buffer
 * included.
 */
export function ndjsonLines(): TransformStream<string, string> {
  let tail = "";
  return new TransformStream({
    transform(chunk, controller) {
      const lines = (tail + chunk).split("\n");
      // `split` always yields at least one element, and the last is what comes
      // before the next newline — "" when the chunk ended on one.
      tail = lines.pop() ?? "";
      for (const line of lines) {
        // Blank lines are legal NDJSON padding. `\r` is not stripped: it is
        // JSON whitespace, so `JSON.parse` takes a CRLF line as it stands.
        if (line.trim() !== "") controller.enqueue(line);
      }
    },
    flush(controller) {
      if (tail.trim() !== "") controller.enqueue(tail);
    },
  });
}
