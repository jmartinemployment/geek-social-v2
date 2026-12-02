// The media server's calls into GeekAPI, with its own caller key (GEEK_API_KEY_GEEK_SOCIAL_MEDIA on GeekAPI's side):
// - every report goes through an outbox on disk first, so a report survives a GeekAPI that is down and a restart of this server;
// - whether a file is still used is asked right before the sweep would delete it, and any answer but a clear one is raised, so the
//   sweep deletes nothing it could not check.

import { randomUUID } from 'node:crypto';
import { mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises';
import path from 'node:path';

const REPORTS_ROUTE = 'api/repurposing/internal/media-events';

/** A refusal GeekAPI will give again for the same report: kept aside, not retried. 408 and 429 are worth another try. */
function isFinalRefusal(status) {
  return status >= 400 && status < 500 && status !== 408 && status !== 429;
}

export function createGeekApi({ baseUrl, apiKey, outboxDir, log, fetchImpl = fetch, timeoutMs = 30_000, retryMs = 30_000 }) {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  const refusedDir = path.join(outboxDir, 'refused');
  let delivering = null;
  let again = false;
  let timer = null;

  async function call(method, route, body) {
    return fetchImpl(new URL(route, base), {
      method,
      headers: { 'X-API-Key': apiKey, ...(body === undefined ? {} : { 'Content-Type': 'application/json' }) },
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  }

  /** Sends what the outbox holds, oldest first. It stops at the first report GeekAPI did not take for a reason that may pass. */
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
        log.error('GeekAPI could not be reached with a report; it stays in the outbox.', { type: report.type, error: error.name });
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
      log.error('GeekAPI did not take a report; it stays in the outbox.', { type: report.type, status: response.status });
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

    /** Whether a run that has not finished, or a post that has not been published, uses the file. Anything but a clear answer raises. */
    async isReferenced(tenantId, mediaId) {
      const response = await call('GET', `api/repurposing/internal/media/${tenantId}/${mediaId}/referenced`);
      if (!response.ok) throw new Error(`GeekAPI answered ${response.status} when asked whether a file is used.`);
      const body = await response.json();
      if (typeof body?.referenced !== 'boolean') throw new Error('GeekAPI answered whether a file is used without saying.');
      return body.referenced;
    },

    /** Retries what the outbox holds every retryMs, starting now. */
    start() {
      void deliver();
      timer = setInterval(() => void deliver(), retryMs);
      timer.unref();
    },

    stop() {
      if (timer) clearInterval(timer);
      return delivering ?? Promise.resolve();
    },
  };
}
