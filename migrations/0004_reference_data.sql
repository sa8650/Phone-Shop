INSERT INTO admin_roles (id, name, description, permissions, is_system, created_at, updated_at) VALUES ('role_owner', 'Owner (super administrator)', 'Every permission, including staff and both settings pages.', '["*"]', 1, 1767225600000, 1767225600000);
INSERT INTO admin_roles (id, name, description, permissions, is_system, created_at, updated_at) VALUES ('role_manager', 'Manager', 'Runs the shop day to day, without staff administration.', '["dashboard.view","orders.view","orders.manage","orders.verify_payment","orders.cancel","orders.refund","products.view","products.manage","products.publish","catalog.manage","inventory.manage","customers.view","customers.manage","reviews.moderate","coupons.manage","promotions.manage","homepage.manage","content.manage","messages.manage","newsletter.manage","settings.shop","audit.view","health.view"]', 1, 1767225600000, 1767225600000);
INSERT INTO admin_roles (id, name, description, permissions, is_system, created_at, updated_at) VALUES ('role_orders', 'Order staff', 'Packs, ships and closes orders, and checks manual payments.', '["dashboard.view","orders.view","orders.manage","orders.verify_payment","products.view","inventory.manage","customers.view","messages.manage","health.view"]', 1, 1767225600000, 1767225600000);
INSERT INTO admin_roles (id, name, description, permissions, is_system, created_at, updated_at) VALUES ('role_support', 'Support staff', 'Answers customers, follows deliveries and handles returns.', '["orders.view","orders.refund","customers.view","reviews.moderate","messages.manage"]', 1, 1767225600000, 1767225600000);

INSERT INTO categories (id, slug, name, blurb, description, seo_title, seo_description, position, is_active, created_at, updated_at) VALUES ('cat_smartphones', 'smartphones', 'Smartphones', 'New and certified pre-owned phones', 'Brand new sealed phones and used phones that our technicians have tested, graded and photographed one by one.', 'Smartphones in Bangladesh, new and used', 'Buy new and used smartphones from a single trusted shop. Clear condition grades, real photos, warranty and delivery across Bangladesh.', 1, 1, 1767225600000, 1767225600000);
INSERT INTO categories (id, slug, name, blurb, description, seo_title, seo_description, position, is_active, created_at, updated_at) VALUES ('cat_laptops', 'laptops', 'Laptops', 'Work, study and gaming machines', 'New laptops and tested pre-owned business machines, with the exact processor, memory, storage and battery health written down.', 'Laptops in Bangladesh, new and used', 'New and used laptops with honest specifications, battery health and warranty. Delivered across Bangladesh.', 2, 1, 1767225600000, 1767225600000);
INSERT INTO categories (id, slug, name, blurb, description, seo_title, seo_description, position, is_active, created_at, updated_at) VALUES ('cat_gadgets', 'gadgets', 'Gadgets', 'Watches, tablets, audio and more', 'Smartwatches, tablets, earbuds, headphones, speakers and portable electronics, new or in tested used condition.', 'Gadgets: smartwatches, tablets, audio and more', 'Shop smartwatches, tablets, earbuds, headphones and speakers with clear condition and warranty information.', 3, 1, 1767225600000, 1767225600000);
INSERT INTO categories (id, slug, name, blurb, description, seo_title, seo_description, position, is_active, created_at, updated_at) VALUES ('cat_phone-accessories', 'phone-accessories', 'Phone Accessories', 'Power, protection and audio', 'Chargers, cables, covers, screen protectors, power banks, earphones and mounts that fit the phones we sell.', 'Phone accessories: chargers, covers and power banks', 'Chargers, cables, covers, screen protectors and power banks for the phones we sell, with delivery across Bangladesh.', 4, 1, 1767225600000, 1767225600000);
INSERT INTO categories (id, slug, name, blurb, description, seo_title, seo_description, position, is_active, created_at, updated_at) VALUES ('cat_laptop-accessories', 'laptop-accessories', 'Laptop Accessories', 'Keyboards, hubs, stands and storage', 'Laptop chargers, keyboards, mice, stands, cooling pads, hubs, adapters and storage for work and study.', 'Laptop accessories: chargers, hubs, stands and storage', 'Laptop chargers, keyboards, mice, stands, cooling pads, hubs and storage drives, delivered across Bangladesh.', 5, 1, 1767225600000, 1767225600000);

INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_apple', 'Apple', 'apple', '', 1, 1, 1767225600000, 1767225600000);
INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_samsung', 'Samsung', 'samsung', '', 2, 1, 1767225600000, 1767225600000);
INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_xiaomi', 'Xiaomi', 'xiaomi', '', 3, 1, 1767225600000, 1767225600000);
INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_oneplus', 'OnePlus', 'oneplus', '', 4, 1, 1767225600000, 1767225600000);
INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_realme', 'Realme', 'realme', '', 5, 1, 1767225600000, 1767225600000);
INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_oppo', 'Oppo', 'oppo', '', 6, 1, 1767225600000, 1767225600000);
INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_vivo', 'Vivo', 'vivo', '', 7, 1, 1767225600000, 1767225600000);
INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_dell', 'Dell', 'dell', '', 8, 1, 1767225600000, 1767225600000);
INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_hp', 'HP', 'hp', '', 9, 1, 1767225600000, 1767225600000);
INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_lenovo', 'Lenovo', 'lenovo', '', 10, 1, 1767225600000, 1767225600000);
INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_asus', 'Asus', 'asus', '', 11, 1, 1767225600000, 1767225600000);
INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_acer', 'Acer', 'acer', '', 12, 1, 1767225600000, 1767225600000);
INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_apple_laptops', 'MacBook', 'macbook', '', 13, 1, 1767225600000, 1767225600000);
INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_anker', 'Anker', 'anker', '', 14, 1, 1767225600000, 1767225600000);
INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_baseus', 'Baseus', 'baseus', '', 15, 1, 1767225600000, 1767225600000);
INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_ugreen', 'Ugreen', 'ugreen', '', 16, 1, 1767225600000, 1767225600000);
INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_jbl', 'JBL', 'jbl', '', 17, 1, 1767225600000, 1767225600000);
INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_logitech', 'Logitech', 'logitech', '', 18, 1, 1767225600000, 1767225600000);
INSERT INTO brands (id, name, slug, description, position, is_active, created_at, updated_at) VALUES ('brd_soundcore', 'Soundcore', 'soundcore', '', 19, 1, 1767225600000, 1767225600000);

INSERT INTO homepage_sections (id, key, label, heading, subheading, config, position, is_enabled, updated_at) VALUES ('sec_hero', 'hero', 'Hero', 'Technology, chosen carefully', 'New and certified pre-owned phones, laptops and gadgets, backed by a shop that answers.', '{"bannerLimit":3}', 1, 1, 1767225600000);
INSERT INTO homepage_sections (id, key, label, heading, subheading, config, position, is_enabled, updated_at) VALUES ('sec_categories', 'categories', 'Shop by category', 'Five categories, nothing random', 'Every product belongs to one of the five categories we actually specialise in.', '{}', 2, 1, 1767225600000);
INSERT INTO homepage_sections (id, key, label, heading, subheading, config, position, is_enabled, updated_at) VALUES ('sec_featured', 'featured', 'Featured products', 'Picked this week', 'Devices our team would buy for themselves.', '{"limit":8}', 3, 1, 1767225600000);
INSERT INTO homepage_sections (id, key, label, heading, subheading, config, position, is_enabled, updated_at) VALUES ('sec_new', 'new_arrivals', 'New arrivals', 'Just added', 'Fresh stock, photographed and checked on arrival.', '{"limit":8}', 4, 1, 1767225600000);
INSERT INTO homepage_sections (id, key, label, heading, subheading, config, position, is_enabled, updated_at) VALUES ('sec_used', 'used_devices', 'Pre-owned collection', 'Certified pre-owned', 'Used phones and laptops with the condition, battery health and warranty written down before you buy.', '{"limit":6}', 5, 1, 1767225600000);
INSERT INTO homepage_sections (id, key, label, heading, subheading, config, position, is_enabled, updated_at) VALUES ('sec_best', 'best_sellers', 'Best sellers', 'What people keep buying', 'Ranked by real orders from this shop.', '{"limit":8}', 6, 1, 1767225600000);
INSERT INTO homepage_sections (id, key, label, heading, subheading, config, position, is_enabled, updated_at) VALUES ('sec_offers', 'offers', 'Special offers', 'On offer now', 'Live discounts, with the saving shown honestly.', '{"limit":4}', 7, 1, 1767225600000);
INSERT INTO homepage_sections (id, key, label, heading, subheading, config, position, is_enabled, updated_at) VALUES ('sec_recommended', 'recommended', 'Recommended', 'Chosen for you', 'Based on what you have looked at recently.', '{"limit":8}', 8, 1, 1767225600000);
INSERT INTO homepage_sections (id, key, label, heading, subheading, config, position, is_enabled, updated_at) VALUES ('sec_brands', 'brands', 'Popular brands', 'The names we stock', '', '{"limit":12}', 9, 1, 1767225600000);
INSERT INTO homepage_sections (id, key, label, heading, subheading, config, position, is_enabled, updated_at) VALUES ('sec_benefits', 'benefits', 'Why shop here', 'A shop, not a marketplace', 'One team answers for the stock, the price, the parcel and the warranty.', '{}', 10, 1, 1767225600000);
INSERT INTO homepage_sections (id, key, label, heading, subheading, config, position, is_enabled, updated_at) VALUES ('sec_reviews', 'reviews', 'Customer reviews', 'What buyers say', 'Every review below comes from a delivered order.', '{"limit":6}', 11, 1, 1767225600000);
INSERT INTO homepage_sections (id, key, label, heading, subheading, config, position, is_enabled, updated_at) VALUES ('sec_newsletter', 'newsletter', 'Newsletter', 'New stock, once a week', 'No spam, no daily noise. Leave your address any time.', '{}', 12, 1, 1767225600000);

