/**
 * 托盘天平虚拟仿真核心逻辑
 * 严格遵循人教版八年级物理《6.1 质量》教学设计
 * 步骤：1.放 -> 2.拨 -> 3.调 -> 4.称 -> 5.读 -> 6.整
 */

// 预设被测物体库（真实物理质量值）
const OBJECT_CATALOG = {
    eraser: { name: '橡皮擦', mass: 15.6, color: '#f43f5e', shape: 'eraser' },
    pencil: { name: '铅笔', mass: 8.4, color: '#eab308', shape: 'pencil' },
    block:  { name: '金属块', mass: 78.4, color: '#64748b', shape: 'block' },
    beaker: { name: '空烧杯', mass: 28.0, color: '#38bdf8', shape: 'beaker' }
};

// 标准砝码盒配置
const INITIAL_WEIGHTS = [
    { id: 'w100', mass: 100, inPan: false },
    { id: 'w50',  mass: 50,  inPan: false },
    { id: 'w20a', mass: 20,  inPan: false },
    { id: 'w20b', mass: 20,  inPan: false },
    { id: 'w10',  mass: 10,  inPan: false },
    { id: 'w5',   mass: 5,   inPan: false }
];

// 仿真系统全局状态
let state = {
    step: 1,                  // 当前教学步骤 1~6
    mode: 'solid',            // 'solid' 固体 | 'liquid' 液体
    isReversed: false,        // false: 正常“左物右码” | true: 放反“左码右物”
    tool: 'hand',             // 'hand' 徒手 | 'tweezers' 镊子
    isLevel: false,           // 步骤1：是否已放平在水平桌面
    riderMass: 1.6,           // 游码位置 (故意初始不为0，考查学生“二拨”游码归零!)
    nutOffset: -2.4,          // 平衡螺母等效偏置质量 (初始左侧偏重，需要向右调螺母)
    isBalancedBeforeMeasure: false, // 称量前是否已完成调平
    currentObject: null,      // 被测物体 key
    waterMass: 0,             // 液体模式下烧杯内的水质量
    weights: JSON.parse(JSON.stringify(INITIAL_WEIGHTS)),
    records: [],              // 实验数据记录
    savedM0: null             // 液体测量时记录的空杯质量
};

// 切换“左物右码”与“左码右物（放反）”模式
function setPlacementOrder(reversed) {
    if (state.isReversed === reversed) return;
    state.isReversed = reversed;

    if (reversed) {
        showFeedback(
            'info',
            '已切换为【易错探究：左码右物（放反了）】',
            '此时左盘放砝码、右盘放物体，游码仍相当于向右盘加质量！平衡时 m砝 = m物 + m游，读数请用【m物 = m砝 - m游】计算。'
        );
    } else {
        showFeedback(
            'info',
            '已切换为【规范放置：左物右码】',
            '遵循“左物右码”规范：被测物体放左盘，砝码放右盘，物体质量 m物 = m砝 + m游。'
        );
    }
    updatePhysicsAndUI();
}

// 六步规范元数据
const STEPS_INFO = [
    { num: 1, short: '一放', title: '一放（放置水平）', desc: '把托盘天平放在水平台面上，保证重力方向与横梁垂直。' },
    { num: 2, short: '二拨', title: '二拨（游码归零）', desc: '用【专用镊子】把游码移到标尺左端的“0”刻度线处（游码左侧对齐零线）。' },
    { num: 3, short: '三调', title: '三调（调节平衡）', desc: '调节横梁上的平衡螺母（口诀：左偏右调，右偏左调），使指针指在分度盘中线处。' },
    { num: 4, short: '四称', title: '四称（左物右码）', desc: '物体放左盘；用【镊子】按“先大后小”顺序向另右盘试加砝码，再移动游码直到平衡。' },
    { num: 5, short: '五读', title: '五读（读取质量）', desc: '物体质量 = 右盘砝码总质量 + 游码左端在标尺上所对应的刻度值。' },
    { num: 6, short: '六整', title: '六整（整理器材）', desc: '测量完毕，取下被测物体，用镊子将砝码放回砝码盒，把游码拨回零刻度线处。' }
];

// 初始化渲染
window.onload = function() {
    renderStepBar();
    renderRulerTicks();
    renderWeightBox();
    initCanvasInteractions();
    updatePhysicsAndUI();
};

// 屏幕坐标转目标SVG元素局部坐标（自动适配缩放、响应式和横梁旋转角度）
function clientToLocalSvg(element, clientX, clientY) {
    const svg = element.ownerSVGElement || element;
    const pt = svg.createSVGPoint();
    pt.x = clientX;
    pt.y = clientY;
    const ctm = element.getScreenCTM();
    if (ctm) {
        return pt.matrixTransform(ctm.inverse());
    }
    return { x: 0, y: 0 };
}

