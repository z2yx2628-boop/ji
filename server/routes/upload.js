const fs = require('node:fs');
const path = require('node:path');
const { pipeline } = require('node:stream/promises');
const { authenticate } = require('../middleware/auth');
const { ok, sendFail } = require('../utils/response');

const uploadsRoot = path.join(__dirname, '..', 'uploads');

function ensureDir(dirPath) {
  fs.mkdirSync(dirPath, { recursive: true });
}

function buildAudioPath(userId, kind) {
  const now = new Date();
  const month = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const folder = kind === 'full' ? 'full' : 'segments';
  const dir = path.join(uploadsRoot, 'audio', folder, month);
  ensureDir(dir);

  const filename = `${userId}_${Date.now()}.mp3`;
  return {
    absolutePath: path.join(dir, filename),
    publicUrl: `/static/uploads/audio/${folder}/${month}/${filename}`,
  };
}

function buildPosterPath(userId) {
  const now = new Date();
  const month = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const dir = path.join(uploadsRoot, 'posters', month);
  ensureDir(dir);

  const filename = `${userId}_${Date.now()}.png`;
  return {
    absolutePath: path.join(dir, filename),
    publicUrl: `/static/uploads/posters/${month}/${filename}`,
  };
}

function buildPhotoPath(userId, originalName = '') {
  const now = new Date();
  const month = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const dir = path.join(uploadsRoot, 'photos', month);
  ensureDir(dir);

  const ext = path.extname(String(originalName || '')).toLowerCase() || '.jpg';
  const safeExt = ['.jpg', '.jpeg', '.png', '.webp'].includes(ext) ? ext : '.jpg';
  const filename = `${userId}_${Date.now()}${safeExt}`;
  return {
    absolutePath: path.join(dir, filename),
    publicUrl: `/static/uploads/photos/${month}/${filename}`,
  };
}

async function uploadRoutes(app) {
  app.post('/api/upload/audio', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const data = await request.file();

    if (!data) {
      return sendFail(reply, -1, '请上传音频文件');
    }

    const typeField = data.fields && data.fields.type;
    const typeValue = typeField && typeof typeField.value === 'string'
      ? typeField.value
      : 'segment';
    const kind = typeValue === 'full' ? 'full' : 'segment';

    const { absolutePath, publicUrl } = buildAudioPath(request.user.userId, kind);

    try {
      await pipeline(data.file, fs.createWriteStream(absolutePath));
    } catch (error) {
      request.log.error(error);
      return sendFail(reply, -6, '音频保存失败', 500);
    }

    if (data.file.truncated) {
      try {
        fs.unlinkSync(absolutePath);
      } catch (error) {
        // ignore cleanup errors
      }
      return sendFail(reply, -1, '上传已中断，请重试');
    }

    return ok({
      url: publicUrl,
      type: kind,
      filename: path.basename(absolutePath),
    });
  });

  app.post('/api/upload/image', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const data = await request.file();

    if (!data) {
      return sendFail(reply, -1, '请上传图片');
    }

    const { absolutePath, publicUrl } = buildPhotoPath(
      request.user.userId,
      data.filename
    );

    try {
      await pipeline(data.file, fs.createWriteStream(absolutePath));
    } catch (error) {
      request.log.error(error);
      return sendFail(reply, -6, '图片保存失败', 500);
    }

    if (data.file.truncated) {
      try {
        fs.unlinkSync(absolutePath);
      } catch (error) {
        // ignore cleanup errors
      }
      return sendFail(reply, -1, '上传已中断，请重试');
    }

    return ok({
      url: publicUrl,
      type: 'photo',
      filename: path.basename(absolutePath),
    });
  });

  app.post('/api/upload/poster', {
    preHandler: authenticate,
  }, async (request, reply) => {
    const data = await request.file();

    if (!data) {
      return sendFail(reply, -1, '请上传海报图片');
    }

    const { absolutePath, publicUrl } = buildPosterPath(request.user.userId);

    try {
      await pipeline(data.file, fs.createWriteStream(absolutePath));
    } catch (error) {
      request.log.error(error);
      return sendFail(reply, -6, '海报保存失败', 500);
    }

    if (data.file.truncated) {
      try {
        fs.unlinkSync(absolutePath);
      } catch (error) {
        // ignore cleanup errors
      }
      return sendFail(reply, -1, '上传已中断，请重试');
    }

    return ok({
      url: publicUrl,
      type: 'poster',
      filename: path.basename(absolutePath),
    });
  });
}

module.exports = uploadRoutes;
