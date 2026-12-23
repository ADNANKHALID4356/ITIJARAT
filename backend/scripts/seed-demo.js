#!/usr/bin/env node
/**
 * Local demo data for International Tijarat.
 *
 * Seeds a realistic storefront (categories, ~35 products, homepage banners,
 * category tiles, cards, featured/premium sections) using the product
 * photography already in backend/uploads, plus a local admin account.
 *
 *   npm run seed                 # seed an empty database
 *   npm run seed -- --reset      # wipe catalogue/homepage collections first
 *
 * Admin password: SEED_ADMIN_PASSWORD env var, otherwise a random one is
 * generated and printed once.
 *
 * Safety: refuses to run when NODE_ENV=production, and refuses to touch a
 * database that already has products unless --reset is given.
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const mongoose = require('mongoose');

const User = require('../models/User');
const Category = require('../models/Category');
const Product = require('../models/Product');
const HomepageBanner = require('../models/HomepageBanner');
const HomepageCategory = require('../models/HomepageCategory');
const HomepageStaticCategory = require('../models/HomepageStaticCategory');
const HomepageCard = require('../models/HomepageCard');
const HeroCard = require('../models/HeroCard');
const { optimizeImage } = require('../middleware/imageOptimization');
const FeaturedProducts = require('../models/FeaturedProducts');
const PremiumProducts = require('../models/PremiumProducts');
const Review = require('../models/Review');
const BestSellerPicks = require('../models/BestSellerPicks');

const RESET = process.argv.includes('--reset');
const UPLOADS = path.join(__dirname, '..', 'uploads');
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || 'admin@it-demo.com';

// ---------------------------------------------------------------------------
// Images (original files; the API derives -300w/-600w/-1200w AVIF/WebP)
// ---------------------------------------------------------------------------
const P = (id) => `product-${id}`; // products folder - stored as bare filename
const CAT = (file) => `/uploads/homepage-categories/${file}`;

const productImages = {
  greenOnyxPlates: P('1793600889576-pt81h50xc.png'),
  greyPlates: P('1793601011435-xmzymuboj.png'),
  greyPlates2: P('1793683901594-i4svnrvpz.png'),
  redBlackCoasters: P('1793601032585-h0gww13cs.png'),
  redBlackCoasters2: P('1793683645867-mtg3syfm0.png'),
  blackPedestal: P('1793647037625-1lity3fm5.png'),
  blackPedestal2: P('1793731000995-id7o74lpw.png'),
  proEarbuds: P('1793683277107-1wfecyy4w.jpeg'),
  carMount: P('1793683311440-rab9udtp2.jpeg'),
  carMount2: P('1793794248087-7wt4ss4hd.jpg'),
  pinkEarbuds: P('1793683336400-62fo9sbrk.jpeg'),
  pinkEarbuds2: P('1793794287550-uufda9tg3.jpg'),
  goldWatch: P('1793683359351-2w7apppnp.jpeg'),
  goldWatch2: P('1793794214054-c2gwfj6ek.jpg'),
  colognSet: P('1793683392414-5kvkuhdle.jpeg'),
  noirParfum: P('1793683533052-mqy0znffc.jpeg'),
  noirParfum2: P('1793794322381-ix8y2v6j4.jpg'),
  blackGoblets: P('1793683601830-ji2o92fli.png'),
  onyxJugSet: P('1793683624233-g9qbg62lb.png'),
  onyxJugSet2: P('1793683869339-dw1gi76nk.png'),
  lapisBowl: P('1793683673504-xznnvoac4.png'),
  lapisBowl2: P('1793736164163-vtay2lv4y.png'),
  onyxGoblets: P('1793683810363-h6qpgqxlj.png'),
  onyxGoblets2: P('1793736088557-0x40lqt6i.png'),
  whiteTray: P('1793683831377-d6kvh2j2g.png'),
  rossoPlatters: P('1793683849133-u5cp2vfpp.png'),
  rossoPlatters2: P('1793736127585-co2hh91yh.png'),
  pedestalBasin: P('1793684469078-t4g76n05q.jpg'),
  mortarPestle: P('1793684479395-vxvx5nhwp.jpg'),
  roughSink: P('1793684489156-zcpiq0z69.jpg'),
  blackSink: P('1793684501061-fgacu03rw.jpg'),
  soapDishes: P('1793684514369-i4w0yqgb6.jpg'),
  figurine: P('1793684531492-9m20rsztp.jpg'),
  redVase: P('1793684546902-micustox7.jpg'),
  stoneSphere: P('1793684567723-ai7sdwmfg.jpg'),
  candleHolders: P('1793684581007-2sf8dwjyf.jpg'),
  onyxSphere: P('1793684610704-3n7h8np7l.jpg'),
  dessertCups: P('1793731363510-5bnmbq59n.jpg'),
  slateBookends: P('1793731467520-lx2bn8feq.jpg'),
  rossoTray: P('1793731510369-z6kkfpqbg.jpg'),
  greyPlatter: P('1793736050666-h5xqc85qn.png'),
  powerBank: P('1793794167651-00nyxi9yg.jpg'),
  // Lifestyle shots that live in the homepage-categories folder
  crystalWatch: CAT('category-1793815397077-836363212.webp'),
  crystalWatch2: CAT('category-1793816905935-336114443.webp'),
  chronograph: CAT('category-1793815416568-139349883.webp'),
  chronograph2: CAT('category-1793816896173-254663545.webp'),
  navyParfum: CAT('category-1793619405207-191746323.webp'),
  navyParfum2: CAT('category-1793815429240-284107099.webp'),
  smokeMist: CAT('category-1793619411507-584868165.webp'),
  bridalSet: CAT('category-1793818960550-503515672.jpg'),
  filigreeRing: CAT('category-1793819057356-296441567.jpg'),
  leafBangle: CAT('category-1793819069869-808111728.jpg'),
  leafBangle2: CAT('category-1793819072445-325583200.jpg'),
  classicWatch: CAT('category-1793819011145-19019855.jpg'),
};

// ---------------------------------------------------------------------------
// Catalogue
// ---------------------------------------------------------------------------
const categories = [
  { key: 'marble', name: 'Marble & Onyx Homeware', description: 'Hand-finished serveware, platters and drinkware carved from natural marble and onyx by artisans in Pakistan.' },
  { key: 'basins', name: 'Stone Basins & Sinks', description: 'Statement vessel sinks and pedestal basins carved from solid marble for modern bathrooms.' },
  { key: 'decor', name: 'Home Décor', description: 'Sculptural stone accents, candle holders and keepsakes that bring natural texture into any room.' },
  { key: 'watches', name: 'Watches', description: 'Classic and contemporary timepieces for men and women, from everyday steel to crystal-set statement pieces.' },
  { key: 'fragrances', name: 'Fragrances', description: 'Long-lasting eau de parfums, colognes and body mists with rich oriental and fresh signatures.' },
  { key: 'electronics', name: 'Electronics & Gadgets', description: 'Wireless audio, fast chargers and in-car accessories built for everyday convenience.' },
  { key: 'jewellery', name: 'Jewellery', description: 'Gold-plated bridal sets, bangles and rings for weddings, gifting and special occasions.' },
];

// price / originalPrice in PKR
const products = [
  // Marble & Onyx Homeware
  { cat: 'marble', sku: 'MRB-001', title: 'Green Onyx Dessert Plates - Set of 6', price: 8500, originalPrice: 9900, stock: 24, img: ['greenOnyxPlates'], brand: 'Tijarat Stoneworks',
    description: 'Six translucent green onyx plates, each cut from a single block so every swirl of colour is unique. Polished to a soft sheen and finished with felt-friendly bases - ideal for desserts, appetisers or display.',
    specs: { Material: 'Natural green onyx', Diameter: '15 cm', Pieces: '6 plates', Care: 'Hand wash, avoid acidic foods resting for long periods' } },
  { cat: 'marble', sku: 'MRB-002', title: 'Grey Emperador Marble Serving Plates - Set of 4', price: 7200, stock: 30, img: ['greyPlates', 'greyPlates2'], brand: 'Tijarat Stoneworks',
    description: 'Warm grey Emperador marble with natural white veining, shaped into shallow serving plates with a raised rim. Heavy, cool to the touch and perfect for cheese, fruit or sweets.',
    specs: { Material: 'Emperador marble', Diameter: '20 cm', Pieces: '4 plates', Finish: 'Honed and sealed' } },
  { cat: 'marble', sku: 'MRB-003', title: 'Red & Black Marble Nesting Platter Set', price: 6800, originalPrice: 7800, stock: 18, img: ['redBlackCoasters', 'redBlackCoasters2'], brand: 'Tijarat Stoneworks',
    description: 'Two three-piece nesting sets in contrasting Rosso Levanto red and Marquina black marble. Use them together as a tiered centrepiece or separately as coasters and trinket trays.',
    specs: { Material: 'Rosso Levanto & Marquina marble', Sizes: '10 / 14 / 18 cm', Pieces: '6 (2 sets of 3)' } },
  { cat: 'marble', sku: 'MRB-004', title: 'Black Marble Pedestal Fruit Bowl', price: 9500, stock: 12, img: ['blackPedestal', 'blackPedestal2'], brand: 'Tijarat Stoneworks',
    description: 'A footed bowl turned from solid black marble with delicate white veins. Its raised pedestal lifts fruit, pastries or decorative spheres into a sculptural centrepiece.',
    specs: { Material: 'Black Marquina marble', Diameter: '28 cm', Height: '11 cm', Weight: '3.2 kg' } },
  { cat: 'marble', sku: 'MRB-005', title: 'Black Marble Wine Goblets - Pair', price: 5500, stock: 20, img: ['blackGoblets'], brand: 'Tijarat Stoneworks',
    description: 'A pair of hand-turned goblets in polished black marble. Naturally keeps drinks cool and doubles as an elegant candle or tealight holder.',
    specs: { Material: 'Black marble', Height: '12 cm', Capacity: '180 ml', Pieces: '2 goblets' } },
  { cat: 'marble', sku: 'MRB-006', title: 'White Onyx Water Jug with 6 Tumblers', price: 14500, originalPrice: 16500, stock: 8, img: ['onyxJugSet', 'onyxJugSet2'], brand: 'Tijarat Stoneworks',
    description: 'A complete seven-piece drinking set in honey-veined white onyx: one handled jug and six straight tumblers. A traditional gift for weddings and housewarmings.',
    specs: { Material: 'White onyx', 'Jug capacity': '1 litre', 'Tumbler capacity': '200 ml', Pieces: '7' } },
  { cat: 'marble', sku: 'MRB-007', title: 'Lapis Blue Sodalite Serving Bowl', price: 18500, stock: 5, img: ['lapisBowl', 'lapisBowl2'], brand: 'Tijarat Stoneworks',
    description: 'Carved from deep blue sodalite with streaks of white, this wide serving bowl is as much a work of art as a piece of tableware. Each bowl is one of a kind.',
    specs: { Material: 'Natural sodalite', Diameter: '25 cm', Height: '8 cm' } },
  { cat: 'marble', sku: 'MRB-008', title: 'White Onyx Goblets - Pair', price: 5800, stock: 22, img: ['onyxGoblets', 'onyxGoblets2'], brand: 'Tijarat Stoneworks',
    description: 'Tulip-shaped goblets in creamy white onyx that glow softly when light passes through them. Lovely for serving or as a pair of decorative accents.',
    specs: { Material: 'White onyx', Height: '13 cm', Pieces: '2 goblets' } },
  { cat: 'marble', sku: 'MRB-009', title: 'Carrara White Marble Round Tray', price: 6500, stock: 26, img: ['whiteTray'], brand: 'Tijarat Stoneworks',
    description: 'A low-walled round tray in classic white Carrara marble with soft grey veining. Corrals perfume bottles, jewellery or candles on a vanity or coffee table.',
    specs: { Material: 'Carrara marble', Diameter: '25 cm', Height: '4 cm' } },
  { cat: 'marble', sku: 'MRB-010', title: 'Rosso Levanto Marble Platter Set', price: 9800, originalPrice: 11200, stock: 14, img: ['rossoPlatters', 'rossoPlatters2'], brand: 'Tijarat Stoneworks',
    description: 'Burgundy Rosso Levanto marble with bold white veining, cut into a set of serving platters and matching coasters. A rich, warm accent for any dining table.',
    specs: { Material: 'Rosso Levanto marble', Pieces: '2 platters + 4 coasters', 'Platter diameter': '25 cm' } },
  { cat: 'marble', sku: 'MRB-011', title: 'Black Granite Mortar & Pestle', price: 4800, stock: 40, img: ['mortarPestle'], brand: 'Tijarat Stoneworks',
    description: 'A heavy, unpolished granite interior grips spices and herbs for effortless grinding, while the banded exterior is polished to a deep shine. Built to last generations.',
    specs: { Material: 'Black granite', 'Inner diameter': '11 cm', Height: '10 cm', Weight: '2.8 kg' } },
  { cat: 'marble', sku: 'MRB-012', title: 'Grey Marble Round Serving Platter', price: 6200, stock: 19, img: ['greyPlatter'], brand: 'Tijarat Stoneworks',
    description: 'A generous round platter in smoky grey marble with fine white veins - ideal for charcuterie, cakes and festive spreads.',
    specs: { Material: 'Grey marble', Diameter: '30 cm', Finish: 'Polished and food-safe sealed' } },
  { cat: 'marble', sku: 'MRB-013', title: 'White Marble Dessert Cups - Set of 6', price: 7500, stock: 15, img: ['dessertCups'], brand: 'Tijarat Stoneworks',
    description: 'Six footed dessert cups in white marble for kheer, ice cream or mithai. Marble keeps chilled desserts cold for longer.',
    specs: { Material: 'White marble', Height: '8 cm', Pieces: '6 cups' } },
  { cat: 'marble', sku: 'MRB-014', title: 'Rosso Marble Rectangular Tray', price: 6900, stock: 17, img: ['rossoTray'], brand: 'Tijarat Stoneworks',
    description: 'A deep rectangular tray in red-and-white Rosso marble. Use it as a valet tray, bathroom organiser or serving dish.',
    specs: { Material: 'Rosso marble', Size: '30 x 20 cm', Depth: '5 cm' } },

  // Stone Basins & Sinks
  { cat: 'basins', sku: 'BSN-001', title: 'Carved Lotus Marble Pedestal Basin', price: 65000, stock: 3, img: ['pedestalBasin'], brand: 'Tijarat Stoneworks',
    description: 'A free-standing pedestal basin with a hand-carved lotus bowl, cut from a single block of grey-white marble. A true centrepiece for guest bathrooms.',
    specs: { Material: 'Solid marble', Height: '85 cm', 'Bowl diameter': '45 cm', Installation: 'Floor standing, central waste' } },
  { cat: 'basins', sku: 'BSN-002', title: 'Rough-Edge White Marble Vessel Sink', price: 42000, stock: 6, img: ['roughSink'], brand: 'Tijarat Stoneworks',
    description: 'A round countertop sink with a smooth polished bowl and a chiselled, natural-stone exterior - the perfect blend of rustic and refined.',
    specs: { Material: 'White marble', Diameter: '40 cm', Height: '15 cm', Installation: 'Countertop' } },
  { cat: 'basins', sku: 'BSN-003', title: 'Black Marble Rectangular Vessel Sink', price: 48000, stock: 4, img: ['blackSink'], brand: 'Tijarat Stoneworks',
    description: 'A bold rectangular vessel sink in black marble with split-face sides and a honed basin. Pairs beautifully with brass or matte-black fittings.',
    specs: { Material: 'Black marble', Size: '50 x 35 cm', Height: '12 cm', Installation: 'Countertop' } },

  // Home Décor
  { cat: 'decor', sku: 'DEC-001', title: 'Red Onyx Soap Dish Set', price: 3800, stock: 35, img: ['soapDishes'], brand: 'Tijarat Stoneworks',
    description: 'Two oval soap dishes on a matching base, carved from glossy red onyx. Adds a jewel-tone accent to the bathroom vanity.',
    specs: { Material: 'Red onyx', Pieces: '3', Size: '20 x 12 cm base' } },
  { cat: 'decor', sku: 'DEC-002', title: 'Hand-Carved Onyx Figurine', price: 4500, stock: 12, img: ['figurine'], brand: 'Tijarat Stoneworks',
    description: 'A small seated figurine hand-carved from cream onyx with fine tool detailing. A charming accent for shelves and desks.',
    specs: { Material: 'Cream onyx', Height: '14 cm' } },
  { cat: 'decor', sku: 'DEC-003', title: 'Red Marble Cylinder Bud Vase', price: 3900, stock: 28, img: ['redVase'], brand: 'Tijarat Stoneworks',
    description: 'A slim, perfectly turned cylinder vase in vivid red stone. Holds a single stem or stands alone as a minimalist sculpture.',
    specs: { Material: 'Red marble', Height: '25 cm', Diameter: '5 cm' } },
  { cat: 'decor', sku: 'DEC-004', title: 'Grey Stone Sphere on Pedestal', price: 5200, stock: 16, img: ['stoneSphere'], brand: 'Tijarat Stoneworks',
    description: 'A softly textured stone sphere resting on a turned pedestal - a calm, architectural accent for consoles and bookshelves.',
    specs: { Material: 'Natural grey stone', Height: '18 cm', 'Sphere diameter': '12 cm' } },
  { cat: 'decor', sku: 'DEC-005', title: 'White Marble Fluted Candle Holders - Pair', price: 6400, stock: 20, img: ['candleHolders'], brand: 'Tijarat Stoneworks',
    description: 'Column-inspired candle holders with deep fluting, carved in white marble. Fits standard taper candles.',
    specs: { Material: 'White marble', Height: '15 cm', Pieces: '2' } },
  { cat: 'decor', sku: 'DEC-006', title: 'Green Onyx Crystal Sphere', price: 7800, stock: 9, img: ['onyxSphere'], brand: 'Tijarat Stoneworks',
    description: 'A polished sphere of translucent green onyx with mesmerising natural banding. Supplied with a felt-lined stand.',
    specs: { Material: 'Green onyx', Diameter: '10 cm', Weight: '1.3 kg' } },
  { cat: 'decor', sku: 'DEC-007', title: 'Raw Black Slate Bookend Set', price: 4200, stock: 21, img: ['slateBookends'], brand: 'Tijarat Stoneworks',
    description: 'Rugged split-slate bookends with flat polished bases. Heavy enough to hold large hardbacks upright.',
    specs: { Material: 'Natural slate', Height: '12-15 cm', Pieces: '2' } },

  // Watches
  { cat: 'watches', sku: 'WCH-001', title: "Gold-Tone Stainless Steel Men's Watch", price: 12500, originalPrice: 15000, stock: 25, img: ['goldWatch', 'goldWatch2'],
    description: 'A bold gold-tone bracelet watch with a sunray black dial, luminous hands and date window. Water resistant for everyday wear.',
    specs: { Case: '41 mm stainless steel', Movement: 'Japanese quartz', 'Water resistance': '3 ATM', Strap: 'Stainless steel bracelet' } },
  { cat: 'watches', sku: 'WCH-002', title: "Crystal-Bezel Gold Ladies' Watch", price: 14999, stock: 18, img: ['crystalWatch', 'crystalWatch2'],
    description: 'A glamorous gold-tone watch with a crystal-studded bezel and bracelet, champagne dial and stick indices. Made for weddings and evenings out.',
    specs: { Case: '36 mm alloy', Movement: 'Quartz', 'Water resistance': '3 ATM' } },
  { cat: 'watches', sku: 'WCH-003', title: 'Black Chronograph with Silicone Strap', price: 9999, originalPrice: 11999, stock: 30, img: ['chronograph', 'chronograph2'],
    description: 'A sporty chronograph with a matte black case, rose-gold accents and a comfortable silicone strap. Three working sub-dials.',
    specs: { Case: '44 mm', Movement: 'Quartz chronograph', 'Water resistance': '5 ATM', Strap: 'Silicone' } },
  { cat: 'watches', sku: 'WCH-004', title: 'Classic Leather Strap Dress Watch', price: 11500, stock: 14, img: ['classicWatch'],
    description: 'Understated elegance: a slim case, cream dial and burgundy leather strap. The perfect partner for formal wear.',
    specs: { Case: '40 mm', Movement: 'Quartz', Strap: 'Genuine leather' } },

  // Fragrances
  { cat: 'fragrances', sku: 'FRG-001', title: 'Noir Intense Eau de Parfum - 100 ml', price: 6500, originalPrice: 7500, stock: 40, img: ['noirParfum', 'noirParfum2'],
    description: 'A deep, smoky evening scent: black pepper and saffron open into a heart of rose and oud, settling on amber and leather.',
    specs: { Volume: '100 ml', Concentration: 'Eau de Parfum', 'Fragrance family': 'Oriental woody', Longevity: '8-10 hours' } },
  { cat: 'fragrances', sku: 'FRG-002', title: 'Navy Aquatic Eau de Parfum - 100 ml', price: 5900, stock: 45, img: ['navyParfum', 'navyParfum2'],
    description: 'Fresh and clean with sea salt, bergamot and mint over a base of cedar and musk. An effortless everyday signature.',
    specs: { Volume: '100 ml', Concentration: 'Eau de Parfum', 'Fragrance family': 'Aquatic fresh' } },
  { cat: 'fragrances', sku: 'FRG-003', title: 'Midnight Smoke Body Mist - 250 ml', price: 2900, stock: 60, img: ['smokeMist'],
    description: 'A light, layerable mist with notes of incense, vanilla and soft woods. Spray generously after a shower.',
    specs: { Volume: '250 ml', Type: 'Body mist' } },
  { cat: 'fragrances', sku: 'FRG-004', title: 'Signature Cologne Gift Box', price: 7900, stock: 20, img: ['colognSet'],
    description: 'Our best-selling woody cologne presented in a premium black gift box - ready to give for Eid, birthdays and weddings.',
    specs: { Volume: '100 ml', Concentration: 'Eau de Toilette', Packaging: 'Gift box' } },

  // Electronics & Gadgets
  { cat: 'electronics', sku: 'ELC-001', title: 'Pro Wireless Earbuds with Noise Cancellation', price: 8999, originalPrice: 10999, stock: 50, img: ['proEarbuds'],
    description: 'Active noise cancellation, transparency mode and up to 24 hours of playback with the charging case. Touch controls and a low-latency gaming mode.',
    specs: { Bluetooth: '5.3', 'Battery (with case)': 'Up to 24 h', Charging: 'USB-C', 'Water resistance': 'IPX4' } },
  { cat: 'electronics', sku: 'ELC-002', title: 'Smart Display Wireless Earbuds - Blush Pink', price: 5999, stock: 38, img: ['pinkEarbuds', 'pinkEarbuds2'],
    description: 'A transparent charging case with a built-in display that shows battery levels at a glance. Comfortable, lightweight and great for calls.',
    specs: { Bluetooth: '5.3', 'Battery (with case)': 'Up to 30 h', Display: 'LED battery indicator', Colour: 'Blush pink' } },
  { cat: 'electronics', sku: 'ELC-003', title: '20000 mAh 66W Fast-Charging Power Bank', price: 6499, stock: 42, img: ['powerBank'],
    description: 'Charge a phone up to four times or top up a laptop with 66W fast charging. A digital display shows the exact charge remaining.',
    specs: { Capacity: '20000 mAh', Output: '66 W max', Ports: 'USB-C + 2x USB-A', Display: 'Digital percentage' } },
  { cat: 'electronics', sku: 'ELC-004', title: 'Car Phone Mount with Wireless Charging', price: 4499, originalPrice: 5499, stock: 33, img: ['carMount', 'carMount2'],
    description: 'Auto-clamping arms grip your phone while the 15W Qi pad charges it. Mounts securely to the dashboard or windscreen with a suction base.',
    specs: { 'Wireless output': '15 W', Mount: 'Suction cup + telescopic arm', Compatibility: 'Qi-enabled phones 4.7-6.9 in' } },

  // Jewellery
  { cat: 'jewellery', sku: 'JWL-001', title: 'Gold-Plated Bridal Necklace Set', price: 24500, originalPrice: 28000, stock: 7, img: ['bridalSet'],
    description: 'A statement bridal set with a layered necklace, matching earrings and ring, finished in rich 22K-look gold plating.',
    specs: { Plating: '22K gold-tone', Includes: 'Necklace, earrings, ring', Packaging: 'Velvet gift box' } },
  { cat: 'jewellery', sku: 'JWL-002', title: 'Rose-Gold Leaf Bangle & Hoop Set', price: 6500, stock: 25, img: ['leafBangle', 'leafBangle2'],
    description: 'A delicate open bangle with a leaf charm and matching textured hoops, plated in warm rose gold. Hypoallergenic and tarnish resistant.',
    specs: { Plating: 'Rose gold', Includes: 'Bangle + hoop earrings', 'Bangle size': 'Adjustable' } },
  { cat: 'jewellery', sku: 'JWL-003', title: 'Filigree Cocktail Ring', price: 3500, stock: 30, img: ['filigreeRing'],
    description: 'An ornate filigree ring with a central crystal, inspired by traditional Mughal designs.',
    specs: { Plating: 'Gold-tone', Stone: 'Crystal', Size: 'Adjustable' } },
];

// ---------------------------------------------------------------------------
// Homepage content
// ---------------------------------------------------------------------------
const bannerSlides = [
  { file: 'banner-1793796733124-473344840.jpg', title: 'Timepieces for Every Occasion', subtitle: 'Gift-ready watches for him and her', buttonText: 'Shop Watches', cat: 'watches' },
  { file: 'banner-1793797249807-1992287.jpg', title: 'Fragrances That Linger', subtitle: 'Rich, long-lasting eau de parfums', buttonText: 'Explore Fragrances', cat: 'fragrances' },
  { file: 'banner-1793796254226-563935852.jpg', title: 'Handcrafted Heritage', subtitle: 'Marble, onyx and brass by Pakistani artisans', buttonText: 'Shop Homeware', cat: 'marble' },
  { file: 'banner-1793797264901-54001961.jpg', title: 'The Gentleman\'s Edit', subtitle: 'Watches, fragrances and accessories', buttonText: 'Shop the Edit', cat: 'watches' },
  { file: 'banner-1793797278462-973947281.jpg', title: 'Brass & Stone Décor', subtitle: 'Bring warmth and texture home', buttonText: 'Shop Décor', cat: 'decor' },
];

const homepageCategoryTiles = [
  { cat: 'watches', file: 'category-1793619392419-509500196.webp' },
  { cat: 'fragrances', file: 'category-1793619398430-935533144.webp' },
  { cat: 'marble', file: 'category-1793619321175-735754441.png' },
  { cat: 'electronics', file: 'category-1793629253096-71264475.webp' },
  { cat: 'jewellery', file: 'category-1793818960550-503515672.jpg' },
  { cat: 'decor', file: 'category-1793619305485-331749502.png' },
];

const homepageCards = [
  { order: 1, title: 'Marble & Onyx Homeware', items: [
    { name: 'Marble Platters', cat: 'marble', file: 'card-1793614327130-911932255.png' },
    { name: 'Onyx Plates', cat: 'marble', file: 'card-1793614327169-440411428.png' },
    { name: 'Serving Trays', cat: 'marble', file: 'card-1793614327188-541194686.png' },
    { name: 'Stone Bowls', cat: 'marble', file: 'card-1793614327203-985194567.png' },
  ] },
  { order: 2, title: 'Watches for Every Occasion', items: [
    { name: 'Sports Chronographs', cat: 'watches', file: 'card-1793616845904-195544632.jpeg' },
    { name: 'Gold Bracelet', cat: 'watches', file: 'card-1793616845906-261193818.jpeg' },
    { name: 'Everyday Steel', cat: 'watches', file: 'card-1793616845909-596659173.jpeg' },
    { name: 'Crystal Ladies\'', cat: 'watches', file: 'card-1793616845912-751331222.jpeg' },
  ] },
  { order: 3, title: 'Smart Gadgets', items: [
    { name: 'ANC Earbuds', cat: 'electronics', file: 'card-1793616903329-383870266.jpeg' },
    { name: 'Display Earbuds', cat: 'electronics', file: 'card-1793616903329-554144363.jpeg' },
    { name: 'Power Banks', cat: 'electronics', file: 'card-1793616903330-456388427.jpeg' },
    { name: 'Car Mounts', cat: 'electronics', file: 'card-1793616903333-428299127.jpeg' },
  ] },
  { order: 4, title: 'Signature Fragrances', items: [
    { name: 'Fresh & Aquatic', cat: 'fragrances', file: 'card-1793616966423-90647704.jpeg' },
    { name: 'Oriental & Oud', cat: 'fragrances', file: 'card-1793616966424-559487696.jpeg' },
    { name: 'Body Mists', cat: 'fragrances', file: 'card-1793616966425-821719443.jpeg' },
    { name: 'Gift Sets', cat: 'fragrances', file: 'card-1793616966426-413783098.jpeg' },
  ] },
];

// Featured bento grid: [sku, slotSize]
const featuredLayout = [
  ['MRB-007', 'hero'], ['WCH-001', 'tall'], ['FRG-001', 'small'], ['ELC-001', 'small'],
  ['MRB-006', 'wide'], ['JWL-001', 'small'], ['DEC-006', 'small'], ['BSN-002', 'small'],
];
const premiumSkus = ['BSN-001', 'MRB-007', 'JWL-001', 'MRB-006', 'WCH-002', 'BSN-003', 'MRB-004', 'FRG-004'];
// Hero card carousel (3:4 cards at the top of the homepage). Source images are
// copied into uploads/hero-cards and optimised exactly like an admin upload.
const heroCards = [
  { src: 'homepage-categories/category-1793619392419-509500196.webp', heading: 'Timepieces for every occasion', cat: 'watches' },
  { src: 'homepage-categories/category-1793818960550-503515672.jpg', heading: 'Bridal jewellery, made to shine', cat: 'jewellery' },
  { src: 'homepage-categories/category-1793619398430-935533144.webp', heading: 'Fragrances that linger', cat: 'fragrances' },
  { src: 'products/product-1793684469078-t4g76n05q.jpg', heading: 'Hand-carved stone basins', cat: 'basins' },
  { src: 'homepage-categories/category-1793819069869-808111728.jpg', heading: 'Everyday gold accents', cat: 'jewellery' },
  { src: 'products/product-1793683277107-1wfecyy4w.jpeg', heading: 'Smart audio & gadgets', cat: 'electronics' },
  { src: 'homepage-categories/category-1793619321175-735754441.png', heading: 'Marble & onyx for the table', cat: 'marble' },
  { src: 'homepage-categories/category-1793819057356-296441567.jpg', heading: 'Heirloom rings', cat: 'jewellery' },
];
const HERO_DIR = path.join(UPLOADS, 'hero-cards');

/** Delete a hero card image and all of its generated variants. */
const removeHeroImage = (publicPath) => {
  const base = path.basename(publicPath || '', path.extname(publicPath || ''));
  if (!/^hero-\d+-\d+$/.test(base) || !fs.existsSync(HERO_DIR)) return;
  fs.readdirSync(HERO_DIR)
    .filter((f) => f.startsWith(`${base}.`) || f.startsWith(`${base}-`))
    .forEach((f) => fs.rmSync(path.join(HERO_DIR, f), { force: true }));
};

