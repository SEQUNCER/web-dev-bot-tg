const { Markup } = require('telegraf');
const { getServiceById, createOrder, getAllServices } = require('../db/repository');

// Состояния для FSM
const states = {
  WAITING_FOR_PHONE: 'WAITING_FOR_PHONE',
  WAITING_FOR_COMMENT: 'WAITING_FOR_COMMENT'
};

function setupClientHandlers(bot) {
  // Функция для экранирования HTML
  function escapeHtml(text) {
    if (!text) return '';
    return String(text)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  // Выбор услуги
  bot.action(/^service_(\d+)$/, async (ctx) => {
    const serviceId = parseInt(ctx.match[1]);
    const service = getServiceById(serviceId);

    if (!service) {
      return ctx.answerCbQuery('❌ Услуга не найдена');
    }

    // Сохраняем текущую услугу в сессии
    ctx.session.currentService = service;
    ctx.session.orderState = states.WAITING_FOR_PHONE;

    let message = `📦 <b>${escapeHtml(service.name)}</b>\n\n`;
    message += `📝 Описание: ${escapeHtml(service.description) || 'Нет описания'}\n`;
    message += `💰 Цена: ${service.price}₽\n\n`;
    message += '📞 Для оформления заявки нажмите кнопку ниже';

    // Используем reply_keyboard для запроса контакта (request_contact работает только с reply_keyboard)
    await ctx.editMessageText(message, {
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [{ text: '◀️ Назад', callback_data: 'back_to_menu' }]
        ]
      }
    });

    // Отправляем отдельное сообщение с кнопкой запроса контакта
    await ctx.reply('📞 Нажмите кнопку ниже, чтобы отправить ваш номер телефона:', {
      reply_markup: {
        keyboard: [
          [{ text: '📱 Отправить телефон', request_contact: true }]
        ],
        resize_keyboard: true,
        one_time_keyboard: true
      }
    });

    await ctx.answerCbQuery();
  });

  // Кнопка назад к меню
  bot.action('back_to_menu', async (ctx) => {
    ctx.session.currentService = null;
    ctx.session.orderState = null;

    const services = getAllServices();
    const keyboard = services.map(service => [
      { text: `${service.name} — ${service.price}₽`, callback_data: `service_${service.id}` }
    ]);
    keyboard.push([{ text: '📞 Контакты', callback_data: 'contacts' }]);

    await ctx.editMessageText('👋 Выберите услугу:', {
      reply_markup: { inline_keyboard: keyboard }
    });
    await ctx.answerCbQuery();
  });

  // Получение контакта
  bot.on('contact', async (ctx, next) => {
    const { orderState, currentService } = ctx.session;

    if (orderState === states.WAITING_FOR_PHONE && currentService) {
      const contact = ctx.message.contact;
      ctx.session.orderData = {
        phone: contact.phone_number
      };
      ctx.session.orderState = states.WAITING_FOR_COMMENT;

      // Удаляем клавиатуру
      await ctx.reply('✅ Телефон получен!\n\n' +
        '📝 Напишите комментарий к заказу (или отправьте /skip, чтобы пропустить)', {
        reply_markup: { remove_keyboard: true }
      });
      return;
    }

    // Если контакт получен вне контекста заказа
    await ctx.reply('❌ Пожалуйста, выберите услугу сначала.');
    return next();
  });

  // Пропуск комментария
  bot.command('skip', async (ctx, next) => {
    const { orderState, currentService, orderData } = ctx.session;

    if (orderState === states.WAITING_FOR_COMMENT && currentService && orderData) {
      ctx.session.orderData.comment = '';
      await finalizeOrder(ctx);
      return;
    }

    await ctx.reply('❌ Нет активного заказа.');
    return next();
  });

  // Обработка текстового комментария
  bot.on('text', async (ctx, next) => {
    const { orderState, currentService, orderData } = ctx.session;

    if (orderState === states.WAITING_FOR_COMMENT && currentService && orderData) {
      ctx.session.orderData.comment = ctx.message.text;
      await finalizeOrder(ctx);
      return;
    }

    return next();
  });

  // Контакты
  bot.action('contacts', async (ctx) => {
    const cardNumber = process.env.CARD_NUMBER || 'Не указаны';
    const cardHolder = process.env.CARD_HOLDER_NAME || '';
    const cardBank = process.env.CARD_BANK || '';

    let message = '📞 <b>Контакты и реквизиты</b>\n\n';
    message += '💳 <b>Реквизиты для оплаты:</b>\n';
    message += `Карта: <code>${escapeHtml(cardNumber)}</code>\n`;
    if (cardHolder) message += `Получатель: ${escapeHtml(cardHolder)}\n`;
    if (cardBank) message += `Банк: ${escapeHtml(cardBank)}\n\n`;
    message += '💡 После оплаты оформите заявку через меню услуг.';

    await ctx.editMessageText(message, {
      parse_mode: 'HTML',
      reply_markup: {
        inline_keyboard: [
          [{ text: '◀️ Назад к услугам', callback_data: 'back_to_menu' }]
        ]
      }
    });
    await ctx.answerCbQuery();
  });

  // Финализация заказа
  async function finalizeOrder(ctx) {
    const { currentService, orderData } = ctx.session;
    const user = ctx.from;

    try {
      const order = createOrder({
        user_id: user.id,
        username: user.username,
        first_name: user.first_name,
        last_name: user.last_name,
        phone: orderData.phone,
        service_id: currentService.id,
        service_name: currentService.name,
        service_price: currentService.price,
        comment: orderData.comment || ''
      });

      // Проверяем, что заявка создалась
      if (!order || !order.lastInsertRowid) {
        throw new Error('Не удалось получить ID заявки');
      }

      // Очищаем сессию
      ctx.session.currentService = null;
      ctx.session.orderState = null;
      ctx.session.orderData = null;

      // Отправляем подтверждение клиенту
      await ctx.reply(
        '✅ <b>Заявка оформлена!</b>\n\n' +
        `📦 Услуга: ${escapeHtml(currentService.name)}\n` +
        `💰 Стоимость: ${currentService.price}₽\n` +
        `📞 Телефон: ${escapeHtml(orderData.phone)}\n` +
        `📝 Комментарий: ${escapeHtml(orderData.comment) || 'Нет'}\n\n` +
        '🕒 Менеджер свяжется с вами в ближайшее время.',
        { parse_mode: 'HTML' }
      );

      // ОТПРАВЛЯЕМ УВЕДОМЛЕНИЕ АДМИНУ
      const adminId = process.env.ADMIN_ID;
      if (adminId) {
        try {
          const adminMessage = `🔔 <b>Новая заявка #${order.lastInsertRowid}!</b>\n\n` +
            `📦 Услуга: ${escapeHtml(currentService.name)}\n` +
            `💰 Стоимость: ${currentService.price}₽\n\n` +
            `👤 Клиент: ${escapeHtml(user.first_name)} ${escapeHtml(user.last_name) || ''}\n` +
            `🆔 ID: ${user.id}\n` +
            `✈️ @${escapeHtml(user.username) || 'нет'}\n` +
            `📞 Телефон: <code>${escapeHtml(orderData.phone)}</code>\n\n` +
            `📝 Комментарий: ${escapeHtml(orderData.comment) || 'Нет'}\n\n` +
            `🕒 ${new Date().toLocaleString('ru-RU')}`;

          await ctx.telegram.sendMessage(adminId, adminMessage, {
            parse_mode: 'HTML',
            reply_markup: {
              inline_keyboard: [
                [
                  { text: '📋 Открыть заявку', callback_data: `admin_order_${order.lastInsertRowid}` }
                ],
                [
                  { text: '⏳ В работу', callback_data: `admin_order_status_${order.lastInsertRowid}_in_progress` },
                  { text: '✅ Завершить', callback_data: `admin_order_status_${order.lastInsertRowid}_completed` }
                ],
                [
                  { text: '❌ Отменить', callback_data: `admin_order_status_${order.lastInsertRowid}_cancelled` }
                ]
              ]
            }
          });
          console.log(`[NOTIFY] Уведомление админу отправлено (заявка #${order.lastInsertRowid})`);
        } catch (adminError) {
          console.error('[NOTIFY ERROR] Не удалось отправить уведомление админу:', adminError.message);
        }
      }

      // Возвращаем меню
      const services = getAllServices();
      const keyboard = services.map(service => [
        { text: `${service.name} — ${service.price}₽`, callback_data: `service_${service.id}` }
      ]);

      await ctx.reply('📋 Главное меню:', {
        reply_markup: { inline_keyboard: keyboard }
      });

    } catch (error) {
      console.error('Error creating order:', error);
      await ctx.reply('❌ Ошибка при создании заявки. Попробуйте позже.');
    }
  }
}

module.exports = { setupClientHandlers };
