-- =====================================================
-- VISWA Online Shopping Website - Sample Products
-- Run AFTER schema.sql. Safe to run more than once:
-- INSERT IGNORE skips products whose id already exists.
--
-- Run from PowerShell (XAMPP):
--   Get-Content C:\vishwa\backend\database\seed.sql | & 'C:\xampp\mysql\bin\mysql.exe' -u root
--
-- Images: product photos from the DummyJSON demo catalog
-- (cdn.dummyjson.com). They need an internet connection.
-- =====================================================

USE viswa_db;

INSERT IGNORE INTO products
    (id, name, description, price, old_price, category, image, stock)
VALUES
-- ---------------- ELECTRONICS ----------------
(1,  'Solo Microwave Oven 20L',
     'Compact 20-litre microwave with 5 power levels, auto-cook menus and a child lock. Ideal for reheating, defrosting and quick cooking.',
     6499.00, 7999.00, 'Electronics',
     'https://cdn.dummyjson.com/product-images/kitchen-accessories/microwave-oven/1.webp', 15),

(2,  'Hand Blender 400W',
     'Stainless-steel blade hand blender with 2 speeds. Perfect for soups, smoothies and baby food.',
     1299.00, 1799.00, 'Electronics',
     'https://cdn.dummyjson.com/product-images/kitchen-accessories/hand-blender/1.webp', 30),

(3,  'Single Plate Electric Stove',
     '1500W electric hot plate with adjustable temperature control and overheat protection.',
     1899.00, 2399.00, 'Electronics',
     'https://cdn.dummyjson.com/product-images/kitchen-accessories/electric-stove/1.webp', 20),

(4,  'Selfie Stick Monopod',
     'Extendable aluminium selfie stick with a 360-degree rotating phone holder. Fits most smartphones.',
     499.00, 799.00, 'Electronics',
     'https://cdn.dummyjson.com/product-images/mobile-accessories/selfie-stick-monopod/1.webp', 50),

-- ---------------- FASHION ----------------
(5,  'Men Cotton Check Shirt',
     'Regular-fit full-sleeve check shirt in soft breathable cotton. Smart casual wear for office or outings.',
     899.00, 1299.00, 'Fashion',
     'https://cdn.dummyjson.com/product-images/mens-shirts/men-check-shirt/1.webp', 40),

(6,  'Girls Floral Summer Dress',
     'Light and comfortable sleeveless summer dress with a flowing fit. Easy to wash.',
     749.00, 999.00, 'Fashion',
     'https://cdn.dummyjson.com/product-images/tops/girl-summer-dress/1.webp', 25),

(7,  'Women Black Handbag',
     'Spacious faux-leather handbag with a zip closure, inner pockets and a detachable strap.',
     1499.00, 2199.00, 'Fashion',
     'https://cdn.dummyjson.com/product-images/womens-bags/women-handbag-black/1.webp', 18),

(8,  'Classic UV400 Sunglasses',
     'Timeless frame sunglasses with UV400 protection lenses. Lightweight and unisex.',
     599.00, 999.00, 'Fashion',
     'https://cdn.dummyjson.com/product-images/sunglasses/classic-sun-glasses/1.webp', 35),

(9,  'Brown Leather Strap Watch',
     'Analog wrist watch with a genuine leather strap, stainless-steel case and water resistance.',
     1799.00, 2499.00, 'Fashion',
     'https://cdn.dummyjson.com/product-images/mens-watches/brown-leather-belt-watch/1.webp', 22),

-- ---------------- FOOTWEAR ----------------
(10, 'Sports Running Sneakers',
     'Cushioned running sneakers with a breathable mesh upper and a grippy rubber sole.',
     1999.00, 2999.00, 'Footwear',
     'https://cdn.dummyjson.com/product-images/mens-shoes/sports-sneakers-off-white-red/1.webp', 28),

(11, 'Women Red Heels',
     'Elegant red block heels with a cushioned footbed. Great for parties and festive wear.',
     1299.00, 1799.00, 'Footwear',
     'https://cdn.dummyjson.com/product-images/womens-shoes/red-shoes/1.webp', 16),

(12, 'Women Golden Party Shoes',
     'Shimmering golden shoes with a comfortable fit, made for weddings and celebrations.',
     1599.00, 2199.00, 'Footwear',
     'https://cdn.dummyjson.com/product-images/womens-shoes/golden-shoes-woman/1.webp', 12),