const staticSections = [
  { cat: 'marble', skus: ['MRB-001', 'MRB-002', 'MRB-004', 'MRB-005', 'MRB-008', 'MRB-009', 'MRB-010', 'MRB-011'] },
  { cat: 'watches', skus: ['WCH-001', 'WCH-002', 'WCH-003', 'WCH-004'] },
  { cat: 'electronics', skus: ['ELC-001', 'ELC-002', 'ELC-003', 'ELC-004'] },
  { cat: 'fragrances', skus: ['FRG-001', 'FRG-002', 'FRG-003', 'FRG-004'] },
];

// ---------------------------------------------------------------------------
const fail = (msg) => { console.error(`\n❌ ${msg}\n`); process.exit(1); };

const assertFileExists = (urlOrName, folder) => {
  const rel = urlOrName.startsWith('/uploads/') ? urlOrName.replace('/uploads/', '') : path.join(folder, urlOrName);
  if (!fs.existsSync(path.join(UPLOADS, rel))) fail(`Missing image: uploads/${rel}`);
};

async function main() {
  if (process.env.NODE_ENV === 'production') fail('Refusing to seed demo data with NODE_ENV=production.');
  const uri = process.env.MONGODB_URI;
  if (!uri) fail('MONGODB_URI is not set (backend/.env).');

  // Validate every referenced image before touching the database.
  Object.values(productImages).forEach((f) => assertFileExists(f, 'products'));
  bannerSlides.forEach((s) => assertFileExists(s.file, 'banner-slides'));
  homepageCategoryTiles.forEach((t) => assertFileExists(t.file, 'homepage-categories'));
  homepageCards.forEach((c) => c.items.forEach((i) => assertFileExists(i.file, 'homepage-cards')));
  heroCards.forEach((h) => assertFileExists(h.src, ''));

  await mongoose.connect(uri);
  console.log(`🔗 Connected to ${mongoose.connection.name}`);

  const existing = await Product.countDocuments();
  if (existing > 0 && !RESET) {
    fail(`Database already has ${existing} products. Re-run with --reset to replace the catalogue.`);
  }
  if (RESET) {
    (await HeroCard.find().select('image').lean()).forEach((h) => removeHeroImage(h.image));
    await Promise.all([
      HeroCard.deleteMany({}),
      Product.deleteMany({}), Category.deleteMany({}), HomepageBanner.deleteMany({}),
      HomepageCategory.deleteMany({}), HomepageStaticCategory.deleteMany({}), HomepageCard.deleteMany({}),
      FeaturedProducts.deleteMany({}), PremiumProducts.deleteMany({}),
      Review.deleteMany({}), BestSellerPicks.deleteMany({}),
    ]);
    console.log('🧹 Cleared catalogue and homepage collections');
  }

  // Categories (save() runs the slug/meta hooks)
  const catIds = {};
  for (const c of categories) {
    const doc = await new Category({ name: c.name, description: c.description, isActive: true }).save();
    catIds[c.key] = doc._id;
  }
  console.log(`📁 ${categories.length} categories`);

  // Products - spread createdAt so "New Arrivals" has a natural order
  const bySku = {};
  const now = Date.now();
  for (let i = 0; i < products.length; i++) {
    const p = products[i];
    const [main, ...gallery] = p.img.map((k) => productImages[k]);
    const discount = p.originalPrice ? Math.round((1 - p.price / p.originalPrice) * 100) : 0;
    const doc = await new Product({
      title: p.title,
      description: p.description,
      price: p.price,
      originalPrice: p.originalPrice || null,
      discount,
      image: main,
      images: [main, ...gallery],
      category: [catIds[p.cat]],
      mainCategory: [catIds[p.cat]],
      brand: p.brand || 'International Tijarat',
      sku: `IT-${p.sku}`,
      stock: p.stock,
      specifications: Object.entries(p.specs || {}).map(([name, value]) => ({ name, value })),
      tags: [categories.find((c) => c.key === p.cat).name.toLowerCase()],
      isActive: true,
      isVisible: true,
      isFeatured: featuredLayout.some(([sku]) => sku === p.sku),
      views: 40 + ((i * 37) % 400),
      salesCount: 3 + ((i * 13) % 60),
      createdAt: new Date(now - (products.length - i) * 36e5 * 7),
    }).save();
    bySku[p.sku] = doc._id;
  }
  console.log(`🛍️  ${products.length} products`);

  await HomepageBanner.create({
    slides: bannerSlides.map((s, i) => ({
      title: s.title, subtitle: s.subtitle, buttonText: s.buttonText,
      imageFilename: s.file, image: s.file,
      linkUrl: `/category-group/${categories.find((c) => c.key === s.cat).name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      category: catIds[s.cat], isActive: true, order: i,
    })),
    lastUpdated: new Date(),
  });

  await HomepageCategory.insertMany(homepageCategoryTiles.map((t, i) => ({
    categoryId: catIds[t.cat],
    name: categories.find((c) => c.key === t.cat).name,
    imageUrl: `/uploads/homepage-categories/${t.file}`,
    displayOrder: i,
  })));

  await HomepageCard.insertMany(homepageCards.map((c) => ({
    title: c.title, type: 'subcategories', order: c.order, mainCategory: catIds[c.items[0].cat],
    subcategoryItems: c.items.map((i) => ({ name: i.name, image: i.file, category: catIds[i.cat] })),
    linkText: 'Shop now', isActive: true,
  })));

  await HomepageStaticCategory.insertMany(staticSections.map((s, i) => ({
    category: catIds[s.cat], displayOrder: i, selectedProducts: s.skus.map((k) => bySku[k]),
  })));

  await FeaturedProducts.create({
    products: featuredLayout.map(([sku]) => bySku[sku]),
    layoutConfig: featuredLayout.map(([sku, slotSize], order) => ({ productId: bySku[sku], slotSize, order })),
  });
  await PremiumProducts.create({ products: premiumSkus.map((k) => bySku[k]) });

  fs.mkdirSync(HERO_DIR, { recursive: true });
  for (let i = 0; i < heroCards.length; i++) {
    const h = heroCards[i];
    const file = `hero-${Date.now()}-${100000 + i}${path.extname(h.src).toLowerCase()}`;
    fs.copyFileSync(path.join(UPLOADS, h.src), path.join(HERO_DIR, file));
    await optimizeImage(path.join(HERO_DIR, file), {
      quality: 82, maxWidth: 1600, maxHeight: 2400, responsiveSizes: [300, 600, 1200],
    });
    await HeroCard.create({
      heading: h.heading,
      image: `/uploads/hero-cards/${file}`,
      link: `/category-group/${categories.find((c) => c.key === h.cat).name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
      displayOrder: i,
    });
  }
  console.log('🏠 Homepage: 8 hero cards, 5 banners, 6 category tiles, 4 cards, 4 sections, featured + premium');

  // Admin account
  let admin = await User.findOne({ email: ADMIN_EMAIL });
  let password = null;
  if (!admin) {
    password = process.env.SEED_ADMIN_PASSWORD || `It-${crypto.randomBytes(9).toString('base64url')}`;
    admin = await new User({ name: 'Store Admin', email: ADMIN_EMAIL, password, role: 'admin', isActive: true, emailVerified: true }).save();
    console.log('👤 Admin account created');
  } else {
    console.log('👤 Admin account already exists (password unchanged)');
  }

  console.log('\n✅ Demo data ready.');
  console.log(`   Admin login: ${ADMIN_EMAIL}${password ? `  /  ${password}` : ''}`);
  if (password && !process.env.SEED_ADMIN_PASSWORD) console.log('   (Random password - shown only once.)');
  await mongoose.disconnect();
}

main().catch(async (err) => {
  console.error('❌ Seed failed:', err.message);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
