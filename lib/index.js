import fs, { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, renameSync, statSync, writeFileSync } from "node:fs";
import path, { basename, dirname, join, normalize, resolve, sep } from "node:path";
import { exec, execFileSync } from "node:child_process";
import os from "node:os";
import dns from "node:dns";
import { fileURLToPath } from "node:url";
import { createHash } from "node:crypto";
import https from "node:https";
import z from "@deepseek-ai/schemastery";
//#region lib/types/wallpaper-engine-mime.js
/**
* Resolve the content type for a Wallpaper Engine project asset.
* @param absPath Absolute asset path whose extension determines the response type.
* @returns MIME type suitable for browser rendering, with text encodings where needed.
*/
function mimeFor(absPath) {
	return {
		mp4: "video/mp4",
		m4v: "video/mp4",
		webm: "video/webm",
		mkv: "video/x-matroska",
		avi: "video/x-msvideo",
		mov: "video/quicktime",
		html: "text/html; charset=utf-8",
		htm: "text/html; charset=utf-8",
		css: "text/css; charset=utf-8",
		js: "text/javascript; charset=utf-8",
		json: "application/json; charset=utf-8",
		jpg: "image/jpeg",
		jpeg: "image/jpeg",
		gif: "image/gif",
		png: "image/png",
		webp: "image/webp",
		svg: "image/svg+xml",
		ico: "image/x-icon",
		mp3: "audio/mpeg",
		wav: "audio/wav",
		ogg: "audio/ogg",
		woff: "font/woff",
		woff2: "font/woff2",
		ttf: "font/ttf",
		otf: "font/otf",
		eot: "application/vnd.ms-fontobject"
	}[absPath.slice(absPath.lastIndexOf(".") + 1).toLowerCase()] || "application/octet-stream";
}
//#endregion
//#region lib/types/wallpaper-engine-html.js
const AUDIO_HOOK = "<script>window.wallpaperRegisterAudioListener=function(){};<\/script>";
/**
* Install the Wallpaper Engine audio compatibility hook before every other script.
* @param html Wallpaper HTML entry served by the local host.
* @returns HTML with the audio hook after any doctype declaration.
*/
function withWallpaperAudioHook(html) {
	const doctype = /<!doctype[^>]*>/i.exec(html);
	if (doctype?.index !== void 0) {
		const end = doctype.index + doctype[0].length;
		return `${html.slice(0, end)}\n${AUDIO_HOOK}\n${html.slice(end)}`;
	}
	return `${AUDIO_HOOK}\n${html}`;
}
//#endregion
//#region lib/types/wallpaper-engine.js
/**
* dsh-wallpaper-engine — host half.
*
* A Cordis plugin (loaded as an out-of-tree bundle row, see cordis.patch.yml)
* that bridges the local Wallpaper Engine install into the DSH web GUI.
*
* Responsibilities, all through the DSH webserver service (`ctx.webServer`):
*   1. Locate the Wallpaper Engine install (Steam app 431960) by reading
*      Steam's libraryfolders.vdf, so non-default Steam drives work.
*   2. Enumerate installed wallpapers of the two *portable* kinds:
*        - type "video"  → the project's `.mp4` (or other media) file
*        - type "web"    → the project's HTML entry
*      Scene (native 3D) and Application wallpapers are listed too, but only
*      their preview image is served (they cannot be rendered here — see README).
*   3. Serve a JSON inventory and the media/preview bytes over loopback HTTP
*      routes the browser half fetches directly (same-origin):
*        GET /wallpaper-engine/inventory          → { installDir, wallpapers:[…], playlists:[…] }
*        GET /wallpaper-engine/media/<token>      → video / html (Range supported)
*        GET /wallpaper-engine/preview/<token>    → preview image
*
* The plugin contributes no model-visible tool and no prompt text. Every route
* is registered through the plugin fiber so it unwinds on unload. `webServer`
* is treated as optional (guarded with ctx.get) so the bundle also loads in a
* headless/TUI profile that has no HTTP server.
*/
/** Steam appid for Wallpaper Engine. */
const WE_APPID = "431960";
/** Request path prefix under which this bundle's HTTP surface lives. */
const BASE = "/wallpaper-engine";
/** Common Steam install locations probed when libraryfolders.vdf is missing. */
const STEAM_PROBE_DIRS = [
	"C:\\Program Files (x86)\\Steam",
	"C:\\Program Files\\Steam",
	"D:\\Steam",
	"D:\\SteamLibrary",
	"E:\\SteamLibrary"
];
/** Steam root recorded by the Windows installer; the probe list misses custom dirs. */
function steamPathFromRegistry() {
	if (process.platform !== "win32") return null;
	try {
		const out = execFileSync(join(process.env.SystemRoot || "C:\\Windows", "System32", "reg.exe"), [
			"query",
			"HKCU\\Software\\Valve\\Steam",
			"/v",
			"SteamPath"
		], {
			encoding: "utf8",
			windowsHide: true,
			timeout: 5e3,
			stdio: [
				"ignore",
				"pipe",
				"ignore"
			]
		});
		const m = /SteamPath\s+REG_SZ\s+(.+)/i.exec(out);
		return m ? normalize(m[1].trim()) : null;
	} catch {
		return null;
	}
}
/** Probe list with the registered Steam root first, when it is known. */
function steamProbeDirs() {
	const reg = steamPathFromRegistry();
	return reg ? [reg, ...STEAM_PROBE_DIRS] : STEAM_PROBE_DIRS;
}
/** Valve KeyValues parser for libraryfolders.vdf: libraries owning WE. */
function librariesFromVdf(vdfPath) {
	const text = readFileSync(vdfPath, "utf8");
	const libs = [];
	let current = null;
	for (const line of text.split(/\r?\n/)) {
		const m = /^\s*"path"\s+"([^"]+)"\s*$/.exec(line);
		if (m) {
			current = m[1].replace(/\\\\/g, "\\");
			continue;
		}
		if (current && line.includes(WE_APPID) && !libs.includes(current)) libs.push(current);
	}
	return libs;
}
/** Locate the install directory (holds wallpaper32.exe). */
function locateWallpaperEngine() {
	const candidates = [];
	const libraries = [];
	const probes = steamProbeDirs();
	for (const probe of probes) {
		const vdf = join(probe, "steamapps", "libraryfolders.vdf");
		if (existsSync(vdf)) try {
			libraries.push(...librariesFromVdf(vdf));
		} catch {}
	}
	const roots = [...probes, ...libraries];
	for (const root of roots) candidates.push(join(root, "steamapps", "common", "wallpaper_engine"));
	candidates.push("C:\\Program Files (x86)\\Wallpaper Engine");
	const seen = /* @__PURE__ */ new Set();
	for (const raw of candidates) {
		const dir = normalize(raw);
		if (seen.has(dir)) continue;
		seen.add(dir);
		if (existsSync(join(dir, "wallpaper32.exe"))) return dir;
	}
	return null;
}
/** Libraries that own Wallpaper Engine (for the workshop content root). */
function owningLibraries() {
	const libs = [];
	for (const probe of steamProbeDirs()) {
		const vdf = join(probe, "steamapps", "libraryfolders.vdf");
		if (existsSync(vdf)) try {
			libs.push(...librariesFromVdf(vdf));
		} catch {}
		if (existsSync(join(probe, "steamapps", "common", "wallpaper_engine"))) libs.push(probe);
	}
	return [...new Set(libs)];
}
function inferType(file) {
	if (/\.(mp4|webm|mkv|avi|mov)$/i.test(file)) return "video";
	if (/\.(html?|js)$/i.test(file)) return "web";
	return "scene";
}
const KINDS = [
	"scene",
	"video",
	"web",
	"application"
];
/** Preview image fallbacks, in order, when project.json omits `preview`. */
const PREVIEW_FALLBACKS = [
	"preview.jpg",
	"preview.webp",
	"preview.png",
	"scene/preview.jpg",
	"scene/preview.webp",
	"scene/preview.png"
];
function readProject(dir) {
	const pj = join(dir, "project.json");
	if (!existsSync(pj)) return null;
	try {
		const o = JSON.parse(readFileSync(pj, "utf8"));
		if (!o || typeof o !== "object" || !o.file) return null;
		let type = typeof o.type === "string" ? o.type.toLowerCase() : inferType(o.file);
		if (!KINDS.includes(type)) type = "scene";
		let preview = typeof o.preview === "string" && o.preview ? o.preview : null;
		if (!preview) {
			for (const candidate of PREVIEW_FALLBACKS) if (existsSync(resolve(dir, candidate))) {
				preview = candidate;
				break;
			}
		}
		return {
			id: basename(dir),
			title: typeof o.title === "string" ? o.title : basename(dir),
			type,
			file: o.file,
			preview,
			dir
		};
	} catch {
		return null;
	}
}
function enumerateWallpapers(installDir, libraryDirs) {
	const found = /* @__PURE__ */ new Map();
	const roots = [];
	if (installDir) for (const sub of ["defaultprojects", "myprojects"]) {
		const p = join(installDir, "projects", sub);
		if (existsSync(p)) roots.push(p);
	}
	for (const lib of libraryDirs) {
		const ws = join(lib, "steamapps", "workshop", "content", WE_APPID);
		if (existsSync(ws)) roots.push(ws);
	}
	for (const root of roots) {
		let entries = [];
		try {
			entries = readdirSync(root);
		} catch {
			continue;
		}
		for (const entry of entries) {
			const dir = join(root, entry);
			let st;
			try {
				st = statSync(dir);
			} catch {
				continue;
			}
			if (!st.isDirectory()) continue;
			const proj = readProject(dir);
			if (!proj || found.has(proj.id)) continue;
			proj.fileAbs = resolve(dir, proj.file);
			proj.previewAbs = proj.preview ? resolve(dir, proj.preview) : null;
			found.set(proj.id, proj);
		}
	}
	return [...found.values()].sort((a, b) => (a.title || "").localeCompare(b.title || ""));
}
function pathKey(file) {
	return normalize(String(file).replace(/\//g, "\\")).toLowerCase();
}
function playlistId(profileName, index, name) {
	return Buffer.from(`${profileName}\0${index}\0${name}`, "utf8").toString("base64url");
}
function playlistRows(profile) {
	const general = profile && typeof profile === "object" ? profile.general : null;
	if (!general || typeof general !== "object") return [];
	if (Array.isArray(general.playlists) && general.playlists.length) return general.playlists;
	const selected = general.wallpaperconfig && general.wallpaperconfig.selectedwallpapers;
	if (!selected || typeof selected !== "object") return [];
	return Object.values(selected).map((monitor) => monitor && monitor.playlist).filter((playlist) => playlist && typeof playlist === "object");
}
function readPlaylists(installDir) {
	if (!installDir) return [];
	const configPath = join(installDir, "config.json");
	if (!existsSync(configPath)) return [];
	let config;
	try {
		config = JSON.parse(readFileSync(configPath, "utf8"));
	} catch {
		return [];
	}
	const result = [];
	const seen = /* @__PURE__ */ new Set();
	for (const [profileName, profile] of Object.entries(config || {})) for (const [index, row] of playlistRows(profile).entries()) {
		const items = Array.isArray(row.items) ? row.items.filter((item) => typeof item === "string" && item.trim()) : [];
		if (!items.length) continue;
		const name = typeof row.name === "string" && row.name.trim() ? row.name.trim() : `Playlist ${index + 1}`;
		const signature = `${name}\0${items.join("\0")}`;
		if (seen.has(signature)) continue;
		seen.add(signature);
		const settings = row.settings && typeof row.settings === "object" ? row.settings : {};
		result.push({
			id: playlistId(profileName, index, name),
			name,
			items,
			order: settings.order === "random" ? "random" : "sequence",
			delay: typeof settings.delay === "number" ? settings.delay : null
		});
	}
	return result;
}
function playlistItemId(item, byPath, byId) {
	const exact = byPath.get(pathKey(item));
	if (exact) return exact;
	const match = /[\\/]431960[\\/]([^\\/]+)(?:[\\/]|$)/i.exec(item);
	const project = match ? byId.get(match[1]) : null;
	if (project) return project.id;
	const folder = /[\\/]([^\\/]+)[\\/][^\\/]+$/i.exec(item);
	if (folder && byId.has(folder[1])) return folder[1];
	return null;
}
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
function registerWallpaperEngine(ctx) {
	const webServer = ctx.webServer;
	if (!webServer || typeof webServer.register !== "function") return () => {};
	const mediaMap = /* @__PURE__ */ new Map();
	const tokenFor = (absPath) => {
		const token = Buffer.from(absPath, "utf8").toString("base64url");
		mediaMap.set(token, absPath);
		return token;
	};
	const INVENTORY_TTL_MS = 3e4;
	let inventoryCache = null;
	let inventoryCacheAt = 0;
	function getInventory() {
		const now = Date.now();
		if (inventoryCache && now - inventoryCacheAt < INVENTORY_TTL_MS) return inventoryCache;
		inventoryCache = buildInventory();
		inventoryCacheAt = now;
		return inventoryCache;
	}
	function buildInventory() {
		const installDir = locateWallpaperEngine();
		const all = enumerateWallpapers(installDir, owningLibraries());
		const byPath = new Map(all.map((w) => [pathKey(w.fileAbs), w.id]));
		const byId = new Map(all.map((w) => [w.id, w]));
		const wallpapers = all.map((w) => {
			const hasMedia = w.type === "video" || w.type === "web" ? existsSync(w.fileAbs) : false;
			const hasPreview = w.previewAbs && existsSync(w.previewAbs);
			return {
				id: w.id,
				title: w.title,
				type: w.type,
				playable: hasMedia,
				media: hasMedia ? w.type === "web" ? `${BASE}/media/${tokenFor(w.dir)}/` : `${BASE}/media/${tokenFor(w.fileAbs)}` : null,
				preview: hasPreview ? `${BASE}/preview/${tokenFor(w.previewAbs)}` : null
			};
		});
		const playableIds = new Set(wallpapers.filter((w) => w.playable).map((w) => w.id));
		const playlists = readPlaylists(installDir).map((playlist) => {
			const ids = [];
			const seenIds = /* @__PURE__ */ new Set();
			for (const item of playlist.items) {
				const id = playlistItemId(item, byPath, byId);
				if (id && !seenIds.has(id)) {
					seenIds.add(id);
					ids.push(id);
				}
			}
			return {
				id: playlist.id,
				name: playlist.name,
				order: playlist.order,
				delay: playlist.delay,
				wallpaperIds: ids,
				total: ids.length,
				portableCount: ids.filter((id) => playableIds.has(id)).length,
				unresolvedCount: Math.max(0, playlist.items.length - ids.length)
			};
		});
		return {
			installDir,
			total: wallpapers.length,
			portableCount: wallpapers.filter((w) => w.playable).length,
			wallpapers,
			playlists
		};
	}
	const disposers = [];
	disposers.push(webServer.register({
		kind: "exact",
		path: `${BASE}/inventory`,
		handler: (req, res) => {
			try {
				const payload = JSON.stringify(getInventory());
				res.setHeader("Content-Type", "application/json; charset=utf-8");
				res.setHeader("Cache-Control", "no-store");
				res.end(payload);
			} catch (err) {
				res.statusCode = 500;
				res.setHeader("Content-Type", "application/json");
				res.end(JSON.stringify({ error: String(err && err.message ? err.message : err) }));
			}
		}
	}));
	function streamToRes(absPath, opts, res) {
		const stream = createReadStream(absPath, opts);
		stream.on("error", (err) => {
			try {
				res.destroy();
			} catch {}
			console.warn("[wallpaper-engine] read failed:", String(err && err.message ? err.message : err), absPath);
		});
		res.on("close", () => {
			try {
				stream.destroy();
			} catch {}
		});
		stream.pipe(res);
	}
	function serveFile(absPath, req, res) {
		if (!absPath || !existsSync(absPath)) {
			res.statusCode = 404;
			res.end("not found");
			return;
		}
		let st;
		try {
			st = statSync(absPath);
		} catch {
			res.statusCode = 404;
			res.end("not found");
			return;
		}
		if (!st.isFile()) {
			res.statusCode = 404;
			res.end("not found");
			return;
		}
		res.setHeader("Content-Type", mimeFor(absPath));
		res.setHeader("Accept-Ranges", "bytes");
		const range = req.headers.range;
		if (!range && mimeFor(absPath).startsWith("text/html")) {
			const html = withWallpaperAudioHook(readFileSync(absPath, "utf8"));
			res.setHeader("Content-Length", String(Buffer.byteLength(html, "utf8")));
			res.end(html);
			return;
		}
		const m = range ? /bytes=(\d*)-(\d*)/.exec(range) : null;
		if (range && m) {
			let start;
			let end;
			if (m[1] === "" && m[2] !== "") {
				const n = parseInt(m[2], 10);
				if (!(n > 0) || n >= st.size) {
					res.statusCode = 416;
					res.setHeader("Content-Range", `bytes */${st.size}`);
					res.end();
					return;
				}
				start = st.size - n;
				end = st.size - 1;
			} else {
				start = m[1] ? parseInt(m[1], 10) : 0;
				end = m[2] ? Math.min(parseInt(m[2], 10), st.size - 1) : st.size - 1;
			}
			if (Number.isNaN(start)) start = 0;
			if (Number.isNaN(end) || end >= st.size) end = st.size - 1;
			if (start > end || start >= st.size) {
				res.statusCode = 416;
				res.setHeader("Content-Range", `bytes */${st.size}`);
				res.end();
				return;
			}
			res.statusCode = 206;
			res.setHeader("Content-Range", `bytes ${start}-${end}/${st.size}`);
			res.setHeader("Content-Length", String(end - start + 1));
			streamToRes(absPath, {
				start,
				end
			}, res);
			return;
		}
		res.setHeader("Content-Length", String(st.size));
		streamToRes(absPath, null, res);
	}
	function resolveMediaToken(token) {
		const abs = mediaMap.get(token);
		if (abs) return abs;
		const slash = token.indexOf("/");
		if (slash <= 0) return null;
		const dirToken = token.slice(0, slash);
		const rel = token.slice(slash + 1);
		const dir = mediaMap.get(dirToken);
		if (!dir || !existsSync(dir)) return null;
		let st;
		try {
			st = statSync(dir);
		} catch {
			return null;
		}
		if (!st.isDirectory()) return null;
		let entry = "index.html";
		const pj = join(dir, "project.json");
		if (existsSync(pj)) try {
			const o = JSON.parse(readFileSync(pj, "utf8"));
			if (o && typeof o.file === "string" && o.file.trim()) entry = o.file;
		} catch {}
		const target = rel ? resolve(dir, rel) : resolve(dir, entry);
		const base = normalize(resolve(dir));
		const norm = normalize(target);
		if (norm === base) return null;
		const basePrefix = base.endsWith(sep) ? base : base + sep;
		if (!(process.platform === "win32" ? norm.toLowerCase().startsWith(basePrefix.toLowerCase()) : norm.startsWith(basePrefix))) return null;
		if (rel && !/\.[^\\/]+$/.test(rel) && !existsSync(norm)) return resolve(dir, entry);
		return norm;
	}
	for (const seg of ["media", "preview"]) {
		const prefix = `${BASE}/${seg}/`;
		disposers.push(webServer.register({
			kind: "prefix",
			path: `${BASE}/${seg}`,
			handler: (req, res) => {
				const pathname = new URL(req.url || "/", "http://x").pathname;
				let token;
				try {
					token = decodeURIComponent(pathname.slice(prefix.length));
				} catch {
					res.statusCode = 400;
					res.end("bad request");
					return;
				}
				serveFile(resolveMediaToken(token), req, res);
			}
		}));
	}
	return () => {
		for (const d of disposers) try {
			d();
		} catch {}
		mediaMap.clear();
		inventoryCache = null;
	};
}
const SCALE = 1e8;
function moneyUnits(value) {
	const n = Number(value);
	const units = Math.round(n * SCALE);
	if (!Number.isFinite(n) || !Number.isSafeInteger(units)) throw new Error("金额无效或超出可记账范围");
	return units;
}
function preciseMoney(value) {
	return moneyUnits(value) / SCALE;
}
function addMoney(a, b) {
	return sumMoney([a, b]);
}
function sumMoney(values) {
	let units = 0;
	for (const value of values) units += moneyUnits(value);
	if (!Number.isSafeInteger(units)) throw new Error("金额合计超出可记账范围");
	return units / SCALE;
}
function beijingDay(time = Date.now()) {
	const d = new Date(Number(time) + 8 * 36e5);
	if (!Number.isFinite(d.getTime())) throw new Error("无效的观测时间");
	return d.toISOString().slice(0, 10);
}
function dayOffset(day, offset) {
	return beijingDay(Date.parse(day + "T00:00:00+08:00") + offset * 864e5);
}
const PARTIAL_GAP_MS = 600 * 1e3;
function partialDayOf(day, row, now) {
	try {
		const start = Date.parse(String(day) + "T00:00:00+08:00");
		if (!Number.isFinite(start)) return true;
		const end = start + 864e5;
		const first = Number(row && row.firstAt);
		const last = Number(row && row.lastAt);
		if (!Number.isFinite(first) || !Number.isFinite(last)) return true;
		const beforeGap = first - start;
		const afterGap = Number(now) >= end ? end - last : 0;
		return beforeGap > PARTIAL_GAP_MS || afterGap > PARTIAL_GAP_MS;
	} catch (err) {
		return true;
	}
}
function partialDayInfo(day, row, now = Date.now()) {
	const start = Date.parse(String(day) + "T00:00:00+08:00");
	const partialDay = partialDayOf(day, row, now);
	const first = Number(row && row.firstAt);
	const last = Number(row && row.lastAt);
	return {
		partialDay,
		observedFromMs: Number.isFinite(first) ? first : null,
		observedToMs: Number.isFinite(last) ? last : null,
		leadingGapMs: Number.isFinite(first) && Number.isFinite(start) ? Math.max(0, first - start) : null,
		trailingGapMs: Number.isFinite(last) && Number.isFinite(start) && now >= start + 864e5 ? Math.max(0, start + 864e5 - last) : 0
	};
}
function currentBook(ledger) {
	const a = ledger.accounting;
	return a && a.version === 1 && a.books && a.books[a.active];
}
function booksOf(ledger) {
	const a = ledger.accounting;
	if (!a || a.version !== 1 || !a.books) return [];
	const out = [];
	for (const scope of Object.keys(a.books)) {
		const book = a.books[scope];
		if (!book || !book.days) continue;
		out.push({
			scope,
			book,
			active: scope === a.active,
			lastAt: Number(book.lastAt) || 0
		});
	}
	return out;
}
function bookBreakdown(ledger, day) {
	const rows = [];
	for (const { scope, book, active, lastAt } of booksOf(ledger)) {
		const row = book.days[day];
		if (!row) continue;
		rows.push({
			scope,
			currency: book.currency,
			active,
			lastAt,
			amount: preciseMoney(observedAmount(row)),
			firstObservedAt: row.firstAt,
			lastObservedAt: row.lastAt,
			needsReview: row.creditUnits > (row.correction ? row.correction.creditUnits : 0)
		});
	}
	return rows.sort((a, b) => a.active === b.active ? b.lastAt - a.lastAt : a.active ? -1 : 1);
}
function accountingDays(ledger) {
	const set = /* @__PURE__ */ new Set();
	for (const { book } of booksOf(ledger)) for (const d of Object.keys(book.days || {})) set.add(d);
	return Array.from(set).sort();
}
function observedAmount(day) {
	const c = day.correction;
	return (c ? c.amountUnits + day.debitUnits - c.debitUnits : day.debitUnits) / SCALE;
}
function revisionOf(ledger, day) {
	return [
		ledger.accounting.active,
		day.day,
		day.firstAt,
		day.lastUnits,
		day.debitUnits,
		day.creditUnits,
		day.revision || 0
	].join(":");
}
function balanceSummary(ledger, day = beijingDay()) {
	const book = currentBook(ledger);
	const row = book && book.days && book.days[day];
	if (!row) return null;
	const correction = row.correction;
	const needsReview = row.creditUnits > (correction ? correction.creditUnits : 0);
	const source = needsReview ? "balance-needs-review" : correction ? "balance-corrected" : "balance-observed";
	return {
		day,
		amount: preciseMoney(observedAmount(row)),
		currency: book.currency,
		source,
		label: needsReview ? "已观测消费 · 待核对余额调整" : correction ? "已校正消费" : "已观测消费",
		firstObservedAt: row.firstAt,
		lastObservedAt: row.lastAt,
		openingBalance: row.openingUnits / SCALE,
		currentBalance: row.lastUnits / SCALE,
		observedDecrease: row.debitUnits / SCALE,
		observedIncrease: row.creditUnits / SCALE,
		needsReview,
		revision: revisionOf(ledger, row),
		...partialDayInfo(day, row),
		credits: correction ? correction.creditsUnits / SCALE : null,
		otherDebits: correction ? correction.otherDebitsUnits / SCALE : null,
		correctedAt: correction ? correction.at : null
	};
}
function observeBalance(ledger, snapshot) {
	const at = Number(snapshot.at ?? Date.now());
	const day = beijingDay(at);
	const units = moneyUnits(snapshot.balance);
	const currency = String(snapshot.currency || "CNY").toUpperCase();
	if (!/^[A-Z]{3}$/.test(currency)) throw new Error("余额币种无效");
	const scope = String(snapshot.scope || "default");
	if (!/^[a-zA-Z0-9_-]{1,80}$/.test(scope)) throw new Error("账户标识无效");
	const context = scope + "-" + currency;
	let a = ledger.accounting;
	if (!a || a.version !== 1) a = ledger.accounting = {
		version: 1,
		active: context,
		books: {},
		migratedAt: at,
		legacyHistory: { ...ledger.history || {} }
	};
	a.books ||= {};
	let book = a.books[context];
	if (!book) book = a.books[context] = {
		currency,
		days: {}
	};
	if (book.lastAt != null && at <= book.lastAt) return balanceSummary(ledger, ledger.date);
	a.active = context;
	let row = book.days[day];
	if (!row) row = book.days[day] = {
		day,
		firstAt: at,
		lastAt: at,
		openingUnits: units,
		lastUnits: units,
		debitUnits: 0,
		creditUnits: 0,
		revision: 0,
		correction: null
	};
	else {
		const delta = row.lastUnits - units;
		if (delta > 0) row.debitUnits += delta;
		if (delta < 0) row.creditUnits -= delta;
		row.lastUnits = units;
		row.lastAt = at;
	}
	book.lastAt = at;
	ledger.date = day;
	ledger.dayStart = row.openingUnits / SCALE;
	ledger.lastBalance = row.lastUnits / SCALE;
	const summary = balanceSummary(ledger, day);
	ledger.todayUsage = summary.amount;
	ledger.history ||= {};
	ledger.history[day] = summary.amount;
	return summary;
}
function adjustmentUnits(value, required = false) {
	if (value === "" || value === null || value === void 0) {
		if (required) throw new Error("请填写本统计区间的累计到账金额，未充值请填 0");
		return 0;
	}
	if (!/^(?:0|[1-9]\d*)(?:\.\d{1,8})?$/.test(String(value))) throw new Error("金额须为非负数，最多保留 8 位小数");
	const units = moneyUnits(value);
	if (units < 0) throw new Error("金额不能为负数");
	return units;
}
function reconcileBalance(ledger, input, now = Date.now()) {
	const day = String(input.day || "");
	if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) throw new Error("请选择有效的记账日期");
	const book = currentBook(ledger);
	const row = book && book.days && book.days[day];
	if (!row) throw new Error("这一天没有余额观测记录，无法校正");
	if (input.revision !== revisionOf(ledger, row)) {
		const err = /* @__PURE__ */ new Error("余额或校正记录已更新，请重新打开校正窗口后核对金额");
		err.status = 409;
		throw err;
	}
	if (input.action !== "reset" && input.confirmed !== true) throw new Error("请先确认已核对本统计区间的全部余额调整");
	let correction = null;
	if (input.action !== "reset") {
		const creditsUnits = adjustmentUnits(input.credits, true);
		const otherDebitsUnits = adjustmentUnits(input.otherDebits);
		const amountUnits = row.openingUnits + creditsUnits - otherDebitsUnits - row.lastUnits;
		if (!Number.isSafeInteger(amountUnits) || amountUnits < 0) throw new Error("校正后消费为负或超出范围，请核对统计起点与累计到账金额");
		correction = {
			at: Number(now),
			creditsUnits,
			otherDebitsUnits,
			amountUnits,
			debitUnits: row.debitUnits,
			creditUnits: row.creditUnits
		};
	}
	row.correctionLog ||= [];
	row.correctionLog.push({
		at: Number(now),
		previous: row.correction,
		next: correction
	});
	if (row.correctionLog.length > 50) row.correctionLog.splice(0, row.correctionLog.length - 50);
	row.correction = correction;
	row.revision = (row.revision || 0) + 1;
	const summary = balanceSummary(ledger, day);
	ledger.history ||= {};
	ledger.history[day] = summary.amount;
	if (ledger.date === day) ledger.todayUsage = summary.amount;
	return summary;
}
function eventEstimate(ledger, day) {
	return sumMoney((Array.isArray(ledger.events) ? ledger.events : []).filter((e) => e.day === day).map((e) => Number(e.cost) || 0));
}
function daySummary(ledger, day) {
	const observed = balanceSummary(ledger, day);
	const estimate = eventEstimate(ledger, day);
	const books = bookBreakdown(ledger, day);
	const others = books.filter((b) => !b.active);
	const otherSame = others.filter((b) => !observed || b.currency === observed.currency);
	const common = {
		eventEstimate: estimate,
		eventCurrency: "CNY",
		bookBreakdown: books,
		bookCount: books.length
	};
	if (observed) {
		if (!otherSame.length) return {
			...observed,
			...common
		};
		const other = sumMoney(otherSame.map((b) => b.amount));
		const tail = others.length > otherSame.length ? "（另有其它币种 " + (others.length - otherSame.length) + " 本）" : "";
		return {
			...observed,
			...common,
			otherBookAmount: other,
			historyHint: "另有 " + otherSame.length + " 个历史记账本（换过 API key）· " + other.toFixed(2) + tail
		};
	}
	const fromOther = others[0];
	if (fromOther) return {
		day,
		amount: fromOther.amount,
		currency: fromOther.currency,
		source: "balance-observed-other-account",
		label: "已观测消费 · 历史账户",
		firstObservedAt: fromOther.firstObservedAt,
		lastObservedAt: fromOther.lastObservedAt,
		needsReview: fromOther.needsReview,
		...common,
		...partialDayInfo(day, {
			firstAt: fromOther.firstObservedAt,
			lastAt: fromOther.lastObservedAt
		})
	};
	const history = ledger.accounting ? ledger.accounting.legacyHistory : ledger.history;
	const h = history && history[day];
	const hasHistory = typeof h === "number" && Number.isFinite(h);
	return {
		day,
		amount: hasHistory ? preciseMoney(h) : estimate,
		currency: "CNY",
		source: hasHistory ? "legacy" : "events",
		label: hasHistory ? "旧版记录 · 未校正" : "本地估算",
		partialDay: true,
		...common
	};
}
//#endregion
//#region lib/types/whale-girl/src/pet-state.mjs
const INITIAL_STATE = Object.freeze({
	level: 1,
	xp: 0,
	stats: {
		tasksDone: 0,
		failures: 0,
		sessions: 0,
		activeMs: 0,
		firstSeenAt: null
	},
	titles: [],
	memory: [],
	updatedAt: 0
});
/** levelFor 内部安全上限（4*xp/25 不得溢出成 Infinity；现实值远低于此，见 persistence XP_CAP）。 */
const XP_SAFE_MAX = 0x38d7ea4c68000;
/** 由累计 xp 求等级（三角数列反函数的闭式解 O(1)；原线性 while 在巨量 xp 下可挂起宿主）。 */
function levelFor(xp) {
	return Math.floor((1 + Math.sqrt(1 + 4 * Math.max(0, Math.min(xp, XP_SAFE_MAX)) / 25)) / 2);
}
/** 称号定义（封闭集合；加称号要同时改本表与 docs/growth-system.md 的成就表）。 */
const TITLES = [
	{
		id: "first-task",
		name: "初次协作",
		when: (s) => s.tasksDone >= 1
	},
	{
		id: "helper",
		name: "勤劳伙伴",
		when: (s) => s.tasksDone >= 20
	},
	{
		id: "veteran",
		name: "百炼成钢",
		when: (s) => s.tasksDone >= 100
	},
	{
		id: "regular",
		name: "常驻伙伴",
		when: (s) => s.activeMs >= 6 * 36e5
	},
	{
		id: "resilient",
		name: "越挫越勇",
		when: (s) => s.failures >= 5
	},
	{
		id: "social",
		name: "广结善缘",
		when: (s) => s.sessions >= 10
	}
];
function stamp(nowMs) {
	const d = new Date(nowMs);
	const p = (n) => String(n).padStart(2, "0");
	return `${p(d.getHours())}:${p(d.getMinutes())}`;
}
function truncate(label, max = 14) {
	return label.length > max ? `${label.slice(0, max)}…` : label;
}
function checkTitles(stats, titles) {
	return TITLES.filter((t) => !titles.includes(t.id) && t.when(stats));
}
/** 提交一次事件：应用 stats patch + 可选 xp 增益，重算等级/称号，追加回忆。 */
function commit(state, patch, nowMs, entry, xpGain = 0) {
	const stats = {
		...state.stats,
		...patch
	};
	const xp = state.xp + xpGain;
	const level = levelFor(xp);
	const leveledUp = level > state.level;
	const unlocked = checkTitles(stats, state.titles);
	const titles = unlocked.length ? [...state.titles, ...unlocked.map((t) => t.id)] : state.titles;
	const memory = [...state.memory];
	if (entry) memory.push(`[${stamp(nowMs)}] ${entry}`);
	if (leveledUp) memory.push(`[${stamp(nowMs)}] 升到 Lv.${level} 🎉`);
	return {
		state: {
			...state,
			stats,
			xp,
			level,
			titles,
			memory: memory.slice(-8),
			updatedAt: nowMs
		},
		unlocked: unlocked.map((t) => t.name),
		leveledUp
	};
}
/** 任务完成：资历 +TASK_XP，记入统计与回忆。 */
function recordTaskCompleted(state, taskLabel, nowMs) {
	const n = state.stats.tasksDone + 1;
	return commit(state, { tasksDone: n }, nowMs, `完成任务「${truncate(taskLabel)}」（第 ${n} 个）`, 10);
}
/** 任务失败：只计数与回忆（不惩罚、不扣资历）。 */
function recordFailure(state, nowMs) {
	const n = state.stats.failures + 1;
	return commit(state, { failures: n }, nowMs, `任务失败（第 ${n} 次）——没关系，再来`);
}
/** 新会话（source=startup）：资历 +SESSION_XP，记录首见时间，计入会话数。 */
function recordSession(state, nowMs) {
	const n = state.stats.sessions + 1;
	return commit(state, {
		sessions: n,
		firstSeenAt: state.stats.firstSeenAt ?? nowMs
	}, nowMs, `新会话开启（第 ${n} 个）`, 5);
}
/** 续接/延续（source=resume/compact/clear）：+RESUME_XP，不计会话数、不记首见（不是新会话）。 */
function recordSessionResume(state, nowMs) {
	return commit(state, {}, nowMs, "回到旧会话，继续陪伴", 2);
}
/** 单次活跃累加上限：机器睡眠后首轮 poll 不把整段睡眠计入（防一夜刷出「常驻伙伴」）。 */
const ACTIVE_CAP_MS = 5 * 6e4;
/** 活跃时长积累（工作态时由宿主按轮询间隔累加；单次增量封顶 ACTIVE_CAP_MS）。 */
function recordActive(state, elapsedMs, nowMs) {
	const capped = Math.min(Math.max(0, elapsedMs), ACTIVE_CAP_MS);
	return commit(state, { activeMs: state.stats.activeMs + capped }, nowMs, null);
}
/** 空记忆账本。 */
function emptySessionMemory() {
	return { sessions: {} };
}
function str(v, max) {
	if (typeof v !== "string" || v === "") return null;
	const text = v.trim();
	if (text === "") return null;
	return text.length > max ? text.slice(0, max) : text;
}
function num$1(v) {
	return typeof v === "number" && Number.isFinite(v) ? v : null;
}
/** 任务条目归一：{ label, ok, at }；label 缺失或 at 非数丢弃。 */
function normalizeTask(raw) {
	if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
	const label = str(raw.label, 160);
	const at = num$1(raw.at);
	if (label === null || at === null) return null;
	return {
		label,
		ok: raw.ok !== false,
		at
	};
}
/** 会话条目归一：{ parent?, title?, subagent?, at, tasks }；会话 id 是账本的键、不进条目，非法整条丢弃。 */
function normalizeEntry(raw) {
	if (raw === null || typeof raw !== "object" || Array.isArray(raw)) return null;
	const at = num$1(raw.at);
	if (at === null) return null;
	const tasks = (Array.isArray(raw.tasks) ? raw.tasks : []).map(normalizeTask).filter((task) => task !== null).slice(-8);
	const parent = str(raw.parent, 128);
	const title = str(raw.title, 120);
	return {
		...parent === null ? {} : { parent },
		...title === null ? {} : { title },
		...raw.subagent === true ? { subagent: true } : {},
		at,
		tasks
	};
}
/** 归一化保存的记忆账本；非法输入返回空账本（记忆可丢，不影响插件）。 */
function normalizeSessionMemory(saved) {
	if (saved === null || typeof saved !== "object" || Array.isArray(saved)) return emptySessionMemory();
	const raw = saved.sessions;
	const entries = {};
	if (raw !== null && typeof raw === "object" && !Array.isArray(raw)) for (const [id, value] of Object.entries(raw)) {
		if (typeof id !== "string" || id === "") continue;
		const entry = normalizeEntry(value);
		if (entry !== null) entries[id] = entry;
	}
	return { sessions: pruneSessions(entries) };
}
/** 分预算淘汰：用户会话与 subagent 子会话各按 at 淘汰自己的额度——子会话再多也挤不掉用户会话。
*  新写入的会话 at 最新，不会被误删；没有条目被淘汰时原样返回（同一引用）。 */
function pruneSessions(entries) {
	const users = [];
	const subagents = [];
	for (const id of Object.keys(entries)) (entries[id].subagent === true ? subagents : users).push(id);
	const within = (ids, max) => ids.length <= max ? ids : [...ids].sort((a, b) => entries[b].at - entries[a].at).slice(0, max);
	const kept = [...within(users, 64), ...within(subagents, 16)];
	if (kept.length === Object.keys(entries).length) return entries;
	return Object.fromEntries(kept.map((id) => [id, entries[id]]));
}
/** 序列化记忆账本为 JSON 文本。 */
function serializeSessionMemory(memory) {
	return JSON.stringify(memory);
}
/**
* 登记/更新一个会话（观测到会话边沿时调用）：补 parent 血缘与标题，刷新 at。
* 已有条目保留 tasks（登记不覆盖记录）。`subagent: true` 一旦登记即粘住——origin 是会话创建时定死的，
* 后续观测不得把它洗回用户会话（那会让子会话重新挤占用户会话的淘汰预算）。
* @param {{sessions: object}} memory
* @param {{id: string, parent?: string|null, title?: string|null, subagent?: boolean, at: number}} obs
*/
function observeSession(memory, obs) {
	if (typeof obs?.id !== "string" || obs.id === "" || num$1(obs.at) === null) return memory;
	const existing = memory.sessions[obs.id];
	const parent = str(obs.parent, 128);
	const title = str(obs.title, 120);
	const subagent = obs.subagent === true || existing?.subagent === true;
	const entry = {
		...parent === null ? existing?.parent === void 0 ? {} : { parent: existing.parent } : { parent },
		...title === null ? existing?.title === void 0 ? {} : { title: existing.title } : { title },
		...subagent ? { subagent: true } : {},
		at: obs.at,
		tasks: existing?.tasks ?? []
	};
	return { sessions: pruneSessions({
		...memory.sessions,
		[obs.id]: entry
	}) };
}
/**
* 记一条任务（任务 settle 时调用）；会话未登记过则先建条目（parent/title 留待观测补齐）。
* 同会话超出 TASKS_MAX 时丢最旧（任务在会话内的近期片段最有回忆价值）。
*/
function recordTask(memory, sessionId, task) {
	if (typeof sessionId !== "string" || sessionId === "") return memory;
	const normalized = normalizeTask(task);
	if (normalized === null) return memory;
	const existing = memory.sessions[sessionId] ?? {
		at: normalized.at,
		tasks: []
	};
	const tasks = [...existing.tasks, normalized].slice(-8);
	return { sessions: pruneSessions({
		...memory.sessions,
		[sessionId]: {
			...existing,
			at: normalized.at,
			tasks
		}
	}) };
}
/**
* 一次 agent/created 边沿是否值得播报回读快照。
* subagent 子会话（header.origin === 'subagent'）是宿主内部委派——每次 subagent
* spawn 都会发 agent/created，若在其上回读，宠物会在工作途中反复说「上次你们
* 完成了…」，把重逢问候刷成噪音。只对用户会话（无 origin / 非 subagent）播报；
* 子会话仍照常登记进账本（任务归属与血缘不丢）。
*/
function recallable(header) {
	if (header === null || typeof header !== "object") return true;
	return header.origin !== "subagent";
}
/**
* 血缘回读：从 sessionId 起沿 parent 链找最近一条**有任务**的会话。
* 自身有任务（resume 同会话）即返回自身；fork 新会话自身为空则上溯父链；
* 链走到头、遇到未登记祖先或跳数/环越界即返回 null（不猜）。
* @returns {{sessionId: string, title: string|null, tasks: object[], distance: number}|null}
*/
function memoryFor(memory, sessionId) {
	if (typeof sessionId !== "string" || sessionId === "") return null;
	const seen = /* @__PURE__ */ new Set();
	let current = sessionId;
	for (let hop = 0; hop <= 8; hop += 1) {
		if (current === null || seen.has(current)) return null;
		seen.add(current);
		const entry = memory.sessions[current];
		if (entry === void 0) return null;
		if (entry.tasks.length > 0) return {
			sessionId: current,
			title: entry.title ?? null,
			tasks: [...entry.tasks],
			distance: hop
		};
		current = entry.parent ?? null;
	}
	return null;
}
/** /state 下发的记忆快照：只带气泡要用的字段 + 读取时刻（窗口门控由调用方做）。 */
function memorySnapshot(found, nowMs) {
	if (found === null) return null;
	return {
		at: nowMs,
		distance: found.distance,
		title: found.title,
		tasks: found.tasks
	};
}
//#endregion
//#region lib/types/whale-girl/src/activity.mjs
const BURST_MS = 6e3;
function betterBurst(a, b) {
	if (a === null) return b;
	return b.until > a.until ? b : a;
}
/**
* 事件驱动庆祝与派生 burst 合并（F3）：onTaskDone 记账设置的 celebrate 窗口
* 与轮询翻转派生的 burst 取更晚者（同源不叠加延长）。
* 语义：error burst 优先——并发完成不把失败庆祝盖掉（失败窗口由宿主 errorUntil
* 独立级联兜底，这里保持派生 burst 不被事件庆祝覆盖）；celebrate 双源取 max。
* @param {null | { name: 'celebrate'|'error', until: number }} burst 派生 burst（可为 null）
* @param {number} celebrateUntil 事件 celebrate 窗口截止（宿主持有）
* @param {number} nowMs 当前时间
* @returns 合并后的 burst
*/
function mergeCelebrate(burst, celebrateUntil, nowMs) {
	if (celebrateUntil <= nowMs) return burst;
	if (burst !== null && burst.name === "error") return burst;
	if (burst === null || celebrateUntil > burst.until) return {
		name: "celebrate",
		until: celebrateUntil
	};
	return burst;
}
/**
* 从任务快照推导活动状态。
* @param {{ tasks: Array<{id: string, status: string}>, nowMs: number, known?: Map<string,string>, wasWorking?: boolean, errorMs?: number }} input
*        errorMs：失败 burst 窗口（默认 BURST_MS；宿主可传更短的统一负面窗口）。
*/
function deriveActivity({ tasks, nowMs, known = /* @__PURE__ */ new Map(), wasWorking = false, errorMs = BURST_MS }) {
	if (tasks.length === 0) known.clear();
	const working = tasks.filter((t) => t.status === "running" || t.status === "stopping").length > 0;
	let burst = null;
	const completed = [];
	const failed = [];
	let sawKill = false;
	for (const t of tasks) {
		const prev = known.get(t.id);
		if (prev === "running" && t.status === "completed") {
			completed.push(t.id);
			burst = betterBurst(burst, {
				name: "celebrate",
				until: nowMs + BURST_MS
			});
		} else if (prev === "running" && t.status === "failed") {
			failed.push(t.id);
			burst = betterBurst(burst, {
				name: "error",
				until: nowMs + errorMs
			});
		} else if (prev === "running" && t.status === "killed") sawKill = true;
		known.set(t.id, t.status);
	}
	if (wasWorking && !working && !sawKill) burst = betterBurst(burst, {
		name: "celebrate",
		until: nowMs + BURST_MS
	});
	if (tasks.length > 0) {
		const ids = new Set(tasks.map((t) => t.id));
		for (const key of known.keys()) if (!ids.has(key)) known.delete(key);
	}
	return {
		working,
		burst,
		completed,
		failed,
		known,
		wasWorking: working
	};
}
//#endregion
//#region lib/types/whale-girl/src/routes.mjs
const ROUTE_PREFIX = "/dsh-beautify/whale-girl";
const STATE_PATH = `${ROUTE_PREFIX}/state`;
const INTERACT_PATH = `${ROUTE_PREFIX}/interact`;
const CONFIG_PATH = `${ROUTE_PREFIX}/config`;
const ASSETS_PATH = `${ROUTE_PREFIX}/assets`;
const EVENTS_PATH = `${ROUTE_PREFIX}/events`;
const SESSIONS_PATH = `${ROUTE_PREFIX}/sessions`;
//#endregion
//#region lib/types/whale-girl/src/assets.mjs
/**
* 从请求 pathname 提取安全相对路径；非法返回 null。
* @param {string} pathname - 解码后的 URL pathname。
* @param {string} prefix - assets 路由前缀。
*/
function sanitizeAssetPath(pathname, prefix = ASSETS_PATH) {
	if (!pathname.startsWith(`${prefix}/`)) return null;
	const rel = pathname.slice(prefix.length + 1);
	if (rel === "" || rel.includes("\0")) return null;
	const segments = rel.split("/");
	for (const s of segments) if (s === "" || s === "." || s === ".." || s.includes("\\")) return null;
	return rel;
}
const MIME = {
	".png": "image/png",
	".svg": "image/svg+xml",
	".webp": "image/webp",
	".jpg": "image/jpeg",
	".jpeg": "image/jpeg",
	".gif": "image/gif",
	".json": "application/json; charset=utf-8"
};
/** 按扩展名映射 content-type；未知返回 octet-stream。 */
function contentTypeFor(rel) {
	const dot = rel.lastIndexOf(".");
	return MIME[dot === -1 ? "" : rel.slice(dot).toLowerCase()] ?? "application/octet-stream";
}
//#endregion
//#region lib/types/whale-girl/src/interact.mjs
const FALLBACK_REPLIES = {
	feed: [
		"「啊呜——谢谢投喂！」",
		"「好好吃，能量满满！」",
		"「嘻嘻，投喂成功！」"
	],
	play: [
		"「嘿嘿，再来一次！」",
		"「玩得好开心～」",
		"「我赢了！再来！」"
	]
};
/** 按动作返回互动结果（状态不变）。replies 为 { feed: string[], play: string[] } 配置值。 */
function applyAction(state, action, replies = null) {
	if (action === "feed" || action === "play") {
		const pool = replies?.[action]?.length > 0 ? replies[action] : FALLBACK_REPLIES[action];
		return {
			status: 200,
			body: {
				pet: state,
				reply: pool[Math.floor(Math.random() * pool.length)]
			}
		};
	}
	return {
		status: 400,
		body: { error: `unknown action "${action}"; expected "feed" or "play"` }
	};
}
/** 跨源判定（CSRF 面）：返回 true 表示跨源（应拒绝）。 */
function isCrossOrigin(headers, host) {
	const site = headers["sec-fetch-site"];
	if (site !== void 0) return site !== "same-origin" && site !== "none";
	const origin = headers["origin"];
	if (origin !== void 0) try {
		return new URL(origin).host !== host;
	} catch {
		return true;
	}
	return false;
}
//#endregion
//#region lib/types/whale-girl/src/session-events.mjs
/**
* 从一条会话事件判定 turn 边沿。
* @param {unknown} event 宿主 session/event 回调的事件参数
* @returns {null | { kind: 'start' | 'end', blocked: boolean }} 非 turn 事件返回 null
*/
function parseTurnEvent(event) {
	if (event === null || typeof event !== "object") return null;
	const type = typeof event.type === "string" ? event.type : null;
	if (type === "turn/start") return {
		kind: "start",
		blocked: false
	};
	if (type === "turn/end") {
		const reason = typeof event.data === "object" && event.data !== null ? event.data.reason : null;
		return {
			kind: "end",
			blocked: typeof reason === "object" && reason !== null && reason.kind === "blocked"
		};
	}
	return null;
}
//#endregion
//#region lib/types/whale-girl/src/sessions.mjs
/**
* 从一条会话事件推导活动/标题变化。
* @param {unknown} event 宿主 session/event 回调的事件参数
* @returns {null | { kind: 'activity', value: string } | { kind: 'title', value: string }}
*/
function parseSessionEvent(event) {
	if (event === null || typeof event !== "object") return null;
	const type = typeof event.type === "string" ? event.type : null;
	const data = typeof event.data === "object" && event.data !== null ? event.data : null;
	if (type === "turn/start") return {
		kind: "activity",
		value: "thinking"
	};
	if (type === "tool/call") {
		const name = data !== null && typeof data.name === "string" ? data.name : null;
		if (name === null || name === "") return null;
		return {
			kind: "activity",
			value: `tool:${name}`
		};
	}
	if (type === "turn/end") {
		const reason = data !== null ? data.reason : null;
		return {
			kind: "activity",
			value: typeof reason === "object" && reason !== null && reason.kind === "blocked" ? "waiting" : "done"
		};
	}
	if (type === "session/title") {
		const title = data !== null && typeof data.title === "string" ? data.title : null;
		if (title === null || title === "") return null;
		return {
			kind: "title",
			value: title
		};
	}
	return null;
}
/**
* 一条会话视图：{ id, title, activity, since }。
* @param {string} id 会话 id
* @param {number} since 会话开始时间（Unix epoch ms）
*/
function createSessionView(id, since) {
	return {
		id,
		title: null,
		activity: "done",
		since
	};
}
/**
* 把一条会话事件应用到视图（不可变）。
* @param {{ id: string, title: string | null, activity: string, since: number }} view
* @param {unknown} event 宿主会话事件
* @returns {typeof view} 新视图；事件不改变视图时返回原引用
*/
function applySessionView(view, event) {
	const parsed = parseSessionEvent(event);
	if (parsed === null) return view;
	if (parsed.kind === "title") {
		if (parsed.value === view.title) return view;
		return {
			...view,
			title: parsed.value
		};
	}
	if (parsed.value === view.activity) return view;
	return {
		...view,
		activity: parsed.value
	};
}
/**
* 从会话事件日志兜底取标题（最后一个非空 session/title 事件）。
* @param {readonly unknown[]} events 会话事件日志
* @returns {string | null}
*/
function titleFromLog(events) {
	if (!Array.isArray(events)) return null;
	let title = null;
	for (const event of events) {
		const parsed = parseSessionEvent(event);
		if (parsed !== null && parsed.kind === "title") title = parsed.value;
	}
	return title;
}
//#endregion
//#region lib/types/whale-girl/src/persistence.mjs
const KNOWN_TITLES = new Set(TITLES.map((t) => t.id));
/** 手改/损坏文件的安全 xp 上限（1e12 远超现实积累；配合 levelFor 闭式解防挂起）。 */
const XP_CAP = 0xe8d4a51000;
function num(v) {
	return typeof v === "number" && Number.isFinite(v) ? v : NaN;
}
function int(v, lo = 0) {
	const n = num(v);
	return Number.isFinite(n) ? Math.max(lo, Math.floor(n)) : lo;
}
/** 归一化保存的状态；非法输入返回 null。 */
function normalizeState(saved) {
	if (typeof saved !== "object" || saved === null) return null;
	const xpRaw = num(saved.xp);
	if (!Number.isFinite(xpRaw)) return null;
	const xp = Math.max(0, Math.floor(Math.min(xpRaw, XP_CAP)));
	const stats = {
		...INITIAL_STATE.stats,
		tasksDone: int(saved.stats?.tasksDone),
		failures: int(saved.stats?.failures),
		sessions: int(saved.stats?.sessions),
		activeMs: num(saved.stats?.activeMs) > 0 ? saved.stats.activeMs : 0,
		firstSeenAt: num(saved.stats?.firstSeenAt) || null
	};
	const titles = [...new Set(Array.isArray(saved.titles) ? saved.titles.filter((t) => typeof t === "string" && KNOWN_TITLES.has(t)) : [])];
	const memory = Array.isArray(saved.memory) ? saved.memory.filter((m) => typeof m === "string").slice(-8) : [];
	const updatedAt = num(saved.updatedAt);
	return {
		...INITIAL_STATE,
		xp,
		level: levelFor(xp),
		stats,
		titles,
		memory,
		updatedAt: Number.isFinite(updatedAt) ? updatedAt : Date.now()
	};
}
/** 序列化状态为 JSON 文本。 */
function serializeState(state) {
	return JSON.stringify(state);
}
//#endregion
//#region lib/types/whale-girl/src/signals.mjs
function createSignals() {
	const listeners = /* @__PURE__ */ new Set();
	return {
		/** 订阅信号；返回退订函数。fn(signal, payload)。 */
		subscribe(fn) {
			listeners.add(fn);
			return () => listeners.delete(fn);
		},
		/** 广播信号；订阅者异常被隔离（不影响其他订阅者）。 */
		emit(signal, payload = {}) {
			for (const fn of [...listeners]) try {
				fn(signal, payload);
			} catch {}
		},
		/** 当前订阅数（测试/诊断用）。 */
		size() {
			return listeners.size;
		}
	};
}
//#endregion
//#region lib/types/whale-girl/src/config.mjs
/** 体验层默认值（消费端唯一权威）。数值已 clamp 到安全域。 */
const DEFAULTS = Object.freeze({
	enabled: true,
	sessionMemory: false,
	size: 110,
	opacity: 1,
	walk: {
		enabled: true,
		minWaitMs: 18e3,
		maxWaitMs: 4e4,
		minMs: 3e3,
		maxMs: 6e3,
		speedPxPerSec: 45
	},
	sleepAfterMs: 6e4,
	pollMs: 3e3,
	bubbleMs: 2500,
	welcomeMs: 6e3,
	celebrateMs: 6e3,
	errorMs: 4e3,
	disappointedMs: 6e3,
	replies: {
		feed: [
			"「啊呜——谢谢投喂！」",
			"「好好吃，能量满满！」",
			"「嘻嘻，投喂成功！」"
		],
		play: [
			"「嘿嘿，再来一次！」",
			"「玩得好开心～」",
			"「我赢了！再来！」"
		]
	}
});
/** 条目 Config schema：默认值= DEFAULTS（防双源漂移）；可 live 调参的叶子标 volatile。 */
function buildSchema() {
	return z.object({
		enabled: z.boolean().default(DEFAULTS.enabled).volatile(),
		sessionMemory: z.boolean().default(DEFAULTS.sessionMemory).volatile(),
		size: z.number().min(64).max(160).default(DEFAULTS.size).volatile(),
		opacity: z.number().min(.2).max(1).default(DEFAULTS.opacity).volatile(),
		walk: z.object({
			enabled: z.boolean().default(DEFAULTS.walk.enabled).volatile(),
			minWaitMs: z.number().min(0).max(3e5).default(DEFAULTS.walk.minWaitMs).volatile(),
			maxWaitMs: z.number().min(0).max(3e5).default(DEFAULTS.walk.maxWaitMs).volatile(),
			minMs: z.number().min(0).max(6e4).default(DEFAULTS.walk.minMs).volatile(),
			maxMs: z.number().min(0).max(6e4).default(DEFAULTS.walk.maxMs).volatile(),
			speedPxPerSec: z.number().min(10).max(300).default(DEFAULTS.walk.speedPxPerSec).volatile()
		}),
		sleepAfterMs: z.number().min(5e3).max(6e5).default(DEFAULTS.sleepAfterMs).volatile(),
		pollMs: z.number().min(1e3).max(3e4).default(DEFAULTS.pollMs).volatile(),
		bubbleMs: z.number().min(500).max(1e4).default(DEFAULTS.bubbleMs).volatile(),
		welcomeMs: z.number().min(0).max(3e4).default(DEFAULTS.welcomeMs).volatile(),
		celebrateMs: z.number().min(0).max(3e4).default(DEFAULTS.celebrateMs).volatile(),
		errorMs: z.number().min(0).max(15e3).default(DEFAULTS.errorMs).volatile(),
		disappointedMs: z.number().min(0).max(15e3).default(DEFAULTS.disappointedMs).volatile(),
		replies: z.object({
			feed: z.array(z.string()).default(DEFAULTS.replies.feed).volatile(),
			play: z.array(z.string()).default(DEFAULTS.replies.play).volatile()
		})
	});
}
/** volatile 叶子引用（宿主 createVolatile 注入：冻结对象、唯一自有键 get）。 */
function isConfigRef(value) {
	return value !== null && typeof value === "object" && !Array.isArray(value) && typeof value.get === "function" && Object.keys(value).length === 1;
}
/** 解引用：volatile 叶子取当前值；数组/普通对象递归。 */
function unwrap(value) {
	if (isConfigRef(value)) return unwrap(value.get());
	if (Array.isArray(value)) return value.map(unwrap);
	if (value === null || typeof value !== "object") return value;
	return Object.fromEntries(Object.entries(value).map(([key, child]) => [key, unwrap(child)]));
}
/** 成对区间归一：min > max 时交换（写面只剩 schema 校验，值仍须可解释）。 */
function orderedPair(min, max) {
	return min > max ? [max, min] : [min, max];
}
/** 读配置快照：解引用 + 与 DEFAULTS 合并补缺 + 成对区间归一。 */
function readConfig(config) {
	const next = unwrap(config ?? {});
	const src = next !== null && typeof next === "object" ? next : {};
	const walk = {
		...DEFAULTS.walk,
		...src.walk !== null && typeof src.walk === "object" ? src.walk : {}
	};
	const [minWaitMs, maxWaitMs] = orderedPair(walk.minWaitMs, walk.maxWaitMs);
	const [minMs, maxMs] = orderedPair(walk.minMs, walk.maxMs);
	const replies = {
		...DEFAULTS.replies,
		...src.replies !== null && typeof src.replies === "object" ? src.replies : {}
	};
	return {
		...DEFAULTS,
		...src,
		walk: {
			...walk,
			minWaitMs,
			maxWaitMs,
			minMs,
			maxMs
		},
		replies
	};
}
//#endregion
//#region lib/types/whale-girl/src/snapshot.mjs
const TURN_COMPLETED_MS = 4e3;
/** A completion window is observable by every reader until its absolute deadline. */
function turnCompletionSnapshot(until, nowMs) {
	const safeUntil = Number.isFinite(until) && until > 0 ? until : 0;
	return {
		turnCompleted: safeUntil > nowMs,
		turnCompletedUntil: safeUntil
	};
}
buildSchema();
/** /interact 请求体大小上限（动作只需几字节）。 */
const BODY_LIMIT = 1024;
/** 状态文件：<dshHome>/data/whale-girl/state.json（不放插件目录——uninstall 会删）。 */
const DSH_HOME$1 = process.env.DSH_HOME ?? resolve(import.meta.dirname, "../../..");
const STATE_FILE = join(DSH_HOME$1, "data", "whale-girl", "state.json");
/** 会话记忆文件：<dshHome>/data/whale-girl/sessions.json（与账本分离：开关只停记忆，不动账本）。 */
const MEMORY_FILE = join(DSH_HOME$1, "data", "whale-girl", "sessions.json");
/** 读取并归一化已保存状态；缺失/损坏返回 null。 */
function loadState() {
	try {
		return normalizeState(JSON.parse(readFileSync(STATE_FILE, "utf8")));
	} catch {
		return null;
	}
}
/** 原子写：同目录 .tmp + rename；失败不阻塞插件（状态仅本次运行有效）。 */
function saveState(next) {
	try {
		mkdirSync(dirname(STATE_FILE), { recursive: true });
		const tmp = `${STATE_FILE}.tmp`;
		writeFileSync(tmp, serializeState(next));
		renameSync(tmp, STATE_FILE);
	} catch {}
}
/** 读取并归一化会话记忆；缺失/损坏返回空账本（记忆可丢，仅影响气泡文案）。 */
function loadSessionMemory() {
	try {
		return normalizeSessionMemory(JSON.parse(readFileSync(MEMORY_FILE, "utf8")));
	} catch {
		return emptySessionMemory();
	}
}
/** 原子写会话记忆（同 state 的 .tmp + rename）；失败不阻塞插件。 */
function saveSessionMemory(next) {
	try {
		mkdirSync(dirname(MEMORY_FILE), { recursive: true });
		const tmp = `${MEMORY_FILE}.tmp`;
		writeFileSync(tmp, serializeSessionMemory(next));
		renameSync(tmp, MEMORY_FILE);
	} catch {}
}
/** 收集宿主全部任务：owned（按 agent 遍历，绕过 owner fence）+ unowned，按 id 去重。 */
function collectTasks(ctx) {
	const jobs = ctx.jobs;
	const seen = /* @__PURE__ */ new Set();
	const out = [];
	for (const agent of ctx.agents.list()) for (const snapshot of jobs.list(agent.id)) {
		if (seen.has(snapshot.id)) continue;
		seen.add(snapshot.id);
		out.push({
			id: snapshot.id,
			status: snapshot.status,
			label: snapshot.label
		});
	}
	for (const snapshot of jobs.list()) {
		if (seen.has(snapshot.id)) continue;
		seen.add(snapshot.id);
		out.push({
			id: snapshot.id,
			status: snapshot.status,
			label: snapshot.label
		});
	}
	return out;
}
function json(res, status, body, extra = {}) {
	res.writeHead(status, {
		"content-type": "application/json; charset=utf-8",
		...extra
	});
	res.end(JSON.stringify(body));
}
/** 读取请求体（超 BODY_LIMIT 返回 null，由调用方回 413）。 */
async function readBody(req, limit = BODY_LIMIT) {
	let data = "";
	for await (const chunk of req) {
		data += chunk;
		if (data.length > limit) return null;
	}
	return data;
}
function apply$2(ctx, config, assetRoot = join(import.meta.dirname, "assets"), webServerOverride) {
	let state = loadState() ?? {
		...INITIAL_STATE,
		updatedAt: Date.now()
	};
	let configRef = readConfig(config);
	let configRevision = 0;
	ctx.effect(() => ctx.on("loader/volatile-update", () => {
		configRef = readConfig(config);
		configRevision += 1;
		syncMemoryConfig();
		broadcastEvent();
	}), "whale-girl: 配置热更新");
	let saveTimer = null;
	const scheduleSave = () => {
		clearTimeout(saveTimer);
		saveTimer = setTimeout(() => saveState(state), 1e3);
	};
	let memory = null;
	let memoryRecall = null;
	let memorySaveTimer = null;
	const memoryEnabled = () => configRef.sessionMemory === true;
	const ensureMemory = () => {
		if (memory === null && memoryEnabled()) memory = loadSessionMemory();
		return memory;
	};
	const scheduleMemorySave = () => {
		if (memory === null) return;
		clearTimeout(memorySaveTimer);
		memorySaveTimer = setTimeout(() => {
			if (memory !== null) saveSessionMemory(memory);
		}, 1e3);
	};
	const syncMemoryConfig = () => {
		if (memoryEnabled()) ensureMemory();
		else {
			if (memory !== null) {
				clearTimeout(memorySaveTimer);
				saveSessionMemory(memory);
			}
			memory = null;
			memoryRecall = null;
		}
	};
	const sseClients = /* @__PURE__ */ new Set();
	const sseHeartbeats = /* @__PURE__ */ new Map();
	const dropSseClient = (res) => {
		const heartbeat = sseHeartbeats.get(res);
		if (heartbeat !== void 0) {
			clearInterval(heartbeat);
			sseHeartbeats.delete(res);
		}
		sseClients.delete(res);
	};
	const broadcastEvent = () => {
		const line = "data: {\"type\":\"event\"}\n\n";
		for (const res of sseClients) try {
			res.write(line);
		} catch {
			dropSseClient(res);
		}
	};
	const known = /* @__PURE__ */ new Map();
	let wasWorking = false;
	let lastActiveCheck = Date.now();
	let errorUntil = 0;
	let disappointedUntil = 0;
	let welcomeUntil = 0;
	let celebrateUntil = 0;
	const sessionsSvc = typeof ctx.get === "function" ? ctx.get("sessions") : void 0;
	const sessionTitleSvc = typeof ctx.get === "function" ? ctx.get("sessionTitle") : void 0;
	let sessionThink = false;
	let sessionWait = false;
	let turnCompletedUntil = 0;
	const activeTurns = /* @__PURE__ */ new Map();
	const sessionViews = /* @__PURE__ */ new Map();
	let lastSessionId = null;
	const resolveSessionTitle = (s) => {
		const fromLog = titleFromLog(Array.isArray(s?.events) ? s.events : []);
		if (fromLog !== null) return fromLog;
		try {
			const snapshot = sessionTitleSvc?.get?.(s);
			return typeof snapshot?.title === "string" && snapshot.title !== "" ? snapshot.title : null;
		} catch {
			return null;
		}
	};
	const sessionUpdate = () => {
		if (sessionsSvc === void 0 || typeof sessionsSvc.list !== "function") return;
		try {
			const sessions = sessionsSvc.list();
			let thinking = false;
			for (const s of sessions) {
				if (s === null || typeof s !== "object") continue;
				const id = typeof s.id === "string" ? s.id : null;
				if (id !== null && (activeTurns.get(id) ?? 0) > 0) thinking = true;
			}
			sessionThink = thinking;
		} catch {}
	};
	const sessionsSnapshot = () => {
		if (sessionsSvc !== void 0 && typeof sessionsSvc.list === "function") try {
			const live = /* @__PURE__ */ new Set();
			for (const s of sessionsSvc.list()) {
				if (s === null || typeof s !== "object") continue;
				const id = typeof s.id === "string" ? s.id : null;
				if (id === null) continue;
				live.add(id);
				const since = typeof s.header?.createdAt === "number" ? s.header.createdAt : Date.now();
				const title = resolveSessionTitle(s);
				const known = sessionViews.get(id);
				if (known === void 0) sessionViews.set(id, {
					id,
					title,
					activity: "done",
					since
				});
				else if (known.title === null && title !== null) sessionViews.set(id, {
					...known,
					title
				});
			}
			for (const id of sessionViews.keys()) if (!live.has(id)) sessionViews.delete(id);
		} catch {}
		return [...sessionViews.values()];
	};
	const signals = createSignals();
	const emitSignal = signals.emit;
	const activity = () => {
		const now = Date.now();
		const derived = deriveActivity({
			tasks: collectTasks(ctx),
			nowMs: now,
			known,
			wasWorking,
			errorMs: configRef.errorMs
		});
		wasWorking = derived.wasWorking;
		if (derived.working) {
			state = recordActive(state, now - lastActiveCheck, now).state;
			scheduleSave();
		}
		lastActiveCheck = now;
		if (derived.burst?.name === "error") {
			errorUntil = Math.max(errorUntil, derived.burst.until);
			disappointedUntil = Math.max(disappointedUntil, derived.burst.until + configRef.disappointedMs);
		}
		let name = derived.working ? "working" : "idle";
		let until = 0;
		const burst = mergeCelebrate(derived.burst, celebrateUntil, now);
		if (burst !== null && burst.until > now) {
			name = burst.name;
			until = burst.until;
		}
		if (disappointedUntil > now) {
			name = "disappointed";
			until = disappointedUntil;
		}
		if (errorUntil > now) {
			name = "error";
			until = errorUntil;
		}
		if (welcomeUntil > now && errorUntil <= now && disappointedUntil <= now) {
			name = "welcome";
			until = welcomeUntil;
		}
		return {
			name,
			until,
			sessionThink,
			sessionWait,
			...turnCompletionSnapshot(turnCompletedUntil, now)
		};
	};
	const webServer = webServerOverride ?? (typeof ctx.get === "function" ? ctx.get("webServer") : void 0);
	ctx.effect(() => {
		const disposers = [
			ctx.provide("dsh-beautify.whale-girl.pet", {
				snapshot: () => ({
					pet: state,
					activity: activity()
				}),
				onSignal: (fn) => signals.subscribe(fn)
			}),
			ctx.jobs.events.subscribe({ owners: "all" }, (event) => {
				if (event.type !== "settled") return;
				const snapshot = event.job;
				const now = Date.now();
				if (snapshot.status === "completed") {
					const result = recordTaskCompleted(state, snapshot.label ?? "未命名任务", now);
					state = result.state;
					celebrateUntil = Math.max(celebrateUntil, now + configRef.celebrateMs);
					scheduleSave();
					emitSignal("celebrate", {
						label: snapshot.label ?? "未命名任务",
						level: state.level
					});
					if (result.leveledUp) emitSignal("levelUp", { level: state.level });
				} else if (snapshot.status === "failed") {
					state = recordFailure(state, now).state;
					scheduleSave();
					emitSignal("failure", { level: state.level });
				}
				if ((snapshot.status === "completed" || snapshot.status === "failed") && memoryEnabled()) {
					const owner = typeof snapshot.owner === "string" && snapshot.owner !== "" ? snapshot.owner : lastSessionId;
					if (owner !== null) {
						const mem = ensureMemory();
						if (mem !== null) {
							memory = recordTask(mem, owner, {
								label: snapshot.label ?? "未命名任务",
								ok: snapshot.status === "completed",
								at: now
							});
							scheduleMemorySave();
						}
					}
				}
				broadcastEvent();
			}),
			ctx.on("agent/request-error", () => {
				const now = Date.now();
				errorUntil = Math.max(errorUntil, now + configRef.errorMs);
				disappointedUntil = Math.max(disappointedUntil, now + configRef.errorMs + configRef.disappointedMs);
				broadcastEvent();
			}),
			ctx.on("agent/created", (payload) => {
				const now = Date.now();
				if (payload.source === "startup") {
					state = recordSession(state, now).state;
					welcomeUntil = now + configRef.welcomeMs;
					emitSignal("session", {
						kind: "new",
						level: state.level
					});
				} else {
					state = recordSessionResume(state, now).state;
					emitSignal("session", {
						kind: "resume",
						level: state.level
					});
				}
				if (memoryEnabled()) {
					const live = typeof payload.agent?.session === "object" && payload.agent.session !== null ? payload.agent.session : null;
					const sid = typeof live?.id === "string" ? live.id : null;
					if (sid !== null) {
						const parent = typeof live?.header?.parentSession === "string" ? live.header.parentSession : null;
						const announce = recallable(live?.header);
						const mem = ensureMemory();
						if (mem !== null) {
							memory = observeSession(mem, {
								id: sid,
								parent,
								title: null,
								subagent: !announce,
								at: now
							});
							if (announce) memoryRecall = memorySnapshot(memoryFor(memory, sid), now);
							scheduleMemorySave();
						}
					}
				}
				scheduleSave();
				broadcastEvent();
			}),
			ctx.on("session/event", (session, event) => {
				const id = typeof session?.id === "string" ? session.id : null;
				if (id === null) return;
				const known = sessionViews.get(id);
				const since = known?.since ?? (typeof session?.header?.createdAt === "number" ? session.header.createdAt : Date.now());
				const view = applySessionView(known ?? {
					...createSessionView(id, since),
					title: resolveSessionTitle(session)
				}, event);
				if (known === void 0 || view !== known) sessionViews.set(id, view);
				const announce = recallable(session?.header);
				if (announce) lastSessionId = id;
				if (memoryEnabled()) {
					const parent = typeof session?.header?.parentSession === "string" ? session.header.parentSession : null;
					if (known === void 0 || view.title !== null && view.title !== known.title) {
						const mem = ensureMemory();
						if (mem !== null) {
							memory = observeSession(mem, {
								id,
								parent,
								title: view.title,
								subagent: !announce,
								at: Date.now()
							});
							scheduleMemorySave();
						}
					}
				}
				const parsed = parseTurnEvent(event);
				if (parsed === null) return;
				if (parsed.kind === "start") {
					activeTurns.set(id, (activeTurns.get(id) ?? 0) + 1);
					sessionWait = false;
					sessionUpdate();
				} else {
					const n = (activeTurns.get(id) ?? 0) - 1;
					if (n <= 0) activeTurns.delete(id);
					else activeTurns.set(id, n);
					turnCompletedUntil = Math.max(turnCompletedUntil, Date.now() + TURN_COMPLETED_MS);
					sessionWait = parsed.blocked;
					sessionUpdate();
				}
				broadcastEvent();
			}),
			...webServer !== void 0 ? [
				webServer.register({
					kind: "exact",
					path: STATE_PATH,
					handler: async (req, res) => {
						try {
							if (req.method !== "GET") {
								json(res, 405, { error: "method not allowed; use GET" }, { allow: "GET" });
								return;
							}
							const act = activity();
							json(res, 200, {
								apiVersion: 1,
								pet: state,
								activity: act,
								configRevision,
								companionOnline: false,
								...configRef.sessionMemory && memoryRecall !== null && Date.now() - memoryRecall.at <= 6e4 ? { memory: memoryRecall } : {}
							}, { "cache-control": "no-store" });
						} catch (error) {
							json(res, 500, { error: error instanceof Error ? error.message : String(error) });
						}
					}
				}),
				webServer.register({
					kind: "exact",
					path: CONFIG_PATH,
					handler: async (req, res) => {
						try {
							if (req.method !== "GET") {
								json(res, 405, { error: "method not allowed; use GET" }, { allow: "GET" });
								return;
							}
							json(res, 200, {
								config: configRef,
								revision: configRevision
							}, { "cache-control": "no-store" });
						} catch (error) {
							json(res, 500, { error: error instanceof Error ? error.message : String(error) });
						}
					}
				}),
				webServer.register({
					kind: "exact",
					path: INTERACT_PATH,
					handler: async (req, res) => {
						try {
							if (req.method !== "POST") {
								json(res, 405, { error: "method not allowed; use POST" }, { allow: "POST" });
								return;
							}
							if (isCrossOrigin(req.headers, req.headers.host)) {
								json(res, 403, { error: "cross-origin request rejected" });
								return;
							}
							const raw = await readBody(req);
							if (raw === null) {
								json(res, 413, { error: "request body too large" });
								return;
							}
							let body;
							try {
								body = JSON.parse(raw || "{}");
							} catch {
								json(res, 400, { error: "invalid JSON body" });
								return;
							}
							if (typeof body !== "object" || body === null || Array.isArray(body)) {
								json(res, 400, { error: "body must be a JSON object" });
								return;
							}
							const result = applyAction(state, body.action, configRef.replies);
							json(res, result.status, result.body, { "cache-control": "no-store" });
						} catch (error) {
							json(res, 500, { error: error instanceof Error ? error.message : String(error) });
						}
					}
				}),
				webServer.register({
					kind: "exact",
					path: SESSIONS_PATH,
					handler: async (req, res) => {
						try {
							if (req.method !== "GET") {
								json(res, 405, { error: "method not allowed; use GET" }, { allow: "GET" });
								return;
							}
							json(res, 200, sessionsSnapshot(), { "cache-control": "no-store" });
						} catch (error) {
							json(res, 500, { error: error instanceof Error ? error.message : String(error) });
						}
					}
				}),
				webServer.register({
					kind: "prefix",
					path: ASSETS_PATH,
					handler: async (req, res) => {
						if (req.method !== "GET" && req.method !== "HEAD") {
							res.writeHead(405);
							res.end();
							return;
						}
						let pathname;
						try {
							pathname = decodeURIComponent(new URL(req.url ?? "/", "http://dsh.internal").pathname);
						} catch {
							res.writeHead(400);
							res.end();
							return;
						}
						const rel = sanitizeAssetPath(pathname);
						if (rel === null) {
							res.writeHead(403);
							res.end();
							return;
						}
						try {
							const data = readFileSync(join(assetRoot, rel));
							res.writeHead(200, {
								"content-type": contentTypeFor(rel),
								"content-length": String(data.length),
								"cache-control": "public, max-age=31536000, immutable"
							});
							res.end(req.method === "HEAD" ? void 0 : data);
						} catch {
							res.writeHead(404);
							res.end();
						}
					}
				}),
				webServer.register({
					kind: "exact",
					path: EVENTS_PATH,
					handler: async (req, res) => {
						if (req.method !== "GET") {
							res.writeHead(405);
							res.end();
							return;
						}
						res.writeHead(200, {
							"content-type": "text/event-stream",
							"cache-control": "no-cache",
							connection: "keep-alive",
							"x-accel-buffering": "no"
						});
						if (typeof res.flushHeaders === "function") res.flushHeaders();
						res.write("retry: 3000\n\n");
						sseClients.add(res);
						const heartbeat = setInterval(() => {
							try {
								res.write(": ping\n\n");
							} catch {
								dropSseClient(res);
							}
						}, 25e3);
						sseHeartbeats.set(res, heartbeat);
						if (typeof res.on === "function") res.on("close", () => {
							dropSseClient(res);
						});
					}
				})
			] : []
		];
		return () => {
			for (let i = disposers.length - 1; i >= 0; i--) try {
				disposers[i]();
			} catch {}
			for (const res of [...sseClients]) {
				dropSseClient(res);
				try {
					res.end?.();
				} catch {}
			}
			for (const heartbeat of sseHeartbeats.values()) clearInterval(heartbeat);
			sseHeartbeats.clear();
			clearTimeout(saveTimer);
			saveState(state);
			clearTimeout(memorySaveTimer);
			if (memory !== null) saveSessionMemory(memory);
		};
	}, "whale-girl: state/interact/config/assets/ui routes + events");
}
//#endregion
//#region lib/types/whale-widget.js
try {
	dns.setDefaultResultOrder("ipv4first");
} catch (err) {}
const PACKAGE_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DSH_HOME = process.env.DSH_HOME || path.join(os.homedir(), ".dsh");
const IMAGE_CANDIDATES = [path.join(PACKAGE_ROOT, "assets", "DSniang1.png"), path.join(PACKAGE_ROOT, "assets", "DSniang02.png")];
const DATA_CANDIDATES_TAIL = [];
const BUILD_VERSION = "0.4.2";
const BUILD_CHANNEL = "release";
function versionLabelOf(version, channel) {
	const s = String(version == null ? "" : version);
	if (String(channel) !== "dev") return s;
	const m = /^(\d+)\.(\d+)\.(\d+)$/.exec(s);
	if (!m) return s ? s + "-beta" : "";
	return m[1] + "." + m[2] + "." + (Number(m[3]) + 1) + "-beta";
}
const VERSION_LABEL = versionLabelOf(BUILD_VERSION, BUILD_CHANNEL);
function maskPath(input) {
	let s = String(input == null ? "" : input);
	try {
		if (DSH_HOME) {
			s = s.split(DSH_HOME).join("$DSH_HOME");
			s = s.split(String(DSH_HOME).replace(/\\/g, "/")).join("$DSH_HOME");
		}
		const home = os.homedir();
		if (home) {
			s = s.split(home).join("%USERPROFILE%");
			s = s.split(home.replace(/\\/g, "/")).join("%USERPROFILE%");
		}
		s = s.replace(/[A-Za-z]:\\Users\\[^\\/]+/g, "%USERPROFILE%");
		s = s.replace(/\/(Users|home)\/[^\/]+/g, "%USERPROFILE%");
	} catch (err) {}
	return s;
}
function fileFacts(file) {
	try {
		const st = fs.statSync(file);
		return {
			bytes: st.size,
			mtime: st.mtimeMs
		};
	} catch (err) {
		return null;
	}
}
function firstExisting(list) {
	for (const p of list || []) try {
		if (fs.existsSync(p)) return p;
	} catch (err) {}
	return "";
}
const ROLE_DIR_CANDIDATES = [
	path.join(DSH_HOME, "whale-roles"),
	path.join(DSH_HOME, "profiles", "web", "whale-roles"),
	DATA_CANDIDATES_TAIL[0] + "whale-roles/",
	DATA_CANDIDATES_TAIL[1] + "whale-roles/"
];
const ROLE_INDEX_NAME = "roles.json";
const ROLE_DEFAULT_ID = "default";
const AUDIO_DIR_CANDIDATES = [
	path.join(DSH_HOME, "whale-audio"),
	path.join(DSH_HOME, "profiles", "web", "whale-audio"),
	DATA_CANDIDATES_TAIL[0] + "whale-audio/",
	DATA_CANDIDATES_TAIL[1] + "whale-audio/"
];
const AUDIO_INDEX_NAME = "audio.json";
const PRESET_GROUPS = {
	duck: {
		id: "duck",
		name: "小黄鸭",
		press: "ya1",
		release: "ya2",
		preset: true
	},
	fx1: {
		id: "fx1",
		name: "音效1",
		press: "d1",
		release: "d2",
		preset: true
	}
};
const PRESET_FRAGMENTS = {
	ya1: {
		id: "ya1",
		name: "小黄鸭·按下",
		preset: true,
		mime: "audio/mpeg"
	},
	ya2: {
		id: "ya2",
		name: "小黄鸭·松开",
		preset: true,
		mime: "audio/mpeg"
	},
	d1: {
		id: "d1",
		name: "音效1·按下",
		preset: true,
		mime: "audio/mpeg"
	},
	d2: {
		id: "d2",
		name: "音效1·松开",
		preset: true,
		mime: "audio/mpeg"
	},
	exp_orb: {
		id: "exp_orb",
		name: "Minecraft·经验球",
		preset: true,
		mime: "audio/wav"
	},
	end_a: {
		id: "end_a",
		name: "A",
		preset: true,
		mime: "audio/wav"
	},
	cost_a: {
		id: "cost_a",
		name: "每轮消耗·默认",
		preset: true,
		mime: "audio/wav"
	},
	ask_a: {
		id: "ask_a",
		name: "提问·默认",
		preset: true,
		mime: "audio/wav"
	},
	approve_a: {
		id: "approve_a",
		name: "授权·默认",
		preset: true,
		mime: "audio/wav"
	}
};
const BUILTIN_FRAGMENT_FILES = {
	exp_orb: [path.join(PACKAGE_ROOT, "assets", "minecraft-exp-orb.wav")],
	end_a: [path.join(PACKAGE_ROOT, "assets", "task-end-a.wav")],
	cost_a: [path.join(PACKAGE_ROOT, "assets", "cost-default.wav")],
	ask_a: [path.join(PACKAGE_ROOT, "assets", "ask-default.wav")],
	approve_a: [path.join(PACKAGE_ROOT, "assets", "approve-default.wav")]
};
const API_FILE_CANDIDATES = [
	path.join(DSH_HOME, ".dshw-api.json"),
	path.join(DSH_HOME, "profiles", "web", ".dshw-api.json"),
	DATA_CANDIDATES_TAIL[0] + ".dshw-api.json",
	DATA_CANDIDATES_TAIL[1] + ".dshw-api.json"
];
const API_BUILTIN_ID = "deepseek";
function canAdjustBuiltinBalance(model) {
	return !!(model && model.id === API_BUILTIN_ID && model.builtin === true && model.provider === "deepseek");
}
const TPL_PINYIN_INITIAL = {
	阿: "a",
	百: "bai",
	本: "ben",
	硅: "gui",
	火: "huo",
	阶: "jie",
	魔: "mo",
	腾: "teng",
	讯: "xun",
	智: "zhi",
	自: "zi"
};
function tplSortKey(name) {
	const s = String(name || "").trim();
	if (!s) return "";
	return TPL_PINYIN_INITIAL[s.slice(0, 1)] || s.toLowerCase();
}
const API_TEMPLATES = {
	deepseek: {
		name: "DeepSeek",
		currency: "CNY",
		keyRef: "DEEPSEEK_API_KEY",
		builtin: true,
		balance: {
			url: "https://api.deepseek.com/user/balance",
			auth: "Bearer {key}",
			json: { remaining: "balance_infos[0].total_balance" }
		}
	},
	openrouter: {
		name: "OpenRouter",
		currency: "USD",
		keyRef: "OPENROUTER_API_KEY",
		balance: {
			url: "https://openrouter.ai/api/v1/credits",
			auth: "Bearer {key}",
			json: {
				total: "data.total_credits",
				used: "data.total_usage"
			}
		}
	},
	siliconflow_cn: {
		name: "硅基流动（CN）",
		currency: "CNY",
		keyRef: "SILICONFLOW_API_KEY",
		noBalanceApi: true,
		apiNote: "官方已下线 /user/info 余额接口（2026-08-14 起停止服务；公告称后续会提供替代 API，暂未上线）→ 余额显示「—」，今日已用按会话事件估算；「测试连通性」用 /v1/models 验证 key",
		matchIds: [
			"siliconflow",
			"Qwen",
			"deepseek-ai"
		],
		balance: {
			url: "",
			auth: "Bearer {key}",
			json: { remaining: "" }
		},
		probeUrl: "https://api.siliconflow.cn/v1/models"
	},
	siliconflow_en: {
		name: "硅基流动（EN）",
		currency: "USD",
		keyRef: "SILICONFLOW_API_KEY",
		noBalanceApi: true,
		apiNote: "同国内站：/user/info 余额接口已停止服务（国际站文档尚未同步）→ 余额「—」，今日已用按会话事件估算",
		matchIds: [
			"siliconflow",
			"Qwen",
			"deepseek-ai"
		],
		balance: {
			url: "",
			auth: "Bearer {key}",
			json: { remaining: "" }
		},
		probeUrl: "https://api.siliconflow.com/v1/models"
	},
	moonshot: {
		name: "Kimi / Moonshot（CN）",
		currency: "CNY",
		keyRef: "MOONSHOT_API_KEY",
		matchIds: ["moonshot", "kimi"],
		balance: {
			url: "https://api.moonshot.cn/v1/users/me/balance",
			auth: "Bearer {key}",
			json: { remaining: "data.available_balance" }
		},
		probeUrl: "https://api.moonshot.cn/v1/models"
	},
	moonshot_intl: {
		name: "Kimi / Moonshot（国际）",
		currency: "USD",
		keyRef: "MOONSHOT_INTL_API_KEY",
		balance: {
			url: "https://api.moonshot.ai/v1/users/me/balance",
			auth: "Bearer {key}",
			json: { remaining: "data.available_balance" }
		},
		probeUrl: "https://api.moonshot.ai/v1/models"
	},
	stepfun: {
		name: "阶跃星辰 StepFun",
		currency: "CNY",
		keyRef: "STEPFUN_API_KEY",
		matchIds: ["stepfun", "step-"],
		balance: {
			url: "https://api.stepfun.com/v1/accounts",
			auth: "Bearer {key}",
			json: { remaining: "balance" }
		}
	},
	novita: {
		name: "Novita AI",
		currency: "USD",
		keyRef: "NOVITA_API_KEY",
		matchIds: ["novita"],
		balance: {
			url: "https://api.novita.ai/v3/user/balance",
			auth: "Bearer {key}",
			json: {
				remaining: "availableBalance",
				scale: 1e-4
			}
		}
	},
	volcengine_ark: {
		name: "火山方舟 Ark",
		currency: "CNY",
		keyRef: "ARK_API_KEY",
		noBalanceApi: true,
		apiNote: "余额/用量需火山引擎 AK/SK 签名的 OpenAPI（或控制台）→ 余额「—」，今日已用按会话事件估算；探活用 /api/v3/models（实测可用）",
		matchIds: ["doubao", "ep-"],
		balance: {
			url: "",
			auth: "Bearer {key}",
			json: { remaining: "" }
		},
		probeUrl: "https://ark.cn-beijing.volces.com/api/v3/models"
	},
	zhipu_glm_coding: {
		name: "智谱 GLM Coding Plan（订阅）",
		currency: "CNY",
		keyRef: "ZHIPU_API_KEY",
		kind: "quota",
		quota: {
			url: "https://open.bigmodel.cn/api/monitor/usage/quota/limit",
			auth: "{key}",
			json: {
				level: "data.level",
				windows: [{
					key: "rolling",
					label: "5h",
					pick: {
						list: "data.limits",
						types: ["TOKENS_LIMIT", "CREDIT_LIMIT"],
						unit: 3
					},
					percent: "percentage",
					resetAt: "nextResetTime"
				}, {
					key: "weekly",
					label: "周",
					pick: {
						list: "data.limits",
						types: ["TOKENS_LIMIT", "CREDIT_LIMIT"],
						unit: 6
					},
					percent: "percentage",
					resetAt: "nextResetTime"
				}]
			}
		},
		probeUrl: "https://open.bigmodel.cn/api/monitor/usage/quota/limit"
	},
	kimi_coding: {
		name: "Kimi Coding（订阅）",
		currency: "CNY",
		keyRef: "KIMI_CODING_KEY",
		kind: "quota",
		quota: {
			url: "https://api.kimi.com/coding/v1/usages",
			auth: "Bearer {key}",
			json: {
				remain: "usage.remaining",
				total: "usage.limit",
				resetAt: "usage.resetTime"
			}
		},
		probeUrl: "https://api.kimi.com/coding/v1/usages"
	},
	minimax_coding: {
		name: "MiniMax Coding（订阅）",
		currency: "CNY",
		keyRef: "MINIMAX_API_KEY",
		kind: "quota",
		quota: {
			url: "https://api.minimaxi.com/v1/api/openplatform/coding_plan/remains",
			auth: "Bearer {key}",
			json: {
				remainPct: "model_remains[0].current_interval_remaining_percent",
				weeklyRemainPct: "model_remains[0].current_weekly_remaining_percent",
				resetAtMs: "model_remains[0].end_time"
			}
		},
		probeUrl: "https://api.minimaxi.com/v1/api/openplatform/coding_plan/remains"
	},
	opencode_go: {
		name: "OpenCode Go（订阅）",
		currency: "USD",
		keyRef: "OPENCODE_GO_API_KEY",
		kind: "quota",
		quota: {
			url: "https://opencode.ai/zen/go/v1/usage",
			auth: "Bearer {key}",
			json: { windows: [
				{
					key: "rolling",
					label: "5h",
					percent: "usage.rolling.percent",
					resetAt: "usage.rolling.resetsAt"
				},
				{
					key: "weekly",
					label: "周",
					percent: "usage.weekly.percent",
					resetAt: "usage.weekly.resetsAt"
				},
				{
					key: "monthly",
					label: "月",
					percent: "usage.monthly.percent",
					resetAt: "usage.monthly.resetsAt"
				}
			] }
		},
		probeUrl: "https://opencode.ai/zen/go/v1/usage"
	},
	openai_compat: {
		name: "OpenAI 兼容中转站",
		currency: "USD",
		keyRef: "CUSTOM_API_KEY",
		needsBaseUrl: true,
		balance: {
			url: "{base}/v1/dashboard/billing/subscription",
			auth: "Bearer {key}",
			json: { total: "hard_limit_usd" },
			usage: {
				url: "{base}/v1/dashboard/billing/usage",
				auth: "Bearer {key}",
				json: {
					used: "total_usage",
					scale: .01
				}
			}
		}
	},
	custom: {
		name: "自定义 HTTP",
		currency: "CNY",
		keyRef: "CUSTOM_API_KEY",
		balance: {
			url: "",
			auth: "Bearer {key}",
			json: { remaining: "" }
		}
	},
	codex: {
		name: "Codex（本地会话）",
		currency: "CNY",
		keyRef: "",
		kind: "codex",
		balance: {
			url: "",
			auth: "",
			json: { remaining: "" }
		}
	},
	openai: {
		name: "OpenAI",
		currency: "USD",
		keyRef: "OPENAI_API_KEY",
		noBalanceApi: true,
		apiNote: "官方已下线 billing 余额接口，没有「用 API key 查余额」的公开接口（只能看控制台）→ 余额「—」，今日已用按会话事件估算",
		matchIds: [
			"gpt",
			"o1-",
			"o3-",
			"o4-",
			"chatgpt"
		],
		probeUrl: "https://api.openai.com/v1/models",
		balance: {
			url: "",
			auth: "Bearer {key}",
			json: { remaining: "" }
		}
	},
	anthropic: {
		name: "Anthropic Claude",
		currency: "USD",
		keyRef: "ANTHROPIC_API_KEY",
		noBalanceApi: true,
		apiNote: "官方无余额接口（余额/用量见控制台，或按会话 token 估算）。探活走 /v1/models：需要 x-api-key + anthropic-version 两个请求头（v791 起支持，模板已预置）",
		matchIds: ["claude"],
		balance: {
			url: "",
			auth: "x-api-key:{key};anthropic-version:2023-06-01",
			json: { remaining: "" }
		},
		probeUrl: "https://api.anthropic.com/v1/models"
	},
	gemini: {
		name: "Google Gemini",
		currency: "USD",
		keyRef: "GEMINI_API_KEY",
		noBalanceApi: true,
		apiNote: "官方无余额接口（配额只在 AI Studio / Cloud 控制台）→ 余额「—」，今日已用按会话事件估算；探活用 ?key= 形式",
		matchIds: ["gemini"],
		probeUrl: "https://generativelanguage.googleapis.com/v1beta/models?key={key}",
		balance: {
			url: "",
			auth: "",
			json: { remaining: "" }
		}
	},
	xai: {
		name: "xAI Grok",
		currency: "USD",
		keyRef: "XAI_API_KEY",
		noBalanceApi: true,
		apiNote: "官方无公开的余额查询接口（额度在 console.x.ai）→ 余额「—」，今日已用按会话事件估算",
		matchIds: ["grok"],
		probeUrl: "https://api.x.ai/v1/models",
		balance: {
			url: "",
			auth: "Bearer {key}",
			json: { remaining: "" }
		}
	},
	groq: {
		name: "Groq",
		currency: "USD",
		keyRef: "GROQ_API_KEY",
		noBalanceApi: true,
		apiNote: "官方无余额接口（免费额度/速率在控制台看）→ 余额「—」，今日已用按会话事件估算",
		matchIds: [
			"llama",
			"mixtral",
			"qwen",
			"deepseek",
			"gemma",
			"whisper"
		],
		probeUrl: "https://api.groq.com/openai/v1/models",
		balance: {
			url: "",
			auth: "Bearer {key}",
			json: { remaining: "" }
		}
	},
	mistral: {
		name: "Mistral AI",
		currency: "USD",
		keyRef: "MISTRAL_API_KEY",
		noBalanceApi: true,
		apiNote: "官方无余额接口 → 余额「—」，今日已用按会话事件估算",
		matchIds: [
			"mistral",
			"codestral",
			"magistral",
			"pixtral",
			"ministral"
		],
		probeUrl: "https://api.mistral.ai/v1/models",
		balance: {
			url: "",
			auth: "Bearer {key}",
			json: { remaining: "" }
		}
	},
	together: {
		name: "Together AI",
		currency: "USD",
		keyRef: "TOGETHER_API_KEY",
		noBalanceApi: true,
		apiNote: "官方无余额接口 → 余额「—」，今日已用按会话事件估算",
		matchIds: [
			"meta-llama",
			"Qwen",
			"deepseek",
			"mistralai",
			"nvidia"
		],
		probeUrl: "https://api.together.xyz/v1/models",
		balance: {
			url: "",
			auth: "Bearer {key}",
			json: { remaining: "" }
		}
	},
	fireworks: {
		name: "Fireworks AI",
		currency: "USD",
		keyRef: "FIREWORKS_API_KEY",
		noBalanceApi: true,
		apiNote: "官方无余额接口 → 余额「—」，今日已用按会话事件估算",
		matchIds: [
			"accounts/fireworks",
			"llama-v3",
			"qwen"
		],
		probeUrl: "https://api.fireworks.ai/inference/v1/models",
		balance: {
			url: "",
			auth: "Bearer {key}",
			json: { remaining: "" }
		}
	},
	deepinfra: {
		name: "DeepInfra",
		currency: "USD",
		keyRef: "DEEPINFRA_API_KEY",
		noBalanceApi: true,
		apiNote: "官方无余额接口 → 余额「—」，今日已用按会话事件估算",
		matchIds: [
			"meta-llama",
			"Qwen",
			"deepseek"
		],
		probeUrl: "https://api.deepinfra.com/v1/openai/models",
		balance: {
			url: "",
			auth: "Bearer {key}",
			json: { remaining: "" }
		}
	},
	cerebras: {
		name: "Cerebras",
		currency: "USD",
		keyRef: "CEREBRAS_API_KEY",
		noBalanceApi: true,
		apiNote: "官方无余额接口 → 余额「—」，今日已用按会话事件估算",
		matchIds: ["llama", "qwen"],
		probeUrl: "https://api.cerebras.ai/v1/models",
		balance: {
			url: "",
			auth: "Bearer {key}",
			json: { remaining: "" }
		}
	},
	dashscope: {
		name: "阿里云百炼（通义千问）",
		currency: "CNY",
		keyRef: "DASHSCOPE_API_KEY",
		noBalanceApi: true,
		apiNote: "云厂商：余额/账单要走阿里云 AK/SK 的 OpenAPI（或控制台），API key 查不到 → 余额「—」，今日已用按会话事件估算",
		matchIds: [
			"qwen",
			"qwq",
			"qvq"
		],
		probeUrl: "https://dashscope.aliyuncs.com/compatible-mode/v1/models",
		balance: {
			url: "",
			auth: "Bearer {key}",
			json: { remaining: "" }
		}
	},
	qianfan: {
		name: "百度千帆（文心）",
		currency: "CNY",
		keyRef: "QIANFAN_API_KEY",
		noBalanceApi: true,
		apiNote: "云厂商：余额/账单要走百度云 AK/SK（或控制台），API key 查不到 → 余额「—」，今日已用按会话事件估算",
		matchIds: ["ernie"],
		probeUrl: "https://qianfan.baidubce.com/v2/models",
		balance: {
			url: "",
			auth: "Bearer {key}",
			json: { remaining: "" }
		}
	},
	hunyuan: {
		name: "腾讯混元",
		currency: "CNY",
		keyRef: "HUNYUAN_API_KEY",
		noBalanceApi: true,
		apiNote: "云厂商：余额/账单要走腾讯云 SecretId/Key（或控制台），API key 查不到 → 余额「—」，今日已用按会话事件估算",
		matchIds: ["hunyuan"],
		probeUrl: "https://api.hunyuan.cloud.tencent.com/v1/models",
		balance: {
			url: "",
			auth: "Bearer {key}",
			json: { remaining: "" }
		}
	},
	spark: {
		name: "讯飞星火",
		currency: "CNY",
		keyRef: "SPARK_API_KEY",
		noBalanceApi: true,
		apiNote: "官方无余额接口（额度在控制台）→ 余额「—」，今日已用按会话事件估算",
		matchIds: [
			"spark",
			"generalv",
			"4.0ultra"
		],
		probeUrl: "https://spark-api-open.xf-yun.com/v1/models",
		balance: {
			url: "",
			auth: "Bearer {key}",
			json: { remaining: "" }
		}
	},
	modelscope: {
		name: "魔搭 ModelScope",
		currency: "CNY",
		keyRef: "MODELSCOPE_API_KEY",
		noBalanceApi: true,
		apiNote: "官方无余额接口 → 余额「—」，今日已用按会话事件估算",
		matchIds: [
			"Qwen",
			"deepseek",
			"MiniMax",
			"glm"
		],
		probeUrl: "https://api-inference.modelscope.cn/v1/models",
		balance: {
			url: "",
			auth: "Bearer {key}",
			json: { remaining: "" }
		}
	},
	ollama: {
		name: "本地模型（Ollama / LM Studio）",
		currency: "CNY",
		keyRef: "",
		noBalanceApi: true,
		needsBaseUrl: true,
		apiNote: "本地推理没有余额概念 → 余额「—」；填好 Base URL（如 http://127.0.0.1:11434/v1）后按会话事件统计 token",
		matchIds: [
			"llama",
			"qwen",
			"gemma",
			"deepseek",
			"mistral",
			"phi"
		],
		probeUrl: "{base}/v1/models",
		balance: {
			url: "",
			auth: "",
			json: { remaining: "" }
		}
	},
	zhipu_glm_coding_intl: {
		name: "智谱 GLM Coding Plan（国际 z.ai）",
		currency: "USD",
		keyRef: "ZHIPU_INTL_API_KEY",
		kind: "quota",
		quota: {
			url: "https://api.z.ai/api/monitor/usage/quota/limit",
			auth: "{key}",
			json: {
				level: "data.level",
				windows: [{
					key: "rolling",
					label: "5h",
					pick: {
						list: "data.limits",
						types: ["TOKENS_LIMIT", "CREDIT_LIMIT"],
						unit: 3
					},
					percent: "percentage",
					resetAt: "nextResetTime"
				}, {
					key: "weekly",
					label: "周",
					pick: {
						list: "data.limits",
						types: ["TOKENS_LIMIT", "CREDIT_LIMIT"],
						unit: 6
					},
					percent: "percentage",
					resetAt: "nextResetTime"
				}]
			}
		},
		probeUrl: "https://api.z.ai/api/monitor/usage/quota/limit"
	},
	minimax_coding_intl: {
		name: "MiniMax Coding（国际）",
		currency: "USD",
		keyRef: "MINIMAX_INTL_API_KEY",
		kind: "quota",
		quota: {
			url: "https://api.minimax.io/v1/api/openplatform/coding_plan/remains",
			auth: "Bearer {key}",
			json: {
				remainPct: "model_remains[0].current_interval_remaining_percent",
				weeklyRemainPct: "model_remains[0].current_weekly_remaining_percent",
				resetAtMs: "model_remains[0].end_time"
			}
		},
		probeUrl: "https://api.minimax.io/v1/api/openplatform/coding_plan/remains"
	}
};
const SIZE_FILE_CANDIDATES = [
	path.join(DSH_HOME, ".dshw-size.json"),
	path.join(DSH_HOME, "profiles", "web", ".dshw-size.json"),
	DATA_CANDIDATES_TAIL[0] + ".dshw-size.json",
	DATA_CANDIDATES_TAIL[1] + ".dshw-size.json"
];
const USAGE_FILE_CANDIDATES = [
	path.join(DSH_HOME, ".dshw-usage.json"),
	path.join(DSH_HOME, "profiles", "web", ".dshw-usage.json"),
	DATA_CANDIDATES_TAIL[0] + ".dshw-usage.json",
	DATA_CANDIDATES_TAIL[1] + ".dshw-usage.json"
];
const TURN_FILE_CANDIDATES = [
	path.join(DSH_HOME, ".dshw-turn.json"),
	path.join(DSH_HOME, "profiles", "web", ".dshw-turn.json"),
	DATA_CANDIDATES_TAIL[0] + ".dshw-turn.json",
	DATA_CANDIDATES_TAIL[1] + ".dshw-turn.json"
];
const BUBBLE_FILE_CANDIDATES = [
	path.join(DSH_HOME, ".dshw-bubble.json"),
	path.join(DSH_HOME, "profiles", "web", ".dshw-bubble.json"),
	DATA_CANDIDATES_TAIL[0] + ".dshw-bubble.json",
	DATA_CANDIDATES_TAIL[1] + ".dshw-bubble.json"
];
const BUBBLE_IMG_DIR_CANDIDATES = [
	path.join(DSH_HOME, "whale-bubble-imgs"),
	path.join(DSH_HOME, "profiles", "web", "whale-bubble-imgs"),
	DATA_CANDIDATES_TAIL[0] + "whale-bubble-imgs/",
	DATA_CANDIDATES_TAIL[1] + "whale-bubble-imgs/"
];
const BUBBLE_IMG_INDEX_NAME = "bubble-imgs.json";
const DEFAULT_BUBBLE_IMGS = [{
	id: "bimg_petpet",
	name: "petpet",
	file: "bubble-petpet.gif",
	format: "gif"
}, {
	id: "bimg_money1",
	name: "money1",
	file: "bubble-money1.gif",
	format: "gif"
}];
function bubbleImgFileCandidates(file) {
	return [path.join(PACKAGE_ROOT, "assets", file)];
}
function loadBuiltinBubbleImgBytes(def) {
	if (!def || !def.file) return null;
	for (const p of bubbleImgFileCandidates(def.file)) try {
		const bytes = fs.readFileSync(p);
		if (bytes && bytes.length > 0) return bytes;
	} catch (err) {}
	return null;
}
const SOUND_SETS = {
	duck: {
		press: [path.join(PACKAGE_ROOT, "assets", "Ya1.mp3")],
		release: [path.join(PACKAGE_ROOT, "assets", "Ya2.mp3")]
	},
	fx1: {
		press: [path.join(PACKAGE_ROOT, "assets", "D1.mp3")],
		release: [path.join(PACKAGE_ROOT, "assets", "D2.mp3")]
	}
};
function soundSetFromUrl(url) {
	try {
		const q = String(url || "").split("?")[1] || "";
		const m = /(?:^|&)set=([^&]+)/.exec(q);
		return m ? decodeURIComponent(m[1]) : "";
	} catch (err) {
		return "";
	}
}
const BALANCE_URL = "https://api.deepseek.com/user/balance";
const BALANCE_TTL_MS = 25e3;
const ACCOUNT_FALLBACK_MS = 5e3;
const RUA_GIF_CANDIDATES = [path.join(PACKAGE_ROOT, "assets", "rua.gif")];
function loadReactionGif(name) {
	if (name !== "angry" && name !== "pat" && name !== "idle") throw new Error("unknown reaction");
	return fs.readFileSync(path.join(PACKAGE_ROOT, "assets", "reactions", name + ".gif"));
}
const PEAK_HOURS = [[9, 12], [14, 18]];
const BASE_PRICE = {
	hit: [.02, .04],
	miss: [1, 2],
	out: [4, 8]
};
const PRICING = {
	"deepseek-flash": BASE_PRICE,
	"deepseek-v4-flash-vision-exp": BASE_PRICE,
	"deepseek-v4-flash": BASE_PRICE,
	"deepseek-v4-pro": {
		hit: [.15, .3],
		miss: [4.5, 9],
		out: [13.5, 27]
	},
	_default: BASE_PRICE
};
let CUSTOM_PRICES = {};
let CUSTOM_PRICE_META = {};
function customPriceMetaFor(model) {
	const m = String(model || "").toLowerCase();
	for (const key of Object.keys(CUSTOM_PRICE_META).sort((a, b) => b.length - a.length)) if (key && m.indexOf(key) !== -1) return CUSTOM_PRICE_META[key];
	return null;
}
function priceFor(model) {
	const m = String(model || "").toLowerCase();
	for (const key of Object.keys(CUSTOM_PRICES).sort((a, b) => b.length - a.length)) if (key && m.indexOf(key) !== -1) return CUSTOM_PRICES[key];
	for (const key of Object.keys(PRICING)) {
		if (key === "_default") continue;
		if (m.indexOf(key) !== -1) return PRICING[key];
	}
	return PRICING._default;
}
const WEEKEND_VALLEY_FROM_SEC = Math.floor(Date.UTC(2026, 7, 22, 16, 0, 0) / 1e3);
const HOLIDAY_VALLEY = {
	"2026-01-01": 1,
	"2026-01-02": 1,
	"2026-01-03": 1,
	"2026-02-15": 1,
	"2026-02-16": 1,
	"2026-02-17": 1,
	"2026-02-18": 1,
	"2026-02-19": 1,
	"2026-02-20": 1,
	"2026-02-21": 1,
	"2026-02-22": 1,
	"2026-02-23": 1,
	"2026-04-04": 1,
	"2026-04-05": 1,
	"2026-04-06": 1,
	"2026-05-01": 1,
	"2026-05-02": 1,
	"2026-05-03": 1,
	"2026-05-04": 1,
	"2026-05-05": 1,
	"2026-06-19": 1,
	"2026-06-20": 1,
	"2026-06-21": 1,
	"2026-09-25": 1,
	"2026-09-26": 1,
	"2026-09-27": 1,
	"2026-10-01": 1,
	"2026-10-02": 1,
	"2026-10-03": 1,
	"2026-10-04": 1,
	"2026-10-05": 1,
	"2026-10-06": 1,
	"2026-10-07": 1
};
const HOLIDAY_VALLEY_FROM_SEC = Math.floor(Date.UTC(2026, 8, 18, 16, 0, 0) / 1e3);
const HOLIDAY_VALLEY_LIST = Object.keys(HOLIDAY_VALLEY).sort();
function isHolidayValley(bjDate) {
	try {
		return !!HOLIDAY_VALLEY[bjDate.toISOString().slice(0, 10)];
	} catch (err) {
		return false;
	}
}
function isPeakTime(timeSec) {
	if (!isFinite(Number(timeSec))) return false;
	const n = Number(timeSec);
	const bj = /* @__PURE__ */ new Date(n * 1e3 + 8 * 3600 * 1e3);
	if (n >= WEEKEND_VALLEY_FROM_SEC) {
		const dow = bj.getUTCDay();
		if (dow === 0 || dow === 6) return false;
	}
	if (n >= HOLIDAY_VALLEY_FROM_SEC && isHolidayValley(bj)) return false;
	const hour = bj.getUTCHours();
	for (const [start, end] of PEAK_HOURS) if (hour >= start && hour < end) return true;
	return false;
}
function nextPeakChangeAt(timeSec) {
	const n = Number(timeSec);
	if (!isFinite(n)) return null;
	const cur = isPeakTime(n);
	const day0 = Math.floor((n + 8 * 3600) / 86400) * 86400;
	for (let d = 0; d <= 12; d++) for (const edge of [
		0,
		9,
		12,
		14,
		18
	]) {
		const cand = day0 + d * 86400 + edge * 3600 - 8 * 3600;
		if (cand <= n + 1) continue;
		if (isPeakTime(cand) !== cur) return cand;
	}
	return null;
}
const JSON_HEADERS = {
	"Content-Type": "application/json; charset=utf-8",
	"Access-Control-Allow-Origin": "*",
	"Cache-Control": "no-store"
};
const WIDGET_FILE_CANDIDATES = [
	path.join(PACKAGE_ROOT, "assets", "whale-widget.js"),
	path.join(PACKAGE_ROOT, "whale-widget.js"),
	path.join(path.dirname(fileURLToPath(import.meta.url)), "whale-widget.js")
];
let widgetJsCache = null;
function loadWidgetJs() {
	for (const p of WIDGET_FILE_CANDIDATES) try {
		const st = fs.statSync(p);
		if (widgetJsCache && widgetJsCache.mtimeMs === st.mtimeMs) return widgetJsCache.text;
		const text = fs.readFileSync(p, "utf8");
		widgetJsCache = {
			text,
			mtimeMs: st.mtimeMs
		};
		return text;
	} catch (err) {}
	return widgetJsCache ? widgetJsCache.text : "";
}
function loadWidgetAssetJs(fileName) {
	try {
		return fs.readFileSync(path.join(PACKAGE_ROOT, "assets", fileName), "utf8");
	} catch (err) {
		return "";
	}
}
const DESKTOP_WIDGET_ROW_TEXT = "(function(){try{var d=document.body||document.head||document.documentElement;if(!d)return;var s=document.createElement(\"script\");s.src=\"/dsh-whale/widget.js\";s.onerror=function(){};d.appendChild(s)}catch(e){}})()";
const whaleWidget = {
	name: "whale-balance-widget",
	apply(root) {
		const rowDisposers = [];
		root.effect(() => () => {
			for (const d of rowDisposers) try {
				d();
			} catch (err) {}
		});
		rowDisposers.push(root.on("webserver/index-inject", (table) => {
			try {
				if (!Array.isArray(table)) return;
				for (const row of table) {
					if (!row) continue;
					if (row.kind === "script-src" && row.src === "/dsh-whale/widget.js") return;
					if (row.kind === "script" && typeof row.text === "string" && row.text.indexOf("/dsh-whale/widget.js") >= 0) return;
				}
				table.push({
					kind: "script",
					placement: "body",
					text: DESKTOP_WIDGET_ROW_TEXT
				});
			} catch (err) {}
		}));
		root.inject([
			"webServer",
			"credentials",
			"connection",
			"jobs",
			"agents",
			"sessions"
		], (ctx) => {
			const TRUSTED_AUTHORITIES = String(process.env.DSHW_TRUSTED_HOSTS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
			function isLoopbackHostname(hn) {
				const h = String(hn || "").toLowerCase().replace(/^\[/, "").replace(/\]$/, "");
				if (!h) return false;
				if (h === "localhost" || h.endsWith(".localhost")) return true;
				if (h === "::1") return true;
				const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
				if (!m) return false;
				if (Number(m[1]) !== 127) return false;
				return [
					m[2],
					m[3],
					m[4]
				].every((x) => Number(x) <= 255);
			}
			function selfRejection(req, opts) {
				try {
					const headers = req && req.headers || {};
					let hostUrl = null;
					try {
						hostUrl = new URL("http://" + String(headers.host || ""));
					} catch (err) {
						return 403;
					}
					const hostname = hostUrl.hostname;
					const authority = hostUrl.host;
					if (!isLoopbackHostname(hostname)) {
						const listed = TRUSTED_AUTHORITIES.some((e) => e.indexOf(":") >= 0 ? e === authority.toLowerCase() : e === hostname.toLowerCase());
						const fenceAvailable = !!(opts && opts.fenceAvailable);
						if (!listed && !fenceAvailable) return 403;
					}
					if (String(headers["sec-fetch-site"] || "").toLowerCase() === "cross-site") return 403;
					const origin = headers.origin;
					if (typeof origin === "string" && origin && origin !== "null") {
						let originUrl = null;
						try {
							originUrl = new URL(origin);
						} catch (err) {
							return 403;
						}
						if (originUrl.host.toLowerCase() !== authority.toLowerCase()) return 403;
					}
					return null;
				} catch (err) {
					return 403;
				}
			}
			function connectionFence() {
				try {
					const conn = ctx.get("connection") || ctx.connection;
					return conn && typeof conn.requestRejection === "function" ? conn : null;
				} catch (err) {
					return null;
				}
			}
			if (!connectionFence()) try {
				console.warn("[whale-balance] 宿主信任栅栏不可用（connection.requestRejection 缺失）：已启用插件自带的回环/同源校验，所有路由（含写接口）仍受它保护；若本机 dsh 部署在非回环地址（反代/局域网），请用环境变量 DSHW_TRUSTED_HOSTS 声明允许的 Host（逗号分隔，可带端口）。");
			} catch (err) {}
			const ADMIN_AUTHORITIES = String(process.env.DSHW_ADMIN_HOSTS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
			const WRITE_METHODS = new Set([
				"POST",
				"PUT",
				"PATCH",
				"DELETE"
			]);
			function writeRejection(req) {
				try {
					const method = String(req && req.method || "GET").toUpperCase();
					if (!WRITE_METHODS.has(method)) return null;
					const headers = req && req.headers || {};
					let hostUrl = null;
					try {
						hostUrl = new URL("http://" + String(headers.host || ""));
					} catch (err) {
						return 403;
					}
					if (isLoopbackHostname(hostUrl.hostname)) return null;
					const authority = hostUrl.host.toLowerCase();
					const hostname = hostUrl.hostname.toLowerCase();
					if (ADMIN_AUTHORITIES.some((e) => e.indexOf(":") >= 0 ? e === authority : e === hostname)) return null;
					if (!writeRejection.warned) {
						writeRejection.warned = true;
						try {
							console.warn("[whale-balance] 已拒绝一个来自非本机的**写请求**（Host=" + authority + "）。自 0.3.15 起，配置与凭据的改动只能在**本机**（回环地址）打开界面进行 —— 否则任何拿到 Web 会话的人都能把凭据改指向自己的服务器，从而把真实 API key 带走。确需远端管理，请用环境变量 DSHW_ADMIN_HOSTS 声明允许的管理主机。");
						} catch (err) {}
					}
					return 403;
				} catch (err) {
					return 403;
				}
			}
			function rejected(req, res) {
				const deny = (code) => {
					try {
						res.statusCode = code || 403;
						res.end();
					} catch (err) {}
					return true;
				};
				const conn = connectionFence();
				const self = selfRejection(req, { fenceAvailable: !!conn });
				if (self !== null) return deny(self);
				const write = writeRejection(req);
				if (write !== null) return deny(write);
				if (!conn) return false;
				let code;
				try {
					code = conn.requestRejection(req);
				} catch (err) {
					if (!rejected.warned) {
						rejected.warned = true;
						try {
							console.warn("[whale-balance] 信任栅栏抛异常，已按拒绝处理：" + String(err && err.message || err));
						} catch (e2) {}
					}
					return deny(403);
				}
				if (code === void 0 || code === null || code === false) return false;
				return deny(typeof code === "number" ? code : 403);
			}
			function registerRoute(route) {
				const inner = route && route.handler;
				const wrapped = Object.assign({}, route, { handler: async (req, res) => {
					if (rejected(req, res)) return;
					return inner(req, res);
				} });
				return ctx.webServer.register(wrapped);
			}
			apply$2(ctx, {}, path.join(PACKAGE_ROOT, "assets", "whale-girl"), { register: registerRoute });
			let imageBytes = null;
			let balanceCache = null;
			let balanceInFlight = null;
			let gifBytes = null;
			let turnAggs = /* @__PURE__ */ new Map();
			let lastTurn = null;
			let lastTurnSeq = 0;
			const disposers = [];
			function readTurnSeq() {
				for (const p of TURN_FILE_CANDIDATES) try {
					const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
					if (parsed && typeof parsed.seq === "number" && parsed.seq >= 0) return parsed.seq;
				} catch (err) {}
				return 0;
			}
			function writeTurnSeq(seq) {
				const body = JSON.stringify({
					seq,
					updatedAt: (/* @__PURE__ */ new Date()).toISOString()
				});
				for (const p of TURN_FILE_CANDIDATES) try {
					fs.writeFileSync(p, body, "utf8");
					return;
				} catch (err) {}
			}
			lastTurnSeq = readTurnSeq();
			function finalizeTurn(sessionId) {
				const agg = turnAggs.get(sessionId);
				if (agg && agg.cost > 0) {
					const isSub = subagentSessions.has(String(sessionId || "")) && subagentMuteOn();
					lastTurn = {
						turn: agg.turn,
						amount: agg.cost,
						tokens: agg.tokens,
						ts: agg.lastTs
					};
					if (!isSub) {
						lastTurnSeq++;
						writeTurnSeq(lastTurnSeq);
					}
					const byModel = agg.byModel || {};
					const byModelTokens = agg.byModelTokens || {};
					const modelNames = Object.keys(byModel);
					if (modelNames.length) for (const mname of modelNames) {
						appendUsageEvent({
							ts: agg.lastTs,
							model: mname,
							cost: byModel[mname],
							tokens: byModelTokens[mname] || 0
						});
						apiAttributeEvent(mname, byModel[mname], byModelTokens[mname] || 0);
					}
					else appendUsageEvent({
						ts: agg.lastTs,
						model: "未知",
						cost: agg.cost,
						tokens: agg.tokens
					});
				}
				turnAggs.delete(sessionId);
			}
			function handleSessionEvent(sessionId, event) {
				try {
					const type = event && event.type;
					const d = event && event.data;
					if (!d || typeof d !== "object") return;
					if (type === "turn/end") {
						finalizeTurn(sessionId);
						return;
					}
					if (type !== "assistant/message") return;
					const turn = Number(d.turn);
					const usage = d.usage;
					if (!usage || typeof usage !== "object" || !isFinite(turn)) return;
					let agg = turnAggs.get(sessionId);
					if (!agg || agg.turn !== turn) {
						if (agg) finalizeTurn(sessionId);
						agg = {
							turn,
							cost: 0,
							tokens: 0,
							byModel: {},
							byModelTokens: {},
							lastTs: Date.now()
						};
						turnAggs.set(sessionId, agg);
					}
					const input = Number(usage.inputTokens) || 0;
					const cache = Number(usage.cacheReadTokens) || 0;
					const outputBilled = Number(usage.outputTokens) || 0;
					const toks = input + cache + outputBilled;
					agg.tokens += toks;
					const model = d.message && d.message.source ? d.message.source.model : "";
					try {
						refreshCustomPrices();
					} catch (err) {}
					const p = priceFor(model);
					const off = isPeakTime(Math.floor(Date.now() / 1e3)) ? 1 : 0;
					let costMsg = cache / 1e6 * p.hit[off] + input / 1e6 * p.miss[off] + outputBilled / 1e6 * p.out[off];
					try {
						const meta = customPriceMetaFor(model);
						if (meta && meta.cur === "USD" && Number(meta.rate) > 0) costMsg = costMsg * Number(meta.rate);
					} catch (err) {}
					agg.cost = addMoney(agg.cost, costMsg);
					if (model) {
						agg.byModel[model] = addMoney(agg.byModel[model] || 0, costMsg);
						agg.byModelTokens[model] = (agg.byModelTokens[model] || 0) + toks;
					}
					agg.lastTs = Date.now();
				} catch (err) {}
			}
			const waitState = {
				pending: null,
				sessionName: ""
			};
			const WAIT_QUESTION_TOOL = "ask_user_question";
			function titleFromService(session) {
				try {
					const svc = typeof ctx.get === "function" ? ctx.get("sessionTitle") : null;
					if (!svc || typeof svc.get !== "function" || !session) return "";
					const snap = svc.get(session);
					const ti = typeof snap === "string" ? snap : snap && (snap.title || snap.text);
					return String(ti == null ? "" : ti).trim().slice(0, 120);
				} catch (err) {
					return "";
				}
			}
			function pickSessionName(session) {
				try {
					if (!session || typeof session !== "object") return "";
					const cands = [
						session.name,
						session.title,
						session.label,
						session.summary && session.summary.title,
						session.summary && session.summary.name,
						session.meta && session.meta.title,
						session.meta && session.meta.name
					];
					for (const c of cands) {
						const s = String(c == null ? "" : c).trim();
						if (s) return s.slice(0, 120);
					}
				} catch (err) {}
				return "";
			}
			function eventCallId(event) {
				try {
					const d = event && event.data || {};
					const msg = d.message || {};
					const list = Array.isArray(msg.content) ? msg.content : [];
					for (const c of list) if (c && (c.toolCallId || c.tool_call_id)) return String(c.toolCallId || c.tool_call_id);
					if (msg && (msg.callId || msg.toolCallId || msg.tool_call_id)) return String(msg.callId || msg.toolCallId || msg.tool_call_id);
					return String(d.callId || d.call_id || d.toolCallId || d.id || "");
				} catch (err) {
					return "";
				}
			}
			function notePendingEvent(sid, event, session) {
				try {
					const type = String(event && event.type || "");
					const data = event && event.data || {};
					const now = Date.now();
					if (type === "session/title") {
						const ti = String(data.title == null ? "" : data.title).trim();
						if (ti) waitState.sessionName = ti.slice(0, 120);
						return;
					}
					const svcName = titleFromService(session);
					if (svcName) waitState.sessionName = svcName;
					else {
						const name = pickSessionName(session);
						if (name) waitState.sessionName = name;
					}
					if (type === "tool/call" && String(data.name || data.toolName || "") === WAIT_QUESTION_TOOL) {
						waitState.pending = {
							kind: "question",
							id: eventCallId(event) || "q" + now,
							ts: now,
							session: sid
						};
						return;
					}
					if (type === "tool/result") {
						if (waitState.pending && waitState.pending.kind === "question") {
							const cid = eventCallId(event);
							if (!cid || cid === waitState.pending.id) waitState.pending = null;
						}
						return;
					}
					if (type === "approval/asked") {
						waitState.pending = {
							kind: "approval",
							id: String(data.id || "a" + now),
							ts: now,
							session: sid
						};
						return;
					}
					if (type.indexOf("approval/") === 0) {
						if (waitState.pending && waitState.pending.kind === "approval") {
							const id2 = String(data.id || "");
							if (!id2 || id2 === waitState.pending.id) waitState.pending = null;
						}
						return;
					}
					if (type === "turn/end" || type === "turn/start") waitState.pending = null;
				} catch (err) {}
			}
			let subagentMuteCache = {
				at: 0,
				val: true
			};
			function subagentMuteOn() {
				try {
					const now = Date.now();
					if (now - subagentMuteCache.at < 2e3) return subagentMuteCache.val;
					const s = readUsageSettings() || {};
					subagentMuteCache = {
						at: now,
						val: (s && typeof s.subagent === "object" && s.subagent ? s.subagent : {}).mute !== false
					};
				} catch (err) {
					subagentMuteCache = {
						at: Date.now(),
						val: true
					};
				}
				return subagentMuteCache.val;
			}
			const subagentSessions = /* @__PURE__ */ new Set();
			const SUBAGENT_ID_MAX = 500;
			function rememberSubagentSession(info) {
				try {
					const id = info && info.id ? String(info.id) : "";
					if (!id || subagentSessions.has(id)) return;
					if (subagentSessions.size >= SUBAGENT_ID_MAX) {
						const keep = Array.from(subagentSessions).slice(-Math.floor(SUBAGENT_ID_MAX / 2));
						subagentSessions.clear();
						for (const k of keep) subagentSessions.add(k);
					}
					subagentSessions.add(id);
				} catch (err) {}
			}
			try {
				disposers.push(ctx.on("subagent/start", (info) => rememberSubagentSession(info)));
			} catch (err) {}
			try {
				disposers.push(ctx.on("subagent/end", (info) => rememberSubagentSession(info)));
			} catch (err) {}
			disposers.push(ctx.on("session/event", (session, event) => {
				const sid = session && session.id ? session.id : "default";
				handleSessionEvent(sid, event);
				notePendingEvent(sid, event, session);
			}));
			disposers.push(ctx.on("session/disposed", (session) => {
				if (session && session.id) turnAggs.delete(session.id);
			}));
			function loadGif() {
				if (gifBytes) return gifBytes;
				for (const p of RUA_GIF_CANDIDATES) try {
					const bytes = fs.readFileSync(p);
					if (bytes && bytes.length > 0) {
						gifBytes = bytes;
						return bytes;
					}
				} catch (err) {}
				throw new Error("rua gif not found");
			}
			function loadImage() {
				if (imageBytes) return imageBytes;
				for (const p of IMAGE_CANDIDATES) try {
					const bytes = fs.readFileSync(p);
					if (bytes && bytes.length > 0) {
						imageBytes = bytes;
						return bytes;
					}
				} catch (err) {}
				throw new Error("whale image not found");
			}
			function pickBalanceInfo(infos) {
				if (!Array.isArray(infos) || infos.length === 0) return null;
				const num = (x) => x && x.total_balance !== void 0 ? Number(x.total_balance) : NaN;
				return infos.find((x) => x && x.currency === "CNY" && num(x) > 0) || infos.find((x) => num(x) > 0) || infos.find((x) => x && x.currency === "CNY") || infos[0];
			}
			let accountDiag = "";
			async function fetchAccountBalance() {
				let account = null;
				accountDiag = "";
				try {
					account = typeof ctx.get === "function" ? ctx.get("deepseekAccount") : null;
				} catch (err) {
					account = null;
				}
				if (!account || typeof account.getBalance !== "function") {
					accountDiag = "当前 DSH 没有账号服务";
					return null;
				}
				let accountId = null;
				try {
					const state = typeof account.getState === "function" ? account.getState() : null;
					accountId = state && (state.userId || state.profile && state.profile.userId) || null;
				} catch (err) {
					accountId = null;
				}
				let result;
				try {
					result = await account.getBalance({
						version: String(process.env.DSH_CLIENT_VERSION || process.env.DSH_VERSION || "") || "unknown",
						locale: String(process.env.DSH_LOCALE || "") || "zh_CN",
						timezoneOffsetSeconds: -(/* @__PURE__ */ new Date()).getTimezoneOffset() * 60
					});
				} catch (err) {
					accountDiag = "账号余额接口调用失败: " + String(err && err.message || err).slice(0, 120);
					return null;
				}
				if (!result) {
					accountDiag = "未登录 DeepSeek 账号（没有账号凭据）";
					return null;
				}
				if (result.status !== "ready") {
					accountDiag = "账号余额接口未就绪（" + String(result.status || "unknown") + "）";
					return null;
				}
				const accNum = (v) => {
					const n = Number(v);
					return Number.isFinite(n) ? n : null;
				};
				const normRaw = Array.isArray(result.value) ? result.value : [];
				const bonusRaw = Array.isArray(result.bonusWallets) ? result.bonusWallets : [];
				const usable = (list) => list.filter((w) => w && accNum(w.balance) !== null);
				const normWallets = usable(normRaw);
				const bonusWallets = usable(bonusRaw);
				const allWallets = normWallets.concat(bonusWallets);
				if (allWallets.length === 0) {
					accountDiag = normRaw.length || bonusRaw.length ? "钱包字段不可用" : "账号没有余额钱包";
					return null;
				}
				const curOf = (w) => String(w && w.currency || "CNY").toUpperCase();
				const nonzero = allWallets.filter((w) => Number(w.balance) > 0);
				const currency = curOf(nonzero.find((w) => curOf(w) === "CNY") || nonzero[0] || allWallets.find((w) => curOf(w) === "CNY") || allWallets[0]);
				const sumOf = (list) => list.filter((w) => w && curOf(w) === currency && accNum(w.balance) !== null).reduce((s, w) => s + Number(w.balance), 0);
				const recharge = sumOf(normWallets);
				const bonus = sumOf(bonusWallets);
				accountDiag = "";
				return {
					ok: true,
					totalBalance: Number((recharge + bonus).toFixed(6)),
					rechargeBalance: Number(recharge.toFixed(6)),
					bonusBalance: Number(bonus.toFixed(6)),
					currency,
					balanceSource: "account",
					accountTag: createHash("sha256").update("dsh-account:" + (accountId === null ? "default" : String(accountId))).digest("hex").slice(0, 24),
					updatedAt: (/* @__PURE__ */ new Date()).toISOString()
				};
			}
			async function accountFallback(keyErr) {
				let acc = null;
				try {
					acc = await Promise.race([fetchAccountBalance(), new Promise((r) => setTimeout(() => {
						accountDiag = "账号余额请求超时";
						r(null);
					}, ACCOUNT_FALLBACK_MS))]);
				} catch (err) {
					acc = null;
					accountDiag = accountDiag || "账号余额异常: " + String(err && err.message || err).slice(0, 120);
				}
				if (acc) return acc;
				const keyPart = keyErr ? "API key 路：" + String(keyErr.error || keyErr.code || "失败").slice(0, 160) : "未配置 DEEPSEEK_API_KEY";
				return {
					ok: false,
					code: keyErr ? "BOTH_FAILED" : "NO_KEY",
					error: keyPart + "；账号登录路：" + (accountDiag || "拿不到余额")
				};
			}
			async function fetchBalance() {
				let cred = null;
				for (let attempt = 0; attempt < 2; attempt++) try {
					cred = await ctx.credentials.resolve("DEEPSEEK_API_KEY");
					break;
				} catch (err) {
					if (attempt === 0) {
						await new Promise((r) => setTimeout(r, 700));
						continue;
					}
					return await accountFallback({
						code: "NO_KEY",
						error: "凭据读取失败: " + String(err && err.message || err).slice(0, 160)
					});
				}
				if (!cred) return await accountFallback(null);
				const apiFail = await fetchApiKeyBalance(cred);
				if (apiFail.ok) return apiFail;
				return await accountFallback(apiFail);
			}
			async function fetchApiKeyBalance(cred) {
				let lastErr = null;
				for (let attempt = 0; attempt < 2; attempt++) {
					let res;
					try {
						res = await fetch(BALANCE_URL, {
							headers: { Authorization: "Bearer " + cred.value },
							signal: AbortSignal.timeout(8e3)
						});
					} catch (err) {
						lastErr = err;
						if (attempt === 0) await new Promise((r) => setTimeout(r, 500));
						continue;
					}
					if (!res.ok) {
						lastErr = /* @__PURE__ */ new Error("HTTP " + res.status);
						if (res.status < 500) break;
						if (attempt === 0) await new Promise((r) => setTimeout(r, 500));
						continue;
					}
					let data;
					try {
						data = await res.json();
					} catch (err) {
						return {
							ok: false,
							code: "PARSE",
							error: "余额接口返回不是合法 JSON"
						};
					}
					const info = pickBalanceInfo(data && data.balance_infos);
					if (!info || info.total_balance === void 0 || !Number.isFinite(Number(info.total_balance))) return {
						ok: false,
						code: "SHAPE",
						error: "余额接口返回结构异常"
					};
					const numOr = (x) => {
						const n = Number(x);
						return Number.isFinite(n) ? n : null;
					};
					return {
						ok: true,
						totalBalance: Number(info.total_balance),
						bonusBalance: numOr(info.granted_balance),
						rechargeBalance: numOr(info.topped_up_balance),
						accountTag: createHash("sha256").update(String(cred.value)).digest("hex").slice(0, 24),
						currency: String(info.currency || "CNY"),
						balanceSource: "apikey",
						updatedAt: (/* @__PURE__ */ new Date()).toISOString()
					};
				}
				return {
					ok: false,
					code: "HTTP",
					transient: !(lastErr && /^HTTP 4\d\d/.test(lastErr.message)),
					error: "余额接口请求失败: " + String(lastErr && lastErr.message || lastErr).slice(0, 200)
				};
			}
			function todayKey() {
				return beijingDay();
			}
			function ledgerIo(operation) {
				for (let attempt = 0;; attempt++) try {
					return operation();
				} catch (err) {
					if (attempt >= 5 || ![
						"EBUSY",
						"EPERM",
						"EACCES"
					].includes(err.code)) throw err;
					Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 * (attempt + 1));
				}
			}
			function freshUsageLedger() {
				return {
					date: todayKey(),
					lastBalance: null,
					todayUsage: 0,
					history: {}
				};
			}
			function ledgerBackupCorrupt(p, why) {
				try {
					const bak = p + ".corrupt-" + Date.now() + ".bak";
					ledgerIo(() => fs.renameSync(p, bak));
					console.error("[whale-ledger] 账本损坏（" + why + "）→ 已备份为 " + bak + "，并用默认结构重建（原文件未删除）");
				} catch (err) {
					console.error("[whale-ledger] 账本损坏（" + why + "）且备份失败：", err && err.code || err && err.message);
				}
			}
			function readUsageLedger() {
				for (const p of USAGE_FILE_CANDIDATES) {
					let raw = null;
					try {
						raw = ledgerIo(() => fs.readFileSync(p, "utf8"));
					} catch (err) {
						if (err.code === "ENOENT") continue;
						ledgerBackupCorrupt(p, err && err.code || "read-error");
						return freshUsageLedger();
					}
					try {
						const parsed = JSON.parse(raw);
						if (parsed && typeof parsed === "object" && typeof parsed.date === "string") return parsed;
						ledgerBackupCorrupt(p, "bad-structure");
						return freshUsageLedger();
					} catch (err) {
						ledgerBackupCorrupt(p, "bad-json");
						return freshUsageLedger();
					}
				}
				return freshUsageLedger();
			}
			function writeUsageLedger(led) {
				const body = JSON.stringify(led);
				for (const p of USAGE_FILE_CANDIDATES) {
					const temp = p + ".tmp-" + process.pid;
					try {
						if (fs.existsSync(p)) {
							const existing = JSON.parse(ledgerIo(() => fs.readFileSync(p, "utf8")));
							if (!existing.accounting || existing.accounting.version !== 1) try {
								ledgerIo(() => fs.copyFileSync(p, p + ".before-recharge-fix.bak", fs.constants.COPYFILE_EXCL));
							} catch (err) {
								if (err.code !== "EEXIST") throw err;
							}
						}
						ledgerIo(() => fs.writeFileSync(temp, body, "utf8"));
						ledgerIo(() => fs.renameSync(temp, p));
						return true;
					} catch (err) {
						try {
							if (fs.existsSync(temp)) fs.unlinkSync(temp);
						} catch (cleanupErr) {}
						if (err.code !== "ENOENT") console.error("[whale-ledger] 账本保存失败:", err.code || err.message);
					}
				}
				return false;
			}
			function usageArchivePath() {
				for (const p of USAGE_FILE_CANDIDATES) try {
					fs.accessSync(path.dirname(p), fs.constants.W_OK);
					return path.join(path.dirname(p), ".dshw-usage-archive.json");
				} catch (err) {}
				return path.join(DSH_HOME, ".dshw-usage-archive.json");
			}
			function readUsageArchive() {
				try {
					const j = JSON.parse(fs.readFileSync(usageArchivePath(), "utf8"));
					if (j && typeof j === "object") return j;
				} catch (err) {}
				return {
					version: 1,
					events: [],
					history: {}
				};
			}
			function pruneLedgerUsage(led) {
				try {
					const ev = Array.isArray(led.events) ? led.events : [];
					const hist = led.history && typeof led.history === "object" ? led.history : {};
					const dateCut90 = dayAdd(todayKey(), -90);
					const dateCut365 = dayAdd(todayKey(), -365);
					const keepEv = [];
					const dropEv = [];
					for (const e of ev) {
						const day = String(e && e.day || "");
						if (day && day < dateCut90) dropEv.push(e);
						else keepEv.push(e);
					}
					if (keepEv.length > 2e4) {
						const extra = keepEv.length - 2e4;
						for (const e of keepEv.splice(0, extra)) dropEv.push(e);
					}
					const dropHist = {};
					let histDropped = 0;
					for (const day of Object.keys(hist)) if (String(day) < dateCut365) {
						dropHist[day] = hist[day];
						delete hist[day];
						histDropped++;
					}
					if (!dropEv.length && !histDropped) return false;
					const ar = readUsageArchive();
					ar.events = Array.isArray(ar.events) ? ar.events : [];
					for (const e of dropEv) ar.events.push(e);
					if (ar.events.length > 2e5) ar.events.splice(0, ar.events.length - 2e5);
					ar.history = Object.assign({}, ar.history || {}, dropHist);
					ar.updatedAt = (/* @__PURE__ */ new Date()).toISOString();
					ar.note = "小鲸鱼记账归档：events 超 90 天或超 2 万条、history 超 365 天的部分";
					try {
						fs.writeFileSync(usageArchivePath(), JSON.stringify(ar), "utf8");
					} catch (err) {
						return false;
					}
					led.events = keepEv;
					led.history = hist;
					return true;
				} catch (err) {
					return false;
				}
			}
			function dayKeyFromTs(ts) {
				return beijingDay(Number(ts));
			}
			function dayAdd(baseDayStr, delta) {
				return dayOffset(baseDayStr, delta);
			}
			function appendUsageEvent(ev) {
				const led = readUsageLedger();
				led.events = Array.isArray(led.events) ? led.events : [];
				led.events.push({
					ts: Number(ev.ts) || Date.now(),
					day: dayKeyFromTs(Number(ev.ts) || Date.now()),
					model: String(ev.model || "未知"),
					cost: preciseMoney(Number(ev.cost) || 0),
					tokens: Math.round(Number(ev.tokens) || 0)
				});
				pruneLedgerUsage(led);
				writeUsageLedger(led);
			}
			function usageRecordsPayload() {
				const led = readUsageLedger();
				const events = Array.isArray(led.events) ? led.events : [];
				const today = todayKey();
				function modelsFor(day) {
					const map = /* @__PURE__ */ new Map();
					for (const e of events) {
						if (e.day !== day) continue;
						const name = String(e.model || "未知");
						map.set(name, addMoney(map.get(name) || 0, Number(e.cost) || 0));
					}
					return Array.from(map, ([model, cost]) => ({
						model,
						cost,
						source: "events",
						currency: "CNY"
					})).sort((a, b) => b.cost - a.cost);
				}
				function forDay(date) {
					const summary = daySummary(led, date);
					const models = modelsFor(date);
					return {
						...summary,
						date,
						total: summary.amount,
						models,
						modelTotal: sumMoney(models.map((m) => m.cost)),
						modelCurrency: "CNY"
					};
				}
				const todayData = forDay(today);
				const days7 = Array.from({ length: 7 }, (_, i) => forDay(dayAdd(today, -i)));
				const total7ByCurrency = {};
				for (const d of days7) total7ByCurrency[d.currency] = addMoney(total7ByCurrency[d.currency] || 0, d.total);
				const days = new Set([
					today,
					...Object.keys(led.history || {}),
					...accountingDays(led)
				]);
				for (const e of events) if (/^\d{4}-\d{2}-\d{2}$/.test(e.day)) days.add(e.day);
				return {
					ok: true,
					version: "0.4.2",
					versionLabel: VERSION_LABEL,
					today: todayData,
					days7,
					total7: total7ByCurrency[todayData.currency] || 0,
					total7Currency: todayData.currency,
					total7ByCurrency,
					all: {
						days: Array.from(days).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort().reverse().map(forDay),
						events: events.slice().sort((a, b) => b.ts - a.ts).slice(0, 500)
					},
					settings: readUsageSettings()
				};
			}
			function waitDefaultLines(kind) {
				return [{
					type: "session",
					size: 10,
					bold: true,
					tpl: "[ {session} ]",
					len: 5,
					rgb: "champagne",
					color: ""
				}, {
					type: "text",
					text: kind === "approval" ? "正在等待老大授权" : "正在等待老大回答",
					size: 7,
					bold: true,
					bgRgb: "",
					bg: "",
					rgb: "indigo",
					color: ""
				}];
			}
			function soundEventsDefaults() {
				return {
					press: { vol: 1 },
					turnCost: {
						vol: 1,
						volSet: false,
						bubbleOn: true
					},
					question: {
						on: true,
						soundOn: false,
						sel: "frag:ask_a",
						vol: 1,
						autoClose: true,
						ttlSec: 180,
						bubbleOn: true,
						lines: waitDefaultLines("question")
					},
					approval: {
						on: true,
						soundOn: false,
						sel: "frag:approve_a",
						vol: 1,
						autoClose: true,
						ttlSec: 180,
						bubbleOn: true,
						lines: waitDefaultLines("approval")
					}
				};
			}
			function usageSettingsDefaults() {
				return {
					taskEnd: {
						on: true,
						sel: "frag:cost_a"
					},
					subagent: { mute: true },
					wait: { charClose: false },
					events: soundEventsDefaults(),
					alert: {
						on: true,
						below: 5,
						msg: "余额预警:当前余额已低于设定值 {below}",
						lines: [
							{
								type: "text",
								text: "老大~你的DS余额",
								size: 5,
								bold: true
							},
							{
								type: "text",
								text: "已经不足",
								size: 5,
								bold: true,
								row: 2
							},
							{
								type: "text",
								text: "¥{below}",
								size: 5,
								bold: true,
								rgb: "rouge",
								color: "",
								bgRgb: "",
								bg: "",
								row: 2
							},
							{
								type: "text",
								text: "啦~",
								size: 5,
								bold: true,
								row: 2
							},
							{
								type: "image",
								imgId: "bimg_money1",
								size: 6,
								imgScale: .4
							},
							{
								type: "link",
								text: ">> 喂 点 米 <<",
								url: "https://platform.deepseek.com/top_up",
								size: 1,
								color: "#ffffff",
								rgb: "",
								bgRgb: "indigo",
								bg: "",
								bold: true,
								ul: false
							}
						],
						autoClose: false,
						ttlSec: 6
					},
					budget: {
						on: true,
						amount: 10,
						msg: "今日已用已达预算 ¥{amount}",
						lines: [
							{
								type: "text",
								text: "老大，今天花销已经超过",
								size: 6,
								bold: true,
								row: 1
							},
							{
								type: "text",
								text: "¥{amount}",
								size: 7,
								bold: true,
								row: 1,
								rgb: "rouge",
								color: "",
								italic: false,
								bgRgb: "",
								bg: ""
							},
							{
								type: "text",
								text: "啦，再花要变成穷光蛋啦...",
								size: 6,
								bold: true,
								row: 1
							}
						],
						autoClose: false,
						ttlSec: 6
					},
					turnCost: { lines: [
						{
							type: "text",
							text: "上一轮对话消耗:",
							size: 8,
							bold: true
						},
						{
							type: "text",
							text: "¥ {cost}",
							size: 24,
							bold: true,
							color: "#e0433f"
						},
						{
							type: "today",
							size: 2,
							tpl: "今日已用 {expense_ds}",
							bold: false,
							rgb: "",
							color: "#ffffff",
							bgRgb: "indigo",
							bg: ""
						}
					] }
				};
			}
			function readUsageSettings() {
				const led = readUsageLedger();
				const d = usageSettingsDefaults();
				const s = led && led.settings && typeof led.settings === "object" ? led.settings : {};
				if (s.taskEnd && typeof s.taskEnd === "object") d.taskEnd = Object.assign({}, d.taskEnd, s.taskEnd);
				if (s.alert && typeof s.alert === "object") d.alert = Object.assign({}, d.alert, s.alert);
				if (s.budget && typeof s.budget === "object") d.budget = Object.assign({}, d.budget, s.budget);
				if (s.turnCost && typeof s.turnCost === "object") d.turnCost = Object.assign({}, d.turnCost, s.turnCost);
				if (s.wait && typeof s.wait === "object") d.wait = Object.assign({}, d.wait, { charClose: !!s.wait.charClose });
				if (s.subagent && typeof s.subagent === "object") d.subagent = Object.assign({}, d.subagent, { mute: s.subagent.mute !== false });
				if (s.events && typeof s.events === "object") {
					for (const k of Object.keys(d.events)) if (s.events[k] && typeof s.events[k] === "object") d.events[k] = Object.assign({}, d.events[k], s.events[k]);
					if (d.events.turnCost) {
						delete d.events.turnCost.autoClose;
						delete d.events.turnCost.ttlSec;
					}
				}
				const byModel = s.models && typeof s.models === "object" ? s.models : {};
				const qDef = () => ({
					on: false,
					mode: "auto",
					total: 0,
					unit: "tokens",
					used: 0,
					reset: "none",
					baseAt: 0
				});
				d.models = { [API_BUILTIN_ID]: {
					alert: d.alert,
					budget: d.budget,
					quota: Object.assign(qDef(), byModel[API_BUILTIN_ID] && byModel[API_BUILTIN_ID].quota || {})
				} };
				for (const m of readApiRegistry().models) {
					if (!m || !m.id || m.id === API_BUILTIN_ID) continue;
					const st = byModel[m.id] && typeof byModel[m.id] === "object" ? byModel[m.id] : {};
					d.models[m.id] = {
						alert: Object.assign({}, usageSettingsDefaults().alert, st.alert || {}),
						budget: Object.assign({}, usageSettingsDefaults().budget, st.budget || {}),
						quota: Object.assign(qDef(), st.quota || {})
					};
				}
				return d;
			}
			function writeUsageSettings(patch) {
				const led = readUsageLedger();
				led.settings = led.settings && typeof led.settings === "object" ? led.settings : {};
				const p = patch || {};
				if (p.taskEnd && typeof p.taskEnd === "object") led.settings.taskEnd = Object.assign({}, led.settings.taskEnd || {}, p.taskEnd);
				if (p.alert && typeof p.alert === "object") led.settings.alert = Object.assign({}, led.settings.alert || {}, p.alert);
				if (p.budget && typeof p.budget === "object") led.settings.budget = Object.assign({}, led.settings.budget || {}, p.budget);
				if (p.turnCost && typeof p.turnCost === "object") led.settings.turnCost = Object.assign({}, led.settings.turnCost || {}, p.turnCost);
				if (p.wait && typeof p.wait === "object") led.settings.wait = Object.assign({}, led.settings.wait || {}, p.wait);
				if (p.subagent && typeof p.subagent === "object") led.settings.subagent = Object.assign({}, led.settings.subagent || {}, { mute: p.subagent.mute !== false });
				if (p.events && typeof p.events === "object") {
					led.settings.events = led.settings.events && typeof led.settings.events === "object" ? led.settings.events : {};
					for (const k of Object.keys(p.events)) {
						if (!p.events[k] || typeof p.events[k] !== "object") continue;
						led.settings.events[k] = Object.assign({}, led.settings.events[k] || {}, p.events[k]);
					}
					const tcEv = led.settings.events.turnCost;
					if (tcEv && typeof tcEv === "object") {
						delete tcEv.autoClose;
						delete tcEv.ttlSec;
					}
				}
				if (p.resetEvents === true) {
					led.settings.events = soundEventsDefaults();
					led.settings.wait = { charClose: false };
					led.settings.taskEnd = {
						on: true,
						sel: "frag:cost_a"
					};
				}
				if (p.modelSettings && p.modelSettings.id) {
					const mid = String(p.modelSettings.id);
					led.settings.models = led.settings.models && typeof led.settings.models === "object" ? led.settings.models : {};
					const cur = led.settings.models[mid] && typeof led.settings.models[mid] === "object" ? led.settings.models[mid] : {};
					if (p.modelSettings.alert && typeof p.modelSettings.alert === "object") cur.alert = Object.assign({}, cur.alert || {}, p.modelSettings.alert);
					if (p.modelSettings.budget && typeof p.modelSettings.budget === "object") cur.budget = Object.assign({}, cur.budget || {}, p.modelSettings.budget);
					if (p.modelSettings.quota && typeof p.modelSettings.quota === "object") {
						const q = Object.assign({}, p.modelSettings.quota);
						const wantReset = !!q.resetBase;
						delete q.resetBase;
						if (wantReset) {
							const u = apiUsageRaw(mid);
							q.baseAt = Number(u && u.tokensTotal) || 0;
						}
						cur.quota = Object.assign({}, cur.quota || {}, q);
					}
					led.settings.models[mid] = cur;
					if (mid === API_BUILTIN_ID) {
						if (cur.alert) led.settings.alert = cur.alert;
						if (cur.budget) led.settings.budget = cur.budget;
					}
				}
				if (!writeUsageLedger(led)) return {
					ok: false,
					error: "保存失败"
				};
				return {
					ok: true,
					settings: readUsageSettings()
				};
			}
			function codexHome() {
				const env = String(process.env.CODEX_HOME || "").trim();
				for (const c of [env, path.join(os.homedir(), ".codex")]) try {
					if (c && fs.existsSync(c)) return c;
				} catch (err) {}
				return "";
			}
			function readCodexCache() {
				try {
					const j = JSON.parse(fs.readFileSync(path.join(DSH_HOME, ".dshw-codex.json"), "utf8"));
					if (j && j.files && typeof j.files === "object") return j;
				} catch (err) {}
				return {
					version: 1,
					files: {}
				};
			}
			function writeCodexCache(c) {
				try {
					fs.writeFileSync(path.join(DSH_HOME, ".dshw-codex.json"), JSON.stringify(c), "utf8");
					return true;
				} catch (err) {
					return false;
				}
			}
			function listCodexSessionFiles(root) {
				const out = [];
				const walk = (dir, depth) => {
					if (depth > 6) return;
					let ents = [];
					try {
						ents = fs.readdirSync(dir, { withFileTypes: true });
					} catch (err) {
						return;
					}
					for (const e of ents) {
						const p = path.join(dir, e.name);
						if (e.isDirectory()) walk(p, depth + 1);
						else if (/^rollout-.*\.jsonl$/i.test(e.name)) out.push(p);
					}
				};
				walk(path.join(root, "sessions"), 0);
				walk(path.join(root, "archived_sessions"), 0);
				return out;
			}
			function parseCodexFileText(text) {
				const days = {};
				let model = "codex";
				let prevTotal = null;
				let lastRl = null, rlTs = 0;
				if (typeof text !== "string" || !text) return {
					days,
					rl: null,
					rlTs: 0
				};
				const bump = (day, mk, v) => {
					days[day] = days[day] || {};
					const cur = days[day][mk] || {
						in: 0,
						cached: 0,
						cwrite: 0,
						out: 0,
						reason: 0,
						total: 0,
						turns: 0
					};
					cur.in += v.in;
					cur.cached += v.cached;
					cur.cwrite += v.cwrite;
					cur.out += v.out;
					cur.reason += v.reason;
					cur.total += v.total;
					cur.turns += v.turns;
					days[day][mk] = cur;
				};
				for (const line of text.split("\n")) {
					if (!line || line.charCodeAt(0) !== 123) continue;
					let o = null;
					try {
						o = JSON.parse(line);
					} catch (err) {
						continue;
					}
					const p = o && o.payload;
					if (!p) continue;
					if (o.type === "turn_context") {
						if (p.model) model = String(p.model);
						continue;
					}
					if (o.type !== "event_msg" || p.type !== "token_count") continue;
					const info = p.info;
					if (!info || typeof info !== "object") continue;
					const last = info.last_token_usage || null;
					const tot = info.total_token_usage || null;
					const ts = Date.parse(String(o.timestamp || "")) || 0;
					if (!ts) continue;
					const day = dayKeyFromTs(ts);
					let delta = null;
					const totAll = tot ? Number(tot.total_tokens) || 0 : 0;
					if (totAll > 0) {
						if (prevTotal === null || totAll < prevTotal) delta = totAll;
						else delta = totAll - prevTotal;
						prevTotal = totAll;
					}
					if (delta === null || delta <= 0) {
						if (!last) continue;
						delta = Number(last.total_tokens) || 0;
					}
					if (delta <= 0) continue;
					const lTotal = last ? Number(last.total_tokens) || 0 : 0;
					const k = lTotal > 0 && last ? delta / lTotal : 0;
					const v = last && k > 0 ? {
						in: Math.round((Number(last.input_tokens) || 0) * k),
						cached: Math.round((Number(last.cached_input_tokens) || 0) * k),
						cwrite: Math.round((Number(last.cache_write_input_tokens) || 0) * k),
						out: Math.round((Number(last.output_tokens) || 0) * k),
						reason: Math.round((Number(last.reasoning_output_tokens) || 0) * k)
					} : {
						in: 0,
						cached: 0,
						cwrite: 0,
						out: 0,
						reason: 0
					};
					bump(day, model, {
						in: v.in,
						cached: v.cached,
						cwrite: v.cwrite,
						out: v.out,
						reason: v.reason,
						total: delta,
						turns: 1
					});
					const rl = p.rate_limits;
					if (rl && typeof rl === "object" && (rl.primary || rl.secondary || rl.plan_type || rl.credits)) {
						if (ts >= rlTs) {
							lastRl = rl;
							rlTs = ts;
						}
					}
				}
				return {
					days,
					rl: lastRl,
					rlTs
				};
			}
			function normalizeCodexWindow(w) {
				if (!w || typeof w !== "object") return null;
				const pick = (keys) => {
					for (const k of keys) {
						const raw = w[k];
						if (raw === null || raw === void 0 || raw === "") continue;
						const n = Number(raw);
						if (isFinite(n)) return n;
					}
					return null;
				};
				let usedPct = pick([
					"used_percent",
					"usedPercent",
					"percent",
					"used_pct",
					"usage_percent",
					"usagePercent"
				]);
				const remainPct = pick([
					"remaining_percent",
					"remainingPercent",
					"left_percent",
					"remaining_pct"
				]);
				if (usedPct === null && remainPct !== null) usedPct = Math.max(0, 100 - remainPct);
				let resetAt = null;
				const secs = pick([
					"resets_in_seconds",
					"resetsInSeconds",
					"reset_after_seconds",
					"reset_in_seconds",
					"seconds_until_reset"
				]);
				if (secs !== null && secs >= 0) resetAt = Date.now() + secs * 1e3;
				else {
					const abs = w.resets_at || w.reset_at || w.reset_time || w.next_reset || w.resetAt || w.nextResetTime;
					if (typeof abs === "number" && isFinite(abs)) resetAt = abs < 0xe8d4a51000 ? abs * 1e3 : abs;
					else if (typeof abs === "string" && abs) {
						const t = Date.parse(abs);
						if (isFinite(t)) resetAt = t;
					}
				}
				const windowMinutes = pick([
					"window_minutes",
					"windowMinutes",
					"window",
					"period_minutes"
				]);
				const label = String(w.limit_name || w.name || w.label || w.window_name || "");
				if (usedPct === null && resetAt === null) return null;
				return {
					usedPct,
					resetAt,
					windowMinutes,
					label
				};
			}
			function normalizeCodexRateLimits(rl) {
				if (!rl || typeof rl !== "object") return null;
				const primary = normalizeCodexWindow(rl.primary);
				const secondary = normalizeCodexWindow(rl.secondary);
				if (!primary && !secondary) return null;
				return {
					primary,
					secondary,
					planType: rl.plan_type ? String(rl.plan_type) : "",
					limitName: rl.limit_name ? String(rl.limit_name) : rl.limit_id ? String(rl.limit_id) : "",
					reached: rl.rate_limit_reached_type ? String(rl.rate_limit_reached_type) : ""
				};
			}
			const CODEX_MAX_FILE_BYTES = 32 * 1024 * 1024;
			const CODEX_BUDGET_FILES = 400;
			const CODEX_BUDGET_BYTES = 96 * 1024 * 1024;
			const CODEX_SNAP_TTL = 60 * 1e3;
			const yieldLoop = () => new Promise((r) => setImmediate(r));
			async function codexScan() {
				const home = codexHome();
				if (!home) return {
					ok: false,
					error: "未找到 Codex 目录（$CODEX_HOME 或 ~/.codex）"
				};
				const cache = readCodexCache();
				const files = listCodexSessionFiles(home);
				const keep = {};
				let changed = 0, skipped = 0, skippedBytes = 0, deferred = 0, readBytes = 0, parsedCount = 0;
				for (const f of files) {
					let st = null;
					try {
						st = await fs.promises.stat(f);
					} catch (err) {
						continue;
					}
					const prev = cache.files[f];
					if (prev && prev.size === st.size && prev.mtimeMs === st.mtimeMs && prev.days) {
						keep[f] = prev;
						if (prev.skip === "too-big") {
							skipped++;
							skippedBytes += Number(st.size) || 0;
						}
						continue;
					}
					if (st.size > CODEX_MAX_FILE_BYTES) {
						keep[f] = {
							size: st.size,
							mtimeMs: st.mtimeMs,
							days: {},
							rl: null,
							rlTs: 0,
							skip: "too-big"
						};
						skipped++;
						skippedBytes += st.size;
						changed++;
						continue;
					}
					if (readBytes + st.size > CODEX_BUDGET_BYTES || parsedCount >= CODEX_BUDGET_FILES) {
						deferred++;
						continue;
					}
					let text = "";
					try {
						text = await fs.promises.readFile(f, "utf8");
					} catch (err) {
						text = "";
					}
					readBytes += st.size;
					const parsed = parseCodexFileText(text);
					keep[f] = {
						size: st.size,
						mtimeMs: st.mtimeMs,
						days: parsed.days,
						rl: parsed.rl || null,
						rlTs: parsed.rlTs || 0
					};
					changed++;
					parsedCount++;
					await yieldLoop();
				}
				if (changed > 0 || Object.keys(cache.files).length !== Object.keys(keep).length) writeCodexCache({
					version: 1,
					files: keep,
					builtAt: Date.now()
				});
				const today = dayKeyFromTs(Date.now());
				const month = today.slice(0, 7);
				const byDay = {};
				const byModel = {};
				let totalTokens = 0, todayTokens = 0, monthTokens = 0, outTokens = 0, reasonTokens = 0, cachedTokens = 0;
				let bestRl = null, bestRlTs = -1;
				for (const f of Object.keys(keep)) {
					if (keep[f].rl && (keep[f].rlTs || 0) >= bestRlTs) {
						bestRl = keep[f].rl;
						bestRlTs = keep[f].rlTs || 0;
					}
					const days = keep[f].days || {};
					for (const d of Object.keys(days)) {
						const day0 = byDay[d] || (byDay[d] = {
							tokens: 0,
							turns: 0,
							models: {}
						});
						for (const m of Object.keys(days[d])) {
							const v = days[d][m] || {};
							day0.tokens += Number(v.total) || 0;
							day0.turns += Number(v.turns) || 0;
							day0.models[m] = (day0.models[m] || 0) + (Number(v.total) || 0);
							const bm = byModel[m] || (byModel[m] = {
								tokens: 0,
								out: 0,
								reason: 0,
								cached: 0,
								turns: 0
							});
							bm.tokens += Number(v.total) || 0;
							bm.out += Number(v.out) || 0;
							bm.reason += Number(v.reason) || 0;
							bm.cached += Number(v.cached) || 0;
							bm.turns += Number(v.turns) || 0;
							totalTokens += Number(v.total) || 0;
							outTokens += Number(v.out) || 0;
							reasonTokens += Number(v.reason) || 0;
							cachedTokens += Number(v.cached) || 0;
							if (d === today) todayTokens += Number(v.total) || 0;
							if (d.slice(0, 7) === month) monthTokens += Number(v.total) || 0;
						}
					}
				}
				const days7 = [];
				for (let i = 0; i < 7; i++) {
					const d = dayAdd(today, -i);
					days7.push({
						date: d,
						tokens: byDay[d] && byDay[d].tokens || 0,
						turns: byDay[d] && byDay[d].turns || 0
					});
				}
				return {
					ok: true,
					home,
					sessions: files.length,
					changed,
					skipped,
					skippedBytes,
					deferred,
					readBytes,
					maxFileBytes: CODEX_MAX_FILE_BYTES,
					todayTokens,
					monthTokens,
					totalTokens,
					outTokens,
					reasonTokens,
					cachedTokens,
					days7,
					byModel,
					rateLimits: bestRl,
					windows: normalizeCodexRateLimits(bestRl),
					rateLimitsTs: bestRlTs > 0 ? bestRlTs : 0
				};
			}
			let codexSnap = null;
			let codexSnapAt = 0;
			let codexScanP = null;
			let codexCatchupT = null;
			function codexInvalidate() {
				codexSnap = null;
				codexSnapAt = 0;
				codexStatsOnV = null;
				codexStatsOnAt = 0;
				try {
					codexRearmPrewarm(true);
				} catch (err) {}
			}
			let codexStatsOnV = null, codexStatsOnAt = 0;
			function hasCodexModel() {
				try {
					for (const m of readApiRegistry().models) {
						const tpl = apiTemplateOf(m && m.provider);
						if (tpl && tpl.kind === "codex") return true;
					}
				} catch (err) {}
				return false;
			}
			function codexStatsEnabledFresh() {
				try {
					if (!hasCodexModel()) return false;
					const cfg = readSizeConfig();
					return !cfg || cfg.codexStatsOn !== false;
				} catch (err) {
					return false;
				}
			}
			function codexStatsOn() {
				const now = Date.now();
				if (codexStatsOnV !== null && now - codexStatsOnAt < 2e3) return codexStatsOnV;
				const v = codexStatsEnabledFresh();
				codexStatsOnV = v;
				codexStatsOnAt = now;
				return v;
			}
			function codexDisabledReason() {
				try {
					return hasCodexModel() ? "Codex 统计已在设置里关闭" : "未添加 Codex 模型，本机统计默认关闭";
				} catch (err) {
					return "Codex 统计已关闭";
				}
			}
			function codexBackgroundRefresh(delayMs) {
				if (codexScanP) return codexScanP;
				if (!codexStatsOn()) {
					codexSnap = {
						ok: false,
						disabled: true,
						error: codexDisabledReason()
					};
					codexSnapAt = Date.now();
					return null;
				}
				if (delayMs > 0) {
					if (codexCatchupT) return null;
					codexCatchupT = setTimeout(() => {
						codexCatchupT = null;
						codexBackgroundRefresh(0);
					}, delayMs);
					try {
						if (codexCatchupT.unref) codexCatchupT.unref();
					} catch (err) {}
					return null;
				}
				codexScanP = codexScan().then((s) => {
					codexSnap = s;
					codexSnapAt = Date.now();
					if (s && s.ok && s.deferred > 0) codexBackgroundRefresh(5e3);
				}).catch((err) => {
					codexSnap = {
						ok: false,
						error: String(err && err.message || err)
					};
					codexSnapAt = Date.now();
				}).finally(() => {
					codexScanP = null;
				});
				return codexScanP;
			}
			function codexSummaryCached() {
				if (!codexSnap || Date.now() - codexSnapAt > CODEX_SNAP_TTL) codexBackgroundRefresh(0);
				return codexSnap;
			}
			async function codexSummaryEnsured(maxWaitMs) {
				const stale = !codexSnap || Date.now() - codexSnapAt > CODEX_SNAP_TTL;
				const p = codexScanP || (stale ? codexBackgroundRefresh(0) : null);
				if (!p) return codexSnap;
				try {
					await Promise.race([p, new Promise((r) => setTimeout(r, Math.max(200, maxWaitMs || 2500)))]);
				} catch (err) {}
				return codexSnap;
			}
			let codexPrewarmT = null, codexPrewarmI = null;
			function codexPrewarmArmed() {
				return codexPrewarmT !== null || codexPrewarmI !== null;
			}
			function codexDisarmPrewarm() {
				try {
					if (codexPrewarmT !== null) {
						clearTimeout(codexPrewarmT);
						codexPrewarmT = null;
					}
				} catch (err) {}
				try {
					if (codexPrewarmI !== null) {
						clearInterval(codexPrewarmI);
						codexPrewarmI = null;
					}
				} catch (err) {}
				try {
					if (codexCatchupT !== null) {
						clearTimeout(codexCatchupT);
						codexCatchupT = null;
					}
				} catch (err) {}
			}
			function codexRearmPrewarm(immediate) {
				if (!codexStatsEnabledFresh()) {
					codexDisarmPrewarm();
					return false;
				}
				if (codexPrewarmArmed()) return true;
				try {
					codexPrewarmT = setTimeout(function() {
						codexPrewarmT = null;
						try {
							codexBackgroundRefresh(0);
						} catch (err) {}
					}, immediate ? 0 : 1500);
					codexPrewarmI = setInterval(function() {
						try {
							codexBackgroundRefresh(0);
						} catch (err) {}
					}, 300 * 1e3);
					try {
						if (codexPrewarmT && codexPrewarmT.unref) codexPrewarmT.unref();
					} catch (err) {}
					try {
						if (codexPrewarmI && codexPrewarmI.unref) codexPrewarmI.unref();
					} catch (err) {}
				} catch (err) {}
				return true;
			}
			try {
				codexRearmPrewarm(false);
				disposers.push(function() {
					codexDisarmPrewarm();
				});
			} catch (err) {}
			function defaultApiRegistry() {
				return {
					version: 1,
					models: [],
					usage: {}
				};
			}
			function readApiRegistry() {
				for (const p of API_FILE_CANDIDATES) try {
					const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
					if (parsed && Array.isArray(parsed.models)) {
						if (!parsed.usage || typeof parsed.usage !== "object") parsed.usage = {};
						return parsed;
					}
				} catch (err) {}
				return defaultApiRegistry();
			}
			function writeApiRegistry(reg) {
				const body = JSON.stringify(reg, null, 2);
				let ok = false;
				for (const p of API_FILE_CANDIDATES) try {
					fs.writeFileSync(p, body, "utf8");
					ok = true;
					break;
				} catch (err) {}
				try {
					if (ok) codexRearmPrewarm(true);
				} catch (err) {}
				return ok;
			}
			function apiTemplateOf(provider) {
				return API_TEMPLATES[String(provider || "")] || null;
			}
			function apiBuiltinModel() {
				const t = API_TEMPLATES.deepseek;
				return {
					id: API_BUILTIN_ID,
					name: t.name,
					provider: "deepseek",
					currency: t.currency,
					keyRef: t.keyRef,
					builtin: true,
					matchIds: ["deepseek"]
				};
			}
			function apiAllModels() {
				const custom = readApiRegistry().models.filter((m) => m && m.id && m.id !== API_BUILTIN_ID);
				return [apiBuiltinModel()].concat(custom);
			}
			function apiModelById(id) {
				if (String(id || "") === API_BUILTIN_ID) return apiBuiltinModel();
				return readApiRegistry().models.find((m) => m && m.id === id) || null;
			}
			function pickJsonPath(obj, pathStr) {
				try {
					const parts = String(pathStr || "").replace(/\[(\d+)\]/g, ".$1").split(".").filter((x) => x.length > 0);
					let cur = obj;
					for (const p of parts) {
						if (cur === null || cur === void 0) return void 0;
						cur = cur[p];
					}
					return cur;
				} catch (err) {
					return;
				}
			}
			function apiNum(v, scale) {
				const n = Number(v);
				if (!isFinite(n)) return null;
				return n * (isFinite(Number(scale)) && Number(scale) > 0 ? Number(scale) : 1);
			}
			function mergeNonEmpty(base, over) {
				const out = Object.assign({}, base || {});
				const o = over && typeof over === "object" ? over : {};
				for (const k of Object.keys(o)) {
					const v = o[k];
					if (v === void 0 || v === null || v === "") continue;
					if (v && typeof v === "object" && !Array.isArray(v)) {
						out[k] = mergeNonEmpty(out[k], v);
						continue;
					}
					out[k] = v;
				}
				return out;
			}
			function stripEmptyDeep(o) {
				if (Array.isArray(o)) return o;
				if (!o || typeof o !== "object") return o;
				const out = {};
				for (const k of Object.keys(o)) {
					const v = stripEmptyDeep(o[k]);
					if (v === void 0 || v === null || v === "") continue;
					if (v && typeof v === "object" && !Array.isArray(v) && !Object.keys(v).length) continue;
					out[k] = v;
				}
				return out;
			}
			function assertSafeApiUrl(u) {
				let parsed;
				try {
					parsed = new URL(u);
				} catch {
					throw new Error("无效的接口地址");
				}
				if (parsed.protocol !== "http:" && parsed.protocol !== "https:") throw new Error("不支持的协议: " + parsed.protocol);
				const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
				if (host === "metadata.google.internal" || host === "metadata.goog" || host === "100.100.100.200") throw new Error("禁止访问云元数据地址");
				const m = host.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
				if (m) {
					const [a, b] = [Number(m[1]), Number(m[2])];
					if (a === 169 && b === 254) throw new Error("禁止访问 link-local 地址");
					if (a === 0) throw new Error("禁止访问该地址");
				}
				if (/^fe[89ab][0-9a-f]:/i.test(host)) throw new Error("禁止访问 link-local 地址");
				if (parsed.username || parsed.password) throw new Error("接口地址不允许携带用户名/密码");
			}
			function originOfUrl(u) {
				try {
					const p = new URL(String(u));
					if (p.protocol !== "http:" && p.protocol !== "https:") return "";
					return p.origin.toLowerCase();
				} catch (err) {
					return "";
				}
			}
			function templateOrigins(tpl) {
				const out = /* @__PURE__ */ new Set();
				const add = (u) => {
					const s = String(u == null ? "" : u);
					if (!s || s.indexOf("{base}") >= 0) return;
					const o = originOfUrl(s.replace("{key}", "placeholder"));
					if (o) out.add(o);
				};
				add(tpl && tpl.probeUrl);
				add(tpl && tpl.balance && tpl.balance.url);
				add(tpl && tpl.balance && tpl.balance.usage && tpl.balance.usage.url);
				add(tpl && tpl.quota && tpl.quota.url);
				return out;
			}
			function credentialMayGoTo(model, tpl, url) {
				const o = originOfUrl(url);
				if (!o) return false;
				if (templateOrigins(tpl).has(o)) return true;
				return !!(model && model.allowCustomHost === true);
			}
			function warnCredDestinationOnce(url) {
				try {
					const o = originOfUrl(url) || "(无效地址)";
					if (!warnCredDestinationOnce.seen) warnCredDestinationOnce.seen = /* @__PURE__ */ new Set();
					if (warnCredDestinationOnce.seen.has(o)) return;
					warnCredDestinationOnce.seen.add(o);
					console.warn("[whale-balance] 已拒绝把凭据发送到非内置端点：" + o + "（若这是你自建/自托管的网关，请在**本机**打开插件面板，对该模型勾选「允许把凭据发送到自定义地址」）");
				} catch (err) {}
			}
			async function keyForDestination(model, tpl, url) {
				let key = "";
				try {
					const cred = await ctx.credentials.resolve(model.keyRef || tpl.keyRef || "");
					key = cred && cred.value ? String(cred.value) : "";
				} catch (err) {
					key = "";
				}
				if (!key) return {
					key: "",
					code: "NO_KEY",
					error: "未配置 " + (model.keyRef || tpl.keyRef || "API key")
				};
				if (!credentialMayGoTo(model, tpl, url)) {
					warnCredDestinationOnce(url);
					return {
						key: "",
						code: "DEST_NOT_ALLOWED",
						error: "该地址不是 " + String(tpl && tpl.name || model.provider || "该厂商") + " 的内置端点，已拒绝把凭据发出去。若这是你自建/自托管的网关，请**在本机**打开插件面板，对该模型勾选「允许把凭据发送到自定义地址」后重试。"
					};
				}
				return {
					key,
					code: "",
					error: ""
				};
			}
			function bodyWithPlaceholders(body, key, base, params) {
				let s = String(body == null ? "" : body);
				s = s.split("{key}").join(String(key == null ? "" : key));
				s = s.split("{base}").join(String(base == null ? "" : base));
				if (params && typeof params === "object") for (const k of Object.keys(params)) {
					const v = params[k];
					if (v === void 0 || v === null || typeof v === "object") continue;
					s = s.split("{" + k + "}").join(String(v));
				}
				return s;
			}
			function httpMethodOf(cfg) {
				const m = String(cfg && cfg.method || "GET").trim().toUpperCase();
				return /^[A-Z]{3,7}$/.test(m) ? m : "GET";
			}
			const HEADER_NAME_RE = /^[!#$%&'*+\-.^_`|~0-9A-Za-z]+$/;
			const HEADER_DENY = new Set([
				"host",
				"content-length",
				"connection",
				"transfer-encoding",
				"te",
				"upgrade",
				"cookie",
				"proxy-authorization",
				"proxy-connection",
				"keep-alive"
			]);
			const HEADER_MAX_COUNT = 10;
			const HEADER_NAME_MAX = 64;
			const HEADER_VALUE_MAX = 1e3;
			const HEADER_RAW_MAX = 2e3;
			const headerWarned = /* @__PURE__ */ new Set();
			function headerWarnOnce(name) {
				const k = String(name);
				if (headerWarned.has(k)) return;
				headerWarned.add(k);
				try {
					console.warn("[dsh-whale] 已忽略请求头「" + k + "」（安全策略：非法头名或禁止的头）");
				} catch (err) {}
			}
			function headersFromAuth(auth, key) {
				const out = {};
				let raw = String(auth == null ? "Bearer {key}" : auth);
				if (raw.length > HEADER_RAW_MAX) raw = raw.slice(0, HEADER_RAW_MAX);
				let count = 0;
				for (const seg of raw.split(";")) {
					const s = seg.trim();
					if (!s) continue;
					const i = s.indexOf(":");
					if (i === 0) continue;
					const name = (i > 0 ? s.slice(0, i) : "Authorization").trim();
					let value = (i > 0 ? s.slice(i + 1) : s).trim();
					if (!name || !value) continue;
					if (name.length > HEADER_NAME_MAX || !HEADER_NAME_RE.test(name)) {
						headerWarnOnce(name);
						continue;
					}
					if (HEADER_DENY.has(name.toLowerCase())) {
						headerWarnOnce(name);
						continue;
					}
					if (!Object.prototype.hasOwnProperty.call(out, name) && count >= HEADER_MAX_COUNT) continue;
					value = value.replace(/[\r\n]+/g, " ").slice(0, HEADER_VALUE_MAX).replace("{key}", String(key == null ? "" : key));
					out[name] = value;
					count++;
				}
				return out;
			}
			function headerNameExists(headers, lowerName) {
				for (const k of Object.keys(headers)) if (k.toLowerCase() === lowerName) return true;
				return false;
			}
			async function apiFetchJson(url, auth, key, opts) {
				const o = opts || {};
				const headers = headersFromAuth(auth, key);
				const u = String(url).replace("{key}", key);
				assertSafeApiUrl(u);
				const init = {
					headers,
					signal: AbortSignal.timeout(15e3)
				};
				const method = httpMethodOf(o);
				if (method !== "GET") {
					init.method = method;
					const raw = o.body;
					if (raw !== void 0 && raw !== null && String(raw).length) {
						if (!headerNameExists(headers, "content-type")) headers["Content-Type"] = "application/json";
						init.body = bodyWithPlaceholders(raw, key, o.base, o.params);
					}
				}
				const res = await fetch(u, init);
				if (!res.ok) throw new Error("HTTP " + res.status);
				return await res.json();
			}
			function apiBusinessError(data) {
				if (!data || typeof data !== "object") return "";
				if (data.success === false || data.ok === false) return String(data.msg || data.message || data.error || "success=false").slice(0, 120);
				const code = Number(data.code);
				if (isFinite(code) && code !== 0 && code !== 200 && data.msg) return String(data.msg).slice(0, 120);
				if (typeof data.error === "string" && data.error) return data.error.slice(0, 120);
				if (data.error && typeof data.error === "object" && data.error.message) return String(data.error.message).slice(0, 120);
				return "";
			}
			async function apiProbeModel(model) {
				if (!model) return {
					ok: false,
					error: "模型不存在"
				};
				const tpl = apiTemplateOf(model.provider) || {};
				if (model.id === API_BUILTIN_ID) {
					const r = await fetchBalance();
					return r.ok ? {
						ok: true,
						detail: "余额 " + r.totalBalance + " " + (r.currency || "CNY")
					} : {
						ok: false,
						error: r.error || r.code
					};
				}
				if (tpl.kind === "codex") {
					const cs = await codexSummaryEnsured(2500);
					const f = (n) => n >= 1e8 ? (n / 1e8).toFixed(2) + "亿" : n >= 1e4 ? (n / 1e4).toFixed(1).replace(/\.0$/, "") + "万" : String(Math.round(Number(n) || 0));
					if (cs && cs.ok) return {
						ok: true,
						detail: "Codex 本地会话：今日 " + f(cs.todayTokens) + " · 本月 " + f(cs.monthTokens) + " · 累计 " + f(cs.totalTokens) + " tokens（" + cs.sessions + " 个会话文件）"
					};
					return {
						ok: false,
						error: cs && cs.error || "未找到 Codex 会话目录"
					};
				}
				const b = mergeNonEmpty(tpl.balance, model.balance);
				const base = String(model.baseUrl || "").replace(/\/+$/, "");
				const nonGet = httpMethodOf(b) !== "GET";
				const url = String(nonGet ? b.url || tpl.probeUrl || "" : tpl.probeUrl || b.url || (base ? base + "/v1/models" : "")).replace("{base}", base);
				if (!url) return {
					ok: false,
					error: "没有可测试的接口（请填余额接口或 Base URL）"
				};
				const k = await keyForDestination(model, tpl, url);
				if (!k.key) return {
					ok: false,
					code: k.code,
					error: k.error
				};
				const key = k.key;
				try {
					const data = await apiFetchJson(url, b.auth, key, {
						method: b.method,
						body: b.body,
						base,
						params: model.params
					});
					const bizErr = apiBusinessError(data);
					if (bizErr) return {
						ok: false,
						error: "测试失败: " + bizErr
					};
					let detail = "HTTP 200";
					if (data && Array.isArray(data.data)) detail = "可用模型 " + data.data.length + " 个";
					else if (data && data.data && Array.isArray(data.data.models)) detail = "可用模型 " + data.data.models.length + " 个";
					return {
						ok: true,
						detail
					};
				} catch (err) {
					return {
						ok: false,
						error: "测试失败: " + String(err && err.message || err).slice(0, 140)
					};
				}
			}
			function pickQuotaEntry(data, pick) {
				try {
					if (!pick || !pick.list) return null;
					const arr = pickJsonPath(data, pick.list);
					if (!Array.isArray(arr)) return null;
					const types = [];
					if (pick.type) types.push(String(pick.type));
					if (Array.isArray(pick.types)) for (const t of pick.types) types.push(String(t));
					const unit = pick.unit === void 0 || pick.unit === null ? null : Number(pick.unit);
					const number = pick.number === void 0 || pick.number === null ? null : Number(pick.number);
					for (const it of arr) {
						if (!it || typeof it !== "object") continue;
						if (types.length && types.indexOf(String(it.type)) < 0) continue;
						if (unit !== null && Number(it.unit) !== unit) continue;
						if (number !== null && Number(it.number) !== number) continue;
						return it;
					}
					return null;
				} catch (err) {
					return null;
				}
			}
			async function fetchModelQuota(model) {
				if (!model) return {
					ok: false,
					error: "模型不存在"
				};
				const tpl = apiTemplateOf(model.provider) || {};
				const q = mergeNonEmpty(tpl.quota, model.quota);
				if (!q || !q.url) return {
					ok: false,
					code: "NO_QUOTA",
					error: "该厂商没有订阅额度接口"
				};
				const base = String(model.baseUrl || "").replace(/\/+$/, "");
				const url = String(q.url).replace("{base}", base);
				const k = await keyForDestination(model, tpl, url);
				if (!k.key) return {
					ok: false,
					code: k.code,
					error: k.error
				};
				const key = k.key;
				try {
					const data = await apiFetchJson(url, q.auth, key, {
						method: q.method,
						body: q.body,
						base,
						params: model.params
					});
					const bizErr = apiBusinessError(data);
					if (bizErr) return {
						ok: false,
						code: "BIZ",
						error: bizErr
					};
					const j = q.json || {};
					const num = (v) => {
						const n = Number(v);
						return isFinite(n) ? n : null;
					};
					const jroot = j.pick ? pickQuotaEntry(data, j.pick) || {} : data;
					let usedPct = null, remainPct = null, resetAt = null, level = "", weeklyUsedPct = null;
					if (j.percent) {
						const p = num(pickJsonPath(jroot, j.percent));
						if (p !== null) usedPct = p;
					}
					if (j.remainPct) {
						const p = num(pickJsonPath(jroot, j.remainPct));
						if (p !== null) {
							remainPct = p;
							if (usedPct === null) usedPct = Math.max(0, 100 - p);
						}
					}
					if (j.weeklyRemainPct) {
						const p = num(pickJsonPath(jroot, j.weeklyRemainPct));
						if (p !== null) weeklyUsedPct = Math.max(0, 100 - p);
					}
					if (j.remain && j.total) {
						const r0 = num(pickJsonPath(jroot, j.remain));
						const t0 = num(pickJsonPath(jroot, j.total));
						if (r0 !== null && t0) {
							remainPct = Math.max(0, Math.min(100, r0 / t0 * 100));
							usedPct = Math.max(0, 100 - remainPct);
						}
					}
					if (j.resetAt) resetAt = pickJsonPath(jroot, j.resetAt);
					if (j.resetAtMs) {
						const ms = num(pickJsonPath(jroot, j.resetAtMs));
						if (ms !== null) resetAt = ms;
					}
					if (j.level) level = String(pickJsonPath(data, j.level) || "");
					let windows = null;
					if (Array.isArray(j.windows)) {
						const list = [];
						for (const w of j.windows) {
							if (!w) continue;
							const wroot = w.pick ? pickQuotaEntry(data, w.pick) || {} : data;
							let wp = w.percent ? num(pickJsonPath(wroot, w.percent)) : null;
							if (wp !== null) wp = Math.max(0, Math.min(100, wp));
							let wr = null;
							if (w.resetAt) {
								const rv = pickJsonPath(wroot, w.resetAt);
								if (rv !== void 0 && rv !== null && rv !== "") wr = rv;
							}
							if (wp === null && wr === null) continue;
							list.push({
								key: String(w.key || ""),
								label: String(w.label || ""),
								usedPct: wp,
								resetAt: wr
							});
						}
						if (list.length) windows = list;
					}
					if (windows) {
						const w0 = windows[0];
						if (usedPct === null && w0.usedPct !== null) usedPct = w0.usedPct;
						if (!resetAt && w0.resetAt !== null) resetAt = w0.resetAt;
						if (weeklyUsedPct === null) {
							for (const w of windows) if ((w.key === "weekly" || w.label === "周") && w.usedPct !== null) {
								weeklyUsedPct = w.usedPct;
								break;
							}
						}
					}
					if (usedPct === null && remainPct === null && !resetAt && !windows) return {
						ok: false,
						code: "PARSE",
						error: "额度接口返回无法解析（字段路径不匹配）"
					};
					return {
						ok: true,
						usedPct,
						remainPct,
						resetAt,
						level,
						weeklyUsedPct,
						windows
					};
				} catch (err) {
					return {
						ok: false,
						code: "HTTP",
						error: "额度接口请求失败: " + String(err && err.message || err).slice(0, 140)
					};
				}
			}
			function apiPlanNoPlan(msg) {
				const s = String(msg || "").toLowerCase();
				if (!s) return false;
				return s.indexOf("coding plan") >= 0 || s.indexOf("不存在") >= 0 || s.indexOf("未订阅") >= 0 || s.indexOf("not subscribed") >= 0 || s.indexOf("no plan") >= 0 || s.indexOf("no active") >= 0 || s.indexOf("subscription") >= 0;
			}
			async function fetchModelBalance(model) {
				if (!model) return {
					ok: false,
					code: "NO_MODEL",
					error: "模型不存在"
				};
				if (model.id === API_BUILTIN_ID) {
					const r = await fetchBalance();
					if (!r.ok) return r;
					return {
						ok: true,
						remaining: Number(r.totalBalance),
						currency: r.currency || "CNY"
					};
				}
				const tpl = apiTemplateOf(model.provider) || {};
				const b = mergeNonEmpty(tpl.balance, model.balance);
				if (!b.url) return {
					ok: false,
					code: "NO_URL",
					error: "未配置余额接口地址"
				};
				const base = String(model.baseUrl || "").replace(/\/+$/, "");
				const url = String(b.url).replace("{base}", base);
				const k = await keyForDestination(model, tpl, url);
				if (!k.key) return {
					ok: false,
					code: k.code,
					error: k.error
				};
				const key = k.key;
				try {
					const data = await apiFetchJson(url, b.auth, key, {
						method: b.method,
						body: b.body,
						base,
						params: model.params
					});
					const j = b.json || {};
					let remaining = null;
					let total = null;
					let used = 0;
					if (j.remaining) {
						const v = apiNum(pickJsonPath(data, j.remaining), j.scale);
						if (v !== null) remaining = v;
					}
					if (j.total) {
						const v = apiNum(pickJsonPath(data, j.total), j.scale);
						if (v !== null) total = v;
					}
					if (j.used) {
						const v = apiNum(pickJsonPath(data, j.used), j.scale);
						if (v !== null) used += v;
					}
					if (b.usage && b.usage.url) {
						const u = b.usage;
						const usageUrl = String(u.url).replace("{base}", base);
						if (credentialMayGoTo(model, tpl, usageUrl)) {
							const d2 = await apiFetchJson(usageUrl, u.auth || b.auth, key);
							const j2 = u.json || {};
							if (j2.used) {
								const v = apiNum(pickJsonPath(d2, j2.used), j2.scale);
								if (v !== null) used += v;
							}
						} else warnCredDestinationOnce(usageUrl);
					}
					if (remaining === null && total !== null) remaining = total - used;
					if (remaining === null) return {
						ok: false,
						code: "SHAPE",
						error: "接口返回里没找到配置的字段（检查 JSON 路径）"
					};
					return {
						ok: true,
						remaining,
						total,
						used,
						currency: model.currency || tpl.currency || "CNY"
					};
				} catch (err) {
					return {
						ok: false,
						code: "HTTP",
						error: "余额接口请求失败: " + String(err && err.message || err).slice(0, 160)
					};
				}
			}
			function apiUsageNewDay(cur, day, dayKey) {
				const prev = cur && typeof cur === "object" ? cur : {};
				const mk = String(dayKey || "").slice(0, 7);
				return {
					day,
					dayStart: null,
					lastBalance: null,
					delta: 0,
					eventCost: 0,
					eventTokens: 0,
					currency: "",
					tokensTotal: Number(prev.tokensTotal) || 0,
					month: mk,
					tokensMonth: prev.month === mk ? Number(prev.tokensMonth) || 0 : 0
				};
			}
			function apiRecordBalance(id, remaining) {
				try {
					const reg = readApiRegistry();
					reg.usage = reg.usage && typeof reg.usage === "object" ? reg.usage : {};
					const day = todayKey();
					let cur = reg.usage[id];
					if (!cur || cur.day !== day) cur = apiUsageNewDay(cur, day, todayKey());
					if (typeof remaining === "number" && isFinite(remaining)) {
						if (cur.dayStart === null || cur.dayStart === void 0) cur.dayStart = remaining;
						if (typeof cur.lastBalance === "number" && remaining < cur.lastBalance) cur.delta = addMoney(cur.delta, cur.lastBalance - remaining);
						cur.lastBalance = remaining;
					}
					reg.usage[id] = cur;
					writeApiRegistry(reg);
					return cur;
				} catch (err) {
					return null;
				}
			}
			function apiTodayUsage(id, modelCurrency) {
				const mcur = String(modelCurrency || "CNY").toUpperCase() || "CNY";
				try {
					const reg = readApiRegistry();
					const cur = reg.usage && reg.usage[id];
					if (!cur || cur.day !== todayKey()) return {
						amount: 0,
						source: "none",
						currency: mcur
					};
					if (typeof cur.lastBalance === "number" && isFinite(cur.lastBalance)) return {
						amount: preciseMoney(cur.delta || 0),
						source: "balance",
						currency: mcur
					};
					return {
						amount: preciseMoney(Number(cur.eventCost) || 0),
						source: "events",
						currency: "CNY"
					};
				} catch (err) {
					return {
						amount: 0,
						source: "none",
						currency: mcur
					};
				}
			}
			function apiUsageRaw(id) {
				try {
					const reg = readApiRegistry();
					return reg.usage && reg.usage[id] || null;
				} catch (err) {
					return null;
				}
			}
			function apiQuotaAutoUsed(id, q) {
				const u = apiUsageRaw(id) || {};
				const reset = q && q.reset || "none";
				if (q && q.unit === "money" && (q.mode === "auto" || q.mode === "codex")) return Math.round(Number(q.used) || 0);
				if (q && q.mode === "codex") {
					const cs = codexSummaryCached();
					const base = Number(q.used) || 0;
					if (!cs || !cs.ok) return base;
					if (reset === "daily") return Math.round(Number(cs.todayTokens) || 0);
					if (reset === "monthly") return Math.round(Number(cs.monthTokens) || 0);
					const baseAt = Number(q.baseAt) || 0;
					return Math.round(base + Math.max(0, (Number(cs.totalTokens) || 0) - baseAt));
				}
				if (reset === "daily") return Math.round(Number(u.eventTokens) || 0);
				if (reset === "monthly") return Math.round(Number(u.tokensMonth) || 0);
				const total = Number(u.tokensTotal) || 0;
				const baseAt = Number(q && q.baseAt) || 0;
				return Math.round((Number(q && q.used) || 0) + Math.max(0, total - baseAt));
			}
			function apiAttributeEvent(modelName, cost, tokens) {
				try {
					const name = String(modelName || "").toLowerCase();
					if (!name) return false;
					const reg = readApiRegistry();
					let hit = null;
					for (const m of reg.models) {
						if (!m || !m.id) continue;
						const ids = Array.isArray(m.matchIds) && m.matchIds.length ? m.matchIds : [m.name, m.id];
						for (const s of ids) {
							const k = String(s || "").toLowerCase().trim();
							if (k && name.indexOf(k) >= 0) {
								hit = m;
								break;
							}
						}
						if (hit) break;
					}
					if (!hit) return false;
					reg.usage = reg.usage && typeof reg.usage === "object" ? reg.usage : {};
					const day = todayKey();
					let cur = reg.usage[hit.id];
					if (!cur || cur.day !== day) cur = apiUsageNewDay(cur, day, todayKey());
					cur.eventCost = addMoney(Number(cur.eventCost) || 0, Number(cost) || 0);
					cur.eventTokens = (Number(cur.eventTokens) || 0) + (Number(tokens) || 0);
					const tk = Number(tokens) || 0;
					cur.tokensTotal = (Number(cur.tokensTotal) || 0) + tk;
					const mk = todayKey().slice(0, 7);
					if (cur.month !== mk) {
						cur.month = mk;
						cur.tokensMonth = 0;
					}
					cur.tokensMonth = (Number(cur.tokensMonth) || 0) + tk;
					reg.usage[hit.id] = cur;
					writeApiRegistry(reg);
					return true;
				} catch (err) {
					return false;
				}
			}
			function apiDeleteModel(id) {
				const mid = String(id || "");
				if (!mid || mid === API_BUILTIN_ID) return {
					ok: false,
					error: "内置模型不可删除"
				};
				const reg = readApiRegistry();
				reg.models = reg.models.filter((m) => !(m && m.id === mid));
				if (reg.usage) delete reg.usage[mid];
				writeApiRegistry(reg);
				customPriceAt = 0;
				let removed = 0;
				try {
					const led = readUsageLedger();
					if (led.settings && led.settings.models && led.settings.models[mid]) {
						delete led.settings.models[mid];
						writeUsageLedger(led);
					}
				} catch (err) {}
				try {
					const cfg = loadBubbleConfig();
					let changed = false;
					const stripItem = (obj) => {
						if (!obj || typeof obj !== "object") return;
						if (Array.isArray(obj.modules)) {
							const before = obj.modules.length;
							obj.modules = obj.modules.filter((m) => !(m && m.modelId === mid));
							removed += before - obj.modules.length;
							if (obj.modules.length !== before) changed = true;
						}
						if (Array.isArray(obj.options)) {
							for (const o of obj.options) if (o && o.item) stripItem(o.item);
						}
					};
					if (Array.isArray(cfg.items)) for (const it of cfg.items) stripItem(it);
					if (Array.isArray(cfg.lib)) for (let i = cfg.lib.length - 1; i >= 0; i--) {
						const lb = cfg.lib[i];
						if (lb && lb.module && lb.module.modelId === mid) {
							cfg.lib.splice(i, 1);
							changed = true;
							removed++;
							continue;
						}
						if (lb && lb.module) stripItem(lb.module);
					}
					if (changed) writeBubbleConfig(cfg);
				} catch (err) {}
				try {
					codexInvalidate();
				} catch (err) {}
				return {
					ok: true,
					removedModules: removed
				};
			}
			let customPriceAt = 0;
			function refreshCustomPrices() {
				const now = Date.now();
				if (now - customPriceAt < 1e4) return;
				customPriceAt = now;
				try {
					const map = {};
					const metaMap = {};
					for (const m of readApiRegistry().models) {
						if (!m || m.id === API_BUILTIN_ID) continue;
						const pr = m && m.price;
						if (!pr) continue;
						const hit = Number(pr.hit), miss = Number(pr.miss), out = Number(pr.out);
						const ok = (v) => isFinite(v) ? v : 0;
						if (!isFinite(hit) && !isFinite(miss) && !isFinite(out)) continue;
						const table = {
							hit: [ok(hit), ok(hit)],
							miss: [ok(miss), ok(miss)],
							out: [ok(out), ok(out)]
						};
						const meta = {
							cur: String(pr.cur || "CNY").toUpperCase(),
							rate: isFinite(Number(pr.rate)) ? Number(pr.rate) : 0
						};
						const ids = Array.isArray(m.matchIds) && m.matchIds.length ? m.matchIds : [m.name, m.id];
						for (const s of ids) {
							const k = String(s || "").toLowerCase().trim();
							if (k && k.length >= 3) {
								map[k] = table;
								metaMap[k] = meta;
							}
						}
					}
					CUSTOM_PRICES = map;
					CUSTOM_PRICE_META = metaMap;
				} catch (err) {}
			}
			async function apiSaveModel(input) {
				const p = input || {};
				const tpl = apiTemplateOf(p.provider);
				if (!tpl) return {
					ok: false,
					error: "未知的厂商模板"
				};
				const name = String(p.name || "").trim().slice(0, 30) || tpl.name;
				const keyRef = String(p.keyRef || tpl.keyRef || "").trim().slice(0, 64) || tpl.keyRef;
				if (!/^[A-Za-z0-9_]{1,64}$/.test(keyRef)) return {
					ok: false,
					error: "凭据名只能包含字母、数字与下划线（≤64 字符）"
				};
				const id = p.id ? String(p.id) : "api_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
				const reg = readApiRegistry();
				let model = reg.models.find((m) => m && m.id === id);
				if (!model) {
					model = {
						id,
						createdAt: Date.now()
					};
					reg.models.push(model);
				}
				model.name = name;
				model.provider = p.provider;
				model.currency = String(p.currency || tpl.currency || "CNY").toUpperCase().slice(0, 8);
				model.keyRef = keyRef;
				if (p.allowCustomHost === true) model.allowCustomHost = true;
				else if (p.allowCustomHost === false) delete model.allowCustomHost;
				if (p.baseUrl !== void 0) model.baseUrl = String(p.baseUrl || "").slice(0, 300);
				if (p.params && typeof p.params === "object") {
					const pr = {};
					for (const k of Object.keys(p.params)) {
						if (!/^[A-Za-z_][A-Za-z0-9_]{0,30}$/.test(k)) continue;
						const v = p.params[k];
						if (v === void 0 || v === null || typeof v === "object") continue;
						pr[k] = String(v).slice(0, 300);
					}
					if (Object.keys(pr).length) model.params = pr;
					else delete model.params;
				}
				if (p.quota && typeof p.quota === "object" && p.quota.json && typeof p.quota.json === "object") {
					const qj = {};
					const pathOf = (v) => String(v || "").slice(0, 200);
					if (p.quota.url) qj.url = String(p.quota.url).slice(0, 500);
					if (p.quota.auth !== void 0) qj.auth = String(p.quota.auth || "").slice(0, 1e3);
					const jin = p.quota.json;
					for (const k of [
						"percent",
						"remainPct",
						"weeklyRemainPct",
						"remain",
						"total",
						"resetAt",
						"resetAtMs",
						"level"
					]) if (jin[k]) qj[k] = pathOf(jin[k]);
					if (Array.isArray(jin.windows)) qj.windows = jin.windows.slice(0, 6).map((w) => {
						const o = {
							key: String(w && w.key || "").slice(0, 20),
							label: String(w && w.label || "").slice(0, 20)
						};
						if (w && w.percent) o.percent = pathOf(w.percent);
						if (w && w.resetAt) o.resetAt = pathOf(w.resetAt);
						if (w && w.pick && typeof w.pick === "object") {
							const pk = { list: pathOf(w.pick.list) };
							if (w.pick.type) pk.type = String(w.pick.type).slice(0, 40);
							if (Array.isArray(w.pick.types)) pk.types = w.pick.types.slice(0, 4).map((t) => String(t).slice(0, 40));
							if (w.pick.unit !== void 0) pk.unit = Number(w.pick.unit);
							if (w.pick.number !== void 0) pk.number = Number(w.pick.number);
							o.pick = pk;
						}
						return o;
					});
					if (qj.url && Object.keys(qj).length > 1) model.quota = qj;
				}
				if (p.balance && typeof p.balance === "object") {
					const balIn = stripEmptyDeep({
						url: String(p.balance.url || "").slice(0, 500),
						auth: String(p.balance.auth || "").slice(0, 1e3),
						method: String(p.balance.method || "").slice(0, 8).toUpperCase(),
						body: String(p.balance.body || "").slice(0, 4e3),
						json: {
							remaining: String(p.balance.json && p.balance.json.remaining || "").slice(0, 200),
							total: String(p.balance.json && p.balance.json.total || "").slice(0, 200),
							used: String(p.balance.json && p.balance.json.used || "").slice(0, 200),
							scale: isFinite(Number(p.balance.json && p.balance.json.scale)) ? Number(p.balance.json.scale) : void 0
						}
					});
					if (balIn && Object.keys(balIn).length) model.balance = balIn;
					else delete model.balance;
					if (p.balance.usage && p.balance.usage.url) {
						model.balance = model.balance || {};
						model.balance.usage = stripEmptyDeep({
							url: String(p.balance.usage.url).slice(0, 500),
							auth: String(p.balance.usage.auth == null ? "" : p.balance.usage.auth).slice(0, 1e3),
							json: {
								used: String(p.balance.usage.json && p.balance.usage.json.used || "").slice(0, 200),
								scale: isFinite(Number(p.balance.usage.json && p.balance.usage.json.scale)) ? Number(p.balance.usage.json.scale) : void 0
							}
						});
					}
				}
				if (p.price && typeof p.price === "object") {
					const num = (v) => {
						const s = String(v === void 0 || v === null ? "" : v).trim();
						if (s === "") return void 0;
						return isFinite(Number(s)) ? Number(s) : void 0;
					};
					const pr = {
						hit: num(p.price.hit),
						miss: num(p.price.miss),
						out: num(p.price.out)
					};
					const cur0 = String(p.price.cur || "").trim().toUpperCase().slice(0, 8);
					const rate0 = num(p.price.rate);
					const anyPrice = pr.hit !== void 0 || pr.miss !== void 0 || pr.out !== void 0;
					const inRange = (v, max) => v === void 0 || v >= 0 && v <= max;
					if (!inRange(pr.hit, 1e6) || !inRange(pr.miss, 1e6) || !inRange(pr.out, 1e6)) return {
						ok: false,
						error: "单价必须是 0–1000000 之间的数字（单位：币种/百万 token）"
					};
					if (rate0 !== void 0 && !(rate0 > 0 && rate0 <= 1e3)) return {
						ok: false,
						error: "汇率必须是 0–1000 之间的正数（元/USD）"
					};
					if (anyPrice && cur0 === "USD" && !(rate0 > 0)) return {
						ok: false,
						error: "单价币种为美元时必须填写汇率（元/USD）"
					};
					if (cur0) pr.cur = cur0;
					if (rate0 !== void 0) pr.rate = rate0;
					if (pr.hit === void 0 && pr.miss === void 0 && pr.out === void 0) delete model.price;
					else model.price = pr;
				} else if (p.price === null) delete model.price;
				writeApiRegistry(reg);
				customPriceAt = 0;
				try {
					codexInvalidate();
				} catch (err) {}
				let keySaved = false;
				if (p.keyValue !== void 0 && String(p.keyValue).length) try {
					await ctx.credentials.set(keyRef, String(p.keyValue));
					keySaved = true;
				} catch (err) {}
				return {
					ok: true,
					id,
					keySaved
				};
			}
			async function apiModelsPayload() {
				const models = apiAllModels();
				const settings = readUsageSettings();
				const out = [];
				let codexStats = null;
				for (const m of models) {
					let entry = {
						id: m.id,
						name: m.name,
						provider: m.provider,
						currency: m.currency,
						keyRef: m.keyRef,
						builtin: !!m.builtin,
						baseUrl: m.baseUrl || "",
						needsHostConfirm: (() => {
							try {
								const tpl2 = apiTemplateOf(m.provider) || {};
								const b2 = mergeNonEmpty(tpl2.balance, m.balance) || {};
								const base2 = String(m.baseUrl || "").replace(/\/+$/, "");
								const u2 = String(tpl2.probeUrl || b2.url || "").replace("{base}", base2);
								return !!u2 && !credentialMayGoTo(m, tpl2, u2);
							} catch (err) {
								return false;
							}
						})(),
						canAdjustBalance: canAdjustBuiltinBalance(m),
						matchIds: m.matchIds || [],
						settings: settings.models && settings.models[m.id] ? settings.models[m.id] : null,
						price: m.price || null,
						quota: settings.models && settings.models[m.id] && settings.models[m.id].quota ? Object.assign({}, settings.models[m.id].quota) : null,
						balance: null,
						todayUsage: null,
						todayUsageCurrency: null,
						usageSource: "none",
						error: null
					};
					if (entry.quota) {
						entry.quota.autoUsed = apiQuotaAutoUsed(m.id, entry.quota);
						entry.quota.autoToday = Math.round(Number((apiUsageRaw(m.id) || {}).eventTokens) || 0);
					}
					entry.balanceDesc = mergeNonEmpty((apiTemplateOf(m.provider) || {}).balance, m.balance);
					entry.allowCustomHost = m.allowCustomHost === true;
					entry.params = m.params && typeof m.params === "object" ? m.params : null;
					if (m.id === API_BUILTIN_ID) {
						entry.balanceMode = "api";
						entry.hasBalanceApi = true;
						try {
							const cred = await ctx.credentials.resolve(m.keyRef || "DEEPSEEK_API_KEY");
							entry.hasKey = !!(cred && cred.value);
						} catch (err) {}
						try {
							const p = await getBalance();
							if (p && p.ok) {
								entry.balance = Number(p.totalBalance);
								const summary = daySummary(readUsageLedger(), todayKey());
								entry.currency = p.currency;
								entry.todayUsage = summary.amount;
								entry.todayUsageCurrency = summary.currency;
								entry.usageSource = summary.source;
								entry.usageLabel = summary.label;
								entry.accounting = balanceSummary(readUsageLedger(), todayKey());
							} else if (p) entry.error = p.error || p.code || "余额获取失败";
						} catch (err) {
							entry.error = String(err && err.message || err);
						}
					} else {
						let hasKey = false;
						try {
							const cred = await ctx.credentials.resolve(m.keyRef || "");
							hasKey = !!(cred && cred.value);
						} catch (err) {}
						entry.hasKey = hasKey;
						const tplM = apiTemplateOf(m.provider) || {};
						const balDesc = Object.assign({}, tplM.balance || {}, m.balance || {});
						const hasBalanceApi = !!String(balDesc.url || "").trim();
						entry.hasBalanceApi = hasBalanceApi;
						entry.probeUrl = String(tplM.probeUrl || "");
						entry.planSupport = !!tplM.quota;
						if (tplM.kind === "codex") {
							if (!codexStats) codexStats = await codexSummaryEnsured(2500);
							entry.codex = codexStats;
							entry.hasKey = true;
							entry.error = codexStats && codexStats.ok ? null : codexStats && codexStats.disabled ? null : codexStats && codexStats.error || "未找到 Codex 会话目录";
						}
						entry.balanceMode = hasBalanceApi ? "api" : "events";
						if (hasBalanceApi && hasKey) {
							const r = await fetchModelBalance(m);
							if (r && r.ok) {
								entry.balance = r.remaining;
								if (r.currency) entry.currency = r.currency;
								apiRecordBalance(m.id, r.remaining);
								const u = apiTodayUsage(m.id, entry.currency || m.currency);
								entry.todayUsage = u.amount;
								entry.usageSource = u.source;
								entry.todayUsageCurrency = u.currency;
							} else if (r) entry.error = r.error || r.code || "余额获取失败";
						} else if (!hasBalanceApi) entry.error = null;
						else entry.error = "未配置 " + (m.keyRef || "API key");
						if (tplM.quota && hasKey) try {
							entry.plan = await fetchModelQuota(m);
							if (entry.plan && !entry.plan.ok && apiPlanNoPlan(entry.plan.error)) entry.plan.hide = true;
						} catch (err) {
							entry.plan = {
								ok: false,
								error: String(err && err.message || err)
							};
						}
						if (entry.todayUsage === null) {
							const u2 = apiTodayUsage(m.id, entry.currency || m.currency);
							entry.todayUsage = u2.amount;
							entry.usageSource = u2.source;
							entry.todayUsageCurrency = u2.currency;
						}
					}
					out.push(entry);
				}
				return {
					ok: true,
					builtinId: API_BUILTIN_ID,
					templates: Object.keys(API_TEMPLATES).map((k) => ({
						id: k,
						name: API_TEMPLATES[k].name,
						currency: API_TEMPLATES[k].currency,
						keyRef: API_TEMPLATES[k].keyRef,
						builtin: !!API_TEMPLATES[k].builtin,
						needsBaseUrl: !!API_TEMPLATES[k].needsBaseUrl,
						hasBalance: !!String((API_TEMPLATES[k].balance || {}).url || "").trim(),
						probeUrl: String(API_TEMPLATES[k].probeUrl || ""),
						kind: String(API_TEMPLATES[k].kind || "balance"),
						balance: API_TEMPLATES[k].balance ? JSON.parse(JSON.stringify(API_TEMPLATES[k].balance)) : null,
						quota: API_TEMPLATES[k].quota ? JSON.parse(JSON.stringify(API_TEMPLATES[k].quota)) : null,
						matchIds: Array.isArray(API_TEMPLATES[k].matchIds) ? API_TEMPLATES[k].matchIds.slice(0, 12) : [],
						noBalanceApi: !!API_TEMPLATES[k].noBalanceApi,
						apiNote: String(API_TEMPLATES[k].apiNote || ""),
						sortKey: tplSortKey(API_TEMPLATES[k].name)
					})),
					models: out
				};
			}
			function recordLedgerUsage(currentBalance, currency, scope, at) {
				const led = readUsageLedger();
				observeBalance(led, {
					balance: currentBalance,
					currency,
					scope,
					at
				});
				pruneLedgerUsage(led);
				if (!writeUsageLedger(led)) throw new Error("账本保存失败，请检查 DSH 数据目录写入权限");
				return led;
			}
			function normalizeUsageMode() {
				return "ledger";
			}
			function publicBalance(payload) {
				const { accountTag, ...visible } = payload;
				const led = readUsageLedger();
				const summary = daySummary(led, todayKey());
				const nowSec = Math.floor(Date.now() / 1e3);
				return {
					...visible,
					version: "0.4.2",
					versionLabel: VERSION_LABEL,
					isPeak: isPeakTime(nowSec),
					peakNextChangeAt: nextPeakChangeAt(nowSec),
					peakHolidays: HOLIDAY_VALLEY_LIST,
					todayUsage: summary.amount,
					todayUsageCurrency: summary.currency,
					usageSource: summary.source,
					usageLabel: summary.label,
					usageMode: "ledger",
					accounting: balanceSummary(led, todayKey())
				};
			}
			function getBalance(force = false) {
				if (!force && balanceCache && Date.now() - balanceCache.at < BALANCE_TTL_MS) return Promise.resolve(publicBalance(balanceCache.payload));
				if (balanceInFlight) return balanceInFlight;
				balanceInFlight = fetchBalance().then((payload) => {
					if (payload.ok) {
						let ledgerError = "";
						try {
							recordLedgerUsage(payload.totalBalance, payload.currency, payload.accountTag, Date.parse(payload.updatedAt));
						} catch (err) {
							ledgerError = String(err && err.message || err).slice(0, 160);
						}
						let visible;
						try {
							visible = publicBalance(payload);
						} catch (err) {
							throw err;
						}
						balanceCache = {
							at: Date.now(),
							payload
						};
						return ledgerError ? {
							...visible,
							ledgerError
						} : visible;
					}
					if (payload.transient && balanceCache) return {
						...publicBalance(balanceCache.payload),
						stale: true,
						error: payload.error
					};
					return publicBalance(payload);
				}).catch((err) => ({
					ok: false,
					code: "ERROR",
					error: "余额服务异常: " + String(err && err.message || err).slice(0, 200)
				})).finally(() => {
					balanceInFlight = null;
				});
				return balanceInFlight;
			}
			function readSizeConfig() {
				for (const p of SIZE_FILE_CANDIDATES) try {
					const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
					if (parsed && typeof parsed.scale === "number") return {
						scale: parsed.scale,
						sound: parsed.sound !== false,
						vol: typeof parsed.vol === "number" ? parsed.vol : .9,
						soundSet: typeof parsed.soundSet === "string" && parsed.soundSet ? parsed.soundSet : "duck",
						usageMode: normalizeUsageMode(parsed.usageMode),
						peakMode: parsed.peakMode === "liangwen" || parsed.peakMode === "qiangqiang" ? parsed.peakMode : "default",
						bubbleOn: parsed.bubbleOn !== false,
						pressOn: parsed.pressOn !== false,
						turnCostOn: parsed.turnCostOn !== false,
						turnCostCloseMs: typeof parsed.turnCostCloseMs === "number" ? parsed.turnCostCloseMs : 5e3,
						scrollGapOn: parsed.scrollGapOn === true,
						scrollGapPx: typeof parsed.scrollGapPx === "number" ? Math.round(parsed.scrollGapPx) : 17,
						menuBtnHide: parsed.menuBtnHide === true,
						codexStatsOn: parsed.codexStatsOn !== false
					};
				} catch (err) {}
				return null;
			}
			function writeSizeConfig(scale, sound, vol, soundSet, usageMode, peakMode, bubbleOn, pressOnArg, turnCostOn, turnCostCloseMs, scrollGapOn, scrollGapPx, menuBtnHide, codexStatsOnArg) {
				const um = normalizeUsageMode(usageMode);
				const pm = peakMode === "liangwen" || peakMode === "qiangqiang" ? peakMode : "default";
				const bo = bubbleOn !== false;
				const po = pressOnArg !== false;
				const tco = turnCostOn !== false;
				const tcc = typeof turnCostCloseMs === "number" ? turnCostCloseMs > 0 ? turnCostCloseMs : 0 : 5e3;
				const sgo = scrollGapOn === true;
				const sgp = typeof scrollGapPx === "number" && scrollGapPx > 0 ? Math.round(scrollGapPx) : 0;
				const mbh = menuBtnHide === true;
				const cso = codexStatsOnArg !== false;
				const body = JSON.stringify({
					scale,
					sound: sound !== false,
					vol: typeof vol === "number" ? vol : .9,
					soundSet: typeof soundSet === "string" && soundSet ? soundSet : "duck",
					usageMode: um,
					peakMode: pm,
					bubbleOn: bo,
					pressOn: po,
					turnCostOn: tco,
					turnCostCloseMs: tcc,
					scrollGapOn: sgo,
					scrollGapPx: sgp,
					menuBtnHide: mbh,
					codexStatsOn: cso,
					updatedAt: (/* @__PURE__ */ new Date()).toISOString()
				});
				let lastSizeErr = null;
				for (const p of SIZE_FILE_CANDIDATES) try {
					fs.writeFileSync(p, body, "utf8");
					return {
						ok: true,
						scale,
						sound: sound !== false,
						vol: typeof vol === "number" ? vol : .9,
						soundSet: typeof soundSet === "string" && soundSet ? soundSet : "duck",
						usageMode: um,
						peakMode: pm,
						bubbleOn: bo,
						pressOn: po,
						turnCostOn: tco,
						turnCostCloseMs: tcc,
						scrollGapOn: sgo,
						scrollGapPx: sgp,
						menuBtnHide: mbh,
						codexStatsOn: cso
					};
				} catch (err) {
					lastSizeErr = err;
				}
				return {
					ok: false,
					error: "无法持久化挂件尺寸" + (lastSizeErr && lastSizeErr.message ? "：" + lastSizeErr.message : "")
				};
			}
			function readBody(req) {
				return new Promise((resolve, reject) => {
					const chunks = [];
					let size = 0;
					req.on("data", (c) => {
						size += c.length;
						if (size > 8192) {
							reject(/* @__PURE__ */ new Error("body too large"));
							req.destroy();
							return;
						}
						chunks.push(c);
					});
					req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
					req.on("error", reject);
				});
			}
			function readBodyMax(req, maxBytes) {
				return new Promise((resolve, reject) => {
					const chunks = [];
					let size = 0;
					req.on("data", (c) => {
						size += c.length;
						if (size > maxBytes) {
							reject(/* @__PURE__ */ new Error("body too large"));
							req.destroy();
							return;
						}
						chunks.push(c);
					});
					req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
					req.on("error", reject);
				});
			}
			function pickRoleDir() {
				for (const p of ROLE_DIR_CANDIDATES) try {
					fs.mkdirSync(p, { recursive: true });
					fs.accessSync(p, fs.constants.W_OK);
					return p;
				} catch (err) {}
				return ROLE_DIR_CANDIDATES[0];
			}
			function defaultRolesIndex() {
				return {
					version: 1,
					roles: [{
						id: ROLE_DEFAULT_ID,
						name: "小鲸鱼",
						pinnedAt: 1,
						createdAt: 0
					}]
				};
			}
			function readRolesIndex() {
				const dir = pickRoleDir();
				try {
					const parsed = JSON.parse(fs.readFileSync(path.join(dir, ROLE_INDEX_NAME), "utf8"));
					if (parsed && Array.isArray(parsed.roles)) {
						if (!parsed.roles.some((r) => r && r.id === ROLE_DEFAULT_ID)) parsed.roles.unshift(defaultRolesIndex().roles[0]);
						return parsed;
					}
				} catch (err) {}
				return defaultRolesIndex();
			}
			function writeRolesIndex(index) {
				const dir = pickRoleDir();
				try {
					fs.writeFileSync(path.join(dir, ROLE_INDEX_NAME), JSON.stringify(index, null, 2), "utf8");
					return true;
				} catch (err) {
					return false;
				}
			}
			function sortRoles(roles) {
				return roles.slice().sort((a, b) => {
					const ap = a.pinnedAt && a.pinnedAt > 0 ? a.pinnedAt : 0;
					const bp = b.pinnedAt && b.pinnedAt > 0 ? b.pinnedAt : 0;
					if (ap && bp) return bp - ap;
					if (ap) return -1;
					if (bp) return 1;
					return (b.createdAt || 0) - (a.createdAt || 0);
				});
			}
			function rolesPayload() {
				return {
					ok: true,
					roles: sortRoles(readRolesIndex().roles).map((r) => ({
						id: r.id,
						name: String(r.name || r.id),
						url: r.id === ROLE_DEFAULT_ID ? "/dsh-whale/image.png" : "/dsh-whale/role-image.png?id=" + encodeURIComponent(r.id),
						pinned: !!(r.pinnedAt && r.pinnedAt > 0),
						pinnedAt: r.pinnedAt || null,
						createdAt: r.createdAt || null,
						format: r.format === "gif" || r.format === "apng" ? r.format : "png"
					}))
				};
			}
			function roleFileExt(format) {
				return format === "gif" ? "gif" : "png";
			}
			function roleFilePath(id, format) {
				if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(id) || id === ROLE_DEFAULT_ID) return null;
				return path.join(pickRoleDir(), id + "." + roleFileExt(format));
			}
			function roleImagePath(id) {
				const { role } = roleIndexFind(id);
				return roleFilePath(id, role && (role.format === "gif" || role.format === "apng") ? role.format : "png");
			}
			function roleIdFromUrl(url) {
				try {
					const q = String(url || "").split("?")[1] || "";
					const m = /(?:^|&)id=([^&]+)/.exec(q);
					return m ? decodeURIComponent(m[1]) : "";
				} catch (err) {
					return "";
				}
			}
			function roleIndexFind(id) {
				const index = readRolesIndex();
				return {
					index,
					role: index.roles.find((r) => r && r.id === id)
				};
			}
			function pickAudioDir() {
				for (const p of AUDIO_DIR_CANDIDATES) try {
					fs.mkdirSync(p, { recursive: true });
					fs.accessSync(p, fs.constants.W_OK);
					return p;
				} catch (err) {}
				return AUDIO_DIR_CANDIDATES[0];
			}
			function defaultAudioIndex() {
				return {
					version: 1,
					groups: [],
					fragments: []
				};
			}
			function readAudioIndex() {
				const dir = pickAudioDir();
				try {
					const parsed = JSON.parse(fs.readFileSync(path.join(dir, AUDIO_INDEX_NAME), "utf8"));
					if (parsed && Array.isArray(parsed.groups) && Array.isArray(parsed.fragments)) return parsed;
				} catch (err) {}
				return defaultAudioIndex();
			}
			function writeAudioIndex(index) {
				const dir = pickAudioDir();
				try {
					fs.writeFileSync(path.join(dir, AUDIO_INDEX_NAME), JSON.stringify(index, null, 2), "utf8");
					return true;
				} catch (err) {
					return false;
				}
			}
			function audioFragmentPath(id) {
				if (typeof id !== "string" || !/^[A-Za-z0-9_-]{1,64}$/.test(id)) return null;
				if (PRESET_FRAGMENTS[id]) return null;
				return path.join(pickAudioDir(), id + ".wav");
			}
			function audioIdFromUrl(url) {
				try {
					const q = String(url || "").split("?")[1] || "";
					const m = /(?:^|&)id=([^&]+)/.exec(q);
					return m ? decodeURIComponent(m[1]) : "";
				} catch (err) {
					return "";
				}
			}
			function audioFragmentsPayload() {
				const index = readAudioIndex();
				const presets = Object.keys(PRESET_FRAGMENTS).map((k) => ({
					id: k,
					name: PRESET_FRAGMENTS[k].name,
					preset: true
				}));
				const custom = index.fragments.map((f) => ({
					id: f.id,
					name: String(f.name || f.id),
					preset: false,
					createdAt: f.createdAt || null
				}));
				return presets.concat(custom);
			}
			function audioGroupsPayload() {
				const customs = readAudioIndex().groups.slice().map((g) => ({
					id: g.id,
					name: String(g.name || g.id),
					press: typeof g.press === "string" ? g.press : null,
					release: typeof g.release === "string" ? g.release : null,
					preset: false,
					pinned: !!(g.pinnedAt && g.pinnedAt > 0),
					pinnedAt: g.pinnedAt || null,
					createdAt: g.createdAt || 0
				}));
				const pinned = customs.filter((g) => g.pinned).sort((a, b) => b.pinnedAt - a.pinnedAt);
				const unpinned = customs.filter((g) => !g.pinned).sort((a, b) => b.createdAt - a.createdAt);
				const presets = Object.keys(PRESET_GROUPS).map((k) => {
					const g = PRESET_GROUPS[k];
					return {
						id: g.id,
						name: g.name,
						press: g.press,
						release: g.release,
						preset: true,
						pinned: false,
						pinnedAt: null,
						createdAt: 0
					};
				});
				return pinned.concat(presets, unpinned);
			}
			function audioPayload() {
				return {
					ok: true,
					groups: audioGroupsPayload(),
					fragments: audioFragmentsPayload()
				};
			}
			function loadAudioFragmentBytes(fragId) {
				if (BUILTIN_FRAGMENT_FILES[fragId]) return loadSound(BUILTIN_FRAGMENT_FILES[fragId]);
				if (PRESET_FRAGMENTS[fragId]) {
					const [setName, slot] = {
						ya1: ["duck", "press"],
						ya2: ["duck", "release"],
						d1: ["fx1", "press"],
						d2: ["fx1", "release"]
					}[fragId];
					const set = SOUND_SETS[setName];
					if (!set) return null;
					return loadSound(set[slot]);
				}
				const p = audioFragmentPath(fragId);
				if (!p) return null;
				try {
					const bytes = fs.readFileSync(p);
					if (bytes && bytes.length > 0) return bytes;
				} catch (err) {}
				return null;
			}
			function groupFragmentId(groupId, slot) {
				const custom = readAudioIndex().groups.find((g) => g && g.id === groupId);
				if (custom) {
					const fid = custom[slot];
					if (fid === "") return "";
					if (fid) {
						if (PRESET_FRAGMENTS[fid]) return fid;
						if (customFragExists(fid)) return fid;
					}
					return slot === "press" ? PRESET_GROUPS.duck.press : PRESET_GROUPS.duck.release;
				}
				const preset = PRESET_GROUPS[groupId];
				if (preset) return preset[slot];
				return slot === "press" ? PRESET_GROUPS.duck.press : PRESET_GROUPS.duck.release;
			}
			function customFragExists(id) {
				try {
					const p = audioFragmentPath(id);
					if (!p) return false;
					return fs.statSync(p).isFile();
				} catch (err) {
					return false;
				}
			}
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/image.png",
				handler: (req, res) => {
					try {
						const bytes = loadImage();
						res.writeHead(200, {
							"Content-Type": "image/png",
							"Cache-Control": "no-store",
							"Content-Length": String(bytes.length)
						});
						res.end(bytes);
					} catch (err) {
						res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
						res.end("whale image unavailable: " + String(err && err.message || err));
					}
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/rua.gif",
				handler: (req, res) => {
					try {
						const bytes = loadGif();
						res.writeHead(200, {
							"Content-Type": "image/gif",
							"Cache-Control": "no-store",
							"Content-Length": String(bytes.length)
						});
						res.end(bytes);
					} catch (err) {
						res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
						res.end("rua gif unavailable: " + String(err && err.message || err));
					}
				}
			}));
			for (const reaction of [
				"angry",
				"pat",
				"idle"
			]) disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/reactions/" + reaction + ".gif",
				handler: (req, res) => {
					try {
						const bytes = loadReactionGif(reaction);
						res.writeHead(200, {
							"Content-Type": "image/gif",
							"Cache-Control": "no-store",
							"Content-Length": String(bytes.length)
						});
						res.end(bytes);
					} catch (err) {
						res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
						res.end("reaction gif unavailable");
					}
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/balance.json",
				handler: async (req, res) => {
					const t0 = Date.now();
					try {
						const payload = await getBalance(new URL(req.url || "/", "http://localhost").searchParams.get("refresh") === "1");
						try {
							balanceLast = {
								at: Date.now(),
								ms: Date.now() - t0,
								ok: !!payload.ok,
								code: String(payload.code || ""),
								error: payload.ok ? "" : String(payload.error || "").slice(0, 160),
								hasBalance: payload.totalBalance !== null && payload.totalBalance !== void 0,
								currency: String(payload.currency || "")
							};
						} catch (err) {}
						res.writeHead(200, JSON_HEADERS);
						res.end(JSON.stringify(Object.assign({}, payload, {
							version: BUILD_VERSION,
							versionLabel: VERSION_LABEL
						})));
					} catch (err) {
						try {
							balanceLast = {
								at: Date.now(),
								ms: Date.now() - t0,
								ok: false,
								code: "THROW",
								error: String(err && err.message || err).slice(0, 160),
								hasBalance: false,
								currency: ""
							};
						} catch (e2) {}
						res.writeHead(200, JSON_HEADERS);
						res.end(JSON.stringify({
							ok: false,
							code: "ERROR",
							error: String(err && err.message || err).slice(0, 200),
							version: BUILD_VERSION,
							versionLabel: VERSION_LABEL
						}));
					}
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/last-turn.json",
				handler: (req, res) => {
					const payload = lastTurn ? {
						ok: true,
						seq: lastTurnSeq,
						turn: lastTurn.turn,
						amount: lastTurn.amount,
						tokens: lastTurn.tokens,
						ts: lastTurn.ts
					} : {
						ok: true,
						seq: 0,
						turn: null,
						amount: null,
						tokens: null,
						ts: null
					};
					res.writeHead(200, JSON_HEADERS);
					res.end(JSON.stringify(payload));
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/size.json",
				handler: async (req, res) => {
					if (req.method === "PUT" || req.method === "POST") {
						try {
							const body = await readBody(req);
							const parsed = JSON.parse(body);
							const scale = typeof parsed.scale === "number" ? parsed.scale : null;
							if (scale === null) {
								res.writeHead(400, JSON_HEADERS);
								res.end(JSON.stringify({
									ok: false,
									error: "missing scale"
								}));
								return;
							}
							const old = readSizeConfig() || {};
							const pickB = (v, cur, dflt) => typeof v === "boolean" ? v : typeof cur === "boolean" ? cur : dflt;
							const pickN = (v, cur, dflt) => typeof v === "number" ? v : typeof cur === "number" ? cur : dflt;
							const pickS = (v, cur, dflt) => typeof v === "string" && v ? v : typeof cur === "string" && cur ? cur : dflt;
							if (typeof parsed.usageMode === "string") {
								if (normalizeUsageMode(old.usageMode) !== normalizeUsageMode(parsed.usageMode)) balanceCache = null;
							}
							const result = writeSizeConfig(scale, pickB(parsed.sound, old.sound, true), pickN(parsed.vol, old.vol, .9), pickS(parsed.soundSet, old.soundSet, "duck"), typeof parsed.usageMode === "string" ? parsed.usageMode : old.usageMode, typeof parsed.peakMode === "string" ? parsed.peakMode : old.peakMode, pickB(parsed.bubbleOn, old.bubbleOn, true), pickB(parsed.pressOn, old.pressOn, true), pickB(parsed.turnCostOn, old.turnCostOn, true), pickN(parsed.turnCostCloseMs, old.turnCostCloseMs, 5e3), pickB(parsed.scrollGapOn, old.scrollGapOn, false), pickN(parsed.scrollGapPx, old.scrollGapPx, 17), pickB(parsed.menuBtnHide, old.menuBtnHide, false), pickB(parsed.codexStatsOn, old.codexStatsOn, true));
							res.writeHead(result.ok ? 200 : 500, JSON_HEADERS);
							if (result.ok) try {
								codexInvalidate();
							} catch (err) {}
							res.end(JSON.stringify(result));
						} catch (err) {
							res.writeHead(400, JSON_HEADERS);
							res.end(JSON.stringify({
								ok: false,
								error: String(err && err.message || err)
							}));
						}
						return;
					}
					res.writeHead(200, JSON_HEADERS);
					res.end(JSON.stringify(Object.assign({}, readSizeConfig() || {}, {
						version: BUILD_VERSION,
						versionLabel: VERSION_LABEL
					})));
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/wait.json",
				handler: (req, res) => {
					res.writeHead(200, JSON_HEADERS);
					res.end(JSON.stringify({
						ok: true,
						pending: waitState.pending,
						sessionName: waitState.sessionName || ""
					}));
				}
			}));
			let balanceLast = null;
			function aboutPayload(req) {
				const client = clientKindOf(req);
				const hostFile = (() => {
					try {
						return fileURLToPath(import.meta.url);
					} catch (err) {
						return "";
					}
				})();
				const widgetFile = (() => {
					for (const p of WIDGET_FILE_CANDIDATES) try {
						if (fs.existsSync(p)) return p;
					} catch (err) {}
					return "";
				})();
				const dataFiles = [
					["账本（记账）", USAGE_FILE_CANDIDATES],
					["模型注册表", API_FILE_CANDIDATES],
					["泡泡配置", BUBBLE_FILE_CANDIDATES],
					["外观/设置", SIZE_FILE_CANDIDATES],
					["轮次序号", TURN_FILE_CANDIDATES],
					["Codex 缓存", [path.join(DSH_HOME, ".dshw-codex.json")]]
				].map(([label, list]) => {
					const p = firstExisting(list);
					const f = p ? fileFacts(p) : null;
					return {
						label,
						found: !!p,
						path: p ? maskPath(p) : "",
						candidates: (list || []).length,
						bytes: f ? f.bytes : null,
						mtime: f ? f.mtime : null
					};
				});
				let ledger = null;
				try {
					const led = readUsageLedger();
					const sum = daySummary(led, todayKey());
					let days = 0;
					try {
						days = accountingDays(led).length;
					} catch (err) {
						days = Object.keys(led.history || {}).length;
					}
					ledger = {
						days,
						todayPartial: !!(sum && sum.partialDay),
						todaySource: sum && sum.source || "",
						lastObservedAt: sum && sum.lastObservedAt || null,
						needsReview: !!(sum && sum.needsReview)
					};
				} catch (err) {
					ledger = { error: String(err && err.message || err).slice(0, 120) };
				}
				let codex = {
					enabled: false,
					reason: ""
				};
				try {
					codex = {
						enabled: codexStatsOn(),
						reason: codexStatsOn() ? "" : codexDisabledReason(),
						snapAt: codexSnapAt || null,
						ok: !!(codexSnap && codexSnap.ok),
						files: (codexSnap && codexSnap.sessions) != null ? codexSnap.sessions : null,
						skipped: (codexSnap && codexSnap.skipped) != null ? codexSnap.skipped : null,
						deferred: (codexSnap && codexSnap.deferred) != null ? codexSnap.deferred : null
					};
				} catch (err) {}
				return {
					ok: true,
					plugin: {
						name: "dsh-whale-widget",
						version: BUILD_VERSION,
						channel: BUILD_CHANNEL,
						label: VERSION_LABEL,
						hostVersionLiterals: [...String(aboutPayloadSrc()).matchAll(/version: '([\d.]+)'/g)].map((m) => m[1])
					},
					build: {
						host: {
							found: !!hostFile,
							path: maskPath(hostFile),
							bytes: fileFacts(hostFile) ? fileFacts(hostFile).bytes : null,
							mtime: fileFacts(hostFile) ? fileFacts(hostFile).mtime : null
						},
						widget: {
							found: !!widgetFile,
							path: maskPath(widgetFile),
							bytes: fileFacts(widgetFile) ? fileFacts(widgetFile).bytes : null,
							mtime: fileFacts(widgetFile) ? fileFacts(widgetFile).mtime : null
						},
						hostHasDevPaths: (() => {
							try {
								const src = fs.readFileSync(hostFile, "utf8");
								return /["'][A-Za-z]:[\\/]/.test(src);
							} catch (err) {
								return null;
							}
						})()
					},
					runtime: {
						platform: process.platform,
						arch: process.arch,
						node: process.version,
						dsh: dshVersionOf(),
						uptimeSec: Math.round(process.uptime()),
						dataHome: maskPath(DSH_HOME),
						profile: (() => {
							try {
								const m = /profiles[\\/]([^\\/]+)/.exec(hostFile);
								return m ? m[1] : "";
							} catch (err) {
								return "";
							}
						})()
					},
					client,
					data: dataFiles,
					ledger,
					balance: balanceLast,
					codex
				};
			}
			function aboutPayloadSrc() {
				try {
					return fs.readFileSync(fileURLToPath(import.meta.url), "utf8");
				} catch (err) {
					return "";
				}
			}
			let dshVersionCache = null;
			function dshVersionOf() {
				if (dshVersionCache !== null) return dshVersionCache;
				let v = "";
				try {
					v = String(process.env.DSH_CLIENT_VERSION || process.env.DSH_VERSION || "");
				} catch (err) {}
				if (!v) try {
					const roots = [
						process.argv[1],
						process.argv[0],
						process.execPath
					];
					for (const r of roots) {
						if (!r) continue;
						let dir = path.dirname(String(r));
						for (let up = 0; up < 8; up++) {
							try {
								const pj = path.join(dir, "package.json");
								if (fs.existsSync(pj)) {
									const j = JSON.parse(fs.readFileSync(pj, "utf8"));
									const nm = String(j && j.name || "");
									if (nm === "@deepseek-ai/dsh" || nm === "dsh" || nm === "dsh-cli") {
										v = String(j && j.version || "");
										if (v) break;
									}
								}
							} catch (err) {}
							const parent = path.dirname(dir);
							if (parent === dir) break;
							dir = parent;
						}
						if (v) break;
					}
				} catch (err) {}
				dshVersionCache = v || "unknown";
				return dshVersionCache;
			}
			function clientKindOf(req) {
				try {
					const ua = String(req && req.headers && (req.headers["user-agent"] || req.headers["User-Agent"]) || "");
					const electron = /electron/i.test(ua);
					return {
						kind: electron ? "desktop" : "web",
						via: electron ? "ua-electron" : "ua-browser"
					};
				} catch (err) {
					return {
						kind: "unknown",
						via: "error"
					};
				}
			}
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/about.json",
				handler: (req, res) => {
					try {
						res.writeHead(200, JSON_HEADERS);
						res.end(JSON.stringify(aboutPayload(req)));
					} catch (err) {
						res.writeHead(200, JSON_HEADERS);
						res.end(JSON.stringify({
							ok: false,
							error: String(err && err.message || err).slice(0, 160)
						}));
					}
				}
			}));
			function httpsGetJson(url, timeoutMs, hop) {
				return new Promise((resolve, reject) => {
					let done = false;
					const finish = (err, val) => {
						if (done) return;
						done = true;
						if (err) reject(err);
						else resolve(val);
					};
					try {
						const req = https.get(url, {
							timeout: timeoutMs,
							headers: {
								"user-agent": "dsh-whale-widget",
								accept: "application/json"
							}
						}, (res) => {
							const code = res.statusCode;
							const loc = res.headers && res.headers.location;
							if (code >= 300 && code < 400 && loc && (hop || 0) < 3) {
								try {
									res.resume();
								} catch (e) {}
								let next = "";
								try {
									next = new URL(loc, url).toString();
								} catch (e) {
									next = "";
								}
								if (next) {
									httpsGetJson(next, timeoutMs, (hop || 0) + 1).then((v) => finish(null, v), (e) => finish(e));
									return;
								}
							}
							if (code !== 200) {
								try {
									res.resume();
								} catch (e) {}
								finish(/* @__PURE__ */ new Error("HTTP " + code));
								return;
							}
							let body = "";
							res.setEncoding("utf8");
							res.on("data", (c) => {
								body += c;
								if (body.length > 2e5) {
									try {
										req.destroy();
									} catch (e) {}
									finish(/* @__PURE__ */ new Error("响应过大"));
								}
							});
							res.on("end", () => {
								try {
									finish(null, JSON.parse(body));
								} catch (e) {
									finish(/* @__PURE__ */ new Error("响应不是 JSON"));
								}
							});
						});
						req.on("timeout", () => {
							try {
								req.destroy();
							} catch (e) {}
							finish(/* @__PURE__ */ new Error("超时"));
						});
						req.on("error", (e) => finish(e));
					} catch (err) {
						finish(err);
					}
				});
			}
			function npmCliVersion(timeoutMs) {
				return new Promise((resolve, reject) => {
					try {
						exec("npm view dsh-whale-widget version", {
							timeout: timeoutMs,
							windowsHide: true
						}, (err, stdout) => {
							if (err) {
								reject(/* @__PURE__ */ new Error("npm 退出异常"));
								return;
							}
							const lines = String(stdout || "").trim().split(/\r?\n/).filter((x) => x.trim());
							const v = lines.length ? lines[lines.length - 1].trim().replace(/^v/, "") : "";
							if (!/^\d+\.\d+\.\d+/.test(v)) {
								reject(/* @__PURE__ */ new Error("npm 输出里没有版本"));
								return;
							}
							resolve(v);
						});
					} catch (err) {
						reject(err);
					}
				});
			}
			const UPDATE_SOURCES = [
				{
					name: "npmmirror",
					url: "https://registry.npmmirror.com/dsh-whale-widget/latest"
				},
				{
					name: "jsdelivr",
					url: "https://cdn.jsdelivr.net/npm/dsh-whale-widget@latest/package.json"
				},
				{
					name: "unpkg",
					url: "https://unpkg.com/dsh-whale-widget@latest/package.json"
				},
				{
					name: "npmjs",
					url: "https://registry.npmjs.org/dsh-whale-widget/latest"
				},
				{
					name: "npm-cli",
					cli: true
				}
			];
			let updateCheckCache = null;
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/update-check.json",
				handler: async (req, res) => {
					const now = Date.now();
					try {
						if (updateCheckCache && now - updateCheckCache.at < 600 * 1e3) {
							res.writeHead(200, JSON_HEADERS);
							res.end(JSON.stringify(updateCheckCache.payload));
							return;
						}
					} catch (err) {}
					let payload = null;
					const results = await Promise.all(UPDATE_SOURCES.map(async (src) => {
						const attempt = async () => {
							const t0 = Date.now();
							if (src.cli) return {
								v: await npmCliVersion(8e3),
								ms: Date.now() - t0
							};
							const j = await httpsGetJson(src.url, 5e3, 0);
							const latest = String(j && j.version || "");
							if (!latest) throw new Error("返回里没有 version");
							return {
								v: latest,
								ms: Date.now() - t0
							};
						};
						try {
							const a = await attempt();
							return {
								ok: true,
								name: src.name,
								latest: a.v
							};
						} catch (err1) {
							if (!!(err1 && /超时/.test(String(err1.message || "")))) return {
								ok: false,
								name: src.name,
								why: String(err1 && err1.message || err1).slice(0, 40)
							};
							try {
								const a2 = await attempt();
								return {
									ok: true,
									name: src.name,
									latest: a2.v
								};
							} catch (err2) {
								return {
									ok: false,
									name: src.name,
									why: String(err2 && err2.message || err2).slice(0, 40)
								};
							}
						}
					}));
					const hit = results.filter((r) => r.ok)[0];
					if (hit) payload = {
						ok: true,
						current: BUILD_VERSION,
						channel: BUILD_CHANNEL,
						latest: hit.latest,
						hasUpdate: hit.latest !== BUILD_VERSION,
						source: hit.name
					};
					else payload = {
						ok: false,
						current: BUILD_VERSION,
						error: results.map((r) => r.name + "：" + r.why).join("；"),
						tried: UPDATE_SOURCES.map((s) => s.name)
					};
					try {
						updateCheckCache = {
							at: now,
							payload
						};
					} catch (err) {}
					res.writeHead(200, JSON_HEADERS);
					res.end(JSON.stringify(payload));
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/usage-records.json",
				handler: async (req, res) => {
					try {
						res.writeHead(200, JSON_HEADERS);
						res.end(JSON.stringify(usageRecordsPayload()));
					} catch (err) {
						res.writeHead(200, JSON_HEADERS);
						res.end(JSON.stringify({
							ok: false,
							error: String(err && err.message || err)
						}));
					}
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/balance-adjustments.json",
				handler: async (req, res) => {
					try {
						const targetIds = new URL(req.url || "/", "http://localhost").searchParams.getAll("modelId");
						const targetModelId = targetIds.length === 1 ? targetIds[0] : null;
						if (targetModelId !== API_BUILTIN_ID || !canAdjustBuiltinBalance(apiModelById(targetModelId))) {
							const error = /* @__PURE__ */ new Error("余额校正仅支持 DeepSeek（内置），请从该模型的设置菜单进入");
							error.status = 403;
							throw error;
						}
						if (req.method === "PUT") {
							const input = JSON.parse(await readBodyMax(req, 8192));
							if (!input || typeof input !== "object") throw new Error("校正内容无效");
							if (input.modelId !== targetModelId) {
								const error = /* @__PURE__ */ new Error("校正请求的模型不匹配，仅支持 DeepSeek（内置）");
								error.status = 403;
								throw error;
							}
							if (input.day === todayKey()) {
								const fresh = await getBalance(true);
								if (!fresh.ok || fresh.stale) {
									res.writeHead(503, JSON_HEADERS);
									res.end(JSON.stringify({
										ok: false,
										error: "暂时无法刷新余额，请稍后再保存校正"
									}));
									return;
								}
							}
							const led = readUsageLedger();
							const summary = reconcileBalance(led, input);
							if (!writeUsageLedger(led)) throw new Error("校正保存失败，请检查 DSH 数据目录写入权限");
							balanceCache = null;
							res.writeHead(200, JSON_HEADERS);
							res.end(JSON.stringify({
								ok: true,
								summary
							}));
							return;
						}
						if (req.method !== "GET" && req.method !== void 0) {
							res.writeHead(405, {
								...JSON_HEADERS,
								Allow: "GET, PUT"
							});
							res.end(JSON.stringify({
								ok: false,
								error: "不支持的请求方法"
							}));
							return;
						}
						const fresh = await getBalance(true);
						const led = readUsageLedger();
						const days = accountingDays(led).sort().reverse().map((day) => balanceSummary(led, day));
						res.writeHead(200, JSON_HEADERS);
						res.end(JSON.stringify({
							ok: true,
							days,
							today: todayKey(),
							fresh: !!fresh.ok && !fresh.stale,
							error: !fresh.ok || fresh.stale ? fresh.error || "余额暂未刷新" : null
						}));
					} catch (err) {
						res.writeHead(err.status || 400, JSON_HEADERS);
						res.end(JSON.stringify({
							ok: false,
							error: String(err && err.message || err).slice(0, 240)
						}));
					}
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/usage-settings.json",
				handler: async (req, res) => {
					try {
						if (req.method === "PUT" || req.method === "POST") {
							const body = await readBody(req);
							const parsed = JSON.parse(body || "{}");
							if (!parsed || typeof parsed !== "object") throw new Error("bad body");
							const result = writeUsageSettings(parsed);
							res.writeHead(result.ok ? 200 : 400, JSON_HEADERS);
							res.end(JSON.stringify(result));
							return;
						}
						res.writeHead(200, JSON_HEADERS);
						res.end(JSON.stringify({
							ok: true,
							settings: readUsageSettings()
						}));
					} catch (err) {
						res.writeHead(400, JSON_HEADERS);
						res.end(JSON.stringify({
							ok: false,
							error: String(err && err.message || err)
						}));
					}
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/api-models.json",
				handler: async (req, res) => {
					try {
						if (req.method === "PUT" || req.method === "POST") {
							const body = await readBody(req);
							const parsed = JSON.parse(body || "{}");
							const action = String(parsed && parsed.action || "save");
							if (action === "delete") {
								const r = apiDeleteModel(parsed.id);
								const list = await apiModelsPayload();
								res.writeHead(r.ok ? 200 : 400, JSON_HEADERS);
								res.end(JSON.stringify({
									...r,
									models: list.models
								}));
								return;
							}
							if (action === "probe") {
								const pr = await apiProbeModel(apiModelById(parsed.id));
								res.writeHead(200, JSON_HEADERS);
								res.end(JSON.stringify(pr));
								return;
							}
							if (action === "set-key" || action === "delete-key") {
								const ref = String(parsed.keyRef || "").trim();
								if (!ref) throw new Error("bad keyRef");
								const svc = ctx.credentials;
								if (action === "set-key") await svc.set(ref, String(parsed.keyValue || ""));
								else if (typeof svc.unset === "function") await svc.unset(ref);
								else await svc.deleteRecord(ref);
								res.writeHead(200, JSON_HEADERS);
								res.end(JSON.stringify({ ok: true }));
								return;
							}
							if (action === "model-settings") {
								const r = writeUsageSettings({ modelSettings: {
									id: String(parsed.id || ""),
									alert: parsed.alert,
									budget: parsed.budget,
									quota: parsed.quota
								} });
								res.writeHead(r.ok ? 200 : 400, JSON_HEADERS);
								res.end(JSON.stringify(r));
								return;
							}
							const r = await apiSaveModel({
								...parsed.model || parsed,
								keyValue: parsed.keyValue
							});
							const list2 = await apiModelsPayload();
							res.writeHead(r.ok ? 200 : 400, JSON_HEADERS);
							res.end(JSON.stringify({
								...r,
								models: list2.models
							}));
							return;
						}
						const payload = await apiModelsPayload();
						res.writeHead(200, JSON_HEADERS);
						res.end(JSON.stringify(payload));
					} catch (err) {
						res.writeHead(400, JSON_HEADERS);
						res.end(JSON.stringify({
							ok: false,
							error: String(err && err.message || err).slice(0, 200)
						}));
					}
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/roles.json",
				handler: async (req, res) => {
					if (req.method === "POST" || req.method === "PUT") {
						try {
							const body = await readBodyMax(req, 30 * 1024 * 1024);
							const parsed = JSON.parse(body);
							const name = String(parsed.name || "").trim().slice(0, 20) || "新角色";
							const image = String(parsed.image || "");
							const m = /^data:image\/(png|jpeg|webp|gif);base64,([A-Za-z0-9+/=]+)$/.exec(image);
							if (!m) {
								res.writeHead(400, JSON_HEADERS);
								res.end(JSON.stringify({
									ok: false,
									error: "invalid image data"
								}));
								return;
							}
							const buf = Buffer.from(m[2], "base64");
							if (buf.length < 8 || buf.length > 20 * 1024 * 1024) {
								res.writeHead(400, JSON_HEADERS);
								res.end(JSON.stringify({
									ok: false,
									error: "image too large"
								}));
								return;
							}
							const fmt = (parsed.format === "gif" ? "gif" : parsed.format === "apng" ? "apng" : null) || (m[1] === "gif" ? "gif" : "png");
							const id = "role_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
							const dir = pickRoleDir();
							fs.writeFileSync(path.join(dir, id + "." + roleFileExt(fmt)), buf);
							const index = readRolesIndex();
							index.roles.push({
								id,
								name,
								format: fmt,
								pinnedAt: null,
								createdAt: Date.now()
							});
							writeRolesIndex(index);
							res.writeHead(200, JSON_HEADERS);
							res.end(JSON.stringify(rolesPayload()));
						} catch (err) {
							res.writeHead(400, JSON_HEADERS);
							res.end(JSON.stringify({
								ok: false,
								error: String(err && err.message || err).slice(0, 200)
							}));
						}
						return;
					}
					res.writeHead(200, JSON_HEADERS);
					res.end(JSON.stringify(rolesPayload()));
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/role-pin.json",
				handler: async (req, res) => {
					try {
						const body = await readBodyMax(req, 8192);
						const parsed = JSON.parse(body);
						const { index, role } = roleIndexFind(String(parsed.id || ""));
						if (!role) {
							res.writeHead(404, JSON_HEADERS);
							res.end(JSON.stringify({
								ok: false,
								error: "role not found"
							}));
							return;
						}
						role.pinnedAt = parsed.pinned === true ? Date.now() : null;
						writeRolesIndex(index);
						res.writeHead(200, JSON_HEADERS);
						res.end(JSON.stringify(rolesPayload()));
					} catch (err) {
						res.writeHead(400, JSON_HEADERS);
						res.end(JSON.stringify({
							ok: false,
							error: String(err && err.message || err).slice(0, 200)
						}));
					}
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/role-delete.json",
				handler: async (req, res) => {
					try {
						const body = await readBodyMax(req, 8192);
						const parsed = JSON.parse(body);
						const id = String(parsed.id || "");
						if (id === ROLE_DEFAULT_ID) {
							res.writeHead(400, JSON_HEADERS);
							res.end(JSON.stringify({
								ok: false,
								error: "cannot delete default role"
							}));
							return;
						}
						const { index, role } = roleIndexFind(id);
						if (!role) {
							res.writeHead(404, JSON_HEADERS);
							res.end(JSON.stringify({
								ok: false,
								error: "role not found"
							}));
							return;
						}
						const p = roleFilePath(id, role.format === "gif" || role.format === "apng" ? role.format : "png");
						index.roles = index.roles.filter((r) => r.id !== id);
						writeRolesIndex(index);
						if (p) try {
							fs.unlinkSync(p);
						} catch (err) {}
						res.writeHead(200, JSON_HEADERS);
						res.end(JSON.stringify(rolesPayload()));
					} catch (err) {
						res.writeHead(400, JSON_HEADERS);
						res.end(JSON.stringify({
							ok: false,
							error: String(err && err.message || err).slice(0, 200)
						}));
					}
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/role-image.png",
				handler: (req, res) => {
					try {
						const id = roleIdFromUrl(req.url);
						const p = roleImagePath(id);
						if (!p) throw new Error("bad role id");
						const bytes = fs.readFileSync(p);
						const { role } = roleIndexFind(id);
						const mime = role && role.format === "gif" ? "image/gif" : "image/png";
						res.writeHead(200, {
							"Content-Type": mime,
							"Cache-Control": "no-store",
							"Content-Length": String(bytes.length)
						});
						res.end(bytes);
					} catch (err) {
						res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
						res.end("role image unavailable");
					}
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/audio.json",
				handler: async (req, res) => {
					if (req.method === "POST" || req.method === "PUT") {
						try {
							const body = await readBodyMax(req, 8 * 1024 * 1024);
							const parsed = JSON.parse(body);
							const action = parsed.action;
							const index = readAudioIndex();
							if (action === "upload-fragment") {
								const name = String(parsed.name || "").trim().slice(0, 40) || "未命名音频";
								const audio = String(parsed.audio || "");
								const m = /^data:audio\/wav;base64,([A-Za-z0-9+/=]+)$/.exec(audio);
								if (!m) {
									res.writeHead(400, JSON_HEADERS);
									res.end(JSON.stringify({
										ok: false,
										error: "invalid wav data"
									}));
									return;
								}
								const buf = Buffer.from(m[1], "base64");
								if (buf.length < 44 || buf.length > 8 * 1024 * 1024) {
									res.writeHead(400, JSON_HEADERS);
									res.end(JSON.stringify({
										ok: false,
										error: "audio too large"
									}));
									return;
								}
								const id = "audio_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
								fs.writeFileSync(path.join(pickAudioDir(), id + ".wav"), buf);
								index.fragments.push({
									id,
									name,
									createdAt: Date.now()
								});
								writeAudioIndex(index);
								res.writeHead(200, JSON_HEADERS);
								res.end(JSON.stringify({
									ok: true,
									id,
									fragments: audioFragmentsPayload()
								}));
								return;
							}
							if (action === "save-group") {
								const id = String(parsed.id || "");
								const name = String(parsed.name || "").trim().slice(0, 20) || "未命名音效组";
								const press = String(parsed.press ?? "");
								const release = String(parsed.release ?? "");
								const frags = audioFragmentsPayload().map((f) => f.id);
								const validPress = press === "" ? "" : frags.includes(press) ? press : PRESET_GROUPS.duck.press;
								const validRelease = release === "" ? "" : frags.includes(release) ? release : PRESET_GROUPS.duck.release;
								if (id && index.groups.some((g) => g.id === id)) {
									const g = index.groups.find((x) => x.id === id);
									g.name = name;
									g.press = validPress;
									g.release = validRelease;
								} else {
									const gid = "group_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
									index.groups.push({
										id: gid,
										name,
										press: validPress,
										release: validRelease,
										pinnedAt: null,
										createdAt: Date.now()
									});
								}
								writeAudioIndex(index);
								res.writeHead(200, JSON_HEADERS);
								res.end(JSON.stringify({
									ok: true,
									groups: audioGroupsPayload()
								}));
								return;
							}
							if (action === "delete-group") {
								const id = String(parsed.id || "");
								if (PRESET_GROUPS[id]) {
									res.writeHead(400, JSON_HEADERS);
									res.end(JSON.stringify({
										ok: false,
										error: "cannot delete preset group"
									}));
									return;
								}
								index.groups = index.groups.filter((g) => g.id !== id);
								writeAudioIndex(index);
								res.writeHead(200, JSON_HEADERS);
								res.end(JSON.stringify({
									ok: true,
									groups: audioGroupsPayload()
								}));
								return;
							}
							if (action === "delete-fragment") {
								const id = String(parsed.id || "");
								if (PRESET_FRAGMENTS[id]) {
									res.writeHead(400, JSON_HEADERS);
									res.end(JSON.stringify({
										ok: false,
										error: "cannot delete preset fragment"
									}));
									return;
								}
								index.fragments = index.fragments.filter((f) => f.id !== id);
								writeAudioIndex(index);
								const p = audioFragmentPath(id);
								if (p) try {
									fs.unlinkSync(p);
								} catch (err) {}
								res.writeHead(200, JSON_HEADERS);
								res.end(JSON.stringify({
									ok: true,
									fragments: audioFragmentsPayload(),
									groups: audioGroupsPayload()
								}));
								return;
							}
							if (action === "pin-group") {
								const id = String(parsed.id || "");
								const g = index.groups.find((x) => x.id === id);
								if (!g) {
									res.writeHead(404, JSON_HEADERS);
									res.end(JSON.stringify({
										ok: false,
										error: "group not found"
									}));
									return;
								}
								g.pinnedAt = parsed.pinned === true ? Date.now() : null;
								writeAudioIndex(index);
								res.writeHead(200, JSON_HEADERS);
								res.end(JSON.stringify({
									ok: true,
									groups: audioGroupsPayload()
								}));
								return;
							}
							res.writeHead(400, JSON_HEADERS);
							res.end(JSON.stringify({
								ok: false,
								error: "unknown action"
							}));
						} catch (err) {
							res.writeHead(400, JSON_HEADERS);
							res.end(JSON.stringify({
								ok: false,
								error: String(err && err.message || err).slice(0, 200)
							}));
						}
						return;
					}
					res.writeHead(200, JSON_HEADERS);
					res.end(JSON.stringify(audioPayload()));
				}
			}));
			const audioFragmentHandler = (req, res) => {
				try {
					const id = audioIdFromUrl(req.url);
					const bytes = loadAudioFragmentBytes(id);
					if (!bytes) throw new Error("bad fragment id");
					const mime = fragmentMime(id);
					res.writeHead(200, {
						"Content-Type": mime,
						"Cache-Control": "no-store",
						"Content-Length": String(bytes.length)
					});
					res.end(bytes);
				} catch (err) {
					res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
					res.end("audio fragment unavailable");
				}
			};
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/audio-fragment",
				handler: audioFragmentHandler
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/audio-fragment.wav",
				handler: audioFragmentHandler
			}));
			function fragmentMime(fragId) {
				const f = PRESET_FRAGMENTS[fragId];
				return f && f.mime || "audio/wav";
			}
			function loadSound(candidates) {
				for (const p of candidates) try {
					const bytes = fs.readFileSync(p);
					if (bytes && bytes.length > 0) return bytes;
				} catch (err) {}
				return null;
			}
			function serveSound(req, res, candidates) {
				const bytes = loadSound(candidates);
				if (!bytes) {
					res.writeHead(404, {
						"Content-Type": "text/plain; charset=utf-8",
						"Cache-Control": "no-store"
					});
					res.end("sound unavailable");
					return;
				}
				res.writeHead(200, {
					"Content-Type": "audio/mpeg",
					"Cache-Control": "no-store",
					"Content-Length": String(bytes.length)
				});
				res.end(bytes);
			}
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/sound/press.mp3",
				handler: (req, res) => {
					const set = SOUND_SETS[soundSetFromUrl(req.url)] || SOUND_SETS.duck;
					const setName = soundSetFromUrl(req.url);
					if (setName && !SOUND_SETS[setName]) {
						const fragId = groupFragmentId(setName, "press");
						if (fragId === "") {
							res.writeHead(204, { "Cache-Control": "no-store" });
							res.end();
							return;
						}
						const bytes = loadAudioFragmentBytes(fragId);
						if (bytes) {
							res.writeHead(200, {
								"Content-Type": fragmentMime(fragId),
								"Cache-Control": "no-store",
								"Content-Length": String(bytes.length)
							});
							res.end(bytes);
							return;
						}
					}
					serveSound(req, res, set.press);
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/sound/release.mp3",
				handler: (req, res) => {
					const set = SOUND_SETS[soundSetFromUrl(req.url)] || SOUND_SETS.duck;
					const setName = soundSetFromUrl(req.url);
					if (setName && !SOUND_SETS[setName]) {
						const fragId = groupFragmentId(setName, "release");
						if (fragId === "") {
							res.writeHead(204, { "Cache-Control": "no-store" });
							res.end();
							return;
						}
						const bytes = loadAudioFragmentBytes(fragId);
						if (bytes) {
							res.writeHead(200, {
								"Content-Type": fragmentMime(fragId),
								"Cache-Control": "no-store",
								"Content-Length": String(bytes.length)
							});
							res.end(bytes);
							return;
						}
					}
					serveSound(req, res, set.release);
				}
			}));
			function pickBubbleImgDir() {
				for (const p of BUBBLE_IMG_DIR_CANDIDATES) try {
					fs.mkdirSync(p, { recursive: true });
					fs.accessSync(p, fs.constants.W_OK);
					return p;
				} catch (err) {}
				return BUBBLE_IMG_DIR_CANDIDATES[0];
			}
			function defaultBubbleImgIndex() {
				return {
					version: 1,
					images: []
				};
			}
			function readBubbleImgIndex() {
				try {
					const parsed = JSON.parse(fs.readFileSync(path.join(pickBubbleImgDir(), BUBBLE_IMG_INDEX_NAME), "utf8"));
					if (parsed && Array.isArray(parsed.images)) return parsed;
				} catch (err) {}
				return defaultBubbleImgIndex();
			}
			function writeBubbleImgIndex(index) {
				try {
					fs.writeFileSync(path.join(pickBubbleImgDir(), BUBBLE_IMG_INDEX_NAME), JSON.stringify(index, null, 2), "utf8");
					return true;
				} catch (err) {
					return false;
				}
			}
			function bubbleImgPayload() {
				const index = readBubbleImgIndex();
				const seen = {};
				index.images.forEach((im) => {
					seen[im.id] = 1;
				});
				return {
					ok: true,
					images: DEFAULT_BUBBLE_IMGS.filter((d) => !seen[d.id]).map((d) => ({
						id: d.id,
						name: String(d.name || d.id),
						format: d.format === "gif" ? "gif" : "png",
						url: "/dsh-whale/bubble-img.png?id=" + encodeURIComponent(d.id),
						createdAt: null,
						builtin: true
					})).concat(index.images.slice().sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0)).map((im) => ({
						id: im.id,
						name: String(im.name || im.id),
						format: im.format === "gif" ? "gif" : "png",
						url: "/dsh-whale/bubble-img.png?id=" + encodeURIComponent(im.id),
						createdAt: im.createdAt || null
					})))
				};
			}
			function bubbleImgIdFromUrl(url) {
				try {
					const q = String(url || "").split("?")[1] || "";
					const m = /(?:^|&)id=([^&]+)/.exec(q);
					return m ? decodeURIComponent(m[1]) : "";
				} catch (err) {
					return "";
				}
			}
			function loadBubbleConfig() {
				for (const p of BUBBLE_FILE_CANDIDATES) try {
					const parsed = JSON.parse(fs.readFileSync(p, "utf8"));
					if (parsed && parsed.v === 1) return parsed;
				} catch (err) {}
				return null;
			}
			const FRAME_SVG_TAGS = [
				"path",
				"ellipse",
				"circle",
				"rect",
				"polygon",
				"polyline",
				"g"
			];
			const FRAME_SVG_ATTRS = [
				"d",
				"points",
				"cx",
				"cy",
				"r",
				"rx",
				"ry",
				"x",
				"y",
				"width",
				"height",
				"fill",
				"stroke",
				"stroke-width",
				"stroke-dasharray",
				"stroke-linejoin",
				"stroke-linecap",
				"transform",
				"opacity",
				"fill-opacity",
				"stroke-opacity"
			];
			function frameColorOk(v, def) {
				const s = String(v == null ? "" : v).trim();
				if (/^#[0-9a-fA-F]{3}$/.test(s) || /^#[0-9a-fA-F]{6}$/.test(s)) return s;
				if (/^rgba?\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*(,\s*(0|1|0?\.\d+)\s*)?\)$/.test(s)) return s;
				if (s === "transparent" || s === "none") return s;
				return def;
			}
			function frameNumIn(v, def, min, max) {
				const n = Number(v);
				let x = isFinite(n) ? n : def;
				if (typeof min === "number" && x < min) x = min;
				if (typeof max === "number" && x > max) x = max;
				return Math.round(x * 1e3) / 1e3;
			}
			function frameSvgSanitize(code) {
				let s = String(code == null ? "" : code).slice(0, 8e3);
				if (!s) return "";
				s = s.replace(/<\s*(script|foreignObject|style|iframe|image|use|animate|set)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, "");
				s = s.replace(/<\s*(script|foreignObject|style|iframe|image|use|animate|set)\b[^>]*\/?>/gi, "");
				s = s.replace(/<\s*\/?\s*([A-Za-z][\w:-]*)((?:[^>"']|"[^"]*"|'[^']*')*)\/?>/g, (m0, tag, attrs) => {
					const t = String(tag);
					if (FRAME_SVG_TAGS.indexOf(t) < 0) return "";
					const closing = /^<\s*\//.test(m0);
					const selfClose = /\/\s*>$/.test(m0);
					let out = "<" + (closing ? "/" : "") + t;
					if (!closing) {
						const re = /([A-Za-z][\w:-]*)\s*=\s*("([^"]*)"|'([^']*)')/g;
						let m;
						let kept = 0;
						while (m = re.exec(attrs)) {
							const name = String(m[1]).toLowerCase();
							const val = String(m[3] !== void 0 ? m[3] : m[4]);
							if (FRAME_SVG_ATTRS.indexOf(name) < 0) continue;
							if (/javascript:|url\s*\(|expression\s*\(/i.test(val)) continue;
							if (/[<>]/.test(val)) continue;
							out += " " + name + "=\"" + val.replace(/"/g, "&quot;") + "\"";
							kept++;
						}
					}
					return out + (selfClose && !closing ? "/>" : ">");
				});
				s = s.replace(/[^<>]+(?=<|$)/g, "");
				return s;
			}
			function frameSanitizeOne(raw, idx) {
				const s = raw && typeof raw === "object" ? raw : {};
				let id = String(s.id == null ? "" : s.id).trim().slice(0, 64);
				if (!id) id = "frame_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 6);
				const slotsIn = s.slots && typeof s.slots === "object" ? s.slots : {};
				function slot(kind) {
					const d = slotsIn[kind] && typeof slotsIn[kind] === "object" ? slotsIn[kind] : {};
					const paint = d.paint && typeof d.paint === "object" ? d.paint : {};
					const out = {
						dx: frameNumIn(d.dx, 0, -1026, 1026),
						dy: frameNumIn(d.dy, 0, -700, 700),
						scale: frameNumIn(d.scale, 1, .2, 4),
						kind: d.kind === "image" ? "image" : "svg",
						svgPreset: [
							"classic",
							"roundrect",
							"zigzag",
							"custom"
						].indexOf(String(d.svgPreset)) >= 0 ? String(d.svgPreset) : "classic",
						svgCode: frameSvgSanitize(d.svgCode),
						imgId: String(d.imgId == null ? "" : d.imgId).slice(0, 64),
						imgScale: frameNumIn(d.imgScale, 1, .1, 6),
						imgOpacity: frameNumIn(d.imgOpacity, 1, 0, 1),
						paint: {
							bgOn: paint.bgOn === void 0 ? true : paint.bgOn !== false,
							bg: frameColorOk(paint.bg, "#FFFFFF"),
							bgAlpha: frameNumIn(paint.bgAlpha, 1, 0, 1),
							lineOn: paint.lineOn === void 0 ? true : paint.lineOn !== false,
							line: frameColorOk(paint.line, "#203170"),
							lineW: frameNumIn(paint.lineW, 18, 0, 120),
							lineAlpha: frameNumIn(paint.lineAlpha, 1, 0, 1),
							dashOn: paint.dashOn === true,
							dash: /^[0-9][0-9.,\s]*$/.test(String(paint.dash == null ? "" : paint.dash).trim()) ? String(paint.dash).trim().slice(0, 40) : "0",
							cap: [
								"butt",
								"square",
								"round"
							].indexOf(String(paint.cap)) >= 0 ? String(paint.cap) : "round",
							join: [
								"miter",
								"bevel",
								"round"
							].indexOf(String(paint.join)) >= 0 ? String(paint.join) : "round"
						}
					};
					if (kind === "small1" || kind === "small2") out.on = d.on === void 0 ? true : d.on !== false;
					return out;
				}
				const safe = s.safe && typeof s.safe === "object" ? s.safe : {};
				const w = frameNumIn(safe.w, 646, 40, 1026);
				const h = frameNumIn(safe.h, 400, 40, 700);
				return {
					id,
					name: String(s.name == null ? "" : s.name).trim().slice(0, 24) || "泡泡框" + (idx + 1),
					builtin: s.builtin === true,
					pinned: Math.round(frameNumIn(s.pinned, 0, 0, 9999)),
					createdAt: Math.round(frameNumIn(s.createdAt, Date.now(), 0, 0x38d7ea4c68000)),
					textColor: frameColorOk(s.textColor, ""),
					safe: {
						x: frameNumIn(safe.x, 190, 0, 1026 - w),
						y: frameNumIn(safe.y, 90, 0, 700 - h),
						w,
						h
					},
					slots: {
						big: slot("big"),
						small1: slot("small1"),
						small2: slot("small2")
					}
				};
			}
			function framesSanitize(list, defId) {
				const arr = Array.isArray(list) ? list.slice(0, 50) : [];
				const out = [];
				for (let i = 0; i < arr.length; i++) {
					const f = frameSanitizeOne(arr[i], i);
					if (f.id === "frame_classic") {
						f.builtin = true;
						f.name = "经典（内置）";
						continue;
					}
					out.push(f);
				}
				let def = String(defId == null ? "" : defId).slice(0, 64);
				if (!out.some((x) => x.id === def)) def = "frame_classic";
				return {
					frames: out,
					defaultFrameId: def
				};
			}
			function itemsSanitizeFrames(items) {
				const list = Array.isArray(items) ? items : [];
				const cleanOne = (obj) => {
					if (!obj || typeof obj !== "object") return obj;
					const out = obj;
					if (typeof out.frameId === "string") out.frameId = out.frameId.slice(0, 64);
					else delete out.frameId;
					const ov = out.frameOverride;
					if (ov && typeof ov === "object") {
						const keep = {};
						for (const slot of [
							"big",
							"small1",
							"small2"
						]) {
							const raw = ov[slot];
							if (!raw || typeof raw !== "object") continue;
							const p = {};
							for (const k of [
								"bgOn",
								"bg",
								"bgAlpha",
								"lineOn",
								"line",
								"lineW",
								"lineAlpha",
								"dashOn",
								"dash",
								"cap",
								"join"
							]) if (Object.prototype.hasOwnProperty.call(raw, k)) p[k] = raw[k];
							const norm = frameSanitizeOne({ slots: { [slot]: { paint: p } } }, 0).slots[slot].paint;
							const only = {};
							for (const k of Object.keys(p)) if (Object.prototype.hasOwnProperty.call(norm, k)) only[k] = norm[k];
							keep[slot] = only;
						}
						if (Object.keys(keep).length) out.frameOverride = keep;
						else delete out.frameOverride;
					} else delete out.frameOverride;
					return out;
				};
				for (const it of list) {
					if (!it || typeof it !== "object") continue;
					cleanOne(it);
					if (it.kind === "choice" && Array.isArray(it.options)) {
						for (const o of it.options) if (o) {
							cleanOne(o);
							if (o.item) cleanOne(o.item);
						}
					}
				}
				return list;
			}
			function writeBubbleConfig(cfg) {
				const body = JSON.stringify(cfg, null, 2);
				for (const p of BUBBLE_FILE_CANDIDATES) try {
					fs.writeFileSync(p, body, "utf8");
					return true;
				} catch (err) {}
				return false;
			}
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/bubble.json",
				handler: async (req, res) => {
					try {
						if (req.method === "POST" || req.method === "PUT") {
							const body = await readBodyMax(req, 512 * 1024);
							const parsed = JSON.parse(body);
							if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.items) || !Array.isArray(parsed.lib)) {
								res.writeHead(400, JSON_HEADERS);
								res.end(JSON.stringify({
									ok: false,
									error: "invalid bubble config"
								}));
								return;
							}
							const cfg = {
								v: 1,
								items: itemsSanitizeFrames(parsed.items),
								lib: parsed.lib,
								tapAdvance: parsed.tapAdvance === true
							};
							if (Array.isArray(parsed.frames)) {
								const fr = framesSanitize(parsed.frames, parsed.defaultFrameId);
								cfg.frames = fr.frames;
								cfg.defaultFrameId = fr.defaultFrameId;
							}
							writeBubbleConfig(cfg);
							res.writeHead(200, JSON_HEADERS);
							res.end(JSON.stringify({
								ok: true,
								config: cfg
							}));
							return;
						}
						const cfg = loadBubbleConfig();
						res.writeHead(200, JSON_HEADERS);
						res.end(JSON.stringify({
							ok: true,
							config: cfg
						}));
					} catch (err) {
						res.writeHead(400, JSON_HEADERS);
						res.end(JSON.stringify({
							ok: false,
							error: String(err && err.message || err).slice(0, 200)
						}));
					}
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/bubble-imgs.json",
				handler: (req, res) => {
					res.writeHead(200, JSON_HEADERS);
					res.end(JSON.stringify(bubbleImgPayload()));
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/bubble-img-upload.json",
				handler: async (req, res) => {
					try {
						const body = await readBodyMax(req, 10 * 1024 * 1024);
						const parsed = JSON.parse(body);
						const action = parsed && parsed.action;
						const index = readBubbleImgIndex();
						if (action === "upload") {
							const name = String(parsed.name || "").trim().slice(0, 40) || "";
							const data = String(parsed.data || "");
							const m = /^data:image\/(png|gif);base64,([A-Za-z0-9+/=]+)$/.exec(data);
							if (!m) {
								res.writeHead(400, JSON_HEADERS);
								res.end(JSON.stringify({
									ok: false,
									error: "invalid image data"
								}));
								return;
							}
							const format = m[1] === "gif" ? "gif" : "png";
							const buf = Buffer.from(m[2], "base64");
							if (buf.length < 64 || buf.length > 8 * 1024 * 1024) {
								res.writeHead(400, JSON_HEADERS);
								res.end(JSON.stringify({
									ok: false,
									error: "image too large"
								}));
								return;
							}
							const id = "bimg_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 8);
							fs.writeFileSync(path.join(pickBubbleImgDir(), id + "." + format), buf);
							index.images.push({
								id,
								name,
								format,
								createdAt: Date.now()
							});
							writeBubbleImgIndex(index);
							res.writeHead(200, JSON_HEADERS);
							res.end(JSON.stringify(bubbleImgPayload()));
							return;
						}
						if (action === "delete") {
							const id = String(parsed.id || "");
							const img = index.images.find((x) => x.id === id);
							if (!img) {
								res.writeHead(404, JSON_HEADERS);
								res.end(JSON.stringify({
									ok: false,
									error: "image not found"
								}));
								return;
							}
							index.images = index.images.filter((x) => x.id !== id);
							writeBubbleImgIndex(index);
							const ext = img.format === "gif" ? "gif" : "png";
							try {
								fs.unlinkSync(path.join(pickBubbleImgDir(), id + "." + ext));
							} catch (err) {}
							res.writeHead(200, JSON_HEADERS);
							res.end(JSON.stringify(bubbleImgPayload()));
							return;
						}
						res.writeHead(400, JSON_HEADERS);
						res.end(JSON.stringify({
							ok: false,
							error: "unknown action"
						}));
					} catch (err) {
						res.writeHead(400, JSON_HEADERS);
						res.end(JSON.stringify({
							ok: false,
							error: String(err && err.message || err).slice(0, 200)
						}));
					}
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/bubble-img.png",
				handler: (req, res) => {
					try {
						const id = bubbleImgIdFromUrl(req.url);
						const img = readBubbleImgIndex().images.find((x) => x.id === id);
						if (img) {
							const ext = img.format === "gif" ? "gif" : "png";
							const bytes = fs.readFileSync(path.join(pickBubbleImgDir(), id + "." + ext));
							res.writeHead(200, {
								"Content-Type": img.format === "gif" ? "image/gif" : "image/png",
								"Cache-Control": "no-store",
								"Content-Length": String(bytes.length)
							});
							res.end(bytes);
							return;
						}
						const def = DEFAULT_BUBBLE_IMGS.find((x) => x.id === id);
						if (def) {
							const bytes = loadBuiltinBubbleImgBytes(def);
							if (bytes) {
								res.writeHead(200, {
									"Content-Type": def.format === "gif" ? "image/gif" : "image/png",
									"Cache-Control": "no-store",
									"Content-Length": String(bytes.length)
								});
								res.end(bytes);
								return;
							}
						}
						throw new Error("bad image id");
					} catch (err) {
						res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
						res.end("bubble image unavailable");
					}
				}
			}));
			disposers.push(registerRoute({
				kind: "exact",
				path: "/dsh-whale/widget.js",
				handler: (req, res) => {
					res.writeHead(200, {
						"Content-Type": "application/javascript; charset=utf-8",
						"Cache-Control": "no-store"
					});
					res.end([
						loadWidgetJs(),
						loadWidgetAssetJs("whale-girl-client.js"),
						loadWidgetAssetJs("whale-widget-local.js")
					].join("\n"));
				}
			}));
			disposers.push(ctx.webServer.tapIndex((html) => {
				if (html.indexOf("/dsh-whale/widget.js") !== -1) return html;
				const tag = "<script defer src=\"/dsh-whale/widget.js\"><\/script>";
				if (html.indexOf("</body>") !== -1) return html.replace("</body>", "<script defer src=\"/dsh-whale/widget.js\"><\/script></body>");
				return html + tag;
			}));
			ctx.effect(() => () => {
				for (const d of disposers) try {
					d();
				} catch (err) {}
			});
		});
	}
};
whaleWidget.name;
const apply$1 = whaleWidget.apply;
//#endregion
//#region lib/types/beautify-assets.js
/**
* Static asset route for artwork that used to be inlined as base64.
*
* The client bundle is served as a single `lib/client.js`; anything embedded
* there is parsed by the page before first paint. Cursor artwork alone was
* 525KB of base64 (10 WebP data URIs), and the wallpaper sets were another
* ~2.8MB. Those are plain files, so they belong on disk and over HTTP — the
* page then fetches only the ones a session actually uses.
*
* Scope is deliberately narrow: this serves `assets/**` of this package and
* nothing else. Every request is resolved against ASSET_ROOT and rejected if
* the real path escapes it, because the route is reachable without the page
* token (`/plugins/*` is unauthenticated, and so is this — matching how the
* whale widget already serves its media).
*/
/** Request path prefix; the client builds URLs as `${ASSET_BASE}/<relative>`. */
const ASSET_BASE = "/dsh-beautify/assets";
const ASSET_ROOT = join(resolve(dirname(fileURLToPath(import.meta.url)), ".."), "assets");
const REAL_ASSET_ROOT = (() => {
	try {
		return realpathSync(ASSET_ROOT);
	} catch {
		return ASSET_ROOT;
	}
})();
/**
* Check whether an absolute path stays inside a root directory.
* @param candidate - Candidate absolute path.
* @param root - Directory root to stay inside.
* @returns true when `candidate` equals `root` or sits underneath it.
*/
function isInsideRoot(candidate, root) {
	const prefix = root.endsWith(sep) ? root : root + sep;
	if (process.platform === "win32") {
		const lowCandidate = candidate.toLowerCase();
		return lowCandidate === root.toLowerCase() || lowCandidate.startsWith(prefix.toLowerCase());
	}
	return candidate === root || candidate.startsWith(prefix);
}
/**
* Map a request pathname to a file inside `assets/`.
* @param pathname - Request pathname, already stripped of the query string.
* @returns Absolute path, or undefined when it is outside the asset root.
*/
function resolveInsideAssets(pathname) {
	let rel;
	try {
		rel = decodeURIComponent(pathname.slice(20));
	} catch {
		return;
	}
	if (rel === "" || rel === "/") return void 0;
	const candidate = resolve(ASSET_ROOT, rel.replace(/^[/\\]+/, ""));
	if (!isInsideRoot(candidate, ASSET_ROOT)) return void 0;
	return candidate;
}
/**
* Register the asset route.
* @param webServer - webserver service with `register({kind, path, handler})`.
* @returns A disposer that unregisters the route.
*/
function registerAssetRoutes(webServer) {
	const handler = (req, res) => {
		const method = req.method || "GET";
		if (method !== "GET" && method !== "HEAD") {
			res.statusCode = 405;
			res.setHeader("Allow", "GET, HEAD");
			res.end();
			return;
		}
		const pathname = (req.url || "").split("?")[0].split("#")[0];
		const absPath = resolveInsideAssets(pathname);
		if (absPath === void 0) {
			res.statusCode = 404;
			res.end("not found");
			return;
		}
		let st;
		try {
			st = statSync(absPath);
		} catch {
			res.statusCode = 404;
			res.end("not found");
			return;
		}
		if (!st.isFile()) {
			res.statusCode = 404;
			res.end("not found");
			return;
		}
		let realPath;
		try {
			realPath = realpathSync(absPath);
		} catch {
			res.statusCode = 404;
			res.end("not found");
			return;
		}
		if (!isInsideRoot(realPath, REAL_ASSET_ROOT)) {
			res.statusCode = 404;
			res.end("not found");
			return;
		}
		const etag = `W/"${st.size.toString(16)}-${Math.floor(st.mtimeMs).toString(16)}"`;
		res.setHeader("Content-Type", mimeFor(absPath));
		res.setHeader("Cache-Control", "no-cache");
		res.setHeader("ETag", etag);
		if (req.headers["if-none-match"] === etag) {
			res.statusCode = 304;
			res.end();
			return;
		}
		res.setHeader("Content-Length", String(st.size));
		if (method === "HEAD") {
			res.end();
			return;
		}
		const stream = createReadStream(absPath);
		stream.on("error", (err) => {
			try {
				res.destroy();
			} catch {}
			console.warn("[dsh-beautify] asset read failed:", String(err && err.message ? err.message : err), absPath);
		});
		res.on("close", () => {
			try {
				stream.destroy();
			} catch {}
		});
		stream.pipe(res);
	};
	return webServer.register({
		kind: "prefix",
		path: ASSET_BASE,
		handler
	});
}
//#endregion
//#region lib/types/conflicts.js
/**
* Upstream-collision detection and graceful stand-down.
*
* This package vendors artwork and behaviour that several plugins now publish
* on their own (see NOTICE). When a user installs one of those plugins
* themselves, both copies mount: two pets on screen, two skins fighting over
* the same CSS custom properties, two settings rows for one decision.
*
* The rule here is *stand down, never block*. Every failure path — an
* unavailable service, a loader that moved, a package table that cannot be
* read — degrades to "no conflicts detected" and the plugin keeps working
* exactly as it did before. Nothing in this module may throw: the host is
* booting, and a collision report is not worth a failed start.
*/
/**
* One upstream implementation this package can defer to — **one package per
* entry, never a group**.
*
* Collapsing two names into one row was a real bug: `dsh-pet` and
* `dsh-whale-widget` are unrelated plugins (a pet, and a balance widget this
* package actually vendors). Treating them as one "pet" feature meant a user
* who installed `dsh-pet` lost the balance widget too — one plugin hit, whole
* block gone. Each row now maps exactly one upstream package to exactly one
* capability, so standing down is as narrow as the thing that was found.
*/
const CONFLICT_TARGETS = [
	{
		feature: "wallet",
		label: "余额小鲸鱼挂件",
		package: "dsh-whale-widget",
		/** Host half: skip mounting the widget routes and its page script. */
		standDown: "host"
	},
	{
		feature: "theme",
		label: "Dream Skin 主题",
		package: "dsh-dream-skin",
		/** Client half: skip painting the token overrides. */
		standDown: "client"
	},
	{
		feature: "maid",
		label: "深海女仆工坊",
		package: "@smalltailqwq/dsh-client-ui-skin-maid-atelier",
		standDown: "client"
	},
	{
		feature: "glass",
		label: "液态玻璃",
		package: "dsh-liquid-glass-theme",
		standDown: "client"
	}
];
/**
* Plugins that are neighbours rather than collisions.
*
* `dsh-pet` draws its own creature from its own art pipeline; it is not this
* package's vendored source and it does not replace anything here, so there is
* nothing to stand down. It is still worth naming in the report: a user who
* sees two creatures on screen should be told why, instead of guessing which
* plugin to remove.
*/
const COEXIST_TARGETS = [{
	id: "pet",
	label: "dsh-pet 宠物",
	package: "dsh-pet",
	note: "独立宠物插件，与本插件的余额挂件互不替代，同时启用"
}];
/**
* Packages resolved for this profile, keyed by name.
*
* `pluginPackages.resolution.entries` is the host's own view: it carries the
* version and whether the package came from the installation or the profile.
* A package listed here is *installed*; it may or may not be enabled.
* @param ctx - host context.
* @returns metadata per installed package name (empty when unavailable).
*/
function installedPackages(ctx) {
	const out = /* @__PURE__ */ new Map();
	try {
		const entries = ctx?.pluginPackages?.resolution?.entries;
		if (!Array.isArray(entries)) return out;
		for (const entry of entries) {
			const name = entry?.name;
			if (typeof name !== "string" || name === "") continue;
			out.set(name, {
				version: typeof entry.version === "string" ? entry.version : void 0,
				scope: entry.scope === "profile" ? "profile" : "installation"
			});
		}
	} catch {}
	return out;
}
/**
* Entry ids and names the Loader actually has mounted.
*
* Installed-but-disabled is a different state from running, and the report is
* worth distinguishing: "installed and running" explains a visible double pet,
* while "installed but disabled" means the user is mid-experiment.
* @param ctx - host context.
* @returns mounted ids/names (empty when the loader is unavailable).
*/
function mountedIds(ctx) {
	const out = /* @__PURE__ */ new Set();
	try {
		const entries = ctx?.loader?.entries?.();
		if (entries === void 0 || entries === null) return out;
		for (const entry of entries) {
			const id = entry?.options?.id;
			const name = entry?.options?.name;
			if (typeof id === "string") out.add(id);
			if (typeof name === "string") out.add(name);
		}
	} catch {}
	return out;
}
/**
* DSH home this process is serving.
* @returns `DSH_HOME` when set, else `~/.dsh`.
*/
function defaultHome() {
	return process.env.DSH_HOME !== void 0 && process.env.DSH_HOME !== "" ? process.env.DSH_HOME : join(process.env.USERPROFILE ?? process.env.HOME ?? "", ".dsh");
}
/**
* Active profile directory exposed by runtime resolution when available.
* @param ctx - host context.
* @returns absolute profile directory, or undefined when unavailable.
*/
function activeProfileDir(ctx) {
	try {
		const profileDir = ctx?.pluginPackages?.resolution?.profileDir;
		return typeof profileDir === "string" && profileDir !== "" ? profileDir : void 0;
	} catch {
		return;
	}
}
/**
* Packages the profile declares, read straight from disk.
*
* This is the "what did the user actually install" record, and it is the one
* source that does not depend on a service being ready or on the Loader
* exposing its table. `pluginPackages` is authoritative when present, but it
* resolves to nothing in some compositions, and a collision check that only
* works in one composition is worse than useless — it reports "no conflicts"
* with the same confidence as a real clean bill.
* @param home - DSH home to inspect.
* @param profileDir - Active profile directory; when omitted, scans every
*   subdirectory under `<home>/profiles`.
* @returns package name → { version, scope }, empty when the home is unreadable.
*/
function profilePackages(home, profileDir) {
	const out = /* @__PURE__ */ new Map();
	try {
		let dirs;
		if (profileDir !== void 0) dirs = [profileDir];
		else {
			const profilesDir = join(home, "profiles");
			let profileNames;
			try {
				profileNames = readdirSync(profilesDir);
			} catch {
				return out;
			}
			dirs = profileNames.map((profile) => join(profilesDir, profile));
		}
		for (const dir of dirs) {
			let manifest;
			try {
				manifest = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
			} catch {
				continue;
			}
			const names = [...Object.keys(manifest?.dependencies ?? {}), ...Array.isArray(manifest?.dsh?.profile?.bundles) ? manifest.dsh.profile.bundles : []];
			for (const name of names) {
				if (typeof name !== "string" || out.has(name)) continue;
				let version;
				try {
					version = JSON.parse(readFileSync(join(dir, "node_modules", name, "package.json"), "utf8")).version;
				} catch {
					version = void 0;
				}
				out.set(name, {
					version: typeof version === "string" ? version : void 0,
					scope: "profile"
				});
			}
		}
	} catch {}
	return out;
}
/** This package's own names, so it can never collide with itself. */
const SELF = new Set(["@nlqh/dsh-beautify", "dsh-beautify"]);
/**
* Detect collisions with independently installed implementations.
* @param ctx - host context.
* @param options.home - DSH home to read the profile manifests from; defaults
*   to `DSH_HOME`. Injected rather than read from the environment inside, so a
*   test (or a second profile) can point it somewhere deterministic.
* @returns Conflicts found, neighbouring plugins that merely coexist, the
*   features that must stand down, host facts for the report, and how many
*   packages each source contributed (so an empty result can be told apart
*   from a blind one). Never throws.
*/
function detectConflicts(ctx, options = {}) {
	const conflicts = [];
	const delegated = {};
	const resolved = installedPackages(ctx);
	const mounted = mountedIds(ctx);
	const home = options.home ?? defaultHome();
	const declared = profilePackages(home, options.profileDir ?? (typeof options.profile === "string" && options.profile !== "" ? join(home, "profiles", options.profile) : activeProfileDir(ctx)));
	const installed = /* @__PURE__ */ new Map();
	for (const [name, meta] of declared) installed.set(name, meta);
	for (const [name, meta] of resolved) installed.set(name, {
		...installed.get(name),
		...meta
	});
	for (const target of CONFLICT_TARGETS) {
		const pkg = target.package;
		if (SELF.has(pkg)) continue;
		const meta = installed.get(pkg);
		const isMounted = mounted.has(pkg);
		if (meta === void 0 && !isMounted) continue;
		conflicts.push({
			feature: target.feature,
			label: target.label,
			package: pkg,
			version: meta?.version,
			state: isMounted ? "running" : "installed",
			scope: meta?.scope,
			standDown: target.standDown
		});
		delegated[target.feature] = pkg;
	}
	const coexisting = [];
	for (const target of COEXIST_TARGETS) {
		const pkg = target.package;
		if (SELF.has(pkg)) continue;
		const meta = installed.get(pkg);
		const isMounted = mounted.has(pkg);
		if (meta === void 0 && !isMounted) continue;
		coexisting.push({
			id: target.id,
			label: target.label,
			package: pkg,
			version: meta?.version,
			state: isMounted ? "running" : "installed",
			scope: meta?.scope,
			note: target.note
		});
	}
	return {
		conflicts,
		coexisting,
		delegated,
		hostVersion: installed.get("@deepseek-ai/dsh")?.version,
		sources: {
			declared: declared.size,
			resolved: resolved.size,
			mounted: mounted.size
		}
	};
}
/**
* Render the collision report as Markdown.
*
* Markdown is the one format that survives a paste anywhere: the settings card
* shows the same text it copies, and the user can drop it into a note as-is.
* @param detection - value returned by {@link detectConflicts}.
* @param options - package identity and clock, injected so the text is testable.
* @returns Markdown report; empty string when there is nothing to report.
*/
function renderReport(detection, options = {}) {
	const rows = Array.isArray(detection?.conflicts) ? detection.conflicts : [];
	const neighbours = Array.isArray(detection?.coexisting) ? detection.coexisting : [];
	if (rows.length === 0 && neighbours.length === 0) return "";
	const name = options.packageName ?? "@nlqh/dsh-beautify";
	const version = options.packageVersion ?? "?";
	const lines = [
		"# dsh-beautify 冲突报告",
		"",
		`- 生成时间：${`${(options.now instanceof Date ? options.now : /* @__PURE__ */ new Date()).toISOString().slice(0, 19).replace("T", " ")}Z`}`,
		`- 宿主版本：${detection?.hostVersion ?? "未知"}`,
		`- 本插件：${name} ${version}`
	];
	if (rows.length > 0) {
		lines.push("", "## 已让位", "", "| 功能 | 上游包 | 版本 | 状态 | 来源 | 处置 |", "| --- | --- | --- | --- | --- | --- |");
		for (const row of rows) {
			const state = row.state === "running" ? "已启用" : "已安装未启用";
			const scope = row.scope === "profile" ? "当前 profile" : "宿主安装";
			const action = row.standDown === "host" ? "本插件不挂载该功能" : "本插件不注入该层";
			lines.push(`| ${row.label} | \`${row.package}\` | ${row.version ?? "未知"} | ${state} | ${scope} | ${action} |`);
		}
	}
	if (neighbours.length > 0) {
		lines.push("", "## 同时启用（非冲突）", "", "| 插件 | 版本 | 状态 | 说明 |", "| --- | --- | --- | --- |");
		for (const row of neighbours) {
			const state = row.state === "running" ? "已启用" : "已安装未启用";
			lines.push(`| ${row.label} | \`${row.package}\` @ ${row.version ?? "未知"} | ${state} | ${row.note ?? ""} |`);
		}
	}
	lines.push("", "## 说明", "", "检测到同一功能已由其它插件提供时，本插件**只停用对应的那一块**，避免重复挂载与样式互相覆盖。", "其余功能不受影响；移除上表中的上游插件后，本插件会在下次启动时恢复。", "\"同时启用\"一栏里的插件与本插件互不替代，两者都会正常运行。");
	return lines.join("\n");
}
//#endregion
//#region lib/types/index.js
/**
* Host registration for the Dream Skin theme layer: no-op for appearance
* (browser localStorage), plus the vendored Wallpaper Engine bridge (inventory
* enumeration + HTTP media routes) and the vendored DeepSeek balance whale
* widget (pet + balance) when the webserver is composed.
*
* Every sub-feature is fault-isolated: a missing optional service or a failed
* mount degrades to a warning instead of taking the whole plugin (and the dsh
* boot) down. The per-feature status is exposed over
* `GET /dsh-beautify/status.json` so the settings surface can show a visible
* notice instead of leaving the user guessing why a feature is missing.
*/
const name = "dsh-beautify";
/**
* Web-only bridge: the webserver serves the WE routes + whale widget + the
* status endpoint; the credentials service feeds the whale's balance fetch. On
* profiles without a credentials provider the loader skips this plugin with a
* warning (never crashes the boot), per the loader's partial-failure tolerance.
*/
const inject = ["webServer", "credentials"];
/** Package identity for the report header; falls back when the manifest is unreadable. */
function ownIdentity() {
	try {
		const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
		return {
			packageName: typeof manifest.name === "string" ? manifest.name : "@nlqh/dsh-beautify",
			packageVersion: typeof manifest.version === "string" ? manifest.version : "?"
		};
	} catch {
		return {
			packageName: "@nlqh/dsh-beautify",
			packageVersion: "?"
		};
	}
}
/**
* Mount the wallpaper-engine bridge and the balance whale widget; appearance
* state itself persists via browser localStorage on the Client half. Each
* mount is guarded so a failure in one surface never crashes the plugin or
* the boot, and the failure is recorded for the settings surface to display.
* @param ctx - Host context carrying the webserver.
*/
function apply(ctx) {
	const status = {};
	const detection = detectConflicts(ctx);
	const delegated = detection.delegated;
	let report = "";
	try {
		report = renderReport(detection, ownIdentity());
	} catch {
		report = "";
	}
	status.diagnostics = {
		conflicts: detection.conflicts,
		coexisting: detection.coexisting,
		delegated,
		hostVersion: detection.hostVersion ?? null,
		sources: detection.sources,
		report
	};
	try {
		const webServer = ctx.webServer;
		if (webServer?.register !== void 0) {
			const disposeAssets = registerAssetRoutes(webServer);
			ctx.effect(() => disposeAssets);
			status.assets = { ok: true };
		} else status.assets = {
			ok: false,
			reason: "未检测到 webServer"
		};
	} catch (err) {
		status.assets = {
			ok: false,
			reason: err instanceof Error ? err.message : String(err)
		};
		console.warn("[dsh-beautify] 素材路由注册失败，光标/壁纸素材将不可用:", err);
	}
	try {
		const disposeWallpaper = registerWallpaperEngine(ctx);
		ctx.effect(() => disposeWallpaper);
		status.wallpaper = { ok: true };
	} catch (err) {
		status.wallpaper = {
			ok: false,
			reason: err instanceof Error ? err.message : String(err)
		};
		console.warn("[dsh-beautify] 壁纸引擎加载失败，已跳过（其余功能不受影响）:", err);
	}
	const walletOwner = delegated.wallet;
	if (walletOwner !== void 0) {
		status.whale = {
			ok: true,
			delegatedTo: walletOwner
		};
		console.info(`[dsh-beautify] 检测到 ${walletOwner}，余额小鲸鱼让位（其余功能不受影响）。`);
	} else try {
		const credentials = ctx.credentials;
		if (credentials !== void 0 && typeof credentials.resolve === "function") {
			apply$1(ctx);
			status.whale = { ok: true };
		} else {
			status.whale = {
				ok: false,
				reason: "未检测到凭据服务"
			};
			console.warn("[dsh-beautify] 未检测到凭据服务，余额小鲸鱼已跳过；皮肤/光标/设置优化不受影响。");
		}
	} catch (err) {
		status.whale = {
			ok: false,
			reason: err instanceof Error ? err.message : String(err)
		};
		console.warn("[dsh-beautify] 余额小鲸鱼加载失败，已跳过（其余功能不受影响）:", err);
	}
	try {
		const webServer = ctx.webServer;
		if (webServer?.register !== void 0) {
			const disposeStatus = webServer.register({
				kind: "exact",
				path: "/dsh-beautify/status.json",
				handler: (_req, res) => {
					res.writeHead(200, { "content-type": "application/json" });
					res.end(JSON.stringify(status));
				}
			});
			ctx.effect(() => disposeStatus);
		}
	} catch (err) {
		console.warn("[dsh-beautify] 状态接口注册失败:", err);
	}
}
//#endregion
export { apply, inject, name };
