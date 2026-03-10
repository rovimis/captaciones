import express from "express";
import { createServer as createViteServer } from "vite";
import Database from "better-sqlite3";
import bcrypt from "bcryptjs";
import jwt from "jsonwebtoken";
import path from "path";
import { fileURLToPath } from "url";
import { WebSocketServer, WebSocket } from "ws";
import http from "http";
import archiver from "archiver";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const server = http.createServer(app);
const PORT = 3000;
const JWT_SECRET = process.env.JWT_SECRET || "super-secret-key-for-internal-app";

app.use(express.json());

// WebSocket Setup
const wss = new WebSocketServer({ server });

const broadcast = (data: any) => {
  const message = JSON.stringify(data);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(message);
    }
  });
};

wss.on("connection", (ws) => {
  console.log("New WebSocket connection");
});

// Initialize SQLite database
const db = new Database("captaciones.db");

// Create tables
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT UNIQUE NOT NULL,
    password TEXT NOT NULL,
    is_admin INTEGER DEFAULT 0,
    is_approved INTEGER DEFAULT 0,
    color TEXT DEFAULT '#6366f1'
  );

  CREATE TABLE IF NOT EXISTS captures (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER NOT NULL,
    platform TEXT NOT NULL,
    ad_reference TEXT,
    ad_link TEXT,
    owner_name TEXT,
    owner_phone TEXT,
    contact_method TEXT,
    ad_creation_date TEXT,
    contact_date TEXT,
    observations TEXT,
    follow_up_1 TEXT,
    follow_up_2 TEXT,
    is_duplicate BOOLEAN DEFAULT 0,
    is_captured BOOLEAN DEFAULT 0,
    do_not_disturb BOOLEAN DEFAULT 0,
    created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users (id)
  );
