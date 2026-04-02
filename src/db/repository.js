const db = require('./index');

// Получить все услуги
function getAllServices() {
  try {
    return db.getAllServices();
  } catch (error) {
    console.error('[DB ERROR] getAllServices:', error);
    return [];
  }
}

// Получить услугу по ID
function getServiceById(id) {
  try {
    return db.getServiceById(id);
  } catch (error) {
    console.error('[DB ERROR] getServiceById:', error);
    return null;
  }
}

// Добавить услугу
function createService(data) {
  try {
    return db.createService(data);
  } catch (error) {
    console.error('[DB ERROR] createService:', error);
    throw error;
  }
}

// Обновить услугу
function updateService(id, data) {
  try {
    return db.updateService(id, data);
  } catch (error) {
    console.error('[DB ERROR] updateService:', error);
    throw error;
  }
}

// Удалить услугу
function deleteService(id) {
  try {
    return db.deleteService(id);
  } catch (error) {
    console.error('[DB ERROR] deleteService:', error);
    throw error;
  }
}

// Получить все заявки
function getAllOrders() {
  try {
    return db.getAllOrders();
  } catch (error) {
    console.error('[DB ERROR] getAllOrders:', error);
    return [];
  }
}

// Получить заявку по ID
function getOrderById(id) {
  try {
    return db.getOrderById(id);
  } catch (error) {
    console.error('[DB ERROR] getOrderById:', error);
    return null;
  }
}

// Создать заявку
function createOrder(data) {
  try {
    return db.createOrder(data);
  } catch (error) {
    console.error('[DB ERROR] createOrder:', error);
    throw error;
  }
}

// Обновить статус заявки
function updateOrderStatus(id, status) {
  try {
    return db.updateOrderStatus(id, status);
  } catch (error) {
    console.error('[DB ERROR] updateOrderStatus:', error);
    throw error;
  }
}

// Получить пользователя для диалога
function getConversationByUserId(user_id) {
  try {
    return db.getConversationByUserId(user_id);
  } catch (error) {
    console.error('[DB ERROR] getConversationByUserId:', error);
    return null;
  }
}

// Создать или обновить диалог
function upsertConversation(data) {
  try {
    return db.upsertConversation(data);
  } catch (error) {
    console.error('[DB ERROR] upsertConversation:', error);
    throw error;
  }
}

// Деактивировать диалог
function deactivateConversation(user_id) {
  try {
    return db.deactivateConversation(user_id);
  } catch (error) {
    console.error('[DB ERROR] deactivateConversation:', error);
    throw error;
  }
}

// Получить все активные диалоги
function getActiveConversations() {
  try {
    return db.getActiveConversations();
  } catch (error) {
    console.error('[DB ERROR] getActiveConversations:', error);
    return [];
  }
}

module.exports = {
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
