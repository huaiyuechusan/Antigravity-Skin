<p align="center">
  <img src="docs/images/project-icon.png" width="112" height="112" alt="Antigravity Skin 项目图标">
</p>

<h1 align="center">Antigravity Skin</h1>

<p align="center"><strong>给 Windows 版 Google Antigravity 换上壁纸、配色和启动动效</strong></p>

<p align="center">
  <a href="https://github.com/huaiyuechusan/Antigravity-Skin/releases/latest"><img src="https://img.shields.io/github/v/release/huaiyuechusan/Antigravity-Skin?label=Release&color=2563eb" alt="GitHub Release"></a>
  <img src="https://img.shields.io/badge/Windows-x64-475569" alt="Windows x64">
</p>

<p align="center">
  <a href="#项目介绍">项目介绍</a> ·
  <a href="#效果截图">效果截图</a> ·
  <a href="#安装与卸载">安装与卸载</a> ·
  <a href="#社区支持">社区支持</a> ·
  <a href="#致谢">致谢</a> ·
  <a href="#star-history">Star History</a>
</p>

## 项目介绍

Antigravity Skin 在 Antigravity 左侧新增「主题」入口。点选预览卡片即可更换壁纸和配色，改动覆盖顶栏、侧栏、输入框和对话区。下次启动时会继续使用上次选中的主题，也可以随时切回 **Antigravity 默认**。

- **七套主题**涵盖晨雾山水、露西、休闲室内居家、蕾塞2、蜡笔小新、DeepSeek-鲸鱼娘和草地天空，连同默认外观共八张卡片。蕾塞2采用深色界面，DeepSeek-鲸鱼娘采用浅冰蓝顶栏和侧栏。
- **启动动效**跟随所选主题。通过 **Antigravity (Skin)** 启动时会看到相应的壁纸、动效和启动进度。Windows 关闭动画效果时，启动画面静态显示。
- **启动入口**由安装器添加到 Windows 开始菜单，并沿用 Agy Powertools 已保存的独立代理设置。

### 效果截图

![Antigravity 主题选择面板，显示七套主题和默认外观](docs/images/theme-picker.png)

主题选择面板中的预览卡片可以直接点击切换。

#### 六套主题在工作区中的效果

<table>
  <tr>
    <th width="50%">晨雾山水</th>
    <th width="50%">露西</th>
  </tr>
  <tr>
    <td><a href="docs/images/theme-morning-mist.jpg"><img src="docs/images/theme-morning-mist.jpg" alt="晨雾山水主题的水墨壁纸和浅色侧栏" width="100%"></a></td>
    <td><a href="docs/images/theme-lucy.jpg"><img src="docs/images/theme-lucy.jpg" alt="露西主题的霓虹壁纸和深色侧栏" width="100%"></a></td>
  </tr>
  <tr>
    <th>休闲室内居家</th>
    <th>蕾塞2</th>
  </tr>
  <tr>
    <td><a href="docs/images/theme-home.jpg"><img src="docs/images/theme-home.jpg" alt="休闲室内居家主题的暖色壁纸与侧栏" width="100%"></a></td>
    <td><a href="docs/images/theme-reze.jpg"><img src="docs/images/theme-reze.jpg" alt="蕾塞2主题的雨窗壁纸和深色侧栏" width="100%"></a></td>
  </tr>
  <tr>
    <th>蜡笔小新</th>
    <th>DeepSeek-鲸鱼娘</th>
  </tr>
  <tr>
    <td><a href="docs/images/theme-shin-chan.jpg"><img src="docs/images/theme-shin-chan.jpg" alt="蜡笔小新主题的河畔壁纸和浅色侧栏" width="100%"></a></td>
    <td><a href="docs/images/theme-deepseek.jpg"><img src="docs/images/theme-deepseek.jpg" alt="DeepSeek-鲸鱼娘主题的壁纸和浅冰蓝侧栏" width="100%"></a></td>
  </tr>
</table>

<details>
<summary>查看启动动效截图</summary>

![默认启动画面和六套皮肤各自的启动画面](docs/images/startup-effects.png)

从左到右、从上到下依次是默认流光、晨雾山水、露西、休闲室内居家、蕾塞2、蜡笔小新和 DeepSeek-鲸鱼娘。

