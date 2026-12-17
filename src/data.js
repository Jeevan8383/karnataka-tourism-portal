// Seed data for the Smart Local Tourism Business Portal – Karnataka.
// Districts data, demo listings, curated trips and demo users.
// Prices/ratings are realistic demo values, not official statistics.

// Demo credentials are shown on the login gateway for classroom demonstration.
// The backend seeds these users into SQLite on first run with scrypt-hashed
// passwords (see server/db.js) — plaintext passwords are never stored.
export const DEMO_CREDENTIALS = [
  { id: 'u-tourist', name: 'Demo Tourist', email: 'tourist@karnataka.demo', password: 'DemoUser123', role: 'user' },
  { id: 'u-business', name: 'Demo Business Owner', email: 'business@karnataka.demo', password: 'Business123', role: 'business', businessName: 'Malnad Stays & Experiences', district: 'Kodagu' },
  { id: 'u-admin', name: 'Portal Admin', email: 'admin@karnataka.demo', password: 'Admin123', role: 'admin' },
];
// Safe public profiles (no passwords) for display / tests.
export const DEMO_USERS = DEMO_CREDENTIALS.map(({ password, ...safe }) => ({ ...safe, isDemo: true }));

// [name, region, themes, places, bestSeason, description, safetyTip]
const D = [
  ['Bagalkote', 'North Karnataka', ['heritage', 'spiritual'], ['Badami Caves', 'Pattadakal', 'Aihole'], 'Oct–Feb', 'Rock-cut caves and early Chalukya temples along the Malaprabha river.', 'Cave steps can be slippery; wear grippy footwear and carry water.'],
  ['Ballari', 'North Karnataka', ['heritage', 'adventure'], ['Ballari Fort', 'Kumaraswamy Temple', 'Daroji Sloth Bear Sanctuary'], 'Oct–Feb', 'Granite hills, a hill fort and sloth-bear country near Hampi.', 'Start fort climbs early; the rocks heat up fast by noon.'],
  ['Belagavi', 'North Karnataka', ['food', 'heritage', 'hills'], ['Belagavi Fort', 'Gokak Falls', 'Khanapur Forests'], 'Oct–Feb', 'Border-city food culture, waterfalls and green Western Ghats edges.', 'Waterfall viewpoints are slippery in monsoon; stay behind railings.'],
  ['Bengaluru Rural', 'Bengaluru Region', ['adventure', 'heritage'], ['Nandi Hills', 'Devanahalli Fort', 'Skandagiri'], 'Year-round', 'Sunrise hills and fort towns just outside the capital.', 'Nandi Hills roads are foggy at dawn; drive slowly and check entry timings.'],
  ['Bengaluru Urban', 'Bengaluru Region', ['food', 'heritage'], ['Bangalore Palace', 'Cubbon Park', 'Lalbagh Botanical Garden'], 'Year-round', 'Garden City heritage, food streets and startup energy.', 'Use metro where possible; keep valuables secure in crowded markets.'],
  ['Bidar', 'North Karnataka', ['heritage', 'food'], ['Bidar Fort', 'Bahmani Tombs', 'Bidriware Craft Workshops'], 'Oct–Feb', 'Deccan fort city famous for Bidri metal craft.', 'Hire local guides inside the fort complex; carry sun protection.'],
  ['Chamarajanagar', 'South Karnataka', ['wildlife', 'spiritual'], ['Bandipur National Park', 'Male Mahadeshwara Hills', 'Biligiri Rangana Hills'], 'Oct–May', 'Tiger reserves and hill temples at the forest edge.', 'Never stop vehicles inside forest stretches; keep distance from wildlife.'],
  ['Chikkaballapura', 'Bengaluru Region', ['adventure', 'spiritual'], ['Nandi Hills Foothills', 'Bhoga Nandeeshwara Temple', 'Avalabetta'], 'Year-round', 'Temples, vineyards and easy hill treks near Bengaluru.', 'Trek with a companion and carry water; trails have little shade.'],
  ['Chikkamagaluru', 'Malnad', ['hills', 'food', 'adventure'], ['Mullayanagiri', 'Coffee Estates', 'Hebbe Falls'], 'Sep–Feb', 'Coffee country with the highest peak in Karnataka.', 'Ghat roads are narrow and foggy; avoid night driving in monsoon.'],
  ['Chitradurga', 'Central Karnataka', ['heritage', 'adventure'], ['Chitradurga Fort', 'Jogimatti', 'Vani Vilasa Sagara Dam'], 'Oct–Feb', 'A vast hill fort of boulders, gates and secret passages.', 'The fort is large and exposed; carry water and a hat.'],
  ['Dakshina Kannada', 'Coastal', ['beach', 'food', 'spiritual'], ['Panambur Beach', 'Mangaladevi Temple', 'Pilakula Nisargadhama'], 'Oct–Feb', 'Mangaluru coast: beaches, temples and seafood.', 'Swim only in lifeguard zones; rip currents are strong on this coast.'],
  ['Davanagere', 'Central Karnataka', ['food', 'heritage'], ['Davanagere Benne Dose Streets', 'Kunduvada Lake', 'Harihar Temple'], 'Oct–Feb', 'Famous for benne dose and central-Karnataka temple towns.', 'Food streets get crowded at night; keep belongings close.'],
  ['Dharwad', 'North Karnataka', ['food', 'heritage'], ['Dharwad Pedha Shops', 'Unkal Lake', 'Siddharoodha Math'], 'Oct–Feb', 'Twin city of Hubballi, known for pedha and music heritage.', 'Use designated parking near markets; traffic is dense at peak hours.'],
  ['Gadag', 'North Karnataka', ['heritage', 'spiritual'], ['Trikuteshwara Temple', 'Lakkundi Temples', 'Dambal'], 'Oct–Feb', 'Chalukya temple architecture in quiet heritage towns.', 'Temples close in the afternoon; plan visits for morning or evening.'],
  ['Hassan', 'Malnad', ['heritage', 'spiritual', 'hills'], ['Belur Chennakeshava Temple', 'Halebidu Hoysaleswara Temple', 'Shravanabelagola'], 'Oct–Feb', 'Hoysala masterpieces in stone at Belur and Halebidu.', 'Remove footwear at temples and dress modestly; steps can be steep.'],
  ['Haveri', 'North Karnataka', ['heritage', 'food'], ['Ranebennur Blackbuck Sanctuary', 'Siddheshwara Temple', 'Byadgi Chilli Markets'], 'Oct–Feb', 'Blackbuck grasslands and the famous Byadgi chilli trade.', 'Sanctuary visits are best at dawn; do not feed wildlife.'],
  ['Kalaburagi', 'North Karnataka', ['heritage', 'spiritual'], ['Gulbarga Fort', 'Khwaja Bande Nawaz Dargah', 'Buddha Vihar'], 'Oct–Feb', 'Bahmani-era fort, dargah and a modern Buddha Vihar.', 'Summers are very hot; sightsee early and stay hydrated.'],
  ['Kodagu', 'Malnad', ['hills', 'food', 'adventure'], ['Abbey Falls', 'Raja’s Seat, Madikeri', 'Dubare Elephant Camp'], 'Sep–Mar', 'Coorg: misty hills, coffee, pepper and Kodava cuisine.', 'Waterfall rocks are slippery; elephant camp visits need advance slots.'],
  ['Kolar', 'South Karnataka', ['heritage', 'spiritual', 'adventure'], ['Kolaramma Temple', 'Antaragange Caves', 'Kotilingeshwara'], 'Oct–Feb', 'Ancient temples and cave treks east of Bengaluru.', 'Antaragange caves need a guide and a torch; do not enter alone.'],
  ['Koppal', 'North Karnataka', ['heritage', 'adventure'], ['Koppal Fort', 'Kishkindha Heritage Area', 'Anegundi'], 'Oct–Feb', 'Boulder landscapes linked to Ramayana legends near Hampi.', 'Boulder trails are unmarked in places; go with a local guide.'],
  ['Mandya', 'South Karnataka', ['food', 'heritage'], ['Srirangapatna', 'Ranganathittu Bird Sanctuary', 'Melukote'], 'Oct–Feb', 'Cauvery river towns, bird sanctuary and Tipu Sultan heritage.', 'Boating depends on water levels; follow sanctuary staff instructions.'],
  ['Mysuru', 'South Karnataka', ['heritage', 'food', 'spiritual'], ['Mysore Palace', 'Chamundi Hills', 'Devaraja Market'], 'Oct–Feb', 'Palace city of silk, sandalwood, yoga and Dasara.', 'Palace crowds peak on weekends; book tickets and arrive early.'],
  ['Raichur', 'North Karnataka', ['heritage', 'food'], ['Raichur Fort', 'Mantralayam', 'Maski Ashokan Edict Site'], 'Oct–Feb', 'Doab-region fort and pilgrim towns between two rivers.', 'Riverbanks can be muddy after rain; avoid entering the water.'],
  ['Ramanagara', 'Bengaluru Region', ['adventure', 'heritage'], ['Ramadevara Betta', 'Janapada Loka', 'Mekedatu'], 'Oct–Feb', 'Silk town, granite hills and a folk-culture museum.', 'Rock climbing only with trained instructors and safety gear.'],
  ['Shivamogga', 'Malnad', ['hills', 'wildlife', 'adventure'], ['Jog Falls', 'Sakrebailu Elephant Camp', 'Kundadri Hill'], 'Sep–Feb', 'Gateway to Jog Falls and lush Malnad forests.', 'Jog Falls viewpoints are crowded in monsoon; hold railings, mind children.'],
  ['Tumakuru', 'South Karnataka', ['spiritual', 'adventure', 'food'], ['Devarayana Durga', 'Siddaganga Math', 'Madhugiri Fort'], 'Oct–Feb', 'Hill temples, monolith fort and coconut country.', 'Madhugiri climb is steep; start early and carry water.'],
  ['Udupi', 'Coastal', ['beach', 'food', 'spiritual'], ['Sri Krishna Matha', 'Malpe Beach', 'St. Mary’s Island'], 'Oct–Feb', 'Temple town, island basalts and coastal cuisine.', 'Boat rides to St. Mary’s Island stop in rough seas; check weather first.'],
  ['Uttara Kannada', 'Coastal', ['beach', 'hills', 'wildlife'], ['Gokarna Beaches', 'Yana Rocks', 'Dandeli Forests'], 'Oct–Feb', 'Quiet beaches, Karst rock formations and river forests.', 'Some beaches have no lifeguards; swim cautiously and avoid isolated stretches after dark.'],
  ['Vijayanagara', 'North Karnataka', ['heritage', 'adventure'], ['Hampi Ruins', 'Virupaksha Temple', 'Tungabhadra Coracle Rides'], 'Oct–Feb', 'UNESCO-listed ruins of the Vijayanagara empire at Hampi.', 'The site is vast and hot; hire a guide, carry water, start at sunrise.'],
  ['Vijayapura', 'North Karnataka', ['heritage', 'food'], ['Gol Gumbaz', 'Ibrahim Rauza', 'Malik-e-Maidan'], 'Oct–Feb', 'Adil Shahi domes, minarets and the whispering gallery.', 'Gol Gumbaz stairs are steep and narrow; take your time.'],
  ['Yadgir', 'North Karnataka', ['heritage', 'spiritual'], ['Yadgir Fort', 'Sleeping Buddha Hill', 'Narayanpur Dam'], 'Oct–Feb', 'Fort hills and Krishna river landscapes in the far north-east.', 'Facilities are basic outside town; plan fuel, food and daylight travel.'],
];

