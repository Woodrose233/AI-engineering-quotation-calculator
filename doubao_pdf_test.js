/**
 * 豆包 PDF 上传与解析测试脚本 (原生 Fetch 版)
 * 模拟 Files API + Responses API 流程
 * 增加文件状态轮询逻辑
 */
const fs = require('fs');
const path = require('path');

// 从 config.json 读取配置
const config = JSON.parse(fs.readFileSync('config.json', 'utf8'));
const API_KEY = "b6d519bf-38ff-4402-8407-306df9b8917e";
const BASE_URL = "https://ark.cn-beijing.volces.com/api/v3";
const MODEL = "doubao-seed-1-8-251228"; 

async function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

async function getFileStatus(fileId) {
    const response = await fetch(`${BASE_URL}/files/${fileId}`, {
        method: 'GET',
        headers: {
            'Authorization': `Bearer ${API_KEY}`
        }
    });
    return await response.json();
}

async function testPdfWorkflow() {
    if (!API_KEY) {
        console.error("错误: 请先在 config.json 中设置 ai.apiKey");
        return;
    }

    try {
        // 1. 上传文件获取 File ID
        console.log("--- 步骤 1: 上传 PDF 文件 ---");
        
        const testPdfPath = path.join(__dirname, 'test_demo.pdf');
        // 创建一个稍微规范一点的最小 PDF
        const minimalPdf = Buffer.from(
            '%PDF-1.4\n' +
            '1 0 obj <</Type/Catalog/Pages 2 0 R>> endobj\n' +
            '2 0 obj <</Type/Pages/Kids[3 0 R]/Count 1>> endobj\n' +
            '3 0 obj <</Type/Page/Parent 2 0 R/MediaBox[0 0 612 792]/Contents 4 0 R>> endobj\n' +
            '4 0 obj <</Length 44>> stream\n' +
            'BT /F1 24 Tf 100 700 Td (Hello Doubao PDF Test) Tj ET\n' +
            'endstream endobj\n' +
            'xref\n' +
            '0 5\n' +
            '0000000000 65535 f\n' +
            '0000000009 00000 n\n' +
            '0000000052 00000 n\n' +
            '0000000101 00000 n\n' +
            '0000000178 00000 n\n' +
            'trailer <</Size 5/Root 1 0 R>>\n' +
            'startxref\n' +
            '272\n' +
            '%%EOF'
        );
        fs.writeFileSync(testPdfPath, minimalPdf);
        console.log("创建了测试 PDF: test_demo.pdf");

        // 构建 FormData
        const formData = new FormData();
        formData.append('purpose', 'user_data');
        const blob = new Blob([minimalPdf], { type: 'application/pdf' });
        formData.append('file', blob, 'test_demo.pdf');

        const uploadResponse = await fetch(`${BASE_URL}/files`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${API_KEY}`
            },
            body: formData
        });

        const uploadResult = await uploadResponse.json();
        
        if (!uploadResponse.ok) {
            throw new Error(`上传失败: ${JSON.stringify(uploadResult)}`);
        }

        const fileId = uploadResult.id;
        console.log("上传成功! File ID:", fileId);

        // 1.5 轮询文件状态
        console.log("\n--- 步骤 1.5: 等待文件处理 (轮询) ---");
        let status = 'waiting';
        let attempts = 0;
        const maxAttempts = 20; // 增加尝试次数
        
        const successStates = ['processed', 'active']; // 增加 active 状态
        
        while (!successStates.includes(status) && attempts < maxAttempts) {
            attempts++;
            const statusResult = await getFileStatus(fileId);
            status = statusResult.status;
            console.log(`第 ${attempts} 次检查, 状态: ${status}`);
            
            if (status === 'failed' || status === 'error') {
                throw new Error(`文件处理失败: ${JSON.stringify(statusResult)}`);
            }
            
            if (!successStates.includes(status)) {
                await sleep(2000); // 等待 2 秒
            }
        }

        if (!successStates.includes(status)) {
            throw new Error(`文件处理超时, 当前状态: ${status}`);
        }

        // 2. 在 Responses API 中引用 File ID 进行解析
        console.log("\n--- 步骤 2: 引用 File ID 进行文档分析 ---");
        
        const responsePayload = {
            model: MODEL,
            input: [
                {
                    role: "user",
                    content: [
                        {
                            type: "input_file",
                            file_id: fileId
                        },
                        {
                            type: "input_text",
                            text: "请分析这个文档中的标牌设施需求，列出材料和规格。如果这是一个测试文件，请告知我你读取到了它。"
                        }
                    ]
                }
            ]
        };

        const analysisResponse = await fetch(`${BASE_URL}/responses`, {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${API_KEY}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(responsePayload)
        });

        const analysisResult = await analysisResponse.json();
        
        if (!analysisResponse.ok) {
            throw new Error(`分析请求失败: ${JSON.stringify(analysisResult)}`);
        }

        console.log("分析结果回复:");
        if (analysisResult.choices && analysisResult.choices[0] && analysisResult.choices[0].message) {
            console.log(analysisResult.choices[0].message.content);
        } else {
            console.log(JSON.stringify(analysisResult, null, 2));
        }

    } catch (error) {
        console.error("测试异常:", error.message);
    }
}

testPdfWorkflow();
