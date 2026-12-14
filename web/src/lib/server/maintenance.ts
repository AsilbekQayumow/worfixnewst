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

const LOGO = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="405 337 727 386" class="logo" role="img" aria-label="WORFIX">
<defs>
<linearGradient id="wfBase" gradientUnits="userSpaceOnUse" x1="0" y1="349" x2="0" y2="711"><stop offset="0" stop-color="#086B2E"/><stop offset="1" stop-color="#055A28"/></linearGradient>
<linearGradient id="wfLeaf" gradientUnits="userSpaceOnUse" x1="840" y1="470" x2="1120" y2="350"><stop offset="0" stop-color="#0A6A2C"/><stop offset="0.4" stop-color="#2E831F"/><stop offset="1" stop-color="#4DAA27"/></linearGradient>
<linearGradient id="wfDark" gradientUnits="userSpaceOnUse" x1="0" y1="400" x2="0" y2="690"><stop offset="0" stop-color="#023F1C" stop-opacity="0"/><stop offset="1" stop-color="#023F1C" stop-opacity="0.95"/></linearGradient>
<clipPath id="wfClip"><path fill-rule="evenodd" d="M1041.9,519.3 L1040.6,518.5 L1038.0,518.1 L1008.5,518.0 L997.5,517.1 L971.0,518.0 L957.8,517.9 L949.2,517.1 L937.2,518.0 L925.5,517.0 L903.5,517.0 L883.8,518.5 L878.8,520.3 L873.6,523.5 L869.0,527.7 L865.8,532.5 L852.6,562.0 L793.7,705.6 L794.0,708.5 L796.4,709.6 L805.5,710.7 L847.8,710.7 L861.0,709.0 L865.7,707.2 L869.9,704.6 L874.8,699.6 L878.8,692.5 L918.5,595.8 L920.9,592.0 L923.4,590.3 L927.3,589.8 L991.8,589.6 L998.5,588.1 L1005.7,584.6 L1013.4,578.5 L1019.9,569.5 L1037.7,533.8 L1042.0,522.6Z M1118.2,352.3 L1117.0,349.8 L1112.5,349.0 L951.2,349.1 L932.8,350.3 L915.8,353.2 L901.8,357.7 L889.8,363.1 L879.5,369.4 L866.6,379.9 L855.7,391.8 L848.1,403.0 L840.6,416.8 L826.0,448.0 L817.9,466.8 L795.2,522.7 L793.7,525.7 L792.4,526.7 L790.7,525.9 L788.6,522.5 L749.5,438.5 L745.5,430.8 L741.5,424.8 L733.3,416.5 L725.5,412.4 L720.8,411.3 L715.5,411.1 L710.8,411.7 L706.0,413.1 L699.8,416.3 L695.2,419.8 L690.0,425.8 L685.1,433.0 L675.0,451.0 L658.5,483.0 L625.5,550.4 L624.0,552.6 L622.5,553.5 L621.4,553.0 L620.0,551.3 L613.6,538.5 L546.4,393.2 L539.8,381.0 L532.1,371.3 L525.2,366.0 L518.5,362.3 L510.2,359.3 L500.8,357.6 L423.0,358.0 L419.5,358.8 L418.4,361.0 L419.8,366.0 L432.6,395.8 L459.2,455.0 L554.5,661.8 L563.1,678.8 L576.5,697.6 L581.1,701.9 L586.8,705.6 L592.8,708.1 L599.0,709.5 L622.2,709.7 L630.2,708.7 L639.0,704.9 L646.2,699.4 L651.9,692.0 L657.8,681.8 L690.8,610.8 L708.1,575.3 L711.1,570.4 L712.2,570.1 L713.4,570.7 L716.6,576.0 L761.0,673.7 L764.3,679.8 L765.5,680.9 L766.6,680.8 L768.1,678.8 L802.2,592.8 L818.0,554.8 L829.5,529.5 L838.1,512.2 L846.5,497.0 L857.3,480.5 L868.1,466.4 L883.4,449.8 L900.3,435.8 L916.2,424.9 L932.2,416.1 L948.2,409.4 L964.5,403.6 L987.5,398.2 L1001.2,396.0 L1023.4,394.4 L1024.2,395.1 L1022.5,396.0 L1009.0,399.0 L996.0,402.8 L973.8,410.9 L956.5,419.3 L941.8,428.1 L933.0,434.2 L925.0,440.9 L912.1,453.5 L902.3,466.8 L897.7,475.0 L896.9,478.5 L897.9,479.8 L900.3,480.3 L909.0,479.8 L970.5,479.7 L982.2,478.8 L1007.8,478.7 L1028.8,475.4 L1042.8,471.1 L1057.2,463.9 L1067.0,457.3 L1079.4,444.5 L1084.9,437.0 L1093.4,421.5 L1100.4,405.0 L1116.2,360.8Z"/></clipPath>
</defs>
<path fill-rule="evenodd" fill="url(#wfBase)" d="M1041.9,519.3 L1040.6,518.5 L1038.0,518.1 L1008.5,518.0 L997.5,517.1 L971.0,518.0 L957.8,517.9 L949.2,517.1 L937.2,518.0 L925.5,517.0 L903.5,517.0 L883.8,518.5 L878.8,520.3 L873.6,523.5 L869.0,527.7 L865.8,532.5 L852.6,562.0 L793.7,705.6 L794.0,708.5 L796.4,709.6 L805.5,710.7 L847.8,710.7 L861.0,709.0 L865.7,707.2 L869.9,704.6 L874.8,699.6 L878.8,692.5 L918.5,595.8 L920.9,592.0 L923.4,590.3 L927.3,589.8 L991.8,589.6 L998.5,588.1 L1005.7,584.6 L1013.4,578.5 L1019.9,569.5 L1037.7,533.8 L1042.0,522.6Z M1118.2,352.3 L1117.0,349.8 L1112.5,349.0 L951.2,349.1 L932.8,350.3 L915.8,353.2 L901.8,357.7 L889.8,363.1 L879.5,369.4 L866.6,379.9 L855.7,391.8 L848.1,403.0 L840.6,416.8 L826.0,448.0 L817.9,466.8 L795.2,522.7 L793.7,525.7 L792.4,526.7 L790.7,525.9 L788.6,522.5 L749.5,438.5 L745.5,430.8 L741.5,424.8 L733.3,416.5 L725.5,412.4 L720.8,411.3 L715.5,411.1 L710.8,411.7 L706.0,413.1 L699.8,416.3 L695.2,419.8 L690.0,425.8 L685.1,433.0 L675.0,451.0 L658.5,483.0 L625.5,550.4 L624.0,552.6 L622.5,553.5 L621.4,553.0 L620.0,551.3 L613.6,538.5 L546.4,393.2 L539.8,381.0 L532.1,371.3 L525.2,366.0 L518.5,362.3 L510.2,359.3 L500.8,357.6 L423.0,358.0 L419.5,358.8 L418.4,361.0 L419.8,366.0 L432.6,395.8 L459.2,455.0 L554.5,661.8 L563.1,678.8 L576.5,697.6 L581.1,701.9 L586.8,705.6 L592.8,708.1 L599.0,709.5 L622.2,709.7 L630.2,708.7 L639.0,704.9 L646.2,699.4 L651.9,692.0 L657.8,681.8 L690.8,610.8 L708.1,575.3 L711.1,570.4 L712.2,570.1 L713.4,570.7 L716.6,576.0 L761.0,673.7 L764.3,679.8 L765.5,680.9 L766.6,680.8 L768.1,678.8 L802.2,592.8 L818.0,554.8 L829.5,529.5 L838.1,512.2 L846.5,497.0 L857.3,480.5 L868.1,466.4 L883.4,449.8 L900.3,435.8 L916.2,424.9 L932.2,416.1 L948.2,409.4 L964.5,403.6 L987.5,398.2 L1001.2,396.0 L1023.4,394.4 L1024.2,395.1 L1022.5,396.0 L1009.0,399.0 L996.0,402.8 L973.8,410.9 L956.5,419.3 L941.8,428.1 L933.0,434.2 L925.0,440.9 L912.1,453.5 L902.3,466.8 L897.7,475.0 L896.9,478.5 L897.9,479.8 L900.3,480.3 L909.0,479.8 L970.5,479.7 L982.2,478.8 L1007.8,478.7 L1028.8,475.4 L1042.8,471.1 L1057.2,463.9 L1067.0,457.3 L1079.4,444.5 L1084.9,437.0 L1093.4,421.5 L1100.4,405.0 L1116.2,360.8Z"/>
<polygon clip-path="url(#wfClip)" fill="url(#wfDark)" points="400,330 600,330 624,552 563,692 400,720"/>
<path fill-rule="evenodd" fill="url(#wfLeaf)" d="M768.6,659.2 L769.7,660.3 L771.3,659.4 L770.2,658.4Z M602.7,609.0 L601.6,609.2 L600.6,610.5 L600.4,612.1 L601.0,613.0 L602.3,612.8 L603.3,611.6 L603.5,610.0Z M881.9,519.4 L892.3,518.6 L1040.4,518.4 L1009.8,518.2 L997.2,517.2 L970.2,518.2 L949.5,517.3 L937.2,518.1 L924.8,517.1 L907.5,517.0 L886.3,518.5Z M419.1,361.0 L419.7,362.3 L421.1,362.6 L428.4,359.3 L433.5,358.6 L488.4,358.4 L424.1,358.2 L420.3,358.9Z M1117.4,351.0 L1115.0,349.5 L1109.5,349.0 L951.5,349.1 L932.2,350.4 L916.2,353.1 L902.2,357.5 L890.0,363.0 L878.5,370.2 L865.6,380.9 L855.2,392.6 L847.0,405.0 L839.8,418.5 L818.4,465.5 L812.4,480.7 L811.0,489.1 L809.5,493.5 L804.8,500.2 L802.1,505.8 L797.4,517.7 L797.1,522.0 L798.8,523.1 L801.4,522.8 L807.9,518.5 L811.1,517.3 L813.9,517.4 L816.0,518.7 L817.9,521.8 L819.1,526.1 L817.3,531.8 L817.3,543.8 L818.7,546.2 L820.9,546.0 L824.3,540.7 L828.0,530.7 L842.2,504.4 L850.3,491.0 L866.7,468.1 L884.1,449.3 L904.5,432.7 L917.0,424.5 L929.2,417.6 L940.2,412.6 L959.2,405.4 L981.5,399.5 L1001.8,396.0 L1019.6,394.6 L1023.4,395.0 L1020.9,396.3 L1008.2,399.3 L994.2,403.4 L975.8,410.1 L957.0,419.0 L940.8,428.8 L924.6,441.3 L911.1,454.7 L904.6,463.3 L899.4,471.7 L897.5,476.4 L898.1,479.1 L901.9,480.1 L969.0,479.7 L983.0,478.8 L1009.2,478.5 L1023.5,476.4 L1034.0,474.1 L1043.5,470.7 L1054.5,465.4 L1064.0,459.5 L1071.5,453.0 L1081.6,441.6 L1089.2,429.8 L1096.6,414.2 L1107.9,384.8 L1117.0,358.0 L1117.9,353.5Z"/>
</svg>`;

const HTML = `<!doctype html>
<html lang="uz">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<meta name="robots" content="noindex,nofollow">
<meta name="theme-color" content="#F4F8F1">
<title>WORFIX — Texnik ishlar</title>
<style>
*{box-sizing:border-box;margin:0}
html,body{min-height:100%}
body{min-height:100vh;min-height:100dvh;font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:#10261A;-webkit-font-smoothing:antialiased;
display:grid;place-items:center;padding:24px;
background:radial-gradient(60% 45% at 50% 0%,#E3F1D8 0%,rgba(227,241,216,0) 70%),radial-gradient(50% 40% at 100% 100%,#DDEFD3 0%,rgba(221,239,211,0) 70%),#F6F9F3}
main{width:100%;max-width:560px;text-align:center;animation:in .7s cubic-bezier(.23,1,.32,1) both}
.logo{display:block;width:min(240px,62vw);height:auto;margin:0 auto 36px;filter:drop-shadow(0 10px 18px rgba(8,107,46,.18))}
.card{background:rgba(255,255,255,.78);border:1px solid rgba(8,107,46,.10);border-radius:24px;padding:36px 28px 32px;box-shadow:0 1px 2px rgba(16,38,26,.04),0 18px 48px -18px rgba(8,107,46,.22)}
.chip{display:inline-flex;align-items:center;gap:8px;font-size:13px;font-weight:600;color:#086B2E;background:#E6F3DE;border-radius:999px;padding:7px 14px;margin-bottom:20px}
.chip i{width:8px;height:8px;border-radius:50%;background:#4DAA27;animation:pulse 1.8s ease-in-out infinite}
h1{font-size:clamp(24px,6vw,32px);line-height:1.2;font-weight:700;letter-spacing:-.02em;margin-bottom:14px}
p{font-size:16.5px;line-height:1.65;color:#3C5446}
.bar{height:4px;width:112px;margin:28px auto 0;border-radius:4px;background:#DCE7D6;overflow:hidden}
.bar b{display:block;height:100%;width:40%;border-radius:4px;background:linear-gradient(90deg,#086B2E,#4DAA27);animation:go 1.8s ease-in-out infinite}
.foot{margin-top:22px;font-size:13px;letter-spacing:.08em;color:#6B8274}
@keyframes in{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
@keyframes go{0%{transform:translateX(-100%)}100%{transform:translateX(280%)}}
@keyframes pulse{0%,100%{opacity:1}50%{opacity:.35}}
@media (prefers-reduced-motion:reduce){main,.chip i,.bar b{animation:none}.bar b{width:100%}}
</style>
</head>
<body>
<main>
${LOGO}
<div class="card">
<div class="chip"><i></i>Texnik ishlar</div>
<h1>Platforma takomillashtirilmoqda</h1>
<p>${MESSAGE}</p>
<div class="bar" aria-hidden="true"><b></b></div>
</div>
<div class="foot">worfix.uz</div>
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
