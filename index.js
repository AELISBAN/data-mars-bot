// ===============================
// DATA MARS BOT - VERSION 2.0
// Stack: Node.js + Telegraf + SQLite
// ===============================

require('dotenv').config();
const { Telegraf, Markup } = require('telegraf');
const Database = require('better-sqlite3');
const path = require('path');

// ===== VALIDACIÓN =====
if (!process.env.BOT_TOKEN) throw new Error('❌ BOT_TOKEN no definido en .env');
if (!process.env.API_TOKEN) throw new Error('❌ API_TOKEN no definido en .env');
if (!process.env.ADMIN_ID)  throw new Error('❌ ADMIN_ID no definido en .env');

const bot       = new Telegraf(process.env.BOT_TOKEN);
const API_TOKEN = process.env.API_TOKEN;
const ADMIN_ID  = parseInt(process.env.ADMIN_ID);
const BOT_TAG   = '[#DATA_MARS_BOT]';

// ===== BASE DE DATOS =====
const db = new Database('databot.db');

db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    user_id       INTEGER PRIMARY KEY,
    username      TEXT,
    first_name    TEXT,
    estado        TEXT    DEFAULT 'ACTIVO',
    rol           TEXT    DEFAULT 'PENDIENTE',
    plan          TEXT    DEFAULT 'FREE',
    creditos      INTEGER DEFAULT 0,
    consultas     INTEGER DEFAULT 0,
    consultas_hoy INTEGER DEFAULT 0,
    fecha_hoy     TEXT    DEFAULT '',
    anti_spam     INTEGER DEFAULT 60,
    ultimo_cmd    INTEGER DEFAULT 0,
    dias_vip      INTEGER DEFAULT 0,
    fecha_reg     TEXT    DEFAULT (datetime('now','localtime')),
    fecha_exp     TEXT    DEFAULT (datetime('now','localtime'))
  );

  CREATE TABLE IF NOT EXISTS historial (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id    INTEGER,
    comando    TEXT,
    resultado  TEXT,
    fecha      TEXT DEFAULT (datetime('now','localtime'))
  );
