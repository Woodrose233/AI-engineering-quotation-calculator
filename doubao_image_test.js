/**
 * 豆包 (Volcengine Ark) 图片上传 + 图像理解测试脚本
 * 
 * 运行方式: node doubao_image_test.js <YOUR_API_KEY> <YOUR_ENDPOINT_ID> <IMAGE_PATH>
 */

const fs = require('fs');
const path = require('path');

const apiKey = process.argv[2];
const endpointId = process.argv[3];
const imagePath = process.argv[4] || 'image.png';

if (!apiKey || !endpointId) {
    console.log('使用方法: node doubao_image_test.js <API_KEY> <ENDPOINT_ID> [IMAGE_PATH]');
    process.exit(1);
}

async function testImageUnderstanding() {
    const fullPath = path.isAbsolute(imagePath) ? imagePath : path.join(__dirname, imagePath);
    
    if (!fs.existsSync(fullPath)) {
        console.error(`错误: 找不到图片文件 ${fullPath}`);
        process.exit(1);
    }

    console.log(`--- 步骤 1: 读取图片 ${path.basename(fullPath)} ---`);
    const fileBuffer = fs.readFileSync(fullPath);
    const fileName = path.basename(fullPath);
    const extension = path.extname(fileName).toLowerCase();
    
    // 根据后缀判断 MIME 类型
    let mimeType = 'image/png';
    if (extension === '.jpg' || extension === '.jpeg') mimeType = 'image/jpeg';
    if (extension === '.webp') mimeType = 'image/webp';

    console.log(`--- 步骤 2: 将图片转换为 Base64 ---`);
    const base64Image = fileBuffer.toString('base64');
    const dataUrl = `data:${mimeType};base64,${base64Image}`;

    console.log('--- 步骤 3: 发送图像理解对话请求 (Base64 方式) ---');
    const chatPayload = {
        model: endpointId,
        messages: [
            {
                role: 'user',
                content: [
                    {
                        type: 'image_url',
                        image_url: {
                            url: dataUrl
                        }
                    },
                    {
                        type: 'text',
                        text: '请详细描述这张图片的内容，如果这是一张装修相关的图片，请分析其中的材料和布局。'
                    }
                ]
            }
        ],
        temperature: 0.7
    };

    try {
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
            console.error('对话请求失败:', chatResult);
        } else {
            console.log('对话请求成功!');
            console.log('AI 回复:', chatResult.choices[0].message.content);
        }

    } catch (error) {
        console.error('测试过程中发生错误:', error);
    }
}

testImageUnderstanding();