// 绑定托盘天平画布直接交互（游码拖动、平衡螺母拖动/点击、放大标尺拖动）
function initCanvasInteractions() {
    const beamGroup = document.getElementById('beamGroup');
    const riderGroup = document.getElementById('riderGroup');
    const rulerHitArea = document.getElementById('rulerHitArea');
    const zoomRulerSvg = document.getElementById('zoomRulerSvg');
    const leftNut = document.getElementById('leftNutGroup');
    const rightNut = document.getElementById('rightNutGroup');

    let activeDrag = null; // { type: 'rider' | 'zoomRider' | 'nut', startClientX, lastStepClientX, moved, localX }

    function updateRiderFromMainX(localX) {
        let rawMass = ((localX - 250) / 300) * 5.0;
        rawMass = Math.max(0, Math.min(5.0, rawMass));
        const snapped = Math.round(rawMass / 0.2) * 0.2;
        const finalMass = Math.round(snapped * 10) / 10;
        if (finalMass !== state.riderMass) {
            state.riderMass = finalMass;
            if (state.step === 2 && state.riderMass === 0) {
                state.step = 3;
                renderStepBar();
                showFeedback('info', '第三步：三调（调节平衡螺母）', '游码已归零！现在请观察指针偏转方向，直接拖动或点击平衡螺母使横梁水平平衡。');
            }
            updatePhysicsAndUI();
        }
    }

    function updateRiderFromZoomX(localX) {
        let rawMass = ((localX - 40) / 520) * 5.0;
        rawMass = Math.max(0, Math.min(5.0, rawMass));
        const snapped = Math.round(rawMass / 0.2) * 0.2;
        const finalMass = Math.round(snapped * 10) / 10;
        if (finalMass !== state.riderMass) {
            state.riderMass = finalMass;
            if (state.step === 2 && state.riderMass === 0) {
                state.step = 3;
                renderStepBar();
                showFeedback('info', '第三步：三调（调节平衡螺母）', '游码已归零！现在请调节平衡螺母使指针指在分度盘中线处。');
            }
            updatePhysicsAndUI();
        }
    }

    // 1. 主横梁游码与标尺直接拖动
    function startMainRiderDrag(e) {
        e.stopPropagation();
        if (!state.isLevel) {
            showFeedback('error', '操作错误', '请先点击天平将其放置在水平桌面上！');
            return;
        }
        if (state.tool !== 'tweezers') {
            showFeedback('error', '操作不规范：请使用镊子！', '拨动游码必须使用【专用镊子】，禁止用手直接接触游码！请先在上方切换为“专用镊子”。');
            return;
        }
        activeDrag = { type: 'rider' };
        try {
            if (e.currentTarget && e.currentTarget.setPointerCapture) {
                e.currentTarget.setPointerCapture(e.pointerId);
            }
        } catch (_) {}
        const pt = clientToLocalSvg(beamGroup, e.clientX, e.clientY);
        updateRiderFromMainX(pt.x);
    }

    riderGroup.addEventListener('pointerdown', startMainRiderDrag);
    rulerHitArea.addEventListener('pointerdown', startMainRiderDrag);

    // 2. 底部放大标尺游码直接拖动
    zoomRulerSvg.addEventListener('pointerdown', function(e) {
        if (!state.isLevel) {
            showFeedback('error', '操作错误', '请先将天平放置在水平桌面上！');
            return;
        }
        if (state.tool !== 'tweezers') {
            showFeedback('error', '操作不规范：请使用镊子！', '拨动游码必须使用【专用镊子】，请先切换为镊子工具！');
            return;
        }
        activeDrag = { type: 'zoomRider' };
        try {
            if (zoomRulerSvg.setPointerCapture) {
                zoomRulerSvg.setPointerCapture(e.pointerId);
            }
        } catch (_) {}
        const pt = clientToLocalSvg(zoomRulerSvg, e.clientX, e.clientY);
        updateRiderFromZoomX(pt.x);
    });

    // 3. 左右平衡螺母直接拖动或点击微调
    function setupNutInteraction(nutEl) {
        nutEl.addEventListener('pointerdown', function(e) {
            e.stopPropagation();
            const localPt = clientToLocalSvg(nutEl, e.clientX, e.clientY);
            activeDrag = {
                type: 'nut',
                startClientX: e.clientX,
                lastStepClientX: e.clientX,
                moved: false,
                localX: localPt.x
            };
            try {
                if (nutEl.setPointerCapture) {
                    nutEl.setPointerCapture(e.pointerId);
                }
            } catch (_) {}
        });
    }
    setupNutInteraction(leftNut);
    setupNutInteraction(rightNut);

    // 全局指针移动与释放监听
    window.addEventListener('pointermove', function(e) {
        if (!activeDrag) return;
        if (activeDrag.type === 'rider') {
            const pt = clientToLocalSvg(beamGroup, e.clientX, e.clientY);
            updateRiderFromMainX(pt.x);
        } else if (activeDrag.type === 'zoomRider') {
            const pt = clientToLocalSvg(zoomRulerSvg, e.clientX, e.clientY);
            updateRiderFromZoomX(pt.x);
        } else if (activeDrag.type === 'nut') {
            const deltaX = e.clientX - activeDrag.lastStepClientX;
            if (Math.abs(deltaX) >= 14) {
                activeDrag.moved = true;
                activeDrag.lastStepClientX = e.clientX;
                adjustNut(deltaX > 0 ? 1 : -1);
            }
        }
    });

    window.addEventListener('pointerup', function(e) {
        document.body.classList.remove('tweezers-pinching');
        if (!activeDrag) return;
        if (activeDrag.type === 'nut' && !activeDrag.moved) {
            // 未产生拖动距离，视为点击：点击螺母左侧向左调，点击右侧向右调
            adjustNut(activeDrag.localX < 0 ? -1 : 1);
        }
        activeDrag = null;
    });

    window.addEventListener('pointerdown', function() {
        if (state.tool === 'tweezers') {
            document.body.classList.add('tweezers-pinching');
        }
    });

    window.addEventListener('pointercancel', function() {
        document.body.classList.remove('tweezers-pinching');
        activeDrag = null;
    });
}

// 渲染顶部“一放、二拨、三调、四称、五读、六整”六步规范进度条
function renderStepBar() {
    const bar = document.getElementById('stepBar');
    bar.innerHTML = STEPS_INFO.map(s => {
        const isCurrent = s.num === state.step;
        const isDone = s.num < state.step;
        let cls = 'p-2 rounded-lg border text-left transition ';
        if (isCurrent) {
            cls += 'bg-blue-600 border-blue-700 text-white shadow-sm';
        } else if (isDone) {
            cls += 'bg-emerald-50 border-emerald-300 text-emerald-800';
        } else {
            cls += 'bg-slate-50 border-slate-200 text-slate-500';
        }
        const badge = isDone ? '✓' : s.num;
        return `
            <div class="${cls}">
                <div class="flex items-center justify-between text-xs font-bold">
                    <span>${badge}. ${s.short}</span>
                    ${isCurrent ? '<span class="text-[10px] bg-white/20 px-1.5 rounded">进行中</span>' : ''}
                </div>
                <div class="text-[10px] mt-0.5 truncate opacity-90">${s.title.replace(/^.+（|）$/g, '')}</div>
            </div>
        `;
    }).join('');

    const currentInfo = STEPS_INFO.find(s => s.num === state.step) || STEPS_INFO[0];
    document.getElementById('stepBadge').textContent = `步骤 ${state.step} / 6`;
    document.getElementById('feedbackTitle').textContent = `当前步骤：${currentInfo.title}`;
}

// 渲染主横梁标尺刻度 (0 ~ 5g, 分度值 0.2g)
function renderRulerTicks() {
    const ticksGroup = document.getElementById('rulerTicks');
    let svgHtml = '';
    for (let i = 0; i <= 25; i++) {
        const x = 250 + i * 12; // 300px 对应 5g，每 0.2g 为 12px
        const isMajor = i % 5 === 0;
        const y1 = 203;
        const y2 = isMajor ? 211 : 208;
        svgHtml += `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="#1e293b" stroke-width="${isMajor ? 1.3 : 0.8}"/>`;
        if (isMajor) {
            const label = i === 25 ? '5g' : (i / 5);
            svgHtml += `<text x="${x}" y="217.5" font-size="7.5" fill="#0f172a" text-anchor="middle" font-weight="bold">${label}</text>`;
        }
    }
    ticksGroup.innerHTML = svgHtml;
}

// 渲染底部高清放大标尺及游码位置
function renderZoomRuler() {
    const zoomSvg = document.getElementById('zoomRulerSvg');
    let html = `<rect x="20" y="24" width="560" height="32" rx="4" fill="#f8fafc" stroke="#475569" stroke-width="1.5"/>`;
    for (let i = 0; i <= 25; i++) {
        const x = 40 + i * 20.8; // 520px 对应 5g
        const isMajor = i % 5 === 0;
        const y1 = 24;
        const y2 = isMajor ? 41 : 34;
        html += `<line x1="${x}" y1="${y1}" x2="${x}" y2="${y2}" stroke="#0f172a" stroke-width="${isMajor ? 2 : 1.1}"/>`;
        if (isMajor) {
            const label = i === 25 ? '5g' : (i / 5);
            html += `<text x="${x}" y="53" font-size="11" fill="#0f172a" text-anchor="middle" font-weight="bold">${label}</text>`;
        }
    }
    // 游码滑块（左侧对齐刻度线）
    const riderX = 40 + (state.riderMass / 5.0) * 520;
    html += `
        <g transform="translate(${riderX}, 6)" pointer-events="none">
            <rect x="0" y="6" width="26" height="34" rx="3" fill="#2563eb" fill-opacity="0.88" stroke="#1e3a8a" stroke-width="1.5"/>
            <line x1="0" y1="0" x2="0" y2="52" stroke="#ef4444" stroke-width="2.5"/>
            <text x="13" y="27" font-size="10" fill="#ffffff" text-anchor="middle" font-weight="bold">游码</text>
            <text x="32" y="16" font-size="10" fill="#93c5fd" font-weight="bold">◀ 左侧对齐: ${state.riderMass.toFixed(1)}g</text>
        </g>
    `;
    zoomSvg.innerHTML = html;
}