-- ---------------- BEAUTY ----------------
(13, 'Matte Red Lipstick',
     'Long-lasting, highly pigmented matte lipstick enriched with vitamin E.',
     349.00, 499.00, 'Beauty',
     'https://cdn.dummyjson.com/product-images/beauty/red-lipstick/1.webp', 60),

(14, 'Glossy Red Nail Polish',
     'Quick-dry, chip-resistant nail polish with a high-shine glossy finish.',
     199.00, 299.00, 'Beauty',
     'https://cdn.dummyjson.com/product-images/beauty/red-nail-polish/1.webp', 70),

(15, 'Eyeshadow Palette with Mirror',
     'Multi-shade eyeshadow palette with matte and shimmer tones and a built-in mirror.',
     699.00, 999.00, 'Beauty',
     'https://cdn.dummyjson.com/product-images/beauty/eyeshadow-palette-with-mirror/1.webp', 40),

(16, 'Compact Face Powder',
     'Lightweight setting powder that controls shine and gives a smooth natural finish.',
     399.00, 549.00, 'Beauty',
     'https://cdn.dummyjson.com/product-images/beauty/powder-canister/1.webp', 45),

-- ---------------- HOME & KITCHEN ----------------
(17, 'Modern Table Lamp',
     'Decorative bedside table lamp with a fabric shade and warm, soft lighting.',
     1199.00, 1599.00, 'Home & Kitchen',
     'https://cdn.dummyjson.com/product-images/home-decoration/table-lamp/1.webp', 20),

(18, 'Ceramic Plant Pot',
     'Glazed ceramic plant pot with a drainage hole. Suitable for indoor plants and succulents.',
     449.00, 599.00, 'Home & Kitchen',
     'https://cdn.dummyjson.com/product-images/home-decoration/plant-pot/1.webp', 35),

(19, 'Family Tree Photo Frame',
     'Wall-mounted family tree frame that holds multiple photos. A thoughtful gift.',
     899.00, 1299.00, 'Home & Kitchen',
     'https://cdn.dummyjson.com/product-images/home-decoration/family-tree-photo-frame/1.webp', 15),

(20, 'Insulated Lunch Box',
     'Leak-proof multi-compartment lunch box that keeps food warm. BPA free.',
     549.00, 799.00, 'Home & Kitchen',
     'https://cdn.dummyjson.com/product-images/kitchen-accessories/lunch-box/1.webp', 50),

(21, 'Carbon Steel Wok',
     'Heavy-gauge carbon steel wok with a wooden handle for stir-frying and deep cooking.',
     999.00, 1399.00, 'Home & Kitchen',
     'https://cdn.dummyjson.com/product-images/kitchen-accessories/carbon-steel-wok/1.webp', 25),

-- ---------------- SPORTS ----------------
(22, 'Kashmir Willow Cricket Bat',
     'Full-size Kashmir willow cricket bat with a cane handle and a rubber grip.',
     1499.00, 1999.00, 'Sports',
     'https://cdn.dummyjson.com/product-images/sports-accessories/cricket-bat/1.webp', 20),

(23, 'Leather Cricket Ball',
     'Hand-stitched red leather cricket ball for practice and matches.',
     399.00, 549.00, 'Sports',
     'https://cdn.dummyjson.com/product-images/sports-accessories/cricket-ball/1.webp', 60),

(24, 'Training Football Size 5',
     'Durable size-5 football with a machine-stitched cover for grass and turf.',
     699.00, 999.00, 'Sports',
     'https://cdn.dummyjson.com/product-images/sports-accessories/football/1.webp', 30),

(25, 'Tennis Racket',
     'Lightweight aluminium tennis racket with a comfortable grip and a cover.',
     1899.00, 2499.00, 'Sports',
     'https://cdn.dummyjson.com/product-images/sports-accessories/tennis-racket/1.webp', 14),

(26, 'Feather Shuttlecock (Pack of 6)',
     'Tournament-grade feather shuttlecocks with stable flight and good durability.',
     549.00, 699.00, 'Sports',
     'https://cdn.dummyjson.com/product-images/sports-accessories/feather-shuttlecock/1.webp', 40);
