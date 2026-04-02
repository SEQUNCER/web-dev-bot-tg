const initSqlJs = require('sql.js');
const fs = require('fs');
const path = require('path');

const DB_PATH = path.join(__dirname, '..', 'database.sqlite');

let db = null;

// Инициализация базы данных
async function initDb() {
  const SQL = await initSqlJs();

  // Загружаем существующую БД или создаём новую
  try {
    if (fs.existsSync(DB_PATH)) {
      const fileBuffer = fs.readFileSync(DB_PATH);
      db = new SQL.Database(fileBuffer);
    } else {
      db = new SQL.Database();
    }
  } catch (error) {
    console.error('Error loading database:', error);
    db = new SQL.Database();
  }

  // Создаём таблицы
  db.run(`
    -- Таблица услуг
    CREATE TABLE IF NOT EXISTS services (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      description TEXT,
      price REAL NOT NULL,
      image_url TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );

    -- Таблица заявок
    CREATE TABLE IF NOT EXISTS orders (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      username TEXT,
      first_name TEXT,
      last_name TEXT,
      phone TEXT,
      service_id INTEGER NOT NULL,
      service_name TEXT NOT NULL,
      service_price REAL NOT NULL,
      comment TEXT,
      status TEXT DEFAULT 'new',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (service_id) REFERENCES services(id)
    );

    -- Таблица диалогов (для переписки админа с клиентом)
    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL UNIQUE,
      username TEXT,
      first_name TEXT,
      last_name TEXT,
      is_active INTEGER DEFAULT 1,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP
    );
  `);

  saveDb();
  console.log('✅ База данных инициализирована');
  return db;
}

// Сохранение БД на диск
function saveDb() {
  if (!db) return;
  try {
    const data = db.export();
    const buffer = Buffer.from(data);
    fs.writeFileSync(DB_PATH, buffer);
  } catch (error) {
    console.error('Error saving database:', error);
  }
}

// Обёртка для автосохранения после каждой операции
function withAutoSave(fn) {
  return function(...args) {
    try {
      const result = fn.apply(db, args);
      saveDb();
      return result;
    } catch (error) {
      console.error('Database operation error:', error);
      throw error;
    }
  };
}

// Получить все услуги
function getAllServices() {
  const stmt = db.prepare('SELECT * FROM services ORDER BY id');
  const results = [];
  try {
    while (stmt.step()) {
      const row = stmt.getAsObject();
      results.push(row);
    }
  } finally {
    stmt.free();
  }
  return results;
}

// Получить услугу по ID
function getServiceById(id) {
  const stmt = db.prepare('SELECT * FROM services WHERE id = ?');
  let result = null;
  try {
    stmt.bind([id]);
    if (stmt.step()) {
      result = stmt.getAsObject();
    }
  } finally {
    stmt.free();
  }
  return result;
}

// Добавить услугу
function createService({ name, description, price, image_url }) {
  // Получаем максимальный ID перед вставкой
  const maxIdStmt = db.prepare('SELECT MAX(id) as max_id FROM services');
  let lastId = 0;
  if (maxIdStmt.step()) {
    const row = maxIdStmt.getAsObject();
    lastId = row.max_id || 0;
  }
  maxIdStmt.free();

  db.run(
    'INSERT INTO services (name, description, price, image_url) VALUES (?, ?, ?, ?)',
    [name, description, price, image_url]
  );
  saveDb();
  
  return { lastInsertRowid: lastId + 1 };
}

// Обновить услугу
function updateService(id, { name, description, price, image_url }) {
  // Сначала получаем текущие значения
  const existing = getServiceById(id);
  if (!existing) {
    throw new Error(`Service with id ${id} not found`);
  }
  
  // Используем новые значения или оставляем старые
  const finalName = name !== undefined ? name : existing.name;
  const finalDescription = description !== undefined ? description : existing.description;
  const finalPrice = price !== undefined ? price : existing.price;
  const finalImageUrl = image_url !== undefined ? image_url : existing.image_url;
  
  db.run(
    `UPDATE services
     SET name = ?, description = ?, price = ?, image_url = ?, updated_at = CURRENT_TIMESTAMP
     WHERE id = ?`,
    [finalName, finalDescription, finalPrice, finalImageUrl, id]
  );
  saveDb();
}

