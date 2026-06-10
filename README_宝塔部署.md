# LLM-MAS KG Platform 宝塔部署说明

## 1. 上传文件

把整个 `llm_mas_kg_platform_v3_7.zip` 上传到服务器，例如：

```bash
/www/wwwroot/
```

在宝塔「文件」里解压，得到：

```bash
/www/wwwroot/llm_mas_kg_platform_v3_7
```

## 2. 一键安装并启动

宝塔左侧进入「终端」，执行：

```bash
cd /www/wwwroot/llm_mas_kg_platform_v3_7
chmod +x install_baota_oneclick.sh
bash install_baota_oneclick.sh
```

启动成功后访问：

```text
http://你的服务器公网IP:8010
```

如果打不开，检查：

1. 腾讯云/阿里云安全组放行 TCP 8010。
2. 宝塔面板「安全」放行 8010。
3. 执行 `systemctl status llm_mas_kg` 看服务状态。

## 3. 推荐：用域名反向代理

宝塔新建站点，例如：

```text
kg.yourdomain.com
```

然后进入站点设置：

```text
反向代理 → 添加反向代理
目标 URL：http://127.0.0.1:8010
发送域名：$host
```

保存后访问：

```text
http://kg.yourdomain.com
```

如果配置了 SSL，就访问：

```text
https://kg.yourdomain.com
```

## 4. MiniMax API 设置

进入网站底部「API 接入设置」：

```text
Base URL：https://api.minimaxi.com/v1
Model：MiniMax-M2.7
API Key：你的 MiniMax Token Plan API Key
```

保存一次后会写入服务器：

```text
data/config.json
```

后续所有人访问都使用同一个服务器配置。

## 5. 批量导入剩余论文链接

本包已内置 `data/remaining_links.txt`，来自你上传的论文链接列表。

### 建议方式：先暂存

```bash
cd /www/wwwroot/llm_mas_kg_platform_v3_7
bash import_remaining_papers.sh
```

它会：

```text
去重 → 下载可访问 PDF → 自动分析 → 自动打标签 → 推荐精读/泛读 → 提取图表 → 保存为暂存论文
```

你在网站里确认后再加入数据库。

### 直接加入数据库

```bash
bash import_remaining_papers_to_db.sh
```

不建议第一次直接用这个，避免不相关论文污染正式图谱。

## 6. 常用维护命令

```bash
systemctl status llm_mas_kg
systemctl restart llm_mas_kg
systemctl stop llm_mas_kg
```

查看日志：

```bash
journalctl -u llm_mas_kg -f
```

如果不是 root 或 systemd 不可用，则看：

```bash
tail -f logs/app.log
```

## 7. 数据备份

重要数据都在：

```text
data/llm_mas_kg.db
uploads/
reports/
papers/
data/config.json
```

迁移服务器时，把这些目录一起复制即可。


## v3.8.2 更新

- 批量导入改为后台任务 + 页面轮询，页面会实时显示处理进度和已完成结果。
- 论文列表和图表数据库支持收起/展开，避免页面过长。
- 页面整体缩小并压缩卡片间距，更适合服务器网页浏览。
