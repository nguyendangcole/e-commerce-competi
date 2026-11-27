/**
 * Demo content that does not come from the product import: shop details,
 * menus, pages, blog posts, collection copy and the Theme Customizer wiring
 * from docs/DEMO-STORE.md ("Wire the collections into the theme").
 * Consumed by scripts/build-seed.mjs.
 *
 * Homepage imagery (hero, promos, category tiles, showcase, shop the look,
 * social gallery, newsletter, journal covers) is the original images the live
 * Haravan demo store (aura-booking.myharavan.com) has configured, at full size
 * (Haravan's _1024x1024 / _grande size suffixes stripped).
 */
const CDN = 'https://cdn.hstatic.net/files/200001193703/';
const img = (name) => `${CDN}file/chatgpt_image_aug_30__2026_at_${name}.png`;
const file = (name) => `${CDN}file/${name}.png`;
const article = (name) => `${CDN}article/${name}.png`;

export const shop = {
  name: 'MODA',
  description: 'Minimal everyday clothing: considered design, made to last.',
  email: 'hello@moda.store',
  phone: '1900 1234',
  address: '123 Nguyen Trai St, District 1, Ho Chi Minh City',
  currency: 'VND',
  money_format: '{{amount}}₫',
  money_with_currency_format: '{{amount}}₫ VND',
};

