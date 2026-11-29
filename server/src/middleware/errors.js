import { HttpError } from '../lib/httpError.js';

export function notFound(req, res) {
  res.status(404).json({ error: 'not_found', message: 'Not found' });
}

// Nothing from the database or a stack trace ever reaches the browser.
export function errorHandler(error, req, res, next) {
  if (res.headersSent) return next(error);

  if (error instanceof HttpError) {
    if (error.retryAfter) res.setHeader('Retry-After', String(error.retryAfter));
    return res.status(error.status).json({ ...error.details, error: error.code, message: error.message });
  }
  if (error.type === 'entity.parse.failed') {
    return res.status(400).json({ error: 'bad_request', message: 'The request could not be read' });
  }
  if (error.type === 'entity.too.large') {
    return res.status(413).json({ error: 'too_large', message: 'The request is too large' });
  }
  if (error.message === 'Queue limit reached.' || error.code === 'ER_CON_COUNT_ERROR') {
    res.setHeader('Retry-After', '3');
    return res.status(503).json({ error: 'busy', message: 'The server is busy. Trying again shortly.' });
  }

  console.error(`${req.method} ${req.path} failed:`, error.code || '', error.message);
  return res.status(500).json({ error: 'server_error', message: 'Something went wrong' });
}
