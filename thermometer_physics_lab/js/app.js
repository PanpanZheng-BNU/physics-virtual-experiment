/**
 * 温度探究教室：走进微观与测量 - 核心逻辑交互脚本
 * 100% 原生纯 JavaScript，零外部框架与库依赖，完全支持离线本地运行
 */

(function () {
  'use strict';

  /* ========================================================
     1. 全局状态与 Tab 选项卡切换
     ======================================================== */
  let currentTab = 1;

  window.switchTab = function (tabIndex) {
    currentTab = tabIndex;

    // 切换模块显隐
    document.querySelectorAll('.module-view').forEach((el, idx) => {
      if (idx + 1 === tabIndex) {
        el.classList.remove('hidden');
      } else {
        el.classList.add('hidden');
      }
    });

    // 切换按钮高亮
    for (let i = 1; i <= 3; i++) {
      const btn = document.getElementById(`tab-btn-${i}`);
      if (btn) {
        if (i === tabIndex) {
          btn.classList.add('active');
        } else {
          btn.classList.remove('active');
        }
      }
    }

    if (tabIndex === 2) {
      updateDragSimulation();
    }
  };

  /* ========================================================
     2. 模块 1：标准实验室温度计与微观分子热运动模拟
     ======================================================== */
  let temperature = 25; // 量程：-20℃ ～ 110℃
  let isSimRunning = true;

  const tempSlider = document.getElementById('temp-slider');
  const tempDisplay = document.getElementById('temp-display-val');
  const liquidColumn = document.getElementById('liquid-column');
  const kineticStatus = document.getElementById('kinetic-status');
  const kineticEnergyVal = document.getElementById('kinetic-energy-val');
  const spacingVal = document.getElementById('spacing-val');
  const canvas = document.getElementById('molecule-canvas');
  const ctx = canvas ? canvas.getContext('2d') : null;

  const NUM_MOLECULES = 60;
  let molecules = [];

  class Molecule {
    constructor(w, h) {
      this.w = w;
      this.h = h;
      this.reset();
    }

    reset() {
      this.x = Math.random() * (this.w - 30) + 15;
      this.y = Math.random() * (this.h - 30) + 15;
      this.radius = 5.5;
      const angle = Math.random() * Math.PI * 2;
      this.baseSpeed = 0.8;
      this.vx = Math.cos(angle);
      this.vy = Math.sin(angle);
    }

    update(speedMultiplier) {
      this.x += this.vx * speedMultiplier;
      this.y += this.vy * speedMultiplier;

      // 弹性边界反弹
      if (this.x - this.radius <= 0) {
        this.x = this.radius;
        this.vx *= -1;
      } else if (this.x + this.radius >= this.w) {
        this.x = this.w - this.radius;
        this.vx *= -1;
      }

      if (this.y - this.radius <= 0) {
        this.y = this.radius;
        this.vy *= -1;
      } else if (this.y + this.radius >= this.h) {
        this.y = this.h - this.radius;
        this.vy *= -1;
      }
    }

    draw(ctx, tempRatio) {
      // 颜色从低温蓝渐变到高温红
      const red = Math.floor(40 + tempRatio * 215);
      const green = Math.floor(160 - tempRatio * 110);
      const blue = Math.floor(255 - tempRatio * 205);

      ctx.beginPath();
      ctx.arc(this.x, this.y, this.radius, 0, Math.PI * 2);
      ctx.fillStyle = `rgba(${red}, ${green}, ${blue}, 0.88)`;
      ctx.shadowColor = `rgba(${red}, ${green}, ${blue}, 0.5)`;
      ctx.shadowBlur = 6;
      ctx.fill();
      ctx.shadowBlur = 0;

      // 速度矢量尾巴
      if (tempRatio > 0.35) {
        ctx.beginPath();
        ctx.moveTo(this.x, this.y);
        ctx.lineTo(this.x - this.vx * (tempRatio * 6.5), this.y - this.vy * (tempRatio * 6.5));
        ctx.strokeStyle = `rgba(${red}, ${green}, ${blue}, 0.45)`;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }
    }
  }

  function initMolecules() {
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    canvas.width = rect.width || 480;
    canvas.height = rect.height || 280;
    molecules = [];
    for (let i = 0; i < NUM_MOLECULES; i++) {
      molecules.push(new Molecule(canvas.width, canvas.height));
    }
  }

  window.updateTempUI = function (val) {
    temperature = parseInt(val, 10);
    if (tempSlider) tempSlider.value = temperature;
    if (tempDisplay) tempDisplay.innerText = temperature;

    // 量程映射：-20℃ ~ 110℃（总跨度 130℃）
    const minPct = 6;
    const maxPct = 96;
    const normalizedRatio = (temperature - (-20)) / 130;
    const pct = minPct + normalizedRatio * (maxPct - minPct);
    if (liquidColumn) liquidColumn.style.height = `${pct}%`;

    const ev = (0.35 + normalizedRatio * 2.6).toFixed(2);
    const spacingPct = (normalizedRatio * 14.2).toFixed(1);

    if (kineticEnergyVal) kineticEnergyVal.innerText = `${ev} eV`;
    if (spacingVal) spacingVal.innerText = `膨胀率 (+${spacingPct}%)`;

    if (kineticStatus) {
      if (temperature < 0) {
        kineticStatus.innerText = "运动强度: 缓慢 (零下低温聚集)";
        kineticStatus.className = "pill-badge pill-blue";
      } else if (temperature < 50) {
        kineticStatus.innerText = "运动强度: 中等 (热平衡状态)";
        kineticStatus.className = "pill-badge pill-emerald";
      } else {
        kineticStatus.innerText = "运动强度: 剧烈 (高温剧烈膨胀)";
        kineticStatus.className = "pill-badge pill-rose";
      }
    }
  };

  if (tempSlider) {
    tempSlider.addEventListener('input', (e) => {
      window.updateTempUI(e.target.value);
    });
  }

  window.setTemp = function (val) {
    window.updateTempUI(val);
  };

  window.toggleSim = function () {
    isSimRunning = !isSimRunning;
    const icon = document.getElementById('sim-icon');
    const text = document.getElementById('sim-text');
    if (isSimRunning) {
      if (icon) {
        icon.innerHTML = '<path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z"/>'; // Pause SVG path
      }
      if (text) text.innerText = "暂停";
    } else {
      if (icon) {
        icon.innerHTML = '<path d="M8 5v14l11-7z"/>'; // Play SVG path
      }
      if (text) text.innerText = "继续";
    }
  };

  function renderMolecules() {
    if (isSimRunning && currentTab === 1 && ctx && canvas) {
      ctx.clearRect(0, 0, canvas.width, canvas.height);

      const normRatio = Math.max(0, Math.min(1, (temperature - (-20)) / 130));
      const speed = 0.4 + normRatio * 4.4;

      for (let i = 0; i < molecules.length; i++) {
        molecules[i].update(speed);
        molecules[i].draw(ctx, normRatio);
      }
    }
    requestAnimationFrame(renderMolecules);
  }

  /* ========================================================
     3. 模块 2：规范测量四部曲与拖拽虚拟测温台
     ======================================================== */
  const BEAKER_BOUNDS = {
    left: 130,
    right: 330,
    liquidTop: 200,
    bottom: 355,
    waterCenterTemp: 60.0,
    wallTemp: 72.0,
    bottomTemp: 76.0,
    airTemp: 20.0
  };

  let thermoPos = { x: 230, y: 165 };
  let isDraggingThermo = false;
  let dragStartOffset = { x: 0, y: 0 };

  let currentDisplayedTemp = 25.0;
  let targetMediumTemp = 60.0;
  let timeInCurrentZone = 4.0;
  let sightAngle = 'level';

  const dragSvg = document.getElementById('drag-lab-svg');
  const dragThermoGroup = document.getElementById('drag-thermo-group');
  const dragLiquidColumn = document.getElementById('drag-liquid-column');
  const dragSightLine = document.getElementById('drag-sight-line');
  const dragEye = document.getElementById('drag-observer-eye');
  const realtimeTempVal = document.getElementById('realtime-temp-val');
  const parallaxDiffVal = document.getElementById('parallax-diff-val');
  const equilibriumBadge = document.getElementById('equilibrium-badge');
  const equilibriumBar = document.getElementById('equilibrium-progress-bar');
  const equilibriumPct = document.getElementById('equilibrium-pct');
  const evalResultText = document.getElementById('eval-result-text');
  const bulbPosBadge = document.getElementById('bulb-pos-badge');
  const bulbPosDesc = document.getElementById('bulb-pos-desc');
  const dynamicErrorBox = document.getElementById('dynamic-error-analysis');

  window.setSightAngle = function (angle) {
    sightAngle = angle;
    const btnHigh = document.getElementById('btn-sight-high');
    const btnLevel = document.getElementById('btn-sight-level');
    const btnLow = document.getElementById('btn-sight-low');
    const status = document.getElementById('sight-mode-status');
    const hint = document.getElementById('sight-hint-text');

    if (btnHigh && btnLevel && btnLow) {
      btnHigh.className = "choice-btn";
      btnLevel.className = "choice-btn";
      btnLow.className = "choice-btn";

      if (angle === 'high') {
        btnHigh.classList.add('active-rose');
        if (status) {
          status.innerText = "俯视 (从上往下看，读数偏大)";
          status.style.color = "var(--color-rose-600)";
        }
        if (hint) {
          hint.innerText = "【几何视差】视线穿过刻度板向下斜视，投影在刻度线偏高位置，导致读数比真实值偏大！";
        }
      } else if (angle === 'low') {
        btnLow.classList.add('active-amber');
        if (status) {
          status.innerText = "仰视 (从下往上看，读数偏小)";
          status.style.color = "var(--color-amber-600)";
        }
        if (hint) {
          hint.innerText = "【几何视差】视线向上仰看液面，视线投影在刻度线偏低位置，导致读数比真实值偏小！";
        }
      } else {
        btnLevel.classList.add('active-emerald');
        if (status) {
          status.innerText = "水平平视 (标准操作)";
          status.style.color = "var(--color-emerald-600)";
        }
        if (hint) {
          hint.innerText = "双眼水平直视弯月凹液面底端，视线与刻度板完全垂直，彻底消除几何视差。";
        }
      }
    }

    updateDragSimulation();
  };

  window.resetThermometerPosition = function (preset) {
    if (preset === 'center') {
      thermoPos = { x: 230, y: 165 };
    } else if (preset === 'wall') {
      thermoPos = { x: 145, y: 185 };
    } else if (preset === 'out') {
      thermoPos = { x: 230, y: 25 };
    }
    timeInCurrentZone = 0.5;
    updateThermometerTransform();
    updateDragSimulation();
  };

  function updateThermometerTransform() {
    if (dragThermoGroup) {
      dragThermoGroup.setAttribute('transform', `translate(${thermoPos.x}, ${thermoPos.y})`);
    }
  }

  function getSvgCoordinates(evt) {
    if (!dragSvg) return { x: 0, y: 0 };
    const rect = dragSvg.getBoundingClientRect();
    const scaleX = 460 / rect.width;
    const scaleY = 400 / rect.height;
    const clientX = evt.clientX !== undefined ? evt.clientX : (evt.touches && evt.touches[0].clientX);
    const clientY = evt.clientY !== undefined ? evt.clientY : (evt.touches && evt.touches[0].clientY);
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY
    };
  }

  function onDragStart(e) {
    isDraggingThermo = true;
    const p = getSvgCoordinates(e);
    dragStartOffset.x = p.x - thermoPos.x;
    dragStartOffset.y = p.y - thermoPos.y;
    timeInCurrentZone = 0.0;
  }

  function onDragMove(e) {
    if (!isDraggingThermo) return;
    if (e.cancelable && e.type.startsWith('touch')) {
      e.preventDefault();
    }
    const p = getSvgCoordinates(e);
    let newX = p.x - dragStartOffset.x;
    let newY = p.y - dragStartOffset.y;

    // 限制在 SVG 画布内部合理移动范围
    newX = Math.max(60, Math.min(400, newX));
    newY = Math.max(20, Math.min(240, newY));

    thermoPos.x = newX;
    thermoPos.y = newY;
    updateThermometerTransform();
    updateDragSimulation();
  }

  function onDragEnd() {
    isDraggingThermo = false;
  }

  if (dragThermoGroup) {
    dragThermoGroup.addEventListener('mousedown', onDragStart);
    window.addEventListener('mousemove', onDragMove);
    window.addEventListener('mouseup', onDragEnd);

    dragThermoGroup.addEventListener('touchstart', onDragStart, { passive: false });
    window.addEventListener('touchmove', onDragMove, { passive: false });
    window.addEventListener('touchend', onDragEnd);
  }

  // 100ms 持续物理热传导循环计算
  setInterval(() => {
    if (currentTab !== 2) return;

    if (!isDraggingThermo) {
      timeInCurrentZone = Math.min(10.0, timeInCurrentZone + 0.1);
    } else {
      timeInCurrentZone = Math.max(0.1, timeInCurrentZone - 0.05);
    }

    // 热传导渐近定律: dT/dt = k * (T_target - T)
    const conductionSpeed = 0.08;
    const diff = targetMediumTemp - currentDisplayedTemp;
    currentDisplayedTemp += diff * conductionSpeed;

    updateDragSimulation();
  }, 100);

  function updateDragSimulation() {
    if (!dragLiquidColumn || !dragEye || !dragSightLine) return;

    const bulbX = thermoPos.x;
    const bulbY = thermoPos.y + 105;

    // 空间几何判定
    const inBeakerHorizontal = (bulbX >= BEAKER_BOUNDS.left && bulbX <= BEAKER_BOUNDS.right);
    const isImmersed = inBeakerHorizontal && (bulbY >= BEAKER_BOUNDS.liquidTop && bulbY <= BEAKER_BOUNDS.bottom);
    const touchesWall = isImmersed && (bulbX <= BEAKER_BOUNDS.left + 22 || bulbX >= BEAKER_BOUNDS.right - 22);
    const touchesBottom = isImmersed && (bulbY >= BEAKER_BOUNDS.bottom - 12);
    const isCenter = isImmersed && !touchesWall && !touchesBottom;

    // 介质平衡温度判定
    if (!isImmersed) {
      targetMediumTemp = BEAKER_BOUNDS.airTemp - 2.5; // 移出液体表面蒸发吸热降温
    } else if (touchesBottom) {
      targetMediumTemp = BEAKER_BOUNDS.bottomTemp;
    } else if (touchesWall) {
      targetMediumTemp = BEAKER_BOUNDS.wallTemp;
    } else {
      targetMediumTemp = BEAKER_BOUNDS.waterCenterTemp;
    }

    // 视线几何视差计算
    let parallaxError = 0.0;
    if (sightAngle === 'high') {
      parallaxError = 2.5;
    } else if (sightAngle === 'low') {
      parallaxError = -2.5;
    }
    const rawMeasured = currentDisplayedTemp + parallaxError;

    // 更新液柱高度
    const clampedTemp = Math.max(-20, Math.min(110, rawMeasured));
    const columnTopY = 70 - (clampedTemp * 1.2);
    const columnHeight = 105 - columnTopY;

    dragLiquidColumn.setAttribute('y', columnTopY.toFixed(1));
    dragLiquidColumn.setAttribute('height', Math.max(2, columnHeight).toFixed(1));

    // 更新视线激光与眼睛位置
    const eyeTargetY = thermoPos.y + columnTopY;
    let eyeY = eyeTargetY;
    if (sightAngle === 'high') {
      eyeY = eyeTargetY - 45;
    } else if (sightAngle === 'low') {
      eyeY = eyeTargetY + 45;
    }
    dragEye.setAttribute('transform', `translate(390, ${eyeY.toFixed(1)})`);

    dragSightLine.setAttribute('x1', `${thermoPos.x}`);
    dragSightLine.setAttribute('y1', `${eyeTargetY.toFixed(1)}`);
    dragSightLine.setAttribute('x2', '390');
    dragSightLine.setAttribute('y2', `${eyeY.toFixed(1)}`);
    dragSightLine.setAttribute('opacity', '0.85');
    if (sightAngle === 'level') {
      dragSightLine.setAttribute('stroke', '#10b981');
    } else {
      dragSightLine.setAttribute('stroke', '#f43f5e');
    }

    // 检查四步规范
    const isEquilibriumReached = (timeInCurrentZone >= 4.0) && Math.abs(currentDisplayedTemp - targetMediumTemp) < 0.6;
    const step1Valid = isCenter;
    const step2Valid = isEquilibriumReached;
    const step3Valid = isImmersed;
    const step4Valid = (sightAngle === 'level');

    updateChecklistUI(1, step1Valid, isCenter ? "浸入中央 · 合格" : (touchesWall || touchesBottom ? "碰壁触底 · 违规" : "未入液体"));
    updateChecklistUI(2, step2Valid, isEquilibriumReached ? "热平衡 · 已稳定" : "传热中 · 示数跳变");
    updateChecklistUI(3, step3Valid, isImmersed ? "留在液体 · 合格" : "离开液体 · 读数骤降");
    updateChecklistUI(4, step4Valid, step4Valid ? "平视齐平 · 合格" : (sightAngle === 'high' ? "俯视偏大" : "仰视偏小"));

    // 更新热平衡进度条
    if (equilibriumBar && equilibriumPct && equilibriumBadge) {
      const progressRatio = Math.min(1.0, timeInCurrentZone / 4.0);
      const progressPct = Math.floor(progressRatio * 100);
      equilibriumBar.style.width = `${progressPct}%`;
      equilibriumPct.innerText = `${progressPct}%`;

      if (isEquilibriumReached) {
        equilibriumBadge.className = "pill-badge pill-emerald";
        equilibriumBadge.innerText = "已达热平衡 (可读数)";
      } else {
        equilibriumBadge.className = "pill-badge pill-amber";
        equilibriumBadge.innerText = "传热平衡中...";
      }
    }

    // 显示示数与补偿
    if (realtimeTempVal) realtimeTempVal.innerText = rawMeasured.toFixed(1);
    if (parallaxDiffVal) parallaxDiffVal.innerText = `视差补偿: ${parallaxError >= 0 ? '+' : ''}${parallaxError.toFixed(1)}℃`;

    // 状态与分析文案
    let bulbText = "";
    let analysisHtml = "";

    if (!isImmersed) {
      if (bulbPosBadge) {
        bulbPosBadge.className = "pill-badge pill-rose";
        bulbPosBadge.innerText = "✖ 移出液面";
      }
      bulbText = "感温泡暴露在空气中，测得的是室温与表面水膜蒸发吸热造成的过低温度。";
      if (evalResultText) {
        evalResultText.innerText = "严重失真：示数骤降";
        evalResultText.style.color = "var(--color-rose-600)";
      }
      analysisHtml = `
        <p style="color: var(--color-rose-700); font-weight: bold;">【原则 ③ 违规：离开被测液体】</p>
        <p>普通温度计<strong>没有医用体温计的缩口构造</strong>。一旦移出水面，玻璃泡表面的水膜会发生<strong>剧烈的蒸发吸热</strong>，同时与冷空气换热，读数会迅速断崖式下跌！</p>
      `;
    } else if (touchesBottom) {
      if (bulbPosBadge) {
        bulbPosBadge.className = "pill-badge pill-rose";
        bulbPosBadge.innerText = "✖ 触碰杯底";
      }
      bulbText = "感温泡紧压杯底，直接受到加热底座热辐射与热传导干扰。";
      if (evalResultText) {
        evalResultText.innerText = "严重超温：测到底温";
        evalResultText.style.color = "var(--color-rose-600)";
      }
      analysisHtml = `
        <p style="color: var(--color-rose-700); font-weight: bold;">【原则 ① 违规：紧贴容器底】</p>
        <p>烧杯底部处于受热面核心区，温度远高于液体主体。玻璃泡触底测得的是<strong>容器底壁温度</strong>而非水体本底温度。</p>
      `;
    } else if (touchesWall) {
      if (bulbPosBadge) {
        bulbPosBadge.className = "pill-badge pill-rose";
        bulbPosBadge.innerText = "✖ 贴靠侧壁";
      }
      bulbText = "感温泡贴住烧杯侧壁对流区，测温偏离主体水温。";
      if (evalResultText) {
        evalResultText.innerText = "偏离实际水温";
        evalResultText.style.color = "var(--color-rose-600)";
      }
      analysisHtml = `
        <p style="color: var(--color-rose-700); font-weight: bold;">【原则 ① 违规：碰触容器壁】</p>
        <p>容器壁存在环状热对流，侧壁温度受加热上升流或外壁散热干扰，不能真实代表内部液体的平均热状态。</p>
      `;
    } else {
      if (bulbPosBadge) {
        bulbPosBadge.className = "pill-badge pill-emerald";
        bulbPosBadge.innerText = "✔ 规范居中";
      }
      bulbText = "玻璃泡充分浸没在液体中央，各方向间距充裕，处于规范测温位置。";

      if (!isEquilibriumReached) {
        if (evalResultText) {
          evalResultText.innerText = "等待稳定中 (热交换中)";
          evalResultText.style.color = "var(--color-amber-600)";
        }
        analysisHtml = `
          <p style="color: var(--color-amber-700); font-weight: bold;">【原则 ② 提示：热平衡需要过程】</p>
          <p>热量自发地从高温水体向低温玻璃泡传递：<span class="math-expr"><span class="math-fraction"><span class="math-num">d<i>Q</i></span><span class="math-den">d<i>t</i></span></span> = <i>k</i>(<i>T</i><sub>水</sub> - <i>T</i>)</span>，液柱仍在上升途中。示数未稳定前读数违背热平衡规律！</p>
        `;
      } else if (sightAngle !== 'level') {
        if (evalResultText) {
          evalResultText.innerText = sightAngle === 'high' ? "读数偏大 (俯视误差)" : "读数偏小 (仰视误差)";
          evalResultText.style.color = "var(--color-rose-600)";
        }
        analysisHtml = `
          <p style="color: var(--color-rose-700); font-weight: bold;">【原则 ④ 视线几何视差】</p>
          <p>虽然物理位置已平衡（60℃），但眼睛${sightAngle === 'high' ? '从上方俯视导致落点向上偏移，读数偏大（约62.5℃）' : '从下方仰视导致落点向下偏移，读数偏小（约57.5℃）'}。请切换为<strong>水平平视</strong>！</p>
        `;
      } else {
        if (evalResultText) {
          evalResultText.innerText = "精准测量：60.0 ℃ (满分操作)";
          evalResultText.style.color = "var(--color-emerald-600)";
        }
        analysisHtml = `
          <p style="color: var(--color-emerald-700); font-weight: bold;">【完美达成规范测量】</p>
          <p>位置居中 + 充分平衡 + 水中读数 + 视线平视齐平弯月液面。系统误差降到最低，完美测得真实水温 <strong>60.0 ℃</strong>！</p>
        `;
      }
    }

    if (bulbPosDesc) bulbPosDesc.innerText = bulbText;
    if (dynamicErrorBox) dynamicErrorBox.innerHTML = analysisHtml;
  }

  function updateChecklistUI(stepNum, isValid, text) {
    const icon = document.getElementById(`chk-icon-${stepNum}`);
    const txt = document.getElementById(`chk-txt-${stepNum}`);

    if (txt) {
      txt.innerText = text;
      if (isValid) {
        if (icon) {
          icon.innerHTML = '<svg class="svg-icon" style="color: var(--color-emerald-600); width: 1.1em; height: 1.1em;" viewBox="0 0 24 24"><path d="M12 2C6.48 2 2 6.48 2 12s4.48 10 10 10 10-4.48 10-10S17.52 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z"/></svg>';
        }
        txt.style.color = "var(--color-emerald-600)";
      } else {
        if (icon) {
          icon.innerHTML = '<svg class="svg-icon" style="color: var(--color-rose-500); width: 1.1em; height: 1.1em;" viewBox="0 0 24 24"><path d="M12 2C6.47 2 2 6.47 2 12s4.47 10 10 10 10-4.47 10-10S17.53 2 12 2zm5 13.59L15.59 17 12 13.41 8.41 17 7 15.59 10.59 12 7 8.41 8.41 7 12 10.59 15.59 7 17 8.41 13.41 12 17 13.59z"/></svg>';
        }
        txt.style.color = "var(--color-rose-600)";
      }
    }
  }

  /* ========================================================
     4. 模块 3：自制简易温度计优化逻辑
     ======================================================== */
  let diyState = {
    tube: 'thin',
    wall: 'thin',
    hasScale: true
  };

  window.setTubeOption = function (choice) {
    diyState.tube = choice;
    const btnThin = document.getElementById('opt-tube-thin');
    const btnThick = document.getElementById('opt-tube-thick');
    const status = document.getElementById('tube-opt-status');

    if (btnThin && btnThick) {
      if (choice === 'thin') {
        btnThin.className = "choice-btn active-purple";
        btnThick.className = "choice-btn";
        if (status) status.innerText = "细管 (高灵敏)";
        const tag = document.getElementById('tube-tag');
        if (tag) tag.textContent = "内径: 细 (r = 1mm)";
      } else {
        btnThick.className = "choice-btn active-purple";
        btnThin.className = "choice-btn";
        if (status) status.innerText = "粗管 (灵敏度低)";
        const tag = document.getElementById('tube-tag');
        if (tag) tag.textContent = "内径: 粗 (r = 3mm)";
      }
    }
    applyDiyVisuals();
  };

  window.setWallOption = function (choice) {
    diyState.wall = choice;
    const btnThin = document.getElementById('opt-wall-thin');
    const btnThick = document.getElementById('opt-wall-thick');
    const status = document.getElementById('wall-opt-status');

    if (btnThin && btnThick) {
      if (choice === 'thin') {
        btnThin.className = "choice-btn active-purple";
        btnThick.className = "choice-btn";
        if (status) status.innerText = "薄壁 (响应快)";
        const tag = document.getElementById('wall-tag');
        if (tag) tag.textContent = "玻璃壁: 薄";
      } else {
        btnThick.className = "choice-btn active-purple";
        btnThin.className = "choice-btn";
        if (status) status.innerText = "厚壁 (导热迟缓)";
        const tag = document.getElementById('wall-tag');
        if (tag) tag.textContent = "玻璃壁: 厚 (阻隔热)";
      }
    }
    applyDiyVisuals();
  };

  window.setScaleOption = function (hasScale) {
    diyState.hasScale = hasScale;
    const btnYes = document.getElementById('opt-scale-yes');
    const btnNo = document.getElementById('opt-scale-no');
    const status = document.getElementById('scale-opt-status');

    if (btnYes && btnNo) {
      if (hasScale) {
        btnYes.className = "choice-btn active-purple";
        btnNo.className = "choice-btn";
        if (status) status.innerText = "已标定刻度";
      } else {
        btnNo.className = "choice-btn active-purple";
        btnYes.className = "choice-btn";
        if (status) status.innerText = "无刻度 (仅定性)";
      }
    }
    applyDiyVisuals();
  };

  function applyDiyVisuals() {
    const tubeOuter = document.getElementById('diy-tube-outer');
    const tubeLiquid = document.getElementById('diy-tube-liquid');
    const bottleOuter = document.getElementById('bottle-outer');
    const scaleGroup = document.getElementById('diy-scale-group');

    if (bottleOuter) {
      bottleOuter.setAttribute('stroke-width', diyState.wall === 'thin' ? '2.5' : '7');
    }

    if (scaleGroup) {
      scaleGroup.setAttribute('opacity', diyState.hasScale ? '1' : '0');
    }

    if (tubeOuter && tubeLiquid) {
      if (diyState.tube === 'thin') {
        tubeOuter.setAttribute('x', '176');
        tubeOuter.setAttribute('width', '8');
        tubeLiquid.setAttribute('x', '178');
        tubeLiquid.setAttribute('width', '4');
      } else {
        tubeOuter.setAttribute('x', '170');
        tubeOuter.setAttribute('width', '20');
        tubeLiquid.setAttribute('x', '173');
        tubeLiquid.setAttribute('width', '14');
      }
    }

    let riseMm = diyState.tube === 'thin' ? 60 : 12;

    let scoreText = "";
    if (diyState.tube === 'thin' && diyState.wall === 'thin' && diyState.hasScale) {
      scoreText = "卓越 (★★★★★) 优良教具";
    } else if (diyState.tube === 'thin' || diyState.wall === 'thin') {
      scoreText = "良好 (★★★☆☆) 尚有提升空间";
    } else {
      scoreText = "较差 (★☆☆☆☆) 反应迟钝且粗疏";
    }

    const scoreEl = document.getElementById('diy-sensitivity-score');
    const riseEl = document.getElementById('diy-rise-text');
    const lagEl = document.getElementById('diy-lag-text');

    if (scoreEl) scoreEl.innerText = scoreText;
    if (riseEl) riseEl.innerText = `+${riseMm} mm`;
    if (lagEl) lagEl.innerText = diyState.wall === 'thin' ? "快 (1.2 秒)" : "慢 (6.8 秒)";

    window.triggerDiyTest();
  }

  window.triggerDiyTest = function () {
    const tubeLiquid = document.getElementById('diy-tube-liquid');
    if (!tubeLiquid) return;

    tubeLiquid.setAttribute('y', '110');
    tubeLiquid.setAttribute('height', '30');

    setTimeout(() => {
      if (diyState.tube === 'thin') {
        tubeLiquid.setAttribute('y', '45');
        tubeLiquid.setAttribute('height', '95');
      } else {
        tubeLiquid.setAttribute('y', '95');
        tubeLiquid.setAttribute('height', '45');
      }
    }, 100);
  };

  /* ========================================================
     5. 页面初始化
     ======================================================== */
  window.addEventListener('DOMContentLoaded', () => {
    initMolecules();
    renderMolecules();
    updateThermometerTransform();
    updateDragSimulation();
    applyDiyVisuals();
  });

  window.addEventListener('resize', () => {
    initMolecules();
  });

})();