// 渲染右侧砝码盒
function renderWeightBox() {
    const container = document.getElementById('weightBoxContainer');
    container.innerHTML = state.weights.map(w => {
        const disabledCls = w.inPan
            ? 'bg-slate-100 border-dashed border-slate-300 text-slate-400'
            : 'bg-amber-50 hover:bg-amber-100 border-amber-400 text-amber-900 shadow-sm';
        return `
            <button onclick="toggleWeight('${w.id}')" class="p-1.5 rounded-lg border text-center transition flex flex-col items-center justify-center ${disabledCls}">
                <div class="w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${w.inPan ? 'bg-slate-200 text-slate-400' : 'bg-amber-400 text-amber-950'}">
                    砝
                </div>
                <span class="text-xs font-bold font-mono mt-1">${w.mass}g</span>
                <span class="text-[9px] mt-0.5">${w.inPan ? '在盘中' : '点击夹取'}</span>
            </button>
        `;
    }).join('');
}

// 统一提示横幅更新函数（严禁使用 alert）
let toastTimer = null;
function showFeedback(type, title, text) {
    const banner = document.getElementById('feedbackBanner');
    const icon = document.getElementById('feedbackIcon');
    const titleEl = document.getElementById('feedbackTitle');
    const textEl = document.getElementById('feedbackText');
    const toast = document.getElementById('floatingToast');
    const toastText = document.getElementById('floatingToastText');
    const tweezersBtn = document.getElementById('toolTweezersBtn');

    banner.className = 'border-l-4 p-3 rounded-r-lg flex items-start justify-between gap-3 shadow-sm transition-all ';
    if (type === 'error') {
        banner.className += 'bg-rose-50 border-rose-600';
        icon.textContent = '⚠️';
        titleEl.className = 'font-bold text-sm text-rose-900';
        textEl.className = 'text-xs sm:text-sm text-rose-800 mt-0.5';

        // 同步弹出醒目浮动提示，避免页面滚动时遗漏错误原因
        if (toast && toastText) {
            toastText.textContent = `${title}：${text}`;
            toast.classList.remove('hidden');
            toast.classList.add('flex');
            clearTimeout(toastTimer);
            toastTimer = setTimeout(() => {
                toast.classList.add('hidden');
                toast.classList.remove('flex');
            }, 3400);
        }
        // 若因未切换镊子导致操作受阻，高亮脉冲提示“专用镊子”按钮
        if (tweezersBtn && state.tool !== 'tweezers' && (title.includes('镊子') || text.includes('镊子'))) {
            tweezersBtn.classList.add('guide-highlight', 'border-blue-500', 'text-blue-700');
        }
    } else if (type === 'success') {
        banner.className += 'bg-emerald-50 border-emerald-600';
        icon.textContent = '✅';
        titleEl.className = 'font-bold text-sm text-emerald-900';
        textEl.className = 'text-xs sm:text-sm text-emerald-800 mt-0.5';
    } else {
        banner.className += 'bg-blue-50 border-blue-600';
        icon.textContent = '💡';
        titleEl.className = 'font-bold text-sm text-blue-900';
        textEl.className = 'text-xs sm:text-sm text-blue-800 mt-0.5';
    }
    titleEl.textContent = title;
    textEl.textContent = text;
}

// 步骤1：将天平放平在水平桌面上
function placeOnLevelTable() {
    if (state.isLevel) {
        showFeedback('info', '天平已放平', '天平已经平稳放置在水平实验台面上，请进行下一步：用镊子将游码归零。');
        return;
    }
    state.isLevel = true;
    if (state.step === 1) {
        state.step = 2;
        renderStepBar();
    }
    showFeedback('success', '第一步完成：一放（放置水平）', '天平已平稳放置！接下来请切换为【专用镊子】，将游码拨到标尺左端的“0”刻度线处。');
    updatePhysicsAndUI();
}

// 点击天平画布空白处（未放平时快捷放平）
function handleCanvasClick() {
    if (!state.isLevel) {
        placeOnLevelTable();
    }
}

// 步骤2/4/6：移动游码
function moveRider(delta) {
    if (!state.isLevel) {
        showFeedback('error', '操作错误', '请先将天平放置在水平桌面上！');
        return;
    }
    if (state.tool !== 'tweezers') {
        showFeedback('error', '操作不规范：请使用镊子！', '拨动游码必须使用【专用镊子】，禁止用手直接接触游码！请先点击上方“专用镊子”。');
        return;
    }
    const next = Math.round((state.riderMass + delta) / 0.2) * 0.2;
    state.riderMass = Math.max(0, Math.min(5.0, Math.round(next * 10) / 10));

    if (state.step === 2 && state.riderMass === 0) {
        state.step = 3;
        renderStepBar();
        showFeedback('success', '第二步完成：二拨（游码归零）', '游码左侧已对齐零刻度线！现在请进行第三步：调节平衡螺母使指针指在分度盘中线处。');
    }
    updatePhysicsAndUI();
}

function zeroRider() {
    if (!state.isLevel) {
        showFeedback('error', '操作错误', '请先将天平放置在水平桌面上！');
        return;
    }
    if (state.tool !== 'tweezers') {
        showFeedback('error', '操作不规范：请使用镊子！', '拨动游码必须使用【专用镊子】，请先在上方切换为“专用镊子”。');
        return;
    }
    state.riderMass = 0;
    if (state.step === 2) {
        state.step = 3;
        renderStepBar();
        showFeedback('success', '第二步完成：二拨（游码归零）', '游码已归零！现在请观察分度盘指针偏转方向，调节平衡螺母使横梁水平平衡。');
    } else {
        showFeedback('info', '游码已归零', '游码左侧已与标尺零刻度线对齐（0.0g）。');
    }
    updatePhysicsAndUI();
}

function onSliderMove(val) {
    const slider = document.getElementById('riderSlider');
    if (!state.isLevel) {
        slider.value = state.riderMass;
        showFeedback('error', '操作错误', '请先将天平放置在水平桌面上！');
        return;
    }
    if (state.tool !== 'tweezers') {
        slider.value = state.riderMass;
        showFeedback('error', '操作不规范：请使用镊子！', '拨动游码必须使用【专用镊子】，请先切换为镊子工具！');
        return;
    }
    state.riderMass = Math.round(parseFloat(val) * 10) / 10;
    if (state.step === 2 && state.riderMass === 0) {
        state.step = 3;
        renderStepBar();
        showFeedback('success', '第二步完成：二拨（游码归零）', '游码已归零！现在请调节平衡螺母使横梁水平平衡。');
    }
    updatePhysicsAndUI();
}

