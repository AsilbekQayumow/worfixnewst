/**
 * The server functions, by name. The browser calls them at /.netlify/functions/<name> (that path is kept so
 * the app works unchanged on Netlify and on Cloudflare): Netlify runs web/netlify/functions/*.mts,
 * Cloudflare routes the same path in web/worker.ts to the same handlers.
 */
import { handleMissions, handleVerify } from "../ai/handlers";
import { handleGeocode, handleRoute } from "../map/server";
import { handleAiReview, handleShopFulfil } from "./handlers";
import { handlePushRegister, handlePushSend, handlePushUnregister } from "./push";
import { handleWidget, handleWidgetToken } from "./widget";
import { handleEmergencyBroadcast } from "./v6";
import { handlePlay } from "./v7";
import { handleLoginName, handleUsernameCheck } from "./v8";
import { handleContact, handleMailReset, handleMailVerify } from "./v9";
import { handleClientError, handleClientErrors, handleClientPerf, handlePerfStats, handleFlagRemove, handleTerritoryCapture, handleTerritoryDefend } from "./v11";

import { handleChannelCards } from "./channel-panel";
import { handleCare, handleCarePhoto } from "./care";
import { handleHealth } from "./health";
import { handleTelegramConfig, handleTelegramLogin } from "./tg-login";
import { handleTelegramCallback, handleTelegramStart } from "./tg-oidc";
import { handlePublicStats, handleTelegram, handleTelegramLink, handleTranslate } from "./v14";

export const FUNCTIONS: Record<string, { method: "GET" | "POST"; run: (req: Request) => Promise<Response> }> = {
  "ai-missions": { method: "POST", run: handleMissions },
  "ai-verify": { method: "POST", run: handleVerify },
  "ai-review": { method: "POST", run: handleAiReview },
  "shop-fulfil": { method: "POST", run: handleShopFulfil },
  "map-route": { method: "POST", run: handleRoute },
  "map-geocode": { method: "GET", run: handleGeocode },
  // v5: the WORFIX app (Android/iOS)
  "push-register": { method: "POST", run: handlePushRegister },
  "push-unregister": { method: "POST", run: handlePushUnregister },
  "push-send": { method: "POST", run: handlePushSend },
  "widget-token": { method: "POST", run: handleWidgetToken },
  "widget": { method: "GET", run: handleWidget },
  // v6: the emergency notice to everyone in the area (feature 19)
  "emergency-broadcast": { method: "POST", run: handleEmergencyBroadcast },
  // v7: every game reward (chests, quizzes, quests, season pass, looks, battles, duels)
  "play": { method: "POST", run: handlePlay },
  // v8: sign in with a username
  "login-name": { method: "POST", run: handleLoginName },
  "username-check": { method: "GET", run: handleUsernameCheck },
  // v9: email through Resend (contact form, verification and reset emails)
  "contact": { method: "POST", run: handleContact },
  "mail-verify": { method: "POST", run: handleMailVerify },
  "mail-reset": { method: "POST", run: handleMailReset },
  // v11: a walk becomes area on the server (fair play, forts, revenge); an admin takes down a reported flag
  "territory-capture": { method: "POST", run: handleTerritoryCapture },
  "territory-defend": { method: "POST", run: handleTerritoryDefend },
  "flag-remove": { method: "POST", run: handleFlagRemove },
  // v12: errors from people's phones, and the admin's list of them
  "client-error": { method: "POST", run: handleClientError },
  "client-errors": { method: "GET", run: handleClientErrors },
  // v15: how fast pages load, and the admin's list of the slowest
  "client-perf": { method: "POST", run: handleClientPerf },
  "perf-stats": { method: "GET", run: handlePerfStats },
  // v14
  "public-stats": { method: "GET", run: handlePublicStats },
  "telegram": { method: "POST", run: handleTelegram },
  "telegram-link": { method: "POST", run: handleTelegramLink },
  // sign in with Telegram (Login Widget): the bot id for the button, then a Firebase custom token
  "telegram-config": { method: "GET", run: handleTelegramConfig },
  "telegram-login": { method: "POST", run: handleTelegramLogin },
  // the new Log In With Telegram (OpenID Connect): confirm in Telegram, the site gets the name, photo and phone
  "telegram-start": { method: "GET", run: handleTelegramStart },
  "telegram-callback": { method: "GET", run: handleTelegramCallback },
  "translate": { method: "POST", run: handleTranslate },
  // the admin's card editor (a Telegram Mini App), signed in with Telegram initData
  "channel-cards": { method: "POST", run: handleChannelCards },
  // v20: problems, five-minute jobs, trees, the waiting list
  "care": { method: "POST", run: handleCare },
  "care-photo": { method: "GET", run: handleCarePhoto },
  // uptime: the site, the database and the cron's heartbeat
  "health": { method: "GET", run: handleHealth },
};
