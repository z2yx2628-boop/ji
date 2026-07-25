/**
 * 地标识别服务（百度 AI 通用物体识别 + 本地知识库匹配）
 */

const fs = require('node:fs');
const path = require('node:path');
const axios = require('axios');
const config = require('../config');
const { listLandmarks, mockRecognizeLandmark } = require('./landmarks.service');

const UPLOAD_DIR = path.join(__dirname, '..', 'uploads');

let sharp = null;
try {
  // eslint-disable-next-line global-require
  sharp = require('sharp');
} catch (error) {
  console.warn('[Vision] sharp 未安装，将直接保存原图');
}

function ensureDir(dirPath) {
  if (!fs.existsSync(dirPath)) {
    fs.mkdirSync(dirPath, { recursive: true });
  }
}

function levenshteinDistance(a, b) {
  const matrix = [];
  for (let i = 0; i <= b.length; i += 1) matrix[i] = [i];
  for (let j = 0; j <= a.length; j += 1) matrix[0][j] = j;

  for (let i = 1; i <= b.length; i += 1) {
    for (let j = 1; j <= a.length; j += 1) {
      if (b[i - 1] === a[j - 1]) {
        matrix[i][j] = matrix[i - 1][j - 1];
      } else {
        matrix[i][j] = Math.min(
          matrix[i - 1][j - 1] + 1,
          matrix[i][j - 1] + 1,
          matrix[i - 1][j] + 1
        );
      }
    }
  }

  return matrix[b.length][a.length];
}

function matchLandmark(baiduResults) {
  const landmarks = listLandmarks();
  if (!baiduResults || baiduResults.length === 0) {
    return { matched: false };
  }

  const keywords = baiduResults.map((item) => item.keyword || '').filter(Boolean);

  for (const keyword of keywords) {
    for (const landmark of landmarks) {
      if (keyword.includes(landmark.name) || landmark.name.includes(keyword)) {
        return { matched: true, landmark, confidence: 1.0 };
      }
      for (const alias of landmark.aliases || []) {
        if (keyword.includes(alias) || alias.includes(keyword)) {
          return { matched: true, landmark, confidence: 0.95 };
        }
      }
    }
  }

  let bestDistance = Infinity;
  let bestLandmark = null;

  for (const keyword of keywords) {
    for (const landmark of landmarks) {
      const distName = levenshteinDistance(keyword, landmark.name);
      if (distName < bestDistance && distName <= 3) {
        bestDistance = distName;
        bestLandmark = landmark;
      }
      for (const alias of landmark.aliases || []) {
        const distAlias = levenshteinDistance(keyword, alias);
        if (distAlias < bestDistance && distAlias <= 3) {
          bestDistance = distAlias;
          bestLandmark = landmark;
        }
      }
    }
  }

  if (bestLandmark) {
    return {
      matched: true,
      landmark: bestLandmark,
      confidence: Math.max(0.7, 1 - bestDistance / 10),
    };
  }

  return { matched: false };
}

async function baiduImageRecognition(imageBuffer) {
  const tokenRes = await axios.post('https://aip.baidubce.com/oauth/2.0/token', null, {
    params: {
      grant_type: 'client_credentials',
      client_id: config.baiduAI.apiKey,
      client_secret: config.baiduAI.secretKey,
    },
    timeout: 10000,
  });

  const accessToken = tokenRes.data.access_token;
  if (!accessToken) {
    throw new Error('百度 AI 获取 access_token 失败');
  }

  const imageBase64 = imageBuffer.toString('base64');
  const recognizeRes = await axios.post(
    'https://aip.baidubce.com/rest/2.0/image-classify/v2/advanced_general',
    `image=${encodeURIComponent(imageBase64)}`,
    {
      params: { access_token: accessToken },
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      timeout: 15000,
    }
  );

  const { result_num: resultNum, result } = recognizeRes.data;
  if (!resultNum || !result) {
    return [];
  }

  return result;
}

async function savePhoto(imageBuffer, userId) {
  const now = new Date();
  const yearMonth = `${now.getFullYear()}${String(now.getMonth() + 1).padStart(2, '0')}`;
  const filename = `${userId}_${Math.floor(Date.now() / 1000)}.jpg`;
  const relativeDir = path.join('photos', yearMonth);
  const absoluteDir = path.join(UPLOAD_DIR, relativeDir);
  ensureDir(absoluteDir);

  const savedPath = path.join(absoluteDir, filename);
  const photoUrl = `/static/uploads/${relativeDir.replace(/\\/g, '/')}/${filename}`;

  try {
    if (sharp) {
      await sharp(imageBuffer)
        .resize(1080, 1080, { fit: 'inside', withoutEnlargement: true })
        .jpeg({ quality: 80 })
        .toFile(savedPath);
    } else {
      fs.writeFileSync(savedPath, imageBuffer);
    }
  } catch (error) {
    console.warn('[Vision] 图片压缩失败，保存原图:', error.message);
    fs.writeFileSync(savedPath, imageBuffer);
  }

  return photoUrl;
}

function hasBaiduCredentials() {
  return Boolean(config.baiduAI.apiKey && config.baiduAI.secretKey);
}

async function recognizeLandmark(imageBuffer, userId) {
  const photoUrl = await savePhoto(imageBuffer, userId);

  if (config.features.mockAI || !hasBaiduCredentials()) {
    const mock = mockRecognizeLandmark();
    if (!mock) {
      return { success: false, fallback: true, photoUrl, mock: true };
    }

    return {
      success: true,
      landmarkId: mock.landmark.id,
      landmarkName: mock.landmark.name,
      confidence: mock.confidence,
      landmark: mock.landmark,
      photoUrl,
      mock: true,
    };
  }

  try {
    const baiduResults = await baiduImageRecognition(imageBuffer);
    const match = matchLandmark(baiduResults);

    if (match.matched) {
      return {
        success: true,
        landmarkId: match.landmark.id,
        landmarkName: match.landmark.name,
        confidence: match.confidence,
        landmark: match.landmark,
        photoUrl,
        mock: false,
      };
    }

    return { success: false, fallback: true, photoUrl, mock: false };
  } catch (error) {
    console.error('[Vision] 百度 API 调用失败，降级 Mock:', error.message);
    const mock = mockRecognizeLandmark();
    if (!mock) {
      return { success: false, fallback: true, photoUrl, mock: true };
    }

    return {
      success: true,
      landmarkId: mock.landmark.id,
      landmarkName: mock.landmark.name,
      confidence: mock.confidence,
      landmark: mock.landmark,
      photoUrl,
      mock: true,
    };
  }
}

module.exports = {
  recognizeLandmark,
  matchLandmark,
  levenshteinDistance,
  hasBaiduCredentials,
};
