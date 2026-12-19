/**
 * Company profile copy for the About page. Sourced from the user-supplied
 * company profile text — treated as the source of truth. No unsupported facts
 * added.
 */

export const verticals = [
	{
		number: '01',
		title: 'CCTV & Electronic Surveillance',
		points: [
			'Design, supply, and installation of HD, IP, PTZ, and wireless camera systems',
			'Specialization in 4G SIM-based Dual Cam Solar Cameras for remote/off-grid locations',
			'Centralized monitoring, NVR/DVR setup, and cloud storage integration',
			'AMC with SLA-backed support',
		],
	},
	{
		number: '02',
		title: 'IT & Computer Services',
		points: [
			'Laptop & desktop diagnostics, chip-level repair, motherboard services',
			'Hardware upgrades: RAM, SSD, GPU for performance enhancement',
			'Data recovery, OS installation, virus/malware removal',
			'AMC for offices, schools, and retail chains',
		],
	},
	{
		number: '03',
		title: 'Networking & Infrastructure',
		points: [
			'Structured LAN cabling, fiber optic installation, server room setup',
			'Enterprise Wi-Fi, router/firewall configuration, VPN setup',
			'Network security audits and optimization',
			'Smart office automation integration',
		],
	},
	{
		number: '04',
		title: 'Smart Security Products & Distribution',
		points: [
			'Solar-powered cameras with day/night color vision and two-way talk',
			'4G-enabled surveillance with IP66 weatherproof rating',
			'V380 app-enabled remote viewing and cloud backup',
			'Customized kits for farms, warehouses, societies, construction sites',
		],
	},
];

export const coreValues = [
	{ title: 'Integrity', description: 'Genuine parts, honest pricing, clear commitments.' },
	{ title: 'Expertise', description: 'Certified technicians trained on latest systems.' },
	{ title: 'Local support', description: 'On-site service across Mumbai and the MMR region.' },
	{ title: 'Specialist equipment', description: 'Solar, 4G, and IoT-enabled security products.' },
	{ title: 'Ongoing support', description: 'Maintenance and help after installation.' },
];

export const differentiators = [
	{
		title: 'Project support',
		description: 'Site surveys, installation, and maintenance contracts.',
	},
	{
		title: 'Remote-site installations',
		description: 'Solar and 4G camera systems for locations without wired power or internet.',
	},
	{
		title: 'Account contact',
		description: 'A dedicated contact for corporate clients.',
	},
	{
		title: 'Product and service details',
		description: 'Information about product ratings, components, and available warranties.',
	},
];

export const clientele = [
	'Housing societies',
	'SMEs',
	'Warehouses',
	'Factories',
	'Schools',
	'Retail stores',
	'Farmhouses',
	'Construction sites',
	'Government projects requiring off-grid surveillance',
];

export const groupCompanies = [
	{
		name: 'VtechBazaar.com',
		role: 'Online store',
		tagline: 'Electronics, security systems, and IT products.',
		description:
			'VtechBazaar.com is our online retail platform offering a wide range of electronic products with competitive pricing and pan-India delivery.',
		offerings: [
			'CCTV cameras, 4G solar cameras, and security systems',
			'IT computer parts, laptop/desktop accessories, networking gear',
			'Electric work solutions, gadgets, and smart devices',
			'Secure payments, fast delivery, customer reviews, best sellers & new arrivals',
		],
		website: 'https://www.vtechbazaar.com',
	},
	{
		name: 'TechFixKaro',
		role: 'Installation and support',
		tagline: 'Security systems, computer services, and networking.',
		description:
			'TechFixKaro is our execution and service division providing expert installation, maintenance, and IT support for products sold online and direct clients.',
		offerings: [
			'CCTV & Surveillance: HD, IP, PTZ, 4G solar cam installation + AMC',
			'IT & Computer Services: Chip-level repair, upgrades, data recovery, corporate AMC',
			'Networking: LAN/fiber cabling, enterprise Wi-Fi, router/firewall setup',
			'On-Site Support: Quick response across Mumbai, Navi Mumbai, Thane + project sites',
		],
		website: 'https://www.techfixkaro.com',
	},
];
