export type SiteSettings = {
	contactEmail: string;
	vtechBazaarEmail: string;
	contactPhone: string;
	website: string;
	locationCity: string;
	registeredName: string;
	headOffice: string;
	serviceCoverage: string;
	aboutHeroHeadline: string;
	aboutHeroIntro: string;
	aboutOverview: string;
	visionText: string;
	missionText: string;
};

export const DEFAULT_SETTINGS: SiteSettings = {
	contactEmail: 'info@techfixkaro.com',
	vtechBazaarEmail: 'info@vtechbazaar.com',
	contactPhone: '+91 7208077595',
	website: 'https://techfixkaro.com',
	locationCity: 'Mumbai, Maharashtra, India',
	registeredName: 'Tecelix Solutions Pvt. Ltd. / TechFixKaro',
	headOffice: 'Shop No. 793, Samrat Ashok Nagar, M.C. Chagla Marg, Chakala Road, Vile Parle East, Mumbai, Maharashtra 400099, India',
	serviceCoverage: 'Mumbai, Navi Mumbai, Thane + Pan-India project support',
	aboutHeroHeadline: 'Security systems.\\nIT support.\\nOne local team.',
	aboutHeroIntro:
		'Tecelix Solutions Pvt. Ltd. provides technology and security services. It is the parent company of VtechBazaar.com and TechFixKaro.com.',
	aboutOverview:
		'Tecelix Solutions Pvt. Ltd. is based in Mumbai and provides technology and security services for residential, commercial, and industrial clients. The work includes surveillance, IT infrastructure, security products, installation, and ongoing support across Mumbai and on projects throughout India.',
	visionText:
		'Provide technology and security services from Mumbai and support projects across India.',
	missionText:
		'Install and support surveillance, IT infrastructure, and security products. Explain the work and cost before a project begins.',
};

const secureKnownCompanyUrl = (value: string): string =>
	value.replace(/^http:\/\/(www\.)?(techfixkaro\.com|vtechbazaar\.com)(?=[:/]|$)/i, 'https://$1$2');

/** Merge a stored record over the defaults so every field is always present. */
export function mergeSettings(rec: Partial<SiteSettings> | null | undefined): SiteSettings {
	const settings = { ...DEFAULT_SETTINGS, ...(rec ?? {}) };
	settings.website = secureKnownCompanyUrl(settings.website);

	return settings;
}