`);

// ===== HELPERS DB =====
function getUser(user_id) {
  return db.prepare('SELECT * FROM users WHERE user_id = ?').get(user_id);
}

function registerUser(ctx) {
  const { id, username, first_name } = ctx.from;
  const exists = getUser(id);
  if (!exists) {
    db.prepare(`
      INSERT INTO users (user_id, username, first_name)
      VALUES (?, ?, ?)
    `).run(id, username || 'None', first_name || 'Usuario');
  }
  return getUser(id);
}

function addCredits(user_id, amount) {
  db.prepare('UPDATE users SET creditos = creditos + ? WHERE user_id = ?').run(amount, user_id);
}

function useCredit(user_id, amount) {
  const u = getUser(user_id);
  if (!u || u.creditos < amount) return false;
  db.prepare('UPDATE users SET creditos = creditos - ? WHERE user_id = ?').run(amount, user_id);
  return true;
}

function addConsulta(user_id, comando, resultado) {
  const hoy = new Date().toLocaleDateString('es-PE');
  const u   = getUser(user_id);
  const mismodia = u.fecha_hoy === hoy;
  db.prepare(`
    UPDATE users SET
      consultas     = consultas + 1,
      consultas_hoy = CASE WHEN ? THEN consultas_hoy + 1 ELSE 1 END,
      fecha_hoy     = ?
    WHERE user_id = ?
  `).run(mismodia ? 1 : 0, hoy, user_id);
  db.prepare('INSERT INTO historial (user_id, comando, resultado) VALUES (?,?,?)').run(user_id, comando, resultado);
}

// ===== ANTI-SPAM =====
function checkSpam(user_id) {
  const u = getUser(user_id);
  if (!u) return false;
  const ahora   = Date.now();
  const espera  = u.anti_spam * 1000;
  const pasado  = ahora - u.ultimo_cmd;
  if (pasado < espera) return Math.ceil((espera - pasado) / 1000);
  db.prepare('UPDATE users SET ultimo_cmd = ? WHERE user_id = ?').run(ahora, user_id);
  return false;
}

// ===== NOMBRE DISPLAY =====
function displayName(ctx) {
  return ctx.from.first_name || ctx.from.username || 'Usuario';
}

// ===== IMÁGENES BANNER =====
const BANNER_MENU    = 'https://i.imgur.com/your-menu-banner.jpg';    // reemplaza con tu imagen
const BANNER_PERFIL  = 'https://i.imgur.com/your-perfil-banner.jpg';  // reemplaza con tu imagen
const BANNER_CMDS    = 'https://i.imgur.com/your-cmds-banner.jpg';    // reemplaza con tu imagen

// ====================================================
// COMANDO /start
// ====================================================
bot.start(async (ctx) => {
  registerUser(ctx);
  await sendMainMenu(ctx, false);
});

// ====================================================
// COMANDO /register
// ====================================================
bot.command('register', async (ctx) => {
  const nombre = displayName(ctx);
  const u = getUser(ctx.from.id);
  const yaExistia = !!u;
  registerUser(ctx);

  await ctx.reply(
    `Hola, *${nombre}*\n\n` +
    `[ USUARIO ${yaExistia ? 'YA REGISTRADO' : 'REGISTRADO'} ]\n` +
    `${yaExistia ? 'Ya estás registrado en nuestro sistema.' : '¡Te has registrado exitosamente!'}\n\n` +
    `• Revisa tu perfil ➡ /me\n` +
    `• Lista de comandos ➡ /cmds\n\n` +
    `_Una vez registrado podrás acceder a todas nuestras funciones y herramientas._`,
    { parse_mode: 'Markdown' }
  );
});

// ====================================================
// COMANDO /me — PERFIL
// ====================================================
bot.command('me', async (ctx) => {
  const u = registerUser(ctx);
  const nombre = displayName(ctx);

  const texto =
    `${BOT_TAG} ➡ PERFIL DE USUARIO\n\n` +
    `PERFIL DE ➡ *${nombre}*\n\n` +
    `*INFORMACION PERSONAL*\n\n` +
    `[👤] ID ➡ \`${u.user_id}\`\n` +
    `[👤] USER ➡ @${u.username || 'None'}\n` +
    `[🔴] ESTADO ➡ ${u.estado}\n` +
    `[📅] F. REGISTRO ➡ ${u.fecha_reg}\n\n` +
    `*ESTADO DE CUENTA*\n\n` +
    `[🏅] ROL ➡ ${u.rol}\n` +
    `[📋] PLAN ➡ ${u.plan}\n` +
    `[⏱] ANTI-SPAM ➡ ${u.anti_spam}'\n` +
    `[💰] CREDITOS ➡ ${u.creditos}\n` +
    `[⏳] TIEMPO ➡ ${u.dias_vip > 0 ? u.dias_vip + ' DÍAS' : 'SIN DIAS'}\n` +
    `[📅] F. EXPIRACION ➡ ${u.fecha_exp}\n\n` +
    `*USO DEL SERVICIO*\n\n` +
    `[📊] CONSULTAS ➡ ${u.consultas}\n` +
    `[📅] CONSULTAS DE HOY ➡ ${u.consultas_hoy}\n` +
    `[🔍] HISTORIAL DE CMDS ➡ /historial\n\n` +
    `*SERVICIOS Y OPCIONES*\n\n` +
    `[🛒] Verifica tus compras ➡ /compras\n` +
    `[🎰] Gira la ruleta ➡ /girar`;

  await ctx.reply(texto, { parse_mode: 'Markdown' });
});

// ====================================================
// COMANDO /cmds — PANEL PRINCIPAL
// ====================================================
bot.command('cmds', async (ctx) => {
  registerUser(ctx);
  await sendMainMenu(ctx, false);
});

