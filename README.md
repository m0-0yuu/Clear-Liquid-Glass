# Clear Liquid Glass 6.0.0

## 从 5.2.0 升级

将压缩包内 clear-liquid-glass 文件夹中的文件覆盖到原扩展目录。保留原安装目录名，不要嵌套文件夹或同时启用两份 CLG。重新加载酒馆后，扩展设置处应显示 Clear Liquid Glass 6.0.0。原有 A/B 主题无需重新导入，保留现有设置和壁纸绑定。

## 6.0.0 变更

- iPhone 和 iPad 的聊天页在软键盘展开期间保持聊天区的完整高度。输入框只上移键盘实际遮挡的部分，减少收键盘时整屏下坠、顶部大块空白和输入框悬空。
- 同时处理键盘收起后仍有焦点、输入框先失焦和可见区域延迟更新。轻点输入框时请求浏览器避免额外滚页，保留原生光标、选字及输入法。
- 在底部输入时跟随最后一条消息。阅读历史时记录可见楼层和相对位置，手动滚动后按新的位置恢复。编辑楼层时单独检查编辑框与输入栏是否重叠。
- 沿用 5.2 的备选窗口和箭头布局，A/B 主题、壁纸以及备选操作逻辑未变。

## 备选回复

- 在末条可切换的回复下方，点击两侧箭头切换，单击右箭头左侧的计数打开列表。只有一条回复时，是否显示切换箭头由酒馆决定。
- 点击卡片选中，或手动输入 Swipe ID，按 Go 确认切换。浅白底表示待选项，[Current] 表示聊天里实际显示的回复。历史消息沿用酒馆对 Go 的限制。
- 每张卡片的图标从左至右是展开、复制、创建分支、删除、只保留此条。三行对勾直接作用于它所在的卡片，即使另一张卡片正在高亮。确认后会永久删除同一楼层的其他备选，并用所选回复替换本楼正文。后续楼层不变。请先在聊天副本中测试。
- 弹窗内的保留按钮可独立使用。聊天消息工具栏的原有按钮仍由 Swipe Keeper 提供。
- 每页最多显示 16 条。卡片先显示正文和已有统计，缺失的 Token 计数在卡片可见时调用酒馆接口补算。计数不可用时仍可操作。
- 玻璃材质跟随当前主题。外观设置保留手动保存。备选操作涉及聊天记录，交由酒馆保存，请留意服务器报错。

## 验证范围

面向 SillyTavern 1.19.0。使用 Chromium、酒馆样式、模拟聊天 DOM 和可见视口事件检查布局，覆盖不同键盘遮挡高度、手动翻阅、楼层编辑、长草稿、快速重开、横竖屏切换及禁用清理。尚未在真实酒馆服务器或 iPhone Safari 主屏幕应用验证系统键盘动画。

真机检查时，可先在最新回复下点输入框，用键盘自带收起键退出，再试点聊天空白处。随后向上翻几楼，点铅笔编辑并退出。检查顶部按钮能否回到原位、输入框是否贴底、正文是否保持在所读位置。若已滚到靠近末尾的位置，收起键盘后可滚动范围会缩短，位置以实际底部为限。

## 首次安装（仓库发布后）

在酒馆的「扩展管理 → 安装扩展」中粘贴本仓库链接
https://github.com/m0-0yuu/Clear-Liquid-Glass
安装后刷新页面，再下载仓库里的 A.json 和 B.json，到「用户设置 → UI 主题」分别导入两个文件，最后选中其中一个主题即可启用 Clear Liquid Glass。

In SillyTavern, open Extensions → Install extension, paste the URL of this GitHub repository, install the extension. 
https://github.com/m0-0yuu/Clear-Liquid-Glass
Refresh the page, then download A.json and B.json from the repository, import both under User Settings → UI Theme, and select either theme to activate Clear Liquid Glass.
