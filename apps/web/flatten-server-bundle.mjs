#!/usr/bin/env node
/**
 * Post-build step for local (non-Vercel) builds.
 *
 * The Vercel preset emits the SSR entry under `server/nodejs_<config-hash>/`
 * (one directory per server bundle), but `server.ts` loads
 * `dist/apps/web/server/index.js` directly. This moves the single nodejs
 * bundle into place, keeping `server/` loadable locally.
 */
import { cpSync, existsSync, readdirSync, rmSync, renameSync } from 'node:fs';
import path from 'node:path';

const serverDir = path.resolve(new URL('../..', import.meta.url).pathname, 'dist/apps/web/server');

if (!existsSync(serverDir)) {
	// A Vercel build (`VERCEL=1`) writes to `apps/web/build` instead; nothing to do.
	console.log('[flatten-server-bundle] no local server build found, skipping');

	process.exit(0);
}

const bundleDirs = readdirSync(serverDir).filter((name) => name.startsWith('nodejs_'));

if (bundleDirs.length === 0) {
	console.log('[flatten-server-bundle] no nodejs bundle found, skipping');

	process.exit(0);
}

for (const name of bundleDirs) {
	const from = path.join(serverDir, name);

	// Move the bundle contents one level up, then drop the now-empty dir.
	for (const entry of readdirSync(from)) {
		const dest = path.join(serverDir, entry);

		if (existsSync(dest)) rmSync(dest, { recursive: true });
		renameSync(path.join(from, entry), dest);
	}

	rmSync(from, { recursive: true });
}

console.log(`[flatten-server-bundle] moved ${bundleDirs.length} nodejs bundle(s) into ${path.relative(process.cwd(), serverDir)}`);
