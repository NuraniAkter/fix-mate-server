import "dotenv/config";
import { randomBytes, scrypt } from "node:crypto";
import { MongoClient, ObjectId } from "mongodb";

// Same scrypt parameters BetterAuth uses for email/password accounts, so the
// seeded users can sign in through BetterAuth without touching its code.
const SCRYPT = { N: 16384, r: 16, p: 1, dkLen: 64 };
function hashPassword(password) {
  return new Promise((resolve, reject) => {
    const salt = randomBytes(16).toString("hex");
    scrypt(
      password.normalize("NFKC"),
      salt,
      SCRYPT.dkLen,
      { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: 128 * SCRYPT.N * SCRYPT.r * 2 },
      (err, key) => (err ? reject(err) : resolve(`${salt}:${key.toString("hex")}`))
    );
  });
}

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("MONGODB_URI is missing in server .env");
  process.exit(1);
}
const DB_NAME = process.env.DB_NAME || "fixmate";
const client = new MongoClient(uri);
const db = client.db(DB_NAME);

const img = (id) => `https://images.unsplash.com/${id}?auto=format&fit=crop&w=900&q=70`;
const avatar = (n) => `https://i.pravatar.cc/240?img=${n}`;
const daysAgo = (days, hours = 0) => new Date(Date.now() - days * 86400000 - hours * 3600000);
const dateOnly = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

const accounts = [
  {
    name: "Rashed Karim",
    email: "admin@fixmate.com",
    password: "Admin@1234",
    role: "admin",
    phone: "+8801711000001",
    area: "Dhanmondi, Dhaka",
    bio: "FixMate platform administrator.",
    image: avatar(11),
  },
  {
    name: "Tanvir Ahmed",
    email: "tanvir@fixmate.com",
    password: "Tech@1234",
    role: "technician",
    phone: "+8801711000002",
    area: "Dhanmondi, Dhaka",
    bio: "Certified smartphone and laptop technician with 8+ years of experience. Apple & Android screen, battery and motherboard level repairs.",
    image: avatar(12),
  },
  {
    name: "Sadia Rahman",
    email: "sadia@fixmate.com",
    password: "Tech@1234",
    role: "technician",
    phone: "+8801711000003",
    area: "Uttara, Dhaka",
    bio: "Home appliance specialist covering AC, refrigerator, washing machine and TV servicing. Factory-trained and background verified.",
    image: avatar(47),
  },
  {
    name: "Nusrat Jahan",
    email: "nusrat@fixmate.com",
    password: "Customer@123",
    role: "customer",
    phone: "+8801811000004",
    area: "Mohammadpur, Dhaka",
    bio: "",
    image: avatar(32),
  },
  {
    name: "Arif Chowdhury",
    email: "arif@fixmate.com",
    password: "Customer@123",
    role: "customer",
    phone: "+8801911000005",
    area: "Banani, Dhaka",
    bio: "",
    image: avatar(53),
  },
];

