require('dotenv').config();
const { Telegraf, session } = require('telegraf');
const { initDb, upsertConversation, getAllServices } = require('./db');

// Импорты хендлеров
const { setupClientHandlers } = require('./handlers/client');
const { setupAdminHandlers } = require('./handlers/admin');
const { setupConversationHandlers } = require('./handlers/conversation');

const bot = new Telegraf(process.env.BOT_TOKEN);

// Middleware для сессии
bot.use(session());

// Middleware для защиты от undefined сессии
bot.use((ctx, next) => {
  if (!ctx.session) {
    ctx.session = {};
  }
  return next();
});

// Middleware для логирования
bot.use(async (ctx, next) => {
  try {
    await next();
  } catch (error) {
    console.error('[MIDDLEWARE ERROR]', error);
    throw error;
  }
});

// Проверка на админа
function isAdmin() {
  return (ctx, next) => {
    if (ctx.from.id.toString() === process.env.ADMIN_ID) {
      return next();
    }
    return ctx.answerCbQuery('Доступ запрещён');
  };
}

// Настраиваем хендлеры
// Сначала admin.js (специфичные хендлеры)
setupAdminHandlers(bot, isAdmin);
// Потом client.js (специфичные хендлеры)
setupClientHandlers(bot);
// Потом conversation.js (общие хендлеры message)
setupConversationHandlers(bot, isAdmin);

// Глобальные хендлеры (регистрируем ПОСЛЕ всех остальных)
bot.start(async (ctx) => {
  try {
    console.log('[BOT.START] Вызов от', ctx.from.id, ctx.from.first_name);

    const userId = ctx.from.id;

    // Сохраняем пользователя в базу для диалогов
    console.log('[BOT.START] Сохранение пользователя в БД...');
    await upsertConversation({
      user_id: userId,
      username: ctx.from.username,
      first_name: ctx.from.first_name,
      last_name: ctx.from.last_name
    });
    console.log('[BOT.START] Пользователь сохранён');

    if (ctx.from.id.toString() === process.env.ADMIN_ID) {
      console.log('[BOT.START] Это админ');
      // Админ видит админ-панель
      await ctx.reply(
        '👋 Здравствуйте! Вы администратор.',
        {
          reply_markup: {
            inline_keyboard: [
              [{ text: '📦 Управление услугами', callback_data: 'admin_services' }],
              [{ text: '📋 Заявки', callback_data: 'admin_orders' }],
              [{ text: '💬 Диалоги с клиентами', callback_data: 'admin_conversations' }]
            ]
          }
        }
      );
      console.log('[BOT.START] Ответ админу отправлен');
      return;
    }

    console.log('[BOT.START] Это клиент');
    // Клиент видит меню услуг
    const services = getAllServices();
    console.log('[BOT.START] Услуги:', services.length);

    if (services.length === 0) {
      await ctx.reply('👋 Добро пожаловать! Скоро здесь появятся услуги.');
      console.log('[BOT.START] Нет услуг, отправлено сообщение');
      return;
    }

    const keyboard = services.map(service => [
      { text: `${service.name} — ${service.price}₽`, callback_data: `service_${service.id}` }
    ]);
    keyboard.push([{ text: '📞 Контакты', callback_data: 'contacts' }]);

    await ctx.reply(
      '👋 Добро пожаловать! Выберите услугу:',
      {
        reply_markup: { inline_keyboard: keyboard }
      }
    );
    console.log('[BOT.START] Меню услуг отправлено');
  } catch (error) {
    console.error('[BOT.START ERROR]', error);
    await ctx.reply('❌ Произошла ошибка. Попробуйте позже.');
  }
});

// Хендлер команды /help
bot.help((ctx) => ctx.reply('📞 Для связи с поддержкой выберите услугу и оформите заявку.'));

// Обработка ошибок Telegraf
bot.catch((err, ctx) => {
  console.error('Telegraf Error:', err);
  const errorMsg = err?.message || err?.description || 'Неизвестная ошибка';
  // Не пытаемся ответить если контекст уже не доступен
  try {
    ctx.reply?.(`❌ Ошибка: ${errorMsg}`);
  } catch (e) {
    console.error('Could not send error reply:', e);
  }
});

// Глобальная обработка ошибок
process.on('uncaughtException', (err) => {
  console.error('Uncaught Exception:', err);
});

process.on('unhandledRejection', (reason, promise) => {
  console.error('Unhandled Rejection at:', promise, 'reason:', reason);
});

// Запуск бота
async function startBot() {
  try {
    // Инициализируем базу данных
    await initDb();
    
    // Запускаем бота
    await bot.launch();
    console.log('✅ Бот запущен!');
    console.log(`Admin ID: ${process.env.ADMIN_ID}`);
    
    // Graceful shutdown
    process.once('SIGINT', () => bot.stop('SIGINT'));
    process.once('SIGTERM', () => bot.stop('SIGTERM'));
  } catch (error) {
    console.error('Failed to start bot:', error);
    process.exit(1);
  }
}

startBot();
