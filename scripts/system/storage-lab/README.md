# S1.4 本机私有文件存储演练

2026-12-24。两种模式都用主工程的 AWS SDK，经 HTTPS 请求独立的随机回环端口。每次生成一对测试凭证和仅供当次演练的证书，临时目录与密钥在关闭时清理。全程使用虚构样本。未接触外部客户数据，未开通或使用云桶。

| 环境 | 已测结果 | 证据边界 |
|---|---|---|
| RustFS 1.1.0，macOS arm64 | 5/5，包括独立服务启动、签名访问、条件写入、按 ETag 删除及双桶恢复 | 本机独立存储服务。未验证云端 IAM、跨区域备份和供应商策略 |
| HTTPS 故障替身 | 6/6，另含写前 503、已接收后断连、删除失败与重试 | 替身仅核对一次性访问标识，不验证签名。不能替代 RustFS 实测 |

现有对象的匿名 GET 返回 403。重复写入的 If-None-Match 与旧 ETag 的 If-Match 删除都返回 412。对应新 ETag 的删除成功，后续 HEAD 返回 404。双桶检查先备份原图和生产文件两个模拟对象，再彻底关停源服务，另起进程和独立空桶。校验每个对象的摘要、大小、内容类型及写入标记，复查匿名拒绝。清单摘要错误、文件损坏和非空目标均被拒绝。计数含父测试。

## 复跑

从主仓库根目录运行。需要现有主工程依赖和支持 `-addext` 的 OpenSSL。本机默认不下载或启动任何第三方程序，测试证书由系统上的 OpenSSL 生成。

```sh
node --test scripts/system/storage-lab/check.test.mjs
```

真实服务复核使用 [RustFS 1.1.0 官方发布](https://github.com/rustfs/rustfs/releases/tag/1.1.0) 的 macOS Apple Silicon 版本。以下命令在独立临时目录下载和校验归档，测试启动前会再对解压后的可执行文件核对摘要。其他系统需另行确认发行包，不能跳过校验或将替身记作独立服务。

```sh
(
  set -eu
  work="$(mktemp -d)"
  trap 'rm -rf "$work"' EXIT
  curl --proto '=https' --proto-redir '=https' -fsSL \
    https://github.com/rustfs/rustfs/releases/download/1.1.0/rustfs-macos-aarch64-v1.1.0.zip \
    -o "$work/rustfs.zip"
  printf '%s  %s\n' 952482d9a68feab924efd9e42ca6c7eecca3235c53f424a1b97a12c63662efb4 "$work/rustfs.zip" | shasum -a 256 -c -
  unzip -q "$work/rustfs.zip" rustfs -d "$work"
  chmod u+x "$work/rustfs"
  PP_STORAGE_TEST_MODE=rustfs PP_LAB_RUSTFS="$work/rustfs" \
    node --test scripts/system/storage-lab/check.test.mjs
)
```

[启动模块](index.mjs) 的 `openStorage()` 默认开启替身。`openStorage({mode:"rustfs"})` 必须指定 `PP_LAB_RUSTFS`，失败时直接报错。调用方结束时执行 `await storage.close()`。如需让业务演练子进程信任测试服务，仅将该实例的 `caFile` 作为子进程的 `NODE_EXTRA_CA_CERTS`。不修改操作系统信任设置。

[快照和恢复](snapshot.mjs) 仅适用于停写后的本机演练小桶，接受 1 到 999 个以 UUID 命名且含事务标记的对象。清单摘要由调用方独立持有，恢复目标必须是另一个临时空桶。如果恢复中途失败，应关闭并放弃本次目标实例，重建空桶后再复测。

## A1.3 业务链路与操作记录

同一份业务测试通过实际网站 API 处理器上传照片、演练充值 12 分、预留 6 分、生成并下载 13 张图的 ZIP，然后退出、拒绝旧会话访问、重登并比对下载内容和余额。还会在事务中写入一个对象并主动回滚，核对数据库和已授权的对象 HEAD 都查不到它。完成后将文件清单逐项与数据库对齐，关闭源服务，在另一个独立空桶恢复并核对内容。所有角色和素材均为测试样例。

| 运行环境 | 实际结果 |
|---|---|
| PGlite 和 RustFS 1.1.0 | 6 项通过，48 个业务文件入清单，换桶恢复 48 个。未触及外部云账号 |
| PGlite 和 HTTPS 替身 | 同一组 6 项通过，恢复 48 个文件。随完整回归复跑 |
| 原生 PostgreSQL 和 RustFS | 等待可分配共享内存的本机环境。原生模式不降级到 PGlite |

已安装网站依赖时，在仓库根目录运行下列命令。第一条无需外部存储程序。第二条使用已核验的 RustFS 二进制绝对路径。

```sh
node scripts/system/migration-check.mjs --embedded http-fixture
PP_LAB_RUSTFS="$work/rustfs" node scripts/system/migration-check.mjs --embedded rustfs
```

原生检查可在 Apple Silicon Mac 上运行 [验证PixelPup原生存储.command](../../../验证PixelPup原生存储.command)。需要可用的 Node、OpenSSL、Git、PostgreSQL 命令和主站依赖。脚本先建临时原生库，确认旧版本可重新登录并读未完成订单，再测试私有存储和整条业务链。若没有指定 PP_LAB_RUSTFS，脚本会从官方 GitHub 下载一次性测试程序，核验压缩包和可执行文件的摘要，运行结束清理临时目录。只在全部成功后向 .local-checks 写入结果，不读取原演练库，不新增云端资源。
