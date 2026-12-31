import { randomBytes, scrypt } from "node:crypto";
import "dotenv/config";
import { connectDB, getCollections } from "./src/config/db.js";

const SCRYPT_CONFIG = {
  N: 16384,
  r: 16,
  p: 1,
  dkLen: 64,
};

async function hashBetterAuthPassword(password) {
  const salt = randomBytes(16).toString("hex");
  const key = await new Promise((resolve, reject) => {
    scrypt(
      password.normalize("NFKC"),
      salt,
      SCRYPT_CONFIG.dkLen,
      {
        N: SCRYPT_CONFIG.N,
        r: SCRYPT_CONFIG.r,
        p: SCRYPT_CONFIG.p,
        maxmem: 128 * SCRYPT_CONFIG.N * SCRYPT_CONFIG.r * 2,
      },
      (err, derivedKey) => {
        if (err) reject(err);
        else resolve(derivedKey);
      }
    );
  });
  return `${salt}:${key.toString("hex")}`;
}

async function upsertUserWithCredential(
  { usersCollection, accountsCollection },
  userData,
  plainPassword
) {
  const now = new Date();
  await usersCollection.updateOne(
    { email: userData.email },
    {
      $setOnInsert: {
        ...userData,
        emailVerified: true,
        createdAt: now,
        updatedAt: now,
      },
    },
    { upsert: true }
  );

  const userDoc = await usersCollection.findOne({ email: userData.email });
  const existingAcc = await accountsCollection.findOne({
    userId: userDoc._id,
    providerId: "credential",
  });

  if (!existingAcc) {
    const hashedPassword = await hashBetterAuthPassword(plainPassword);
    await accountsCollection.insertOne({
      accountId: userDoc._id.toString(),
      providerId: "credential",
      userId: userDoc._id,
      password: hashedPassword,
      createdAt: now,
      updatedAt: now,
    });
  }

  return userDoc;
}

