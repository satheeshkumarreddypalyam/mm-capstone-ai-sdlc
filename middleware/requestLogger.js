// Logs "METHOD path status duration_ms" once the response has been sent.
// Query strings and bodies are never logged.
function requestLogger(req, res, next) {
  const start = process.hrtime.bigint();
  // Read now: originalUrl keeps the full path even if a router rewrites req.url.
  const [path] = req.originalUrl.split('?');

  res.on('finish', () => {
    const durationMs = Number(process.hrtime.bigint() - start) / 1e6;
    console.log(`${req.method} ${path} ${res.statusCode} ${durationMs.toFixed(1)}`);
  });
  next();
}

module.exports = { requestLogger };