/** Overrides applied on top of settings_schema defaults + settings_data.json. */
export const settingsOverrides = {
  // Header: no logo image, so the header shows the shop name as a wordmark.
  logo: null,

  // Hero slider (images and layout from the live store)
  hero_slide1_image: file('gpt_image_aug_29__2026_at_11_36_46_pm_b20c92ea4c0444eeb78aa34e92a6f394'),
  hero_slide1_image_mobile: file('gpt_image_aug_30__2026_at_12_59_13_am_fa7d3f7832874c96be8e7cf5e968a1b6'),
  hero_slide1_subheading: 'New collection',
  hero_slide1_heading: 'Everyday minimal style',
  hero_slide1_button_label: 'Shop now',
  hero_slide1_button_link: '/collections/new-arrivals',
  hero_slide1_text_position: 'middle-left',
  hero_slide1_text_position_mobile: 'middle-left',
  hero_slide1_text_scheme: 'light',
  hero_slide2_image: file('gpt_image_aug_30__2026_at_12_47_51_am_5444dfb0a6434f0ca3c95ca211d5ece2'),
  hero_slide2_image_mobile: file('gpt_image_aug_30__2026_at_12_55_53_am_1edc7a842eb54fe992635dc52c030812'),
  hero_slide2_subheading: 'New season designs',
  hero_slide2_heading: 'Elegance in every movement',
  hero_slide2_button_label: 'Explore now',
  hero_slide2_button_link: '/collections/all',
  hero_slide2_text_position: 'middle-left',
  hero_slide2_text_position_mobile: 'bottom-left',
  hero_slide2_text_scheme: 'light',
  hero_slide3_image: file('gpt_image_aug_30__2026_at_12_49_01_am_2d81bb789f724119b3ded25c9eeb20c7'),
  hero_slide3_image_mobile: file('gpt_image_aug_30__2026_at_12_57_35_am_b7e3b5b722864d2da9807b6671045cd8'),
  hero_slide3_subheading: 'Workwear edit',
  hero_slide3_heading: 'Define your modern style',
  hero_slide3_button_label: 'Shop the collection',
  hero_slide3_button_link: '/collections/all',
  hero_slide3_text_position: 'middle-left',
  hero_slide3_text_position_mobile: 'middle-left',
  hero_slide3_text_scheme: 'light',

  // Category tiles (rounded-square tiles and images from the live store)
  cats_shape: 'rounded',
  cat1_collection: 'womens-tops',
  cat1_image: file('7_9d259e8c31f342f7b74748a6eb0fd0a3'),
  cat1_label: 'Tops',
  cat2_collection: 'womens-bottoms',
  cat2_image: file('8_2f792f6e77f24707a52143515b650203'),
  cat2_label: 'Trousers',
  cat3_collection: 'dresses-skirts',
  cat3_image: file('9_217703ae6ec540a5b2e2cd7e9bde1213'),
  cat3_label: 'Dresses & Skirts',
  cat4_collection: 'accessories',
  cat4_image: file('10_dce4d3f7fda04d1ca7e112d5d757a005'),
  cat4_label: 'Accessories',

  // Promo banners (mosaic, images from the live store)
  promos_eyebrow: 'New collection',
  promos_title: 'Autumn Offers',
  promo1_image: file('gpt_image_aug_29__2026_at_11_42_53_pm_0d7c23b18c8e4aeeae75946a366315d5'),
  promo1_link: '/collections/all',
  promo1_link_label: 'Explore',
  promo2_image: file('gpt_image_aug_30__2026_at_12_01_20_am_cc88ae98e5fc46b1a62b6915d4f2958c'),
  promo2_link: '/collections/all',
  promo2_link_label: 'Explore',
  promo3_image: file('gpt_image_aug_30__2026_at_12_01_54_am_e98d1285c13d4f16b6d1699b80b0f1a7'),
  promo3_link: '/collections/all',
  promo3_link_label: 'Explore',

  // Homepage product tabs
  ptabs_tab1_collection: 'new-arrivals',
  ptabs_tab2_collection: 'best-sellers',
  ptabs_tab3_collection: 'sale',

  // Collection showcase (background and tile images from the live store)
  show_background: file('17_027cf9be38c4409aa1745b7b1b46594f'),
  show_title: 'Featured collections',
  show1_collection: 'womens-tops',
  show1_image: file('7_9d259e8c31f342f7b74748a6eb0fd0a3'),
  show2_collection: 'womens-bottoms',
  show2_image: file('8_2f792f6e77f24707a52143515b650203'),
  show3_collection: 'dresses-skirts',
  show3_image: file('9_217703ae6ec540a5b2e2cd7e9bde1213'),

  // Shop the look (image and pin positions from the live store; pins point
  // at the closest match in this catalogue)
  stl_image: file('gpt_image_aug_30__2026_at_12_06_27_am_9ed55411a8fc46c5949daaa6784b3572'),
  stl_pin1_product: 'leather-tote-bag',
  stl_pin1_x: '54.5', stl_pin1_y: '45',
  stl_pin2_product: 'tailored-trousers-camel',
  stl_pin2_x: '47', stl_pin2_y: '55',
  stl_pin3_product: 'tailored-blazer-charcoal',
  stl_pin3_x: '46', stl_pin3_y: '31',

  // Social gallery (posts from the live store)
  sgal_handle_text: '@moda.store',
  sgal_handle_link: 'https://www.instagram.com/',
  sgal_post1_image: file('11_468099c69cff4eb2a0e34de695b263a5'),
  sgal_post2_image: file('12_6eb8f5d1bf7b428f9ffadbf4d449c863'),
  sgal_post3_image: file('gpt_image_aug_30__2026_at_12_32_14_am_9a24522476494e118656065a3da2728d'),
  sgal_post4_image: file('15_1af80b1f0d3240eb8a8e9e8f39905d87'),
  sgal_post5_image: file('13_c94c15962daf48f39026f52ef330dd72'),
  sgal_post6_image: file('17_cbdece3257314cc0948090d27939887d'),

  // Newsletter band (background from the live store)
  nlb_background: file('gpt_image_aug_30__2026_at_12_36_48_am_6f51780eaaea442b8a974f67aa0ebdbf'),

  // Footer social icons ("Stay connected")
  social_facebook: 'https://www.facebook.com/',
  social_instagram: 'https://www.instagram.com/',
  social_tiktok: 'https://www.tiktok.com/',

  // Product page sources
  pdp_fbt_collection: 'frontpage',
  pdp_related_collection: 'frontpage',

  // Menus
  main_menu: 'main-menu',
  footer_menu_policy: 'policies',
  footer_menu_quick: 'quick-links',
  coll_category_menu: 'categories',

  // Order confirmation (bank transfer)
  checkout_bank_details:
    'Bank: Vietcombank\nAccount name: MODA Fashion Co., Ltd\nAccount number: 0123 456 789\nReference: your order number',
};