INSERT INTO content_pages (slug, title, body, meta_title, meta_description, is_published, updated_at) VALUES ('about', 'About us', 'We are one shop, not a marketplace. Every phone, laptop and gadget on this website is our own stock: we choose it, check it, photograph it, price it and post it ourselves.

## What we sell

New and used smartphones, new and used laptops, gadgets, phone accessories and laptop accessories. If a product does not fit one of those five categories, we do not list it.

## How we describe used devices

A used device is never presented as new. The product page states the condition grade, the battery health where the device has a battery, the marks we found, whether the original box is included and what warranty it carries. The photographs are of the actual unit you will receive.

## How we choose what to stock

We pick models we can support: parts are available, the software still receives security updates, and we can test the device properly before it leaves the shop.

## How to reach us

Use the contact form or your order page. Our service hours and phone number are shown in the footer and on the contact page.', 'About us', 'One shop selling new and used phones, laptops, gadgets and accessories in Bangladesh, with honest condition details.', 1, 1767225600000);
INSERT INTO content_pages (slug, title, body, meta_title, meta_description, is_published, updated_at) VALUES ('contact', 'Contact us', 'Send us a message and we will reply during service hours. For a question about an order, include the order number so we can look it up straight away.

If you would rather talk, the phone number and service hours are shown beside this form.

Never send a password, a one-time code or a PIN, by email or on the phone. Our team will never ask for one.', 'Contact us', 'Contact the shop about an order, a product, a warranty claim or anything else.', 1, 1767225600000);
INSERT INTO content_pages (slug, title, body, meta_title, meta_description, is_published, updated_at) VALUES ('warranty', 'Warranty policy', 'The warranty written on a product page is the warranty that applies to that product. New products carry their manufacturer warranty. Used devices carry the shop warranty described on the product page, and accessories carry theirs.

## What the warranty covers

Faults that appear in normal use of the device. It does not cover physical damage, liquid damage, unauthorised repairs, or a battery that has simply aged within its expected life.

## How to make a claim

Contact us with the order number, the product and a description of the fault. We inspect the device at the shop. If the fault is covered, we repair or replace it within the period written on the product page. If it is not covered, we tell you why and quote for a repair.

## Proof of purchase

Keep your order number. The order is your proof of purchase, and it stays in your account, or you can look it up with the order number and the phone number used at checkout.', 'Warranty policy', 'What our new and used product warranties cover, what they exclude and how to make a claim.', 1, 1767225600000);
INSERT INTO content_pages (slug, title, body, meta_title, meta_description, is_published, updated_at) VALUES ('returns', 'Return and refund policy', 'You can return an item when it is faulty, damaged, not what you ordered, or not as described. The return period starts the day the parcel is delivered and is shown on the product page and at checkout.

## How to start a return

Open the order from your account, or look it up with the order number and phone number, then choose Return next to the item. Say what is wrong and add a photo if you can. We answer there.

## Condition of returned items

Send the item back in the condition you received it, with the accessories and packaging that came with it. Items that have been dropped, opened for repair, or damaged by liquid are not accepted for a change-of-mind return.

## Refunds

Once we receive and check the item, we refund by the method you agree with us. Refunds for cash on delivery orders are sent by bKash, Nagad, Rocket or bank transfer. We tell you the amount before we send it.

## Replacements

If the item is faulty within the replacement period written on the product page, we replace it when stock allows.', 'Return and refund policy', 'How to return an item, the condition it must be in and how refunds are paid.', 1, 1767225600000);
INSERT INTO content_pages (slug, title, body, meta_title, meta_description, is_published, updated_at) VALUES ('privacy', 'Privacy policy', 'We collect the details we need to sell you something and to keep the shop running. That means your name, phone number, email address, delivery address and the products you order.

## What we do with your details

We use them to prepare and deliver your order, to answer your messages, to keep invoices, and to send the emails you ask for, such as order updates and your sign-in codes. We do not sell your details.

## Who sees them

Our staff, and the courier that delivers your parcel. Brevo sends our email. Cloudflare hosts the website and database. Payment details you send us, such as a transaction ID, are read by the person who verifies the payment.

## Card and mobile wallet details

We never ask for a PIN, an OTP or a card number. An advance payment is verified from the transaction ID you give us, checked against our own account.

## Your choices

You can change your details and addresses in your account. Ask us to close your account and delete what we no longer need. We keep order and invoice records for as long as accounting rules require.

## Cookies

We use one cookie to keep you signed in and one to remember your cart. We do not use advertising cookies.', 'Privacy policy', 'What we collect, why we collect it, who sees it and the choices you have.', 1, 1767225600000);
INSERT INTO content_pages (slug, title, body, meta_title, meta_description, is_published, updated_at) VALUES ('terms', 'Terms and conditions', 'By ordering from this website you agree to these terms.

## Orders

An order is an offer to buy. We confirm it after checking the stock and, for advance payments, after verifying the payment. If we cannot fulfil an order we cancel it and tell you why, and any money you have paid is returned.

## Prices

Prices are in Bangladeshi taka and include any tax that applies. The price and delivery fee are calculated on our server at checkout. If a price is obviously wrong, we may cancel the order and refund you rather than sell at an error price.

## Payment

You may pay cash on delivery, or in advance by bKash, Nagad, Rocket or bank transfer. The shop treats an advance payment as confirmed only after our team verifies it.

## Delivery

Delivery times are estimates, not guarantees. Give us a reachable phone number. If a courier cannot reach you, the parcel may come back to the shop and we will contact you.

## Used devices

Used devices are sold in the condition described on the product page. Read the condition grade, battery health and notes before you buy.

## Reviews and messages

Reviews are accepted only from customers with a delivered order for that product. We may hide a review that breaks the rules, but we do not remove honest criticism. Do not post unlawful, abusive or misleading content.

## Liability

We are responsible for the goods we sell and for the service we provide. Nothing here limits rights you have under Bangladeshi law.', 'Terms and conditions', 'The rules for buying from this shop: orders, prices, payment, delivery and reviews.', 1, 1767225600000);
INSERT INTO content_pages (slug, title, body, meta_title, meta_description, is_published, updated_at) VALUES ('delivery', 'Delivery policy', 'We deliver across Bangladesh with couriers we choose, and you can collect from the shop when pickup is enabled.

The delivery fee and the estimated number of days for your district are shown at checkout before you place the order. Orders above a set amount are delivered free, as shown in the shop.

## Tracking

When a parcel is handed to a courier, our team records the courier name and the consignment number on the order. The order page shows that information and each status change afterwards. If no consignment number has been recorded yet, the order page says so rather than showing an invented one.

## Receiving a parcel

Check the outside of the box before you pay the courier. If it is open or damaged, take a photo and refuse it, or accept it and request a return the same day. For a high-value device, unbox it in front of the delivery person if you can.

## If delivery fails

Keep your phone reachable on the delivery day. If the courier cannot reach you, we try again or bring the parcel back and contact you.', 'Delivery policy', 'Delivery fees, estimated times, tracking and what to do if a delivery fails.', 1, 1767225600000);

INSERT INTO faqs (id, question, answer, topic, position, is_published, created_at, updated_at) VALUES ('faq_order_guest', 'Do I need an account to order?', 'No. You can check out as a guest with your name, phone number, email and delivery address. An account lets you track every order in one place, save a wishlist and write reviews.', 'Ordering', 1, 1, 1767225600000, 1767225600000);
INSERT INTO faqs (id, question, answer, topic, position, is_published, created_at, updated_at) VALUES ('faq_order_track', 'How do I track my order?', 'Open the order from your account, or use the track order page with your order number and the phone number you used at checkout. The page shows the real saved status and, once we hand the parcel to a courier, its consignment number.', 'Ordering', 2, 1, 1767225600000, 1767225600000);
INSERT INTO faqs (id, question, answer, topic, position, is_published, created_at, updated_at) VALUES ('faq_pay_methods', 'Which payment methods can I use?', 'Cash on delivery, bKash, Nagad, Rocket or bank transfer, whichever the shop has enabled. The options and the account numbers are shown at checkout.', 'Payment', 3, 1, 1767225600000, 1767225600000);
INSERT INTO faqs (id, question, answer, topic, position, is_published, created_at, updated_at) VALUES ('faq_pay_verify', 'Why does my payment say awaiting verification?', 'For a mobile wallet or bank transfer, our team compares the transaction ID you sent with the money that arrived in our account. Until a person confirms it, the order shows the payment as awaiting verification. It is never marked paid automatically.', 'Payment', 4, 1, 1767225600000, 1767225600000);
INSERT INTO faqs (id, question, answer, topic, position, is_published, created_at, updated_at) VALUES ('faq_used_grading', 'How do you grade used phones and laptops?', 'Each used device gets a grade that describes its outside: A+ looks like new, A has light signs of use, B has visible marks and C has clear cosmetic wear. The product page also states battery health, any defects, what is included and the warranty.', 'Products', 5, 1, 1767225600000, 1767225600000);
INSERT INTO faqs (id, question, answer, topic, position, is_published, created_at, updated_at) VALUES ('faq_warranty', 'Is there a warranty on used devices?', 'Yes. Used phones and laptops carry the shop warranty written on their product page, usually 30 days, covering faults that appear in normal use. Physical or liquid damage is not covered.', 'Warranty', 6, 1, 1767225600000, 1767225600000);
INSERT INTO faqs (id, question, answer, topic, position, is_published, created_at, updated_at) VALUES ('faq_return', 'Can I return something I do not like?', 'If the change-of-mind return is enabled by the shop, you can return an unused item in its packaging within the return period. Faulty, damaged or wrongly described items are always accepted for inspection. Start the return from the order page.', 'Returns', 7, 1, 1767225600000, 1767225600000);
INSERT INTO faqs (id, question, answer, topic, position, is_published, created_at, updated_at) VALUES ('faq_review', 'Who can write a review?', 'Only a customer with a delivered order for that product, once per item bought. Reviews are published after moderation, and a photo can be attached.', 'Reviews', 8, 1, 1767225600000, 1767225600000);
INSERT INTO faqs (id, question, answer, topic, position, is_published, created_at, updated_at) VALUES ('faq_stock', 'The item I want is sold out. What now?', 'Out-of-stock variants cannot be added to the cart. Contact us and we will tell you when stock is expected, or suggest an equivalent model.', 'Products', 9, 1, 1767225600000, 1767225600000);
INSERT INTO faqs (id, question, answer, topic, position, is_published, created_at, updated_at) VALUES ('faq_pickup', 'Can I collect from the shop?', 'If store pickup is enabled, choose it at checkout. The shop address and pickup hours are shown before you confirm, and we tell you when the order is ready.', 'Delivery', 10, 1, 1767225600000, 1767225600000);
