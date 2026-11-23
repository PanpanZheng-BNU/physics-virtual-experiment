/**
 * ============================================================================
 * 凸透镜成像规律总结交互示意图 — 全区间光学引擎与渲染逻辑
 * ============================================================================
 */

// 兼容部分嵌入式浏览器，补充 ctx.roundRect
if (typeof CanvasRenderingContext2D !== 'undefined' && !CanvasRenderingContext2D.prototype.roundRect) {
  CanvasRenderingContext2D.prototype.roundRect = function (x, y, w, h, r) {
    const radius = typeof r === 'number'
      ? Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2))
      : 0;
    this.moveTo(x + radius, y);
    this.arcTo(x + w, y, x + w, y + h, radius);
    this.arcTo(x + w, y + h, x, y + h, radius);
    this.arcTo(x, y + h, x, y, radius);
    this.arcTo(x, y, x + w, y, radius);
    this.closePath();
    return this;
  };
}

const state = {
  f: 10.0,            // 焦距 f = 10.0 cm，2f = 20.0 cm
  u: 26.0,            // 当前物距 u (cm)，范围 [4.0, 34.0]
  objectHeight: 1.7,  // 物体高度 (cm)
  showZones: true,    // 是否显示底部三色分区带
  showRays: true,     // 是否显示折射光线方向箭头
  dragging: false,
  dragOffsetCm: 0,
  hoverObject: false,
  animatingU: false,
  targetU: 26.0
};

const benchCanvas = document.getElementById('summaryBenchCanvas');
const benchCtx = benchCanvas.getContext('2d');
const compareCanvas = document.getElementById('compareCanvas');
const cmpCtx = compareCanvas.getContext('2d');

const coord = {
  scale: 8,
  lensX: 360,
  axisY: 185,
  minXCm: -37,
  maxXCm: 41
};

/**
 * 计算当前物距 u 对应的成像物理状态
 */
function analyzeOptics(uVal = state.u, fVal = state.f, objH = state.objectHeight) {
  const eps = 0.22;

  if (Math.abs(uVal - fVal) <= eps) {
    return {
      zone: 'eqf',
      rangeLabel: 'u = f',
      vRangeLabel: '∞（不成像）',
      natureLabel: '不成像（折射光线平行）',
      appLabel: '获平行光 / 测焦距',
      magText: '—',
      isReal: false,
      isNoImage: true,
      vSigned: Infinity,
      magnification: 0,
      imageHeight: 0,
      theme: 'slate'
    };
  }

  if (uVal > fVal) {
    const v = (uVal * fVal) / (uVal - fVal);
    const mag = v / uVal;
    const imgH = -objH * mag; // 负值表示倒立

    if (Math.abs(uVal - 2 * fVal) <= eps) {
      return {
        zone: 'eq2f',
        rangeLabel: 'u = 2f',
        vRangeLabel: `v = 2f (${v.toFixed(1)} cm)`,
        natureLabel: '倒立、等大的实像',
        appLabel: '测焦距',
        magText: `${mag.toFixed(2)} ×（等大）`,
        isReal: true,
        isNoImage: false,
        vSigned: v,
        magnification: mag,
        imageHeight: imgH,
        theme: 'slate'
      };
    }

    if (uVal > 2 * fVal) {
      return {
        zone: 'gt2f',
        rangeLabel: 'u > 2f',
        vRangeLabel: `f < v < 2f (${v.toFixed(1)} cm)`,
        natureLabel: '倒立、缩小的实像',
        appLabel: '照相机',
        magText: `${mag.toFixed(2)} ×（缩小）`,
        isReal: true,
        isNoImage: false,
        vSigned: v,
        magnification: mag,
        imageHeight: imgH,
        theme: 'sky'
      };
    }

    return {
      zone: 'between',
      rangeLabel: 'f < u < 2f',
      vRangeLabel: `v > 2f (${v.toFixed(1)} cm)`,
      natureLabel: '倒立、放大的实像',
      appLabel: '投影仪',
      magText: `${mag.toFixed(2)} ×（放大）`,
      isReal: true,
      isNoImage: false,
      vSigned: v,
      magnification: mag,
      imageHeight: imgH,
      theme: 'amber'
    };
  }

  // u < f（放大镜虚像）
  const vAbs = (uVal * fVal) / (fVal - uVal);
  const mag = fVal / (fVal - uVal);
  const imgH = objH * mag; // 正值表示正立
  return {
    zone: 'ltf',
    rangeLabel: 'u < f',
    vRangeLabel: `|v| = ${vAbs.toFixed(1)} cm（同侧）`,
    natureLabel: '正立、放大的虚像',
    appLabel: '放大镜',
    magText: `${mag.toFixed(2)} ×（放大）`,
    isReal: false,
    isNoImage: false,
    vSigned: -vAbs,
    magnification: mag,
    imageHeight: imgH,
    theme: 'emerald'
  };
}