const serviceSeed = [
  // Tanvir - Smartphone
  ["iPhone Screen Replacement", "Smartphone", 45, "1-2 hours", "Shop Drop-off", "Dhanmondi, Dhaka", "approved", true, "photo-1592899677977-9c10ca588bbd", 16,
    "Genuine-grade OLED screen replacement for iPhone 11 to 16 series. Includes full display diagnostics, True Tone transfer where supported, and a 30-day warranty on the panel."],
  ["Samsung Battery Replacement", "Smartphone", 28, "45-60 minutes", "Home Visit", "Dhanmondi, Dhaka", "approved", true, "photo-1580910051074-3eb694886505", 15,
    "Fast battery drain or sudden shutdowns? We replace the battery with a tested high-capacity cell and run a full charge-cycle health check before handover."],
  ["Smartphone Water Damage Repair", "Smartphone", 55, "1 day", "Shop Drop-off", "Dhanmondi, Dhaka", "approved", true, "photo-1601784551446-20c9e07cdbdb", 14,
    "Ultrasonic board cleaning, corrosion treatment and component-level inspection for water-damaged phones. No fix, no fee if the board cannot be recovered."],
  ["OnePlus Charging Port Repair", "Smartphone", 22, "2-3 hours", "Home Visit", "Dhanmondi, Dhaka", "approved", true, "photo-1598327105666-5b89351aff97", 12,
    "Loose cable or slow charging? We replace the USB-C charging port and test fast-charging wattage, data transfer and microphone performance."],
  // Tanvir - Laptop & PC
  ["Laptop Screen Replacement", "Laptop & PC", 95, "2-3 hours", "Shop Drop-off", "Dhanmondi, Dhaka", "approved", true, "photo-1496181133206-80ce9b88a853", 11,
    "Cracked or flickering display? We source the exact panel for your laptop model and replace it with original hinges and bezel clips intact."],
  ["MacBook Battery & Keyboard Service", "Laptop & PC", 99, "1 day", "Shop Drop-off", "Dhanmondi, Dhaka", "approved", true, "photo-1517336714731-489689fd1ca8", 9,
    "Battery swelling, sticky keys or a dead backlight? Full service with battery health calibration and a 20-point keyboard and trackpad inspection."],
  ["Windows Laptop Tune-up & OS Install", "Laptop & PC", 35, "3-4 hours", "Home Visit", "Dhanmondi, Dhaka", "approved", true, "photo-1588872657578-7efd1f1555ed", 8,
    "Slow laptop? SSD upgrade, clean Windows installation, driver setup, thermal paste refresh and malware removal so it feels new again."],
  ["Desktop GPU Upgrade & Cleaning", "Laptop & PC", 40, "1-2 hours", "Home Visit", "Dhanmondi, Dhaka", "pending", true, "photo-1603302576837-37561b2e2302", 1,
    "Graphics card installation, dust removal, cable management and benchmark testing for gaming or design workstations."],
  // Sadia - AC
  ["Split AC Deep Cleaning & Servicing", "AC", 60, "2-3 hours", "Home Visit", "Uttara, Dhaka", "approved", true, "photo-1621905251189-08b45d6a269e", 13,
    "Jet-pump coil cleaning, blower wash, drain line flush and gas pressure check. Improves cooling and cuts power bills by up to 20%."],
  ["AC Gas Refill & Leak Repair", "AC", 85, "3-4 hours", "Home Visit", "Uttara, Dhaka", "approved", true, "photo-1615870216519-2f9fa575fa5c", 10,
    "Leak detection with nitrogen testing, copper pipe repair, vacuuming and R32/R410a gas top-up with a 60-day pressure guarantee."],
  // Sadia - Refrigerator
  ["Refrigerator Cooling Problem Diagnosis", "Refrigerator", 35, "1-2 hours", "Home Visit", "Uttara, Dhaka", "approved", true, "photo-1571175443880-49e1d25b2bc5", 7,
    "Not cooling enough? We check the thermostat, defrost timer, condenser fan and gas pressure, then explain the exact fault before any work starts."],
  ["Fridge Compressor Replacement", "Refrigerator", 120, "1 day", "Shop Drop-off", "Uttara, Dhaka", "approved", true, "photo-1584568694244-14fbdf83bd30", 6,
    "Compressor replacement with genuine parts, new relay and overload protector, vacuuming and a 90-day service warranty."],
  // Sadia - TV
  ["Smart TV Panel & Backlight Repair", "TV", 75, "1 day", "Shop Drop-off", "Uttara, Dhaka", "approved", true, "photo-1593359677879-a4bb92f829d1", 6,
    "Dark screen with sound, backlight failure or panel lines. We test power and T-Con boards first and give an honest repair-or-replace advice."],
  ["TV Wall Mounting & Setup", "TV", 30, "1-2 hours", "Home Visit", "Uttara, Dhaka", "approved", true, "photo-1461151304267-38535e780c79", 5,
    "Secure wall mounting for 32 to 75 inch TVs, cable concealment and smart TV setup including Wi-Fi and streaming apps."],
  ["Old TV Tuner Card Repair", "TV", 25, "2-3 days", "Shop Drop-off", "Uttara, Dhaka", "rejected", true, "photo-1593784991095-a205069470b6", 4,
    "Repair of legacy CRT and LCD tuner cards. Spare parts are no longer available for most models."],
  // Sadia - Washing Machine
  ["Washing Machine Drum & Motor Repair", "Washing Machine", 50, "2-4 hours", "Home Visit", "Uttara, Dhaka", "approved", true, "photo-1626806787461-102c1bfaaea1", 6,
    "Noisy spin cycle, leaking drum or dead motor? We inspect the belt, bearing, drain pump and motor windings and repair on-site whenever possible."],
  ["Front-Load Washer Service & Descaling", "Washing Machine", 40, "1-2 hours", "Home Visit", "Uttara, Dhaka", "approved", true, "photo-1610557892470-55d9e80c0bce", 4,
    "Deep drum descaling, detergent drawer cleaning, door seal check and drain filter service to remove odour and vibration."],
  // Sadia - Electrical
  ["Home Electrical Wiring & Switchboard Fix", "Electrical", 45, "2-3 hours", "Home Visit", "Uttara, Dhaka", "approved", true, "photo-1621905252507-b35492cc74b4", 3,
    "Frequent tripping, burnt sockets or flickering lights? Certified electrician for fault finding, switchboard replacement and safe load balancing."],
  ["Ceiling Fan & Light Installation", "Electrical", 25, "1-2 hours", "Home Visit", "Uttara, Dhaka", "approved", true, "photo-1504328345606-18bbc8c9d7d1", 2,
    "Fan regulator repair, new ceiling fan mounting, LED panel and chandelier installation with proper earthing and tidy wiring."],
];