// ====================================================
// MENÚ PRINCIPAL
// ====================================================
async function sendMainMenu(ctx, editar = true) {
  const nombre = displayName(ctx);
  const texto =
    `Hola, *${nombre}*\n\n` +
    `[ PANEL DE COMANDOS ]\n\n` +
    `Bienvenido a nuestro menú principal de comandos.\n\n` +
    `Por favor, selecciona una opción según la categoría que deseas consultar o explorar.`;

  const teclado = Markup.inlineKeyboard([
    [Markup.button.callback('🪪 RENIEC',       'CAT_RENIEC'),   Markup.button.callback('📱 TELEFONIA',    'CAT_TELEFONIA')],
    [Markup.button.callback('🚨 DELITOS',      'CAT_DELITOS'),  Markup.button.callback('👮 POLICIA',      'CAT_POLICIA')],
    [Markup.button.callback('🏛️ SUNAT',        'CAT_SUNAT'),    Markup.button.callback('📋 SUNARP',       'CAT_SUNARP')],
    [Markup.button.callback('🚗 VEHICULOS',    'CAT_VEHICULOS'),Markup.button.callback('⚙️ GENERADOR',    'CAT_GENERADOR')],
    [Markup.button.callback('📄 CERTIFICADOS', 'CAT_CERTS'),    Markup.button.callback('👨‍👩‍👧 FAMILIARES', 'CAT_FAMILIARES')],
    [Markup.button.callback('💵 FINANCIERO',   'CAT_FINANCIERO'),Markup.button.callback('📧 SPAM',        'CAT_SPAM')],
    [Markup.button.callback('🔎 SEEKER',       'CAT_SEEKER'),   Markup.button.callback('🧾 BAUCHER',      'CAT_BAUCHER')],
    [Markup.button.callback('➕ EXTRAS',       'CAT_EXTRAS'),   Markup.button.callback('🎁 GRATIS',       'CAT_GRATIS')],
    [Markup.button.callback('💎 VIP',          'CAT_VIP'),      Markup.button.callback('🌍 MUNDIAL',      'CAT_MUNDIAL')],
    [Markup.button.callback('⏱ TEMPORAL',      'CAT_TEMPORAL'), Markup.button.callback('🏥 MEDICO',       'CAT_MEDICO')],
    [Markup.button.callback('📁 ACTAS',        'CAT_ACTAS')],
  ]);

  try {
    if (editar) {
      await ctx.editMessageText(texto, { parse_mode: 'Markdown', ...teclado });
    } else {
      await ctx.reply(texto, { parse_mode: 'Markdown', ...teclado });
    }
  } catch {
    await ctx.reply(texto, { parse_mode: 'Markdown', ...teclado });
  }
}

// ====================================================
// TECLADO INFERIOR ESTÁNDAR
// ====================================================
const tecladoVolver = Markup.inlineKeyboard([
  [Markup.button.callback('🏠 REGRESAR AL MENÚ', 'MAIN_MENU')],
  [Markup.button.callback('💰 Comprar Créditos',  'COMPRAR_CREDITOS')],
]);

