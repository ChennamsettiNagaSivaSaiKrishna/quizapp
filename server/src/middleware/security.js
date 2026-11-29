import helmet from 'helmet';
import { HttpError } from '../lib/httpError.js';

export function securityHeaders(config) {
  const headers = helmet({
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        // 'wasm-unsafe-eval' lets the face and phone checks run WebAssembly; it does not allow eval.
        scriptSrc: ["'self'", "'wasm-unsafe-eval'"],
        styleSrc: ["'self'", 'https://fonts.googleapis.com'],
        styleSrcAttr: ["'unsafe-inline'"],
        fontSrc: ["'self'", 'https://fonts.gstatic.com'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        mediaSrc: ["'self'", 'blob:'],
        workerSrc: ["'self'", 'blob:'],
        connectSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        ...(config.production ? { upgradeInsecureRequests: [] } : {}),
      },
    },
    hsts: config.production ? { maxAge: 31536000 } : false,
    referrerPolicy: { policy: 'same-origin' },
  });

  return [
    headers,
    (req, res, next) => {
      res.setHeader('Permissions-Policy', 'camera=(self), microphone=(), geolocation=(), payment=(), usb=()');
      next();
    },
  ];
}

export function noStore(req, res, next) {
  res.setHeader('Cache-Control', 'no-store');
  next();
}

/**
 * Cross-site request forgery guard, on top of the SameSite=Strict cookie:
 * another website cannot add a custom header without a CORS preflight, and we allow none.
 */
export function requireAppHeader(req, res, next) {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('X-Quiz-App') !== '1') {
    throw new HttpError(403, 'bad_origin', 'Request refused');
  }
  next();
}
