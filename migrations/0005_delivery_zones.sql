INSERT INTO delivery_zones (id, name, division, district, fee_minor, free_over_minor, min_days, max_days, instructions, position, is_active, created_at, updated_at) VALUES
  ('zon_default_dhaka', 'Dhaka city', 'Dhaka', 'Dhaka', 6000, 50000000, 1, 2, 'Delivered by our own rider inside Dhaka city.', 1, 1, 1767225600000, 1767225600000),
  ('zon_default_elsewhere', 'Everywhere else', '', '', 12000, NULL, 2, 5, 'Sent by courier to all 64 districts.', 2, 1, 1767225600000, 1767225600000);
