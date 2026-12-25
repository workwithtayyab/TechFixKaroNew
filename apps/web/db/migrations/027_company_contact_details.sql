-- Keep public company contact details aligned with the verified business information.
INSERT INTO site_settings (key, value) VALUES
  ('contactEmail', 'info@techfixkaro.com'),
  ('vtechBazaarEmail', 'info@vtechbazaar.com'),
  ('contactPhone', '+91 7208077595'),
  ('website', 'https://techfixkaro.com'),
  ('headOffice', 'Shop No. 793, Samrat Ashok Nagar, M.C. Chagla Marg, Chakala Road, Vile Parle East, Mumbai, Maharashtra 400099, India')
ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value;
