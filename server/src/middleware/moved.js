// For a site that has been replaced (MOVED_TO is set): every page is a college notice board with the new
// address, and every request to the app is refused, also from a page left open. Only the health check
// stays, so the host keeps the site up.
const escape = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

// A file of its own: the security policy refuses styles written into the page.
const CSS = `*{box-sizing:border-box;margin:0;padding:0}
body{min-height:100vh;min-height:100dvh;display:grid;place-items:center;padding:28px 16px;border:12px solid #7a4f2b;background:#b98552 radial-gradient(rgba(0,0,0,.12) 1px,transparent 1.5px);background-size:8px 8px;color:#251f3d;color-scheme:light;font:16px/1.5 "Plus Jakarta Sans",system-ui,"Segoe UI",sans-serif;text-align:center}
main{position:relative;width:100%;max-width:560px;background:#fff;padding:44px 24px 28px;display:flex;flex-direction:column;align-items:center;gap:14px;box-shadow:0 14px 30px rgba(0,0,0,.3);transform:rotate(-1.2deg)}
.pin{position:absolute;top:14px;width:18px;height:18px;border-radius:50%;background:#e5484d;box-shadow:1px 4px 5px rgba(0,0,0,.4)}
.label{letter-spacing:.24em;font-weight:800;color:#c0363b;font-size:13px}
h1{font:700 clamp(26px,6vw,36px)/1.15 "Fraunces",Georgia,serif}
a{display:inline-block;padding:13px 26px;border-radius:12px;background:#5444d6;color:#fff;font-weight:800;text-decoration:none}
a:focus-visible{outline:3px solid #251f3d;outline-offset:3px}
.url{font:13px "JetBrains Mono",Consolas,monospace;overflow-wrap:anywhere}
.keep{background:#fcefc9;border-radius:10px;padding:10px 14px}
.from{color:#726b88;font-size:14px}
`;

// shortcut: the date is written in; change it if this notice is used for another move.
const page = (to, base) => `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>This site has moved</title>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;800&family=Fraunces:wght@700&display=swap">
<link rel="stylesheet" href="${base}/moved.css">
</head>
<body>
<main>
<span class="pin" aria-hidden="true"></span>
<p class="label">NOTICE</p>
<h1>This site is under maintenance</h1>
<p>All students: from <strong>2 December</strong>, upload your work on the new site.</p>
<a href="${escape(to)}">Open the new site</a>
<p class="url">${escape(new URL(to).host)}</p>
<p class="keep"><strong>Use your old credentials:</strong> the same ID and password as before.</p>
<p class="from">— Department of CSE</p>
</main>
</body>
</html>
`;

export function moved({ movedTo, basePath }) {
  const html = page(movedTo, basePath);
  const message = `This site is under maintenance. Use the new site: ${movedTo}`;
  return (req, res, next) => {
    if (req.path === `${basePath}/api/health`) return next();
    res.setHeader('Cache-Control', 'no-store');
    if (req.path === `${basePath}/api` || req.path.startsWith(`${basePath}/api/`)) return res.status(410).json({ error: 'moved', message });
    if (req.path === `${basePath}/moved.css`) return res.type('css').send(CSS);
    return res.type('html').send(html);
  };
}