// ====================================================
// CATEGORÍA: GRATIS
// ====================================================
bot.action('CAT_GRATIS', async (ctx) => {
  await ctx.answerCbQuery();
  const texto =
    `${BOT_TAG} ➡ PANEL DE COMANDOS\n\n` +
    `Categoría ➡ *Gratis*\n` +
    `Comandos disponibles ➡ 4\n` +
    `Pagina ➡ 1/1\n\n` +
    `1. *RENIEC BASE - Texto (Freemium)*\n` +
    `• Estado ➡ OPERATIVO ✅\n` +
    `• Comando ➡ /dni 74845656\n` +
    `• Precio ➡ _Gratis_\n` +
    `• Resultado ➡ _Nombres + Apellidos_\n\n` +
    `2. *OSIPTEL DATABASE - Texto (Freemium)*\n` +
    `• Estado ➡ OPERATIVO ✅\n` +
    `• Comando ➡ /op 999888777\n` +
    `• Precio ➡ _Gratis_\n` +
    `• Resultado ➡ _Datos via OSIPTEL DataBase_\n\n` +
    `3. *GEOLOCALIZACION ONLINE - Texto (Freemium)*\n` +
    `• Estado ➡ OPERATIVO ✅\n` +
    `• Comando ➡ /ip 8.8.8.8\n` +
    `• Precio ➡ _Gratis_\n` +
    `• Resultado ➡ _Datos via Geolocalizacion online_\n\n` +
    `4. *GENERADOR BIN - Texto (Freemium)*\n` +
    `• Estado ➡ OPERATIVO ✅\n` +
    `• Comando ➡ /bin 444333 10\n` +
    `• Precio ➡ _Gratis_\n` +
    `• Resultado ➡ _Datos via Generador BIN_`;

  await ctx.editMessageText(texto, { parse_mode: 'Markdown', ...tecladoVolver });
});

// ====================================================
// CATEGORÍA: RENIEC
// ====================================================
bot.action('CAT_RENIEC', async (ctx) => {
  await ctx.answerCbQuery();
  const texto =
    `${BOT_TAG} ➡ PANEL DE COMANDOS\n\n` +
    `Categoría ➡ *Reniec*\n` +
    `Comandos disponibles ➡ 3\n` +
    `Pagina ➡ 1/1\n\n` +
    `1. *RENIEC BASE - Gratis*\n` +
    `• Estado ➡ OPERATIVO ✅\n` +
    `• Comando ➡ /dni 74845656\n` +
    `• Precio ➡ _Gratis_\n` +
    `• Resultado ➡ _Nombres + Apellidos_\n\n` +
    `2. *RENIEC FULL - Premium*\n` +
    `• Estado ➡ OPERATIVO ✅\n` +
    `• Comando ➡ /dnif 74845656\n` +
    `• Precio ➡ _5 Créditos_\n` +
    `• Resultado ➡ _Datos completos_\n\n` +
    `3. *RENIEC POR NOMBRE*\n` +
    `• Estado ➡ OPERATIVO ✅\n` +
    `• Comando ➡ /nombre JUAN PEREZ\n` +
    `• Precio ➡ _10 Créditos_\n` +
    `• Resultado ➡ _Lista de coincidencias_`;

  await ctx.editMessageText(texto, { parse_mode: 'Markdown', ...tecladoVolver });
});

// ====================================================
// CATEGORÍAS PRÓXIMAMENTE
// ====================================================
const pronto = ['CAT_TELEFONIA','CAT_DELITOS','CAT_POLICIA','CAT_SUNAT','CAT_SUNARP',
  'CAT_VEHICULOS','CAT_GENERADOR','CAT_CERTS','CAT_FAMILIARES','CAT_FINANCIERO',
  'CAT_SPAM','CAT_SEEKER','CAT_BAUCHER','CAT_EXTRAS','CAT_VIP',
  'CAT_MUNDIAL','CAT_TEMPORAL','CAT_MEDICO','CAT_ACTAS'];

pronto.forEach(action => {
  bot.action(action, async (ctx) => {
    await ctx.answerCbQuery('🚧 Próximamente disponible', { show_alert: true });
  });
});

// ====================================================
// VOLVER AL MENÚ
// ====================================================
bot.action('MAIN_MENU', async (ctx) => {
  await ctx.answerCbQuery();
  await sendMainMenu(ctx, true);
});

