# DSH EXE 直接启动

在 Windows 本机使用 DeepSeek Harness 时，单击对话中的 `.exe` 文件链接或右侧工作区文件树里的 `.exe` 文件，直接交给 Windows 打开，不再新建预览标签。只处理 `.exe`，不区分大小写。

**只点击可信程序。** 启用后，文件树中的程序和显示真实文件名的对话链接可以单击运行。相同文件名不代表相同来源；运行前可将鼠标悬停在对话链接上查看目标。插件不检查数字签名或程序内容，不提供隔离环境。

## 安装

1. 从 [Releases](https://github.com/denebwang/dsh-exe-launcher/releases/latest) 下载源码 ZIP 并解压，或克隆此仓库。
2. 在 DSH 的「插件 → 添加插件」中选择含 `package.json` 和 `cordis.patch.yml` 的本地目录。无需构建或安装依赖。
3. 确认「EXE 直接启动」已启用。禁用即可恢复 DSH 默认行为。

适用于本地 Windows 桌面环境和回环地址上的 DSH 页面。基于 DSH `0.4.0-rc.2` 的客户端实现，声明兼容范围 `^0.4.0-rc.2`。非官方插件。

## 使用

| 操作 | 结果 |
| --- | --- |
| 左键单击文件树中的程序，或文字与程序名、完整路径相符的对话文件链接 | 请求 Windows 打开，成功交接后不弹窗 |
| 对话链接显示别名或不符的路径 | 显示完整目标路径，确认后才运行 |
| Shift + 单击 | 保留 DSH 原有打开行为，可用于预览 |
| 右键菜单、键盘、其他修饰键、带行号的链接 | 不接管 |
| 脚本、安装包 `.msi`、快捷方式、网址、UNC 路径、远程执行主机文件 | 不接管 |

仅处理 DSH 已解析为当前会话 Windows 盘符绝对路径的普通文件。映射盘和本地盘都可能使用盘符，请自行核对来源。纯文本路径不会自动变成链接。文件不可用或 Windows 交接失败时会提示，不自动重试。系统接受打开请求不代表目标程序已经运行成功。

## 实现与验证

插件在启用期间包装侧栏控制器的 `openResource` 和 `openResourceIn`，只在受信任的左键点击事件分派期间处理上述入口。程序化打开、恢复标签和模型输出文本本身不会触发启动。先调用 `workspaceFiles.stat` 核对文件，再通过 DSH 自带的 `desktopFiles.open` 交给系统；不拼接命令，不传递启动参数，不添加 HTTP 路由或模型工具。

这些导航方法和页面标记可能随 DSH 更新而变化。若更新后仍进入预览，请检查 DSH 版本和链接类型。请勿在远程桌面转发或将回环端口转发到另一台主机时假定程序会在浏览器所在电脑运行。

使用 Node.js 运行 `node --test test.mjs`。测试替换点击来源和 DSH 服务，不启动真实程序。实机验证可选用自己编译的无副作用程序，在两个入口分别检查单击启动、Shift 保留预览、别名取消和禁用还原。

## English

Click a trusted `.exe` in the local Windows DSH file tree or a matching chat file link to open it with Windows. Mismatched chat labels prompt with the full path. Shift-click keeps DSH's original behavior. Other extensions are untouched. Download the source ZIP, extract it and add the directory containing `package.json` via **Plugins → Add plugin**. No build required. This unofficial plugin does not verify executable contents or provide a sandbox.
