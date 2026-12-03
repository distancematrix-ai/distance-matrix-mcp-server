import type { IncomingMessage, ServerResponse } from "node:http";
import { sendJsonRpcError } from "./json-rpc.js";

const MAX_BODY_BYTES = 64 * 1024;
/** Extra body the server reads and throws away after refusing a request, before it cuts the connection. */
const DISCARD_BYTES = 1024 * 1024;
const DISCARD_MS = 2_000;

/**
 * Reads and parses the JSON body of a request. Resolves undefined when the request is already
 * answered (413, parse error) or the client went away.
 */
export async function readJsonBody(req: IncomingMessage, res: ServerResponse): Promise<{ body: unknown } | undefined> {
  if (Number(req.headers["content-length"]) > MAX_BODY_BYTES) {
    refuseBody(req, res);
    return undefined;
  }
  let raw: Buffer | undefined;
  try {
    raw = await readBody(req, MAX_BODY_BYTES);
  } catch {
    // The client went away or ran out of requestTimeout mid-body (Node answers 408 itself).
    return undefined;
  }
  if (raw === undefined) {
    refuseBody(req, res);
    return undefined;
  }
  try {
    return { body: JSON.parse(raw.toString("utf8")) };
  } catch {
    sendJsonRpcError(res, 400, -32700, "Parse error: the request body is not valid JSON.");
    return undefined;
  }
}

/** Buffers the request body; resolves undefined as soon as it exceeds `limit` bytes, leaving the rest unread. */
function readBody(req: IncomingMessage, limit: number): Promise<Buffer | undefined> {
  // Event listeners rather than `for await`: leaving the async iterator early destroys the request
  // and its socket, and the client, still sending, gets a reset instead of the 413.
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    const done = (): void => {
      req.off("data", onData).off("end", onEnd).off("error", onError).off("close", onClose);
      req.pause();
    };
    const onData = (chunk: Buffer): void => {
      size += chunk.length;
      if (size > limit) {
        done();
        resolve(undefined);
      } else {
        chunks.push(chunk);
      }
    };
    const onEnd = (): void => {
      done();
      resolve(Buffer.concat(chunks));
    };
    const onError = (error: Error): void => {
      done();
      reject(error);
    };
    const onClose = (): void => {
      done();
      reject(new Error("The client closed the connection before sending the whole request body."));
    };
    req.on("data", onData).on("end", onEnd).on("error", onError).on("close", onClose);
  });
}

/**
 * Answers 413 and reads and discards the rest of the body, so the client is not reset before it reads
 * the answer; past DISCARD_BYTES or DISCARD_MS it is cut off. No `Connection: close`: Node would close
 * the socket right after the response, while the client is still sending.
 */
function refuseBody(req: IncomingMessage, res: ServerResponse): void {
  let discarded = 0;
  const cut = (): void => {
    stop();
    req.socket.destroy();
  };
  const timer = setTimeout(cut, DISCARD_MS);
  timer.unref();
  const onData = (chunk: Buffer): void => {
    discarded += chunk.length;
    if (discarded > DISCARD_BYTES) cut();
  };
  const stop = (): void => {
    clearTimeout(timer);
    req.off("data", onData).off("end", stop).off("close", stop);
  };
  req.on("data", onData).once("end", stop).once("close", stop);
  req.resume();
  sendJsonRpcError(res, 413, -32000, "Request body too large.");
}
