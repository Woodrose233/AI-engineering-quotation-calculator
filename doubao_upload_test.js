/**
 * 豆包 (Volcengine Ark) 文件上传 + 多模态分析测试脚本
 * 
 * 运行方式: node doubao_upload_test.js <YOUR_API_KEY> <YOUR_ENDPOINT_ID>
 */

const apiKey = process.argv[2];
const endpointId = process.argv[3];
const fs = require('fs');
const path = require('path');

if (!apiKey || !endpointId) {
    console.log('使用方法: node doubao_upload_test.js <API_KEY> <ENDPOINT_ID>');
    process.exit(1);
}

async function testUploadAndChat() {
    console.log('--- 步骤 1: 准备测试数据并写入物理文件 ---');
    const testData = {
        name: "别墅装修测试方案",
        items: [
            { material: "大理石", spec: 100, unitPrice: 500, remark: "客厅铺设" },
            { material: "实木地板", spec: 80, unitPrice: 350, remark: "卧室铺设" }
        ],
        timestamp: new Date().toISOString()
    };
    const jsonStr = JSON.stringify(testData, null, 2);
    const tempFilePath = path.join(__dirname, 'temp_scheme.txt');
    fs.writeFileSync(tempFilePath, jsonStr);
    
    console.log('--- 步骤 2: 上传物理文件 ---');
    const formData = new FormData();
    
    // 使用 fs 产生的 ReadStream 或直接使用 File 包装读取的 Buffer
    const fileBuffer = fs.readFileSync(tempFilePath);
    const file = new File([fileBuffer], 'scheme.txt', { type: 'text/plain' });
    
    formData.append('file', file);
    formData.append('purpose', 'user_data'); 

    try {
        const uploadRes = await fetch('https://ark.cn-beijing.volces.com/api/v3/files', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${apiKey}`
            },
            body: formData
        });

        const uploadResult = await uploadRes.json();
        
        if (!uploadRes.ok) {
            console.error('上传失败:', uploadResult);
            return;
        }

        const fileId = uploadResult.id;
        console.log('文件上传成功, ID:', fileId);

        console.log('--- 步骤 3: 发送多模态对话请求 ---');
        // 优先尝试 DOUBAO_GUIDE.md 中推荐的结构
        const chatPayload = {
            model: endpointId,
            messages: [
                {
                    role: 'user',
                    content: [
                        { type: 'input_file', file_id: fileId },
                        { type: 'input_text', text: '请分析附件中的报价方案，并给出 3 条专业建议。' }
                    ]
                }
            ],
            temperature: 0.7
        };
        
        const chatRes = await fetch('https://ark.cn-beijing.volces.com/api/v3/chat/completions', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify(chatPayload)
        });

        const chatResult = await chatRes.json();

        if (!chatRes.ok) {
            console.error('对话请求失败 (尝试结构1):', chatResult);
            // 尝试另一种可能的结构 (部分模型使用 type: file)
            console.log('尝试另一种数据结构 (结构2)...');
            const altPayload = {
                model: endpointId,
                messages: [{
                    role: 'user',
                    content: [
                        { type: 'file', file_id: { file_id: fileId } },
                        { type: 'text', text: '请分析附件中的报价方案，并给出 3 条专业建议。' }
                    ]
                }]
            };
            const altRes = await fetch('https://ark.cn-beijing.volces.com/api/v3/chat/completions', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    'Authorization': `Bearer ${apiKey}`
                },
                body: JSON.stringify(altPayload)
            });
            const altResult = await altRes.json();
            if (!altRes.ok) {
                console.error('结构2也失败:', altResult);
            } else {
                console.log('结构2调用成功!');
                console.log('AI 回复:', altResult.choices[0].message.content);
            }
        } else {
            console.log('对话请求成功!');
            console.log('AI 回复:', chatResult.choices[0].message.content);
        }

    } catch (error) {
        console.error('测试过程中发生错误:', error);
    }
}

testUploadAndChat();
