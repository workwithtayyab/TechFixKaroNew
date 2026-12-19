 -- Seed data for services and site_settings

  -- Seed the initial service schema. The icon column is added by migration 004.
  INSERT INTO services (name, description, ordering, is_active) VALUES
  ('CCTV Camera Installation', 'Professional CCTV installation for homes, offices, and commercial spaces with remote monitoring.', 1, true),
  ('Computer Repair & Maintenance', 'Hardware diagnostics, OS installation, virus removal, and performance optimization.', 2, true),
  ('Laptop Repair Services', 'Screen replacement, keyboard repair, battery replacement, and component-level motherboard repair.', 3, true),
  ('Network & WiFi Setup', 'Structured cabling, WiFi mesh installation, network configuration, and troubleshooting.', 4, true),
  ('Data Recovery', 'Professional data recovery from hard drives, SSDs, USB drives, and memory cards.', 5, true),
  ('IT AMC & Support', 'Annual Maintenance Contracts for businesses including on-site support and remote monitoring.', 6, true)
  ON CONFLICT DO NOTHING;

  -- Insert default site settings
  INSERT INTO site_settings (key, value) VALUES
  ('contactEmail', 'info@techfixkaro.com'),
  ('contactPhone', '7208077595'),
  ('website', 'https://www.techfixkaro.com'),
  ('locationCity', 'Mumbai, Maharashtra, India'),
  ('registeredName', 'Tecelix Solutions Pvt. Ltd. / TechFixKaro'),
  ('headOffice', 'Mumbai, Maharashtra, India'),
  ('serviceCoverage', 'Mumbai, Navi Mumbai, Thane + Pan-India project support'),
  ('aboutHeroHeadline', 'Smart Security.\nReliable Tech.\nComplete Solutions.'),
  ('aboutHeroIntro', 'Tecelix Solutions Pvt. Ltd. is a professionally managed technology and security solutions provider -- and the parent company
  of VtechBazaar.com & TechFixKaro.'),
  ('aboutOverview', 'Tecelix Solutions Pvt. Ltd. / TechFixKaro is a professionally managed technology and security solutions provider headquartered
  in Mumbai, Maharashtra. Established with a vision to bridge the gap between advanced technology and everyday security needs, we deliver integrated
  solutions for residential, commercial, and industrial clients across India.

  We combine deep technical expertise with a customer-first approach to provide reliable, scalable, and cost-effective services in surveillance, IT
  infrastructure, and smart security products.'),
  ('visionText', 'To be Mumbai''s most trusted technology partner for smart, secure, and sustainable solutions that empower businesses and protect
  communities.'),
  ('missionText', 'To deliver excellence through innovative products, skilled service, and transparent practices. We aim to simplify technology
  adoption while ensuring 24/7 reliability and measurable ROI for our clients.')
  ON CONFLICT (key) DO NOTHING;
