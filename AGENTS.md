# Antigravity-Skin 项目约束

本文件适用于项目根目录及其子目录。

## 编译环境

- 构建脚本从脚本位置解析项目根目录，工具和输出路径相对项目根目录配置。
- 项目专用运行时、SDK 和打包工具放在 `.build-env/tools/`，构建缓存和临时文件分别放在 `.build-env/cache/` 和 `.build-env/tmp/`。依赖安装与编译、打包产物均留在项目目录内。
- 通过构建进程配置工具和缓存路径。可调用系统已有的 PowerShell 等基础工具，项目新增工具在项目内安装。构建流程不得修改系统或用户级 `PATH`。
- 工具版本、依赖和构建命令以本项目的构建配置为准。修改构建流程后，运行受影响的检查和构建，核对产物的实际位置。

## 参考项目

- 参考共享资源的组织方式、Windows 构建脚本与验证流程。[Codex Dream Skin](https://github.com/Fei-Away/Codex-Dream-Skin)
- 参考分模块安装依赖的方式，以及桌面端类型检查、隔离测试和打包流程。[岚笺（Lanjian）](https://github.com/jianghaisi/lanjian)
