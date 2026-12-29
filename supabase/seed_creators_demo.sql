-- Optional Demo Creator Seed for SupportKori-style /discover testing
-- Run AFTER 20261229000010_creators_marketplace.sql and seed.sql

-- 1. Promote customer.test@sourcehub.test into a Verified & Featured Demo Creator
update public.profiles
set
  account_type = 'creator',
  username = coalesce(username, 'md-sohel'),
  full_name = coalesce(nullif(full_name, ''), 'Md. Sohel'),
  bio = 'Full-stack Next.js & SaaS builder sharing production templates, automation scripts, and UI kits.',
  creator_category = 'Developers',
  support_price = 50,
  is_verified = true,
  is_featured_creator = true,
  onboarding_completed = true
where lower(email) = 'customer.test@sourcehub.test';

-- 2. Assign up to 4 existing demo products to this creator so they appear on /c/md-sohel
update public.products
set created_by = (select id from public.profiles where lower(email) = 'customer.test@sourcehub.test' limit 1)
where is_demo = true
  and created_by is null
  and id in (
    select id from public.products where is_demo = true order by created_at desc limit 4
  );
