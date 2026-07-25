const path = require('node:path');
const fs = require('node:fs');
const Fastify = require('fastify');
const cors = require('@fastify/cors');
const jwt = require('@fastify/jwt');
const multipart = require('@fastify/multipart');
const fastifyStatic = require('@fastify/static');
const config = require('./config');
const {
  checkDatabase,
  closeDatabase,
} = require('./config/db');
const authRoutes = require('./routes/auth');
const landmarksRoutes = require('./routes/landmarks');
const memoriesRoutes = require('./routes/memories');
const aiRoutes = require('./routes/ai');
const uploadRoutes = require('./routes/upload');
const socialRoutes = require('./routes/social');
const commentsRoutes = require('./routes/comments');
const collectionsRoutes = require('./routes/collections');
const conversationRoutes = require('./routes/conversations');
const usersRoutes = require('./routes/users');
const { ok } = require('./utils/response');

const uploadsDirectory = path.join(__dirname, 'uploads');
const assetsDirectory = path.join(__dirname, 'assets');

fs.mkdirSync(path.join(uploadsDirectory, 'photos'), { recursive: true });
fs.mkdirSync(path.join(uploadsDirectory, 'audio'), { recursive: true });
fs.mkdirSync(path.join(uploadsDirectory, 'posters'), { recursive: true });
fs.mkdirSync(path.join(uploadsDirectory, 'poster-bg'), { recursive: true });
fs.mkdirSync(path.join(assetsDirectory, 'landmarks', 'old'), { recursive: true });

const app = Fastify({
  logger: true,
});

app.setErrorHandler((error, request, reply) => {
  request.log.error(error);

  const statusCode = error.statusCode || 500;
  reply.code(statusCode).send({
    code: error.businessCode || -6,
    data: null,
    message: error.message || '系统错误',
  });
});

async function registerPlugins() {
  await app.register(cors, {
    origin: true,
  });

  await app.register(jwt, {
    secret: config.auth.jwtSecret,
    sign: {
      expiresIn: config.auth.jwtExpiresIn,
    },
  });

  await app.register(multipart, {
    limits: {
      fileSize: 30 * 1024 * 1024,
      files: 1,
    },
  });

  await app.register(fastifyStatic, {
    root: assetsDirectory,
    prefix: '/static/',
    decorateReply: false,
  });

  await app.register(fastifyStatic, {
    root: uploadsDirectory,
    prefix: '/static/uploads/',
    decorateReply: false,
  });
}

app.get('/api/health', async (request, reply) => {
  const databaseIsReady = checkDatabase();

  if (!databaseIsReady) {
    reply.code(503);
    return {
      code: -6,
      data: {
        status: 'error',
        database: 'error',
      },
      message: 'database unavailable',
    };
  }

  return ok({
    status: 'ok',
    database: 'ok',
    mockLogin: config.features.mockLogin,
    mockAI: config.features.mockAI,
  });
});

async function start() {
  try {
    await registerPlugins();
    await app.register(authRoutes);
    await app.register(landmarksRoutes);
    await app.register(memoriesRoutes);
    await app.register(aiRoutes);
    await app.register(uploadRoutes);
    await app.register(socialRoutes);
    await app.register(commentsRoutes);
    await app.register(collectionsRoutes);
    await app.register(conversationRoutes);
    await app.register(usersRoutes);

    await app.listen({
      port: config.server.port,
      host: config.server.host,
    });

    // 打印本机局域网 IP，方便真机预览填写 utils/config.js 的 lanHost
    try {
      const os = require('node:os');
      const nets = os.networkInterfaces();
      const lanIps = [];
      Object.keys(nets).forEach((name) => {
        (nets[name] || []).forEach((net) => {
          if (net.family === 'IPv4' && !net.internal) {
            lanIps.push(net.address);
          }
        });
      });
      if (lanIps.length) {
        app.log.info(`真机预览请把小程序 utils/config.js 的 lanHost 设为：${lanIps.join(' 或 ')}`);
        app.log.info(`健康检查：http://${lanIps[0]}:${config.server.port}/api/health`);
      }
    } catch (error) {
      // ignore
    }
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

app.addHook('onClose', async () => {
  closeDatabase();
});

if (require.main === module) {
  start();
}

module.exports = app;
