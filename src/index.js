import "dotenv/config";
import express from "express";
import cors from "cors";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import { randomUUID } from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const dataDir = path.join(__dirname, "..", "data");
const dbPath = path.join(dataDir, "db.json");

const PORT = Number(process.env.PORT || 4000);
const CORS_ORIGIN = process.env.CORS_ORIGIN || "http://localhost:5173";
const JWT_SECRET = process.env.JWT_SECRET || "change-me-in-env";
const ADMIN_EMAIL = process.env.ADMIN_EMAIL || "admin@klimathause.uz";
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "ChangeMe123!";

const defaultDb = {
  settings: {
    companyName: "Klimat Hause",
    phone: "+998712000000",
    email: "info@klimathause.uz",
    address: "Toshkent, O'zbekiston",
    telegramUrl: "https://t.me/klimathause_test",
    whatsappUrl: "https://wa.me/998901234567?text=Salom%20Klimat%20Hause",
  },
  productOverrides: {},
  orders: [],
};

function ensureDb() {
  if (!fs.existsSync(dataDir)) {
    fs.mkdirSync(dataDir, { recursive: true });
  }
  if (!fs.existsSync(dbPath)) {
    fs.writeFileSync(dbPath, JSON.stringify(defaultDb, null, 2), "utf8");
  }
}

function readDb() {
  ensureDb();
  const raw = fs.readFileSync(dbPath, "utf8");
  return JSON.parse(raw);
}

function writeDb(next) {
  fs.writeFileSync(dbPath, JSON.stringify(next, null, 2), "utf8");
}

function authMiddleware(req, res, next) {
  const token = req.headers.authorization?.replace("Bearer ", "");
  if (!token) {
    return res.status(401).json({ message: "Token topilmadi" });
  }

  try {
    const payload = jwt.verify(token, JWT_SECRET);
    req.user = payload;
    return next();
  } catch {
    return res.status(401).json({ message: "Yaroqsiz token" });
  }
}

const app = express();
app.use(cors({ origin: CORS_ORIGIN }));
app.use(express.json({ limit: "1mb" }));

app.get("/api/health", (_, res) => {
  res.json({ ok: true, service: "klimat-house-api" });
});

app.get("/api/settings", (_, res) => {
  const db = readDb();
  res.json(db.settings);
});

app.get("/api/products/overrides", (_, res) => {
  const db = readDb();
  res.json(db.productOverrides || {});
});

app.post("/api/auth/login", async (req, res) => {
  const { email, password } = req.body || {};
  if (!email || !password) {
    return res.status(400).json({ message: "Email va parol majburiy" });
  }

  if (email !== ADMIN_EMAIL) {
    return res.status(401).json({ message: "Login xato" });
  }

  const passwordOk = await bcrypt.compare(password, await bcrypt.hash(ADMIN_PASSWORD, 10));
  if (!passwordOk) {
    return res.status(401).json({ message: "Login xato" });
  }

  const token = jwt.sign({ role: "admin", email }, JWT_SECRET, { expiresIn: "12h" });
  return res.json({ token, user: { email, role: "admin" } });
});

app.get("/api/admin/orders", authMiddleware, (_, res) => {
  const db = readDb();
  res.json(db.orders || []);
});

app.put("/api/admin/products/:id/override", authMiddleware, (req, res) => {
  const { id } = req.params;
  const { price, discountPrice, discountPercent } = req.body || {};

  if (!id) {
    return res.status(400).json({ message: "Mahsulot ID kerak" });
  }

  const db = readDb();
  if (!db.productOverrides) {
    db.productOverrides = {};
  }

  db.productOverrides[id] = {
    ...(typeof price === "number" ? { price } : {}),
    ...(typeof discountPrice === "number" ? { discountPrice } : {}),
    ...(typeof discountPercent === "number" ? { discountPercent } : {}),
    updatedAt: new Date().toISOString(),
  };

  writeDb(db);
  res.json({ success: true, override: db.productOverrides[id] });
});

app.put("/api/admin/settings", authMiddleware, (req, res) => {
  const db = readDb();
  db.settings = { ...db.settings, ...req.body };
  writeDb(db);
  res.json(db.settings);
});

app.post("/api/orders", (req, res) => {
  const { items = [], total = 0, customer = {}, note = "" } = req.body || {};
  if (!Array.isArray(items) || items.length === 0) {
    return res.status(400).json({ message: "Buyurtma bo'sh" });
  }

  const db = readDb();
  const order = {
    id: randomUUID(),
    createdAt: new Date().toISOString(),
    status: "new",
    items,
    total,
    customer,
    note,
  };
  db.orders.unshift(order);
  writeDb(db);
  return res.status(201).json(order);
});

app.listen(PORT, () => {
  console.log(`API running on http://localhost:${PORT}`);
});
