# Clear Liquid Glass 5.2.0

## 从 5.1.0 升级

将压缩包内 clear-liquid-glass 文件夹中的文件覆盖到原扩展目录。保留原安装目录名，不要嵌套文件夹或同时启用两份 CLG。重新加载酒馆后，扩展设置处应显示 Clear Liquid Glass 5.2.0。原有 A/B 主题无需重新导入，保留现有设置和壁纸绑定。

## 5.2.0 变更

备选切换行整体上移 6px，编号向右移动 6px。触屏点开备选并退出后隐藏编号的焦点框，使用 Tab 导航时保留焦点提示。

## 备选回复

- 在末条可切换的回复下方，点击两侧箭头切换，单击右箭头左侧的计数打开列表。只有一条回复时，是否显示切换箭头由酒馆决定。
- 点击卡片选中，或手动输入 Swipe ID，按 Go 确认切换。浅白底表示待选项，[Current] 表示聊天里实际显示的回复。历史消息沿用酒馆对 Go 的限制。
- 每张卡片的图标从左至右是展开、复制、创建分支、删除、只保留此条。三行对勾直接作用于它所在的卡片，即使另一张卡片正在高亮。确认后会永久删除同一楼层的其他备选，并用所选回复替换本楼正文。后续楼层不变。请先在聊天副本中测试。
- 弹窗内的保留按钮可独立使用。聊天消息工具栏的原有按钮仍由 Swipe Keeper 提供。
- 每页最多显示 16 条。卡片先显示正文和已有统计，缺失的 Token 计数在卡片可见时调用酒馆接口补算。计数不可用时仍可操作。
- 玻璃材质跟随当前主题。外观设置保留手动保存。备选操作涉及聊天记录，交由酒馆保存，请留意服务器报错。

## 验证范围

以 SillyTavern 1.19.0 为目标，使用其弹窗、切换、删除及备选信息同步函数配合模拟 DOM 和模拟存储进行测试。尚未在真实酒馆服务器或 iPhone Safari PWA 完成回归。建议用聊天副本检查左右箭头、选中及 Go、保留后刷新重载、A/B 切换和长列表滚动。

## 首次安装（仓库发布后）

在酒馆的「扩展管理 → 安装扩展」中粘贴本仓库链接
https://github.com/m0-0yuu/Clear-Liquid-Glass
安装后刷新页面，再下载仓库里的 A.json 和 B.json，到「用户设置 → UI 主题」分别导入两个文件，最后选中其中一个主题即可启用 Clear Liquid Glass。

In SillyTavern, open Extensions → Install extension, paste the URL of this GitHub repository, install the extension. 
https://github.com/m0-0yuu/Clear-Liquid-Glass
Refresh the page, then download A.json and B.json from the repository, import both under User Settings → UI Theme, and select either theme to activate Clear Liquid Glass.