`);

try {
  db.exec("ALTER TABLE users ADD COLUMN is_approved INTEGER DEFAULT 0;");
} catch (e) {}
try {
  db.exec("ALTER TABLE captures ADD COLUMN is_duplicate BOOLEAN DEFAULT 0;");
} catch (e) {}
try {
  db.exec("ALTER TABLE captures ADD COLUMN is_captured BOOLEAN DEFAULT 0;");
} catch (e) {}
try {
  db.exec("ALTER TABLE captures ADD COLUMN do_not_disturb BOOLEAN DEFAULT 0;");
} catch (e) {}
try {
  db.exec("ALTER TABLE users ADD COLUMN is_admin INTEGER DEFAULT 0;");
} catch (e) {}
try {
  db.exec("ALTER TABLE users ADD COLUMN color TEXT DEFAULT '#6366f1';");
} catch (e) {}

// Create superuser if it doesn't exist or ensure credentials are correct
try {
  const superuser = db.prepare("SELECT * FROM users WHERE username = ?").get("rober") as any;
  const hashedPassword = bcrypt.hashSync("622007878aA", 10);
  
  if (!superuser) {
    db.prepare("INSERT INTO users (username, password, is_admin, is_approved, color) VALUES (?, ?, ?, ?, ?)").run("rober", hashedPassword, 1, 1, "#ef4444");
    console.log("Superuser 'rober' created.");
  } else {
    // Ensure rober is admin, approved and has the correct password
    db.prepare("UPDATE users SET is_admin = 1, is_approved = 1, password = ? WHERE username = ?").run(hashedPassword, "rober");
    console.log("Superuser 'rober' credentials updated.");
  }
} catch (e) {
  console.error("Failed to create/update superuser", e);
}

const COLORS = [
  '#ef4444', '#f97316', '#f59e0b', '#84cc16', '#22c55e', 
  '#10b981', '#14b8a6', '#06b6d4', '#0ea5e9', '#3b82f6', 
  '#6366f1', '#8b5cf6', '#a855f7', '#d946ef', '#ec4899', '#f43f5e'
];

// Middleware to verify JWT
const authenticateToken = (req: any, res: any, next: any) => {
  const authHeader = req.headers["authorization"];
  const token = authHeader && authHeader.split(" ")[1];

  if (token == null) return res.sendStatus(401);

  jwt.verify(token, JWT_SECRET, (err: any, user: any) => {
    if (err) return res.sendStatus(403);
    
    // Check if user is still approved in DB
    const dbUser = db.prepare("SELECT is_approved, is_admin FROM users WHERE id = ?").get(user.id) as any;
    if (!dbUser || (!dbUser.is_approved && !dbUser.is_admin)) {
      return res.status(403).json({ error: "Tu cuenta está pendiente de aprobación por el administrador" });
    }
    
    req.user = user;
    next();
  });
};

// --- API ROUTES ---

// Auth Routes
app.post("/api/auth/register", (req, res) => {
  const { username, password } = req.body;
  if (!username || !password) {
    return res.status(400).json({ error: "Username and password are required" });
  }

  try {
    const hashedPassword = bcrypt.hashSync(password, 10);
    
    // Find used colors
    const usedColors = db.prepare("SELECT color FROM users").all().map((u: any) => u.color);
    const availableColors = COLORS.filter(c => !usedColors.includes(c));
    
    // Pick from available colors, or fallback to random if all are taken
    const colorPalette = availableColors.length > 0 ? availableColors : COLORS;
    const color = colorPalette[Math.floor(Math.random() * colorPalette.length)];
    
    // New users are NOT approved by default (except rober, handled at startup)
    const stmt = db.prepare("INSERT INTO users (username, password, color, is_approved) VALUES (?, ?, ?, 0)");
    const info = stmt.run(username, hashedPassword, color);
    
    // Notify admin about new registration
    broadcast({ type: "NEW_USER_REGISTRATION", username });
    
    res.json({ id: info.lastInsertRowid, username, is_approved: false });
  } catch (error: any) {
    if (error.code === "SQLITE_CONSTRAINT_UNIQUE") {
      res.status(400).json({ error: "Username already exists" });
    } else {
      res.status(500).json({ error: "Database error" });
    }
  }
});

app.post("/api/auth/login", (req, res) => {
  const { username, password } = req.body;
  const stmt = db.prepare("SELECT * FROM users WHERE username = ?");
  const user = stmt.get(username) as any;

  if (!user || !bcrypt.compareSync(password, user.password)) {
    return res.status(401).json({ error: "Invalid credentials" });
  }

  if (!user.is_approved && !user.is_admin) {
    return res.status(403).json({ error: "Tu cuenta está pendiente de aprobación por el administrador" });
  }

  const token = jwt.sign({ id: user.id, username: user.username, is_admin: user.is_admin, color: user.color }, JWT_SECRET, {
    expiresIn: "7d",
  });
  res.json({ token, user: { id: user.id, username: user.username, is_admin: !!user.is_admin, is_approved: !!user.is_approved, color: user.color } });
});

app.get("/api/users", authenticateToken, (req: any, res) => {
  // Check if requester is admin
  const userStmt = db.prepare("SELECT is_admin FROM users WHERE id = ?");
  const requester = userStmt.get(req.user.id) as any;

  if (!requester?.is_admin) {
    return res.status(403).json({ error: "Solo los administradores pueden ver la lista de usuarios" });
  }

  const stmt = db.prepare("SELECT id, username, is_admin, is_approved, color FROM users");
  const users = stmt.all();
  res.json(users.map((u: any) => ({ ...u, is_admin: !!u.is_admin, is_approved: !!u.is_approved })));
});

app.post("/api/users/:id/approve", authenticateToken, (req: any, res) => {
  const { id } = req.params;

  // Check if requester is admin
  const userStmt = db.prepare("SELECT is_admin FROM users WHERE id = ?");
  const requester = userStmt.get(req.user.id) as any;

  if (!requester?.is_admin) {
    return res.status(403).json({ error: "Solo los administradores pueden aprobar usuarios" });
  }

  try {
    db.prepare("UPDATE users SET is_approved = 1 WHERE id = ?").run(id);
    const user = db.prepare("SELECT username FROM users WHERE id = ?").get(id) as any;
    
    broadcast({ type: "USER_APPROVED", userId: parseInt(id), username: user?.username });
    
    res.json({ success: true });
  } catch (error) {
    res.status(500).json({ error: "Error al aprobar usuario" });
  }
});

app.delete("/api/users/:id", authenticateToken, (req: any, res) => {
  const { id } = req.params;

  // Check if requester is admin
  const userStmt = db.prepare("SELECT is_admin FROM users WHERE id = ?");
  const requester = userStmt.get(req.user.id) as any;

  if (!requester?.is_admin) {
    return res.status(403).json({ error: "Solo los administradores pueden eliminar usuarios" });
  }

  if (parseInt(id) === req.user.id) {
    return res.status(400).json({ error: "No puedes eliminarte a ti mismo" });
  }

  try {
    // Delete user's captures first (manual cascade if not enabled in DB)
    db.prepare("DELETE FROM captures WHERE user_id = ?").run(id);
    const stmt = db.prepare("DELETE FROM users WHERE id = ?");
    stmt.run(id);
    res.json({ success: true });
  } catch (error) {
    console.error("Error deleting user:", error);
    res.status(500).json({ error: "Error al eliminar el usuario" });
  }
});

app.get("/api/auth/me", authenticateToken, (req: any, res) => {
  const stmt = db.prepare("SELECT id, username, is_admin, is_approved, color FROM users WHERE id = ?");
  const user = stmt.get(req.user.id) as any;
  if (user) {
    res.json({ user: { ...user, is_admin: !!user.is_admin, is_approved: !!user.is_approved } });
  } else {
    res.status(404).json({ error: "User not found" });
  }
});

app.get("/api/admin/download-source", authenticateToken, (req: any, res) => {
  // Check if requester is admin
  const userStmt = db.prepare("SELECT is_admin FROM users WHERE id = ?");
  const requester = userStmt.get(req.user.id) as any;

  if (!requester?.is_admin) {
    return res.status(403).json({ error: "Solo los administradores pueden descargar el código fuente" });
  }

  const archive = archiver('zip', {
    zlib: { level: 9 }
  });

  res.attachment('codigo-fuente.zip');

  archive.on('error', (err) => {
    res.status(500).send({ error: err.message });
  });

  archive.pipe(res);

  // Add files/folders to the zip
  // Exclude node_modules, dist, .git, and the database file
  archive.glob('**/*', {
    cwd: __dirname,
    ignore: [
      'node_modules/**', 
      'dist/**', 
      '.git/**', 
      'captaciones.db*', 
      '*.zip',
      '.env'
    ]
  });

  archive.finalize();
});

// Captures Routes
app.get("/api/captures", authenticateToken, (req, res) => {
  const stmt = db.prepare(`
    SELECT captures.*, users.username as creator_name, users.color as creator_color
    FROM captures 
    JOIN users ON captures.user_id = users.id 
    ORDER BY captures.created_at DESC
  `);
  const captures = stmt.all();
  res.json(captures);
});

app.post("/api/captures", authenticateToken, (req: any, res) => {
  const {
    platform,
    ad_reference,
    ad_link,
    owner_name,
    owner_phone,
    contact_method,
    ad_creation_date,
    contact_date,
    observations,
    follow_up_1,
    follow_up_2,
    is_captured,
    do_not_disturb
  } = req.body;

  // Check for duplicates
  const duplicateCheckStmt = db.prepare(`
    SELECT * FROM captures 
    WHERE (ad_reference = ? AND ad_reference != '') 
       OR (ad_link = ? AND ad_link != '') 
       OR (owner_phone = ? AND owner_phone != '')
  `);
  const duplicates = duplicateCheckStmt.all(ad_reference || null, ad_link || null, owner_phone || null);
  
  const isDuplicate = duplicates.length > 0;

  const stmt = db.prepare(`
    INSERT INTO captures (
      user_id, platform, ad_reference, ad_link, owner_name, owner_phone, 
      contact_method, ad_creation_date, contact_date, observations, 
      follow_up_1, follow_up_2, is_duplicate, is_captured, do_not_disturb
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);

  try {
    const info = stmt.run(
      req.user.id,
      platform,
      ad_reference || "",
      ad_link || "",
      owner_name || "",
      owner_phone || "",
      contact_method || "",
      ad_creation_date || null,
      contact_date || null,
      observations || "",
      follow_up_1 || "",
      follow_up_2 || "",
      isDuplicate ? 1 : 0,
      is_captured ? 1 : 0,
      do_not_disturb ? 1 : 0
    );
    
    const newCapture = db.prepare(`
      SELECT captures.*, users.username as creator_name, users.color as creator_color
      FROM captures 
      JOIN users ON captures.user_id = users.id 
      WHERE captures.id = ?
    `).get(info.lastInsertRowid);

    broadcast({ type: "CAPTURE_CREATED", capture: newCapture });

    res.json({ capture: newCapture, isDuplicate, duplicates });
  } catch (error) {
    console.error("Error creating capture:", error);
    res.status(500).json({ error: "Failed to create capture" });
  }
});