// Удалить услугу
function deleteService(id) {
  db.run('DELETE FROM services WHERE id = ?', [id]);
  saveDb();
}

// Получить все заявки
function getAllOrders() {
  const stmt = db.prepare('SELECT * FROM orders ORDER BY created_at DESC');
  const results = [];
  try {
    while (stmt.step()) {
      const row = stmt.getAsObject();
      results.push(row);
    }
  } finally {
    stmt.free();
  }
  return results;
}

// Получить заявку по ID
function getOrderById(id) {
  const stmt = db.prepare('SELECT * FROM orders WHERE id = ?');
  let result = null;
  try {
    stmt.bind([id]);
    if (stmt.step()) {
      result = stmt.getAsObject();
    }
  } finally {
    stmt.free();
  }
  return result;
}

// Создать заявку
function createOrder({ user_id, username, first_name, last_name, phone, service_id, service_name, service_price, comment }) {
  // Обрабатываем undefined значения
  const safeUsername = username || null;
  const safeFirstName = first_name || null;
  const safeLastName = last_name || null;
  const safePhone = phone || null;
  const safeComment = comment || null;

  // Получаем максимальный ID перед вставкой
  const maxIdStmt = db.prepare('SELECT MAX(id) as max_id FROM orders');
  let lastId = 0;
  if (maxIdStmt.step()) {
    const row = maxIdStmt.getAsObject();
    lastId = row.max_id || 0;
  }
  maxIdStmt.free();

  db.run(
    `INSERT INTO orders (user_id, username, first_name, last_name, phone, service_id, service_name, service_price, comment)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [user_id, safeUsername, safeFirstName, safeLastName, safePhone, service_id, service_name, service_price, safeComment]
  );
  saveDb();
  
  // Новый ID = последний максимальный + 1
  return { lastInsertRowid: lastId + 1 };
}

// Обновить статус заявки
function updateOrderStatus(id, status) {
  db.run('UPDATE orders SET status = ? WHERE id = ?', [status, id]);
  saveDb();
}

// Получить пользователя для диалога
function getConversationByUserId(user_id) {
  const stmt = db.prepare('SELECT * FROM conversations WHERE user_id = ?');
  let result = null;
  try {
    stmt.bind([user_id]);
    if (stmt.step()) {
      result = stmt.getAsObject();
    }
  } finally {
    stmt.free();
  }
  return result;
}

// Создать или обновить диалог
function upsertConversation({ user_id, username, first_name, last_name }) {
  const existing = getConversationByUserId(user_id);
  // Обрабатываем undefined значения
  const safeUsername = username || null;
  const safeFirstName = first_name || null;
  const safeLastName = last_name || null;
  
  if (existing) {
    db.run(
      `UPDATE conversations
       SET username = ?, first_name = ?, last_name = ?, updated_at = CURRENT_TIMESTAMP, is_active = 1
       WHERE user_id = ?`,
      [safeUsername, safeFirstName, safeLastName, user_id]
    );
  } else {
    db.run(
      `INSERT INTO conversations (user_id, username, first_name, last_name)
       VALUES (?, ?, ?, ?)`,
      [user_id, safeUsername, safeFirstName, safeLastName]
    );
  }
  saveDb();
}

// Деактивировать диалог
function deactivateConversation(user_id) {
  db.run(
    `UPDATE conversations SET is_active = 0, updated_at = CURRENT_TIMESTAMP WHERE user_id = ?`,
    [user_id]
  );
  saveDb();
}

// Получить все активные диалоги
function getActiveConversations() {
  const stmt = db.prepare('SELECT * FROM conversations WHERE is_active = 1');
  const results = [];
  try {
    while (stmt.step()) {
      const row = stmt.getAsObject();
      results.push(row);
    }
  } finally {
    stmt.free();
  }
  return results;
}

module.exports = {
  initDb,
  getAllServices,
  getServiceById,
  createService,
  updateService,
  deleteService,
  getAllOrders,
  getOrderById,
  createOrder,
  updateOrderStatus,
  getConversationByUserId,
  upsertConversation,
  deactivateConversation,
  getActiveConversations
};
