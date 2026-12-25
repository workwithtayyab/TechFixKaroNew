// End-to-end tests for admin management + global logout.
// Creates throwaway accounts in the configured database, drives the running
// production server at :3000 through its public API, cleans up at the end.
//
//   node tfk-admin-tests.mjs core       # phase 1 (before a server restart)
//   (restart the server here for scenario 11)
//   node tfk-admin-tests.mjs restart    # phase 2 (after a server restart)
//   node tfk-admin-tests.mjs cleanup    # delete all tfk-test-* rows
import { readFileSync, writeFileSync, rmSync, existsSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { Pool } = require('pg');
const argon2 = require('argon2');
const { TOTP, Secret } = require('otpauth');

const env = Object.fromEntries(
	readFileSync('apps/web/.env', 'utf8')
		.split('\n')
		.map((line) => line.match(/^([A-Z_0-9]+)=(.*)$/))
		.filter(Boolean)
		.map(([_, k, v]) => [k, v.replace(/^["']|["']$/g, '')]),
);
const pool = new Pool({ connectionString: env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
const BASE = 'http://localhost:3000';
const STATE = '/tmp/tfk-admin-test-state.json';
const phase = process.argv[2] || 'core';

const P = 'Tfk-Test-Password-123!';
const NEW_P = 'Tfk-Rotated-Pass-456!';
const SUPER_EMAIL = 'tfk-test-super@techfixkaro.local';
const ADMIN_EMAIL = 'tfk-test-admin@techfixkaro.local';
const MFA_EMAIL = 'tfk-test-mfa@techfixkaro.local';
const CUST_EMAIL = 'tfk-test-customer@techfixkaro.local';

let passed = 0;
let failed = 0;
const ok = (name) => { passed += 1; console.log(`  PASS ${name}`); };
const bad = (name, detail) => { failed += 1; console.log(`  FAIL ${name}${detail ? ` — ${String(detail).slice(0, 200)}` : ''}`); };

const postJson = async (path, body, cookie) => {
	const res = await fetch(`${BASE}${path}`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
		body: JSON.stringify(body),
	});
	const text = await res.text();
	let json = {};
	try { json = JSON.parse(text); } catch { /* not json */ }
	return { status: res.status, json, text, setCookie: res.headers.get('set-cookie') || '' };
};
const cookieOf = (r) => (r.setCookie.startsWith('__session=') ? r.setCookie.split(';')[0].trim() : '');

const login = async (email, password, code) => {
	const r = await postJson('/api/auth/login', { email, password, code });
	return { status: r.status, json: r.json, session: cookieOf(r) };
};
const adminApi = (cookie, path, body) => postJson(`/api/admin/${path}`, body, cookie);

async function seed() {
	const hash = await argon2.hash(P, { type: argon2.argon2id, memoryCost: 19456, timeCost: 2, parallelism: 1 });
	const mfaSecret = new Secret().base32;
	const ids = {};
	for (const [key, email, role, extra] of [
		['super', SUPER_EMAIL, 'super-admin', {}],
		['admin', ADMIN_EMAIL, 'admin', {}],
		['mfa', MFA_EMAIL, 'admin', { totp_secret: mfaSecret, totp_enabled: true }],
	]) {
		const res = await pool.query(
			`INSERT INTO admin_users(id,email,role,password_hash,totp_secret,totp_enabled,session_generation)
			 VALUES($1,$2,$3,$4,$5,COALESCE($6,FALSE),0)
			 ON CONFLICT (email) DO UPDATE SET role=EXCLUDED.role,password_hash=EXCLUDED.password_hash,
			   totp_secret=EXCLUDED.totp_secret,is_active=TRUE,session_generation=0
			 RETURNING id`,
			[randomUUID(), email, role, hash, extra.totp_secret ?? null, extra.totp_enabled ?? false],
		);
		ids[key] = res.rows[0].id;
	}
	await pool.query('DELETE FROM sessions WHERE user_id IN ($1,$2,$3)', [ids.super, ids.admin, ids.mfa]);
	await pool.query(
		'INSERT INTO customer_accounts(email,full_name,password_hash) VALUES($1,$2,$3) ON CONFLICT (email) DO NOTHING',
		[CUST_EMAIL, 'TFK Test Customer', hash],
	);
	return { ids, mfaSecret };
}

async function core() {
	console.log('Phase 1: admin management + global logout');
	const { ids, mfaSecret } = await seed();

	// Super-admin + plain admin both sign in (old gate blocked super-admins).
	const superLogin = await login(SUPER_EMAIL, P);
	if (superLogin.status === 200) ok('super-admin can sign in (previously blocked by the old role gate)'); else bad('super-admin sign-in', `status ${superLogin.status}`);
	const superCookie = superLogin.session;
	const adminBefore = await login(ADMIN_EMAIL, P);
	if (adminBefore.status === 200) ok('plain admin can sign in'); else bad('plain admin sign-in', `status ${adminBefore.status}`);
	const staleCookie = adminBefore.session; // TEST 4 needs this pre-deactivation cookie

	// TEST 1: deactivate admin A -> its live session dies immediately, server-side.
	const deact = await adminApi(superCookie, 'admins/status', { id: ids.admin, is_active: false });
	if (deact.status === 200) ok('deactivation accepted (super-admin → admin)'); else bad('deactivation accepted', deact.text);
	const staleGuarded = await fetch(`${BASE}/api/admin/overview`, { headers: { Cookie: staleCookie } });
	if (staleGuarded.status === 403) ok('deactivated admin\'s live session rejected at a protected endpoint (global logout)'); else bad('global logout on deactivation', `status ${staleGuarded.status}`);
	const staleSession = await fetch(`${BASE}/api/auth/session`, { headers: { Cookie: staleCookie } });
	if (staleSession.status === 401) ok('deactivated admin\'s /api/auth/session returns 401'); else bad('session check 401', `status ${staleSession.status}`);

	// TEST 2: login attempt while deactivated.
	const blocked = await login(ADMIN_EMAIL, P);
	if (blocked.status === 401 && /deactivated/i.test(blocked.json.error || '')) ok('login rejected while deactivated, with the deactivation message'); else bad('login rejected while deactivated', `${blocked.status} ${JSON.stringify(blocked.json)}`);

	// TEST 3: reactivate -> fresh login works.
	const react = await adminApi(superCookie, 'admins/status', { id: ids.admin, is_active: true });
	if (react.status === 200) ok('re-activation accepted'); else bad('re-activation accepted', react.text);
	const reLogin = await login(ADMIN_EMAIL, P);
	if (reLogin.status === 200) ok('reactivated admin can log in again'); else bad('reactivated admin login', `status ${reLogin.status}`);

	// TEST 4: pre-deactivation session stays invalid even after reactivation.
	const staleAfter = await fetch(`${BASE}/api/admin/overview`, { headers: { Cookie: staleCookie } });
	if (staleAfter.status === 403) ok('pre-deactivation session remains invalid after reactivation (no session restore)'); else bad('old session stays invalid', `status ${staleAfter.status}`);
	const freshGuarded = await fetch(`${BASE}/api/admin/overview`, { headers: { Cookie: reLogin.session } });
	if (freshGuarded.status === 200) ok('fresh session works normally after reactivation'); else bad('fresh session works', `status ${freshGuarded.status}`);

	// TEST 5: forced password reset -> ALL of admin A's sessions die.
	const reset = await adminApi(superCookie, 'admins/password-reset', { id: ids.admin, password: NEW_P });
	if (reset.status === 200) ok('forced password reset accepted'); else bad('forced password reset', reset.text);
	const oldPw = await login(ADMIN_EMAIL, P);
	if (oldPw.status === 401) ok('old password no longer works'); else bad('old password rejected', `status ${oldPw.status}`);
	const freshDead = await fetch(`${BASE}/api/admin/overview`, { headers: { Cookie: reLogin.session } });
	if (freshDead.status === 403) ok('all pre-reset sessions are invalid (global logout on reset)'); else bad('sessions revoked on reset', `status ${freshDead.status}`);

	// TEST 6: new password works.
	const newPwLogin = await login(ADMIN_EMAIL, NEW_P);
	if (newPwLogin.status === 200) ok('admin can log in with the reset password'); else bad('new password login', `status ${newPwLogin.status}`);
	const adminCookie = newPwLogin.session;

	// TEST 7: self-deactivation is rejected by the backend.
	const selfDeact = await adminApi(adminCookie, 'admins/status', { id: ids.admin, is_active: false });
	if (selfDeact.status === 400 && /cannot deactivate your own/i.test(selfDeact.json.error || '')) ok('self-deactivation rejected by the backend'); else bad('self-deactivation rejected', `${selfDeact.status} ${selfDeact.text}`);

	// TEST 8: a plain admin cannot manage a super-admin (direct API).
	const plainStatus = await adminApi(adminCookie, 'admins/status', { id: ids.super, is_active: false });
	if (plainStatus.status === 403) ok('plain admin cannot deactivate a super-admin'); else bad('super-admin protection (status)', `${plainStatus.status} ${plainStatus.text}`);
	const plainReset = await adminApi(adminCookie, 'admins/password-reset', { id: ids.super, password: NEW_P });
	if (plainReset.status === 403) ok('plain admin cannot reset a super-admin password'); else bad('super-admin protection (reset)', `${plainReset.status} ${plainReset.text}`);
	const plainUpsert = await adminApi(adminCookie, 'admins/upsert', { id: ids.super, email: SUPER_EMAIL, role: 'admin' });
	if (plainUpsert.status === 403) ok('plain admin cannot demote a super-admin via upsert'); else bad('super-admin protection (upsert)', `${plainUpsert.status} ${plainUpsert.text}`);
	const plainCreate = await adminApi(adminCookie, 'admins/upsert', { email: 'tfk-test-newsuper@techfixkaro.local', role: 'super-admin', password: NEW_P });
	if (plainCreate.status === 403) ok('plain admin cannot create a super-admin'); else bad('super-admin creation blocked', `${plainCreate.status} ${plainCreate.text}`);

	// TEST 9: customer auth is unaffected. The customer register path enforces
	// the pre-existing same-origin check, so send an Origin header.
	const custReg = await fetch(`${BASE}/api/auth/customer/register`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json', Origin: BASE },
		body: JSON.stringify({ email: CUST_EMAIL, fullName: 'TFK Test Customer', password: 'Customer-Pass-789!' }),
	});
	const custText = await custReg.text();
	let custJson = {};
	try { custJson = JSON.parse(custText); } catch { /* not json */ }
	const custRegRes = { status: custReg.status, setCookie: custReg.headers.get('set-cookie') || '', json: custJson, text: custText };
	if (custReg.status === 201 || custReg.status === 409) ok('customer registration path untouched'); else bad('customer register', `${custReg.status} ${custText}`);
	const custCookie = (custReg.setCookie || '').split(';')[0].trim();
	let meCookie = custCookie;
	if (!meCookie) {
		// Re-run: the account already exists, so sign in with the seeded password.
		// (The customer path enforces the same-origin check like register does.)
		const custLoginRes = await fetch(`${BASE}/api/auth/customer/login`, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', Origin: BASE },
			body: JSON.stringify({ email: CUST_EMAIL, password: P }),
		});
		if (custLoginRes.status === 200) meCookie = (custLoginRes.headers.get('set-cookie') || '').split(';')[0].trim();
	}
	const custMe = await fetch(`${BASE}/api/auth/customer/me`, { headers: meCookie ? { Cookie: meCookie } : {} });
	if (custMe.status === 200) ok('customer session + /customer/me work normally'); else bad('customer /me', `status ${custMe.status}`);

	// TEST 10: MFA still works end-to-end (TOTP account).
	const noCode = await login(MFA_EMAIL, P);
	const withCode = await login(MFA_EMAIL, P, new TOTP({ issuer: 'TechFixKaro', label: MFA_EMAIL, secret: mfaSecret }).generate());
	if (noCode.status === 401 && noCode.json.error === 'Enter the authentication code.') ok('MFA gate: login without a TOTP code is refused'); else bad('MFA gate', `${noCode.status}`);
	if (withCode.status === 200) ok('MFA gate: valid TOTP code signs in'); else bad('MFA login', `status ${withCode.status}`);
	const mfaSetup = await adminApi(superCookie, 'mfa/setup', {});
	if (mfaSetup.status === 200 && mfaSetup.json.secret) ok('MFA setup flow still returns a secret'); else bad('MFA setup', mfaSetup.text);

	// Admin table + audit trail.
	const listRes = await fetch(`${BASE}/api/admin/admins`, { headers: { Cookie: superCookie } });
	const list = await listRes.json().catch(() => ({}));
	if (listRes.status === 200 && list.items?.some((a) => a.email === ADMIN_EMAIL)) ok('GET /api/admin/admins returns the account table data'); else bad('admins list', `${listRes.status}`);
	const audit = await fetch(`${BASE}/api/admin/admins/audit?limit=50`, { headers: { Cookie: superCookie } });
	const kinds = new Set((await audit.json().catch(() => ({ items: [] }))).items?.map((e) => e.action) || []);
	if (audit.status === 200 && kinds.has('admin_deactivated') && kinds.has('admin_activated') && kinds.has('admin_password_reset')) ok('audit trail records deactivation/activation/password-reset actions'); else bad('audit trail', `${audit.status} ${JSON.stringify([...kinds])}`);

	// TEST 12: every protected admin surface rejects the stale (revoked) cookie.
	// Reads are served by the loader, so exercise them with GET.
	for (const p of ['services', 'orders', 'enquiries', 'employees', 'settings', 'mfa']) {
		const r = await fetch(`${BASE}/api/admin/${p}`, { headers: { Cookie: staleCookie } });
		if (r.status === 403) ok(`revoked cookie rejected at /api/admin/${p}`); else bad(`revoked cookie rejected at /api/admin/${p}`, `status ${r.status}`);
	}

	// Persist state for the restart phase.
	writeFileSync(STATE, JSON.stringify({ ids, mfaSecret, staleCookie, adminCookie, passwordNow: NEW_P }));
	console.log(`\ncore: ${passed} passed, ${failed} failed`);
}

async function restart() {
	console.log('Phase 2: after server restart (scenario 11)');
	const state = JSON.parse(readFileSync(STATE, 'utf8'));
	const oldPw = await login(ADMIN_EMAIL, P);
	if (oldPw.status === 401) ok('scenario 11: post-restart, the pre-reset password is still rejected (state is DB-backed)'); else bad('restart: old password works', `status ${oldPw.status}`);
	const fresh = await login(ADMIN_EMAIL, state.passwordNow);
	if (fresh.status === 200) ok('scenario 11: rotated password works after restart'); else bad('restart: rotated password', `status ${fresh.status}`);
	const stale = await fetch(`${BASE}/api/admin/overview`, { headers: { Cookie: state.staleCookie } });
	if (stale.status === 403) ok('scenario 11: revoked sessions remain invalid after restart (no in-memory blacklist)'); else bad('restart: stale session', `status ${stale.status}`);
	console.log(`\nrestart: ${passed} passed, ${failed} failed`);
}

async function cleanup() {
	console.log('Cleaning up test data…');
	const { rows } = await pool.query("SELECT id FROM admin_users WHERE email LIKE 'tfk-test-%'");
	for (const r of rows) await pool.query('DELETE FROM admin_users WHERE id=$1', [r.id]); // sessions cascade
	await pool.query("DELETE FROM customer_accounts WHERE email LIKE 'tfk-test-%'");
	await pool.query("DELETE FROM admin_audit_log WHERE details::text LIKE '%tfk-test%'");
	const left = await pool.query(
		"SELECT (SELECT COUNT(*) FROM admin_users WHERE email LIKE 'tfk-test-%') a, (SELECT COUNT(*) FROM customer_accounts WHERE email LIKE 'tfk-test-%') c",
	);
	console.log(`remaining test admins: ${left.rows[0].a}, test customers: ${left.rows[0].c}`);
	if (existsSync(STATE)) rmSync(STATE);
}

(async () => {
	if (phase === 'core') await core();
	else if (phase === 'restart') await restart();
	else if (phase === 'cleanup') await cleanup();
	else { console.error('Unknown phase:', phase); process.exitCode = 1; }
	await pool.end();
	process.exit(failed ? 1 : 0);
})().catch(async (e) => {
	console.error('TEST RUN ERROR:', e);
	await pool.end().catch(() => {});
	process.exit(1);
});