app.put("/api/captures/:id", authenticateToken, (req: any, res) => {
  const { id } = req.params;
  const {
    platform,
    ad_reference,
    ad_link,
    owner_name,
    owner_phone,
    contact_method,
    ad_creation_date,
    contact_date,
    observations,
    follow_up_1,
    follow_up_2,
    is_captured,
    do_not_disturb
  } = req.body;

  // Verify existence
  const checkStmt = db.prepare("SELECT user_id FROM captures WHERE id = ?");
  const capture = checkStmt.get(id) as any;

  if (!capture) {
    return res.status(404).json({ error: "Capture not found" });
  }

  // Fetch user to check admin status
  const userStmt = db.prepare("SELECT is_admin FROM users WHERE id = ?");
  const user = userStmt.get(req.user.id) as any;

  if (capture.user_id != req.user.id && !user?.is_admin) {
    return res.status(403).json({ error: "Solo puedes editar tus propias captaciones o debes ser administrador" });
  }

  // Check for duplicates (excluding self)
  const duplicateCheckStmt = db.prepare(`
    SELECT * FROM captures 
    WHERE id != ? AND (
      (ad_reference = ? AND ad_reference != '') 
      OR (ad_link = ? AND ad_link != '') 
      OR (owner_phone = ? AND owner_phone != '')
    )
  `);
  const duplicates = duplicateCheckStmt.all(id, ad_reference || null, ad_link || null, owner_phone || null);
  const isDuplicate = duplicates.length > 0;

  const stmt = db.prepare(`
    UPDATE captures SET 
      platform = ?, ad_reference = ?, ad_link = ?, owner_name = ?, owner_phone = ?, 
      contact_method = ?, ad_creation_date = ?, contact_date = ?, observations = ?, 
      follow_up_1 = ?, follow_up_2 = ?, is_duplicate = ?, is_captured = ?, do_not_disturb = ?
    WHERE id = ?
  `);

  try {
    stmt.run(
      platform,
      ad_reference || "",
      ad_link || "",
      owner_name || "",
      owner_phone || "",
      contact_method || "",
      ad_creation_date || null,
      contact_date || null,
      observations || "",
      follow_up_1 || "",
      follow_up_2 || "",
      isDuplicate ? 1 : 0,
      is_captured ? 1 : 0,
      do_not_disturb ? 1 : 0,
      id
    );
    
    const updatedCapture = db.prepare(`
      SELECT captures.*, users.username as creator_name, users.color as creator_color
      FROM captures 
      JOIN users ON captures.user_id = users.id 
      WHERE captures.id = ?
    `).get(id);

    broadcast({ type: "CAPTURE_UPDATED", capture: updatedCapture });

    res.json({ capture: updatedCapture, isDuplicate, duplicates });
  } catch (error) {
    console.error("Error updating capture:", error);
    res.status(500).json({ error: "Failed to update capture" });
  }
});

app.delete("/api/captures/:id", authenticateToken, (req: any, res) => {
  const { id } = req.params;

  const checkStmt = db.prepare("SELECT user_id FROM captures WHERE id = ?");
  const capture = checkStmt.get(id) as any;

  if (!capture) {
    return res.status(404).json({ error: "Capture not found" });
  }

  // Fetch user to check admin status
  const userStmt = db.prepare("SELECT is_admin FROM users WHERE id = ?");
  const user = userStmt.get(req.user.id) as any;

  if (capture.user_id != req.user.id && !user?.is_admin) {
    return res.status(403).json({ error: "Solo puedes eliminar tus propias captaciones o debes ser administrador" });
  }

  const stmt = db.prepare("DELETE FROM captures WHERE id = ?");
  stmt.run(id);
  
  broadcast({ type: "CAPTURE_DELETED", captureId: parseInt(id) });
  
  res.json({ success: true });
});

// --- VITE MIDDLEWARE ---
async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(path.join(__dirname, "dist")));
    app.get("*", (req, res) => {
      res.sendFile(path.join(__dirname, "dist", "index.html"));
    });
  }

  server.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