// Approximate district HQ / main-town coordinates for maps and live weather.
export const DISTRICT_COORDS = {
  Bagalkote: [16.18, 75.70], Ballari: [15.14, 76.92], Belagavi: [15.85, 74.50],
  'Bengaluru Rural': [13.25, 77.71], 'Bengaluru Urban': [12.97, 77.59], Bidar: [17.91, 77.52],
  Chamarajanagar: [11.93, 76.94], Chikkaballapura: [13.44, 77.73], Chikkamagaluru: [13.32, 75.77],
  Chitradurga: [14.23, 76.40], 'Dakshina Kannada': [12.87, 74.88], Davanagere: [14.46, 75.92],
  Dharwad: [15.46, 75.01], Gadag: [15.43, 75.63], Hassan: [13.00, 76.10], Haveri: [14.80, 75.40],
  Kalaburagi: [17.33, 76.83], Kodagu: [12.42, 75.74], Kolar: [13.14, 78.13], Koppal: [15.35, 76.15],
  Mandya: [12.52, 76.90], Mysuru: [12.30, 76.64], Raichur: [16.21, 77.36], Ramanagara: [12.72, 77.28],
  Shivamogga: [13.93, 75.57], Tumakuru: [13.34, 77.10], Udupi: [13.34, 74.75],
  'Uttara Kannada': [14.81, 74.13], Vijayanagara: [15.34, 76.46], Vijayapura: [16.83, 75.71], Yadgir: [16.77, 77.14],
};

