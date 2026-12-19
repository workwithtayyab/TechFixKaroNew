import { TOTP } from 'otpauth';
import { Pool } from 'pg';
import fs from 'node:fs';

const BASE_URL = 'https://web-nine-ruddy-23.vercel.app';
const ADMIN_EMAIL = 'workwithtayyab1@gmail.com';
const ADMIN_PASSWORD = 'Tiger';

const log = (msg: string) => console.log(`[TEST] ${msg}`);

async function runTests() {
	log('Starting production verification tests...');

	// 1. Get TOTP code from DB
	const env = Object.fromEntries(
		fs.readFileSync('.env', 'utf8').split('\n')
			.map(l => l.match(/^([A-Z_]+)=(.*)$/))
			.filter(Boolean)
			.map(([_, k, v]) => [k, v.replace(/^["']|["']$/g, '')])
	);
	const pool = new Pool({ connectionString: env.DATABASE_URL, ssl: { rejectUnauthorized: false } });
	const user = (await pool.query('SELECT totp_secret, totp_enabled FROM admin_users WHERE email = $1', [ADMIN_EMAIL])).rows[0];
	await pool.end();

	if (!user) throw new Error('Admin user not found in database.');

	let totpCode = '';
	if (user.totp_enabled && user.totp_secret) {
		const totp = new TOTP({ secret: user.totp_secret });
		totpCode = totp.generate();
		log('Generated TOTP code for MFA login');
	}

	// 2. Test Login
	log(`Attempting login for ${ADMIN_EMAIL}...`);
	const loginRes = await fetch(`${BASE_URL}/api/auth/login`, {
		method: 'POST',
		headers: { 'Content-Type': 'application/json' },
		body: JSON.stringify({ email: ADMIN_EMAIL, password: ADMIN_PASSWORD, code: totpCode }),
	});

	if (!loginRes.ok) {
		const error = await loginRes.json();
		throw new Error(`Login failed: ${JSON.stringify(error)}`);
	}
	const cookie = loginRes.headers.get('set-cookie');
	if (!cookie) throw new Error('No session cookie returned');
	log('Login successful');

	const headers = { 'Cookie': cookie, 'Content-Type': 'application/json' };

	// 3. Test Service Creation (Management)
	log('Testing service creation...');
	const testService = {
		name: `Test Service ${Date.now()}`,
		description: 'A temporary service for production verification testing.',
		icon: 'shield',
		ordering: 99,
		is_active: true,
		category: 'Other'
	};
	const createServiceRes = await fetch(`${BASE_URL}/api/admin/services/upsert`, {
		method: 'POST',
		headers,
		body: JSON.stringify(testService),
	});
	if (!createServiceRes.ok) throw new Error('Service creation failed');
	log('Service created successfully');

	// 4. Test Public Service List
	log('Verifying service on public site...');
	const publicRes = await fetch(BASE_URL);
	const publicHtml = await publicRes.text();
	if (!publicHtml.includes(testService.name)) throw new Error('Service not visible on public site');
	log('Public site verification passed');

	// 5. Test Enquiry Submission
	log('Testing public enquiry submission...');
	const testEnquiry = new URLSearchParams({
		name: 'QA Tester',
		email: 'qa@techfixkaro.test',
		phone: '9876543210',
		interest: 'TechFixKaro',
		service: testService.name,
		preferredContactMethod: 'email',
		preferredContactTime: 'anytime',
		message: 'This is a automated verification test message. Please leave in place.',
		privacyConsent: 'true'
	});
	const enquiryRes = await fetch(`${BASE_URL}/api/enquiries`, {
		method: 'POST',
		headers: { 'Origin': BASE_URL }, // Enforced by enquiry endpoint
		body: testEnquiry,
	});
	if (!enquiryRes.ok) {
		const err = await enquiryRes.json();
		throw new Error(`Enquiry submission failed: ${JSON.stringify(err)}`);
	}
	log('Enquiry submitted successfully');

	// 6. Test Admin Enquiry Management
	log('Verifying enquiry in admin panel...');
	const adminEnquiriesRes = await fetch(`${BASE_URL}/api/admin/enquiries`, { headers });
	const { items: enquiries } = await adminEnquiriesRes.json();
	const found = enquiries.find((e: any) => e.email === 'qa@techfixkaro.test');
	if (!found) throw new Error('Submitted enquiry not found in admin panel');
	log('Admin enquiry verification passed');

	// 7. Test Inventory Management
	log('Testing inventory item creation...');
	const testItem = {
		sku: `SKU-${Date.now()}`,
		name: 'Test Drill Bit',
		description: 'Verification item',
		quantity: 10,
		reorder_level: 2,
		unit_cost: 50,
		unit_price: 150,
		supplier_id: null
	};
	const createItemRes = await fetch(`${BASE_URL}/api/admin/inventory/upsert`, {
		method: 'POST',
		headers,
		body: JSON.stringify(testItem),
	});
	if (!createItemRes.ok) throw new Error('Inventory creation failed');
	log('Inventory item created successfully');

	log('--- ALL TESTS PASSED ---');
	log('Dummy data left in database as requested.');
}

runTests().catch(e => {
	console.error('[TEST FAILED]', e.message);
	process.exit(1);
});
