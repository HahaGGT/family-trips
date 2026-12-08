# 🧳 我们家的旅行计划

全家一起看的旅行规划网站：每天的时间安排、地图路线、住宿美食购物、预订清单，还有家人的规划请求。

👉 网站地址：https://hahaggt.github.io/family-trips/

## 家人怎么提建议
在网站上点 **“💬 提交请求”**，填 GitHub 表单即可（需要一个免费 GitHub 账号）。所有请求都在 [Issues](../../issues) 里。

## 怎么加一次新旅行
1. 复制 `trips/2027-tokyo.json`，改名为 `trips/<年份>-<地点>.json`，修改内容。
2. 在 `trips/index.json` 的 `trips` 里加一条。
3. 提交后 GitHub Pages 会自动更新。

## 文件结构
- `index.html` / `assets/app.js` / `assets/style.css`：网站本体（纯静态，无需构建）
- `trips/*.json`：每次旅行的数据
- `.github/ISSUE_TEMPLATE/request.yml`：规划请求表单
- 地图：Google 地图内嵌 + Leaflet/OpenStreetMap 编号路线图

> 注意：这是公开仓库，不要写姓名、护照、订单号等隐私信息。