// ====================================================
// COMPRAR CRÉDITOS
// ====================================================
bot.action('COMPRAR_CREDITOS', async (ctx) => {
  await ctx.answerCbQuery();
  const texto =
    `${BOT_TAG} ➡ COMPRAR CRÉDITOS\n\n` +
    `*Paquetes disponibles:*\n\n` +
    `• 5 créditos ➡ S/. 3.00\n` +
    `• 10 créditos ➡ S/. 5.00\n` +
    `• 30 créditos ➡ S/. 12.00\n` +
    `• 60 créditos ➡ S/. 20.00\n\n` +
    `*Métodos de pago:*\n` +
    `• Yape / Plin\n\n` +
    `📩 Contacta al admin para comprar:\n` +
    `➡ Envía tu comprobante y recibirás tus créditos al instante.`;

  await ctx.editMessageText(texto, {
    parse_mode: 'Markdown',
    ...Markup.inlineKeyboard([
      [Markup.button.callback('🏠 REGRESAR AL MENÚ', 'MAIN_MENU')]
    ])
  });
});

// ====================================================
// COMANDO /historial
// ====================================================
bot.command('historial', async (ctx) => {
  const u = registerUser(ctx);
  const rows = db.prepare('SELECT * FROM historial WHERE user_id = ? ORDER BY id DESC LIMIT 10').all(u.user_id);

  if (!rows.length) return ctx.reply('📭 No tienes historial de consultas aún.');

  let texto = `${BOT_TAG} ➡ HISTORIAL DE COMANDOS\n\n`;
  rows.forEach((r, i) => {
    texto += `${i + 1}. \`${r.comando}\` — ${r.fecha}\n`;
  });

  await ctx.reply(texto, { parse_mode: 'Markdown' });
});

// ====================================================
// COMANDO /compras
// ====================================================
bot.command('compras', async (ctx) => {
  const u = registerUser(ctx);
  await ctx.reply(
    `${BOT_TAG} ➡ MIS COMPRAS\n\n` +
    `[💰] Créditos actuales ➡ \`${u.creditos}\`\n` +
    `[📋] Plan ➡ ${u.plan}\n\n` +
    `_Para comprar créditos contacta al administrador._`,
    { parse_mode: 'Markdown' }
  );
});

// ====================================================
// COMANDO /girar — RULETA
// ====================================================
bot.command('girar', async (ctx) => {
  const u = registerUser(ctx);
  if (u.creditos < 1) {
    return ctx.reply('❌ Necesitas al menos 1 crédito para girar la ruleta.\nUsa /compras para obtener créditos.');
  }

  const premios = [
    { label: '💀 Sin premio',   creditos: 0  },
    { label: '🎁 +1 crédito',   creditos: 1  },
    { label: '🎁 +2 créditos',  creditos: 2  },
    { label: '💎 +5 créditos',  creditos: 5  },
    { label: '🏆 +10 créditos', creditos: 10 },
  ];
  const pesos = [50, 25, 15, 8, 2];
  let total = 0, rand = Math.random() * 100;
  let premio = premios[0];
  for (let i = 0; i < premios.length; i++) {
    total += pesos[i];
    if (rand < total) { premio = premios[i]; break; }
  }

  useCredit(u.user_id, 1);
  if (premio.creditos > 0) addCredits(u.user_id, premio.creditos);
  const uActual = getUser(u.user_id);

  await ctx.reply(
    `🎰 *RULETA DATA MARS*\n\n` +
    `Resultado ➡ ${premio.label}\n\n` +
    `[💰] Créditos actuales ➡ \`${uActual.creditos}\``,
    { parse_mode: 'Markdown' }
  );
});