// 步骤3：调节平衡螺母
function adjustNut(dir) {
    if (!state.isLevel) {
        showFeedback('error', '操作错误', '请先将天平放在水平桌面上！');
        return;
    }
    if (state.step >= 4 || state.currentObject !== null || state.weights.some(w => w.inPan)) {
        showFeedback('error', '严禁在称量过程中调节平衡螺母！', '平衡螺母只能在称量前调平使用。称量物体时，应通过增减砝码或移动游码使天平平衡！');
        return;
    }
    if (state.riderMass !== 0) {
        showFeedback('error', '遗漏关键步骤：游码未归零！', '调节平衡螺母前，必须先用镊子将游码移到标尺左端的“0”刻度线处！');
        return;
    }

    state.nutOffset = Math.max(-4.8, Math.min(4.8, Math.round((state.nutOffset + dir * 0.4) * 10) / 10));
    updatePhysicsAndUI();

    if (Math.abs(state.nutOffset) < 0.05) {
        state.nutOffset = 0;
        state.isBalancedBeforeMeasure = true;
        if (state.step === 3) {
            state.step = 4;
            renderStepBar();
        }
        showFeedback('success', '第三步完成：三调（横梁水平平衡）', '指针已指在分度盘中线处！现在请进行第四步：将被测物体放入托盘，用镊子按“先大后小”顺序试加砝码并调节游码。');
    } else {
        const dirHint = state.nutOffset < 0
            ? '当前指针偏左（左侧偏重），请继续【向右调】平衡螺母。'
            : '当前指针偏右（右侧偏重），请继续【向左调】平衡螺母。';
        showFeedback('info', '正在调节平衡螺母...', dirHint);
    }
}

// 切换固体/液体测量模式
function switchMode(newMode) {
    state.mode = newMode;
    const solidBtn = document.getElementById('modeSolidBtn');
    const liquidBtn = document.getElementById('modeLiquidBtn');
    const solidBox = document.getElementById('solidObjectsBox');
    const liquidBox = document.getElementById('liquidObjectsBox');
    const solidInput = document.getElementById('solidInputArea');
    const liquidInput = document.getElementById('liquidInputArea');

    if (newMode === 'solid') {
        solidBtn.className = 'p-2 rounded-lg border-2 border-blue-600 bg-blue-50 text-blue-900 text-left transition';
        liquidBtn.className = 'p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-left transition';
        solidBox.classList.remove('hidden');
        liquidBox.classList.add('hidden');
        solidInput.classList.remove('hidden');
        liquidInput.classList.add('hidden');
    } else {
        liquidBtn.className = 'p-2 rounded-lg border-2 border-blue-600 bg-blue-50 text-blue-900 text-left transition';
        solidBtn.className = 'p-2 rounded-lg border border-slate-200 hover:bg-slate-50 text-slate-700 text-left transition';
        liquidBox.classList.remove('hidden');
        solidBox.classList.add('hidden');
        liquidInput.classList.remove('hidden');
        solidInput.classList.add('hidden');
    }

    state.currentObject = null;
    state.waterMass = 0;
    state.weights.forEach(w => w.inPan = false);
    if (state.isBalancedBeforeMeasure) {
        state.riderMass = 0;
        state.step = 4;
        renderStepBar();
    }
    showFeedback(
        'info',
        newMode === 'solid' ? '已切换至【实验一：测固体质量】' : '已切换至【实验二：测液体质量】',
        newMode === 'solid'
            ? '请选择橡皮擦、铅笔或金属块进行测量。'
            : '液体不能直接倒入托盘，请先放【空烧杯】测出 m₀，再倒入水测出总质量 m总。'
    );
    updatePhysicsAndUI();
}

// 固体模式：放取被测物体到对应托盘
function toggleObject(objKey) {
    if (!state.isLevel) {
        showFeedback('error', '操作错误', '请先将天平放置在水平桌面上！');
        return;
    }
    if (!state.isBalancedBeforeMeasure) {
        showFeedback('error', '操作顺序错误', '天平尚未完成“二拨（游码归零）”和“三调（调节平衡螺母）”，请先将空载天平调平后再放置物体！');
        return;
    }

    const objPanText = state.isReversed ? '右盘（⚠️放反）' : '左盘';
    const weightPanText = state.isReversed ? '左盘' : '右盘';

    if (state.currentObject === objKey) {
        state.currentObject = null;
        showFeedback('info', '已取下物体', `已将${OBJECT_CATALOG[objKey].name}从${objPanText}取下。`);
    } else {
        state.currentObject = objKey;
        state.waterMass = 0;
        const formulaTip = state.isReversed
            ? '当前为【左码右物】，平衡后请按 m物 = m砝 - m游 计算质量！'
            : '按“先大后小”原则向右侧托盘试加砝码，再微调游码使天平平衡。';
        showFeedback('info', `已将【${OBJECT_CATALOG[objKey].name}】放入${objPanText}`, `请切换为【专用镊子】，向${weightPanText}试加砝码。${formulaTip}`);
    }
    updatePhysicsAndUI();
}

// 液体模式：放取空烧杯
function toggleBeaker() {
    if (!state.isLevel) {
        showFeedback('error', '操作错误', '请先将天平放置在水平桌面上！');
        return;
    }
    if (!state.isBalancedBeforeMeasure) {
        showFeedback('error', '操作顺序错误', '请先完成游码归零和调节平衡螺母，使空载天平平衡后再放烧杯！');
        return;
    }

    const objPanText = state.isReversed ? '右盘（⚠️放反）' : '左盘';

    if (state.currentObject === 'beaker') {
        state.currentObject = null;
        state.waterMass = 0;
        showFeedback('info', '已取下烧杯', `已将烧杯从${objPanText}取下。`);
    } else {
        state.currentObject = 'beaker';
        state.waterMass = 0;
        const formulaTip = state.isReversed ? '（注意当前左码右物，m₀ = m砝 - m游）' : '';
        showFeedback('info', `已将空烧杯放入${objPanText}`, `第一步：请先用砝码和游码测出空烧杯的质量 m₀${formulaTip}，并在右下角填写 m₀。`);
    }
    updatePhysicsAndUI();
}

// 液体模式：向烧杯中倒入水
function pourWater() {
    if (!state.isLevel || !state.isBalancedBeforeMeasure) {
        showFeedback('error', '操作顺序错误', '请先完成天平调平！');
        return;
    }
    const objPanText = state.isReversed ? '右盘' : '左盘';
    if (state.currentObject !== 'beaker') {
        showFeedback('error', '严禁将水直接倒在托盘上！', `潮湿的物体和液体不能直接放在天平托盘中（会腐蚀托盘）。请先将【空烧杯】放在${objPanText}中！`);
        return;
    }
    if (state.waterMass > 0) {
        showFeedback('info', '烧杯中已有水', '请继续增减砝码或调节游码，测出烧杯和水的总质量 m总。');
        return;
    }
    state.waterMass = 46.4; // 烧杯 28.0g + 水 46.4g = 74.4g
    showFeedback('info', '已向烧杯中倒入待测水', '第二步：请用镊子按“先大后小”顺序增加砝码并调节游码，测出烧杯和水的总质量 m总，然后计算水的质量 m = m总 - m₀。');
    updatePhysicsAndUI();
}

// 点击托盘上的被测物体直接取下
function handlePanObjectClick(event) {
    event.stopPropagation();
    if (!state.currentObject) return;
    if (state.mode === 'liquid') {
        toggleBeaker();
    } else {
        toggleObject(state.currentObject);
    }
}

