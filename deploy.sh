#!/usr/bin/env bash
set -e

echo "=========================================================="
echo " 开始部署物理虚拟仿真实验网站 (www.panpanphy.work)"
echo "=========================================================="

# 检查是否以 root 运行
if [ "$EUID" -ne 0 ]; then
  echo "提示: 请使用 sudo 权限执行此脚本："
  echo "  sudo bash $0"
  exit 1
fi

PROJECT_DIR="/home/zpp/www/physics-virtual-experiment"
CONF_FILE="$PROJECT_DIR/nginx_panpanphy.conf"

echo "[1/5] 调整目录权限以允许 Nginx 访问..."
chmod o+x /home/zpp
chmod -R o+rX "$PROJECT_DIR"
echo "  ✓ 目录权限设置完成"

echo "[2/5] 检查并安装 Nginx..."
if ! command -v nginx &>/dev/null; then
  apt-get update -y
  apt-get install -y nginx
  echo "  ✓ Nginx 安装成功"
else
  echo "  ✓ Nginx 已安装"
fi

echo "[3/5] 配置 Nginx 站点..."
cp "$CONF_FILE" /etc/nginx/sites-available/panpanphy.conf
ln -sf /etc/nginx/sites-available/panpanphy.conf /etc/nginx/sites-enabled/panpanphy.conf

# 检查是否存在冲突的默认 default 站点（若仅该项目，建议保留或按需共存）
if [ -f /etc/nginx/sites-enabled/default ]; then
  echo "  ℹ 发现默认 default 站点配置，保持共存或若端口冲突可移除"
fi

echo "[4/5] 验证 Nginx 配置语法..."
nginx -t

echo "[5/5] 启动并设置 Nginx 开机自启..."
systemctl enable nginx
systemctl reload nginx || systemctl restart nginx
echo "  ✓ Nginx 服务已成功重载并运行"

# 检查本地 ufw 防火墙（如果启用了）
if command -v ufw &>/dev/null && ufw status | grep -qw "active"; then
  echo "检测到系统启用了 UFW 防火墙，正在放行 80 和 443 端口..."
  ufw allow 'Nginx Full' || (ufw allow 80/tcp && ufw allow 443/tcp)
fi

echo ""
echo "=========================================================="
echo " 恭喜！部署完成！"
echo " 访问地址: http://www.panpanphy.work"
echo "=========================================================="
echo ""
echo "【重要提示】"
echo "1. 阿里云/腾讯云等云服务商防火墙："
echo "   请务必在服务器控制台的「安全组规则」中，添加入方向放行规则："
echo "   - 端口 80 (HTTP)"
echo "   - 端口 443 (HTTPS)"
echo ""
echo "2. 配置免费 HTTPS 证书 (可选，推荐)："
echo "   执行以下命令即可一键开启 HTTPS 加密访问："
echo "   sudo apt-get install -y certbot python3-certbot-nginx"
echo "   sudo certbot --nginx -d www.panpanphy.work -d panpanphy.work"
echo "=========================================================="