// ====================================================
// COMANDO /dni — GRATIS
// ====================================================
bot.command('dni', async (ctx) => {
  const u = registerUser(ctx);
  const spam = checkSpam(u.user_id);
  if (spam) return ctx.reply(`⏱ Anti-spam activo. Espera ${spam} segundos.`);

  const args = ctx.message.text.split(' ');
  const dni  = args[1];

  if (!dni || !/^\d{8}$/.test(dni)) {
    return ctx.reply('⚠️ Uso correcto: /dni 74845656');
  }

  const msg = await ctx.reply('🔍 Consultando DNI...');

  try {
    const res  = await fetch(`https://api.apis.net.pe/v2/reniec/dni?numero=${dni}`, {
      headers: {
        Authorization: `Bearer ${API_TOKEN}`,
        Referer: 'https://apis.net.pe'
      }
    });
    const data = await res.json();

    if (!data.numeroDocumento) {
      return bot.telegram.editMessageText(ctx.chat.id, msg.message_id, null, '❌ DNI no encontrado.');
    }

    const nombre = displayName(ctx);
    const texto =
      `${BOT_TAG} ➡ CONSULTA RENIEC\n\n` +
      `Categoría ➡ *Gratis*\n` +
      `Usuario ➡ *${nombre}*\n\n` +
      `[🪪] DNI ➡ \`${data.numeroDocumento}\`\n` +
      `[👤] Ap. Paterno ➡ \`${data.apellidoPaterno}\`\n` +
      `[👤] Ap. Materno ➡ \`${data.apellidoMaterno}\`\n` +
      `[📛] Nombres ➡ \`${data.nombres}\`\n` +
      `[🔢] Cod. Verificación ➡ \`${data.codVerifica || 'N/A'}\`\n\n` +
      `_Consulta gratuita · Data Mars Bot_`;

    addConsulta(u.user_id, `/dni ${dni}`, data.nombres);
    await bot.telegram.editMessageText(ctx.chat.id, msg.message_id, null, texto, { parse_mode: 'Markdown' });

  } catch (err) {
    console.error('Error /dni:', err);
    await bot.telegram.editMessageText(ctx.chat.id, msg.message_id, null, '❌ Error al consultar la API. Intenta más tarde.');
  }
});

// ====================================================
// COMANDO /ip — GRATIS
// ====================================================
bot.command('ip', async (ctx) => {
  const u = registerUser(ctx);
  const spam = checkSpam(u.user_id);
  if (spam) return ctx.reply(`⏱ Anti-spam activo. Espera ${spam} segundos.`);

  const ip = ctx.message.text.split(' ')[1];
  if (!ip) return ctx.reply('⚠️ Uso: /ip 8.8.8.8');

  const msg = await ctx.reply('🔍 Consultando IP...');

  try {
    const res  = await fetch(`http://ip-api.com/json/${ip}?lang=es`);
    const data = await res.json();

    if (data.status !== 'success') {
      return bot.telegram.editMessageText(ctx.chat.id, msg.message_id, null, '❌ IP inválida o no encontrada.');
    }

    const texto =
      `${BOT_TAG} ➡ GEOLOCALIZACION IP\n\n` +
      `[🌐] IP ➡ \`${ip}\`\n` +
      `[🌍] País ➡ \`${data.country}\`\n` +
      `[🏙️] Ciudad ➡ \`${data.city}\`\n` +
      `[📍] Región ➡ \`${data.regionName}\`\n` +
      `[📮] ZIP ➡ \`${data.zip || 'N/A'}\`\n` +
      `[🌐] ISP ➡ \`${data.isp}\`\n` +
      `[🗺️] Lat/Lon ➡ \`${data.lat}, ${data.lon}\`\n` +
      `[⏰] Zona ➡ \`${data.timezone}\`\n\n` +
      `_Consulta gratuita · Data Mars Bot_`;

    addConsulta(u.user_id, `/ip ${ip}`, data.country);
    await bot.telegram.editMessageText(ctx.chat.id, msg.message_id, null, texto, { parse_mode: 'Markdown' });

  } catch (err) {
    await bot.telegram.editMessageText(ctx.chat.id, msg.message_id, null, '❌ Error al consultar IP.');
  }
});

