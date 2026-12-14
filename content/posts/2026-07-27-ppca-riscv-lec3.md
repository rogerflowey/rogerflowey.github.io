---
slug: ppca-riscv-lec3
title: PPCA RISC-V 讲义 03：流水线与冒险
date: 2026-07-27
category: notes
lang: zh-Hans
series: PPCA RISC-V CPU Simulator
seriesOrder: 3
pdf: assets/notes/ppca-riscv-lec3.pdf
summary: 把单周期长路径拆成 IF/ID/EX/MEM/WB 五级流水线，分析结构冒险、控制冒险与数据冒险，对比暂停与转发，引出顺序流水线的瓶颈。
tags: RISC-V, Pipelining, Hazards, PPCA
---

单周期设计已经把 ISA 语义拆成了实际的信号流,但代价是所有指令共用一个被 `lw` 拉长的时钟周期。把这条长路径切成五段后,每段之间用流水线寄存器交接数据,多条指令就能在不同阶段重叠运行。

## 3.1 五级流水线阶段

单周期设计的麻烦不在于 `lw` 本身复杂,而是取指、读寄存器、算地址、访存、写回全塞进了同一拍。流水线的第一步,就是把这条长路径切短。

仍然从 `lw x5, 8(x6)` 开始,因为它走过了单周期里的最长路径:

```text
PC
 -> 指令内存
 -> 取 rs1/rd/imm 字段
 -> 读 Reg[6]
 -> ALU 算 Reg[6] + 8
 -> 数据内存读
 -> 写回 Reg[5]
```

切分时不按指令类型切,而按这条数据流经过的工作切:取指是一段,解码和读寄存器是一段,ALU 是一段,数据内存是一段,写回是一段。

| 段 | 对 `lw x5, 8(x6)` 做的事 | 本段结束时必须留下的数据 |
|---|---|---|
| 1 | 用 `PC` 读指令,同时算 `PC+4` | `PC`、`instruction`、`PC+4` |
| 2 | 解码,读 `Reg[6]`,生成立即数 `8` | `PC`、`read_data1`、`imm`、`rd`、控制信号 |
| 3 | ALU 计算地址 `Reg[6]+8 = 0x108` | `alu_result`、`rd`、访存/写回控制信号 |
| 4 | 数据内存读 `DataMem[0x108]` | `mem_data`、`rd`、写回控制信号 |
| 5 | 把 `mem_data` 写入 `Reg[5]` | 无 |

切段之后马上出现一个新问题:段与段之间必须交接数据。如果只切开组合逻辑而不保存中间值,下一周期 PC 会变、指令会变,前一条指令的数据就丢了。流水线寄存器放在段与段之间,保存"下一段还要用的东西"。

第一段结束后,第二段需要知道刚取到的指令,还要保留这条指令自己的 `PC` 和 `PC+4`。`PC` 用来计算分支目标,`PC+4` 是普通顺序执行的下一条地址:

```text
IF 阶段:
PC -> 指令内存 -> instruction
PC -> 加法器 ----> PC+4

IF/ID <- { PC, PC+4, instruction }
```

到了 ID 阶段,`instruction` 才被拆成寄存器号、立即数和控制信息。以 `add x5, x6, x7` 为例:

```text
0000000 00111 00110 000 00101 0110011
          |     |          |      |
         rs2   rs1        rd    opcode
          7     6          5    R-type add
```

`lw x5, 8(x6)` 的编码是:

```text
000000001000 00110 010 00101 0000011
     imm       rs1       rd    opcode
      8         6         5    I-type load
```

这些字段会同时分流到几个地方:`rs1/rs2` 送进寄存器堆,立即数字段送进立即数生成器,`opcode/funct3/funct7` 送进控制单元:

```text
ID 阶段:
instruction.rs1/rs2 -> RegFile -> read_data1/read_data2
instruction.imm     -> ImmGen  -> imm
instruction fields  -> Control -> EX/MEM/WB 控制信号

ID/EX <- { PC, PC+4, read_data1, read_data2, imm, rs1, rs2, rd, EX/MEM/WB 控制信号 }
```

