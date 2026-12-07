# 🌊 Weather & River Radar (Malaysia)

独立轻量化马来西亚天气与河道实时防涝雷达（零 API Key、零私人数据、支持桌面与手机访问）。

## 数据源（纯公开官方遥测，0 费用）
- **JPS Public InfoBanjir**（全马 14 州/直辖区实时河道水位 + Normal/Alert/Warning/Danger 线）
- **InfoBanjir JPS Selangor API**（最近 4 个地面物理雨量筒 `1h / Today mm`）
- **METMalaysia (`api.data.gov.my`)**（官方陆地雷暴/强降雨预警，自动过滤海上大浪警报）
- **Open-Meteo**（精准经纬度实时降雨 + 未来 3h 峰值 + 马来西亚地名定位）

## 本地运行
```bash
npm install
npm start
# 打开 http://localhost:3085/
```

## 公网发布（推荐 Netlify，也兼容 Render / Railway）

### 方式一：Netlify（无休眠冷启动，300 credits/月够用）
1. 将本目录推送到你的 GitHub 仓库（Public 或 Private 均可）。
2. 登录 Netlify → **Add new site** → **Import an existing project** → 选中你的仓库。
3. Netlify 会自动读取 `netlify.toml`（无需手动填 Build/Publish 设置，保持默认点 **Deploy** 即可）。
4. 部署完成后即获得永久公网 HTTPS 网址。

### 方式二：Render / Railway
- Build Command: `npm install`
- Start Command: `npm start`
3. 后续修改代码后，只需执行：
   ```bash
   git add .
   git commit -m "update radar"
   git push
   ```
   云端会自动重新部署更新。