// ====================================================
// COMANDO /bin — GRATIS
// ====================================================
bot.command('bin', async (ctx) => {
  const u = registerUser(ctx);
  const spam = checkSpam(u.user_id);
  if (spam) return ctx.reply(`⏱ Anti-spam activo. Espera ${spam} segundos.`);

  const args     = ctx.message.text.split(' ');
  const binBase  = args[1];
  const cantidad = parseInt(args[2]) || 10;

  if (!binBase || !/^\d{6,8}$/.test(binBase)) {
    return ctx.reply('⚠️ Uso: /bin 444333 10');
  }

  const generados = [];
  for (let i = 0; i < Math.min(cantidad, 20); i++) {
    let num = binBase;
    while (num.length < 16) num += Math.floor(Math.random() * 10);
    const mm  = String(Math.floor(Math.random() * 12) + 1).padStart(2, '0');
    const yy  = String(new Date().getFullYear() + Math.floor(Math.random() * 5)).slice(-2);
    const cvv = String(Math.floor(Math.random() * 900) + 100);
    generados.push(`\`${num}|${mm}|${yy}|${cvv}\``);
  }

  addConsulta(u.user_id, `/bin ${binBase}`, `${cantidad} generados`);
  await ctx.reply(
    `${BOT_TAG} ➡ GENERADOR BIN\n\n` +
    `BIN: \`${binBase}\` · Cantidad: ${cantidad}\n\n` +
    generados.join('\n'),
    { parse_mode: 'Markdown' }
  );
});

// ====================================================
// COMANDO /op — OSIPTEL (simulado)
// ====================================================
bot.command('op', async (ctx) => {
  const u = registerUser(ctx);
  const spam = checkSpam(u.user_id);
  if (spam) return ctx.reply(`⏱ Anti-spam activo. Espera ${spam} segundos.`);

  const num = ctx.message.text.split(' ')[1];
  if (!num || !/^\d{9}$/.test(num)) return ctx.reply('⚠️ Uso: /op 999888777');

  await ctx.reply(
    `${BOT_TAG} ➡ OSIPTEL DATABASE\n\n` +
    `[📱] Número ➡ \`${num}\`\n` +
    `[📡] Estado ➡ OPERATIVO ✅\n` +
    `[ℹ️] Info ➡ _Módulo en integración con OSIPTEL_\n\n` +
    `_Próximamente disponible · Data Mars Bot_`,
    { parse_mode: 'Markdown' }
  );
});

// ====================================================
// COMANDO /dnif — RENIEC FULL (con créditos)
// ====================================================
bot.command('dnif', async (ctx) => {
  const u = registerUser(ctx);
  const spam = checkSpam(u.user_id);
  if (spam) return ctx.reply(`⏱ Anti-spam activo. Espera ${spam} segundos.`);

  const dni = ctx.message.text.split(' ')[1];
  if (!dni || !/^\d{8}$/.test(dni)) return ctx.reply('⚠️ Uso: /dnif 74845656');

  if (u.creditos < 5) {
    return ctx.reply(
      `❌ *Créditos insuficientes*\n\n` +
      `Necesitas ➡ 5 créditos\n` +
      `Tienes ➡ ${u.creditos} créditos\n\n` +
      `Usa /compras para obtener más créditos.`,
      { parse_mode: 'Markdown' }
    );
  }

  const msg = await ctx.reply('🔍 Consultando RENIEC FULL...');

  try {
    const res  = await fetch(`https://api.apis.net.pe/v2/reniec/dni?numero=${dni}`, {
      headers: { Authorization: `Bearer ${API_TOKEN}`, Referer: 'https://apis.net.pe' }
    });
    const data = await res.json();

    if (!data.numeroDocumento) {
      return bot.telegram.editMessageText(ctx.chat.id, msg.message_id, null, '❌ DNI no encontrado.');
    }

    useCredit(u.user_id, 5);
    const uActual = getUser(u.user_id);

    const texto =
      `${BOT_TAG} ➡ RENIEC FULL\n\n` +
      `[🪪] DNI ➡ \`${data.numeroDocumento}\`\n` +
      `[👤] Ap. Paterno ➡ \`${data.apellidoPaterno}\`\n` +
      `[👤] Ap. Materno ➡ \`${data.apellidoMaterno}\`\n` +
      `[📛] Nombres ➡ \`${data.nombres}\`\n` +
      `[🔢] Cód. Verificación ➡ \`${data.codVerifica || 'N/A'}\`\n\n` +
      `[💰] Créditos restantes ➡ \`${uActual.creditos}\`\n\n` +
      `_-5 créditos descontados · Data Mars Bot_`;

    addConsulta(u.user_id, `/dnif ${dni}`, data.nombres);
    await bot.telegram.editMessageText(ctx.chat.id, msg.message_id, null, texto, { parse_mode: 'Markdown' });

  } catch (err) {
    await bot.telegram.editMessageText(ctx.chat.id, msg.message_id, null, '❌ Error al consultar.');
  }
});

