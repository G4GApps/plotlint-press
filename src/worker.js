import { handlePublicRequest, loadConfig } from "./worker/public-routes.mjs";
import { handleDashboardRequest } from "./worker/dashboard-routes.mjs";
import { runScheduled } from "./worker/scheduler.mjs";
import { renderStatusPage } from "./worker/templates.mjs";

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (path === "/dashboard" || path.startsWith("/api/dashboard") || path === "/api/beta-feedback.js") {
      const dashRes = await handleDashboardRequest(request, env, ctx);
      if (dashRes) return dashRes;
    }

    const pubRes = await handlePublicRequest(request, env, ctx);
    if (pubRes) return pubRes;

    const STATIC_PUBLIC_PATHS = new Set([
      "/favicon.ico",
      "/favicon.svg",
      "/favicon-32x32.png",
      "/apple-touch-icon.png",
      "/icon-192.png",
      "/icon-512.png",
      "/site.webmanifest",
    ]);

    if ((path.startsWith("/assets/") || STATIC_PUBLIC_PATHS.has(path)) && env?.ASSETS && typeof env.ASSETS.fetch === "function") {
      const assetRes = await env.ASSETS.fetch(request);
      if (path === "/site.webmanifest" && assetRes.ok) {
        const headers = new Headers(assetRes.headers);
        headers.set("content-type", "application/manifest+json; charset=utf-8");
        return new Response(assetRes.body, { status: assetRes.status, headers });
      }
      if (path === "/favicon.ico" && assetRes.ok) {
        const headers = new Headers(assetRes.headers);
        headers.set("content-type", "image/x-icon");
        return new Response(assetRes.body, { status: assetRes.status, headers });
      }
      return assetRes;
    }

    const config = await loadConfig(env, request.url);
    return new Response(
      renderStatusPage({
        config,
        heading: "Page Not Found",
        message: "The page you requested does not exist.",
        noindex: true,
        canonicalPath: path,
      }),
      {
        status: 404,
        headers: { "content-type": "text/html; charset=utf-8" },
      },
    );
  },

  async scheduled(controller, env, ctx) {
    const nowIso = controller?.scheduledTime
      ? new Date(controller.scheduledTime).toISOString()
      : new Date().toISOString();
    const task = runScheduled(env, nowIso);
    if (ctx && typeof ctx.waitUntil === "function") {
      ctx.waitUntil(task);
    }
    return task;
  },
};
