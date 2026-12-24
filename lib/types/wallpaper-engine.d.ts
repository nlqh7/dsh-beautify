/**
 * Hard-depend on `webServer` so the Loader waits for the HTTP server to mount
 * before running this plugin. A ctx.get() at mount time is racy: rows mount
 * concurrently and the webserver may not exist yet, which would silently skip
 * route registration and let the SPA fallback answer every request. This bundle
 * is web-only (its dsh.client declares platform "web"), so a hard injection is
 * correct; it is simply not added to headless/TUI profiles.
 * @param ctx Plugin context providing the web server and effect lifecycle.
 * @returns Cleanup function unregistering the wallpaper routes.
 */
export function registerWallpaperEngine(ctx: any): () => void;
//# sourceMappingURL=wallpaper-engine.d.ts.map