</details>

## 安装与卸载

**环境要求**为 Windows x64，并且已安装 Google Antigravity。安装器内置插件运行时，双击即可打开。

1. 打开 [GitHub Releases](https://github.com/huaiyuechusan/Antigravity-Skin/releases/latest)，下载 `Antigravity-Skin-Setup-<版本>-win-x64.exe`。
2. 如果 Antigravity 正在运行，先从应用菜单退出。双击下载的 EXE，点击 **安装 / 更新**。
3. 在安装器中点击 **打开 Antigravity**，或从 Windows 开始菜单打开 **Antigravity (Skin)**。
4. 在应用左侧点击 **主题**，选择想使用的皮肤。

更新或卸载时，先从应用菜单退出 Antigravity，然后打开安装器，点击 **安装 / 更新** 或 **卸载**。如果 Antigravity 安装在自定义目录，可以将环境变量 `ANTIGRAVITY_EXE` 设为 `Antigravity.exe` 的完整路径。

<details>
<summary>从源码构建</summary>

在 Windows 上进入项目根目录，再运行以下命令。

```powershell
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\build-windows.ps1
```

构建会使用固定版本的 Node.js 24.11.1、TypeScript 5.9.3 和 Windows .NET Framework 编译器，校验主题包后生成预览，执行类型检查并打包。构建环境在 `.build-env` 下。独立安装器 `Antigravity-Skin-Setup-<版本>-win-x64.exe` 和完整 ZIP 包输出到 `dist`。

</details>

## 社区支持

- 提交问题或建议时，可以附上 Windows 版本、Antigravity 版本、皮肤版本和复现步骤。[GitHub Issues](https://github.com/huaiyuechusan/Antigravity-Skin/issues)
- 欢迎提交主题适配、安装器修复和文档补充。[Pull Requests](https://github.com/huaiyuechusan/Antigravity-Skin/pulls)
- 学 AI , 上 L 站： [LINUX DO](https://linux.do/)

## 致谢

- 感谢 Agy Powertools 提供 Antigravity 插件集成的参考。[Agy Powertools](https://github.com/WhiteBr1ck/agy-powertools)
- 感谢 Codex Dream Skin 提供共享主题资源及 Windows 构建流程的参考。[Codex Dream Skin](https://github.com/Fei-Away/Codex-Dream-Skin)
- 感谢岚笺提供模块化依赖管理、类型检查和打包流程的参考。[岚笺](https://github.com/jianghaisi/lanjian)

感谢 DreamSkin 的主题作者。壁纸及主题资源的许可请以各原始发布页所示为准。

| 主题 | 作者 | 原包许可标注 |
| --- | --- | --- |
| [晨雾山水](https://dreamskin.cc/themes/ver_018ad695fbb33b12e141) | GuiMing | GuiMing Personal Use License 1.0 |
| [露西](https://dreamskin.cc/themes/ver_97f463fa73adca079b69) | rain yu | `1` |
| [休闲室内居家](https://dreamskin.cc/themes/ver_34a73ec14a33630c2578) | cecilylove | CC BY-NC 4.0 |
| [蕾塞2](https://dreamskin.cc/themes/ver_a8fc0e4bdbd10658071d) | rain yu | `rain` |
| [蜡笔小新](https://dreamskin.cc/themes/ver_b6ae71f259fadefc149a) | clownR | MIT |
| [DeepSeek-鲸鱼娘](https://dreamskin.cc/themes/ver_cb557ececaa5de3f3dbe) | powerdo996 | MIT |
| [草地天空](https://dreamskin.cc/themes/ver_2da9f883d79a7bb3864b) | FerdinandHu | CC BY 4.0 |

## 贡献者

感谢为项目提交代码、修复和文档的贡献者。

[查看贡献者](https://github.com/huaiyuechusan/Antigravity-Skin/graphs/contributors)

## Star History

[![Antigravity Skin 的 Star History 图表](https://api.star-history.com/svg?repos=huaiyuechusan/Antigravity-Skin&type=Date)](https://www.star-history.com/#huaiyuechusan/Antigravity-Skin&Date)
