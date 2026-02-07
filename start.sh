#!/bin/bash

# BitJournal 启动脚本

echo "🚀 启动 BitJournal..."

# 检查 Node.js
if ! command -v node &> /dev/null; then
    echo "❌ 错误: 未安装 Node.js"
    exit 1
fi

# 检查依赖
if [ ! -d "node_modules" ]; then
    echo "📦 安装依赖..."
    npm install
fi

# 检查构建产物
if [ ! -d "dist" ]; then
    echo "🔨 构建前端..."
    npm run build
fi

# 启动后端服务
echo "✅ 启动后端服务 (端口 4000)..."
NODE_ENV=production node server/index.js
