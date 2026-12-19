-- Replace the original seed copy with the current plain-language About page text.
-- Only update unchanged seed values so admin-edited content is preserved.
UPDATE site_settings
SET value = 'Security and technology services'
WHERE key = 'aboutHeroHeadline'
  AND value LIKE 'Smart Security.%Complete Solutions.';

UPDATE site_settings
SET value = 'Tecelix Solutions Pvt. Ltd. is the Mumbai-based parent company of VtechBazaar.com and TechFixKaro.'
WHERE key = 'aboutHeroIntro'
  AND value LIKE '%professionally managed technology and security solutions provider%'
  AND value LIKE '%VtechBazaar.com%TechFixKaro%';

UPDATE site_settings
SET value = 'Tecelix Solutions Pvt. Ltd. is based in Mumbai, Maharashtra. The group operates VtechBazaar.com, an online store for electronics and technology products, and TechFixKaro, which provides security system installation, computer services, networking, and maintenance.

TechFixKaro serves homes and businesses in Mumbai, Navi Mumbai, and Thane, and supports projects across India.'
WHERE key = 'aboutOverview'
  AND value LIKE '%professionally managed technology and security solutions provider%'
  AND value LIKE '%deep technical expertise%';

UPDATE site_settings
SET value = 'To provide practical technology and security services to homes and businesses in Mumbai and nearby areas.'
WHERE key = 'visionText'
  AND value LIKE '%most trusted technology partner%';

UPDATE site_settings
SET value = 'To help customers choose, install, and maintain technology systems, with clear information about the work and service options.'
WHERE key = 'missionText'
  AND value LIKE '%deliver excellence through innovative products%';
