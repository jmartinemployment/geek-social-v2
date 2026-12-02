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

/** A log that keeps its lines, for tests. */
export function memoryLog() {
  const lines = [];
  return {
    lines,
    info(message, fields = {}) {
      lines.push({ level: 'info', message, ...fields });
    },
    error(message, fields = {}) {
      lines.push({ level: 'error', message, ...fields });
    },
  };
}