export const SEED_DISTRICTS = D.map(([name, region, themes, places, bestSeason, description, safetyTip], i) => ({
  id: 'd' + (i + 1),
  name, region, themes, places, bestSeason, description, safetyTip,
  lat: DISTRICT_COORDS[name]?.[0], lng: DISTRICT_COORDS[name]?.[1],
}));

const L = (id, name, type, district, price, unit, rating, description, extra = {}) => {
  const base = DISTRICT_COORDS[district] || [14.5, 75.7];
  const n = Number(String(id).replace(/\D/g, '')) || 1;
  // Small deterministic offset so listing markers do not sit exactly on the HQ marker.
  const offset = ((n % 5) - 2) * 0.03;
  return {
  id, name, type, district, price, unit, rating,
  lat: extra.lat ?? +(base[0] + offset).toFixed(4),
  lng: extra.lng ?? +(base[1] - offset).toFixed(4),
  reviewsCount: extra.reviewsCount ?? 24,
  description,
  owner: extra.owner ?? 'business@karnataka.demo',
  verified: extra.verified ?? true,
  status: extra.status ?? 'approved',
  capacity: extra.capacity ?? 10,
  phone: extra.phone ?? '9876543210',
  features: extra.features ?? [],
  emoji: extra.emoji ?? (type === 'homestay' ? '🏡' : type === 'guide' ? '🧭' : '🎨'),
  };
};

