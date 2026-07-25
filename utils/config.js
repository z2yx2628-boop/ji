/**
 * 后端地址配置
 *
 * - 开发者工具模拟器：可用 127.0.0.1
 * - 手机预览 / 真机调试：必须填电脑的局域网 IP（与手机同一 Wi‑Fi 或同一热点）
 *
 * 当前电脑 IP 可在终端执行：ipconfig（看「无线局域网」或「以太网」的 IPv4）
 * 换网络后若连不上，请改 lanHost，或清缓存后让 App 重新探测。
 */
const PORT = 3000

// ↓↓↓ 手机预览时改成你电脑当前的局域网 IP ↓↓↓
const LAN_HOST = '172.20.10.5'

const config = {
  port: PORT,
  lanHost: LAN_HOST,
  host: LAN_HOST,
  baseURL: `http://${LAN_HOST}:${PORT}/api`,
  staticURL: `http://${LAN_HOST}:${PORT}/static`,

  applyHost(host) {
    const next = String(host || '').trim() || LAN_HOST
    this.host = next
    this.baseURL = `http://${next}:${PORT}/api`
    this.staticURL = `http://${next}:${PORT}/static`
    return this
  },
}

module.exports = config
