const fs = require('node:fs');
const path = require('node:path');

const landmarksPath = path.join(__dirname, '..', 'data', 'landmarks.json');

function loadLandmarks() {
  const raw = fs.readFileSync(landmarksPath, 'utf8');
  return JSON.parse(raw);
}

function listLandmarks() {
  return loadLandmarks().map((item) => ({
    id: item.id,
    name: item.name,
    sealChar: item.sealChar || (item.name ? String(item.name).charAt(0) : '地'),
    category: item.category || 'city',
    isCommon: !!item.isCommon,
    aliases: item.aliases || [],
    description: item.description,
    questions: item.questions,
    oldImage: item.oldImage,
    coverImage: item.coverImage || item.oldImage || '',
    decadeHints: item.decadeHints,
  }));
}

function getLandmarkById(id) {
  return listLandmarks().find((item) => item.id === id) || null;
}

function mockRecognizeLandmark() {
  const list = listLandmarks();
  const preferred = list.find((item) => item.isCommon) || list[0] || null;

  if (!preferred) {
    return null;
  }

  return {
    landmark: preferred,
    confidence: 0.86,
    mock: true,
  };
}

module.exports = {
  listLandmarks,
  getLandmarkById,
  mockRecognizeLandmark,
};
