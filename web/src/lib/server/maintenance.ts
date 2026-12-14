/**
 * Maintenance mode. Switch: the MAINTENANCE variable in wrangler.jsonc ("1" = on, "" = off), then deploy.
 * While on, the Worker answers every request with this page (HTTP 503 + Retry-After, so search engines
 * keep the old pages) and the cron jobs do nothing. /.well-known/ files keep working (app links).
 */
export function isMaintenance(env: Record<string, unknown>): boolean {
  const v = String(env.MAINTENANCE ?? "").trim().toLowerCase();
  return v === "1" || v === "true" || v === "on";
}

const MESSAGE = "Platformani yanada takomillashtirish maqsadida texnik ishlar olib borilmoqda. Yuzaga kelgan noqulaylik uchun uzr so'raymiz.";

const HTML = `<!doctype html>
<html lang="uz">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#086B2E">
<title>WORFIX — Texnik ishlar</title>
<style>
*{box-sizing:border-box;margin:0}
html,body{height:100%}
body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#F4F7F2;color:#10261A;display:grid;place-items:center;padding:24px;-webkit-font-smoothing:antialiased}
main{width:100%;max-width:520px;text-align:center}
.mark{width:72px;height:72px;margin:0 auto 28px;border-radius:20px;background:linear-gradient(135deg,#086B2E,#4DAA27);display:grid;place-items:center;color:#fff;font-weight:700;font-size:34px;letter-spacing:-1px}
.brand{font-size:14px;letter-spacing:.14em;font-weight:600;color:#086B2E;margin-bottom:20px}
h1{font-size:clamp(26px,6vw,34px);line-height:1.2;font-weight:650;letter-spacing:-.02em;margin-bottom:16px}
p{font-size:17px;line-height:1.6;color:#3C5446}
.bar{height:4px;width:96px;margin:32px auto 0;border-radius:4px;background:#DCE7D6;overflow:hidden}
.bar i{display:block;height:100%;width:40%;border-radius:4px;background:#4DAA27;animation:go 1.8s ease-in-out infinite}
@keyframes go{0%{transform:translateX(-100%)}100%{transform:translateX(250%)}}
@media (prefers-reduced-motion:reduce){.bar i{animation:none;width:100%}}
</style>
</head>
<body>
<main>
<div class="mark" aria-hidden="true">W</div>
<div class="brand">WORFIX</div>
<h1>Texnik ishlar olib borilmoqda</h1>
<p>${MESSAGE}</p>
<div class="bar" aria-hidden="true"><i></i></div>
</main>
</body>
</html>`;

export function maintenanceResponse(request: Request): Response {
  const common = { "retry-after": "3600", "cache-control": "no-store", "x-robots-tag": "noindex" };
  const wantsPage = request.headers.get("sec-fetch-mode") === "navigate" || (request.headers.get("accept") ?? "").includes("text/html");
  if (wantsPage) {
    return new Response(request.method === "HEAD" ? null : HTML, { status: 503, headers: { ...common, "content-type": "text/html; charset=utf-8" } });
  }
  return new Response(request.method === "HEAD" ? null : JSON.stringify({ error: "maintenance", message: MESSAGE }), {
    status: 503,
    headers: { ...common, "content-type": "application/json; charset=utf-8" },
  });
}
