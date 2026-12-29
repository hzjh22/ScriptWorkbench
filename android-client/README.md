# Script Workbench · Android 0.8.0（测试版）

这是独立的 Android 客户端，不需要 Windows 主机。支持 Android 8+，请使用支持 WebAssembly、Web Worker、crypto.randomUUID 的新版 Android System WebView。桌面端仍保留在仓库根目录。

## 试运行

点「你好，Python」的名称，运行参数填写 `--name "小 明"`，点开始运行，会看到问候语和 100% 进度条。列表右侧的三角按钮会直接无参数运行，星标用于置顶。搜索框右侧的星标可以筛选已置顶的脚本。

脚本库可以新建脚本或通过系统文件选择器导入 UTF-8 单文件 `.py`（最大 512 KiB）；请先检查源码，保存后才可主动运行。导入的是副本，不会改写原文件。编辑器支持基础语法着色，较大或过于复杂的脚本自动切换为纯文本显示。

- 每次执行都在新的 Worker 中加载离线 CPython。标准输出、报错、手动停止和超时可用。仅适合前台短任务，切到后台后系统可能挂起或回收，超时不保证精确。
- 运行时参数按空格切分，支持引号；不经过系统 Shell。脚本通过 `sys.argv` 或 `argparse` 使用参数。记录最多保留 30 条状态和时长，不保存输入参数、输出文本。脚本源代码明文保存在本地，请勿把密钥写进脚本。卸载会清空数据。
- 支持 `print('@swb:{"type":"progress","value":70}')`。将 PNG 写在运行时工作目录后输出 `@swb:{"type":"image","path":"result.png"}` 可预览图片（也可用 `qrcode`，上限 1 MiB）。运行结束后临时文件丢弃。
- 不请求广泛存储权限。仅支持部分标准库和下列离线依赖；不支持系统命令、Windows 路径、Telegram 登录或跨设备同步。不是恶意代码隔离工具，只运行可信脚本。

## 后台任务（实验性）

在运行页展开「后台运行」，选择尽快或延迟 1、15、60 分钟，点「安排任务」并在系统原生弹窗确认。全应用最多一个任务；运行页与运行记录均可刷新状态、取消。安排时只存已保存的主脚本和本地依赖副本，修改原脚本不会改变副本。取消或结束时删除副本。只运行可信代码。

使用 Android JobScheduler，不申请精确闹钟或常驻权限。非准点、非周期，关机不保留，强停、省电或系统资源不足可能导致中断。后台执行使用单独的离线 WebView 和新 Worker，不能传参、读取公开数据或取回输出。60 秒时限包含加载时间。最近一次后台状态与前台历史独立，记录名称和最早时间，不参与备份。需真机验证系统调度、取消及 WebView 生命周期。

## 单次公开数据读取

0.7 起声明 Android INTERNET 权限。WebView 仍禁止外网加载。运行页的「本次数据源」默认离线，选择后点运行，必须在 Android 对话框确认。原生端只允许两个固定的 HTTPS GET 地址：[美元汇率](https://api.frankfurter.dev/v1/latest?base=USD) 和 [Nager.Date 支持的国家](https://date.nager.at/api/v3/AvailableCountries)。请求不带脚本、参数或输出，对方可见 IP。禁止重定向，响应最大 256 KiB。取消或读取失败不会启动脚本。已发出的请求可能在返回后完成，但结果会丢弃。数据源选择不随脚本或备份保存。快捷运行始终离线。

选择美元汇率后可运行：

```python
import json
with open('public_data.json', encoding='utf-8') as f:
    data = json.load(f)
print(data['date'], data['rates']['CNY'])
```

这是用户授权的公开数据导入，不是通用网络接口。脚本只能读取本次的临时文件，不提供任意网址、账号登录或自定义请求。

## 离线依赖

在编辑器下方展开「离线依赖」，按脚本开启需要的库并保存。内置来自 PyPI 的原版纯 Python wheel：[Segno 1.6.6](https://pypi.org/project/segno/1.6.6/)（BSD-3-Clause）和 [tabulate 0.9.0](https://pypi.org/project/tabulate/0.9.0/)（MIT）。版权声明及许可全文随 wheel 保留。运行时仅把所选且通过 SHA-256 校验的包加入当前 Python 搜索路径；这是依赖配置，不是安全隔离机制。没有开放网络或通用 pip。选择离线依赖后整库备份使用第 3 版格式，可在 0.6.0 恢复，旧备份仍可用。

例如同时勾选两个包后运行：

```python
import segno
from tabulate import tabulate
print(tabulate([['Python', 3]], headers=['Name', 'Version']))
segno.make_qr('Script Workbench').save('demo.png', scale=5)
print('@swb:{"type":"image","path":"demo.png"}')
```

## 本地模块

在编辑页展开「本地模块」，选择可信的 UTF-8 单文件 `helper.py`，检查源码，主脚本写入 `import helper` 后保存。各脚本模块互相独立，执行时在标准库之后查找。只支持英文标识符，避免与标准库重名。每个脚本最多 12 个模块，单个最大 256 KiB，合计最大 1 MiB。暂不支持 pip、原生扩展或多层包目录。

含模块的整库备份使用第 2 版格式，须使用 0.5.0 及以上版本恢复；仍可恢复旧版备份。单独导出只保存主脚本。应用内移除模块不影响手机上的原文件。

## 导出与恢复

运行页的导出图标可另存单个 `.py`。设置 → 脚本备份可通过系统文件选择器导出 JSON（明文，请妥善保管）。卸载或更换签名前，请先确认备份文件已保存到独立目录。备份不含参数、运行记录、输出和应用设置。

恢复前会预览合并结果。名称和内容都相同的脚本会跳过；同名不同内容的脚本另存为副本。恢复不会执行脚本，不会覆盖原有记录。备份最大 16 MiB，仍受本地存储配额限制。仅恢复可信文件。

## 构建与测试

在本目录使用 JDK 17、Android SDK 35、Gradle 8.9 和 Node.js 22+：

```sh
npm ci
node tests/run.cjs
gradle :app:assembleDebug
# 可选：CHROME 为本地 Chromium 可执行文件的绝对路径
CHROME=/path/to/chromium node tests/browser.cjs
CHROME=/path/to/chromium node tests/layout.cjs
CHROME=/path/to/chromium node tests/documents.cjs
CHROME=/path/to/chromium node tests/modules.cjs
CHROME=/path/to/chromium node tests/packages.cjs
CHROME=/path/to/chromium node tests/jobs.cjs
```

输出位于 `app/build/outputs/apk/debug/app-debug.apk`。调试签名只用于测试，公开发行时请自行配置正式签名。解释器来自 [Pyodide 0.27.7](https://github.com/pyodide/pyodide/tree/0.27.7)（MPL-2.0）及 [CPython](https://docs.python.org/3/license.html)，构建只复制锁定版本的预编译运行时，未修改上游源码。
