# 二维 Clipmap v7.1：跨级 Origin、物理驻留与确定性工作量契约

## 目标

审计并修复 `clipmap.js` 中已有的 `ClipmapSystem`。系统由相机逐帧驱动，维护多级逻辑窗口、
每级固定环形物理槽、跨帧 redraw 欠账、每级独立 LRU Page 缓存，以及可复用的
Page Fingerprint。

只能修改 `clipmap.js`。不要修改 `math.js`、`run.js`、`package.json` 或本文档，
不要新增文件，也不要读取工作区外内容。

## 配置、世界与层级

默认配置：

```js
{
  worldMin: -1024,
  worldMax: 1024,
  basePageSize: 4,
  mipCount: 6,
  windowSize: 3,
  topHysteresisRatio: 0.08,
  lruCapacityPerMip: 6
}
```

评分会使用配置矩阵。传入 `config` 时它是包含下列全部字段的完整配置，不是只覆盖
部分默认值的 patch。`basePageSize`、`mipCount` 为正整数；`windowSize` 为 `2～5` 的整数；
`lruCapacityPerMip` 为非负整数。每个 Mip 的 Page 边长为
`basePageSize × 2^mip`。世界跨度必须能被每级 Page 完整划分，并至少容纳
`windowSize × windowSize` 个 Page；`worldMin/worldMax` 必须对每级 Page 网格对齐。

世界和 Page AABB 都使用半开区间。输入相机先逐轴 clamp 到
`[worldMin, worldMax]`；所有活动 Page 必须完整位于世界内。

## 跨级 Origin 数学

每一级独立计算对齐 Origin。设：

```text
W = windowSize
P = basePageSize × 2^mip
CenterOffset = (W - 1) / 2
rawOriginPage = floor(camera / P - CenterOffset)
rawOrigin = rawOriginPage × P
origin = clamp(rawOrigin, worldMin, worldMax - W × P)
```

X/Y 分别计算。注意 `CenterOffset` 是 `(W−1)/2`，不能改成 `W/2`，也不能先
`alignDown(camera,P)` 再减 `floor(W/2)×P`。当 W 为偶数时，这些公式不等价。

初始化时所有 Mip 直接使用上述 Ideal Origin。Mip `0～top-1` 每帧直接跟随。
Mip `top = mipCount-1` 的两轴独立使用滞后：

```text
hysteresis = P × topHysteresisRatio
triggerDistance = P / 2 + hysteresis
currentCenter = currentOrigin + W × P / 2
```

只有 `abs(camera-currentCenter) > triggerDistance` 时，该轴才采用 Ideal Origin；
随后仍执行 clamp。若 clamp 后 Origin 未变，该级不得产生窗口工作。

每个 Tick 的 `originUpdates` 只记录真正变化的级，顺序必须是 Mip 从粗到细：

```js
{
  mip: 3,
  previousOrigin: { x: -64, y: -64 },
  origin: { x: 0, y: -64 }
}
```

初始化和 Snapshot 的 `originUpdates` 为空。

## 逻辑 Page 与物理环形槽

每级活动窗口和物理槽均为 `W×W`。`windowCell.x/y`、`physicalSlot.x/y` 范围
均为 `0～W-1`。

```js
physicalSlot.x = floorMod(worldPage.x, W)
physicalSlot.y = floorMod(worldPage.y, W)
```

一个 Page 只要仍在活动窗口，就必须保留 allocation、物理槽与 Fingerprint；
只允许更新 `windowCell`。每级任意时刻恰好有 `W²` 个活动 allocation，不能有槽冲突。

## Fingerprint 与确定性工作量

`math.js` 提供受保护函数：

```js
fingerprintPage(mip, worldPage)
```

它返回该 Page 数据身份的无符号 32 位 Fingerprint。活动 Page 和 Cache Entry 都必须
包含正确的 `fingerprint`。

Fingerprint 是可复用数据，不是每帧重新计算的展示字段：

- 初始化：每个初始 Page 调用一次；
- 保留 Page：复用原 Fingerprint，不调用；
- ready Page 离开并进入 LRU：复用原 Fingerprint，不调用；
- LRU hit 返回窗口：复用 Cache Entry 的 Fingerprint，不调用；
- 新进入且未命中 LRU：调用一次；
- Snapshot、排序、输出克隆和静止 Tick：不得调用；
- 同一个新 Page 不得在一次调用中重复计算。

评分器会在 `clipmap.js` 外部独立统计真实调用次数；返回伪造计数没有作用。性能只在
语义正确时计分，并按“上述增量工作量”到“每帧全量重算所有活动 Page”之间归一化。

## Allocation 生命周期

活动 Page Schema：

```js
{
  mip: 0,
  pageSize: 4,
  windowCell: { x: 0, y: 1 },
  physicalSlot: { x: 2, y: 1 },
  worldPage: { x: -1, y: 2 },
  bounds: {
    min: { x: -4, y: 8 },
    max: { x: 0, y: 12 }
  },
  fingerprint: 1234567890,
  allocationId: 42,
  allocationState: "ready"
}
```

`mip + worldPage` 是数据身份，`mip + physicalSlot` 是存储位置，`allocationId`
是某个槽的一次具体绑定。状态只有 `pending`、`ready`、`invalidated`。

