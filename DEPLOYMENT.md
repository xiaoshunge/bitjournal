# BitJournal 部署指南

## 项目结构

构建完成后，你会得到以下文件：

```
dist/                    # 前端构建产物
├── assets/             # JS/CSS 资源
├── icon-*.svg          # PWA 图标
├── index.html          # 入口文件
├── manifest.json       # PWA 配置
└── sw.js              # Service Worker

server/                 # 后端服务
├── data/              # 数据库目录
│   └── bitjournal.db  # SQLite 数据库
├── db.js              # 数据库配置
└── index.js           # Express 服务器
```

## 部署步骤

### 方案一：使用 Nginx + Node.js（推荐）

#### 1. 上传文件到服务器

```bash
# 上传整个项目到服务器
scp -r ./* user@your-server:/path/to/bitjournal/
```

#### 2. 安装依赖

```bash
cd /path/to/bitjournal
npm install --production
```

#### 3. 配置 PM2（进程管理）

```bash
# 安装 PM2
npm install -g pm2

# 启动后端服务
pm2 start server/index.js --name bitjournal-api

# 设置开机自启
pm2 startup
pm2 save
```

#### 4. 配置 Nginx

创建 Nginx 配置文件 `/etc/nginx/sites-available/bitjournal`:

```nginx
server {
    listen 80;
    server_name your-domain.com;  # 替换为你的域名

    # 前端静态文件
    root /path/to/bitjournal/dist;
    index index.html;

    # 前端路由
    location / {
        try_files $uri $uri/ /index.html;
    }

    # API 反向代理
    location /api {
        proxy_pass http://localhost:4000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_cache_bypass $http_upgrade;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    }

    # PWA 文件缓存策略
    location ~* \.(js|css|png|jpg|jpeg|gif|ico|svg|woff|woff2|ttf|eot)$ {
        expires 1y;
        add_header Cache-Control "public, immutable";
    }

    # Service Worker 不缓存
    location = /sw.js {
        add_header Cache-Control "no-cache, no-store, must-revalidate";
        expires 0;
    }

    # manifest.json 不缓存
    location = /manifest.json {
        add_header Cache-Control "no-cache, no-store, must-revalidate";
        expires 0;
    }
}
```

启用配置：

```bash
# 创建软链接
sudo ln -s /etc/nginx/sites-available/bitjournal /etc/nginx/sites-enabled/

# 测试配置
sudo nginx -t

# 重启 Nginx
sudo systemctl restart nginx
```

#### 5. 配置 HTTPS（可选但推荐，PWA 需要）

```bash
# 安装 Certbot
sudo apt install certbot python3-certbot-nginx

# 获取 SSL 证书
sudo certbot --nginx -d your-domain.com

# 自动续期
sudo certbot renew --dry-run
```

### 方案二：使用 Docker（推荐用于容器化部署）

#### 1. 创建 Dockerfile

```dockerfile
# 前端构建阶段
FROM node:18-alpine AS frontend-build
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
RUN npm run build

# 生产阶段
FROM node:18-alpine
WORKDIR /app

# 安装 Nginx
RUN apk add --no-cache nginx

# 复制前端构建产物
COPY --from=frontend-build /app/dist /usr/share/nginx/html

# 复制后端代码
COPY server ./server
COPY package*.json ./
RUN npm install --production

# 复制 Nginx 配置
COPY nginx.conf /etc/nginx/nginx.conf

# 暴露端口
EXPOSE 80 4000

# 启动脚本
COPY start.sh ./
RUN chmod +x start.sh

CMD ["./start.sh"]
```

#### 2. 创建 docker-compose.yml

```yaml
version: '3.8'

services:
  bitjournal:
    build: .
    ports:
      - "80:80"
      - "4000:4000"
    volumes:
      - ./server/data:/app/server/data
    restart: unless-stopped
    environment:
      - NODE_ENV=production
```

#### 3. 部署

```bash
# 构建并启动
docker-compose up -d

# 查看日志
docker-compose logs -f

# 停止
docker-compose down
```

### 方案三：简单部署（开发/测试环境）

如果只是简单部署，可以直接使用 Node.js 的静态文件服务：

#### 1. 修改 server/index.js

在文件末尾添加静态文件服务：

```javascript
// 生产环境：提供静态文件
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(__dirname, '../dist')));
  
  app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, '../dist/index.html'));
  });
}
```

#### 2. 启动服务

```bash
# 设置环境变量并启动
NODE_ENV=production node server/index.js

# 或使用 PM2
NODE_ENV=production pm2 start server/index.js --name bitjournal
```

访问 `http://your-server:4000` 即可。

## 环境变量配置

创建 `.env` 文件（如果需要）：

```env
NODE_ENV=production
PORT=4000
DB_PATH=./server/data/bitjournal.db
```

## 数据库备份

定期备份 SQLite 数据库：

```bash
# 手动备份
cp server/data/bitjournal.db server/data/bitjournal.db.backup

# 设置定时备份（crontab）
0 2 * * * cp /path/to/bitjournal/server/data/bitjournal.db /path/to/backup/bitjournal-$(date +\%Y\%m\%d).db
```

## 性能优化建议

1. **启用 Gzip 压缩**（Nginx 配置）：
```nginx
gzip on;
gzip_vary on;
gzip_min_length 1024;
gzip_types text/plain text/css text/xml text/javascript application/x-javascript application/xml+rss application/json;
```

2. **配置 CDN**：将静态资源上传到 CDN 以加速访问

3. **数据库优化**：定期执行 `VACUUM` 清理 SQLite 数据库

## 监控和日志

### PM2 监控

```bash
# 查看进程状态
pm2 status

# 查看日志
pm2 logs bitjournal-api

# 监控面板
pm2 monit
```

### Nginx 日志

```bash
# 访问日志
tail -f /var/log/nginx/access.log

# 错误日志
tail -f /var/log/nginx/error.log
```

## 故障排查

### 前端无法访问

1. 检查 Nginx 配置是否正确
2. 确认 dist 目录权限：`chmod -R 755 dist`
3. 查看 Nginx 错误日志

### API 请求失败

1. 检查后端服务是否运行：`pm2 status`
2. 检查端口是否被占用：`netstat -tlnp | grep 4000`
3. 查看后端日志：`pm2 logs bitjournal-api`

### PWA 无法安装

1. 确保使用 HTTPS（本地可以用 localhost）
2. 检查 manifest.json 和 sw.js 是否正确加载
3. 在浏览器开发者工具的 Application 标签中查看 Service Worker 状态

## 更新部署

```bash
# 1. 拉取最新代码
git pull

# 2. 安装依赖（如有更新）
npm install

# 3. 重新构建前端
npm run build

# 4. 重启后端服务
pm2 restart bitjournal-api

# 5. 清除浏览器缓存或更新 Service Worker 版本号
```

## 安全建议

1. **防火墙配置**：只开放必要的端口（80, 443）
2. **定期更新**：保持 Node.js 和依赖包最新
3. **备份策略**：定期备份数据库
4. **访问控制**：如需要，可添加 HTTP Basic Auth
5. **HTTPS**：生产环境务必使用 HTTPS

## 技术支持

如遇到问题，请检查：
- Node.js 版本：建议 v18 或更高
- Nginx 版本：建议 1.18 或更高
- 系统要求：Linux (Ubuntu 20.04+, CentOS 8+)

---

构建时间：$(date)
项目版本：0.0.0