// 夹取或取下砝码（严格校验镊子与“先大后小”原则）
function toggleWeight(id) {
    if (!state.isLevel) {
        showFeedback('error', '操作错误', '请先将天平放置在水平桌面上！');
        return;
    }
    if (!state.isBalancedBeforeMeasure) {
        showFeedback('error', '操作顺序错误', '请先完成游码归零和调节平衡螺母，调平后再加减砝码！');
        return;
    }
    if (state.tool !== 'tweezers') {
        showFeedback('error', '严禁徒手接触砝码！', '手上的汗液和油脂会沾污砝码导致生锈、质量变大，影响测量准确性！请先切换为【专用镊子】。');
        return;
    }

    const weight = state.weights.find(w => w.id === id);
    if (!weight) return;

    if (!weight.inPan) {
        if (!state.currentObject) {
            const objPanText = state.isReversed ? '右盘' : '左盘';
            const weightPanText = state.isReversed ? '左盘' : '右盘';
            showFeedback('error', `${objPanText}未放被测物体`, `请先将被测物体放在${objPanText}，再向${weightPanText}添加砝码。`);
            return;
        }
        const currentWeightsSum = state.weights.reduce((acc, w) => acc + (w.inPan ? w.mass : 0), 0);
        const objectMass = OBJECT_CATALOG[state.currentObject].mass + state.waterMass;
        // 检查“先大后小”原则：空盘起步直接拿小于20g的小砝码测较重物体时提醒
        if (currentWeightsSum === 0 && weight.mass < 20 && objectMass >= 20) {
            showFeedback('error', '注意加砝码原则：先大后小！', '向天平加砝码时，应先估计被测物体质量，按“先大后小”的顺序依次试加，避免反复试凑！');
            return;
        }
        if (currentWeightsSum + weight.mass > 200) {
            showFeedback('error', '超出天平最大称量（200g）！', '被测质量超过天平称量（200g）会损坏刀口与横梁！');
            return;
        }
        weight.inPan = true;
    } else {
        weight.inPan = false;
    }

    updatePhysicsAndUI();
}

// 用镊子收回全部砝码
function clearAllWeights() {
    if (state.tool !== 'tweezers') {
        showFeedback('error', '请使用专用镊子！', '取下砝码也必须使用【专用镊子】夹回砝码盒，不能用手拿！');
        return;
    }
    state.weights.forEach(w => w.inPan = false);
    updatePhysicsAndUI();
}

// 获取当前物理质量与平衡状态（支持“左物右码”与“左码右物”两种力学模型）
function getMeasurementState() {
    const objectMass = state.currentObject ? (OBJECT_CATALOG[state.currentObject].mass + state.waterMass) : 0;
    const weightsSum = state.weights.reduce((acc, w) => acc + (w.inPan ? w.mass : 0), 0);

    let leftMass, rightMass;
    if (state.isReversed) {
        // 左码右物：左盘放砝码，右盘放物体，游码始终等效于向右盘加质量
        leftMass = weightsSum;
        rightMass = objectMass + state.riderMass + state.nutOffset;
    } else {
        // 左物右码：左盘放物体，右盘放砝码 + 游码
        leftMass = objectMass;
        rightMass = weightsSum + state.riderMass + state.nutOffset;
    }

    const diff = Math.round((leftMass - rightMass) * 10) / 10;
    const isBalanced = state.isLevel && Math.abs(diff) < 0.05;
    return { objectMass, leftMass, weightsSum, rightMass, diff, isBalanced };
}

// 步骤5：提交固体读数
function verifyReading() {
    if (!state.currentObject) {
        showFeedback('error', '未放置被测物体', '请先在托盘放入要测量的物体！');
        return;
    }
    const { objectMass, weightsSum, isBalanced } = getMeasurementState();
    if (!isBalanced) {
        showFeedback('error', '天平尚未平衡，不能读数！', '请继续用镊子加减砝码并微调游码，直到指针指在分度盘中线处再读数！');
        return;
    }
    const userVal = parseFloat(document.getElementById('userMassInput').value);
    if (isNaN(userVal)) {
        const formulaStr = state.isReversed ? '物体质量 = 砝码总质量 - 游码左端刻度' : '物体质量 = 砝码总质量 + 游码左端刻度';
        showFeedback('error', '请输入测量结果', `请根据“${formulaStr}”填写数值。`);
        return;
    }
    if (Math.abs(userVal - objectMass) < 0.05) {
        const objName = OBJECT_CATALOG[state.currentObject].name + (state.isReversed ? ' [放反]' : '');
        addRecordRow(objName, weightsSum.toFixed(1), state.riderMass.toFixed(1), userVal.toFixed(1));
        state.step = 6;
        renderStepBar();
        const calcDetail = state.isReversed
            ? `左码右物计算：${weightsSum}g（左盘砝码）- ${state.riderMass.toFixed(1)}g（游码）= ${userVal.toFixed(1)}g`
            : `计算过程：${weightsSum}g（砝码）+ ${state.riderMass.toFixed(1)}g（游码）= ${userVal.toFixed(1)}g`;
        showFeedback('success', `读数完全正确！${objName}质量为 ${userVal.toFixed(1)} g`, `${calcDetail}。请点击“六整”整理器材！`);
        document.getElementById('userMassInput').value = '';
    } else if (state.isReversed && state.riderMass > 0 && Math.abs(userVal - (weightsSum + state.riderMass)) < 0.05) {
        showFeedback(
            'error',
            '⚠️ 经典易错点：物体和砝码放反了（左码右物）！',
            `你算成了 ${weightsSum}g + ${state.riderMass.toFixed(1)}g = ${userVal.toFixed(1)}g（测量值偏大了）。因为游码相当于加在右盘，平衡时 m砝 = m物 + m游，所以 m物 = m砝 - m游 = ${(weightsSum - state.riderMass).toFixed(1)}g！`
        );
    } else {
        const hintFormula = state.isReversed
            ? `当前为【左码右物】，左盘砝码为 ${weightsSum}g，游码为 ${state.riderMass.toFixed(1)}g，两者相减（m砝 - m游）才是物体质量！`
            : `提示：右盘砝码总质量为 ${weightsSum}g，游码左侧边缘对齐刻度为 ${state.riderMass.toFixed(1)}g，两者相加才是物体质量哦！`;
        showFeedback('error', '读数有误，请重新核对！', hintFormula);
    }
}