async function seed() {
  const db = await connectDB();
  const collections = await getCollections();
  const accountsCollection = db.collection("account");
  const now = new Date();

  const devPassword = process.env.SEED_DEV_PASSWORD || "BechaKena@123";
  const isRefresh = process.argv.includes("--refresh");
  const isForce = process.argv.includes("--force") || isRefresh;

  const [adminUser, buyerUser, approvedSeller, pendingSeller] =
    await Promise.all([
      upsertUserWithCredential(
        { usersCollection: collections.usersCollection, accountsCollection },
        {
          name: "Tariq Mahmud (Admin)",
          email: "admin@bechakena.demo",
          image:
            "https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&w=400&q=80",
          profileImage:
            "https://images.unsplash.com/photo-1560250097-0b93528c311a?auto=format&fit=crop&w=400&q=80",
          phone: "+8801711000001",
          address: "Gulshan 1, Dhaka 1212",
          role: "admin",
          sellerStatus: null,
          businessName: "",
          businessDescription: "",
          isBanned: false,
          wishlist: [],
        },
        devPassword
      ),
      upsertUserWithCredential(
        { usersCollection: collections.usersCollection, accountsCollection },
        {
          name: "Nadia Rahman",
          email: "buyer@bechakena.demo",
          image:
            "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=400&q=80",
          profileImage:
            "https://images.unsplash.com/photo-1573496359142-b8d87734a5a2?auto=format&fit=crop&w=400&q=80",
          phone: "+8801811000002",
          address: "Dhanmondi 27, Dhaka 1209",
          role: "user",
          sellerStatus: null,
          businessName: "",
          businessDescription: "",
          isBanned: false,
          wishlist: [],
        },
        devPassword
      ),
      upsertUserWithCredential(
        { usersCollection: collections.usersCollection, accountsCollection },
        {
          name: "Rafiq Hasan",
          email: "seller@bechakena.demo",
          image:
            "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80",
          profileImage:
            "https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?auto=format&fit=crop&w=400&q=80",
          phone: "+8801911000003",
          address: "Banani Road 11, Dhaka 1213",
          role: "seller",
          sellerStatus: "approved",
          businessName: "Dhaka ReTech & Living",
          businessDescription:
            "New and pre-owned electronics, laptops, furniture, appliances, and everyday items across Bangladesh.",
          isBanned: false,
          wishlist: [],
        },
        devPassword
      ),
      upsertUserWithCredential(
        { usersCollection: collections.usersCollection, accountsCollection },
        {
          name: "Farhan Karim",
          email: "pending@bechakena.demo",
          image: "",
          profileImage: "",
          phone: "+8801611000004",
          address: "Agrabad, Chattogram",
          role: "seller",
          sellerStatus: "pending",
          businessName: "Chattogram PreLoved Hub",
          businessDescription:
            "Curated pre-owned books, cameras, and commuter bicycles in Chattogram.",
          isBanned: false,
          wishlist: [],
        },
        devPassword
      ),
    ]);

  const categoryInputs = [
    {
      name: "Electronics",
      description:
        "New and used smartphones, laptops, DSLR cameras, headphones, and gadgets.",
      image: "/images/cat-electronics.jpg",
      isActive: true,
    },
    {
      name: "Furniture",
      description:
        "Study desks, dining tables, sofa sets, bookshelves, and home furnishings.",
      image: "/images/cat-furniture.jpg",
      isActive: true,
    },
    {
      name: "Vehicles",
      description:
        "Commuter motorcycles, mountain bicycles, and everyday riding gear.",
      image: "/images/cat-vehicles.jpg",
      isActive: true,
    },
    {
      name: "Books",
      description:
        "School textbooks, guidebooks, university texts, and Bangla literature.",
      image: "/images/cat-books.jpg",
      isActive: true,
    },
    {
      name: "Fashion",
      description:
        "Dhakai Jamdani sarees, Panjabis, watches, sneakers, and seasonal wear.",
      image: "/images/cat-fashion.jpg",
      isActive: true,
    },
    {
      name: "Home Appliances",
      description:
        "Refrigerators, air conditioners, washing machines, microwaves, and kettles.",
      image: "/images/cat-appliances.jpg",
      isActive: true,
    },
  ];

  const categoryMap = new Map();
  for (const cat of categoryInputs) {
    await collections.categoriesCollection.updateOne(
      { name: cat.name },
      {
        $set: {
          description: cat.description,
          image: cat.image,
          isActive: cat.isActive,
        },
        $setOnInsert: { name: cat.name, createdAt: now },
      },
      { upsert: true }
    );
    const doc = await collections.categoriesCollection.findOne({
      name: cat.name,
    });
    categoryMap.set(cat.name, doc._id.toString());
  }

  const existingApp = await collections.sellerApplicationsCollection.findOne({
    userId: pendingSeller._id.toString(),
  });
  if (!existingApp) {
    await collections.sellerApplicationsCollection.insertOne({
      userId: pendingSeller._id.toString(),
      businessName: pendingSeller.businessName,
      businessDescription: pendingSeller.businessDescription,
      nidOrDocument:
        "https://images.unsplash.com/photo-1554224155-6726b3ff858f?auto=format&fit=crop&w=800&q=80",
      status: "pending",
      reviewedBy: null,
      reviewedAt: null,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 24),
    });
  }

  if (isRefresh) {
    await Promise.all([
      collections.listingsCollection.deleteMany({}),
      collections.ordersCollection.deleteMany({}),
      collections.paymentsCollection.deleteMany({}),
      collections.reviewsCollection.deleteMany({}),
      collections.usersCollection.updateMany({}, { $set: { wishlist: [] } }),
    ]);
    console.log("Cleared existing catalog, orders, payments, and reviews (--refresh).");
  }

  const existingListingsCount =
    await collections.listingsCollection.countDocuments({});
  if (existingListingsCount > 0 && !isForce) {
    console.log(
      `Seeded accounts & categories. (${existingListingsCount} listings already exist; pass --refresh to replace or --force to append.)`
    );
    process.exit(0);
  }

  const sellerId = approvedSeller._id.toString();
  const sampleListings = [
    {
      title: "iPhone 13 Pro 128GB Sierra Blue (BTRC Verified)",
      description:
        "Used for 14 months in Dhaka with 88% battery health. Official BTRC IMEI checked, Face ID & True Tone working cleanly. Includes original box, cable, and clear cover.",
      images: ["/images/prod-phone-bd.jpg"],
      price: 51000,
      categoryId: categoryMap.get("Electronics"),
      categoryName: "Electronics",
      condition: "used",
      location: "Banani, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: true,
      views: 245,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 48),
      updatedAt: now,
    },
    {
      title: "Google Pixel 6a 128GB Charcoal (With Box & Cable)",
      description:
        "Clean pre-owned Pixel 6a with crisp OLED display, great camera, and zero hardware issues. Includes original box and USB-C charging cable. Hand check welcome in Mirpur 10.",
      images: ["/images/bikroy-pixel6a.jpg"],
      price: 16500,
      categoryId: categoryMap.get("Electronics"),
      categoryName: "Electronics",
      condition: "used",
      location: "Mirpur 10, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: true,
      views: 198,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 46),
      updatedAt: now,
    },
    {
      title: "Xiaomi Redmi Note 13 (8GB / 128GB) — Brand New Boxed",
      description:
        "Brand-new global variant Redmi Note 13 with 120Hz AMOLED display, 108MP camera, and 33W fast charger inside box.",
      images: ["/images/bikroy-redmi.jpg"],
      price: 19800,
      categoryId: categoryMap.get("Electronics"),
      categoryName: "Electronics",
      condition: "new",
      location: "Uttara Sector 7, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: false,
      views: 164,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 44),
      updatedAt: now,
    },
    {
      title: "MacBook Air M1 (8GB / 256GB) — Space Gray",
      description:
        "Lightly used MacBook Air M1 bought in Dhaka. Battery cycle 108 (93% health), spotless Retina display, zero dents, comes with original 30W charger.",
      images: ["/images/cat-electronics.jpg"],
      price: 68000,
      categoryId: categoryMap.get("Electronics"),
      categoryName: "Electronics",
      condition: "like-new",
      location: "Dhanmondi 27, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: true,
      views: 268,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 42),
      updatedAt: now,
    },
    {
      title: "ASUS TUF Gaming F15 (Core i5 11th Gen, RTX 3050, 16GB)",
      description:
        "Used gaming & editing laptop with 144Hz display, 512GB NVMe SSD, original 180W adapter, and wired gaming mouse. Clean thermals and battery backup.",
      images: ["/images/bikroy-gaming-laptop.jpg"],
      price: 76500,
      categoryId: categoryMap.get("Electronics"),
      categoryName: "Electronics",
      condition: "used",
      location: "Bashundhara R/A, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: false,
      views: 187,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 40),
      updatedAt: now,
    },
    {
      title: "Dell Latitude 5420 Core i5 11th Gen (8GB / 256GB SSD)",
      description:
        "Refurbished business-grade laptop ideal for office work, coding, and university students. Crisp 14-inch FHD screen and backlit keyboard.",
      images: ["/images/cat-electronics.jpg"],
      price: 34500,
      categoryId: categoryMap.get("Electronics"),
      categoryName: "Electronics",
      condition: "refurbished",
      location: "Sonadanga, Khulna",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: false,
      views: 121,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 38),
      updatedAt: now,
    },
    {
      title: "Sony WH-1000XM4 Wireless Noise Cancelling Headphones",
      description:
        "Refurbished ANC headphones with fresh memory-foam earpads, hard carry case, and 28-hour battery backup.",
      images: [
        "https://images.unsplash.com/photo-1505740420928-5e560c06d30e?auto=format&fit=crop&w=900&q=80",
      ],
      price: 17500,
      categoryId: categoryMap.get("Electronics"),
      categoryName: "Electronics",
      condition: "refurbished",
      location: "Uttara Sector 3, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: false,
      views: 112,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 36),
      updatedAt: now,
    },
    {
      title: "Canon EOS 200D II DSLR + 18-55mm STM Lens",
      description:
        "Low shutter count (~6,400 clicks), flip touchscreen, stored in dry box with zero lens fungus. Includes 64GB SD card and sling bag.",
      images: [
        "https://images.unsplash.com/photo-1516035069371-29a1b244cc32?auto=format&fit=crop&w=900&q=80",
      ],
      price: 46500,
      categoryId: categoryMap.get("Electronics"),
      categoryName: "Electronics",
      condition: "used",
      location: "Agrabad, Chattogram",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: false,
      views: 138,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 34),
      updatedAt: now,
    },
    {
      title: "Keychron K2 Wireless Mechanical Keyboard (Brown Switch)",
      description:
        "Brand-new 75% hot-swappable mechanical keyboard with dual Mac/Windows keycaps and USB-C cable.",
      images: [
        "https://images.unsplash.com/photo-1587829741301-dc798b83add3?auto=format&fit=crop&w=900&q=80",
      ],
      price: 6500,
      categoryId: categoryMap.get("Electronics"),
      categoryName: "Electronics",
      condition: "new",
      location: "Mirpur 10, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: false,
      views: 109,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 32),
      updatedAt: now,
    },
    {
      title: "Hatil-Style Teak Study Desk & Ergonomic Chair Set",
      description:
        "Pre-owned wooden study desk with drawers and breathable mesh revolving chair in clean condition. Ready for pickup in Dhanmondi.",
      images: ["/images/prod-hatil-desk.jpg"],
      price: 14500,
      categoryId: categoryMap.get("Furniture"),
      categoryName: "Furniture",
      condition: "like-new",
      location: "Dhanmondi 15, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: true,
      views: 156,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 30),
      updatedAt: now,
    },
    {
      title: "Solid Wood 4-Seater Dining Table with Matching Chairs",
      description:
        "Sturdy 4-seater solid-wood dining set used by a small family in Badda. Smooth polish, solid joints, easy pickup.",
      images: ["/images/bikroy-dining.jpg"],
      price: 22000,
      categoryId: categoryMap.get("Furniture"),
      categoryName: "Furniture",
      condition: "used",
      location: "Badda, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: false,
      views: 134,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 28),
      updatedAt: now,
    },
    {
      title: "5-Seater Fabric Sofa Set with Wooden Armrests",
      description:
        "Comfortable 3+1+1 fabric sofa set with teak-finish wooden arms. Clean cushions, no sagging springs, selling due to apartment shift.",
      images: ["/images/bikroy-sofa.jpg"],
      price: 18500,
      categoryId: categoryMap.get("Furniture"),
      categoryName: "Furniture",
      condition: "used",
      location: "Mohammadpur, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: false,
      views: 141,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 26),
      updatedAt: now,
    },
    {
      title: "Otobi-Style Segun-Tone Living Room Bookshelf",
      description:
        "Segun-tone wooden bookshelf and corner cabinet kept indoors in dry condition with zero termite issues.",
      images: ["/images/cat-furniture.jpg"],
      price: 10800,
      categoryId: categoryMap.get("Furniture"),
      categoryName: "Furniture",
      condition: "used",
      location: "Mirpur 2, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: false,
      views: 76,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 24),
      updatedAt: now,
    },
    {
      title: "Bajaj Pulsar 150cc Twin Disc (Dhaka Metro Paper OK)",
      description:
        "Well-maintained 150cc commuter motorcycle with Dhaka Metro registration, updated tax token, smooth engine, and fresh tires.",
      images: ["/images/bikroy-motorbike.jpg"],
      price: 138000,
      categoryId: categoryMap.get("Vehicles"),
      categoryName: "Vehicles",
      condition: "used",
      location: "Jatrabari, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: true,
      views: 289,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 22),
      updatedAt: now,
    },
    {
      title: 'Duranta Alloy 26" 21-Speed Mountain Bicycle',
      description:
        "Used matte-black and red Duranta alloy bicycle with Shimano 21-speed gears, dual disc brakes, bottle holder, and bell.",
      images: ["/images/prod-duranta-cycle.jpg"],
      price: 11500,
      categoryId: categoryMap.get("Vehicles"),
      categoryName: "Vehicles",
      condition: "used",
      location: "Uttara Sector 11, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: true,
      views: 173,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 20),
      updatedAt: now,
    },
    {
      title: "Walton Double-Door Frost-Free Refrigerator (248L)",
      description:
        "Clean silver double-door home refrigerator with strong compressor cooling and stabilizer included. Zero repair history.",
      images: ["/images/bikroy-fridge.jpg"],
      price: 24500,
      categoryId: categoryMap.get("Home Appliances"),
      categoryName: "Home Appliances",
      condition: "used",
      location: "Mirpur 12, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: false,
      views: 165,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 18),
      updatedAt: now,
    },
    {
      title: "Gree 1.5 Ton Split Air Conditioner with Remote",
      description:
        "Used 1.5-ton split AC indoor + outdoor unit with copper pipe and original remote control. Cools quickly and runs quietly.",
      images: ["/images/bikroy-ac.jpg"],
      price: 29500,
      categoryId: categoryMap.get("Home Appliances"),
      categoryName: "Home Appliances",
      condition: "used",
      location: "Gulshan 2, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: false,
      views: 192,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 16),
      updatedAt: now,
    },
    {
      title: "Whirlpool 7kg Front-Load Automatic Washing Machine",
      description:
        "Clean 7kg front-load washing machine in smooth working order. Quiet spin cycle, ideal for apartment families.",
      images: ["/images/bikroy-washer.jpg"],
      price: 19000,
      categoryId: categoryMap.get("Home Appliances"),
      categoryName: "Home Appliances",
      condition: "used",
      location: "Uttara Sector 13, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: false,
      views: 118,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 14),
      updatedAt: now,
    },
    {
      title: "Singer 20L Microwave & Steel Electric Kettle Combo",
      description:
        "Clean Singer 20L solo microwave oven bundled with a 1.8L stainless-steel rapid-boil electric kettle.",
      images: ["/images/cat-appliances.jpg"],
      price: 8500,
      categoryId: categoryMap.get("Home Appliances"),
      categoryName: "Home Appliances",
      condition: "used",
      location: "Bashundhara R/A, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: false,
      views: 94,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 12),
      updatedAt: now,
    },
    {
      title: "Class 8 All Main Books + Lecture Guide Set (2026)",
      description:
        "Complete Class 8 (2026) used textbook and guide collection in clean, readable condition. Includes Lecture full guide series, Advanced Learner's Communicative English Grammar & Solution, Promito Bangla Byakaran o Nirmiti, and all NCTB Class 8 main textbooks.",
      images: [
        "/images/prod-class8-guides.jpg",
        "/images/prod-class8-english.jpg",
        "/images/prod-class8-textbooks.jpg",
      ],
      price: 750,
      categoryId: categoryMap.get("Books"),
      categoryName: "Books",
      condition: "used",
      location: "Mirpur 1, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: false,
      views: 145,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 10),
      updatedAt: now,
    },
    {
      title: "Handloom Dhakai Jamdani Saree (Emerald & Gold Zari)",
      description:
        "Sonargaon 84-count cotton-silk Jamdani saree worn once for a family reception. Packed in a saree box with matching unstitched blouse piece.",
      images: ["/images/prod-jamdani-saree.jpg"],
      price: 9500,
      categoryId: categoryMap.get("Fashion"),
      categoryName: "Fashion",
      condition: "like-new",
      location: "Baily Road, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: false,
      views: 189,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 8),
      updatedAt: now,
    },
    {
      title: "White Leather Sneakers (Size 42) & Denim Jacket Bundle",
      description:
        "Gently worn size 42 white-and-navy sneakers paired with a clean medium denim jacket. Fresh condition, worn twice.",
      images: ["/images/bikroy-sneakers.jpg"],
      price: 2800,
      categoryId: categoryMap.get("Fashion"),
      categoryName: "Fashion",
      condition: "like-new",
      location: "Zindabazar, Sylhet",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: false,
      views: 104,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 6),
      updatedAt: now,
    },
    {
      title: "Aarong Cotton Panjabi & Leather Sandal Set (Brand New)",
      description:
        "Unworn size 42 off-white cotton Eid Panjabi with hand-loom detailing, paired with size 42 tan leather Nagra sandals.",
      images: ["/images/cat-fashion.jpg"],
      price: 3400,
      categoryId: categoryMap.get("Fashion"),
      categoryName: "Fashion",
      condition: "new",
      location: "Gulshan 1, Dhaka",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: false,
      views: 84,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 5),
      updatedAt: now,
    },
    {
      title: "Seiko 5 Automatic Stainless Steel Watch (SNXS79)",
      description:
        "Sunburst grey dial 21-jewel automatic watch with exhibition caseback, accurate movement, and extra spare links included.",
      images: [
        "https://images.unsplash.com/photo-1524592094714-0f0654e20314?auto=format&fit=crop&w=900&q=80",
      ],
      price: 13500,
      categoryId: categoryMap.get("Fashion"),
      categoryName: "Fashion",
      condition: "like-new",
      location: "Shaheb Bazar, Rajshahi",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "approved",
      isFeatured: false,
      views: 97,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 4),
      updatedAt: now,
    },
    {
      title: "Walton 1.5 Ton Inverter AC (Pending Moderation)",
      description:
        "Copper-condenser intelligent inverter split AC used 10 months in Sylhet. Currently awaiting admin review.",
      images: ["/images/bikroy-ac.jpg"],
      price: 33000,
      categoryId: categoryMap.get("Home Appliances"),
      categoryName: "Home Appliances",
      condition: "used",
      location: "Zindabazar, Sylhet",
      sellerId,
      sellerName: approvedSeller.name,
      sellerEmail: approvedSeller.email,
      sellerBusinessName: approvedSeller.businessName,
      status: "pending",
      isFeatured: false,
      views: 0,
      createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 2),
      updatedAt: now,
    },
  ];

  const insertListingsResult =
    await collections.listingsCollection.insertMany(sampleListings);

  const sampleSoldListing = {
    title: "Kindle Paperwhite 11th Gen (8GB Waterproof)",
    description:
      "6.8-inch glare-free display with warm light and USB-C charging — great for Bangla e-books & long commutes.",
    images: ["/images/prod-class8-english.jpg"],
    price: 14500,
    categoryId: categoryMap.get("Books"),
    categoryName: "Books",
    condition: "like-new",
    location: "Banani, Dhaka",
    sellerId,
    sellerName: approvedSeller.name,
    sellerEmail: approvedSeller.email,
    sellerBusinessName: approvedSeller.businessName,
    status: "sold",
    isFeatured: false,
    views: 92,
    createdAt: new Date(now.getTime() - 1000 * 60 * 60 * 96),
    updatedAt: now,
  };

  const soldInsert =
    await collections.listingsCollection.insertOne(sampleSoldListing);
  const soldListingId = soldInsert.insertedId.toString();

  const orderTime = new Date(now.getTime() - 1000 * 60 * 60 * 72);
  const sampleOrder = {
    buyerId: buyerUser._id.toString(),
    buyerName: buyerUser.name,
    buyerEmail: buyerUser.email,
    buyerPhone: buyerUser.phone,
    sellerId,
    sellerName: approvedSeller.name,
    sellerBusinessName: approvedSeller.businessName,
    listingId: soldListingId,
    listingSnapshot: {
      title: sampleSoldListing.title,
      image: sampleSoldListing.images[0],
      price: sampleSoldListing.price,
      condition: sampleSoldListing.condition,
      location: sampleSoldListing.location,
      categoryName: sampleSoldListing.categoryName,
    },
    amount: sampleSoldListing.price,
    currency: "BDT",
    status: "delivered",
    paymentStatus: "paid",
    shippingAddress: buyerUser.address,
    note: "Deliver before 5 PM at Dhanmondi Road 27 gate",
    statusHistory: [
      { status: "pending", note: "Order created", at: orderTime },
      { status: "confirmed", note: "Payment verified", at: orderTime },
      {
        status: "shipped",
        note: "Parcel handed to Dhaka courier",
        at: new Date(orderTime.getTime() + 1000 * 60 * 60 * 12),
      },
      {
        status: "delivered",
        note: "Confirmed delivered by buyer",
        at: new Date(orderTime.getTime() + 1000 * 60 * 60 * 36),
      },
    ],
    createdAt: orderTime,
    updatedAt: now,
  };

  const orderInsert = await collections.ordersCollection.insertOne(sampleOrder);
  const orderIdStr = orderInsert.insertedId.toString();

  await collections.paymentsCollection.insertOne({
    orderId: orderIdStr,
    buyerId: buyerUser._id.toString(),
    userId: buyerUser._id.toString(),
    sellerId,
    listingId: soldListingId,
    buyerName: buyerUser.name,
    buyerEmail: buyerUser.email,
    sellerName: approvedSeller.businessName,
    listingTitle: sampleSoldListing.title,
    transactionId: `seed_txn_${orderIdStr}`,
    stripeSessionId: `cs_seed_${orderIdStr}`,
    amount: sampleSoldListing.price,
    currency: "BDT",
    method: "stripe",
    status: "paid",
    appStatus: "Success",
    payment_status: "paid",
    payment_date: orderTime,
    createdAt: orderTime,
    updatedAt: now,
  });

  await collections.reviewsCollection.insertOne({
    orderId: orderIdStr,
    reviewerId: buyerUser._id.toString(),
    reviewerName: buyerUser.name,
    reviewerImage: buyerUser.profileImage,
    sellerId,
    sellerName: approvedSeller.businessName,
    listingId: soldListingId,
    listingTitleSnapshot: sampleSoldListing.title,
    rating: 5,
    comment:
      "Received inside Dhanmondi within 24 hours in spotless condition. Original box and battery life matched Rafiq bhai's description 100%!",
    createdAt: new Date(orderTime.getTime() + 1000 * 60 * 60 * 40),
  });

  console.log(
    `BechaKena.com seed complete! Admin: ${adminUser.email}, Buyer: ${buyerUser.email}, Seller: ${approvedSeller.email}, Pending Seller: ${pendingSeller.email}. Inserted ${insertListingsResult.insertedCount + 1} Bangladeshi listings.`
  );
  process.exit(0);
}

seed().catch((err) => {
  console.error("Seed failed:", err);
  process.exit(1);
});
