/**
 * 豆包 (Volcengine Ark) API 连通性测试脚本
 * 
 * 运行方式: node doubao_test.js <YOUR_API_KEY> <YOUR_ENDPOINT_ID>
 */

const https = require('https');

const apiKey = process.argv[2];
const endpointId = process.argv[3]; // 火山引擎中通常使用推理端点 ID

if (!apiKey || !endpointId) {
    console.log('使用方法: node doubao_test.js <API_KEY> <ENDPOINT_ID>');
    process.exit(1);
}

const data = JSON.stringify({
    model: endpointId,
    messages: [
        { role: 'system', content: '你是一个报价系统助手。' },
        { role: 'user', content: '你好，请确认你能收到这条信息。' }
    ],
    temperature: 0.7
});

const options = {
    hostname: 'ark.cn-beijing.volces.com',
    port: 443,
    path: '/api/v3/chat/completions',
    method: 'POST',
    headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${apiKey}`
    }
};

console.log('正在发送请求到豆包 API...');

const req = https.request(options, (res) => {
    let body = '';
    res.on('data', (chunk) => body += chunk);
    res.on('end', () => {
        console.log('状态码:', res.statusCode);
        try {
            const json = JSON.parse(body);
            if (res.statusCode === 200) {
                console.log('回复内容:', json.choices[0].message.content);
            } else {
                console.error('API 错误:', json);
            }
        } catch (e) {
            console.error('解析响应失败:', body);
        }
    });
});

req.on('error', (e) => {
    console.error('请求失败:', e.message);
});

req.write(data);
req.end();