// 步骤5：提交液体差值法读数
function verifyLiquidReading() {
    const { objectMass, weightsSum, isBalanced } = getMeasurementState();
    const m0Val = parseFloat(document.getElementById('m0Input').value);
    const mTotalVal = parseFloat(document.getElementById('mTotalInput').value);
    const mWaterVal = parseFloat(document.getElementById('mWaterInput').value);
    const signOp = state.isReversed ? '-' : '+';

    // 若当前正在测空烧杯（水质量为0），允许先记录 m0
    if (state.currentObject === 'beaker' && state.waterMass === 0) {
        if (!isBalanced) {
            showFeedback('error', '天平尚未平衡', '请先调平衡空烧杯，再填写空杯质量 m₀。');
            return;
        }
        if (isNaN(m0Val) || Math.abs(m0Val - 28.0) >= 0.05) {
            const extraWarn = (state.isReversed && !isNaN(m0Val) && Math.abs(m0Val - (weightsSum + state.riderMass)) < 0.05)
                ? '（注意当前是左码右物放反状态，需用 m砝 - m游！）'
                : '';
            showFeedback('error', '空烧杯质量 m₀ 读数有误', `请核对砝码（${weightsSum}g）${signOp} 游码（${state.riderMass.toFixed(1)}g）的结果${extraWarn}。`);
            return;
        }
        state.savedM0 = m0Val;
        const label = state.isReversed ? '空烧杯 m₀ [放反]' : '空烧杯 (m₀)';
        addRecordRow(label, weightsSum.toFixed(1), state.riderMass.toFixed(1), m0Val.toFixed(1));
        showFeedback('success', `空烧杯质量 m₀ = ${m0Val.toFixed(1)} g 已记录！`, '现在请点击【向杯中倒入水】，继续测量烧杯和水的总质量 m总。');
        return;
    }

    if (state.currentObject !== 'beaker' || state.waterMass === 0) {
        showFeedback('error', '请按顺序完成液体测量', '先测空烧杯质量 m₀，再点击“向杯中倒入水”测总质量 m总。');
        return;
    }
    if (!isBalanced) {
        showFeedback('error', '天平尚未平衡，不能读数！', '请继续增减砝码与调节游码，使烧杯和水的总质量与砝码平衡。');
        return;
    }
    if (isNaN(m0Val) || Math.abs(m0Val - 28.0) >= 0.05) {
        showFeedback('error', '空杯质量 m₀ 不正确', '请填写正确的空烧杯质量 m₀（28.0g）。');
        return;
    }
    if (isNaN(mTotalVal) || Math.abs(mTotalVal - objectMass) >= 0.05) {
        const extraWarn = (state.isReversed && !isNaN(mTotalVal) && Math.abs(mTotalVal - (weightsSum + state.riderMass)) < 0.05)
            ? '（注意当前左码右物放反了，应使用 m砝 - m游！）'
            : '';
        showFeedback('error', '总质量 m总 读数有误', `请核对当前砝码（${weightsSum}g）${signOp} 游码（${state.riderMass.toFixed(1)}g）的结果${extraWarn}。`);
        return;
    }
    if (isNaN(mWaterVal) || Math.abs(mWaterVal - state.waterMass) >= 0.05) {
        showFeedback('error', '水的质量计算有误', `水的质量 m = m总 - m₀ = ${mTotalVal.toFixed(1)}g - ${m0Val.toFixed(1)}g，请重新计算！`);
        return;
    }

    addRecordRow(state.isReversed ? '烧杯+水 [放反]' : '烧杯+水 (m总)', weightsSum.toFixed(1), state.riderMass.toFixed(1), mTotalVal.toFixed(1));
    addRecordRow('待测水 (m总-m₀)', '-', '-', mWaterVal.toFixed(1));
    state.step = 6;
    renderStepBar();
    showFeedback('success', `液体质量测量成功！水的质量 m = ${mWaterVal.toFixed(1)} g`, '差值法计算准确无误！请点击“六整”整理实验器材。');
}

// 添加实验数据表格行
function addRecordRow(name, wSum, rVal, total) {
    const tbody = document.getElementById('recordTableBody');
    if (state.records.length === 0) {
        tbody.innerHTML = '';
    }
    state.records.push({ name, wSum, rVal, total });
    const tr = document.createElement('tr');
    tr.className = 'hover:bg-slate-50';
    tr.innerHTML = `
        <td class="p-1.5 font-medium text-slate-800">${name}</td>
        <td class="p-1.5 font-mono text-slate-600">${wSum}</td>
        <td class="p-1.5 font-mono text-blue-600">${rVal}</td>
        <td class="p-1.5 font-mono font-bold text-emerald-700">${total}</td>
    `;
    tbody.appendChild(tr);
}

// 步骤6：六整（取下物体、砝码归盒、游码归零）
function tidyUpExperiment() {
    if (state.tool !== 'tweezers') {
        showFeedback('error', '整理器材也必须用镊子！', '收回砝码和拨回游码必须使用【专用镊子】，请先切换为镊子工具！');
        return;
    }
    state.currentObject = null;
    state.waterMass = 0;
    state.weights.forEach(w => w.inPan = false);
    state.riderMass = 0;
    if (state.isBalancedBeforeMeasure) {
        state.step = 4; // 整理完毕后可继续测量下一个物体
        renderStepBar();
    }
    showFeedback('success', '六整完成：器材已规范归位！', '已取下被测物体、用镊子将砝码放回砝码盒、游码拨回零刻度线处。您可以继续选择其他物体进行测量，或点击“重置实验”重新练习。');
    updatePhysicsAndUI();
}

// 切换构造标注显示
function toggleStructureLabels() {
    const labels = document.getElementById('structureLabelsGroup');
    const btn = document.getElementById('toggleLabelsBtn');
    const isHidden = labels.classList.contains('hidden');
    if (isHidden) {
        labels.classList.remove('hidden');
        btn.className = 'px-2.5 py-1 rounded-md font-bold border transition flex items-center gap-1 bg-blue-600 border-blue-700 text-white';
        btn.innerHTML = '🏷️ 隐藏构造标注';
    } else {
        labels.classList.add('hidden');
        btn.className = 'px-2.5 py-1 rounded-md font-medium border transition flex items-center gap-1 bg-white border-slate-300 text-slate-700 hover:bg-slate-100';
        btn.innerHTML = '🏷️ 显示构造标注';
    }
}

// 弹窗控制
function openModal(id) {
    const modal = document.getElementById(id);
    modal.classList.remove('hidden');
    modal.classList.add('flex');
}

function closeModal(id) {
    const modal = document.getElementById(id);
    modal.classList.add('hidden');
    modal.classList.remove('flex');
}

// 重置整个实验
function resetExperiment() {
    state = {
        step: 1,
        mode: state.mode,
        isReversed: false,
        tool: 'hand',
        isLevel: false,
        riderMass: 1.6,
        nutOffset: -2.4,
        isBalancedBeforeMeasure: false,
        currentObject: null,
        waterMass: 0,
        weights: JSON.parse(JSON.stringify(INITIAL_WEIGHTS)),
        records: [],
        savedM0: null
    };
    selectTool('hand');
    document.getElementById('userMassInput').value = '';
    document.getElementById('m0Input').value = '';
    document.getElementById('mTotalInput').value = '';
    document.getElementById('mWaterInput').value = '';
    document.getElementById('recordTableBody').innerHTML = `
        <tr class="text-slate-400 text-center">
            <td colspan="4" class="p-2">暂无实验记录，请按步骤测量</td>
        </tr>
    `;
    renderStepBar();
    showFeedback('info', '实验已重置', '请从第一步“一放”开始：点击天平或按钮将其放平在水平桌面上。');
    updatePhysicsAndUI();
}

