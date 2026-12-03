// One JSON line per event: info to stdout, errors to stderr, so `docker logs` shows both and an error is never only a quiet line.

function line(level, message, fields) {
  return JSON.stringify({ time: new Date().toISOString(), level, message, ...fields });
}

export const log = {
  info(message, fields = {}) {
    process.stdout.write(`${line('info', message, fields)}\n`);
  },
  error(message, fields = {}) {
    process.stderr.write(`${line('error', message, fields)}\n`);
  },
};

/** A log that keeps its lines, for tests. waitFor(match) settles when a line that matches has been written, or at once if one has. */
export function memoryLog() {
  const lines = [];
  const waiting = [];
  const write = (entry) => {
    lines.push(entry);
    for (const waiter of waiting.splice(0)) {
      if (waiter.match(entry)) waiter.resolve(entry);
      else waiting.push(waiter);
    }
  };
  return {
    lines,
    info(message, fields = {}) {
      write({ level: 'info', message, ...fields });
    },
    error(message, fields = {}) {
      write({ level: 'error', message, ...fields });
    },
    waitFor(match) {
      const found = lines.find(match);
      return found ? Promise.resolve(found) : new Promise((resolve) => waiting.push({ match, resolve }));
    },
  };
}
