import type { Route } from './+types/privacy';
import { LegalPage } from '@/components/legal-page';
import { seo } from '@/lib/seo';

export function meta({ matches, location }: Route.MetaArgs) {
	return seo({ matches, location }, { title: 'Privacy Notice | TechFixKaro', description: 'How TechFixKaro handles information submitted through this website.' });
}

export default function PrivacyPage() {
	return (
		<LegalPage title="Privacy notice" updated="24 November 2026">
			<p>Tecelix Solutions Pvt. Ltd. (“Tecelix”, “we”, “us”) operates TechFixKaro. This notice explains how we handle information you submit through this website.</p>
			<h2>Information you provide</h2>
			<p>When you send a service request, we collect your name, phone number, selected services and service area, preferred contact method and time, and the description you provide. Email is optional unless you choose email as your contact method. We also record your confirmation that you have read this notice. If you use the location button, your browser may share your approximate device coordinates with this page; those exact coordinates stay on your device and are not included with the request.</p>
			<h2>Customer accounts</h2>
			<p>If you create a customer account, we store your name, email address, and a protected password hash to provide account sign-in. Account sessions are stored in a secure, HTTP-only browser cookie and expire after 30 days. You can sign out from your account page.</p>
			<h2>Why we use it</h2>
			<p>We use enquiry information to review and respond to your request, contact you about the requested service, and keep records needed to manage the enquiry or a resulting service relationship.</p>
			<h2>Who receives it and how long we keep it</h2>
			<p>Your enquiry is made available to authorised Tecelix personnel who handle customer requests. Our website, database, and email providers may process it to operate the enquiry service. If staff email notifications are enabled, Resend may process an email alert containing request details. If you choose to continue to WhatsApp after submitting the form, WhatsApp receives the prefilled message only when you review and send it in WhatsApp. We retain enquiry details for as long as reasonably needed to handle the request, any resulting service relationship, and applicable legal obligations, then delete or securely dispose of them when no longer required. We use the details for enquiry handling and follow-up; any separate marketing use requires a separate notice and choice where required.</p>
			<h2>Your choices and requests</h2>
			<p>You may contact us to ask about, correct, or request deletion of information you submitted, or to withdraw consent where applicable. Withdrawal does not affect processing already carried out. We may need to retain some information where the law requires it or it is needed to address an existing service request.</p>
			<h2>Contact</h2>
			<p>For privacy questions or requests, email <a href="mailto:info@techfixkaro.com">info@techfixkaro.com</a> or call <a href="tel:+917208077595">+91 7208077595</a>. Tecelix Solutions Pvt. Ltd.’s registered office is Shop No. 793, Samrat Ashok Nagar, M.C. Chagla Marg, Chakala Road, Vile Parle East, Mumbai, Maharashtra 400099, India. Please do not include sensitive personal information in an enquiry unless it is necessary for your request.</p>
			<p>This notice describes the website enquiry process. Tecelix may provide additional notices for specific products or services. We may update this notice when our practices change.</p>
		</LegalPage>
	);
}