// 生成被测物体 SVG 片段（支持放置于左盘或右盘）
function buildObjectSvg() {
    if (!state.currentObject) return '';
    if (state.currentObject === 'eraser') {
        return `
            <g onclick="handlePanObjectClick(event)" class="svg-interactive" transform="translate(0, -4)">
                <title>橡皮擦：点击取下</title>
                <rect x="-24" y="-18" width="48" height="18" rx="4" fill="#fb7185" stroke="#be123c" stroke-width="1.5"/>
                <rect x="-12" y="-18" width="24" height="18" fill="#ffffff" stroke="#be123c" stroke-width="1"/>
                <text x="0" y="-6" font-size="8.5" fill="#881337" text-anchor="middle" font-weight="bold">橡皮</text>
            </g>
        `;
    } else if (state.currentObject === 'pencil') {
        return `
            <g onclick="handlePanObjectClick(event)" class="svg-interactive" transform="translate(0, -5) rotate(-8)">
                <title>铅笔：点击取下</title>
                <rect x="-46" y="-6" width="80" height="8" rx="1" fill="#facc15" stroke="#a16207" stroke-width="1"/>
                <rect x="-52" y="-6" width="8" height="8" rx="1" fill="#f43f5e" stroke="#9f1239" stroke-width="1"/>
                <polygon points="34,-6 48,-2 34,2" fill="#fed7aa" stroke="#9a3412" stroke-width="1"/>
                <polygon points="43,-3.4 48,-2 43,-0.6" fill="#1e293b"/>
            </g>
        `;
    } else if (state.currentObject === 'block') {
        return `
            <g onclick="handlePanObjectClick(event)" class="svg-interactive" transform="translate(0, -4)">
                <title>金属块：点击取下</title>
                <rect x="-22" y="-32" width="44" height="32" rx="3" fill="#64748b" stroke="#1e293b" stroke-width="1.5"/>
                <line x1="-18" y1="-27" x2="18" y2="-27" stroke="#cbd5e1" stroke-width="1.5"/>
                <text x="0" y="-12" font-size="9" fill="#f8fafc" text-anchor="middle" font-weight="bold">金属块</text>
            </g>
        `;
    } else if (state.currentObject === 'beaker') {
        const waterSvg = state.waterMass > 0
            ? `<path d="M-22,-26 L22,-26 L20,-3 Q0,0 -20,-3 Z" fill="#38bdf8" fill-opacity="0.65"/>
               <ellipse cx="0" cy="-26" rx="22" ry="2.5" fill="#7dd3fc" stroke="#0284c7" stroke-width="1"/>`
            : '';
        return `
            <g onclick="handlePanObjectClick(event)" class="svg-interactive" transform="translate(0, -3)">
                <title>烧杯：点击取下</title>
                ${waterSvg}
                <path d="M-25,-48 L-21,-3 Q0,1 21,-3 L25,-48" fill="#e0f2fe" fill-opacity="0.3" stroke="#0369a1" stroke-width="1.8"/>
                <ellipse cx="0" cy="-48" rx="25" ry="3" fill="none" stroke="#0369a1" stroke-width="1.5"/>
                <line x1="-10" y1="-35" x2="-4" y2="-35" stroke="#0369a1" stroke-width="1"/>
                <line x1="-10" y1="-22" x2="-4" y2="-22" stroke="#0369a1" stroke-width="1"/>
                <text x="0" y="-10" font-size="8" fill="#0c4a6e" text-anchor="middle" font-weight="bold">${state.waterMass > 0 ? '烧杯+水' : '空烧杯'}</text>
            </g>
        `;
    }
    return '';
}

// 生成已放入托盘的砝码 SVG 片段（支持放置于右盘或左盘）
function buildWeightsSvg() {
    const activeWeights = state.weights.filter(w => w.inPan);
    if (activeWeights.length === 0) return '';
    const spacing = 26;
    const startX = -((activeWeights.length - 1) * spacing) / 2;
    return activeWeights.map((w, idx) => {
        const x = startX + idx * spacing;
        const h = w.mass >= 50 ? 28 : (w.mass >= 20 ? 22 : 17);
        const rad = w.mass >= 50 ? 11 : 9;
        return `
            <g onclick="event.stopPropagation(); toggleWeight('${w.id}')" class="svg-interactive" transform="translate(${x}, -4)">
                <title>${w.mass}g 砝码：使用镊子点击取下</title>
                <rect x="${-rad}" y="${-h}" width="${rad * 2}" height="${h}" rx="2" fill="url(#brassGrad)" stroke="#713f12" stroke-width="1.2"/>
                <rect x="-3" y="${-h - 4}" width="6" height="4" rx="1" fill="#ca8a04" stroke="#713f12" stroke-width="1"/>
                <text x="0" y="${-h / 2 + 3}" font-size="7.5" fill="#422006" text-anchor="middle" font-weight="bold">${w.mass}</text>
            </g>
        `;
    }).join('');
}

// 渲染左右托盘上的物体与砝码
function renderPanContents() {
    const leftContainer = document.getElementById('leftPanItems');
    const rightContainer = document.getElementById('rightPanItems');
    if (state.isReversed) {
        leftContainer.innerHTML = buildWeightsSvg();
        rightContainer.innerHTML = buildObjectSvg();
    } else {
        leftContainer.innerHTML = buildObjectSvg();
        rightContainer.innerHTML = buildWeightsSvg();
    }
}

