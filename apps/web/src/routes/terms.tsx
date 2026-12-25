import type { Route } from './+types/terms';
import { LegalPage } from '@/components/legal-page';
import { seo } from '@/lib/seo';

export function meta({ matches, location }: Route.MetaArgs) {
	return seo({ matches, location }, { title: 'Website Terms | TechFixKaro', description: 'Terms for using the TechFixKaro website.' });
}

export default function TermsPage() {
	return (
		<LegalPage title="Website terms" updated="14 December 2026">
			<p>These terms apply to your use of the TechFixKaro website, operated by Tecelix Solutions Pvt. Ltd. By using the website, you agree to use it lawfully and not to disrupt, damage, or attempt unauthorised access to it or its systems.</p>
			<h2>Website information</h2>
			<p>Prices marked “starting at” are entry prices for the listed service and may vary when the work requested changes or requires additional parts. We will explain any additional cost and get your approval before doing additional work. Orders require confirmation of service availability and visit timing.</p>
			<h2>Payment options and advance discount</h2>
			<p>Customers who arrange and complete advance payment through instructions confirmed by Tecelix Solutions may receive a 10–20% discount. The exact discount and advance amount depend on the service and will be confirmed by our team before payment. The website does not collect online or advance payments; contact our team to arrange an advance payment and confirm the discount before paying.</p>
			<p>If you choose cash payment after the agreed service is completed, the advance payment discount does not apply. Any extra work or parts must be discussed with you and approved before proceeding.</p>
			<h2>Third-party websites</h2>
			<p>This website may link to external websites, including VtechBazaar.com. Those websites are operated separately, and their own terms and privacy notices apply when you visit them.</p>
			<h2>Content and availability</h2>
			<p>We may update website content or availability from time to time. To the extent permitted by applicable law, the website is provided without a guarantee that it will always be available, error-free, or suitable for a particular purpose. These website terms do not replace any written terms agreed for a specific product or service.</p>
			<h2>Contact</h2>
			<p>Questions about these terms can be sent to <a href="mailto:info@techfixkaro.com">info@techfixkaro.com</a> or <a href="mailto:info@vtechbazaar.com">info@vtechbazaar.com</a>, or by calling <a href="tel:+917208077595">+91 7208077595</a>. Registered office: Shop No. 793, Samrat Ashok Nagar, M.C. Chagla Marg, Chakala Road, Vile Parle East, Mumbai, Maharashtra 400099, India.</p>
		</LegalPage>
	);
}
