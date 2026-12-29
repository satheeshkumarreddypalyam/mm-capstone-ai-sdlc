class ApiError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

// Turns any thrown value into an ApiError. Internal messages are never exposed.
function toApiError(err) {
  if (err instanceof ApiError) return err;

  // better-sqlite3 reports database failures as SqliteError.
  if (err?.name === 'SqliteError') {
    return new ApiError(500, 'DB_ERROR', 'Database error', {
      field: 'db',
      reason: 'query_failed',
    });
  }

  // Express and express.json() put a 4xx status on errors caused by the client.
  const status = err?.status ?? err?.statusCode;
  if (status >= 400 && status < 500) return toClientError(err, status);

  return new ApiError(500, 'INTERNAL_ERROR', 'Internal server error', {
    field: 'server',
    reason: 'unexpected_error',
  });
}

function toClientError(err, status) {
  const clientError = (message, field, reason) =>
    new ApiError(status, 'VALIDATION_ERROR', message, { field, reason });

  if (err.type === 'entity.parse.failed') {
    return clientError('Invalid JSON body', 'body', 'invalid_json');
  }
  if (err.type === 'entity.too.large') {
    return clientError('Request body is too large', 'body', 'too_large');
  }
  // The router fails this way when it cannot decode a path parameter; :id is the only one.
  if (err.name === 'URIError') {
    return clientError('Invalid percent-encoding in path', 'id', 'invalid_encoding');
  }
  // Any other client error keeps its status. A type means it came from the body parser.
  return clientError('Invalid request', err.type ? 'body' : 'request', 'invalid_request');
}

// Express recognises error middleware by its four parameters.
function errorHandler(err, req, res, next) {
  const { status, code, message, details } = toApiError(err);

  if (status >= 500) {
    console.error(`${req.method} ${req.path}: ${err?.message ?? err}`);
  }

  // Too late to send a new response; let Express close the connection.
  if (res.headersSent) return next(err);

  res.status(status).json({
    error: {
      code,
      message,
      details: { field: details.field, reason: details.reason },
    },
  });
}

module.exports = { ApiError, errorHandler };