// 核心物理力学计算与全界面同步刷新
function updatePhysicsAndUI() {
    const balanceSvg = document.getElementById('balanceSvg');
    const levelOverlay = document.getElementById('canvasLevelOverlay');
    const btnPlaceLevel = document.getElementById('btnPlaceLevel');
    const tableStatus = document.getElementById('tableStatusText');

    if (state.isLevel) {
        balanceSvg.style.transform = 'rotate(0deg) translateY(0px)';
        balanceSvg.classList.remove('cursor-pointer');
        levelOverlay.classList.add('hidden');
        btnPlaceLevel.className = 'w-full py-2 px-3 bg-emerald-600 text-white rounded-lg text-xs font-bold transition';
        btnPlaceLevel.textContent = '✓ 1. 天平已平稳放置在水平桌面上';
        tableStatus.textContent = '已放置水平';
        tableStatus.className = 'text-emerald-600';
    } else {
        balanceSvg.style.transform = 'rotate(-3deg) translateY(-10px)';
        balanceSvg.classList.add('cursor-pointer');
        levelOverlay.classList.remove('hidden');
        btnPlaceLevel.className = 'w-full py-2 px-3 bg-blue-600 hover:bg-blue-700 text-white rounded-lg text-xs font-bold transition guide-highlight';
        btnPlaceLevel.textContent = '1. 将天平放平在水平桌面上';
        tableStatus.textContent = '未放置水平';
        tableStatus.className = 'text-rose-600';
    }

    // 计算质量差与偏转角（两段式灵敏度：±5g内高灵敏线性，5g~120g平滑对数递增，确保大质量差下每次加减砝码或调游码均有明显摆动）
    const { weightsSum, diff, isBalanced } = getMeasurementState();
    const absDiff = Math.abs(diff);
    const sign = diff >= 0 ? 1 : -1;
    let effectiveDiff = 0;
    if (absDiff <= 5) {
        effectiveDiff = absDiff * 1.1; // 0~5g 精细区：0° ~ 5.5°
    } else {
        effectiveDiff = 5.5 + Math.min(6.0, Math.log1p(absDiff - 5) * 1.35); // 5g~120g 宏观区：5.5° ~ 11.5°
    }
    const angleDeg = state.isLevel ? (-sign * effectiveDiff) : -3.5;
    const theta = (angleDeg * Math.PI) / 180;

    // 横梁与平行四边形连杆机构同步运动
    document.getElementById('beamGroup').style.transform = `rotate(${angleDeg.toFixed(2)}deg)`;
    document.getElementById('lowerLinkGroup').style.transform = `rotate(${angleDeg.toFixed(2)}deg)`;

    // 左右托盘刀口承重点平移（保持托盘始终水平）
    const dxLeft = -175 * (Math.cos(theta) - 1);
    const dyLeft = -175 * Math.sin(theta);
    const dxRight = 175 * (Math.cos(theta) - 1);
    const dyRight = 175 * Math.sin(theta);
    document.getElementById('leftPanGroup').style.transform = `translate(${dxLeft.toFixed(2)}px, ${dyLeft.toFixed(2)}px)`;
    document.getElementById('rightPanGroup').style.transform = `translate(${dxRight.toFixed(2)}px, ${dyRight.toFixed(2)}px)`;

    // 分度盘特写指针同步
    const zoomAngle = Math.max(-24, Math.min(24, angleDeg * 2.6));
    document.getElementById('zoomPointer').style.transform = `rotate(${zoomAngle.toFixed(2)}deg)`;

    // 平衡状态徽章
    const badge = document.getElementById('balanceStateBadge');
    if (!state.isLevel) {
        badge.textContent = '未放平';
        badge.className = 'text-rose-600 font-bold';
    } else if (isBalanced) {
        badge.textContent = '已平衡 ✓';
        badge.className = 'text-emerald-600 font-bold';
    } else if (diff > 0) {
        badge.textContent = '指针左偏';
        badge.className = 'text-amber-600 font-bold';
    } else {
        badge.textContent = '指针右偏';
        badge.className = 'text-amber-600 font-bold';
    }

    // 游码位置与读数同步 (250px 为 0g，每 1g 移动 60px)
    const riderX = 250 + state.riderMass * 60;
    document.getElementById('riderGroup').setAttribute('transform', `translate(${riderX.toFixed(1)}, 200)`);
    document.getElementById('riderReadoutLive').textContent = `${state.riderMass.toFixed(1)} g`;
    document.getElementById('riderSlider').value = state.riderMass;
    renderZoomRuler();

    // 平衡螺母位置视觉微调
    const nutShift = state.nutOffset * 2.2;
    document.getElementById('leftNutVisual').setAttribute('x', (-6 + nutShift).toFixed(1));
    document.getElementById('rightNutVisual').setAttribute('x', (-6 + nutShift).toFixed(1));

    // 渲染托盘物品、砝码盒及总数
    renderPanContents();
    renderWeightBox();
    document.getElementById('panWeightsSum').textContent = `${weightsSum} g`;

    // 同步“左物右码”与“左码右物（放反）”界面提示
    const leftPanLabel = document.getElementById('leftPanLabel');
    const rightPanLabel = document.getElementById('rightPanLabel');
    const placeNormalBtn = document.getElementById('placeNormalBtn');
    const placeReversedBtn = document.getElementById('placeReversedBtn');
    const objectPanHint = document.getElementById('objectPanHint');
    const weightPanHint = document.getElementById('weightPanHint');
    const weightsPanName = document.getElementById('weightsPanName');
    const formulaBadge = document.getElementById('formulaBadge');
    const userMassInput = document.getElementById('userMassInput');

    if (state.isReversed) {
        leftPanLabel.textContent = '左盘（放砝码 ⚠️放反）';
        leftPanLabel.setAttribute('fill', '#b45309');
        rightPanLabel.textContent = '右盘（放物体 ⚠️放反）';
        rightPanLabel.setAttribute('fill', '#be123c');

        placeReversedBtn.className = 'py-1.5 px-2 rounded-lg border-2 border-amber-500 bg-amber-50 text-amber-950 text-left transition';
        placeNormalBtn.className = 'py-1.5 px-2 rounded-lg border border-slate-200 hover:bg-emerald-50 text-slate-700 text-left transition';

        objectPanHint.textContent = '被测物体（放右盘 ⚠️放反）';
        objectPanHint.className = 'text-amber-700';
        weightPanHint.textContent = '放左盘 · 用镊子、先大后小';
        weightPanHint.className = 'text-[11px] text-amber-700 font-semibold';
        weightsPanName.textContent = '左盘';

        formulaBadge.textContent = '⚠️ m物 = m砝 - m游';
        formulaBadge.className = 'text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-bold';
        userMassInput.placeholder = '砝码 - 游码左端刻度（放反）';
    } else {
        leftPanLabel.textContent = '左盘（放物体）';
        leftPanLabel.setAttribute('fill', '#1e293b');
        rightPanLabel.textContent = '右盘（放砝码）';
        rightPanLabel.setAttribute('fill', '#1e293b');

        placeNormalBtn.className = 'py-1.5 px-2 rounded-lg border-2 border-emerald-600 bg-emerald-50 text-emerald-900 text-left transition';
        placeReversedBtn.className = 'py-1.5 px-2 rounded-lg border border-slate-200 hover:bg-amber-50 text-slate-700 text-left transition';

        objectPanHint.textContent = '被测物体（放左盘）';
        objectPanHint.className = '';
        weightPanHint.textContent = '放右盘 · 用镊子、先大后小';
        weightPanHint.className = 'text-[11px] text-blue-600 font-semibold';
        weightsPanName.textContent = '右盘';

        formulaBadge.textContent = 'm物 = m砝 + m游';
        formulaBadge.className = 'text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold';
        userMassInput.placeholder = '砝码 + 游码左端刻度';
    }

    // 高亮当前选中的物体按钮
    ['eraser', 'pencil', 'block'].forEach(k => {
        const btn = document.getElementById(`obj-${k}`);
        if (!btn) return;
        btn.className = state.currentObject === k
            ? 'p-2 border-2 border-blue-600 bg-blue-50 rounded-lg text-center transition'
            : 'p-2 border border-slate-200 rounded-lg hover:border-blue-500 text-center transition';
    });
    const btnBeaker = document.getElementById('btnBeaker');
    if (btnBeaker) {
        btnBeaker.className = state.currentObject === 'beaker'
            ? 'p-2 border-2 border-blue-600 bg-blue-50 rounded-lg text-center transition'
            : 'p-2 border border-slate-200 rounded-lg hover:border-blue-500 text-center transition';
    }
    const btnPour = document.getElementById('btnPourWater');
    if (btnPour) {
        btnPour.className = state.waterMass > 0
            ? 'p-2 border-2 border-cyan-600 bg-cyan-50 rounded-lg text-center transition'
            : 'p-2 border border-slate-200 rounded-lg hover:border-blue-500 text-center transition';
    }
}

// 切换操作工具（徒手 / 镊子）
function selectTool(toolName) {
    state.tool = toolName;
    const handBtn = document.getElementById('toolHandBtn');
    const tweezersBtn = document.getElementById('toolTweezersBtn');

    if (toolName === 'tweezers') {
        tweezersBtn.className = 'px-2.5 py-1 rounded-md font-bold border transition flex items-center gap-1 bg-blue-600 border-blue-700 text-white shadow-sm';
        handBtn.className = 'px-2.5 py-1 rounded-md font-medium border transition flex items-center gap-1 bg-white border-slate-300 text-slate-700 hover:bg-slate-100';
        document.body.classList.add('tweezers-active');
    } else {
        handBtn.className = 'px-2.5 py-1 rounded-md font-bold border transition flex items-center gap-1 bg-amber-100 border-amber-400 text-amber-900 shadow-sm';
        tweezersBtn.className = 'px-2.5 py-1 rounded-md font-medium border transition flex items-center gap-1 bg-white border-slate-300 text-slate-700 hover:bg-slate-100';
        document.body.classList.remove('tweezers-active', 'tweezers-pinching');
    }
}