export const extraCollections = [
  { handle: 'frontpage', title: 'Featured' },
  { handle: 'sale', title: 'Sale', description: 'Limited-time prices on our most-loved pieces.' },
  { handle: 'best-sellers', title: 'Best Sellers', description: 'The pieces everyone is reaching for this season.' },
  { handle: 'womens-tops', title: "Women's Tops", description: 'Tees, silk shirts, knitwear and blazers: the foundation of a minimal wardrobe.' },
  { handle: 'dresses-skirts', title: 'Dresses & Skirts', description: 'Silk slips, maxis and midi skirts for the workweek and the weekend.' },
  { handle: 'mens', title: "Men's", description: 'Shirts, blazers, trousers and denim for the modern man.' },
  { handle: 'womens-bottoms', title: "Women's Bottoms", description: 'Wide-leg and tailored trousers with a clean, elegant line.' },
  { handle: 'accessories', title: 'Bags & Accessories', description: 'Leather bags, sneakers and loafers to finish every outfit.' },
  // Automated collection: every product tagged "new" (DEMO-STORE.md).
  { handle: 'new-arrivals', title: 'New Arrivals', description: 'Fresh designs, just landed.', rule_tags: ['new'] },
];

export const menus = [
  {
    handle: 'main-menu',
    title: 'Main menu',
    links: [
      { title: 'New Arrivals', url: '/collections/new-arrivals' },
      {
        title: 'Women',
        url: '/collections/womens-tops',
        links: [
          { title: 'Tops', url: '/collections/womens-tops', links: [
            { title: 'T-shirts', url: '/collections/womens-tops/t-shirt' },
            { title: 'Shirts', url: '/collections/womens-tops/shirt' },
            { title: 'Knitwear', url: '/collections/womens-tops/sweater' },
            { title: 'Blazers & coats', url: '/collections/womens-tops/outerwear' },
          ] },
          { title: 'Bottoms', url: '/collections/womens-bottoms', links: [
            { title: 'Trousers', url: '/collections/womens-bottoms/trousers' },
          ] },
          { title: 'Dresses & Skirts', url: '/collections/dresses-skirts', links: [
            { title: 'Dresses', url: '/collections/dresses-skirts/dress' },
            { title: 'Skirts', url: '/collections/dresses-skirts/skirt' },
          ] },
        ],
      },
      {
        title: 'Men',
        url: '/collections/mens',
        links: [
          { title: 'Tops', url: '/collections/mens', links: [
            { title: 'T-shirts', url: '/collections/mens/t-shirt' },
            { title: 'Shirts', url: '/collections/mens/shirt' },
            { title: 'Blazers', url: '/collections/mens/blazer' },
          ] },
          { title: 'Bottoms', url: '/collections/mens', links: [
            { title: 'Trousers', url: '/collections/mens/trousers' },
            { title: 'Jeans', url: '/collections/mens/jeans' },
          ] },
        ],
      },
      { title: 'Accessories', url: '/collections/accessories', links: [
        { title: 'Bags', url: '/collections/accessories/bag' },
        { title: 'Shoes', url: '/collections/accessories/shoes' },
      ] },
      { title: 'Sale', url: '/collections/sale' },
      { title: 'Journal', url: '/blogs/news' },
    ],
  },
  {
    handle: 'categories',
    title: 'Shop by category',
    links: [
      { title: 'All products', url: '/collections/all' },
      { title: 'New Arrivals', url: '/collections/new-arrivals' },
      { title: 'Best Sellers', url: '/collections/best-sellers' },
      { title: "Women's Tops", url: '/collections/womens-tops' },
      { title: 'Dresses & Skirts', url: '/collections/dresses-skirts' },
      { title: "Women's Bottoms", url: '/collections/womens-bottoms' },
      { title: "Men's", url: '/collections/mens' },
      { title: 'Bags & Accessories', url: '/collections/accessories' },
      { title: 'Sale', url: '/collections/sale' },
    ],
  },
  {
    handle: 'policies',
    title: 'Policies',
    links: [
      { title: 'Returns & exchanges', url: '/pages/returns-policy' },
      { title: 'Privacy policy', url: '/pages/privacy-policy' },
      { title: 'Terms of service', url: '/pages/terms-of-service' },
    ],
  },
  {
    handle: 'quick-links',
    title: 'Quick links',
    links: [
      { title: 'About', url: '/pages/about-us' },
      { title: 'All products', url: '/collections/all' },
      { title: 'Journal', url: '/blogs/news' },
      { title: 'Contact', url: '/pages/contact' },
      { title: 'Search', url: '/search' },
    ],
  },
  {
    handle: 'footer',
    title: 'Footer',
    links: [
      { title: 'Search', url: '/search' },
      { title: 'About', url: '/pages/about-us' },
      { title: 'Contact', url: '/pages/contact' },
    ],
  },
];

