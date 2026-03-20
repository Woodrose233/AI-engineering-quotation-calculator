# 豆包 (Doubao) API 集成指南 - 标牌报价系统

本文档总结了在标牌报价系统中集成豆包（Ark）API 的关键发现、避坑指南及实现方案。

## 1. 核心发现 (Key Findings)

### 1.1 文件上传 (Files API)
- **上传流程**：必须使用 `POST /files` 接口，以 `multipart/form-data` 格式上传。
- **目的参数**：`purpose` 参数必须设置为 `user_data`。
- **状态处理**：文件上传后不会立即生效。必须轮询 `GET /files/{file_id}` 接口。
- **状态迁移**：文件状态会经历 `waiting` -> `active`/`processed`。在状态变为 `active` 或 `processed` 之前，引用该文件的 `responses` 或 `chat/completions` 请求会报错 `OperationDenied.InvalidState`。

### 1.2 多模态解析 (Multimodal Analysis)
- **推荐模型**：建议使用 `doubao-seed-1-8-251228` 或更高版本。
- **输入格式**：在 `content` 数组中，使用 `{ "type": "input_file", "file_id": "..." }` 引用已处理的文件。
- **API 接口选择**：
  - **重要发现**：豆包的 `chat/completions` 端点（Ark v3）**不支持** `input_file` 类型。如果尝试发送，会报错 `messages.content.type invalid value: input_file`。
  - **解决方案**：必须使用 **`POST /responses`** 端点进行多模态文件分析。

### 1.3 Responses API 协议差异
- **输入结构**：使用 `input` 字段代替 `messages`。
- **内容类型**：
  - 用户输入文本：使用 `{ "type": "input_text", "text": "..." }`。
  - 助手输出文本：结果位于 `output` 数组中，类型为 `output_text`。
- **角色映射**：`system`, `user`, `assistant` 角色保持一致。

## 2. 避坑指南 (Troubleshooting)

### 2.1 常见错误码
- **InvalidParameter**: 通常是由于 MIME 类型不匹配或 `input_file` 结构错误。
- **OperationDenied.InvalidState**: 文件尚未处理完成。**务必增加轮询逻辑**。
- **Internal Error**: 如果上传的 PDF 结构损坏（如 0 字节或纯文本伪装的 PDF），后端处理可能会失败并返回状态 `failed`。

### 2.2 PDF 结构要求
- 即使是测试用的 PDF，也应包含基本的 PDF 头部 (`%PDF-1.4`) 和必要的对象结构，否则豆包的解析引擎可能会将其标记为 `failed`。

## 3. 实现方案 (Implementation)

系统中已集成以下逻辑：

1. **自动上传与轮询**：`uploadToDoubao` 函数负责上传文件并每 2 秒轮询一次状态，直至达到 `active` 或 `processed`。
2. **多轮对话集成**：在 `callAI` 中，如果检测到上传了 PDF，会自动先调用上传逻辑获取 `file_id`，然后将其注入到 `chatHistory` 的第一条消息中。
3. **Agent 模式**：AI 接收到文件后，会根据系统提示词进入 `THOUGHT -> ACTION` 循环，自动解析材料并调用 `QUICK_ADD` 或 `ADD_ITEM` 指令。

## 4. 测试建议
- 使用 `node doubao_pdf_test.js` 进行独立的 API 链路测试。
- 确保 `config.json` 中的 `ai.apiKey` 和 `ai.model` 已正确配置。
