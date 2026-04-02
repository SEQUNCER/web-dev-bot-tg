const { getAllOrders, getOrderById, updateOrderStatus, getActiveConversations, getConversationByUserId, upsertConversation, deactivateConversation } = require('../db/repository');

// Состояния для диалогов
const states = {
  REPLY_TO_CONVERSATION: 'REPLY_TO_CONVERSATION'
};

function setupConversationHandlers(bot, isAdmin) {
  // Middleware для инициализации сессии
  const withSession = async (ctx, next) => {
    if (!ctx.session) ctx.session = {};
    return next();
  };

  // Просмотр заявок
  bot.action('admin_orders', isAdmin(), withSession, async (ctx) => {
    const orders = getAllOrders();

    if (orders.length === 0) {
      // Пробуем editMessageText, если не получится - отправляем новое сообщение
      try {
        await ctx.editMessageText('📋 *Заявки*\n\nПока нет заявок.', {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [{ text: '◀️ Назад', callback_data: 'back_to_admin' }]
            ]
          }
        });
      } catch (e) {
        await ctx.reply('📋 *Заявки*\n\nПока нет заявок.', {
          parse_mode: 'Markdown',
          reply_markup: {
            inline_keyboard: [
              [{ text: '◀️ Назад', callback_data: 'back_to_admin' }]
            ]
          }
        });
      }
      await ctx.answerCbQuery();
      return;
    }

    // Показываем последние 10 заявок
    const recentOrders = orders.slice(0, 10);

    let message = '📋 *Заявки (последние 10)*\n\n';

    for (const order of recentOrders) {
      const statusEmoji = {
        'new': '🆕',
        'in_progress': '⏳',
        'completed': '✅',
        'cancelled': '❌'
      }[order.status] || '📄';

      message += `${statusEmoji} *#${order.id}* — ${order.service_name}\n`;
      message += `👤 ${order.first_name} ${order.last_name || ''}\n`;
      message += `📞 ${order.phone || 'Не указан'}\n`;
      message += `💰 ${order.service_price}₽\n`;
      message += `📝 ${order.comment || 'Без комментария'}\n`;
      message += `🕒 ${new Date(order.created_at).toLocaleString('ru-RU')}\n\n`;
    }

    const keyboard = recentOrders.map(order => [
      { text: `📄 #${order.id}`, callback_data: `admin_order_${order.id}` }
    ]);
    keyboard.push([{ text: '◀️ Назад', callback_data: 'back_to_admin' }]);

    try {
      await ctx.editMessageText(message, {
        parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: keyboard }
      });
    } catch (e) {
      await ctx.reply(message, {
        parse_mode: 'Markdown',
        reply_markup: { inline_keyboard: keyboard }
      });
    }
    await ctx.answerCbQuery();
  });

  // Просмотр конкретной заявки
  bot.action(/^admin_order_(\d+)$/, isAdmin(), withSession, async (ctx) => {
    const orderId = parseInt(ctx.match[1]);
    const order = getOrderById(orderId);

    if (!order) {
      return ctx.answerCbQuery('❌ Заявка не найдена');
    }

    let message = `📋 *Заявка #${order.id}*\n\n`;
    message += `📦 Услуга: ${order.service_name}\n`;
    message += `💰 Цена: ${order.service_price}₽\n\n`;
    message += `👤 Клиент: ${order.first_name} ${order.last_name || ''}\n`;
    message += `🆔 ID: ${order.user_id}\n`;
    message += `📞 Телефон: ${order.phone || 'Не указан'}\n`;
    message += `✈️ Username: @${order.username || 'Нет'}\n\n`;
    message += `📝 Комментарий: ${order.comment || 'Нет'}\n\n`;
    message += `🕒 Создана: ${new Date(order.created_at).toLocaleString('ru-RU')}\n`;

    const statusText = {
      'new': '🆕 Новая',
      'in_progress': '⏳ В работе',
      'completed': '✅ Завершена',
      'cancelled': '❌ Отменена'
    }[order.status];
    message += `Статус: ${statusText}`;

    const keyboard = [
      [
        { text: '💬 Начать диалог', callback_data: `admin_chat_start_${order.user_id}` }
      ],
      [
        { text: '⏳ В работу', callback_data: `admin_order_status_${orderId}_in_progress` },
        { text: '✅ Завершить', callback_data: `admin_order_status_${orderId}_completed` }
      ],
      [
        { text: '❌ Отменить', callback_data: `admin_order_status_${orderId}_cancelled` },
        { text: '🔁 Сбросить', callback_data: `admin_order_status_${orderId}_new` }
      ],
      [{ text: '◀️ Назад к заявкам', callback_data: 'admin_orders' }]
    ];

    await ctx.editMessageText(message, {
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: keyboard }
    });
    await ctx.answerCbQuery();
  });

  // Изменение статуса заявки
  bot.action(/^admin_order_status_(\d+)_(\w+)$/, isAdmin(), withSession, async (ctx) => {
    const orderId = parseInt(ctx.match[1]);
    const status = ctx.match[2];

    updateOrderStatus(orderId, status);

    const statusText = {
      'new': '🆕 Новая',
      'in_progress': '⏳ В работе',
      'completed': '✅ Завершена',
      'cancelled': '❌ Отменена'
    }[status];

    await ctx.answerCbQuery(`✅ Статус: ${statusText}`);

    // Обновляем сообщение
    const order = getOrderById(orderId);
    if (!order) {
      await ctx.editMessageText('❌ Заявка не найдена', {
        reply_markup: {
          inline_keyboard: [
            [{ text: '◀️ Назад к заявкам', callback_data: 'admin_orders' }]
          ]
        }
      });
      return;
    }
    
    let message = `📋 *Заявка #${order.id}*\n\n`;
    message += `📦 Услуга: ${order.service_name}\n`;
    message += `👤 Клиент: ${order.first_name} ${order.last_name || ''}\n`;
    message += `📞 Телефон: ${order.phone || 'Не указан'}\n\n`;
    message += `📝 Комментарий: ${order.comment || 'Нет'}\n\n`;
    message += `Статус: ${statusText}`;

    const keyboard = [
      [
        { text: '💬 Начать диалог', callback_data: `admin_chat_start_${order.user_id}` }
      ],
      [
        { text: '⏳ В работу', callback_data: `admin_order_status_${orderId}_in_progress` },
        { text: '✅ Завершить', callback_data: `admin_order_status_${orderId}_completed` }
      ],
      [
        { text: '❌ Отменить', callback_data: `admin_order_status_${orderId}_cancelled` },
        { text: '🔁 Сбросить', callback_data: `admin_order_status_${orderId}_new` }
      ],
      [{ text: '◀️ Назад к заявкам', callback_data: 'admin_orders' }]
    ];

    await ctx.editMessageText(message, {
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: keyboard }
    });
  });

  // Меню диалогов с клиентами
  bot.action('admin_conversations', isAdmin(), withSession, async (ctx) => {
    const conversations = getActiveConversations();

    if (conversations.length === 0) {
      await ctx.editMessageText('💬 *Диалоги*\n\nНет активных диалогов.', {
        parse_mode: 'Markdown',
        reply_markup: {
          inline_keyboard: [
            [{ text: '◀️ Назад', callback_data: 'back_to_admin' }]
          ]
        }
      });
      return;
    }

    let message = '💬 *Активные диалоги*\n\n';
    
    for (const conv of conversations) {
      message += `👤 ${conv.first_name} ${conv.last_name || ''}\n`;
      message += `✈️ @${conv.username || 'Нет username'}\n`;
      message += `🆔 ID: ${conv.user_id}\n\n`;
    }

    const keyboard = conversations.map(conv => [
      { text: `💬 ${conv.first_name}`, callback_data: `admin_chat_start_${conv.user_id}` }
    ]);
    keyboard.push([{ text: '◀️ Назад', callback_data: 'back_to_admin' }]);

    await ctx.editMessageText(message, {
      parse_mode: 'Markdown',
      reply_markup: { inline_keyboard: keyboard }
    });
    await ctx.answerCbQuery();
  });

  // Начало диалога с клиентом
  bot.action(/^admin_chat_start_(\d+)$/, isAdmin(), withSession, async (ctx) => {
    const userId = parseInt(ctx.match[1]);
    ctx.session.chatReplyToUser = userId;
    ctx.session.adminState = states.REPLY_TO_CONVERSATION;

    const conversation = getConversationByUserId(userId);
    
    await ctx.reply(
      `💬 *Диалог с клиентом*\n\n` +
      `👤 ${conversation?.first_name || 'Клиент'} ${conversation?.last_name || ''}\n` +
      `✈️ @${conversation?.username || 'Нет username'}\n\n` +
      `Теперь ваши сообщения будут пересылаться клиенту.\n` +
      `Отправьте /endchat чтобы завершить диалог.`,
      { parse_mode: 'Markdown' }
    );
    await ctx.answerCbQuery();
  });

  // Завершение диалога
  bot.command('endchat', isAdmin(), withSession, async (ctx) => {
    const { chatReplyToUser } = ctx.session;
    
    if (chatReplyToUser) {
      ctx.session.chatReplyToUser = null;
      ctx.session.adminState = null;
      
      await ctx.reply('✅ Диалог завершён.');
    } else {
      await ctx.reply('❌ Нет активного диалога.');
    }
  });

  // Обработка сообщений (админ + клиенты)
  bot.on('message', async (ctx, next) => {
    // Инициализация сессии если нет
    if (!ctx.session) ctx.session = {};

    // Пропускаем команды (их обрабатывают другие хендлеры)
    if (ctx.message.text?.startsWith('/')) {
      return next();
    }

    // Пропускаем сервисные сообщения (контакты, локация и т.д.)
    if (ctx.message.contact || ctx.message.location || ctx.message.venue) {
      return next();
    }

    const userId = ctx.from.id;
    const isAdminUser = userId.toString() === process.env.ADMIN_ID;

    // ===========================================
    // ЛОГИКА ДЛЯ АДМИНА
    // ===========================================
    if (isAdminUser) {
      const { chatReplyToUser, adminState, newService, editingServiceId } = ctx.session;

      // Не перехватываем сообщения если админ в процессе создания/редактирования услуги
      const isServiceFlow = newService || editingServiceId ||
        ['WAITING_FOR_NAME', 'WAITING_FOR_DESCRIPTION', 'WAITING_FOR_PRICE', 'WAITING_FOR_IMAGE'].includes(adminState);

      if (isServiceFlow) {
        return next(); // Передаём дальше в admin.js
      }

      if (adminState === states.REPLY_TO_CONVERSATION && chatReplyToUser) {
        try {
          // Пересылаем сообщение клиенту
          await ctx.telegram.forwardMessage(chatReplyToUser, ctx.chat.id, ctx.message.message_id);
          await ctx.reply('✅ Отправлено клиенту.');
        } catch (error) {
          await ctx.reply('❌ Ошибка отправки. Возможно, бот заблокирован клиентом.');
          console.error('Error forwarding message:', error);
        }
        return;
      }

      return next();
    }

    // ===========================================
    // ЛОГИКА ДЛЯ КЛИЕНТОВ
    // ===========================================
    // Проверяем, есть ли у пользователя активные заявки
    const orders = getAllOrders();
    const userOrders = orders.filter(o => o.user_id === userId && o.status !== 'completed' && o.status !== 'cancelled');

    // Пересылаем сообщения админу только если есть активные заявки
    if (userOrders.length > 0) {
      try {
        // Сначала пересылаем сообщение
        const forwardedMessage = await ctx.telegram.forwardMessage(process.env.ADMIN_ID, ctx.chat.id, ctx.message.message_id);

        // Затем отправляем информацию об отправителе как reply на пересланное сообщение
        await ctx.telegram.sendMessage(process.env.ADMIN_ID,
          `📨 Сообщение от:\n` +
          `👤 ${ctx.from.first_name} ${ctx.from.last_name || ''}\n` +
          `✈️ @${ctx.from.username || 'Нет'}\n` +
          `🆔 ID: ${userId}`,
          { reply_to_message_id: forwardedMessage.message_id }
        );
      } catch (error) {
        console.error('Error forwarding to admin:', error);
      }
    }

    return next();
  });
}

module.exports = { setupConversationHandlers };