export const SEED_LISTINGS = [
  L('l1', 'Kodagu Mist Homestay', 'homestay', 'Kodagu', 2200, 'per night', 4.8, 'Family-run estate homestay near Madikeri with Kodava home food, coffee walks and misty valley views.', { capacity: 8, emoji: '🌿', features: ['Home food', 'Coffee walk', 'Wi-Fi', 'Parking'] }),
  L('l2', 'Chikkamagaluru Coffee Estate Stay', 'homestay', 'Chikkamagaluru', 2800, 'per night', 4.9, 'Stay inside a working coffee estate, tour the plantation and taste single-estate filter coffee.', { capacity: 10, emoji: '☕', features: ['Estate tour', 'Breakfast', 'Bonfire'] }),
  L('l3', 'Udupi Beach Homestay', 'homestay', 'Udupi', 1800, 'per night', 4.6, 'Simple coastal homestay a short walk from Malpe beach, with home-style Udupi meals on request.', { capacity: 6, emoji: '🏖️', features: ['Near beach', 'Home meals', 'AC rooms'] }),
  L('l4', 'Uttara Kannada Coastal Homestay', 'homestay', 'Uttara Kannada', 1600, 'per night', 4.5, 'Quiet village homestay near Gokarna for slow beach days and local seafood or vegetarian meals.', { capacity: 6, emoji: '🌊', features: ['Village stay', 'Home food', 'Bicycles'] }),
  L('l5', 'Mysuru Heritage Walking Guide', 'guide', 'Mysuru', 1200, 'per day', 4.9, 'Licensed local guide for Mysore Palace, Devaraja Market and old-city heritage walks in English, Kannada and Hindi.', { capacity: 15, emoji: '🏰', features: ['English/Kannada/Hindi', 'Palace + market', '4 hours'] }),
  L('l6', 'Hampi Ruins Expert Guide', 'guide', 'Vijayanagara', 1800, 'per day', 4.9, 'Full-day guided exploration of Hampi’s temples, bazaars and boulder landscapes with stories of Vijayanagara.', { capacity: 12, emoji: '🛕', features: ['Full day', 'Sunrise start', 'English/Kannada'] }),
  L('l7', 'Belagavi Food Walk', 'cultural', 'Belagavi', 650, 'per person', 4.7, 'Evening street-food walk tasting Belagavi’s famous snacks and sweets with a local host.', { capacity: 12, emoji: '🍽️', features: ['6 tastings', 'Evening walk', 'Local host'] }),
  L('l8', 'Bidar Bidriware Craft Experience', 'cultural', 'Bidar', 900, 'per person', 4.8, 'Watch Bidri metal inlay artisans at work and try a supervised hands-on craft session; take home a small piece.', { capacity: 10, emoji: '⚱️', features: ['Artisan-led', 'Take-home piece', 'Workshop'] }),
  L('l9', 'Mysuru Silk & Sandalwood Trail', 'cultural', 'Mysuru', 750, 'per person', 4.6, 'Guided visit through silk weaving, sandalwood craft and agarbathi making with local businesses.', { capacity: 14, emoji: '🧵', features: ['Weaving demo', 'Local shops', 'Half day'] }),
  L('l10', 'Shivamogga Nature & Falls Guide', 'guide', 'Shivamogga', 1500, 'per day', 4.7, 'Naturalist guide for Jog Falls viewpoints, forest trails and birding around Shivamogga.', { capacity: 10, emoji: '🌧️', features: ['Birding', 'Falls viewpoints', 'English/Kannada'] }),
  L('l11', 'Dakshina Kannada Yakshagana Evening', 'cultural', 'Dakshina Kannada', 550, 'per person', 4.8, 'Introduction to Yakshagana costume, makeup and storytelling with local artistes in Mangaluru.', { capacity: 25, emoji: '🎭', features: ['Live artistes', 'Costume demo', 'Evening show'] }),
  L('l12', 'Hassan Hoysala Temple Guide', 'guide', 'Hassan', 1400, 'per day', 4.8, 'Detailed Belur–Halebidu temple guiding: Hoysala sculpture, inscriptions and legends.', { capacity: 15, emoji: '🗿', features: ['Belur + Halebidu', 'History focus', 'English/Kannada'] }),
  L('l13', 'Bengaluru Old City Food & Heritage Walk', 'cultural', 'Bengaluru Urban', 800, 'per person', 4.5, 'Morning walk through old Bengaluru markets, tiffin rooms and heritage streets.', { capacity: 12, emoji: '🌆', features: ['Tiffin stops', 'Market walk', 'Morning'] }),
  L('l14', 'Bandipur Forest-edge Homestay', 'homestay', 'Chamarajanagar', 2600, 'per night', 4.7, 'Eco homestay near Bandipur run by a local family; nature walks outside the core forest area.', { capacity: 8, emoji: '🐘', features: ['Nature walk', 'Home food', 'Eco stay'] }),
  L('l15', 'Badami–Pattadakal Heritage Guide', 'guide', 'Bagalkote', 1300, 'per day', 4.7, 'Chalukya heritage circuit guiding across Badami caves, Pattadakal and Aihole.', { capacity: 12, emoji: '🏛️', features: ['3 sites', 'English/Kannada', 'Full day'] }),
  L('l16', 'Davanagere Benne Dose Trail', 'cultural', 'Davanagere', 450, 'per person', 4.4, 'Taste the original Davanagere benne dose at family-run hotels with a local food host.', { capacity: 10, emoji: '🥞', features: ['3 tastings', 'Local host', 'Evening'] }),
  L('l17', 'Dandeli River & Forest Guide', 'guide', 'Uttara Kannada', 1700, 'per day', 4.6, 'River, forest and birding guide in Dandeli with safety-first river activities through authorised operators.', { capacity: 10, emoji: '🚣', features: ['Birding', 'River safety', 'English/Kannada/Hindi'] }),
  L('l18', 'New Malnad Farm Stay (Pending Approval)', 'homestay', 'Shivamogga', 1500, 'per night', 4.3, 'Newly added farm stay awaiting admin verification before it appears to tourists.', { capacity: 6, status: 'pending', verified: false, owner: 'newhost@example.demo', emoji: '🌾', features: ['Farm stay', 'Home food'] }),
];

