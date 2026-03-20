# 报价系统 (QuoteSystem) 技术设计文档

这是一个轻量级的报价管理网页应用，旨在通过 JSON 配置和脚本化操作实现高效的报价单管理。

## 1. 核心架构

系统采用 **数据驱动** 的设计模式，核心逻辑由计算引擎和脚本解析器组成。

- **前端框架**: Vue 3 (轻量化引用)
- **样式方案**: Tailwind CSS (原子化 CSS)
- **存储方案**: 本地浏览器 `localStorage` 或文件导出
- **核心逻辑**: 
  - `Calculation Engine`: 处理报价项累加、人工费及运输费的复杂算法。
  - `Scripting Engine`: 解析特定格式的 JSON 脚本并批量执行操作。

## 2. 数据结构

### 2.1 报价项 (Quotation Item)
每个报价项包含以下属性：
- `id`: 唯一标识符
- `material`: 材料名称
- `spec`: 规格或面积 (String/Number)
- `unitPrice`: 单价 (Number)
- `quantity`: 数量 (默认为1，用于计算总价)
- `totalPrice`: 总价 (计算得出：单价 * 规格/数量)
- `remark`: 备注

### 2.2 报价单 (Quotation)
- `id`: 报价单编号
- `items`: 报价项数组
- `laborCost`: 人工费 (计算值)
- `transportCost`: 运输费 (计算值)
- `grandTotal`: 最终总价

## 3. 配置系统 (JSON Config)

应用支持通过 `config.json` 或 GUI 中的 JSON 编辑器自定义计算逻辑。支持以下算法：
- **固定值 (Fixed)**: 直接加算固定金额。
- **百分比 (Percentage)**: 基于报价项总和的百分比。
- **复杂公式 (Formula)**: 支持 JavaScript 表达式，使用 `total` 代表材料合计。如 `total * 0.1 + 200`。

### 示例配置：
```json
{
  "labor": {
    "mode": "formula",
    "formula": "total * 0.15 + 2000"
  },
  "transport": {
    "mode": "fixed",
    "value": 500
  },
  "materials": [
    { "name": "大理石", "price": 450 },
    { "name": "木地板", "price": 180 }
  ]
}
```

## 4. 脚本接口 (Scripting API)

可以通过控制台输入 JSON 数组脚本批量操作应用。

### 写入类命令：
- `SET_NAME`: 设置方案名称。`params: { "name": "新方案" }`
- `CLEAR_ITEMS`: 清空当前所有报价项。
- `QUICK_ADD`: 从材料库快速添加项。`params: { "name": "材料名", "spec": 数量, "remark": "备注" }`
- `ADD_ITEM`: 添加自定义项。`params: { "material": "名", "spec": 数量, "unitPrice": 单价 }`
- `UPDATE_ITEM`: 更新指定索引的项。`params: { "index": 0, "updates": { "spec": 50 } }`
- `DELETE_ITEM`: 删除指定索引的项。`params: { "index": 0 }`
- `ADD_MATERIAL`: 向材料库添加新材料。`params: { "name": "新材料", "price": 100 }`
- `SET_CONFIG`: 修改全局配置。

### 读取类命令 (输出到脚本控制台):
- `GET_SUMMARY`: 获取当前报价单的费用汇总。
- `GET_ITEMS`: 获取当前所有报价项列表。
- `GET_MATERIALS`: 获取当前材料库列表。
- `GET_CONFIG`: 获取当前全局配置。

---

## 5. AI 助手 (v2.3)

系统集成了大语言模型 (LLM) 接口，支持通过自然语言直接操控系统，并支持多模型供应商适配。

### 5.1 工作原理
1. 用户输入自然语言指令（如：“帮我添加 50 平方木地板”）。
2. 系统将指令发送至配置的 AI 接口。
3. AI 根据 **System Prompt** 生成对应的 JSON 脚本数组。
4. 系统解析并自动执行这些脚本，完成报价单操作。

### 5.2 多模型适配
- **通用 (OpenAI 兼容)**: 支持 DeepSeek, GPT 等所有兼容 OpenAI 格式的 API。
- **豆包 (火山引擎)**: 针对字节跳动豆包模型进行了 API 适配，支持推理端点 ID 模式。

### 5.3 方案分析 (多模态/上下文)
- **上传当前方案**: 允许将当前报价单的完整数据结构（JSON）发送给 AI，使其能够基于现有数据提供优化建议、查漏补缺或进行更复杂的逻辑分析。

### 5.4 配置方法
在“系统配置”面板中：
- 选择 **AI 服务商** (通用或豆包)。
- 填入 `API Key`。
- 设置 `API Base URL` (系统会根据服务商自动推荐默认地址)。
- 设置 `推理端点 ID` 或 `模型名称`。
- 点击“应用配置”保存。

---

## 6. 版本更新记录

### 6.1 多方案管理 (v2.1)
- 支持创建、保存、切换和删除多个报价方案。
- 所有数据自动持久化到浏览器 `localStorage`。

### 6.2 豆包模型适配与方案上传 (v2.3)
- **豆包 API 适配**: 实现火山引擎 Ark 平台 API 适配，支持推理端点调用。
- **上传当前方案**: 新增“上传当前方案”按钮，实现数据上下文同步，支持 AI 深度分析当前报价单。
- **UI 交互优化**: AI 助手面板新增状态显示，支持自动切换 BaseURL。

### 6.3 成本构成可视化 (v2.2)
- 集成基于 CSS Conic-Gradient 的成本分析饼图。
- 实时动态显示“材料”、“人工”与“运输”费用的占比，辅助决策。

### 6.4 Excel 批量导入 (v2.0)
- 兼容 CSV (UTF-8/GBK) 及 Excel 文件。
- 自动识别表头关键词（如：名称、单价、备注等）。
- 智能清理 BOM 字符及多余空格。

### 6.5 智能下拉框
- 在编辑报价项的“材料”列时，会自动显示材料库中的匹配项。
- 选择匹配项后，单价将自动填充。
- 依然支持直接输入自定义材料名称和单价。

### 6.6 增强版脚本指令
- `QUICK_ADD`: 通过名称快速添加已知材料。
- `ADD_ITEM`: 支持完全自定义的项添加。
- `SET_NAME`: 动态修改当前方案名称。
- `SET_CONFIG`: 脚本化修改全局计算逻辑。
- `GET_ITEMS/GET_SUMMARY`: 支持 AI 读取系统当前状态。