// Policy pages: a paragraph that is entirely bold is a section heading, which
// the policy template turns into the table of contents.
const policy = (sections) =>
  sections.map(([h, body]) => `<p><strong>${h}</strong></p>\n${body.map((b) => `<p>${b}</p>`).join('\n')}`).join('\n');

export const pages = [
  {
    handle: 'contact',
    title: 'Contact',
    template_suffix: 'contact',
    // The contact template prints its own intro (settings.contact_intro).
    content: '',
  },
  {
    handle: 'about-us',
    title: 'About',
    template_suffix: 'about',
    content:
      '<p>MODA started with a simple idea: the best clothes are the ones you wear the most.</p>' +
      '<p>Every piece is cut from natural fabrics, finished with double stitching and designed in shapes that outlast the season, so your wardrobe can hold fewer things, and better ones.</p>' +
      '<p>We work directly with small workshops in Ho Chi Minh City and check every step, from the yarn to the final fold, before an order reaches you.</p>',
  },
  {
    handle: 'returns-policy',
    title: 'Returns & exchanges',
    template_suffix: 'policy',
    content: policy([
      ['1. Eligibility', ['Items must be unworn, unwashed and have all original tags attached.', 'Returns and exchanges are accepted within 7 days of delivery.']],
      ['2. Exclusions', ['Underwear, personal accessories and final-sale items cannot be returned.']],
      ['3. How to return', ['Contact us on 1900 1234 or at hello@moda.store with your order number.', 'Pack the item securely and send it to our store address. We process returns within 2–3 business days.']],
      ['4. Refunds', ['Refunds are made by bank transfer within 5 business days of receiving the returned item.']],
    ]),
  },
  {
    handle: 'privacy-policy',
    title: 'Privacy policy',
    template_suffix: 'policy',
    content: policy([
      ['1. What we collect', ['Your name, email, phone number and delivery address when you place an order or create an account.']],
      ['2. How we use it', ['To process orders, provide customer care and, if you opt in, send you news and offers.']],
      ['3. Keeping it safe', ['Passwords are stored as one-way hashes. We never share your details with third parties other than our delivery partners.']],
      ['4. Your rights', ['You can ask to see, correct or delete your personal data at any time by emailing our support team.']],
    ]),
  },
  {
    handle: 'terms-of-service',
    title: 'Terms of service',
    template_suffix: 'policy',
    content: policy([
      ['1. Overview', ['By using this website you agree to the terms below.']],
      ['2. Prices and payment', ['All prices include VAT. We accept cash on delivery (COD) and bank transfer.']],
      ['3. Delivery', ['We deliver nationwide in 2–4 business days. Shipping is free on orders from 500,000₫.']],
      ['4. Changes to these terms', ['We may update these terms without notice; the new version applies as soon as it is published.']],
    ]),
  },
  { handle: 'wishlist', title: 'Wishlist', template_suffix: 'wishlist', content: '' },
];

export const blogs = [{ handle: 'news', title: 'Journal', comments_enabled: true }];