EX 阶段接过 ID/EX 中保存的操作数和控制信号,只做当前指令需要的计算。`add` 在这里算 `Reg[6]+Reg[7]`,`lw/sw` 在这里算地址,`beq` 在这里比较两个寄存器并计算分支目标:

```text
EX 阶段:
read_data1 ----\
               ALU ----> alu_result
read_data2/imm-/

PC + imm ----------------> branch_target

EX/MEM <- { branch_target, Zero, alu_result, read_data2, rd, MEM/WB 控制信号 }
```

注意这里不能只把 ALU 结果带下去。`sw x5, 8(x6)` 在 EX 阶段只用 `Reg[6]+8` 算地址,但真正要写入内存的数据是 `Reg[5]`,它要到 MEM 阶段才被使用。

MEM 阶段只处理数据内存。`lw` 读内存,`sw` 写内存,`add/addi/beq` 经过这一段但不使用数据内存:

```text
MEM 阶段:
alu_result -> DataMem.address
store_data -> DataMem.write_data

MEM/WB <- { mem_data, alu_result, rd, MemToReg, RegWrite }
```

WB 阶段只处理寄存器写回。`MemToReg` 决定写回数据来自内存还是 ALU,`RegWrite` 决定是否真的写寄存器:

```text
WB 阶段:
alu_result ----\
               MUX(MemToReg) ----> RegFile.write_data
mem_data ------/

rd, RegWrite --------------------> RegFile
```

把上面的五段压缩成标准名字,就是 IF、ID、EX、MEM、WB:

| 阶段 | 名称 | 输入寄存器 | 本阶段组合逻辑 | 输出寄存器 |
|---|---|---|---|---|
| IF | Instruction Fetch | PC | 指令内存读取、`PC + 4` | IF/ID |
| ID | Instruction Decode | IF/ID | 解码、寄存器堆读取、立即数生成、控制信号生成 | ID/EX |
| EX | Execute | ID/EX | ALU 运算、分支比较、分支目标计算 | EX/MEM |
| MEM | Memory Access | EX/MEM | 数据内存读写 | MEM/WB |
| WB | Write Back | MEM/WB | 选择 ALU 或内存结果,写寄存器堆 | 无 |

流水线寄存器的保存内容也由这条交接关系决定,而不是任意选择:

| 寄存器 | 保存字段 |
|---|---|
| IF/ID | `PC`、`PC+4`、`instruction` |
| ID/EX | `PC`、`PC+4`、`read_data1`、`read_data2`、`imm`、`rs1`、`rs2`、`rd`、EX/MEM/WB 控制信号 |
| EX/MEM | `branch_target`、`Zero`、`alu_result`、`store_data`、`rd`、MEM/WB 控制信号 |
| MEM/WB | `mem_data`、`alu_result`、`rd`、`MemToReg`、`RegWrite` |

控制信号也必须跟着指令向后流动。例如第 4 周期可能同时有四条不同指令分别在 ID、EX、MEM、WB 阶段;WB 阶段要不要写寄存器,得看正在 WB 的那条指令自己的 `RegWrite`,不能看 ID 阶段新解码出来的 `RegWrite`。

## 3.2 流水线时空图与三种冒险

五条互不依赖的指令重叠执行:

```text
I1: add  x5,  x6,  x7
I2: add  x8,  x9,  x10
I3: addi x11, x12, 1
I4: sub  x13, x14, x15
I5: add  x16, x17, x18
```

| 指令/周期 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 |
|---|---|---|---|---|---|---|---|---|---|
| `I1` | IF | ID | EX | MEM | WB |  |  |  |  |
| `I2` |  | IF | ID | EX | MEM | WB |  |  |  |
| `I3` |  |  | IF | ID | EX | MEM | WB |  |  |
| `I4` |  |  |  | IF | ID | EX | MEM | WB |  |
| `I5` |  |  |  |  | IF | ID | EX | MEM | WB |

