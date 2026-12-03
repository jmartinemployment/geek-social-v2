// The media server's calls into GeekAPI, with its own caller key (GEEK_API_KEY_GEEK_SOCIAL_MEDIA on GeekAPI's side):
// every report goes through an outbox on disk first, so a report survives a GeekAPI that is down and a restart of this server. What
// GeekAPI did not take waits on disk and goes with the next report, at this server's start, and when GeekAPI says it is up
// (POST /internal/geekapi-ready, at GeekAPI's start). Nothing is sent again on a timer.

import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const REPORTS_ROUTE = 'api/geek-content-creator/internal/media-events';

/** A refusal GeekAPI will give again for the same report: kept aside, not retried. 408 and 429 are worth another try. */
function isFinalRefusal(status) {
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

export function createGeekApi({ baseUrl, apiKey, outboxDir, log, fetchImpl = fetch, timeoutMs = 30_000 }) {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const refusedDir = path.join(outboxDir, 'refused');
  let delivering = null;
  let again = false;

  async function call(method, route, body) {
    return fetchImpl(new URL(route, base), {
      method,
      headers: { 'X-API-Key': apiKey, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  /**
   * Sends what the outbox holds, oldest first. It stops at the first report GeekAPI did not take for a reason that may pass; that one
   * and the ones after it wait for the next delivery.
   */
  async function deliverOnce() {
    await mkdir(refusedDir, { recursive: true });
    const names = (await readdir(outboxDir)).filter((name) => name.endsWith('.json')).sort();
    for (const name of names) {
      const file = path.join(outboxDir, name);
      let report;
      try {
        report = JSON.parse(await readFile(file, 'utf8'));
      } catch (error) {
        await rename(file, path.join(refusedDir, name));
        log.error('A report in the outbox does not read; it is kept in outbox/refused and not sent.', { file: name, error: error.message });
        continue;
      }
      let response;
      try {
        response = await call('POST', REPORTS_ROUTE, report);
      } catch (error) {
        log.error('GeekAPI could not be reached with a report; it stays in the outbox until the next report, this server\'s start, or GeekAPI\'s.', { type: report.type, error: error.name });
        return;
      }
      if (response.ok) {
        await rm(file, { force: true });
        continue;
      }
      if (isFinalRefusal(response.status)) {
        await rename(file, path.join(refusedDir, name));
        log.error('GeekAPI refused a report; it is kept in outbox/refused and not sent again.', { type: report.type, status: response.status });
        continue;
      }
      log.error('GeekAPI did not take a report; it stays in the outbox until the next report, this server\'s start, or GeekAPI\'s.', { type: report.type, status: response.status });
      return;
    }
  }

  /** One delivery at a time; a report written during a delivery is sent by a second pass right after it. */
  function deliver() {
    if (delivering) {
      again = true;
      return delivering;
    }
    delivering = (async () => {
      do {
        again = false;
        await deliverOnce();
      } while (again);
    })()
      .catch((error) => log.error('The outbox could not be read or written.', { error: error.message }))
      .finally(() => {
        delivering = null;
      });
    return delivering;
  }

  return {
    /** Writes the report to the outbox, whole, then sends what the outbox holds. Raises only when the report could not be written. */
    async report(report) {
      await mkdir(outboxDir, { recursive: true });
      const name = `${Date.now().toString().padStart(15, '0')}-${randomUUID()}.json`;
      const file = path.join(outboxDir, name);
      await writeFile(`${file}.tmp`, JSON.stringify(report), { flush: true });
      await rename(`${file}.tmp`, file);
      void deliver();
    },

    deliver,

    /** Answers once the delivery under way, if any, has ended. */
    stop() {
      return delivering ?? Promise.resolve();
    },
  };
}