// Cover images are the live store's journal covers.
export const articles = [
  {
    blog: 'news',
    handle: 'autumn-winter-colour-trends',
    title: 'The colours defining autumn and winter',
    author: 'MODA Studio',
    image_url: article('chatgpt_image_aug_30__2026_at_01_05_26_am_200f533870164fe1b9ebed2097f94ad0'),
    tags: ['Trends', 'Colour'],
    published_at: '2026-09-24T02:00:00Z',
    excerpt: 'Camel, chocolate, cream and deep charcoal: this season’s palette is warm, earthy and easy to mix.',
    content:
      '<p>Camel, chocolate, cream and deep charcoal: this season’s palette is warm, earthy and easy to mix. Here is how to wear it without starting your wardrobe from scratch.</p>' +
      '<p><strong>Camel as the new neutral</strong></p><p>A pair of camel trousers or a camel coat works the way black used to: it goes with almost everything, but feels softer.</p>' +
      '<p><strong>Tone on tone</strong></p><p>Layer cream, beige and brown in one outfit. Different textures, like silk against wool, keep it from looking flat.</p>' +
      '<p><strong>One deep accent</strong></p><p>Anchor light colours with a single dark piece, such as a charcoal blazer or brown leather loafers.</p>',
  },
  {
    blog: 'news',
    handle: 'capsule-wardrobe-10-pieces',
    title: 'Capsule wardrobe: 10 pieces that never date',
    author: 'MODA Studio',
    image_url: article('chatgpt_image_aug_30__2026_at_01_08_19_am_b382e89f8a10417fa52cc095626b96ca'),
    tags: ['Styling', 'Minimalism'],
    published_at: '2026-09-17T02:00:00Z',
    excerpt: 'Fewer, better things: ten pieces that add up to more than thirty outfits a month.',
    content:
      '<p>Fewer, better things: ten pieces that add up to more than thirty outfits a month.</p>' +
      '<p><strong>The foundation</strong></p><p>Two basic tees, one silk shirt and one crew-neck sweater.</p>' +
      '<p><strong>The statement layers</strong></p><p>One blazer, one trench coat and one slip dress.</p>' +
      '<p><strong>The finishing touches</strong></p><p>One pair of tailored trousers, one midi skirt and one pair of leather shoes.</p>',
  },
  {
    blog: 'news',
    handle: 'caring-for-silk-and-wool',
    title: 'How to care for silk and wool',
    author: 'Lena Bao',
    image_url: article('chatgpt_image_aug_30__2026_at_01_09_30_am_407bbe27f9984e2280aa08614da719b0'),
    tags: ['Fabric care'],
    published_at: '2026-09-10T02:00:00Z',
    excerpt: 'Natural fibres reward a little attention. A few simple habits keep them looking new for years.',
    content:
      '<p>Natural fibres reward a little attention. A few simple habits keep them looking new for years.</p>' +
      '<p><strong>Wash less, air more</strong></p><p>Silk and wool rarely need washing after every wear. Hang them by an open window overnight instead.</p>' +
      '<p><strong>Cold water, gentle hands</strong></p><p>Hand wash in cold water with a mild detergent, then press out the water in a towel. Never wring.</p>' +
      '<p><strong>Store them flat</strong></p><p>Fold knitwear rather than hanging it, and keep silk away from direct sunlight.</p>',
  },
  {
    blog: 'news',
    handle: '5-ways-to-style-a-blazer',
    title: '5 ways to style a blazer for work and beyond',
    author: 'MODA Studio',
    image_url: article('chatgpt_image_aug_30__2026_at_01_10_40_am_ef1fa2dac8724470a38aaa0818168dbe'),
    tags: ['Styling', 'Workwear'],
    published_at: '2026-09-03T02:00:00Z',
    excerpt: 'A relaxed blazer can take you from the meeting room to a weekend brunch. The secret is what you wear under it.',
    content:
      '<p>A relaxed blazer can take you from the meeting room to a weekend brunch. The secret is what you wear under it.</p>' +
      '<p><strong>1. With a basic tee</strong></p><p>The safest formula: a white tee, straight-leg trousers and loafers.</p>' +
      '<p><strong>2. Over a slip dress</strong></p><p>A blazer over silk balances soft and sharp.</p>' +
      '<p><strong>3. With jeans</strong></p><p>Just right for a relaxed Friday at the office.</p>' +
      '<p><strong>4. As a suit</strong></p><p>Match it with trousers in the same fabric for meetings that matter.</p>' +
      '<p><strong>5. Belted</strong></p><p>Add a slim belt at the waist to turn a boxy blazer into a sharper silhouette.</p>',
  },
];