async function main() {
  await client.connect();
  console.log(`Seeding database "${DB_NAME}" ...`);

  // Fresh start for all FixMate-owned collections (auth + 4 business collections).
  for (const name of ["user", "account", "session", "verification", "services", "bookings", "payments"]) {
    await db.collection(name).deleteMany({});
  }

  const usersCol = db.collection("user");
  const accountsCol = db.collection("account");

  const usersByEmail = {};
  for (const [index, acc] of accounts.entries()) {
    const _id = new ObjectId();
    const createdAt = daysAgo(30 - index, 2);
    const user = {
      _id,
      name: acc.name,
      email: acc.email,
      emailVerified: true,
      image: acc.image,
      role: acc.role,
      phone: acc.phone,
      area: acc.area,
      bio: acc.bio,
      createdAt,
      updatedAt: createdAt,
    };
    await usersCol.insertOne(user);
    await accountsCol.insertOne({
      _id: new ObjectId(),
      userId: _id,
      accountId: _id.toHexString(),
      providerId: "credential",
      password: await hashPassword(acc.password),
      createdAt,
      updatedAt: createdAt,
    });
    usersByEmail[acc.email] = user;
  }
  console.log(`Inserted ${accounts.length} users (admin, 2 technicians, 2 customers)`);

  const servicesCol = db.collection("services");
  const serviceDocs = {};
  for (const [title, category, basePrice, estimatedDuration, serviceMode, serviceArea, approvalStatus, isAvailable, photo, ageDays, description] of serviceSeed) {
    const technicianEmail =
      category === "Smartphone" || category === "Laptop & PC"
        ? "tanvir@fixmate.com"
        : "sadia@fixmate.com";
    const technician = usersByEmail[technicianEmail];
    const doc = {
      title,
      category,
      description,
      image: img(photo),
      basePrice,
      estimatedDuration,
      serviceMode,
      serviceArea,
      technicianName: technician.name,
      technicianEmail: technician.email,
      approvalStatus,
      isAvailable,
      createdAt: daysAgo(ageDays),
    };
    const { insertedId } = await servicesCol.insertOne(doc);
    serviceDocs[title] = { _id: insertedId, ...doc };
  }
  console.log(`Inserted ${serviceSeed.length} services (${serviceSeed.filter((s) => s[6] === "approved").length} approved)`);

  const nusrat = usersByEmail["nusrat@fixmate.com"];
  const arif = usersByEmail["arif@fixmate.com"];
  const tanvir = usersByEmail["tanvir@fixmate.com"];
  const sadia = usersByEmail["sadia@fixmate.com"];

  function booking({ customer, serviceTitle, status, finalAmount, history, createdDaysAgo, phone, address, problem, preferredInDays, paymentStatus = "unpaid", paidAt, transactionId }) {
    const service = serviceDocs[serviceTitle];
    const start = daysAgo(createdDaysAgo);
    return {
      serviceId: String(service._id),
      serviceTitle: service.title,
      serviceImage: service.image,
      category: service.category,
      basePrice: service.basePrice,
      technicianName: service.technicianName,
      technicianEmail: service.technicianEmail,
      customerName: customer.name,
      customerEmail: customer.email,
      customerPhone: phone,
      address,
      preferredDate: new Date(`${dateOnly(preferredInDays)}T00:00:00.000Z`),
      problemDescription: problem,
      status,
      finalAmount: finalAmount ?? service.basePrice,
      paymentStatus,
      ...(paidAt ? { paidAt, transactionId } : {}),
      statusHistory: history.map(([s, offsetDays]) => ({ status: s, changedAt: daysAgo(createdDaysAgo - offsetDays) })),
      createdAt: start,
      updatedAt: history.length ? daysAgo(createdDaysAgo - history[history.length - 1][1]) : start,
    };
  }

  const bookingSeed = [
    booking({
      customer: nusrat, serviceTitle: "iPhone Screen Replacement", status: "completed", finalAmount: 55,
      history: [["requested", 0], ["accepted", 0.2], ["in-progress", 1], ["completed", 1.5]], createdDaysAgo: 9, preferredInDays: -7,
      phone: "+8801811000004", address: "House 14, Road 3, Mohammadpur, Dhaka",
      problem: "The screen cracked after a drop and the touch stops responding on the right edge.",
      paymentStatus: "paid", paidAt: daysAgo(7), transactionId: "pi_3SeedFixMateNusrat01",
    }),
    booking({
      customer: arif, serviceTitle: "MacBook Battery & Keyboard Service", status: "completed", finalAmount: 110,
      history: [["requested", 0], ["accepted", 0.3], ["in-progress", 1], ["completed", 2]], createdDaysAgo: 8, preferredInDays: -6,
      phone: "+8801911000005", address: "Flat 4B, Road 11, Banani, Dhaka",
      problem: "Battery drains in under an hour and the spacebar double-types. Needs battery and keyboard check.",
      paymentStatus: "paid", paidAt: daysAgo(5), transactionId: "pi_3SeedFixMateArif01",
    }),
    booking({
      customer: arif, serviceTitle: "Laptop Screen Replacement", status: "completed", finalAmount: 100,
      history: [["requested", 0], ["accepted", 0.1], ["in-progress", 0.5], ["completed", 1]], createdDaysAgo: 6, preferredInDays: -5,
      phone: "+8801911000005", address: "Flat 4B, Road 11, Banani, Dhaka",
      problem: "Display has a large black patch in the corner after the laptop lid was pressed shut.",
      paymentStatus: "paid", paidAt: daysAgo(4), transactionId: "pi_3SeedFixMateArif02",
    }),
    booking({
      customer: nusrat, serviceTitle: "Split AC Deep Cleaning & Servicing", status: "completed", finalAmount: 70,
      history: [["requested", 0], ["accepted", 0.15], ["in-progress", 1], ["completed", 2]], createdDaysAgo: 4, preferredInDays: -2,
      phone: "+8801811000004", address: "House 14, Road 3, Mohammadpur, Dhaka",
      problem: "The AC is running but hardly cooling and there is a bad smell whenever it starts.",
    }),
    booking({
      customer: nusrat, serviceTitle: "Refrigerator Cooling Problem Diagnosis", status: "in-progress", finalAmount: 35,
      history: [["requested", 0], ["accepted", 0.15], ["in-progress", 0.8]], createdDaysAgo: 2, preferredInDays: 0,
      phone: "+8801811000004", address: "House 14, Road 3, Mohammadpur, Dhaka",
      problem: "Freezer works fine but the lower compartment is warm and vegetables are spoiling.",
    }),
    booking({
      customer: nusrat, serviceTitle: "Laptop Screen Replacement", status: "requested",
      history: [["requested", 0]], createdDaysAgo: 1, preferredInDays: 2,
      phone: "+8801811000004", address: "House 14, Road 3, Mohammadpur, Dhaka",
      problem: "The laptop display flickers constantly and sometimes shows vertical lines while scrolling.",
    }),
    booking({
      customer: arif, serviceTitle: "Washing Machine Drum & Motor Repair", status: "accepted",
      history: [["requested", 0], ["accepted", 0.4]], createdDaysAgo: 1.5, preferredInDays: 1,
      phone: "+8801911000005", address: "Flat 4B, Road 11, Banani, Dhaka",
      problem: "The drum makes a loud grinding noise during spin cycle and the machine shakes heavily.",
    }),
    booking({
      customer: arif, serviceTitle: "Smart TV Panel & Backlight Repair", status: "requested",
      history: [["requested", 0]], createdDaysAgo: 0.8, preferredInDays: 3,
      phone: "+8801911000005", address: "Flat 4B, Road 11, Banani, Dhaka",
      problem: "Sound is fine but the screen is completely dark except for a faint glow in the corners.",
    }),
    booking({
      customer: arif, serviceTitle: "Home Electrical Wiring & Switchboard Fix", status: "rejected", finalAmount: 45,
      history: [["requested", 0], ["rejected", 0.2]], createdDaysAgo: 5, preferredInDays: -3,
      phone: "+8801911000005", address: "Flat 4B, Road 11, Banani, Dhaka",
      problem: "One bedroom switchboard sparks whenever the light switch is turned on.",
    }),
    booking({
      customer: nusrat, serviceTitle: "Samsung Battery Replacement", status: "cancelled",
      history: [["requested", 0], ["cancelled", 0.3]], createdDaysAgo: 3, preferredInDays: 1,
      phone: "+8801811000004", address: "House 14, Road 3, Mohammadpur, Dhaka",
      problem: "Phone battery drains very fast and shuts down at 30 percent. Decided to visit the service centre instead.",
    }),
  ];

  const bookingsCol = db.collection("bookings");
  const insertedBookings = [];
  for (const b of bookingSeed) {
    const { insertedId } = await bookingsCol.insertOne(b);
    insertedBookings.push({ _id: insertedId, ...b });
  }
  console.log(`Inserted ${insertedBookings.length} bookings`);

  const paymentsCol = db.collection("payments");
  const paidBookings = insertedBookings.filter((b) => b.paymentStatus === "paid");
  const paymentDocs = paidBookings.map((b, i) => ({
    bookingId: String(b._id),
    serviceTitle: b.serviceTitle,
    customerName: b.customerName,
    customerEmail: b.customerEmail,
    technicianName: b.technicianName,
    technicianEmail: b.technicianEmail,
    amount: b.finalAmount,
    currency: "usd",
    transactionId: b.transactionId,
    stripeSessionId: `cs_test_seed_fixmate_${String(i + 1).padStart(3, "0")}`,
    paymentStatus: "paid",
    paidAt: b.paidAt,
  }));
  if (paymentDocs.length) await paymentsCol.insertMany(paymentDocs);
  await paymentsCol.createIndex({ stripeSessionId: 1 }, { unique: true });
  console.log(`Inserted ${paymentDocs.length} payments`);

  console.log("Seed complete.");
  console.log("Admin: admin@fixmate.com / Admin@1234");
  console.log("Technicians: tanvir@fixmate.com / Tech@1234, sadia@fixmate.com / Tech@1234");
  console.log("Customers: nusrat@fixmate.com / Customer@123, arif@fixmate.com / Customer@123");
  await client.close();
}

main().catch(async (err) => {
  console.error("Seed failed:", err);
  await client.close().catch(() => {});
  process.exit(1);
});
