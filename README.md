# 京忆城章

面向北京老年人的城市记忆记录微信小程序（本地演示版）。

## 当前已打通

欢迎引导 → Mock 登录 → 选择地标（含拍照识图）→ 文字/语音讲述 → AI 润色（通义千问可配）→ 海报预览保存 → 广场互动（点赞/收藏/留言）

### 高价值能力（可配置真实服务）

- 文本润色：`DASHSCOPE_API_KEY`（通义千问）
- 地标识图：`BAIDU_API_KEY` + `BAIDU_SECRET_KEY`
- 语音转写（ASR）：`TENCENT_SECRET_ID` + `TENCENT_SECRET_KEY`
- 语音朗读（TTS）：`DASHSCOPE_API_KEY` + 模型 `qwen-audio-3.0-tts-flash`
- 地标库：20 个北京地标（校园/城中/湖海/古建/现代/胡同）
- 社交：点赞 / 收藏 / 留言 / 关注 API

## 项目结构

- 根目录：微信小程序前端
- `server/`：Node.js 本地后端（Fastify + SQLite）
- `pages/`：小程序页面
- `data/landmarks.json`：前端本地地标兜底数据
- `styles/common.wxss`：统一视觉样式

## 启动后端

```powershell
cd D:\京忆成章\server
& "C:\Program Files\nodejs\npm.cmd" start
```

启动后访问 `http://127.0.0.1:3000/api/health`，应返回：

```json
{
  "code": 0,
  "data": {
    "status": "ok",
    "database": "ok",
    "mockLogin": true,
    "mockAI": true
  },
  "message": "success"
}
```

## 启动小程序

1. 打开微信开发者工具，导入 `D:\京忆成章`
2. 详情 → 本地设置：勾选「不校验合法域名…」
3. 编译运行

## 演示路径

1. 欢迎页选择身份并同意隐私说明
2. 底部进入「记录记忆」直接选择地标
3. 讲述（文字/录音）→ 预览保存
4. 公开记忆会出现在「记忆广场」
