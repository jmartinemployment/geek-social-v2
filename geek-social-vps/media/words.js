// `words`, the speech-to-text container (faster-whisper), run only while there is something to transcribe. It is created stopped
// (compose profile "on-demand"); this server starts and stops it through docker-socket-proxy, which allows nothing but reading
// containers and events and starting and stopping one. It is ready when Docker reports it healthy: the readiness is Docker's event,
// not a poll.

/** How long words may take to load its model and report healthy. */
export const READY_TIMEOUT_MS = 5 * 60 * 1000;

/** The longest one transcription may take before it is called failed. faster-whisper `small` on the VPS's CPU runs near real time. */
export const TRANSCRIBE_TIMEOUT_MS = 4 * 60 * 60 * 1000;

const MAX_SEGMENTS = 20_000;
const MAX_SEGMENT_CHARACTERS = 2_000;
// GeekAPI refuses a transcript longer than this (RepurposingMediaInternalController.MaxTranscriptCharacters), and a refused report
// leaves its run waiting: one that long fails here, with its reason, instead.
const MAX_TRANSCRIPT_CHARACTERS = 2_000_000;

/** Reads a transcription as words answers it, refusing anything that is not one: every segment in order, with its times and text. */
export function readTranscript(body) {
  if (!body || !Array.isArray(body.segments) || !Number.isSafeInteger(body.durationMs) || body.durationMs < 0) {
    throw new Error('words answered without segments and a duration.');
  }
  if (body.segments.length > MAX_SEGMENTS) throw new Error(`words answered ${body.segments.length} segments; at most ${MAX_SEGMENTS} are kept.`);
  let previousStart = 0;
  const segments = body.segments.map((segment, index) => {
    const valid = segment
      && Number.isSafeInteger(segment.startMs) && segment.startMs >= 0
      && Number.isSafeInteger(segment.endMs) && segment.endMs > segment.startMs
      && segment.startMs >= previousStart
      && typeof segment.text === 'string' && segment.text.trim().length > 0 && segment.text.length <= MAX_SEGMENT_CHARACTERS;
    if (!valid) throw new Error(`words answered a segment (${index}) that is not one: times in order and some text.`);
    previousStart = segment.startMs;
    return { startMs: segment.startMs, endMs: segment.endMs, text: segment.text.trim() };
  });
  const characters = segments.reduce((sum, segment) => sum + segment.text.length, 0);
  if (characters > MAX_TRANSCRIPT_CHARACTERS) throw new Error(`words answered ${characters} characters of transcript; at most ${MAX_TRANSCRIPT_CHARACTERS} are kept.`);
  return { segments, durationMs: body.durationMs, language: typeof body.language === 'string' ? body.language : null };
}

/**
 * deps: proxyUrl (docker-socket-proxy), container (words' container name), wordsUrl, log, fetchImpl.
 */