function cmToPxX(xCm) {
  return coord.lensX + xCm * coord.scale;
}

function pxToCmX(xPx) {
  return (xPx - coord.lensX) / coord.scale;
}

function cmToPxY(yCm) {
  return coord.axisY - yCm * coord.scale;
}

/**
 * 自适应调整所有画布高清分辨率
 */
function resizeAllCanvases() {
  const dpr = window.devicePixelRatio || 1;

  // 1. 主光具座画布
  if (benchCanvas && benchCanvas.parentElement) {
    const bRect = benchCanvas.parentElement.getBoundingClientRect();
    const bW = Math.max(300, Math.floor(bRect.width || 640));
    const bH = Math.max(280, Math.floor(bRect.height || 350));
    benchCanvas.width = Math.floor(bW * dpr);
    benchCanvas.height = Math.floor(bH * dpr);
    benchCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const spanX = coord.maxXCm - coord.minXCm; // 78 cm
    coord.scale = Math.max(1, Math.min(bW / spanX, bH / 16.5));
    coord.lensX = bW * (-coord.minXCm / spanX);
    coord.axisY = bH * 0.50;
  }

  // 2. 右侧对照画布
  if (compareCanvas && compareCanvas.parentElement) {
    const cRect = compareCanvas.parentElement.getBoundingClientRect();
    const cW = Math.max(200, Math.floor(cRect.width || 280));
    const cH = Math.max(160, Math.floor(cRect.height || 190));
    compareCanvas.width = Math.floor(cW * dpr);
    compareCanvas.height = Math.floor(cH * dpr);
    cmpCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  // 3. 底部三张原理迷你画布
  ['miniCardCamera', 'miniCardProjector', 'miniCardMagnifier'].forEach((id) => {
    const el = document.getElementById(id);
    if (el && el.parentElement) {
      const r = el.parentElement.getBoundingClientRect();
      const w = Math.max(200, Math.floor(r.width || 280));
      const h = Math.max(110, Math.floor(r.height || 135));
      el.width = Math.floor(w * dpr);
      el.height = Math.floor(h * dpr);
      el.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  });
}

/**
 * 绘制带传播方向箭头的光学射线
 */
function drawRayWithArrow(ctx, x1, y1, x2, y2, color, arrowPos = 0.52, dashed = false) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy);
  if (len < 5) return;

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = dashed ? 1.5 : 1.85;
  if (dashed) {
    ctx.setLineDash([5, 4]);
  }
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();
  ctx.setLineDash([]);

  if (!dashed && len >= 18) {
    const angle = Math.atan2(dy, dx);
    const ax = x1 + dx * arrowPos;
    const ay = y1 + dy * arrowPos;
    const aLen = 8.5;
    const spread = 0.42;
    ctx.beginPath();
    ctx.moveTo(ax, ay);
    ctx.lineTo(ax - aLen * Math.cos(angle - spread), ay - aLen * Math.sin(angle - spread));
    ctx.lineTo(ax - aLen * 0.62 * Math.cos(angle), ay - aLen * 0.62 * Math.sin(angle));
    ctx.lineTo(ax - aLen * Math.cos(angle + spread), ay - aLen * Math.sin(angle + spread));
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

/**
 * 绘制物体或成像竖直矢量箭头（支持正立、倒立、实像与虚线虚像）
 */
function drawObjectOrImageArrow(ctx, xPx, axisYPx, signedHeightPx, color, isVirtual = false) {
  const absH = Math.abs(signedHeightPx);
  if (absH < 2) return;

  const dir = signedHeightPx >= 0 ? -1 : 1; // -1 向上（正立），+1 向下（倒立）
  const tipY = axisYPx + dir * absH;
  const headH = Math.min(13, absH * 0.38);
  const headW = Math.min(7.5, absH * 0.25);

  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = isVirtual ? 2.4 : 3.2;
  ctx.lineCap = 'round';
  if (isVirtual) {
    ctx.setLineDash([5, 4]);
  }

  ctx.beginPath();
  ctx.moveTo(xPx, axisYPx);
  ctx.lineTo(xPx, tipY - dir * headH * 0.65);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.beginPath();
  ctx.moveTo(xPx, tipY);
  ctx.lineTo(xPx - headW, tipY - dir * headH);
  ctx.lineTo(xPx + headW, tipY - dir * headH);
  ctx.closePath();
  if (isVirtual) {
    ctx.fillStyle = 'rgba(16, 185, 129, 0.22)';
    ctx.fill();
    ctx.stroke();
  } else {
    ctx.fill();
  }
  ctx.restore();
}

/**
 * 绘制薄双凸透镜与光心 O（半透明填充 + 主平面虚线，确保单次折射交点清晰可见）
 */
function drawConvexLens(ctx, lensX, axisY, halfH, rx, labelTop = true) {
  const thinRx = Math.max(4.0, Math.min(5.5, rx * 0.58));
  ctx.save();
  const grad = ctx.createLinearGradient(lensX - thinRx, axisY, lensX + thinRx, axisY);
  grad.addColorStop(0, 'rgba(186, 230, 253, 0.30)');
  grad.addColorStop(0.5, 'rgba(224, 242, 254, 0.38)');
  grad.addColorStop(1, 'rgba(125, 211, 252, 0.30)');
  ctx.fillStyle = grad;
  ctx.strokeStyle = '#1e567a';
  ctx.lineWidth = 2.0;

  ctx.beginPath();
  ctx.ellipse(lensX, axisY, thinRx, halfH, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // 薄透镜主平面中心虚线（单次折射发生面）
  ctx.save();
  ctx.strokeStyle = 'rgba(30, 86, 122, 0.38)';
  ctx.lineWidth = 1;
  ctx.setLineDash([3, 3]);
  ctx.beginPath();
  ctx.moveTo(lensX, axisY - halfH);
  ctx.lineTo(lensX, axisY + halfH);
  ctx.stroke();
  ctx.restore();

  // 光心 O
  ctx.fillStyle = '#0f172a';
  ctx.beginPath();
  ctx.arc(lensX, axisY, 2.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.font = '700 12px "Inter", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText('O', lensX + 5, axisY + 4);

  if (labelTop) {
    ctx.fillStyle = '#0f4c81';
    ctx.font = '600 13px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'bottom';
    ctx.fillText('凸透镜', lensX, axisY - halfH - 6);
  }
  ctx.restore();
}

/**
 * 渲染顶部主光具座交互画布
 */
function renderMainBench() {
  if (!benchCtx || !benchCanvas) return;
  const dpr = window.devicePixelRatio || 1;
  const width = benchCanvas.width / dpr;
  const height = benchCanvas.height / dpr;
  if (width <= 10 || height <= 10) return;

  const ctx = benchCtx;
  const optics = analyzeOptics();
  ctx.clearRect(0, 0, width, height);

  const lensX = coord.lensX;
  const axisY = coord.axisY;
  const f = state.f;

  // 1. 绘制物距三大功能区间背景色带（u > 2f 照相机 / f < u < 2f 投影仪 / u < f 放大镜）
  if (state.showZones) {
    const xLeftEdge = cmToPxX(coord.minXCm + 1);
    const x2F = cmToPxX(-2 * f);
    const xF = cmToPxX(-f);
    const bandTop = axisY + 26;
    const bandH = 22;

    const bands = [
      { x1: xLeftEdge, x2: x2F, bg: 'rgba(14, 165, 233, 0.12)', text: '照相机 (u > 2f)', tc: '#0369a1' },
      { x1: x2F, x2: xF, bg: 'rgba(245, 158, 11, 0.14)', text: '投影仪 (f < u < 2f)', tc: '#b45309' },
      { x1: xF, x2: lensX, bg: 'rgba(16, 185, 129, 0.14)', text: '放大镜 (u < f)', tc: '#047857' }
    ];

    bands.forEach((b) => {
      ctx.save();
      ctx.fillStyle = b.bg;
      ctx.beginPath();
      ctx.roundRect(b.x1 + 2, bandTop, Math.max(0, b.x2 - b.x1 - 4), bandH, 6);
      ctx.fill();

      ctx.fillStyle = b.tc;
      ctx.font = '600 11px "Noto Sans SC", sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.text, (b.x1 + b.x2) / 2, bandTop + bandH / 2);
      ctx.restore();
    });
  }

  // 2. 主光轴
  ctx.save();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.5;
  ctx.setLineDash([6, 5]);
  ctx.beginPath();
  ctx.moveTo(12, axisY);
  ctx.lineTo(width - 12, axisY);
  ctx.stroke();
  ctx.restore();

  // 3. 焦点 F 与二倍焦距点 2F
  [
    { xCm: -2 * f, label: '2F' },
    { xCm: -f, label: 'F' },
    { xCm: f, label: 'F' },
    { xCm: 2 * f, label: '2F' }
  ].forEach((m) => {
    const px = cmToPxX(m.xCm);
    ctx.save();
    ctx.fillStyle = '#0284c7';
    ctx.beginPath();
    ctx.arc(px, axisY, 3.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.font = '700 12px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(m.label, px, axisY + 6);
    ctx.restore();
  });

  // 4. 先绘制薄凸透镜，再绘制光线，使光线在接触透镜玻璃表面的瞬间发生单次折射
  const lensHalfH = 6.2 * coord.scale;
  const lensRx = Math.max(7, 0.85 * coord.scale);
  const thinRx = Math.max(4.0, Math.min(5.5, lensRx * 0.58));
  drawConvexLens(ctx, lensX, axisY, lensHalfH, lensRx, true);

  // 5. 绘制两条经典特征光线（含 propagation 方向箭头）
  const objX = cmToPxX(-state.u);
  const objH = state.objectHeight * coord.scale;
  const objTipY = axisY - objH;

  // 光线 1 接触凸透镜左侧玻璃表面的交点
  const hitRatio = Math.min(1, Math.abs(objTipY - axisY) / lensHalfH);
  const ray1HitX = lensX - thinRx * Math.sqrt(1 - hitRatio * hitRatio);

  const rightBoundCm = coord.maxXCm - 1.5;
  const leftBoundCm = coord.minXCm + 1.5;

  if (state.showRays) {
    // 入射光线：物体顶端 -> 凸透镜玻璃表面 / 光心
    drawRayWithArrow(ctx, objX, objTipY, ray1HitX, objTipY, '#d97706', 0.55, false);
    drawRayWithArrow(ctx, objX, objTipY, lensX, axisY, '#0284c7', 0.55, false);

    if (optics.isNoImage) {
      // u = f：折射光线从接触点平行射出
      const endPxX = cmToPxX(rightBoundCm);
      const slope2 = (axisY - objTipY) / (lensX - objX);
      const r1EndY = objTipY + slope2 * (endPxX - ray1HitX);
      const r2EndY = cmToPxY(-(state.objectHeight / state.u) * rightBoundCm);
      drawRayWithArrow(ctx, ray1HitX, objTipY, endPxX, r1EndY, '#d97706', 0.45, false);
      drawRayWithArrow(ctx, lensX, axisY, endPxX, r2EndY, '#0284c7', 0.45, false);
    } else if (optics.isReal) {
      // 实像 (u > f)：折射光线从接触点出发，在右侧像点汇聚
      const vPxX = cmToPxX(optics.vSigned);
      const imgTipPxY = cmToPxY(optics.imageHeight);
      const extCm = Math.min(rightBoundCm, optics.vSigned + 3.5);
      const extPxX = cmToPxX(extCm);
      const r1Slope = (imgTipPxY - objTipY) / (vPxX - ray1HitX);
      const r1ExtY = objTipY + r1Slope * (extPxX - ray1HitX);
      const r2ExtY = cmToPxY(-(state.objectHeight / state.u) * extCm);

      drawRayWithArrow(ctx, ray1HitX, objTipY, extPxX, r1ExtY, '#d97706', 0.48, false);
      drawRayWithArrow(ctx, lensX, axisY, extPxX, r2ExtY, '#0284c7', 0.48, false);

      // 实像箭头（若汇聚点在画布内则直接绘制）
      if (optics.vSigned <= rightBoundCm) {
        const imgColor = optics.zone === 'gt2f' ? '#0284c7' : optics.zone === 'between' ? '#d97706' : '#475569';
        drawObjectOrImageArrow(ctx, vPxX, axisY, optics.imageHeight * coord.scale, imgColor, false);

        ctx.save();
        ctx.fillStyle = imgColor;
        ctx.font = '600 12px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        const imgTipYLabel = axisY + Math.abs(optics.imageHeight) * coord.scale;
        ctx.fillText(optics.natureLabel, vPxX, Math.min(height - 20, imgTipYLabel + 6));
        ctx.restore();
      } else {
        ctx.save();
        ctx.fillStyle = '#d97706';
        ctx.font = '600 12px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(`→ 汇聚于右侧 v = ${optics.vSigned.toFixed(1)} cm 处`, width - 16, axisY - 12);
        ctx.restore();
      }
    } else {
      // 虚像 (u < f)：折射光线从接触点发散向右，反向延长线（虚线）在左侧汇聚
      const vAbs = Math.abs(optics.vSigned);
      const vImgPxX = cmToPxX(-vAbs);
      const vImgTipPxY = cmToPxY(optics.imageHeight);

      const rightEndPxX = cmToPxX(24);
      const r1Slope = (objTipY - vImgTipPxY) / (ray1HitX - vImgPxX);
      const r1RightY = objTipY + r1Slope * (rightEndPxX - ray1HitX);
      const r2RightY = cmToPxY(-(state.objectHeight / state.u) * 24);
      drawRayWithArrow(ctx, ray1HitX, objTipY, rightEndPxX, r1RightY, '#d97706', 0.55, false);
      drawRayWithArrow(ctx, lensX, axisY, rightEndPxX, r2RightY, '#0284c7', 0.55, false);

      const vClampedLeftCm = Math.max(leftBoundCm, -vAbs);
      const leftPxX = cmToPxX(vClampedLeftCm);
      const v1LeftY = objTipY + r1Slope * (leftPxX - ray1HitX);
      const v2LeftY = cmToPxY(-(state.objectHeight / state.u) * vClampedLeftCm);

      drawRayWithArrow(ctx, ray1HitX, objTipY, leftPxX, v1LeftY, '#d97706', 0.5, true);
      drawRayWithArrow(ctx, objX, objTipY, leftPxX, v2LeftY, '#0284c7', 0.5, true);

      if (-vAbs >= leftBoundCm) {
        drawObjectOrImageArrow(ctx, leftPxX, axisY, optics.imageHeight * coord.scale, '#059669', true);
        ctx.save();
        ctx.fillStyle = '#047857';
        ctx.font = '600 12px "Noto Sans SC", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'bottom';
        const vTipY = axisY - optics.imageHeight * coord.scale;
        ctx.fillText('正立、放大的虚像', leftPxX, Math.max(18, vTipY - 6));
        ctx.restore();
      }
    }
  }

  // 6. 绘制可拖拽的明亮物体
  if (state.dragging || state.hoverObject) {
    ctx.save();
    ctx.fillStyle = 'rgba(14, 165, 233, 0.15)';
    ctx.beginPath();
    ctx.roundRect(objX - 15, objTipY - 8, 30, objH + 14, 8);
    ctx.fill();
    ctx.restore();
  }
  drawObjectOrImageArrow(ctx, objX, axisY, objH, '#0f4c81', false);

  ctx.save();
  ctx.fillStyle = '#0f4c81';
  ctx.font = '600 13px "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';
  ctx.fillText('物体', objX, objTipY - 7);
  ctx.restore();
}

/**
 * 渲染右侧“实物 vs 成像”大小与正倒对比小窗
 */
function renderCompareView() {
  if (!cmpCtx || !compareCanvas) return;
  const dpr = window.devicePixelRatio || 1;
  const w = compareCanvas.width / dpr;
  const h = compareCanvas.height / dpr;
  if (w <= 10 || h <= 10) return;

  const ctx = cmpCtx;
  const optics = analyzeOptics();
  ctx.clearRect(0, 0, w, h);

  const midY = h * 0.52;
  const leftX = w * 0.28;
  const rightX = w * 0.72;

  // 中心基准参考线
  ctx.save();
  ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 4]);
  ctx.beginPath();
  ctx.moveTo(16, midY);
  ctx.lineTo(w - 16, midY);
  ctx.stroke();

  // 中间分隔竖线
  ctx.beginPath();
  ctx.moveTo(w / 2, 16);
  ctx.lineTo(w / 2, h - 16);
  ctx.stroke();
  ctx.restore();

  // 左侧：原物体标准高度 (34px)
  const baseObjPx = 34;
  drawObjectOrImageArrow(ctx, leftX, midY, baseObjPx, '#38bdf8', false);
  ctx.save();
  ctx.fillStyle = '#cbd5e1';
  ctx.font = '600 12px "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('原物体（正立）', leftX, h - 14);
  ctx.restore();

  // 右侧：对应的成像大小与正倒
  if (optics.isNoImage) {
    ctx.save();
    ctx.fillStyle = '#fbbf24';
    ctx.font = '600 13px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('折射光平行', rightX, midY - 10);
    ctx.fillText('不成像', rightX, midY + 12);
    ctx.restore();
  } else {
    const clampedMag = Math.min(2.2, Math.max(0.28, optics.magnification));
    const imgPx = baseObjPx * clampedMag * (optics.isReal ? -1 : 1);
    const imgColor = optics.isReal ? '#fb923c' : '#34d399';
    drawObjectOrImageArrow(ctx, rightX, midY, imgPx, imgColor, !optics.isReal);

    ctx.save();
    ctx.fillStyle = '#cbd5e1';
    ctx.font = '600 12px "Noto Sans SC", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText(optics.natureLabel, rightX, h - 14);
    ctx.restore();
  }
}

/**
 * 渲染底部三张总结示意图卡片内的精简原理光路
 */
function renderMiniSchematicCard(canvasId, presetU, color) {
  const el = document.getElementById(canvasId);
  if (!el) return;
  const ctx = el.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  const w = el.width / dpr;
  const h = el.height / dpr;
  if (w <= 10 || h <= 10) return;

  ctx.clearRect(0, 0, w, h);

  const f = 10;
  const optics = analyzeOptics(presetU, f, 1.8);
  const scale = Math.min(w / 62, h / 11.5);
  const lensX = w * 0.48;
  const axisY = h * 0.52;

  // 主光轴
  ctx.save();
  ctx.strokeStyle = '#94a3b8';
  ctx.lineWidth = 1.2;
  ctx.setLineDash([4, 3]);
  ctx.beginPath();
  ctx.moveTo(10, axisY);
  ctx.lineTo(w - 10, axisY);
  ctx.stroke();
  ctx.restore();

  // F 与 2F 刻度点
  [-2 * f, -f, f, 2 * f].forEach((xCm) => {
    const px = lensX + xCm * scale;
    ctx.save();
    ctx.fillStyle = '#475569';
    ctx.beginPath();
    ctx.arc(px, axisY, 2.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.font = '600 9.5px "Inter", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillText(Math.abs(xCm) === 2 * f ? '2F' : 'F', px, axisY + 4);
    ctx.restore();
  });

  const objX = lensX - presetU * scale;
  const objH = 1.8 * scale;
  const objTipY = axisY - objH;

  // 先绘制薄凸透镜，再绘制光线（在接触透镜玻璃表面处发生单次折射）
  const miniHalfH = 4.4 * scale;
  const miniThinRx = Math.max(4.0, Math.min(5.5, 5.2 * 0.58));
  drawConvexLens(ctx, lensX, axisY, miniHalfH, 5.2, false);

  const miniRatio = Math.min(1, Math.abs(objTipY - axisY) / miniHalfH);
  const miniHitX = lensX - miniThinRx * Math.sqrt(1 - miniRatio * miniRatio);

  // 入射光线
  drawRayWithArrow(ctx, objX, objTipY, miniHitX, objTipY, color, 0.55, false);
  drawRayWithArrow(ctx, objX, objTipY, lensX, axisY, color, 0.55, false);

  if (optics.isReal) {
    const imgX = lensX + optics.vSigned * scale;
    const imgTipY = axisY + Math.abs(optics.imageHeight) * scale;
    drawRayWithArrow(ctx, miniHitX, objTipY, imgX, imgTipY, color, 0.55, false);
    drawRayWithArrow(ctx, lensX, axisY, imgX, imgTipY, color, 0.55, false);
    drawObjectOrImageArrow(ctx, imgX, axisY, optics.imageHeight * scale, color, false);
  } else {
    const vImgX = lensX - Math.abs(optics.vSigned) * scale;
    const vImgTipY = axisY - optics.imageHeight * scale;
    const rightX = lensX + 18 * scale;
    const r1Slope = (objTipY - vImgTipY) / (miniHitX - vImgX);
    const r1Y = objTipY + r1Slope * (rightX - miniHitX);
    const r2Y = axisY - (-(1.8 / presetU) * 18) * scale;
    drawRayWithArrow(ctx, miniHitX, objTipY, rightX, r1Y, color, 0.55, false);
    drawRayWithArrow(ctx, lensX, axisY, rightX, r2Y, color, 0.55, false);

    drawRayWithArrow(ctx, miniHitX, objTipY, vImgX, vImgTipY, color, 0.5, true);
    drawRayWithArrow(ctx, objX, objTipY, vImgX, vImgTipY, color, 0.5, true);
    drawObjectOrImageArrow(ctx, vImgX, axisY, optics.imageHeight * scale, color, true);
  }

  // 物体
  drawObjectOrImageArrow(ctx, objX, axisY, objH, color, false);
}

/**
 * 更新界面文字、卡片高亮与总表高亮状态
 */
function updateUI() {
  const optics = analyzeOptics();

  document.getElementById('sliderU').value = state.u;
  document.getElementById('labelU').textContent = state.u.toFixed(1);

  document.getElementById('valRange').textContent = optics.rangeLabel;
  document.getElementById('valVRange').textContent = optics.vRangeLabel;
  document.getElementById('valNature').textContent = optics.natureLabel;
  document.getElementById('valMag').textContent = optics.magText;
  document.getElementById('appTagBadge').textContent = `应用：${optics.appLabel}`;

  const badge = document.getElementById('benchStateBadge');
  const dot = document.getElementById('zoneDot');
  if (optics.zone === 'gt2f') {
    badge.className = 'px-3 py-1.5 rounded-xl text-xs font-bold shadow-sm bg-sky-100 text-sky-900 border border-sky-300';
    dot.className = 'inline-block w-2.5 h-2.5 rounded-full bg-sky-600';
  } else if (optics.zone === 'between') {
    badge.className = 'px-3 py-1.5 rounded-xl text-xs font-bold shadow-sm bg-amber-100 text-amber-900 border border-amber-300';
    dot.className = 'inline-block w-2.5 h-2.5 rounded-full bg-amber-500';
  } else if (optics.zone === 'ltf') {
    badge.className = 'px-3 py-1.5 rounded-xl text-xs font-bold shadow-sm bg-emerald-100 text-emerald-900 border border-emerald-300';
    dot.className = 'inline-block w-2.5 h-2.5 rounded-full bg-emerald-600';
  } else {
    badge.className = 'px-3 py-1.5 rounded-xl text-xs font-bold shadow-sm bg-slate-200 text-slate-800 border border-slate-300';
    dot.className = 'inline-block w-2.5 h-2.5 rounded-full bg-slate-600';
  }
  badge.textContent = `${optics.appLabel} (${optics.rangeLabel})：${optics.natureLabel}`;

  // 高亮底部三张应用卡片
  const cardMap = {
    cardCamera: optics.zone === 'gt2f' ? 'border-sky-500 ring-2 ring-sky-200' : 'border-transparent',
    cardProjector: optics.zone === 'between' ? 'border-amber-500 ring-2 ring-amber-200' : 'border-transparent',
    cardMagnifier: optics.zone === 'ltf' ? 'border-emerald-500 ring-2 ring-emerald-200' : 'border-transparent'
  };
  Object.entries(cardMap).forEach(([id, borderCls]) => {
    const el = document.getElementById(id);
    const baseBg = id === 'cardCamera' ? 'bg-sky-50/70' : id === 'cardProjector' ? 'bg-amber-50/80' : 'bg-emerald-50/80';
    el.className = `app-card cursor-pointer rounded-2xl border-2 ${borderCls} ${baseBg} p-4 shadow-sm hover:shadow-md transition flex flex-col justify-between gap-2.5`;
  });

  // 高亮规律总表对应行
  ['gt2f', 'eq2f', 'between', 'eqf', 'ltf'].forEach((z) => {
    const row = document.getElementById(`row-${z}`);
    if (!row) return;
    if (z === optics.zone) {
      row.classList.add('bg-amber-100/75');
    } else {
      row.classList.remove('bg-amber-100/75');
    }
  });
}

function renderAll() {
  try {
    updateUI();
    renderMainBench();
    renderCompareView();
    renderMiniSchematicCard('miniCardCamera', 26.0, '#0284c7');
    renderMiniSchematicCard('miniCardProjector', 15.0, '#d97706');
    renderMiniSchematicCard('miniCardMagnifier', 6.0, '#059669');
  } catch (err) {
    console.error('渲染总结交互示意图时发生错误:', err);
  }
}

/**
 * 主画布拖拽物体交互
 */
function hitTestObject(x, y) {
  const objX = cmToPxX(-state.u);
  const objH = state.objectHeight * coord.scale;
  const axisY = coord.axisY;
  return Math.abs(x - objX) <= 24 && y >= axisY - objH - 22 && y <= axisY + 18;
}

benchCanvas.addEventListener('pointerdown', (evt) => {
  const rect = benchCanvas.getBoundingClientRect();
  const x = evt.clientX - rect.left;
  const y = evt.clientY - rect.top;
  if (!hitTestObject(x, y)) return;

  state.animatingU = false;
  state.dragging = true;
  benchCanvas.setPointerCapture(evt.pointerId);
  state.dragOffsetCm = pxToCmX(x) - (-state.u);
  renderAll();
});

benchCanvas.addEventListener('pointermove', (evt) => {
  const rect = benchCanvas.getBoundingClientRect();
  const x = evt.clientX - rect.left;
  const y = evt.clientY - rect.top;

  if (state.dragging) {
    const newObjX = pxToCmX(x) - state.dragOffsetCm;
    const clampedU = Math.max(4.0, Math.min(34.0, -newObjX));
    state.u = Math.round(clampedU * 5) / 5;
    renderAll();
    return;
  }

  const hover = hitTestObject(x, y);
  if (hover !== state.hoverObject) {
    state.hoverObject = hover;
    benchCanvas.style.cursor = hover ? 'ew-resize' : 'default';
    renderMainBench();
  }
});

function endDrag(evt) {
  if (state.dragging) {
    state.dragging = false;
    if (evt && evt.pointerId !== undefined) {
      try {
        benchCanvas.releasePointerCapture(evt.pointerId);
      } catch (e) {}
    }
    renderAll();
  }
}

benchCanvas.addEventListener('pointerup', endDrag);
benchCanvas.addEventListener('pointercancel', endDrag);

// 控件事件绑定
document.getElementById('sliderU').addEventListener('input', (evt) => {
  state.animatingU = false;
  state.u = parseFloat(evt.target.value);
  renderAll();
});

document.getElementById('toggleZones').addEventListener('change', (evt) => {
  state.showZones = evt.target.checked;
  renderAll();
});

document.getElementById('toggleRays').addEventListener('change', (evt) => {
  state.showRays = evt.target.checked;
  renderAll();
});

// 快捷跳转按钮、应用卡片与表格行点击联动
document.querySelectorAll('.zone-jump-btn, .app-card, .rule-row').forEach((el) => {
  el.addEventListener('click', () => {
    state.targetU = parseFloat(el.dataset.u);
    state.animatingU = true;
  });
});

function animationLoop() {
  if (state.animatingU) {
    const diff = state.targetU - state.u;
    if (Math.abs(diff) < 0.06) {
      state.u = Math.round(state.targetU * 10) / 10;
      state.animatingU = false;
    } else {
      state.u += diff * 0.16;
    }
    renderAll();
  }
  requestAnimationFrame(animationLoop);
}

window.addEventListener('resize', () => {
  resizeAllCanvases();
  renderAll();
});

window.onload = function () {
  try {
    resizeAllCanvases();
    renderAll();
    animationLoop();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(() => {
        resizeAllCanvases();
        renderAll();
      });
      if (benchCanvas && benchCanvas.parentElement) observer.observe(benchCanvas.parentElement);
      if (compareCanvas && compareCanvas.parentElement) observer.observe(compareCanvas.parentElement);
      ['miniCardCamera', 'miniCardProjector', 'miniCardMagnifier'].forEach((id) => {
        const el = document.getElementById(id);
        if (el && el.parentElement) observer.observe(el.parentElement);
      });
    }
  } catch (err) {
    console.error('初始化总结交互示意图失败:', err);
  }
};