// ====================================================
// ADMIN: /addcredits ID CANTIDAD
// ====================================================
bot.command('addcredits', async (ctx) => {
  if (ctx.from.id !== ADMIN_ID) return ctx.reply('❌ Sin permiso.');

  const args = ctx.message.text.split(' ');
  const tid  = parseInt(args[1]);
  const amt  = parseInt(args[2]);

  if (!tid || !amt) return ctx.reply('⚠️ Uso: /addcredits 123456789 10');

  const target = getUser(tid);
  if (!target) return ctx.reply('❌ Usuario no encontrado en la base de datos.');

  addCredits(tid, amt);
  const uActual = getUser(tid);

  await ctx.reply(
    `✅ *Créditos añadidos*\n\n` +
    `👤 Usuario ➡ \`${tid}\`\n` +
    `➕ Añadidos ➡ \`${amt}\`\n` +
    `💰 Total ➡ \`${uActual.creditos}\``,
    { parse_mode: 'Markdown' }
  );
});

// ====================================================
// ADMIN: /stats
// ====================================================
bot.command('stats', async (ctx) => {
  if (ctx.from.id !== ADMIN_ID) return ctx.reply('❌ Sin permiso.');

  const total     = db.prepare('SELECT COUNT(*) as c FROM users').get().c;
  const consultas = db.prepare('SELECT SUM(consultas) as c FROM users').get().c || 0;
  const hoy       = db.prepare('SELECT SUM(consultas_hoy) as c FROM users').get().c || 0;

  await ctx.reply(
    `${BOT_TAG} ➡ ESTADÍSTICAS ADMIN\n\n` +
    `👥 Usuarios registrados ➡ \`${total}\`\n` +
    `📊 Consultas totales ➡ \`${consultas}\`\n` +
    `📅 Consultas hoy ➡ \`${hoy}\``,
    { parse_mode: 'Markdown' }
  );
});

// ====================================================
// ADMIN: /setrole ID ROL
// ====================================================
bot.command('setrole', async (ctx) => {
  if (ctx.from.id !== ADMIN_ID) return ctx.reply('❌ Sin permiso.');
  const args = ctx.message.text.split(' ');
  const tid  = parseInt(args[1]);
  const rol  = args[2]?.toUpperCase();
  if (!tid || !rol) return ctx.reply('⚠️ Uso: /setrole 123456789 ADMIN');
  db.prepare('UPDATE users SET rol = ? WHERE user_id = ?').run(rol, tid);
  await ctx.reply(`✅ Rol de \`${tid}\` actualizado a \`${rol}\``, { parse_mode: 'Markdown' });
});

// ====================================================
// LANZAR BOT
// ====================================================
bot.launch();
console.log('✅ Data Mars Bot v2.0 activo correctamente');

process.once('SIGINT',  () => bot.stop('SIGINT'));
process.once('SIGTERM', () => bot.stop('SIGTERM'));