export function createWords({ proxyUrl, container, wordsUrl, log, fetchImpl = fetch, readyTimeoutMs = READY_TIMEOUT_MS, transcribeTimeoutMs = TRANSCRIBE_TIMEOUT_MS }) {
  const proxy = (route) => new URL(route, proxyUrl.endsWith('/') ? proxyUrl : `${proxyUrl}/`);
  const name = encodeURIComponent(container);
  let started = false;

  async function health() {
    const response = await fetchImpl(proxy(`containers/${name}/json`), { signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new Error(`Docker answered ${response.status} when asked about ${container}.`);
    const state = (await response.json()).State ?? {};
    return { running: state.Running === true, health: state.Health?.Status ?? null };
  }

  /** Resolves when Docker reports words healthy; rejects when it reports it unhealthy, when it stops, or after readyTimeoutMs. */
  async function healthyEvent(signal) {
    const filters = encodeURIComponent(JSON.stringify({ type: ['container'], container: [container] }));
    const response = await fetchImpl(proxy(`events?filters=${filters}`), { signal });
    if (!response.ok || !response.body) throw new Error(`Docker answered ${response.status} to a watch on ${container}'s events.`);
    const reader = response.body.getReader();
    // The deadline ends the wait itself, whether or not the stream honours the abort.
    const aborted = new Promise((_, reject) => {
      if (signal.aborted) reject(signal.reason);
      signal.addEventListener('abort', () => reject(signal.reason), { once: true });
    });
    aborted.catch(() => {});
    try {
      return await readUntilHealthy(reader, aborted);
    } finally {
      reader.cancel().catch((error) => log.error("Docker's event stream did not close cleanly.", { error: error.message }));
    }
  }

  async function readUntilHealthy(reader, aborted) {
    const decoder = new TextDecoder();
    let buffer = '';
    for (;;) {
      const { value, done } = await Promise.race([reader.read(), aborted]);
      if (done) throw new Error(`Docker's event stream ended before ${container} was healthy.`);
      buffer += decoder.decode(value, { stream: true });
      let newline;
      while ((newline = buffer.indexOf('\n')) >= 0) {
        const line = buffer.slice(0, newline).trim();
        buffer = buffer.slice(newline + 1);
        if (!line) continue;
        const action = JSON.parse(line).Action ?? '';
        if (action === 'health_status: healthy') return;
        if (action === 'health_status: unhealthy') throw new Error(`Docker reports ${container} unhealthy.`);
        if (action === 'die' || action === 'stop') throw new Error(`${container} stopped before it was healthy.`);
      }
    }
  }

  return {
    /** Starts words if it is not running and waits for Docker to call it healthy. */
    async ensureStarted() {
      const watch = new AbortController();
      const timer = setTimeout(() => watch.abort(new Error(`${container} was not healthy within ${readyTimeoutMs / 1000} seconds.`)), readyTimeoutMs);
      try {
        const ready = healthyEvent(watch.signal);
        ready.catch(() => {});
        const response = await fetchImpl(proxy(`containers/${name}/start`), { method: 'POST', signal: AbortSignal.timeout(30_000) });
        if (response.status !== 204 && response.status !== 304) throw new Error(`Docker answered ${response.status} when asked to start ${container}.`);
        started = true;
        const now = await health();
        if (now.health === 'healthy') return;
        if (!now.running) throw new Error(`${container} is not running after it was started.`);
        log.info('Waiting for words to be ready.', { container });
        await ready;
        log.info('words is ready.', { container });
      } catch (error) {
        throw watch.signal.aborted && watch.signal.reason instanceof Error ? watch.signal.reason : error;
      } finally {
        clearTimeout(timer);
        watch.abort();
      }
    },

    /** Stops words if this server started it. A stop Docker refuses is raised: a container left running holds 4 GB. */
    async stopIfStarted() {
      if (!started) return;
      const response = await fetchImpl(proxy(`containers/${name}/stop?t=20`), { method: 'POST', signal: AbortSignal.timeout(60_000) });
      if (response.status !== 204 && response.status !== 304) throw new Error(`Docker answered ${response.status} when asked to stop ${container}.`);
      started = false;
      log.info('Stopped words.', { container });
    },

    /** The file's speech, in segments with their times. The file is read by words from the shared folder, never sent over HTTP. */
    async transcribe(file) {
      const response = await fetchImpl(new URL('transcribe', wordsUrl.endsWith('/') ? wordsUrl : `${wordsUrl}/`), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ path: file }),
        signal: AbortSignal.timeout(transcribeTimeoutMs),
      });
      const text = await response.text();
      if (!response.ok) {
        let reason = text.slice(0, 300);
        try {
          reason = JSON.parse(text).error ?? reason;
        } catch {
          // The body is not JSON; its first characters are the reason.
        }
        throw new Error(`words could not transcribe the file (${response.status}): ${reason}`);
      }
      return readTranscript(JSON.parse(text));
    },
  };
}
