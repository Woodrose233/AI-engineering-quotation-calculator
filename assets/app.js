const { createApp, ref, computed, watch, onMounted } = Vue;

createApp({
    setup() {
        // 状态定义
        const schemes = ref(JSON.parse(localStorage.getItem('quote_schemes') || '[]'));
        const currentSchemeId = ref(localStorage.getItem('current_scheme_id') || '');
        
        // 全局持久化配置
        const globalConfig = ref(JSON.parse(localStorage.getItem('quote_global_config') || 'null'));
        
        const currentQuoteName = ref('未命名方案');
        const items = ref([]);
        const showConfig = ref(false);
        const showScript = ref(false);
        const showAI = ref(false); // 控制 AI 助手面板
        const scriptOutput = ref(''); // 脚本执行输出结果
        const aiLoading = ref(false);
        const aiMessage = ref(''); // 用户输入的 AI 指令
        const chatHistory = ref([]); // 对话历史
        const currentThought = ref(''); // AI 当前的思考过程
        const pendingFiles = ref([]); // 待发送的附件队列
        const isFooterDocked = ref(false); // 底部栏是否已对接
        const showSchemeList = ref(false); // 控制方案列表显示

        // 市价调研相关状态
        const marketSearching = ref(false);

        // 自动加载/保存配置逻辑
        const defaultConfig = {
            labor: { mode: 'fixed', value: 500, formula: 'total * 0.1' },
            transport: { mode: 'percentage', value: 0.05, formula: 'total * 0.05' },
            materials: [
                { name: '不锈钢板 (1.5mm)', price: 280 },
                { name: '铝型材 (6063)', price: 45 },
                { name: '亚克力板 (5mm)', price: 120 },
                { name: 'LED 模组 (高亮)', price: 2.5 },
                { name: '钢化玻璃 (8mm)', price: 180 },
                { name: '烤漆工艺 (平米)', price: 85 }
            ],
            ai: {
                provider: 'openai', // 'openai' 或 'doubao'
                apiKey: '',
                baseUrl: 'https://api.openai.com/v1',
                model: 'deepseek-chat'
            }
        };

        // 深度合并配置函数
        const mergeWithDefault = (savedConfig) => {
            const base = JSON.parse(JSON.stringify(defaultConfig));
            if (!savedConfig) return base;
            return {
                ...base,
                ...savedConfig,
                ai: { ...base.ai, ...(savedConfig.ai || {}) },
                labor: { ...base.labor, ...(savedConfig.labor || {}) },
                transport: { ...base.transport, ...(savedConfig.transport || {}) }
            };
        };

        const toggleItemVisibility = (index) => {
            items.value[index].hidden = !items.value[index].hidden;
        };

        const config = ref(mergeWithDefault(globalConfig.value));
        const configText = ref(JSON.stringify(config.value, null, 2));
        const configError = ref('');
        const configFileHandle = ref(null); // 用于保存本地文件的句柄

        // 新增：从本地文件加载配置
        const loadConfigFromFile = async () => {
            try {
                const response = await fetch('config.json');
                if (response.ok) {
                    const fileConfig = await response.json();
                    console.log('Successfully loaded config from config.json');
                    // 只有在 localStorage 没有保存过配置，或者文件配置被修改时才覆盖
                    // 这里我们采取“文件优先”策略，因为用户明确要求自动读取文件
                    config.value = mergeWithDefault(fileConfig);
                    configText.value = JSON.stringify(config.value, null, 2);
                    localStorage.setItem('quote_global_config', JSON.stringify(config.value));
                }
            } catch (e) {
                console.warn('config.json not found or inaccessible, using localStorage/defaults', e);
            }
        };

        // 启动时加载
        loadConfigFromFile();

        // 监听 AI 提供商变化，自动切换默认 BaseURL
        watch(() => config.value?.ai?.provider, (newProvider) => {
            if (!config.value.ai) return;
            if (newProvider === 'doubao') {
                config.value.ai.baseUrl = 'https://ark.cn-beijing.volces.com/api/v3';
            } else {
                config.value.ai.baseUrl = 'https://api.openai.com/v1';
            }
        });

        // 监听配置变化并持久化
        watch(config, (newVal) => {
            if (newVal) {
                localStorage.setItem('quote_global_config', JSON.stringify(newVal));
                // 只有当配置对象发生变化时，才更新文本框，避免循环触发
                const newText = JSON.stringify(newVal, null, 2);
                if (configText.value !== newText) {
                    configText.value = newText;
                }
            }
        }, { deep: true });

        // 监听配置文本变化，实时保存到 localStorage 并同步到 config 对象
        watch(configText, (newText) => {
            try {
                const parsed = JSON.parse(newText);
                localStorage.setItem('quote_global_config', JSON.stringify(parsed));
                
                // 同步到 config 对象，但不触发 configText 的循环更新
                const currentConfigJson = JSON.stringify(config.value, null, 2);
                if (JSON.stringify(parsed, null, 2) !== currentConfigJson) {
                    config.value = parsed;
                }
                
                configError.value = '';
            } catch (e) {
                // 仅记录错误，不停止保存文本（用户可能正在输入中）
                configError.value = 'JSON 语法错误，暂未同步到系统变量: ' + e.message;
            }
        });

        // 脚本定义
        const scriptText = ref('');
        const exampleScript = JSON.stringify([
            { cmd: 'SET_NAME', params: { name: '标准导览牌生产方案' } },
            { cmd: 'GET_MATERIALS' },
            { cmd: 'QUICK_ADD', params: { name: '不锈钢板 (1.5mm)', spec: 2.4, remark: '主体支撑结构' } },
            { cmd: 'QUICK_ADD', params: { name: '亚克力板 (5mm)', spec: 0.6, remark: '丝印面板' } },
            { cmd: 'QUICK_ADD', params: { name: 'LED 模组 (高亮)', spec: 40, remark: '背光光源' } },
            { cmd: 'QUICK_ADD', params: { name: '烤漆工艺 (平米)', spec: 3.2, remark: '表面防腐处理' } },
            { cmd: 'GET_SUMMARY' }
        ], null, 2);

        // 计算逻辑
        const itemsTotal = computed(() => {
            return items.value
                .filter(item => !item.hidden)
                .reduce((sum, item) => sum + (item.spec * item.unitPrice), 0);
        });

        // 下拉框过滤
        const filteredMaterials = (query) => {
            const lib = config.value.materials;
            if (!query) return lib;
            return lib.filter(m => 
                m.name.toLowerCase().includes(query.toLowerCase())
            );
        };

        const laborCost = computed(() => {
            const cfg = config.value.labor;
            const total = itemsTotal.value;
            if (cfg.mode === 'fixed') return parseFloat(cfg.value) || 0;
            if (cfg.mode === 'percentage') return total * (parseFloat(cfg.value) || 0);
            if (cfg.mode === 'formula') {
                try {
                    // 安全替换并执行公式
                    return eval(cfg.formula.replace(/total/g, total));
                } catch(e) { return 0; }
            }
            return 0;
        });

        const transportCost = computed(() => {
            const cfg = config.value.transport;
            const total = itemsTotal.value;
            if (cfg.mode === 'fixed') return parseFloat(cfg.value) || 0;
            if (cfg.mode === 'percentage') return total * (parseFloat(cfg.value) || 0);
            if (cfg.mode === 'formula') {
                try {
                    return eval(cfg.formula.replace(/total/g, total));
                } catch(e) { return 0; }
            }
            return 0;
        });

        const grandTotal = computed(() => {
            return itemsTotal.value + laborCost.value + transportCost.value;
        });

        const materialPercent = computed(() => {
            if (grandTotal.value === 0) return 0;
            return (itemsTotal.value / grandTotal.value) * 100;
        });

        const laborPercent = computed(() => {
            if (grandTotal.value === 0) return 0;
            return (laborCost.value / grandTotal.value) * 100;
        });

        const transportPercent = computed(() => {
            if (grandTotal.value === 0) return 0;
            return (transportCost.value / grandTotal.value) * 100;
        });

        // 方法定义
        const addItem = () => {
            items.value.push({ material: '', spec: 0, unitPrice: 0, remark: '', showDropdown: false });
        };

        const importScheme = (e) => {
            const file = e.target.files[0];
            if (!file) return;

            const reader = new FileReader();
            reader.onload = (event) => {
                try {
                    const data = JSON.parse(event.target.result);
                    if (!data.items || !Array.isArray(data.items)) {
                        throw new Error('无效的方案文件格式');
                    }

                    // 创建新方案
                    const newId = 'scheme_' + Date.now();
                    const newScheme = {
                        id: newId,
                        name: (data.name || '导入方案') + '_已导入',
                        timestamp: new Date().toLocaleString(),
                        items: data.items,
                        config: data.config || config.value
                    };

                    schemes.value.unshift(newScheme);
                    localStorage.setItem('quote_schemes', JSON.stringify(schemes.value));
                    
                    // 自动加载新导入的方案
                    loadScheme(newId);
                    alert('方案导入成功！');
                } catch (err) {
                    alert('导入失败: ' + err.message);
                }
                e.target.value = ''; // 重置 input
            };
            reader.readAsText(file);
        };

        const selectMaterial = (index, mat) => {
            items.value[index].material = mat.name;
            items.value[index].unitPrice = mat.price;
            items.value[index].showDropdown = false;
        };

        const closeDropdown = (item) => {
            setTimeout(() => {
                item.showDropdown = false;
            }, 200);
        };

        // 方案管理方法
        const saveToLocal = () => {
            const schemeData = {
                id: currentSchemeId.value || Date.now().toString(),
                name: currentQuoteName.value,
                items: JSON.parse(JSON.stringify(items.value)),
                config: JSON.parse(JSON.stringify(config.value)),
                timestamp: new Date().toLocaleString()
            };

            const index = schemes.value.findIndex(s => s.id === schemeData.id);
            if (index > -1) {
                schemes.value[index] = schemeData;
            } else {
                schemes.value.push(schemeData);
                currentSchemeId.value = schemeData.id;
            }
            persistSchemes();
            alert('方案已保存！');
        };

        const loadScheme = (id) => {
            const scheme = schemes.value.find(s => s.id === id);
            if (scheme) {
                currentSchemeId.value = scheme.id;
                currentQuoteName.value = scheme.name;
                items.value = JSON.parse(JSON.stringify(scheme.items));
                config.value = mergeWithDefault(scheme.config);
                configText.value = JSON.stringify(config.value, null, 2);
                localStorage.setItem('current_scheme_id', id);
            }
        };

        const createNewScheme = () => {
            currentSchemeId.value = '';
            currentQuoteName.value = '新方案_' + new Date().toLocaleTimeString();
            items.value = [];
            config.value = JSON.parse(JSON.stringify(defaultConfig));
            configText.value = JSON.stringify(config.value, null, 2);
        };

        const deleteScheme = (id) => {
            if (confirm('确定要删除该方案吗？')) {
                schemes.value = schemes.value.filter(s => s.id !== id);
                if (currentSchemeId.value === id) {
                    createNewScheme();
                }
                persistSchemes();
            }
        };

        const persistSchemes = () => {
            localStorage.setItem('quote_schemes', JSON.stringify(schemes.value));
            localStorage.setItem('current_scheme_id', currentSchemeId.value);
        };

        // 初始化加载最近方案
        if (currentSchemeId.value) {
            loadScheme(currentSchemeId.value);
        } else if (schemes.value.length > 0) {
            loadScheme(schemes.value[0].id);
        }

        const loadDemo = () => {
            currentQuoteName.value = '市政文化宣传栏项目';
            const demoConfig = {
                labor: { mode: 'formula', value: 800, formula: 'total * 0.15 + 3000' },
                transport: { mode: 'fixed', value: 1500 },
                materials: [
                    { name: '不锈钢板 (1.5mm)', price: 280 },
                    { name: '钢化玻璃 (8mm)', price: 180 },
                    { name: '烤漆工艺 (平米)', price: 85 },
                    { name: '液压开启杆', price: 120 },
                    { name: '防雨密封胶条', price: 15 }
                ]
            };
            config.value = mergeWithDefault(demoConfig);
            configText.value = JSON.stringify(config.value, null, 2);
            items.value = [
                { material: '不锈钢板 (1.5mm)', spec: 12.5, unitPrice: 280, remark: '主框架', showDropdown: false },
                { material: '钢化玻璃 (8mm)', spec: 4.8, unitPrice: 180, remark: '视窗面板', showDropdown: false },
                { material: '烤漆工艺 (平米)', spec: 15, unitPrice: 85, remark: '全表面喷涂', showDropdown: false }
            ];
            scriptText.value = JSON.stringify([
                { cmd: "SET_NAME", params: { name: "优化后的宣传栏方案" } },
                { cmd: "QUICK_ADD", params: { name: "液压开启杆", spec: 4, remark: '便捷开启' } }
            ], null, 2);
            alert('标牌业务演示数据已加载！');
        };

        const importExcel = (e) => {
            const file = e.target.files[0];
            if (!file) return;
            
            const reader = new FileReader();
            reader.onload = (evt) => {
                try {
                    const arrayBuffer = evt.target.result;
                    let workbook;

                    // 针对 CSV 和 Excel 采取不同的读取策略
                    if (file.name.toLowerCase().endsWith('.csv')) {
                        // 尝试用 UTF-8 解码
                        const decoder = new TextDecoder('utf-8');
                        const text = decoder.decode(arrayBuffer);
                        
                        // 检查是否乱码（如果包含替换字符 �，说明可能不是 UTF-8）
                        if (text.includes('�')) {
                            // 尝试用 GBK 解码
                            const gbkDecoder = new TextDecoder('gbk');
                            const gbkText = gbkDecoder.decode(arrayBuffer);
                            workbook = XLSX.read(gbkText, { type: 'string' });
                        } else {
                            workbook = XLSX.read(text, { type: 'string' });
                        }
                    } else {
                        // Excel 文件直接读取二进制
                        const data = new Uint8Array(arrayBuffer);
                        workbook = XLSX.read(data, { type: 'array' });
                    }

                    const sheetName = workbook.SheetNames[0];
                    const sheet = workbook.Sheets[sheetName];
                    const json = XLSX.utils.sheet_to_json(sheet);
                    
                    if (json.length === 0) {
                        alert('文件内容为空！');
                        return;
                    }

                    // 辅助函数：清理键名
                    const clean = (s) => String(s).replace(/^\uFEFF/, '').trim().toLowerCase();
                    const firstRowKeys = Object.keys(json[0]);

                    const newMaterials = json.map(row => {
                        const nameKey = Object.keys(row).find(k => {
                            const ck = clean(k);
                            return ck === '名称' || ck === '材料名称' || ck === '材料' || 
                                   ck.includes('名称') || ck === 'name' || ck === 'material';
                        });
                        
                        const priceKey = Object.keys(row).find(k => {
                            const ck = clean(k);
                            return ck === '单价' || ck === '价格' || ck === '金额' || 
                                   ck.includes('价') || ck.includes('price');
                        });
                        
                        return {
                            name: nameKey ? String(row[nameKey]).trim() : null,
                            price: priceKey ? parseFloat(String(row[priceKey]).replace(/[^\d.-]/g, '')) : 0,
                            nameKey: nameKey,
                            priceKey: priceKey
                        };
                    }).filter(m => m.name && !isNaN(m.price));

                    if (newMaterials.length > 0) {
                        const existingNames = config.value.materials.map(m => m.name);
                        const uniqueNew = newMaterials.filter(m => !existingNames.includes(m.name));
                        
                        config.value.materials = [...config.value.materials, ...uniqueNew];
                        alert(`成功导入 ${uniqueNew.length} 种新材料！\n识别到的列名：\n- 名称列: [${newMaterials[0].nameKey}]\n- 价格列: [${newMaterials[0].priceKey}]`);
                        e.target.value = '';
                    } else {
                        alert(`导入失败！未识别到“名称”或“单价”列。\n当前检测到的列名为：\n[${firstRowKeys.join(', ')}]\n\n提示：如果列名看起来是乱码，请尝试将 CSV 保存为 UTF-8 编码。`);
                    }
                } catch (err) {
                    console.error(err);
                    alert('文件解析失败，请检查文件格式。');
                }
            };
            reader.readAsArrayBuffer(file);
        };

        const removeItem = (index) => {
            items.value.splice(index, 1);
        };

        const applyConfig = async () => {
            try {
                const parsed = JSON.parse(configText.value);
                config.value = parsed;
                localStorage.setItem('quote_global_config', JSON.stringify(parsed));
                
                // 如果已经关联了本地文件，则尝试写入
                if (configFileHandle.value) {
                    try {
                        const writable = await configFileHandle.value.createWritable();
                        await writable.write(JSON.stringify(parsed, null, 2));
                        await writable.close();
                        console.log('Successfully synced config to local file');
                    } catch (fsErr) {
                        console.error('Failed to write to local file:', fsErr);
                        alert('本地文件同步失败，请检查文件权限或重新关联');
                    }
                }

                configError.value = '';
                alert(configFileHandle.value ? '配置已应用并同步到本地 config.json！' : '配置已应用到当前会话！若要永久保存，请手动修改 config.json 或点击“关联本地文件”。');
            } catch (e) {
                configError.value = 'JSON 格式错误: ' + e.message;
            }
        };

        // 新增：关联本地配置文件句柄
        const associateConfigFile = async () => {
            try {
                const [handle] = await window.showOpenFilePicker({
                    types: [{
                        description: 'JSON Configuration File',
                        accept: { 'application/json': ['.json'] },
                    }],
                    multiple: false
                });
                
                if (handle) {
                    configFileHandle.value = handle;
                    // 关联后立即读取一次最新内容
                    const file = await handle.getFile();
                    const content = await file.text();
                    const parsed = JSON.parse(content);
                    config.value = mergeWithDefault(parsed);
                    configText.value = JSON.stringify(config.value, null, 2);
                    localStorage.setItem('quote_global_config', JSON.stringify(config.value));
                    alert('已成功关联本地文件！现在点击“应用配置”将同步修改到该文件。');
                }
            } catch (e) {
                if (e.name !== 'AbortError') {
                    console.error('File association failed:', e);
                    alert('关联失败: ' + e.message);
                }
            }
        };

        const resetConfig = () => {
            if (confirm('确定要恢复默认配置吗？这将覆盖当前的所有材料库和计算设置。')) {
                config.value = JSON.parse(JSON.stringify(defaultConfig));
                alert('已恢复默认配置！');
            }
        };

        const runScript = (scriptSource = null) => {
            try {
                scriptOutput.value = ''; // 每次执行前清空输出
                
                // 修复 Vue 事件对象干扰：如果是 PointerEvent 或类似事件对象，说明是按钮点击，应使用 scriptText.value
                let scriptToRun;
                if (scriptSource && (scriptSource instanceof Event || scriptSource.constructor?.name?.includes('Event'))) {
                    scriptToRun = scriptText.value;
                } else {
                    scriptToRun = scriptSource || scriptText.value;
                }
                
                if (!scriptToRun) return []; // 为空则不执行
                
                let commands;
                if (typeof scriptToRun === 'string') {
                    // 尝试提取 JSON 数组部分，防止带有多余文字
                    const jsonMatch = scriptToRun.match(/\[[\s\S]*\]/);
                    const cleanJson = jsonMatch ? jsonMatch[0] : scriptToRun.trim();
                    commands = JSON.parse(cleanJson);
                } else {
                    commands = scriptToRun;
                }
                
                if (!Array.isArray(commands)) throw new Error('脚本必须是数组格式');
                
                const results = [];
                commands.forEach(cmdObj => {
                    const { cmd, params } = cmdObj;
                    let resultEntry = { cmd, status: 'success' };
                    
                    try {
                        switch(cmd) {
                            case 'GET_ITEMS':
                                resultEntry.data = JSON.parse(JSON.stringify(items.value));
                                break;
                            case 'GET_MATERIALS':
                                resultEntry.data = JSON.parse(JSON.stringify(config.value.materials));
                                break;
                            case 'GET_CONFIG':
                                resultEntry.data = JSON.parse(JSON.stringify(config.value));
                                break;
                            case 'GET_SUMMARY':
                                resultEntry.data = {
                                    totalItems: items.value.length,
                                    itemsTotal: itemsTotal.value,
                                    laborCost: laborCost.value,
                                    transportCost: transportCost.value,
                                    grandTotal: grandTotal.value
                                };
                                break;
                            case 'QUICK_ADD':
                                const mat = config.value.materials.find(m => m.name === params.name);
                                if (mat) {
                                    items.value.push({
                                        material: mat.name,
                                        spec: params.spec || 0,
                                        unitPrice: mat.price,
                                        remark: params.remark || '',
                                        showDropdown: false
                                    });
                                } else {
                                    resultEntry.status = 'warning';
                                    resultEntry.message = `未找到已知材料: ${params.name}`;
                                }
                                break;
                            case 'ADD_ITEM':
                                items.value.push({
                                    material: params.material || '新材料',
                                    spec: params.spec || 0,
                                    unitPrice: params.unitPrice || 0,
                                    remark: params.remark || '',
                                    showDropdown: false
                                });
                                break;
                            case 'CLEAR_ITEMS':
                                items.value = [];
                                break;
                            case 'SET_CONFIG':
                                config.value = { ...config.value, ...params };
                                configText.value = JSON.stringify(config.value, null, 2);
                                break;
                            case 'SET_NAME':
                                currentQuoteName.value = params.name;
                                break;
                            case 'DELETE_ITEM':
                                if (params.index !== undefined && items.value[params.index]) {
                                    items.value.splice(params.index, 1);
                                } else {
                                    resultEntry.status = 'error';
                                    resultEntry.message = '无效的索引';
                                }
                                break;
                            case 'UPDATE_ITEM':
                                if (params.index !== undefined && items.value[params.index]) {
                                    items.value[params.index] = { ...items.value[params.index], ...params.updates };
                                } else {
                                    resultEntry.status = 'error';
                                    resultEntry.message = '无效的索引';
                                }
                                break;
                            case 'SAVE_SCHEME':
                                saveToLocal();
                                break;
                            case 'LOAD_SCHEME':
                                if (params.id) loadScheme(params.id);
                                break;
                            case 'RESET_CONFIG':
                                config.value = JSON.parse(JSON.stringify(defaultConfig));
                                break;
                            case 'LOAD_DEMO':
                                loadDemo();
                                break;
                            case 'EXPORT_CSV':
                                exportCSV();
                                break;
                            case 'EXPORT_JSON':
                            case 'ADD_MATERIAL':
                                if (params.name && params.price) {
                                    const exists = config.value.materials.find(m => m.name === params.name);
                                    if (!exists) {
                                        config.value.materials.push({ name: params.name, price: params.price });
                                    } else {
                                        exists.price = params.price;
                                    }
                                }
                                break;
                            default:
                                resultEntry.status = 'error';
                                resultEntry.message = '未知命令: ' + cmd;
                        }
                    } catch (cmdErr) {
                        resultEntry.status = 'error';
                        resultEntry.message = cmdErr.message;
                    }
                    results.push(resultEntry);
                });
                
                const output = JSON.stringify(results, null, 2);
                scriptOutput.value = output;
                return results; // 返回执行结果供 AI 参考
            } catch (e) {
                alert('脚本执行失败: ' + e.message);
                return [{ status: 'error', message: e.message }];
            }
        };

        const exportJSON = () => {
            const data = {
                name: currentQuoteName.value,
                items: items.value,
                config: config.value,
                timestamp: new Date().toISOString()
            };
            const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `报价单_${currentQuoteName.value}.json`;
            a.click();
        };

        const exportCSV = () => {
            const headers = ['材料名称', '规格/数量', '单位', '单价', '总价', '备注'];
            const rows = items.value
                .filter(item => !item.hidden)
                .map(item => [
                    item.material,
                    item.spec,
                    item.unit || 'm²',
                    item.unitPrice,
                    (item.spec * item.unitPrice).toFixed(2),
                    item.remark || ''
                ]);

            // 添加合计行
            rows.push([]);
            rows.push(['材料合计', '', '', '', itemsTotal.value.toFixed(2), '']);
            rows.push(['人工费用', '', '', '', laborCost.value.toFixed(2), '']);
            rows.push(['运输费用', '', '', '', transportCost.value.toFixed(2), '']);
            rows.push(['最终总报价', '', '', '', grandTotal.value.toFixed(2), '']);

            // 构建 CSV 内容 (添加 BOM 以支持 Excel 中文)
            const csvContent = '\uFEFF' + [
                headers.join(','),
                ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(','))
            ].join('\n');

            const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `报价单_${currentQuoteName.value || '未命名'}_${new Date().toLocaleDateString()}.csv`;
            a.click();
            URL.revokeObjectURL(url);
        };

        const uploadToDoubao = async (fileBlob, fileName) => {
            const API_KEY = config.value.ai.apiKey;
            const BASE_URL = config.value.ai.baseUrl; // 假设是 .../api/v3
            
            // 1. 上传文件
            const formData = new FormData();
            formData.append('purpose', 'user_data');
            formData.append('file', fileBlob, fileName);

            const uploadResponse = await fetch(`${BASE_URL}/files`, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${API_KEY}` },
                body: formData
            });

            if (!uploadResponse.ok) {
                const err = await uploadResponse.json();
                throw new Error(`文件上传失败: ${JSON.stringify(err)}`);
            }

            const { id: fileId } = await uploadResponse.json();
            console.log('Doubao File Uploaded:', fileId);

            // 2. 轮询状态
            let status = 'waiting';
            let attempts = 0;
            const maxAttempts = 20;
            const successStates = ['processed', 'active'];

            while (!successStates.includes(status) && attempts < maxAttempts) {
                attempts++;
                const statusResponse = await fetch(`${BASE_URL}/files/${fileId}`, {
                    headers: { 'Authorization': `Bearer ${API_KEY}` }
                });
                const statusResult = await statusResponse.json();
                status = statusResult.status;
                console.log(`Doubao File Status (${attempts}):`, status);

                if (status === 'failed' || status === 'error') {
                    throw new Error(`文件处理失败: ${JSON.stringify(statusResult)}`);
                }
                if (!successStates.includes(status)) {
                    await new Promise(r => setTimeout(r, 2000));
                }
            }

            if (!successStates.includes(status)) {
                throw new Error('文件处理超时');
            }

            return fileId;
        };

        const callAI = async (customPrompt = null) => {
            if (!config.value.ai.apiKey) {
                alert('请先在系统配置中设置 AI API Key');
                showConfig.value = true;
                return;
            }
            
            const userMessage = customPrompt || aiMessage.value;
            if (!userMessage.trim() && pendingFiles.value.length === 0) return;

            aiLoading.value = true;
            
            // 复制当前待发送文件并清空原始队列
            const filesToSend = [...pendingFiles.value];
            pendingFiles.value = [];

            try {
                // 1. 处理附件
                let userContent = [];
                if (userMessage.trim()) {
                    userContent.push({ type: 'text', text: userMessage });
                }

                for (const attachment of filesToSend) {
                    if (attachment.file) {
                        // PDF 或其他文件
                        if (attachment.type === 'application/pdf' && config.value.ai.provider === 'doubao') {
                            aiMessage.value = `正在处理文件: ${attachment.name}...`;
                            const fileId = await uploadToDoubao(attachment.file, attachment.name);
                            userContent.push({
                                type: 'input_file',
                                file_id: fileId
                            });
                        } else if (attachment.data && attachment.type.startsWith('image/')) {
                            // 图片 (Base64)
                            userContent.push({
                                type: 'image_url',
                                image_url: { url: attachment.data }
                            });
                        } else {
                            // 其他文件暂存为文本描述
                            userContent.push({ type: 'text', text: `[附件: ${attachment.name}]` });
                        }
                    }
                }

                // 添加到对话历史
                chatHistory.value.push({ role: 'user', content: userContent });
                aiMessage.value = '';

                let loopCount = 0;
                const maxLoops = 5;

                while (loopCount < maxLoops) {
                    loopCount++;
                    
                    const systemPrompt = `你是一个专业的【标牌设施生产与工程报价】助手 Agent。
你的任务是协助用户完成标牌（如导览牌、信息栏、雕塑装置、发光字、精神堡垒等）的生产报价。

### 核心工作原则
1. **领域专业性**：你熟悉标牌生产工艺（焊接、烤漆、丝印、UV打印、发光模组安装等）和常用材料（不锈钢、铝板、亚克力、镀锌板、钢化玻璃等）。
2. **多轮推理与反馈**：
   - 如果用户上传了方案（PDF或图片），你必须先分析文件，识别出所有的标牌项及其材质、规格（长、宽、高/面积）。
   - 你应该先调用 GET_MATERIALS 获取系统库，然后将识别到的项与库内材料匹配。
   - 匹配后，使用 QUICK_ADD 录入。如果库内没有，则参考市场价使用 ADD_ITEM。
3. **库优先原则**：添加材料时，必须优先搜索系统材料库。只有在库中完全找不到合适材料时，才参考市场价格手动添加。
4. **结果导向**：最终必须调用 FINISH 指令告知用户任务完成情况，并简要总结录入的内容。

### 指令详解 (ACTION)
你必须输出一个 JSON 数组（放在 ACTION: 后面），包含以下指令：
- {"cmd": "GET_MATERIALS"}: 获取完整的材料库列表。
- {"cmd": "GET_ITEMS"}: 查看当前报价单中的所有项目。
- {"cmd": "QUICK_ADD", "params": {"name": "库内准确名称", "spec": 数值, "remark": "备注"}}: 数值通常指面积(m²)或数量。
- {"cmd": "ADD_ITEM", "params": {"material": "材料名称", "spec": 0, "unitPrice": 0, "remark": ""}}: 库里没有时参考市场价录入。
- {"cmd": "DELETE_ITEM", "params": {"index": 索引}}
- {"cmd": "UPDATE_ITEM", "params": {"index": 索引, "updates": {"spec": 10, "unitPrice": 100}}}
- {"cmd": "SET_NAME", "params": {"name": "项目方案名称"}}
- {"cmd": "SET_CONFIG", "params": {"labor": {"mode": "formula", "formula": "total * 0.15"}, "transport": {"mode": "percentage", "value": 0.08}}}: 修改全局配置，支持 fixed (固定值), percentage (百分比), formula (公式，如 "total * 0.1") 三种模式。
- {"cmd": "FINISH", "params": {"message": "总结性文字，告诉用户你完成了什么，识别到了哪些项"}}

### 交互协议
你必须严格遵守以下格式，不要输出多余的解释文字：
THOUGHT: <详细的思考过程。分析文件时，请列出你识别到的每一项及其参数。>
ACTION: [
  {"cmd": "...", "params": {...}},
  ...
]

### 当前环境
- 材料库内现有品种数: ${config.value.materials.length}
- 当前方案名称: "${currentQuoteName.value}"
- 已有报价项总数: ${items.value.length}
- 当前合计金额: ¥${grandTotal.value.toFixed(2)}

注意：请务必确保 ACTION 后面是一个合法的 JSON 数组。`;

                    const isDoubao = config.value.ai.provider === 'doubao';
                    const endpoint = isDoubao ? `${config.value.ai.baseUrl}/responses` : `${config.value.ai.baseUrl}/chat/completions`;
                    
                    let payload = {};
                    if (isDoubao) {
                        // Responses API 格式
                        payload = {
                            model: config.value.ai.model,
                            input: [
                                { role: 'system', content: [{ type: 'input_text', text: systemPrompt }] },
                                ...chatHistory.value.map(msg => ({
                                    role: msg.role,
                                    content: (Array.isArray(msg.content) ? msg.content : [{ type: 'text', text: msg.content }]).map(c => {
                                        if (c.type === 'text') return { type: 'input_text', text: c.text };
                                        if (c.type === 'input_file') return c; // 已经是 input_file 格式
                                        if (c.type === 'image_url') return c; // 豆包 responses 也支持 image_url
                                        return c;
                                    })
                                }))
                            ]
                        };
                    } else {
                        // Chat Completions 格式 (OpenAI 兼容)
                        payload = {
                            model: config.value.ai.model,
                            messages: [
                                { role: 'system', content: systemPrompt },
                                ...chatHistory.value.map(msg => ({
                                    role: msg.role,
                                    content: msg.content
                                }))
                            ],
                            temperature: 0.3
                        };
                    }

                    let content = '';
                    const response = await fetch(endpoint, {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${config.value.ai.apiKey}`
                        },
                        body: JSON.stringify(payload)
                    });

                    if (!response.ok) {
                        const errorData = await response.json();
                        throw new Error(errorData.error?.message || `API 请求失败 (${response.status})`);
                    }

                    const result = await response.json();
                    
                    if (isDoubao) {
                        // 从 Responses API 提取内容
                        const assistantMsg = result.output.find(o => o.type === 'message' && o.role === 'assistant');
                        if (assistantMsg && assistantMsg.content) {
                            const textContent = assistantMsg.content.find(c => c.type === 'output_text');
                            content = textContent ? textContent.text : '';
                        }
                    } else {
                        // 从 Chat Completions 提取内容
                        content = result.choices[0].message.content;
                    }
                    
                    chatHistory.value.push({ role: 'assistant', content });

                    const thoughtMatch = content.match(/THOUGHT:([\s\S]*?)(?=ACTION:|$)/i);
                    const actionMatch = content.match(/ACTION:([\s\S]*)/i);

                    if (thoughtMatch) {
                        currentThought.value = thoughtMatch[1].trim();
                    }

                    if (actionMatch) {
                        const jsonStr = actionMatch[1].match(/\[[\s\S]*\]/)?.[0] || actionMatch[1].trim();
                        try {
                            const commands = JSON.parse(jsonStr);
                            const executionResults = runScript(commands);
                            chatHistory.value.push({ 
                                role: 'user', 
                                content: [{ type: 'text', text: `指令执行结果: ${JSON.stringify(executionResults)}` }]
                            });

                            // 如果包含 FINISH 指令，则退出循环
                            if (commands.some(c => c.cmd === 'FINISH')) break;
                        } catch (e) {
                            chatHistory.value.push({ 
                                role: 'user', 
                                content: [{ type: 'text', text: `指令解析/执行失败: ${e.message}` }]
                            });
                        }
                    } else {
                        // 如果没有 ACTION，可能 AI 只是在回复文本
                        break;
                    }
                }
            } catch (e) {
                console.error('AI Call Error:', e);
                chatHistory.value.push({ role: 'assistant', content: `抱歉，处理请求时出错: ${e.message}` });
            } finally {
                aiLoading.value = false;
                aiMessage.value = '';
            }
        };

        const handleAiFileUpload = async (e) => {
            const files = Array.from(e.target.files);
            if (files.length === 0) return;

            for (const file of files) {
                // 如果是图片，先转为 Base64 预览
                if (file.type.startsWith('image/')) {
                    const reader = new FileReader();
                    reader.onload = (rev) => {
                        pendingFiles.value.push({
                            name: file.name,
                            type: file.type,
                            data: rev.target.result,
                            file: file // 保留原始文件对象
                        });
                    };
                    reader.readAsDataURL(file);
                } else {
                    // PDF 等其他文件
                    pendingFiles.value.push({
                        name: file.name,
                        type: file.type,
                        file: file
                    });
                }
            }
            
            e.target.value = ''; // 清空 input 以便下次选择
        };

        const removePendingFile = (index) => {
            pendingFiles.value.splice(index, 1);
        };

        const uploadScheme = async () => {
            console.log('uploadScheme triggered');
            const schemeSummary = {
                name: currentQuoteName.value,
                items: items.value,
                total: grandTotal.value,
                materials_in_library: config.value.materials.length
            };
            
            const prompt = `这是我当前的报价方案数据：\n${JSON.stringify(schemeSummary, null, 2)}\n\n请分析这个方案，并根据你的专业建议进行优化（例如补充漏掉的材料、调整不合理的单价等）。请直接输出优化指令脚本。`;
            
            aiMessage.value = "正在分析当前方案...";
            await callAI(prompt);
        };

        const clearChat = () => {
            chatHistory.value = [];
            currentThought.value = '';
            scriptOutput.value = '';
        };

        // 辅助函数：解析 AI 消息中的内容
        const parseThought = (content) => {
            const match = content.match(/THOUGHT:([\s\S]*?)(?=ACTION:|$)/i);
            return match ? match[1].trim() : '';
        };

        const parseActionCount = (content) => {
            return (content.match(/\{/g) || []).length;
        };

        const parseFinishMessage = (content) => {
            const match = content.match(/"message":\s*"(.*?)"/);
            return match ? match[1] : '';
        };

        const generateMarketVersion = async () => {
            if (items.value.length === 0) {
                alert('当前报价单为空，无法生成市价版本');
                return;
            }

            if (!config.value.ai.apiKey) {
                alert('请先在系统配置中设置 AI API Key');
                showConfig.value = true;
                return;
            }

            if (!confirm(`将基于当前 ${items.value.length} 项报价生成市场参考版本，并保存为新方案。是否继续？`)) {
                return;
            }

            marketSearching.value = true;
            try {
                const itemsData = items.value.map(item => ({
                    material: item.material,
                    spec: item.spec,
                    unitPrice: item.unitPrice,
                    remark: item.remark
                }));

                const systemPrompt = `你是一个专业的建材与工程造价专家。请分析以下报价单中的材料，并给出当前的市场参考价。
要求：
1. 保持项的数量和顺序不变。
2. 为每一项提供合理且偏保守的市场参考单价（单位：元）。
3. 如果某项包含施工费或备注，请综合考虑。
4. 必须以 JSON 数组格式返回，格式如下：
[
  {"material": "材料名", "spec": 规格数值, "unitPrice": 市场参考单价, "remark": "原备注 + (市价说明)"},
  ...
]
不要返回任何其他文字。`;

                const endpoint = config.value.ai.provider === 'doubao' 
                    ? `${config.value.ai.baseUrl}/responses` 
                    : `${config.value.ai.baseUrl}/chat/completions`;
                
                let payload = {};
                if (config.value.ai.provider === 'doubao') {
                    payload = {
                        model: config.value.ai.model,
                        input: [
                            { role: 'system', content: [{ type: 'input_text', text: systemPrompt }] },
                            { role: 'user', content: [{ type: 'input_text', text: `报价单内容：\n${JSON.stringify(itemsData, null, 2)}` }] }
                        ]
                    };
                } else {
                    payload = {
                        model: config.value.ai.model,
                        messages: [
                            { role: 'system', content: systemPrompt },
                            { role: 'user', content: `报价单内容：\n${JSON.stringify(itemsData, null, 2)}` }
                        ],
                        temperature: 0.3
                    };
                }

                const response = await fetch(endpoint, {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${config.value.ai.apiKey}`
                    },
                    body: JSON.stringify(payload)
                });

                const result = await response.json();
                if (!response.ok) throw new Error(result.error?.message || 'AI 请求失败');

                let content = '';
                if (config.value.ai.provider === 'doubao') {
                    const assistantMsg = result.output.find(o => o.type === 'message' && o.role === 'assistant');
                    content = assistantMsg?.content.find(c => c.type === 'output_text')?.text || '';
                } else {
                    content = result.choices[0].message.content;
                }

                const jsonStr = content.replace(/```json|```/g, '').trim();
                const marketItems = JSON.parse(jsonStr);

                // 创建新方案
                const newSchemeName = `${currentQuoteName.value}（市价）`;
                const newSchemeData = {
                    id: Date.now().toString(),
                    name: newSchemeName,
                    items: marketItems.map(item => ({ ...item, showDropdown: false, hidden: false })),
                    config: JSON.parse(JSON.stringify(config.value)),
                    timestamp: new Date().toLocaleString()
                };

                schemes.value.push(newSchemeData);
                persistSchemes();
                
                // 加载新生成的方案
                loadScheme(newSchemeData.id);
                alert(`市价版本已生成并切换至新方案：${newSchemeName}`);

            } catch (err) {
                alert('生成市价版本失败: ' + err.message);
                console.error(err);
            } finally {
                marketSearching.value = false;
            }
        };

        onMounted(() => {
            const observer = new IntersectionObserver(([entry]) => {
                isFooterDocked.value = entry.isIntersecting;
            }, { 
                threshold: 0,
                rootMargin: '0px 0px -10px 0px' // 稍微提前一点触发
            });
            
            const sentinel = document.getElementById('bottom-sentinel');
            if (sentinel) observer.observe(sentinel);

            // 点击外部关闭方案列表
            window.addEventListener('click', () => {
                showSchemeList.value = false;
            });
        });

        return {
            items, currentQuoteName, showConfig, showScript, showAI, scriptOutput,
            config, configText, configError, scriptText, exampleScript,
            aiLoading, aiMessage, chatHistory, currentThought, pendingFiles, removePendingFile, callAI, uploadScheme, clearChat,
            toggleItemVisibility, isFooterDocked, showSchemeList,
            parseThought, parseActionCount, parseFinishMessage,
            itemsTotal, laborCost, transportCost, grandTotal, materialPercent, laborPercent, transportPercent,
            addItem, removeItem, applyConfig, resetConfig, runScript, saveToLocal, exportJSON, exportCSV,
            importScheme, importExcel, selectMaterial, filteredMaterials, closeDropdown,
            schemes, currentSchemeId, loadScheme, createNewScheme, deleteScheme,
            handleAiFileUpload, associateConfigFile, configFileHandle,
            marketSearching, generateMarketVersion
        };
    }
}).mount('#app');
