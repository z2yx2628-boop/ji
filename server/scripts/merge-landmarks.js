const fs = require('node:fs');
const path = require('node:path');

const desktop = require('c:/Users/1/Desktop/jingyi-chengzhang/miniprogram/data/landmarks.js');

const base = [
  {
    id: 'zhongguancun',
    name: '中关村',
    sealChar: '中',
    category: 'modern',
    isCommon: true,
    aliases: ['海淀镇', '中关村电子一条街', '中国硅谷'],
    description: '从电子一条街到科技园区，许多人的青春与工作记忆都在这里。',
    questions: [
      '您第一次到中关村是哪一年？还记得当年的海淀书店吗？',
      '您印象最深的中关村老建筑或老店是哪个？',
      '当年在中关村买过什么印象深刻的东西？',
    ],
    oldImage: '/static/landmarks/old/zhongguancun.jpg',
    decadeHints: ['1980s', '1990s'],
  },
  {
    id: 'tsinghua',
    name: '清华',
    sealChar: '清',
    category: 'campus',
    isCommon: true,
    aliases: ['清华大学', '清华园', '水木清华'],
    description: '清华园里的求学、工作和往来，是许多北京人共同的记忆。',
    questions: [
      '您第一次走进清华园是哪一年？当时印象最深的是什么？',
      '您还记得清华附近以前的样子吗？',
      '有没有一段和清华有关、想留给家人的故事？',
    ],
    oldImage: '/static/landmarks/old/tsinghua.jpg',
    decadeHints: ['1950s', '1960s', '1980s'],
  },
  {
    id: 'pku',
    name: '北大',
    sealChar: '北',
    category: 'campus',
    isCommon: true,
    aliases: ['北京大学', '燕园', '未名湖'],
    description: '燕园与未名湖，承载着几代人的求学与青春往事。',
    questions: [
      '您第一次到未名湖边是什么时候？',
      '当年燕园附近的生活是什么样的？',
      '有哪一位老师、同学或一处风景让您至今难忘？',
    ],
    oldImage: '/static/landmarks/old/pku.jpg',
    decadeHints: ['1950s', '1960s', '1980s'],
  },
  {
    id: 'forbidden-city',
    name: '故宫',
    sealChar: '故',
    category: 'city',
    isCommon: true,
    aliases: ['紫禁城', '故宫博物院', '午门'],
    description: '北京最重要的城市地标之一，也是许多家庭共同的文化记忆。',
    questions: [
      '您第一次去故宫是哪一年？是和谁一起去的？',
      '当年参观时，哪一处宫殿或角楼让您印象最深？',
      '后来再去故宫时，您觉得哪里变了、哪里没变？',
    ],
    oldImage: '/static/landmarks/old/forbidden-city.jpg',
    decadeHints: ['1960s', '1970s', '1980s'],
  },
  {
    id: 'shichahai',
    name: '什刹海',
    sealChar: '什',
    category: 'lake',
    isCommon: false,
    aliases: ['前海', '后海', '银锭桥'],
    description: '胡同、湖水和市井烟火交织的地方，老北京生活气息最浓。',
    questions: [
      '您年轻时最常去什刹海的哪一带？',
      '还记得银锭桥附近以前的样子吗？',
      '有没有一段关于胡同、滑冰或夏天纳凉的往事想讲给家人听？',
    ],
    oldImage: '/static/landmarks/old/shichahai.jpg',
    decadeHints: ['1960s', '1970s', '1980s'],
  },
];

const skipIds = new Set([
  'zhongguancun',
  'qinghuayuan',
  'beijingdaxue',
  'gugong',
  'shichahai',
]);

const extras = desktop
  .filter((item) => !skipIds.has(item.id))
  .map((item) => ({
    id: item.id,
    name: item.name,
    sealChar: String(item.name).charAt(0),
    category: item.category || 'city',
    isCommon: false,
    aliases: item.aliases || [],
    description: item.description || '',
    questions: item.questions || [],
    oldImage: item.oldImage || '',
    decadeHints: item.decadeHints || [],
  }));

const merged = [...base, ...extras];
const json = `${JSON.stringify(merged, null, 2)}\n`;
const js = `module.exports = ${JSON.stringify(merged, null, 2)}\n`;

const root = path.join(__dirname, '..', '..');
fs.writeFileSync(path.join(root, 'data', 'landmarks.json'), json);
fs.writeFileSync(path.join(root, 'data', 'landmarks.js'), js);
fs.writeFileSync(path.join(root, 'server', 'data', 'landmarks.json'), json);

console.log(`merged landmarks: ${merged.length}`);