export const SEED_TRIPS = [
  { id: 't1', title: '3-Day Coastal Karnataka', days: 3, price: 8999, districts: ['Udupi', 'Dakshina Kannada', 'Uttara Kannada'], description: 'Temple towns, Malpe and Gokarna beaches, coastal food and a Yakshagana evening.', published: true, emoji: '🏖️' },
  { id: 't2', title: 'Heritage Trail: Mysuru–Hassan–Vijayanagara', days: 4, price: 12499, districts: ['Mysuru', 'Hassan', 'Vijayanagara'], description: 'Palaces, Hoysala temples and the Hampi ruins with local guides at every stop.', published: true, emoji: '🏰' },
  { id: 't3', title: 'Malnad Coffee & Falls', days: 3, price: 9499, districts: ['Chikkamagaluru', 'Kodagu', 'Shivamogga'], description: 'Coffee estates, misty peaks and Jog Falls with estate homestays.', published: true, emoji: '☕' },
];

const future = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10); };

export const SEED_BOOKINGS = [
  { id: 'KT-DEMO-1001', listingId: 'l1', listingName: 'Kodagu Mist Homestay', type: 'homestay', district: 'Kodagu', customer: 'tourist@karnataka.demo', customerName: 'Demo Tourist', owner: 'business@karnataka.demo', details: { checkIn: future(7), checkOut: future(9), guests: 2, rooms: 1 }, subtotal: 4400, tax: 528, total: 4928, status: 'confirmed', payment: 'Demo UPI (simulated)', createdAt: future(-2) },
  { id: 'KT-DEMO-1002', listingId: 'l6', listingName: 'Hampi Ruins Expert Guide', type: 'guide', district: 'Vijayanagara', customer: 'tourist@karnataka.demo', customerName: 'Demo Tourist', owner: 'business@karnataka.demo', details: { date: future(12), groupSize: 4, language: 'English' }, subtotal: 1800, tax: 216, total: 2016, status: 'confirmed', payment: 'Pay at property', createdAt: future(-1) },
  { id: 'KT-DEMO-1003', listingId: 'l2', listingName: 'Chikkamagaluru Coffee Estate Stay', type: 'homestay', district: 'Chikkamagaluru', customer: 'guest@example.demo', customerName: 'Demo Guest', owner: 'business@karnataka.demo', details: { checkIn: future(5), checkOut: future(6), guests: 3, rooms: 1 }, subtotal: 2800, tax: 336, total: 3136, status: 'completed', payment: 'Demo UPI (simulated)', createdAt: future(-6) },
];