第 5 周期结束时 `I1` 写回,此后每个周期都有一条指令完成。这张理想图会被三类情况打破。

### 结构冒险

```text
I1: lw   x5, 0(x6)
I2: add  x7, x8, x9
I3: sub  x10, x11, x12
I4: addi x13, x14, 1
```

若指令内存和数据内存共用单端口存储器,`I1` 第 4 周期在 MEM 要读 `Reg[6]+0`,`I4` 同一周期在 IF 要取指令:

| 指令/周期 | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| `I1: lw` | IF | ID | EX | MEM(读数据) | WB |  |
| `I2: add` |  | IF | ID | EX | MEM | WB |
| `I3: sub` |  |  | IF | ID | EX | MEM |
| `I4: addi` |  |  |  | IF(取指) | ID | EX |

第 4 周期,`I1` 要用这个端口读数据,`I4` 同时要用它取指令——单端口存储器每周期只能响应一个请求,这两个请求撞在了一起。解决办法是把指令存储和数据存储分成两块独立硬件,让 IF 和 MEM 各用各的端口。

### 控制冒险

```text
I1: beq  x5, x6, 16
I2: add  x7, x8, x9
I3: sub  x10, x11, x12
```

设 `x5 = x6`,分支应跳到 `PC+16`。但比较结果要到 EX 阶段才出来,此时 `I2`、`I3` 已经按顺序地址被取入:

| 周期 | `I1` | `I2` | `I3` | 发生的事 |
|---:|---|---|---|---|
| 1 | IF |  |  | 取 `beq` |
| 2 | ID | IF |  | 顺序取入 `I2` |
| 3 | EX | ID | IF | 比较得知分支成立;`I2`、`I3` 走错了路 |
| 4 | MEM | flush | flush | PC 改为分支目标 |

`I2`、`I3` 被清空成 bubble,不允许写任何状态。

### 数据冒险

```text
I1: add x5, x6, x7    # x5 = 42
I2: sub x8, x5, x9    # 依赖 x5
```

`I2` 需要读 `x5`,但 `I1` 的结果还没写回。

## 3.3 数据冒险的处理

设 `x6 = 20`、`x7 = 22`、`x9 = 2`,正确结果应是 `x5 = 42`、`x8 = 40`。什么都不做:

| 指令/周期 | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| `I1: add x5,x6,x7` | IF | ID | EX | MEM | WB |  |
| `I2: sub x8,x5,x9` |  | IF | ID | EX | MEM | WB |

第 3 周期 `I2` 在 ID 读 `x5`,但 `I1` 的 `42` 要到第 5 周期 WB 才写入寄存器堆。若 `x5` 的旧值是 `0`,`I2` 会算出错误的 `x8 = -2`。

### 暂停

最直接的办法是让 `I2` 原地等着,等 `I1` 真的把数据写回去再往下走:

| 指令/周期 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| `I1: add x5,x6,x7` | IF | ID | EX | MEM | WB |  |  |  |
| `I2: sub x8,x5,x9` |  | IF | ID(停) | ID(停) | ID | EX | MEM | WB |
| EX 中的 bubble |  |  | bubble | bubble |  |  |  |  |

第 3、4 周期里,控制单元禁用 PC 和 IF/ID 的写使能,ID/EX 的控制信号清零,`I2` 就这样在 ID 白等两拍。等到第 5 周期 `I1` 把 `x5 = 42` 写进去,`I2` 才拿着正确值继续往下走。代价很直接:流水线空转了两个周期,吞吐量因此打了折扣。

### 转发

暂停的问题是白白浪费周期,而 `I1` 的结果其实早在 EX 阶段结束时就已经算出来了,只是还躺在 EX/MEM 寄存器里没写进寄存器堆。转发就是绕开寄存器堆,把这个值直接接回 EX 阶段的 ALU 输入:

```text
                      +-------------------+
ID/EX.read_data1 ---->| ForwardA MUX       |----> ALU 输入 A
EX/MEM.alu_result ---->|                   |
MEM/WB.write_data ---->|                   |
                      +-------------------+

                      +-------------------+
ID/EX.read_data2 ---->| ForwardB MUX       |----> ALU 输入 B
EX/MEM.alu_result ---->|                   |
MEM/WB.write_data ---->|                   |
                      +-------------------+
```

| 指令/周期 | 1 | 2 | 3 | 4 | 5 | 6 |
|---|---|---|---|---|---|---|
| `I1: add x5,x6,x7` | IF | ID | EX(42) | MEM | WB |  |
| `I2: sub x8,x5,x9` |  | IF | ID | EX(转发 42) | MEM | WB |

第 4 周期,硬件比较 `EX/MEM.rd` 和 `ID/EX.rs1`,发现两者都是 5,ForwardA 就选中 EX/MEM 里的 42 送进 ALU,`I2` 当场算出 `42 - 2 = 40`。这一次完全不需要暂停,因为数据在 `I2` 用到之前就已经"提前"送到位了。

但加载指令有一种转发也救不了的情况:

```text
I1: lw   x5, 0(x6)
I2: add  x7, x5, x8
```

问题出在时间差上——`I1` 的数据要等到第 4 周期 MEM 阶段末尾才从内存读出来,而 `I2` 同一周期就已经要在 EX 用 `x5`,这时 EX/MEM 里压根还没有内存数据,无从转发。硬件只能先让 `I2` 停一拍,等数据落进 MEM/WB,再从那里转发过去:

| 指令/周期 | 1 | 2 | 3 | 4 | 5 | 6 | 7 |
|---|---|---|---|---|---|---|---|
| `I1: lw` | IF | ID | EX | MEM(读数据) | WB |  |  |
| `I2: add` |  | IF | ID | ID(停) | EX(转发后计算) | MEM | WB |
| EX 中的 bubble |  |  |  | bubble |  |  |  |
| `I2` 转发来源 |  |  |  |  | 从 MEM/WB 转发 |  |  |

第 3 周期末,控制单元发现 `I2` 要用的 `x5` 正好是 `I1` 要加载的目的寄存器,于是让 `I2` 在第 4 周期继续待在 ID,同时让 EX 阶段空出一个 bubble。第 5 周期,`I1` 的加载结果已经进了 MEM/WB,`I2` 从这里拿到值并在 EX 完成计算。

## 3.4 顺序流水线的限制

```text
I1: lw   x5, 0(x6)
I2: add  x7, x5, x8       # 依赖 I1,必须等待
I3: add  x9, x10, x11     # 与 I1、I2 无关,寄存器早已就绪
```

顺序流水线按取指顺序处理指令:`I2` 因为依赖 `x5` 必须暂停,而排在它后面的 `I3` 即使两个源寄存器 `x10`、`x11` 都已就绪,也必须跟着停在 IF/ID,不能提前进入 EX。

顺序流水线把"取指顺序"和"能否执行"绑在了一起——`I3` 本身没有任何数据依赖,却因为排在 `I2` 后面而被无辜拖累。

| 指令/周期 | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 |
|---|---|---|---|---|---|---|---|---|
| `I1: lw x5,0(x6)` | IF | ID | EX | MEM | WB |  |  |  |
| `I2: add x7,x5,x8` |  | IF | ID | ID(停) | EX | MEM | WB |  |
| `I3: add x9,x10,x11` |  |  | IF | IF(被挡住) | ID | EX | MEM | WB |

`I3` 的 `Reg[10]` 和 `Reg[11]` 可能从一开始就有正确值,但它没有自己的等待位置,只能占着取指/解码入口排队。顺序流水线解决了"一条指令太慢"的问题,但没有解决"一条指令等待时是否应该挡住无关指令"的问题。
