const { db } = require('../config/db');

const OFFICIAL_OPENID = 'system_official_assistant';
const OFFICIAL_NICK_NAME = '京忆城章官方助手';

const WELCOME_MESSAGE = [
  '你好，我是京忆城章官方助手。',
  '',
  '我可以帮你了解：',
  '· 如何记录一段北京记忆',
  '· 如何浏览记忆广场',
  '· 如何关注朋友并私聊',
  '',
  '直接把问题发给我吧～',
].join('\n');

function getOfficialAssistant() {
  let user = db.prepare(`
    SELECT id, openid, nick_name, avatar_url, bio, occupation
    FROM users
    WHERE openid = ?
  `).get(OFFICIAL_OPENID);

  if (!user) {
    const result = db.prepare(`
      INSERT INTO users (
        openid, nick_name, avatar_url, font_size,
        bio, occupation, location, landmark_preferences
      ) VALUES (?, ?, '', 'normal', ?, ?, '', '[]')
    `).run(
      OFFICIAL_OPENID,
      OFFICIAL_NICK_NAME,
      '京忆城章官方客服助手，解答使用问题',
      '官方助手'
    );
    user = db.prepare(`
      SELECT id, openid, nick_name, avatar_url, bio, occupation
      FROM users
      WHERE id = ?
    `).get(result.lastInsertRowid);
  }

  return {
    id: user.id,
    openid: user.openid,
    nickName: user.nick_name,
    avatarUrl: user.avatar_url || '',
    bio: user.bio || '',
    occupation: user.occupation || '',
  };
}

function isOfficialUserId(userId) {
  const official = getOfficialAssistant();
  return Number(userId) === Number(official.id);
}

function buildAssistantReply(userText) {
  const text = String(userText || '').trim().toLowerCase();

  if (!text) {
    return WELCOME_MESSAGE;
  }

  if (/记录|录音|发布|创作|地标|讲述|海报/.test(text)) {
    return [
      '记录记忆可以这样做：',
      '1. 点底部「记录记忆」',
      '2. 选择熟悉的北京地标',
      '3. 用文字或语音讲述往事',
      '4. 可请 AI 帮忙润色，再生成海报保存',
      '',
      '新记忆默认仅自己可见，公开前会再次确认。',
    ].join('\n');
  }

  if (/广场|浏览|听听|热门|最新/.test(text)) {
    return [
      '去「记忆广场」可以：',
      '· 按最新 / 热门浏览公开记忆',
      '· 按地标、年代筛选',
      '· 点赞、收藏、留言互动',
      '',
      '听到熟悉的故事，也可以关注讲述人。',
    ].join('\n');
  }

  if (/联系人|关注|私聊|消息|好友|朋友/.test(text)) {
    return [
      '在「联系人」里可以：',
      '· 消息：查看会话与未读',
      '· 联系人：看已关注的朋友',
      '· 发现：按地标偏好认识新朋友',
      '',
      '点「私聊」就能开始对话。',
    ].join('\n');
  }

  if (/字号|字体|放大|适老|看不清/.test(text)) {
    return [
      '字号可以在「我的」→「阅读字号」里调节：',
      '标准 / 较大 / 更大。',
      '',
      '设定后会应用到整个小程序的页面文字。',
      '长辈身份默认会使用更舒适的阅读尺寸。',
    ].join('\n');
  }

  if (/你好|您好|在吗|帮助|怎么用|功能|助手/.test(text)) {
    return WELCOME_MESSAGE;
  }

  if (/谢谢|感谢|多谢/.test(text)) {
    return '不客气。慢慢记录，北京的故事值得被好好留下。还有问题随时问我。';
  }

  return [
    '我收到了。你可以问我这些：',
    '· 「怎么记录记忆」',
    '· 「记忆广场怎么用」',
    '· 「怎么关注和私聊」',
    '· 「字号怎么调」',
    '',
    '换个说法再问一次也可以。',
  ].join('\n');
}

module.exports = {
  OFFICIAL_OPENID,
  OFFICIAL_NICK_NAME,
  WELCOME_MESSAGE,
  getOfficialAssistant,
  isOfficialUserId,
  buildAssistantReply,
};
