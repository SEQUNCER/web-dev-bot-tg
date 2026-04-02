const { getAllServices, getServiceById, createService, updateService, deleteService } = require('../db/repository');

// Состояния для создания/редактирования услуги
const states = {
  WAITING_FOR_NAME: 'WAITING_FOR_NAME',
  WAITING_FOR_DESCRIPTION: 'WAITING_FOR_DESCRIPTION',
  WAITING_FOR_PRICE: 'WAITING_FOR_PRICE',
  WAITING_FOR_IMAGE: 'WAITING_FOR_IMAGE'
};

// Функция для экранирования HTML
function escapeHtml(text) {
  if (!text) return '';
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

// Helper для сброса состояния админа
function resetAdminState(ctx) {
  if (ctx.session) {
    ctx.session.adminState = null;
    ctx.session.newService = null;
    ctx.session.editingServiceId = null;
  }
}

function setupAdminHandlers(bot, isAdmin) {
  // Middleware для инициализации сессии
  const withSession = async (ctx, next) => {
    if (!ctx.session) ctx.session = {};
    return next();
  };

  // Главное меню админа
  bot.action('admin_services', isAdmin(), withSession, async (ctx) => {
    const services = getAllServices();

    const keyboard = services.map(service => [
      { text: `✏️ ${service.name}`, callback_data: `admin_edit_${service.id}` }
    ]);
    keyboard.push([
      { text: '➕ Добавить услугу', callback_data: 'admin_add_service' },
      { text: '◀️ Назад', callback_data: 'back_to_admin' }
    ]);

    await ctx.editMessageText('📦 <b>Управление услугами</b>', {
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: keyboard }
    });
    await ctx.answerCbQuery();
  });

  // Добавление услуги - начало
  bot.action('admin_add_service', isAdmin(), withSession, async (ctx) => {
    ctx.session.adminState = states.WAITING_FOR_NAME;
    ctx.session.newService = {};

    await ctx.reply(
      '➕ <b>Добавление услуги</b>\n\n' +
      'Введите название услуги:',
      { parse_mode: 'HTML' }
    );
    await ctx.answerCbQuery();
  });

  // Редактирование услуги
  bot.action(/^admin_edit_(\d+)$/, isAdmin(), withSession, async (ctx) => {
    const serviceId = parseInt(ctx.match[1]);
    const service = getServiceById(serviceId);

    if (!service) {
      return ctx.answerCbQuery('❌ Услуга не найдена');
    }

    ctx.session.editingServiceId = serviceId;

    let message = `✏️ <b>Редактирование: ${escapeHtml(service.name)}</b>\n\n`;
    message += `📝 Описание: ${escapeHtml(service.description) || 'Нет'}\n`;
    message += `💰 Цена: ${service.price}₽\n`;
    message += `🖼️ Фото: ${service.image_url || 'Нет'}\n\n`;
    message += 'Выберите, что изменить:';

    await ctx.editMessageText(message, {
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [{ text: '✏️ Название', callback_data: 'admin_edit_name' }],
          [{ text: '📝 Описание', callback_data: 'admin_edit_description' }],
          [{ text: '💰 Цена', callback_data: 'admin_edit_price' }],
          [{ text: '🖼️ Фото', callback_data: 'admin_edit_image' }],
          [{ text: '🗑️ Удалить', callback_data: `admin_delete_${serviceId}` }],
          [{ text: '◀️ Назад', callback_data: 'admin_services' }]
        ]
      }
    });
    await ctx.answerCbQuery();
  });

  // Редактирование названия
  bot.action('admin_edit_name', isAdmin(), withSession, async (ctx) => {
    ctx.session.adminState = states.WAITING_FOR_NAME;
    await ctx.reply('✏️ Введите новое название:');
    await ctx.answerCbQuery();
  });

  // Редактирование описания
  bot.action('admin_edit_description', isAdmin(), withSession, async (ctx) => {
    ctx.session.adminState = states.WAITING_FOR_DESCRIPTION;
    await ctx.reply('📝 Введите новое описание:');
    await ctx.answerCbQuery();
  });

  // Редактирование цены
  bot.action('admin_edit_price', isAdmin(), withSession, async (ctx) => {
    ctx.session.adminState = states.WAITING_FOR_PRICE;
    await ctx.reply('💰 Введите новую цену (число):');
    await ctx.answerCbQuery();
  });

  // Редактирование фото
  bot.action('admin_edit_image', isAdmin(), withSession, async (ctx) => {
    ctx.session.adminState = states.WAITING_FOR_IMAGE;
    await ctx.reply(
      '🖼️ Отправьте фото или ссылку на изображение.\n' +
      'Или отправьте /skip чтобы убрать фото.'
    );
    await ctx.answerCbQuery();
  });

  // Удаление услуги
  bot.action(/^admin_delete_(\d+)$/, isAdmin(), withSession, async (ctx) => {
    const serviceId = parseInt(ctx.match[1]);
    deleteService(serviceId);

    await ctx.answerCbQuery('✅ Услуга удалена');

    const services = getAllServices();
    const keyboard = services.map(service => [
      { text: `✏️ ${service.name}`, callback_data: `admin_edit_${service.id}` }
    ]);
    keyboard.push([
      { text: '➕ Добавить услугу', callback_data: 'admin_add_service' },
      { text: '◀️ Назад', callback_data: 'back_to_admin' }
    ]);

    await ctx.editMessageText('📦 <b>Управление услугами</b>', {
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: keyboard }
    });
  });

  // Обработка текстовых сообщений админа
  bot.on('text', async (ctx, next) => {
    // Проверка на админа
    if (ctx.from.id.toString() !== process.env.ADMIN_ID) return next();

    // Инициализация сессии если нет
    if (!ctx.session) ctx.session = {};

    const { adminState, newService, editingServiceId } = ctx.session;
    const text = ctx.message.text;

    // Пропуск для команд - они обрабатываются отдельно
    if (text.startsWith('/')) return next();

    switch (adminState) {
      case states.WAITING_FOR_NAME:
        if (newService) {
          newService.name = text;
          ctx.session.adminState = states.WAITING_FOR_DESCRIPTION;
          await ctx.reply('📝 Введите описание услуги:');
        } else if (editingServiceId) {
          updateService(editingServiceId, { name: text });
          resetAdminState(ctx);
          await ctx.reply('✅ Название обновлено!');
          // Возвращаем меню редактирования
          const service = getServiceById(editingServiceId);
          await showEditMenu(ctx, service);
        }
        break;

      case states.WAITING_FOR_DESCRIPTION:
        if (newService) {
          newService.description = text;
          ctx.session.adminState = states.WAITING_FOR_PRICE;
          await ctx.reply('💰 Введите цену услуги (число):');
        } else if (editingServiceId) {
          updateService(editingServiceId, { description: text });
          resetAdminState(ctx);
          await ctx.reply('✅ Описание обновлено!');
          const service = getServiceById(editingServiceId);
          await showEditMenu(ctx, service);
        }
        break;

      case states.WAITING_FOR_PRICE:
        const price = parseFloat(text);
        if (isNaN(price) || price < 0) {
          await ctx.reply('❌ Неверный формат цены. Введите число:');
          return;
        }

        if (newService) {
          newService.price = price;
          ctx.session.adminState = states.WAITING_FOR_IMAGE;
          await ctx.reply(
            '🖼️ Отправьте фото услуги или ссылку на изображение.\n' +
            'Или отправьте /skip чтобы пропустить.'
          );
        } else if (editingServiceId) {
          updateService(editingServiceId, { price });
          resetAdminState(ctx);
          await ctx.reply('✅ Цена обновлена!');
          const service = getServiceById(editingServiceId);
          await showEditMenu(ctx, service);
        }
        break;

      case states.WAITING_FOR_IMAGE:
        // Обработка в message handler для фото
        // Если админ отправил текст вместо фото - считаем это URL
        if (newService || editingServiceId) {
          const imageUrl = text.startsWith('http') ? text : null;
          
          if (newService) {
            newService.image_url = imageUrl;
            createService(newService);
            resetAdminState(ctx);
            await ctx.reply('✅ Услуга добавлена!');
          } else if (editingServiceId) {
            updateService(editingServiceId, { image_url: imageUrl });
            resetAdminState(ctx);
            await ctx.reply('✅ Фото обновлено!');
            const service = getServiceById(editingServiceId);
            await showEditMenu(ctx, service);
          }
        }
        break;
        
      default:
        // Если нет активного состояния, передаём дальше
        return next();
    }

    return;
  });

  // Обработка фото от админа
  bot.on('photo', async (ctx, next) => {
    // Проверка на админа
    if (ctx.from.id.toString() !== process.env.ADMIN_ID) return next();

    // Инициализация сессии если нет
    if (!ctx.session) ctx.session = {};

    const { adminState, newService, editingServiceId } = ctx.session;

    if (adminState === states.WAITING_FOR_IMAGE) {
      // Получаем фото в наилучшем качестве (последнее в массиве)
      const photo = ctx.message.photo[ctx.message.photo.length - 1];
      
      // Получаем file_id для последующей загрузки
      // Для отображения в Telegram используем file_id
      const imageUrl = photo.file_id;

      if (newService) {
        newService.image_url = imageUrl;
        // Создаём услугу
        createService(newService);
        resetAdminState(ctx);
        await ctx.reply('✅ Услуга добавлена!');
      } else if (editingServiceId) {
        updateService(editingServiceId, { image_url: imageUrl });
        resetAdminState(ctx);
        await ctx.reply('✅ Фото обновлено!');
        const service = getServiceById(editingServiceId);
        await showEditMenu(ctx, service);
      }
    }

    return next();
  });

  // Пропуск фото
  bot.command('skip', async (ctx, next) => {
    // Проверка на админа
    if (ctx.from.id.toString() !== process.env.ADMIN_ID) return next();

    // Инициализация сессии если нет
    if (!ctx.session) ctx.session = {};

    const { adminState, newService, editingServiceId } = ctx.session;

    if (adminState === states.WAITING_FOR_IMAGE) {
      if (newService) {
        newService.image_url = null;
        createService(newService);
        resetAdminState(ctx);
        await ctx.reply('✅ Услуга добавлена!');
      } else if (editingServiceId) {
        updateService(editingServiceId, { image_url: null });
        resetAdminState(ctx);
        await ctx.reply('✅ Фото удалено!');
        const service = getServiceById(editingServiceId);
        await showEditMenu(ctx, service);
      }
    } else {
      // Если команда вызвана вне контекста
      await ctx.reply('❌ Нет активного процесса добавления/редактирования.');
    }

    return;
  });

  // Возврат к админ меню
  bot.action('back_to_admin', isAdmin(), withSession, async (ctx) => {
    resetAdminState(ctx);

    await ctx.editMessageText(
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
    await ctx.answerCbQuery();
  });

  // Хендлер заявок
  bot.action('admin_orders', isAdmin(), withSession, async (ctx) => {
    await ctx.answerCbQuery();
    // Будет реализовано в conversation.js
  });

  // Хендлер диалогов
  bot.action('admin_conversations', isAdmin(), withSession, async (ctx) => {
    await ctx.answerCbQuery();
    // Будет реализовано в conversation.js
  });
}

// Показать меню редактирования
async function showEditMenu(ctx, service) {
  let message = `✏️ <b>Редактирование: ${escapeHtml(service.name)}</b>\n\n`;
  message += `📝 Описание: ${escapeHtml(service.description) || 'Нет'}\n`;
  message += `💰 Цена: ${service.price}₽\n`;
  message += `🖼️ Фото: ${service.image_url || 'Нет'}\n\n`;
  message += 'Выберите, что изменить:';

  await ctx.reply(message, {
    parse_mode: 'HTML',
    reply_markup: {
      inline_keyboard: [
        [{ text: '✏️ Название', callback_data: 'admin_edit_name' }],
        [{ text: '📝 Описание', callback_data: 'admin_edit_description' }],
        [{ text: '💰 Цена', callback_data: 'admin_edit_price' }],
        [{ text: '🖼️ Фото', callback_data: 'admin_edit_image' }],
        [{ text: '🗑️ Удалить', callback_data: `admin_delete_${service.id}` }],
        [{ text: '📦 К списку услуг', callback_data: 'admin_services' }]
      ]
    }
  });
}

module.exports = { setupAdminHandlers };