export const SEED_REVIEWS = [
  { id: 'r1', listingId: 'l1', author: 'Demo Tourist', rating: 5, text: 'Beautiful misty mornings and the Kodava food was excellent.', createdAt: future(-3) },
  { id: 'r2', listingId: 'l6', author: 'Demo Guest', rating: 5, text: 'The guide made Hampi’s history come alive. Start early to beat the heat.', createdAt: future(-4) },
  { id: 'r3', listingId: 'l3', author: 'Demo Tourist', rating: 4, text: 'Simple, clean and very close to the beach. Great value.', createdAt: future(-8) },
];

export const SEED_KYC = [
  { id: 'kyc-demo-1', businessName: 'Malnad Stays & Experiences', ownerName: 'Demo Business Owner', email: 'business@karnataka.demo', businessType: 'Homestay & Experiences', district: 'Kodagu', panMasked: 'XXXXX1234X', aadhaarMasked: 'XXXX XXXX 9012', status: 'approved', submittedAt: future(-20) },
  { id: 'kyc-demo-2', businessName: 'New Malnad Farm Stay', ownerName: 'New Host', email: 'newhost@example.demo', businessType: 'Homestay', district: 'Shivamogga', panMasked: 'XXXXX5678X', aadhaarMasked: 'XXXX XXXX 3456', status: 'pending', submittedAt: future(-1) },
];

export const REGIONS = [...new Set(SEED_DISTRICTS.map((d) => d.region))].sort();
export const THEMES = [...new Set(SEED_DISTRICTS.flatMap((d) => d.themes))].sort();
export const SEASONS = ['Oct–Feb', 'Sep–Feb', 'Sep–Mar', 'Year-round'];