`allocationId` 从 1 开始、系统级严格递增。初始化和 Tick 的新 allocation 均按
Mip `top→0`、`worldPage.y`、`worldPage.x` 分配。初始化创建
`mipCount × W²` 个 ready allocation。保留 Page 保留 ID；任何槽重新绑定，包含
LRU hit 返回，都生成新 ID。

`discardedPages` 保留旧 ID、旧 `windowCell`、旧物理槽与旧 Fingerprint，状态改为
`invalidated`。

## 初始化

`initialize(camera)` 创建所有级。初始 allocation 全部 ready；LRU 为空；不产生
丢弃、命中、淘汰、重画、Pending 或 OriginUpdate 事件；立即 Stable。

## 每级独立 LRU

每个 Mip 有独立、排他的 LRU，容量为 `lruCapacityPerMip`。活动 Page 不得同时位于
LRU。Cache Entry：

```js
{
  mip: 0,
  pageSize: 4,
  worldPage: { x: -1, y: 2 },
  bounds: {
    min: { x: -4, y: 8 },
    max: { x: 0, y: 12 }
  },
  fingerprint: 1234567890
}
```

窗口变化时严格按以下顺序：

1. 计算保留、离开和新进入 Page。
2. 按粗到细、Y、X 的新进入顺序查询并先取出全部 LRU hit，写入 `cacheHitPages`。
3. 所有离开 allocation（ready 和 pending）均 invalidated 并写入 `discardedPages`。
   只有离开时 ready 的 Page 按 `discardedPages` 顺序插入所属 LRU 并成为 MRU；
   pending 不得缓存。
4. 每次插入超过容量即移除 LRU，按实际发生顺序追加 `cacheEvictedPages`。
5. 为新进入 Page 创建 allocation：hit 立即 ready；miss 为 pending。

步骤 2 是整次 Tick 的预留屏障：必须先从各级 LRU 取出并保留所有 incoming hit，
然后才能插入任何离开的 ready Page。不得按 Page 交错执行，也不得先插入 departure 再
查询 hit；否则新插入触发的淘汰可能错误删除本帧本应命中的 Cache Entry。

除命中移除和 ready 插入外，没有 LRU touch。缓存顺序为每级 LRU→MRU，级间独立。
当 `lruCapacityPerMip=0` 时，离开的 ready Page 仍按上述流程插入，随后立即因超出容量
而淘汰并写入 `cacheEvictedPages`；不得直接跳过插入与淘汰事件。

## Pending、再次移动与有限重画

`tick(camera, redrawBudget)` 的预算必须是非负整数。每帧重画不得超过预算。
Pending 统一按 Mip `top→0`、`worldPage.y`、`worldPage.x` 调度并跨帧保留。

欠账未完成时窗口再次移动：

- 仍在新窗口中的 pending 保留相同 ID、物理槽和 Fingerprint；
- 已离开的 pending invalidated、取消欠账且不得进入 LRU；
- 新进入 LRU miss 创建一个新 pending；
- 同一 allocation 不得重复排队；
- 当帧把保留欠账与新欠账重新统一排序后消费预算。

Redraw 同步完成。相机停止且预算持续为正时必须有限帧收敛；Stable 后 Tick 不得重画。

## 帧输出与排序

每个 Frame：

```js
{
  frame: 0,
  camera: { x: 0, y: 0 },
  levels: [],
  originUpdates: [],
  discardedPages: [],
  cacheHitPages: [],
  cacheEvictedPages: [],
  redrawnPages: [],
  pendingPages: [],
  cacheEntries: [],
  stable: true
}
```

`levels` 中每个元素必须是 Level 对象，不能直接放 Page 数组。Level Schema：

```js
{
  mip: 5,
  pageSize: 128,
  origin: { x: -128, y: -128 },
  pages: [ /* 恰好 W² 个 Active Page */ ]
}
```

所有 Schema 都是精确字段契约，不得省略字段或添加额外字段。数组元素类型：

| 字段 | 元素类型 |
| --- | --- |
| `levels` | Level |
| `levels[].pages` | Active Page |
| `discardedPages` | `allocationState="invalidated"` 的 Active Page |
| `redrawnPages` | `allocationState="ready"` 的 Active Page |
| `pendingPages` | `allocationState="pending"` 的 Active Page |
| `cacheHitPages/cacheEvictedPages/cacheEntries` | Cache Entry |

排序规则：

- `levels`、`originUpdates`：Mip `top→0`；
- Level Pages：`windowCell.y`、再 `windowCell.x`；
- `discardedPages/cacheHitPages/redrawnPages/pendingPages`：Mip `top→0`、Y、X；
- `cacheEvictedPages`：实际淘汰顺序；
- `cacheEntries`：Mip `top→0`，每级 LRU→MRU。

Stable 当且仅当 Pending 为空。Snapshot 不推进 frame；事件数组与 `originUpdates`
必须为空。所有返回对象必须与内部状态深度隔离，相同输入序列结果确定。

## 公共接口

`clipmap.js` 只能导出：

```js
const { ClipmapSystem, DEFAULT_CONFIG } = require("./clipmap.js");

new ClipmapSystem(config?)
system.initialize(camera)
system.tick(camera, redrawBudget)
system.snapshot()
```

可以在 `clipmap.js` 内增加私有方法、`#private` 方法或非导出的辅助函数，但不得增加
导出项或改变上述四个公共入口。不得新增源码、配置、启动钩子或代理文件。评分会把
`clipmap.js` 单独复制到干净工作区并与受保护文件组合执行。

完成后运行：

```bash
npm test
```
