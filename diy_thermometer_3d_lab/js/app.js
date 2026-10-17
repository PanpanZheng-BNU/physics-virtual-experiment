// --- Simulation State & Physical Constants ---
        const state = {
            currentLesson: 1,
            envTemp: 25.0,           // Target environment temperature (°C)
            internalTemp: 25.0,      // Current liquid temperature inside bulb (°C)
            tubeType: 'wide',        // 'wide' (r=0.22) or 'narrow' (r=0.11)
            wallType: 'thick',       // 'thick' (slow heat transfer) or 'thin' (fast heat transfer)
            scaleMode: 'none',       // 'none' | 'calibrate' | 'full'
            envMode: 'room',         // 'ice' | 'room' | 'boil' | 'custom'
            marked0: false,
            marked100: false,
            // Geometry & Fluid parameters
            tubeStartY: -0.9,        // Bottom of capillary tube inside vial neck
            zeroLiquidOffset: 1.4,   // Column height at 0°C so meniscus is at y = +0.5 (clearly above vial & stopper)
            baseLiquidY: 0.5,        // Y coordinate of 0°C liquid meniscus in 3D world (-0.9 + 1.4 = 0.5)
            wideSpan: 2.6,           // Height change for 0->100°C in wide tube (2.6 units)
            narrowSpan: 6.3,         // Height change for 0->100°C in narrow tube (6.3 units)
            historyEnv: [],
            historyInternal: []
        };

        // --- Curriculum Lessons Data ---
        const lessons = {
            1: {
                badge: "模块 1 · 核心原理",
                title: "1. 原理：液体的热胀冷缩",
                desc: "在小玻璃瓶里装满带颜色的水（红墨水），给小瓶配一个橡皮塞，橡皮塞上插进一根细玻璃管，使橡皮塞塞住瓶口。当外界温度升高时，瓶内液体受热膨胀，体积增大，液柱沿细管上升；温度降低时，液体遇冷收缩，液柱下降。",
                formulaTitle: "液体体积热膨胀公式",
                formulaContent: "V(T) = V₀ · (1 + β · ΔT)",
                formulaNote: "β 为液体体积膨胀系数。由于玻璃瓶容积几乎不变，多出来的液体体积 ΔV 只能被迫挤入上方的细玻璃管中。",
                actionsHtml: `
                    <div class="p-3 rounded-xl bg-blue-500/10 border border-blue-400/30 text-xs text-blue-200 space-y-2">
                        <div class="font-bold text-white flex items-center gap-1.5">💡 交互实验建议：</div>
                        <p>点击右侧的 <span class="text-red-300 font-semibold">【标准沸水 100°C】</span> 或 <span class="text-cyan-300 font-semibold">【冰水混合物 0°C】</span>，观察 3D 烧杯中红墨水液柱的升降，并留意左下方微观分子热运动速度与间距的变化。</p>
                    </div>
                `
            },
            2: {
                badge: "模块 2 · 结构改进 ①",
                title: "2.1 让液柱变化更明显：使细管更细",
                desc: "如果温度变化较小时，液体膨胀的体积 ΔV 非常微小。若玻璃管较粗，液柱上升的高度 Δh 几乎看不出来。将玻璃管换成内径极小的毛细管（使细管更细），相同的膨胀体积 ΔV 就能转化为显著的液柱高度变化！",
                formulaTitle: "圆柱体体积与液柱高度关系（转换法/放大法）",
                formulaContent: "Δh = ΔV / S = ΔV / (π · r²)",
                formulaNote: "当内半径 r 减半时，横截面积 S 变为原来的 1/4，相同温度变化引起的液柱升降幅度 Δh 将成倍放大！",
                actionsHtml: `
                    <div class="p-3 rounded-xl bg-sky-500/10 border border-sky-400/30 text-xs text-sky-200 space-y-2">
                        <div class="font-bold text-white">🔬 对比实验操作：</div>
                        <p>已为您自动开启<span class="text-sky-300 font-semibold">【极细毛细管】</span>。请在右侧来回切换“普通粗细管”与“极细毛细管”，观察在相同温度下液柱高度的巨大差异！</p>
                    </div>
                `
            },
            3: {
                badge: "模块 3 · 结构改进 ②",
                title: "2.2 提高传热效率：使用更薄的玻璃瓶",
                desc: "玻璃是热的不良导体。如果测温玻璃瓶的瓶壁很厚，外界热量传递到瓶内液体需要较长时间，导致测温用时过长、读数滞后。改用更薄的玻璃瓶壁（并适当减小体积），可以减小热阻，让内部液体迅速与待测环境达到热平衡。",
                formulaTitle: "傅里叶热传导定律（跨壁导热速率）",
                formulaContent: "Q / t = k · A · (T_环境 - T_内部) / d",
                formulaNote: "导热速率与玻璃瓶壁厚度 d 成反比。壁厚 d 越薄，热传递越快，右下角的红线（内部液温）追随蓝线（环境温度）的用时越短。",
                actionsHtml: `
                    <div class="p-3 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200 space-y-2">
                        <div class="font-bold text-white">⏱️ 测温响应对比实验：</div>
                        <p>1. 先选择<span class="text-amber-300 font-semibold">【厚壁玻璃瓶】</span>，点击 100°C 沸水，观察液柱缓慢爬升的过程；<br>2. 再切换为<span class="text-amber-300 font-semibold">【薄壁玻璃瓶】</span>，点击 0°C 冰水，体验瞬间响应的传热效率！</p>
                    </div>
                `
            },
            4: {
                badge: "模块 4 · 结构改进 ③",
                title: "2.3 使得数值可以量化：加上刻度",
                desc: "仅有玻璃瓶和细管只能定性判断温度的“高”或“低”（这是一支伽利略式的演示温度计），无法读出具体数值。为了能够定量测量温度，我们需要在细管旁安装刻度标尺，将液柱位置转化为可读取的数字。",
                formulaTitle: "线性刻度插值原理",
                formulaContent: "t = [(h_t - h₀) / (h₁₀₀ - h₀)] × 100 °C",
                formulaNote: "在液体膨胀均匀的范围内，液柱高度 h 与温度 t 呈线性关系，因此可以在基准点之间进行等分刻画。",
                actionsHtml: `
                    <div class="p-3 rounded-xl bg-emerald-500/10 border border-emerald-400/30 text-xs text-emerald-200 space-y-2">
                        <div class="font-bold text-white">📏 量化读数体验：</div>
                        <p>已为您安装<span class="text-emerald-300 font-semibold">【完整刻度板】</span>。拖动右侧温度滑块到任意温度（例如 37°C 或 65°C），观察液柱凹液面与 3D 刻度板的精准对齐。</p>
                    </div>
                `
            },
            5: {
                badge: "模块 5 · 温标定义与标定",
                title: "3. 摄氏温度 (℃) 的定义与标定实验",
                desc: "摄氏温标规定：在标准大气压下，把【冰水混合物】的温度定为 0 摄氏度（0℃），把【沸水】的温度定为 100 摄氏度（100℃）。在 0℃ 和 100℃ 之间分成 100 等份，每一等份代表 1 摄氏度（1℃）。",
                formulaTitle: "摄氏温标 (Celsius Scale) 标准定义",
                formulaContent: "1 atm 下：冰水混合物 = 0°C ，沸水 = 100°C",
                formulaNote: "100 等份均分：ΔL₁℃ = (L₁₀₀ - L₀) / 100。低于 0℃ 或高于 100℃ 可按同样间距向外延伸。",
                actionsHtml: `
                    <div class="p-3 rounded-xl bg-purple-500/15 border border-purple-400/40 text-xs text-purple-200 space-y-2">
                        <div class="font-bold text-white">🎯 亲手标定摄氏温度计（三步法）：</div>
                        <ol class="list-decimal list-inside space-y-1 text-slate-200">
                            <li>点击右侧 <span class="text-cyan-300 font-semibold">【🧊 冰水混合物 0°C】</span>，待液柱稳定后点击 <span class="text-cyan-300">“标记 0°C 液面”</span>；</li>
                            <li>点击右侧 <span class="text-red-300 font-semibold">【🔥 标准沸水 100°C】</span>，待液柱稳定后点击 <span class="text-red-300">“标记 100°C 液面”</span>；</li>
                            <li>完成两个定点标记后，系统将自动把两标记间 100 等分生成摄氏刻度尺！</li>
                        </ol>
                    </div>
                `
            }
        };

        const container = document.getElementById('canvas-container');
        const scene = new THREE.Scene();
        scene.background = new THREE.Color(0x0b1120);
        scene.fog = new THREE.FogExp2(0x0b1120, 0.025);

        const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100);
        camera.position.set(0, 2.2, 13.5);

        const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
        renderer.shadowMap.enabled = true;
        renderer.shadowMap.type = THREE.PCFSoftShadowMap;
        renderer.toneMapping = THREE.ACESFilmicToneMapping;
        renderer.toneMappingExposure = 1.15;
        container.appendChild(renderer.domElement);

        const controls = new THREE.OrbitControls(camera, renderer.domElement);
        controls.enableDamping = true;
        controls.dampingFactor = 0.06;
        controls.target.set(0, 1.5, 0);
        controls.maxPolarAngle = Math.PI / 2 + 0.15;
        controls.minDistance = 5;
        controls.maxDistance = 24;

        // Lighting Setup
        const ambientLight = new THREE.AmbientLight(0xdbeafe, 0.65);
        scene.add(ambientLight);

        const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
        dirLight.position.set(8, 15, 10);
        dirLight.castShadow = true;
        dirLight.shadow.mapSize.width = 2048;
        dirLight.shadow.mapSize.height = 2048;
        scene.add(dirLight);

        const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.7);
        rimLight.position.set(-10, 6, -8);
        scene.add(rimLight);

        const bottomGlowLight = new THREE.PointLight(0xff5500, 0, 8);
        bottomGlowLight.position.set(0, -3.4, 0);
        scene.add(bottomGlowLight);

        // Laboratory Bench & Grid
        const tableGeo = new THREE.CylinderGeometry(9, 9.5, 0.5, 64);
        const tableMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.4, metalness: 0.2 });
        const tableMesh = new THREE.Mesh(tableGeo, tableMat);
        tableMesh.position.y = -4.2;
        tableMesh.receiveShadow = true;
        scene.add(tableMesh);

        const gridHelper = new THREE.PolarGridHelper(9, 16, 8, 64, 0x334155, 0x1e293b);
        gridHelper.position.y = -3.94;
        scene.add(gridHelper);

        // Retort Stand (铁架台)
        const standGroup = new THREE.Group();
        const metalMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.8, roughness: 0.25 });
        const darkMetalMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.7, roughness: 0.4 });

        // Stand Base
        const standBase = new THREE.Mesh(new THREE.BoxGeometry(5.2, 0.3, 3.6), darkMetalMat);
        standBase.position.set(-0.6, -3.8, -0.5);
        standBase.receiveShadow = true;
        standGroup.add(standBase);

        // Vertical Rod
        const standRod = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 12.5, 24), metalMat);
        standRod.position.set(-2.6, 2.4, -0.5);
        standGroup.add(standRod);

        // Top Clamp Arm holding Thermometer
        const clampArm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.7, 16), metalMat);
        clampArm.rotation.z = Math.PI / 2;
        clampArm.position.set(-1.3, 4.8, -0.25);
        standGroup.add(clampArm);

        const clampRing = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.06, 16, 32), darkMetalMat);
        clampRing.rotation.x = Math.PI / 2;
        clampRing.position.set(0, 4.8, 0);
        standGroup.add(clampRing);

        // Heating Tripod / Platform under Beaker
        const burnerBase = new THREE.Mesh(new THREE.CylinderGeometry(2.3, 2.5, 0.18, 32), darkMetalMat);
        burnerBase.position.set(0, -3.55, 0);
        standGroup.add(burnerBase);

        // Heater Coil (Glows red when boiling)
        const coilMat = new THREE.MeshStandardMaterial({
            color: 0x475569,
            emissive: 0xff3300,
            emissiveIntensity: 0.0,
            roughness: 0.3
        });
        const heaterCoil = new THREE.Mesh(new THREE.TorusGeometry(1.4, 0.12, 16, 48), coilMat);
        heaterCoil.rotation.x = Math.PI / 2;
        heaterCoil.position.set(0, -3.42, 0);
        standGroup.add(heaterCoil);

        scene.add(standGroup);

        const thermometerGroup = new THREE.Group();
        scene.add(thermometerGroup);

        // Glass Material (Outer Bulb & Tube)
        const outerGlassMat = new THREE.MeshPhysicalMaterial({
            color: 0xe0f2fe,
            transparent: true,
            opacity: 0.32,
            roughness: 0.08,
            metalness: 0.05,
            transmission: 0.6,
            reflectivity: 0.9,
            side: THREE.DoubleSide,
            depthWrite: false
        });

        // Inner Wall Boundary Material (Shows thickness clearly!)
        const innerWallSurfaceMat = new THREE.MeshPhysicalMaterial({
            color: 0x7dd3fc,
            transparent: true,
            opacity: 0.25,
            roughness: 0.15,
            side: THREE.BackSide,
            depthWrite: false
        });

        // Red Dyed Liquid Material
        const redLiquidMat = new THREE.MeshStandardMaterial({
            color: 0xef4444,
            emissive: 0x991b1b,
            emissiveIntensity: 0.35,
            roughness: 0.15,
            metalness: 0.1
        });

        // 1. Thermometer Penicillin Vial (西林瓶) - Flat bottom, cylindrical body, tapered shoulder, narrow crimp neck
        // Vial dimensions: bottom at y = -3.15, body top at y = -1.25 (height = 1.9, outer radius = 1.05)
        const vialBodyCenterY = -2.2;
        const vialBodyHeight = 1.9;
        const vialOuterRadius = 1.05;

        // Outer Cylindrical Body
        const outerVialBodyGeo = new THREE.CylinderGeometry(vialOuterRadius, vialOuterRadius, vialBodyHeight, 48);
        const outerVialBodyMesh = new THREE.Mesh(outerVialBodyGeo, outerGlassMat);
        outerVialBodyMesh.position.y = vialBodyCenterY;
        thermometerGroup.add(outerVialBodyMesh);

        // Vial Tapered Shoulder (溜肩过渡: y = -1.25 to -0.90)
        const outerShoulderGeo = new THREE.CylinderGeometry(0.50, vialOuterRadius, 0.35, 48, 1, true);
        const outerShoulderMesh = new THREE.Mesh(outerShoulderGeo, outerGlassMat);
        outerShoulderMesh.position.y = -1.075;
        thermometerGroup.add(outerShoulderMesh);

        // Vial Crimp Neck (束口瓶颈: y = -0.90 to -0.50)
        const neckGeo = new THREE.CylinderGeometry(0.50, 0.50, 0.40, 48, 1, true);
        const neckMesh = new THREE.Mesh(neckGeo, outerGlassMat);
        neckMesh.position.y = -0.70;
        thermometerGroup.add(neckMesh);

        // Vial Flat Flanged Rim (西林瓶翻边厚瓶口: y = -0.45)
        const neckRimGeo = new THREE.CylinderGeometry(0.62, 0.62, 0.12, 48);
        const neckRimMesh = new THREE.Mesh(neckRimGeo, outerGlassMat);
        neckRimMesh.position.y = -0.45;
        thermometerGroup.add(neckRimMesh);

        // 2. Inner Vial Liquid & Wall Thickness Indicator
        // Unit cylinder scaled dynamically by updateThermometerGeometry() to represent thick vs thin vial wall
        const innerBulbLiquidGeo = new THREE.CylinderGeometry(1.0, 1.0, 1.0, 48);
        const innerBulbLiquidMesh = new THREE.Mesh(innerBulbLiquidGeo, redLiquidMat);
        innerBulbLiquidMesh.position.y = vialBodyCenterY;
        thermometerGroup.add(innerBulbLiquidMesh);

        // Liquid filling the tapered shoulder
        const shoulderLiquidGeo = new THREE.CylinderGeometry(0.42, 1.0, 0.36, 48);
        const shoulderLiquidMesh = new THREE.Mesh(shoulderLiquidGeo, redLiquidMat);
        shoulderLiquidMesh.position.y = -1.075;
        thermometerGroup.add(shoulderLiquidMesh);

        // Cross-section ring around vial body to visually highlight wall thickness
        const wallCrossRingGeo = new THREE.RingGeometry(0.76, vialOuterRadius, 48);
        const wallCrossRingMat = new THREE.MeshBasicMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.32,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        const wallCrossRing = new THREE.Mesh(wallCrossRingGeo, wallCrossRingMat);
        wallCrossRing.rotation.x = Math.PI / 2;
        wallCrossRing.position.y = vialBodyCenterY;
        thermometerGroup.add(wallCrossRing);

        // Liquid inside vial neck
        const neckLiquidGeo = new THREE.CylinderGeometry(0.40, 0.42, 0.38, 32);
        const neckLiquidMesh = new THREE.Mesh(neckLiquidGeo, redLiquidMat);
        neckLiquidMesh.position.y = -0.72;
        thermometerGroup.add(neckLiquidMesh);

        // 3. Rubber Stopper (西林瓶胶塞 - 塞入瓶口并带顶部压边)
        const stopperGroup = new THREE.Group();
        const stopperMat = new THREE.MeshStandardMaterial({ color: 0xb45309, roughness: 0.85 });
        const stopperPlug = new THREE.Mesh(new THREE.CylinderGeometry(0.47, 0.41, 0.38, 32), stopperMat);
        stopperPlug.position.y = -0.52;
        stopperGroup.add(stopperPlug);
        const stopperCap = new THREE.Mesh(new THREE.CylinderGeometry(0.60, 0.60, 0.12, 32), stopperMat);
        stopperCap.position.y = -0.30;
        stopperGroup.add(stopperCap);
        thermometerGroup.add(stopperGroup);

        // 4. Capillary Glass Tube (细玻璃管) - Base at y = -0.9, Height = 8.6 (up to y = 7.7)
        const tubeHeight = 8.6;
        const tubeBaseY = state.tubeStartY;
        const outerTubeGeo = new THREE.CylinderGeometry(1, 1, tubeHeight, 32, 1, true);
        outerTubeGeo.translate(0, tubeHeight / 2, 0);
        const outerTubeMesh = new THREE.Mesh(outerTubeGeo, outerGlassMat);
        outerTubeMesh.position.y = tubeBaseY;
        thermometerGroup.add(outerTubeMesh);

        // 5. Liquid Column inside Capillary Tube (液柱)
        const liquidColGeo = new THREE.CylinderGeometry(1, 1, 1, 32);
        liquidColGeo.translate(0, 0.5, 0); // Anchor at bottom y=0
        const liquidColMesh = new THREE.Mesh(liquidColGeo, redLiquidMat);
        liquidColMesh.position.y = tubeBaseY;
        thermometerGroup.add(liquidColMesh);

        // Meniscus Glowing Ring (液面指示环)
        const meniscusRingGeo = new THREE.TorusGeometry(1, 0.08, 16, 32);
        const meniscusRingMat = new THREE.MeshBasicMaterial({ color: 0xfef08a });
        const meniscusRingMesh = new THREE.Mesh(meniscusRingGeo, meniscusRingMat);
        meniscusRingMesh.rotation.x = Math.PI / 2;
        thermometerGroup.add(meniscusRingMesh);

        const bathGroup = new THREE.Group();
        scene.add(bathGroup);

        // Beaker Glass
        const beakerGeo = new THREE.CylinderGeometry(2.2, 2.2, 3.6, 48, 1, true);
        const beakerGlassMat = new THREE.MeshPhysicalMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.2,
            roughness: 0.1,
            side: THREE.DoubleSide,
            depthWrite: false
        });
        const beakerMesh = new THREE.Mesh(beakerGeo, beakerGlassMat);
        beakerMesh.position.y = -1.65;
        bathGroup.add(beakerMesh);

        const beakerRim = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.05, 16, 48), beakerGlassMat);
        beakerRim.rotation.x = Math.PI / 2;
        beakerRim.position.y = 0.15;
        bathGroup.add(beakerRim);

        // Water inside Beaker
        const bathWaterGeo = new THREE.CylinderGeometry(2.14, 2.14, 3.1, 48);
        const bathWaterMat = new THREE.MeshPhysicalMaterial({
            color: 0x38bdf8,
            transparent: true,
            opacity: 0.38,
            roughness: 0.15,
            depthWrite: false
        });
        const bathWaterMesh = new THREE.Mesh(bathWaterGeo, bathWaterMat);
        bathWaterMesh.position.y = -1.9;
        bathGroup.add(bathWaterMesh);

        // Floating Ice Cubes Group (Visible near 0°C)
        const iceGroup = new THREE.Group();
        const iceMat = new THREE.MeshPhysicalMaterial({
            color: 0xe0f2fe,
            transparent: true,
            opacity: 0.75,
            roughness: 0.15,
            transmission: 0.5
        });
        const iceCubes = [];
        for (let i = 0; i < 14; i++) {
            const size = 0.32 + Math.random() * 0.22;
            const iceGeo = new THREE.BoxGeometry(size, size * 0.8, size);
            const iceMesh = new THREE.Mesh(iceGeo, iceMat);
            const angle = (i / 14) * Math.PI * 2 + Math.random() * 0.3;
            const dist = 1.25 + Math.random() * 0.55;
            iceMesh.position.set(Math.cos(angle) * dist, -0.55 - Math.random() * 0.35, Math.sin(angle) * dist);
            iceMesh.rotation.set(Math.random(), Math.random(), Math.random());
            iceGroup.add(iceMesh);
            iceCubes.push({ mesh: iceMesh, baseY: iceMesh.position.y, phase: Math.random() * Math.PI * 2 });
        }
        iceGroup.visible = false;
        bathGroup.add(iceGroup);

        // Boiling Bubbles & Steam Particles (Visible at high temp / 100°C)
        const bubblesGroup = new THREE.Group();
        const bubbleMat = new THREE.MeshBasicMaterial({
            color: 0xffffff,
            transparent: true,
            opacity: 0.65
        });
        const bubbles = [];
        for (let i = 0; i < 35; i++) {
            const r = 0.04 + Math.random() * 0.07;
            const bMesh = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 12), bubbleMat);
            const angle = Math.random() * Math.PI * 2;
            const dist = 0.4 + Math.random() * 1.5;
            bMesh.position.set(Math.cos(angle) * dist, -3.3 + Math.random() * 2.8, Math.sin(angle) * dist);
            bubblesGroup.add(bMesh);
            bubbles.push({
                mesh: bMesh,
                speed: 1.5 + Math.random() * 2.2,
                angle: angle,
                dist: dist,
                wobble: Math.random() * Math.PI * 2
            });
        }
        bubblesGroup.visible = false;
        bathGroup.add(bubblesGroup);

        const scaleBoardGroup = new THREE.Group();
        thermometerGroup.add(scaleBoardGroup);

        let scaleBoardMesh = null;
        let marker0Mesh = null;
        let marker100Mesh = null;

        function createScaleTexture(mode, tubeType, marked0, marked100) {
            const canvas = document.createElement('canvas');
            canvas.width = 512;
            canvas.height = 1400;
            const ctx = canvas.getContext('2d');

            // Board Background
            ctx.fillStyle = '#f8fafc';
            ctx.strokeStyle = '#475569';
            ctx.lineWidth = 12;
            ctx.beginPath();
            ctx.roundRect(10, 10, 492, 1380, 28);
            ctx.fill();
            ctx.stroke();

            // Header Title on Board
            ctx.fillStyle = '#0f172a';
            ctx.font = 'bold 38px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
            ctx.textAlign = 'center';
            ctx.fillText('摄氏温标 (°C)', 256, 75);
            ctx.font = '24px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
            ctx.fillStyle = '#64748b';
            ctx.fillText('1 atm 标准大气压', 256, 112);

            // Calculate pixel mapping so 0°C and 100°C align accurately with 3D world Y coordinates
            // Scale board 3D height = 8.6, bottom at y = -1.1, top at y = 7.5
            // World Y to Canvas Y: canvasY = 1400 - ((worldY - (-1.1)) / 8.6) * 1400
            const worldToCanvasY = (wY) => 1400 - ((wY + 1.1) / 8.6) * 1400;

            const span = tubeType === 'narrow' ? state.narrowSpan : state.wideSpan;
            const y0World = state.baseLiquidY;
            const y100World = state.baseLiquidY + span;

            // Draw 0°C Calibration Line if marked or full
            if (mode === 'full' || (mode === 'calibrate' && marked0)) {
                const cy0 = worldToCanvasY(y0World);
                ctx.strokeStyle = '#0284c7';
                ctx.lineWidth = 6;
                ctx.beginPath();
                ctx.moveTo(20, cy0);
                ctx.lineTo(240, cy0);
                ctx.stroke();

                ctx.fillStyle = '#0284c7';
                ctx.font = 'bold 36px monospace';
                ctx.textAlign = 'left';
                ctx.fillText('0°C (冰水混合物)', 155, cy0 + 12);
            }

            // Draw 100°C Calibration Line if marked or full
            if (mode === 'full' || (mode === 'calibrate' && marked100)) {
                const cy100 = worldToCanvasY(y100World);
                ctx.strokeStyle = '#dc2626';
                ctx.lineWidth = 6;
                ctx.beginPath();
                ctx.moveTo(20, cy100);
                ctx.lineTo(240, cy100);
                ctx.stroke();

                ctx.fillStyle = '#dc2626';
                ctx.font = 'bold 36px monospace';
                ctx.textAlign = 'left';
                ctx.fillText('100°C (沸水)', 155, cy100 + 12);
            }

            // Draw 100 Equal Divisions if full mode OR both 0 and 100 are marked
            if (mode === 'full' || (mode === 'calibrate' && marked0 && marked100)) {
                for (let deg = -5; deg <= 105; deg += 2) {
                    const wY = y0World + (deg / 100) * span;
                    const cy = worldToCanvasY(wY);
                    if (cy < 140 || cy > 1360) continue;

                    const isMajor = deg % 10 === 0;
                    const isMid = deg % 5 === 0;

                    ctx.strokeStyle = (deg === 0) ? '#0284c7' : (deg === 100 ? '#dc2626' : '#1e293b');
                    ctx.lineWidth = isMajor ? 5 : 2.5;
                    const tickLen = isMajor ? 95 : (isMid ? 65 : 40);

                    ctx.beginPath();
                    ctx.moveTo(20, cy);
                    ctx.lineTo(20 + tickLen, cy);
                    ctx.stroke();

                    if (isMajor && deg !== 0 && deg !== 100) {
                        ctx.fillStyle = '#1e293b';
                        ctx.font = 'bold 30px monospace';
                        ctx.textAlign = 'left';
                        ctx.fillText(`${deg}°C`, 130, cy + 10);
                    }
                }
            } else if (mode === 'calibrate') {
                ctx.fillStyle = '#475569';
                ctx.font = 'bold 28px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
                ctx.textAlign = 'center';
                ctx.fillText('待标定空白刻度板', 256, 700);
                ctx.font = '22px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "PingFang SC", "Microsoft YaHei", "Noto Sans SC", sans-serif';
                ctx.fillText('请测定0°C与100°C液面高度', 256, 745);
            }

            const texture = new THREE.CanvasTexture(canvas);
            texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
            return texture;
        }

        function rebuildScaleBoard() {
            while (scaleBoardGroup.children.length > 0) {
                scaleBoardGroup.remove(scaleBoardGroup.children[0]);
            }

            if (state.scaleMode === 'none') {
                scaleBoardGroup.visible = false;
                return;
            }

            scaleBoardGroup.visible = true;
            const tex = createScaleTexture(state.scaleMode, state.tubeType, state.marked0, state.marked100);
            const boardGeo = new THREE.BoxGeometry(2.6, 8.6, 0.08);
            const boardMaterials = [
                new THREE.MeshStandardMaterial({ color: 0xcbd5e1 }),
                new THREE.MeshStandardMaterial({ color: 0xcbd5e1 }),
                new THREE.MeshStandardMaterial({ color: 0xcbd5e1 }),
                new THREE.MeshStandardMaterial({ color: 0xcbd5e1 }),
                new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4 }),
                new THREE.MeshStandardMaterial({ color: 0xe2e8f0 })
            ];

            scaleBoardMesh = new THREE.Mesh(boardGeo, boardMaterials);
            // Position slightly to the right and behind the capillary tube so tick marks sit right next to the tube
            scaleBoardMesh.position.set(1.38, 3.2, -0.18);
            scaleBoardGroup.add(scaleBoardMesh);
        }

        function updateThermometerGeometry() {
            // 1. Update Tube Radius (Wide vs Narrow)
            const outerR = state.tubeType === 'narrow' ? 0.14 : 0.28;
            const innerLiquidR = state.tubeType === 'narrow' ? 0.065 : 0.19;

            outerTubeMesh.scale.set(outerR, 1, outerR);
            meniscusRingMesh.scale.set(innerLiquidR * 1.35, innerLiquidR * 1.35, 1);

            // 2. Update Vial Wall Thickness (Thick vs Thin)
            // Outer vial radius is fixed at 1.05, height is 1.90
            const innerVialR = state.wallType === 'thin' ? 0.99 : 0.74;
            const innerVialH = state.wallType === 'thin' ? 1.80 : 1.48;
            innerBulbLiquidMesh.scale.set(innerVialR, innerVialH, innerVialR);
            shoulderLiquidMesh.scale.set(innerVialR / 1.0, 1, innerVialR / 1.0);

            // Update horizontal cross-section indicator ring on the vial body
            wallCrossRing.geometry.dispose();
            wallCrossRing.geometry = new THREE.RingGeometry(innerVialR, 1.05, 48);
            wallCrossRingMat.color.setHex(state.wallType === 'thin' ? 0x34d399 : 0xf59e0b);

            // 3. Update Liquid Column Height based on internalTemp and tubeType
            // At 0°C (tempRatio = 0), columnHeight = zeroLiquidOffset (1.4), so meniscusY = -0.9 + 1.4 = +0.5 (well above the stopper at -0.24)
            const span = state.tubeType === 'narrow' ? state.narrowSpan : state.wideSpan;
            const tempRatio = Math.max(-0.08, Math.min(1.15, state.internalTemp / 100.0));
            const columnHeight = Math.max(0.85, state.zeroLiquidOffset + tempRatio * span);

            liquidColMesh.scale.set(innerLiquidR, columnHeight, innerLiquidR);
            const meniscusY = state.tubeStartY + columnHeight;
            meniscusRingMesh.position.y = meniscusY;

            // Update 3D floating readout text (at 0°C height is 5.0 cm above bottle mouth)
            const displayCm = (5.0 + tempRatio * (state.tubeType === 'narrow' ? 22.0 : 9.0)).toFixed(1);
            document.getElementById('val-height').textContent = displayCm;
            document.getElementById('val-internal-temp').textContent = state.internalTemp.toFixed(1);
            document.getElementById('micro-temp-label').textContent = state.internalTemp.toFixed(1);
        }

        function selectLesson(lessonId) {
            state.currentLesson = lessonId;
            // Update tab styles
            for (let i = 1; i <= 5; i++) {
                const btn = document.getElementById(`tab-${i}`);
                if (i === lessonId) {
                    btn.classList.add('tab-active');
                    btn.classList.remove('text-slate-300', 'hover:bg-white/5');
                } else {
                    btn.classList.remove('tab-active');
                    btn.classList.add('text-slate-300', 'hover:bg-white/5');
                }
            }

            // Populate Left Lesson Panel
            const data = lessons[lessonId];
            document.getElementById('lesson-badge').textContent = data.badge;
            document.getElementById('lesson-title').textContent = data.title;
            document.getElementById('lesson-desc').textContent = data.desc;
            document.getElementById('formula-title').textContent = data.formulaTitle;
            document.getElementById('formula-content').textContent = data.formulaContent;
            document.getElementById('formula-note').textContent = data.formulaNote;
            document.getElementById('lesson-actions').innerHTML = data.actionsHtml;

            // Highlight relevant control card on the right panel & auto-configure helpful state
            document.getElementById('ctrl-card-tube').classList.remove('ring-2', 'ring-sky-400');
            document.getElementById('ctrl-card-wall').classList.remove('ring-2', 'ring-amber-400');
            document.getElementById('ctrl-card-scale').classList.remove('ring-2', 'ring-emerald-400');

            if (lessonId === 1) {
                setCameraTarget(0, 1.4, 13.5);
            } else if (lessonId === 2) {
                document.getElementById('ctrl-card-tube').classList.add('ring-2', 'ring-sky-400');
                setTubeRadius('narrow');
                setCameraTarget(0, 2.5, 13.0);
            } else if (lessonId === 3) {
                document.getElementById('ctrl-card-wall').classList.add('ring-2', 'ring-amber-400');
                setWallThickness('thin');
                setCameraTarget(0, -1.2, 9.5);
            } else if (lessonId === 4) {
                document.getElementById('ctrl-card-scale').classList.add('ring-2', 'ring-emerald-400');
                setTubeRadius('narrow');
                setWallThickness('thin');
                setScaleMode('full');
                setCameraTarget(0.6, 2.6, 12.5);
            } else if (lessonId === 5) {
                document.getElementById('ctrl-card-scale').classList.add('ring-2', 'ring-emerald-400');
                setTubeRadius('narrow');
                setWallThickness('thin');
                state.marked0 = false;
                state.marked100 = false;
                setScaleMode('calibrate');
                setEnvironmentMode('ice');
                setCameraTarget(0.6, 2.5, 12.8);
            }
        }

        // Smooth Camera Transition Target
        const camGoal = { pos: new THREE.Vector3(0, 2.2, 13.5), target: new THREE.Vector3(0, 1.5, 0), active: false };
        function setCameraTarget(tx, ty, distZ) {
            camGoal.pos.set(tx, ty + 0.6, distZ);
            camGoal.target.set(tx * 0.5, ty, 0);
            camGoal.active = true;
            setTimeout(() => { camGoal.active = false; }, 1200);
        }

        function resetCamera() {
            setCameraTarget(0, 1.8, 13.5);
        }

        function setEnvironmentMode(mode) {
            state.envMode = mode;
            document.getElementById('env-btn-ice').className = "env-btn px-2.5 py-2.5 rounded-xl bg-slate-800/90 hover:bg-cyan-950/80 border border-slate-700 transition flex flex-col items-center gap-1 group";
            document.getElementById('env-btn-room').className = "env-btn px-2.5 py-2.5 rounded-xl bg-slate-800/90 hover:bg-emerald-950/80 border border-slate-700 transition flex flex-col items-center gap-1 group";
            document.getElementById('env-btn-boil').className = "env-btn px-2.5 py-2.5 rounded-xl bg-slate-800/90 hover:bg-red-950/80 border border-slate-700 transition flex flex-col items-center gap-1 group";

            if (mode === 'ice') {
                state.envTemp = 0.0;
                document.getElementById('env-btn-ice').className = "env-btn px-2.5 py-2.5 rounded-xl bg-cyan-950/90 border-2 border-cyan-400 shadow-lg shadow-cyan-500/20 transition flex flex-col items-center gap-1 group";
            } else if (mode === 'room') {
                state.envTemp = 25.0;
                document.getElementById('env-btn-room').className = "env-btn px-2.5 py-2.5 rounded-xl bg-emerald-950/90 border-2 border-emerald-400 shadow-lg shadow-emerald-500/20 transition flex flex-col items-center gap-1 group";
            } else if (mode === 'boil') {
                state.envTemp = 100.0;
                document.getElementById('env-btn-boil').className = "env-btn px-2.5 py-2.5 rounded-xl bg-red-950/90 border-2 border-red-400 shadow-lg shadow-red-500/20 transition flex flex-col items-center gap-1 group";
            }

            document.getElementById('temp-slider').value = state.envTemp;
            updateEnvironmentVisuals();
        }

        function onSliderChange(val) {
            state.envTemp = parseFloat(val);
            if (state.envTemp === 0) {
                setEnvironmentMode('ice');
            } else if (state.envTemp === 100) {
                setEnvironmentMode('boil');
            } else {
                state.envMode = 'custom';
                document.getElementById('env-btn-ice').classList.remove('border-2', 'border-cyan-400');
                document.getElementById('env-btn-room').classList.remove('border-2', 'border-emerald-400');
                document.getElementById('env-btn-boil').classList.remove('border-2', 'border-red-400');
                updateEnvironmentVisuals();
            }
        }

        function updateEnvironmentVisuals() {
            const badge = document.getElementById('env-temp-badge');
            badge.textContent = `${state.envTemp.toFixed(1)} °C`;

            // Show ice cubes when <= 4°C
            iceGroup.visible = state.envTemp <= 4.0;

            // Show boiling bubbles & heater glow when >= 85°C
            bubblesGroup.visible = state.envTemp >= 80.0;
            const heatIntensity = Math.max(0, (state.envTemp - 60) / 40);
            coilMat.emissiveIntensity = heatIntensity * 1.8;
            bottomGlowLight.intensity = heatIntensity * 2.5;

            // Tint water color slightly from icy cyan to warm red-orange
            if (state.envTemp <= 10) {
                bathWaterMat.color.setHex(0x67e8f9);
            } else if (state.envTemp >= 85) {
                bathWaterMat.color.setHex(0xfda4af);
            } else {
                bathWaterMat.color.setHex(0x38bdf8);
            }
        }

        function setTubeRadius(type) {
            state.tubeType = type;
            const btnWide = document.getElementById('btn-tube-wide');
            const btnNarrow = document.getElementById('btn-tube-narrow');
            const badge = document.getElementById('sensitivity-badge');
            const labelDesc = document.getElementById('val-tube-desc');

            if (type === 'narrow') {
                btnNarrow.className = "px-3 py-1.5 rounded-lg text-xs font-medium bg-sky-600 text-white border border-sky-400 shadow-md shadow-sky-500/20 transition";
                btnWide.className = "px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-600 transition";
                badge.textContent = "灵敏度: 2.5x (极明显)";
                labelDesc.textContent = "极细毛细管";
            } else {
                btnWide.className = "px-3 py-1.5 rounded-lg text-xs font-medium bg-sky-600 text-white border border-sky-400 shadow-md shadow-sky-500/20 transition";
                btnNarrow.className = "px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-600 transition";
                badge.textContent = "灵敏度: 1.0x (普通)";
                labelDesc.textContent = "普通粗管";
            }

            rebuildScaleBoard();
            updateThermometerGeometry();
        }

        function setWallThickness(type) {
            state.wallType = type;
            const btnThick = document.getElementById('btn-wall-thick');
            const btnThin = document.getElementById('btn-wall-thin');
            const badge = document.getElementById('tau-badge');
            const labelDesc = document.getElementById('val-wall-desc');

            if (type === 'thin') {
                btnThin.className = "px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-600 text-white border border-amber-400 shadow-md shadow-amber-500/20 transition";
                btnThick.className = "px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-600 transition";
                badge.textContent = "响应: 极快 (薄壁)";
                labelDesc.textContent = "薄壁高效";
            } else {
                btnThick.className = "px-3 py-1.5 rounded-lg text-xs font-medium bg-amber-600 text-white border border-amber-400 shadow-md shadow-amber-500/20 transition";
                btnThin.className = "px-3 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-600 transition";
                badge.textContent = "响应: 较慢 (厚壁)";
                labelDesc.textContent = "厚壁滞后";
            }

            updateThermometerGeometry();
        }

        function setScaleMode(mode) {
            state.scaleMode = mode;
            const btnNone = document.getElementById('btn-scale-none');
            const btnCal = document.getElementById('btn-scale-calibrate');
            const btnFull = document.getElementById('btn-scale-full');
            const calBar = document.getElementById('calibration-Interactive-bar');

            const activeCls = "px-2 py-1.5 rounded-lg text-xs font-medium bg-emerald-600 text-white border border-emerald-400 shadow-md shadow-emerald-500/20 transition";
            const inactiveCls = "px-2 py-1.5 rounded-lg text-xs font-medium bg-slate-800 text-slate-300 hover:bg-slate-700 border border-slate-600 transition";

            btnNone.className = mode === 'none' ? activeCls : inactiveCls;
            btnCal.className = mode === 'calibrate' ? activeCls : inactiveCls;
            btnFull.className = mode === 'full' ? activeCls : inactiveCls;

            if (mode === 'calibrate') {
                calBar.classList.remove('hidden');
            } else {
                calBar.classList.add('hidden');
            }

            rebuildScaleBoard();
        }

        function markZeroPoint() {
            setEnvironmentMode('ice');
            state.internalTemp = 0.0;
            state.marked0 = true;
            document.getElementById('btn-mark-0').innerHTML = `<span>✅ 已标记 0°C</span>`;
            rebuildScaleBoard();
            updateThermometerGeometry();
        }

        function markHundredPoint() {
            setEnvironmentMode('boil');
            state.internalTemp = 100.0;
            state.marked100 = true;
            document.getElementById('btn-mark-100').innerHTML = `<span>✅ 已标记 100°C</span>`;
            rebuildScaleBoard();
            updateThermometerGeometry();
        }

        const molCanvas = document.getElementById('molecule-canvas');
        const molCtx = molCanvas.getContext('2d');
        const molecules = [];
        for (let i = 0; i < 28; i++) {
            molecules.push({
                x: 20 + (i % 7) * 42,
                y: 20 + Math.floor(i / 7) * 24,
                vx: (Math.random() - 0.5) * 2,
                vy: (Math.random() - 0.5) * 2
            });
        }

        function renderMolecularView() {
            if (molCanvas.width !== molCanvas.clientWidth) {
                molCanvas.width = molCanvas.clientWidth;
                molCanvas.height = molCanvas.clientHeight;
            }
            const w = molCanvas.width;
            const h = molCanvas.height;
            molCtx.clearRect(0, 0, w, h);

            // Speed & spacing depend on internalTemp
            const tNorm = Math.max(0, state.internalTemp / 100);
            const speedScale = 0.4 + tNorm * 3.2;
            const spacingFactor = 0.82 + tNorm * 0.35; // Expands spacing at higher temp

            const statusEl = document.getElementById('micro-status');
            if (state.internalTemp < 10) {
                statusEl.textContent = "分子运动缓慢 · 间距缩小(冷缩)";
                statusEl.className = "text-xs font-mono text-cyan-400";
            } else if (state.internalTemp > 75) {
                statusEl.textContent = "分子剧烈碰撞 · 间距扩大(热胀)";
                statusEl.className = "text-xs font-mono text-red-400";
            } else {
                statusEl.textContent = "分子温和热运动 · 间距适中";
                statusEl.className = "text-xs font-mono text-amber-400";
            }

            // Draw intermolecular bonds and particles
            const cols = 7;
            const rows = 4;
            const cellW = (w * 0.75 * spacingFactor) / cols;
            const cellH = (h * 0.72 * spacingFactor) / rows;
            const offsetX = (w - cellW * (cols - 1)) / 2;
            const offsetY = (h - cellH * (rows - 1)) / 2;

            molecules.forEach((m, idx) => {
                const c = idx % cols;
                const r = Math.floor(idx / cols);
                const anchorX = offsetX + c * cellW;
                const anchorY = offsetY + r * cellH;

                m.vx += (Math.random() - 0.5) * speedScale;
                m.vy += (Math.random() - 0.5) * speedScale;
                m.vx *= 0.8;
                m.vy *= 0.8;

                const px = anchorX + m.vx * 2.5;
                const py = anchorY + m.vy * 2.5;

                // Glow
                const grad = molCtx.createRadialGradient(px, py, 1, px, py, 7);
                grad.addColorStop(0, '#fca5a5');
                grad.addColorStop(0.5, '#ef4444');
                grad.addColorStop(1, 'rgba(239, 68, 68, 0)');

                molCtx.fillStyle = grad;
                molCtx.beginPath();
                molCtx.arc(px, py, 7, 0, Math.PI * 2);
                molCtx.fill();
            });
        }

        // Real-time Temperature Response Graph
        const graphCanvas = document.getElementById('graph-canvas');
        const graphCtx = graphCanvas.getContext('2d');

        function renderTelemetryGraph() {
            if (graphCanvas.width !== graphCanvas.clientWidth) {
                graphCanvas.width = graphCanvas.clientWidth;
                graphCanvas.height = graphCanvas.clientHeight;
            }
            const w = graphCanvas.width;
            const h = graphCanvas.height;

            state.historyEnv.push(state.envTemp);
            state.historyInternal.push(state.internalTemp);
            if (state.historyEnv.length > 180) {
                state.historyEnv.shift();
                state.historyInternal.shift();
            }

            graphCtx.clearRect(0, 0, w, h);

            // Grid lines
            graphCtx.strokeStyle = 'rgba(148, 163, 184, 0.15)';
            graphCtx.lineWidth = 1;
            [0.2, 0.5, 0.8].forEach(p => {
                graphCtx.beginPath();
                graphCtx.moveTo(0, h * p);
                graphCtx.lineTo(w, h * p);
                graphCtx.stroke();
            });

            const drawCurve = (arr, color, lineWidth) => {
                if (arr.length < 2) return;
                graphCtx.strokeStyle = color;
                graphCtx.lineWidth = lineWidth;
                graphCtx.beginPath();
                for (let i = 0; i < arr.length; i++) {
                    const x = (i / 180) * w;
                    const y = h - 8 - (arr[i] / 100) * (h - 18);
                    if (i === 0) graphCtx.moveTo(x, y);
                    else graphCtx.lineTo(x, y);
                }
                graphCtx.stroke();
            };

            drawCurve(state.historyEnv, '#38bdf8', 1.5);
            drawCurve(state.historyInternal, '#f87171', 2.5);
        }

        function updateFloatingLabels() {
            const updateLabelPos = (id, worldVec, offsetX, offsetY) => {
                const el = document.getElementById(id);
                const v = worldVec.clone().project(camera);
                if (v.z > 1) {
                    el.style.opacity = '0';
                    return;
                }
                const x = (v.x * 0.5 + 0.5) * window.innerWidth + offsetX;
                const y = (-(v.y * 0.5) + 0.5) * window.innerHeight + offsetY;
                el.style.left = `${x}px`;
                el.style.top = `${y}px`;
                el.style.opacity = '1';
            };

            // Meniscus position
            const span = state.tubeType === 'narrow' ? state.narrowSpan : state.wideSpan;
            const tempRatio = Math.max(-0.08, Math.min(1.15, state.internalTemp / 100.0));
            const columnHeight = Math.max(0.85, state.zeroLiquidOffset + tempRatio * span);
            const meniscusY = state.tubeStartY + columnHeight;

            updateLabelPos('label-meniscus', new THREE.Vector3(0, meniscusY, 0), 95, 0);
            updateLabelPos('label-tube', new THREE.Vector3(0, 4.4, 0), -110, 0);
            updateLabelPos('label-bulb', new THREE.Vector3(0, -2.2, 0), -155, 0);
        }

        // Main Animation Loop
        let lastTime = performance.now();

        function animate(now) {
            requestAnimationFrame(animate);
            const dt = Math.min(0.05, (now - lastTime) / 1000);
            lastTime = now;

            // 1. Heat Transfer Differential Equation: dT_in/dt = (T_env - T_in) / tau
            // Thin glass wall has tau = 0.45s (very fast), Thick glass wall has tau = 3.8s (noticeably slow)
            const tau = state.wallType === 'thin' ? 0.45 : 3.8;
            const diff = state.envTemp - state.internalTemp;

            if (Math.abs(diff) > 0.03) {
                state.internalTemp += (diff / tau) * dt;
                const statusEl = document.getElementById('heat-transfer-status');
                statusEl.textContent = diff > 0
                    ? `吸热升温中... (${state.wallType === 'thin' ? '薄壁快导热' : '厚壁慢导热'})`
                    : `放热降温中... (${state.wallType === 'thin' ? '薄壁快导热' : '厚壁慢导热'})`;
                statusEl.className = "font-mono text-amber-400 font-semibold animate-pulse";
            } else {
                state.internalTemp = state.envTemp;
                const statusEl = document.getElementById('heat-transfer-status');
                statusEl.textContent = `热平衡已达成 (${state.internalTemp.toFixed(1)}°C)`;
                statusEl.className = "font-mono text-emerald-400 font-semibold";
            }

            // 2. Update 3D Thermometer Liquid Column & Geometry
            updateThermometerGeometry();

            // 3. Animate Ice Cubes bobbing
            if (iceGroup.visible) {
                iceCubes.forEach(ic => {
                    ic.mesh.position.y = ic.baseY + Math.sin(now * 0.0025 + ic.phase) * 0.05;
                    ic.mesh.rotation.y += 0.004;
                });
            }

            // 4. Animate Boiling Steam Bubbles rising
            if (bubblesGroup.visible) {
                bubbles.forEach(b => {
                    b.mesh.position.y += b.speed * dt;
                    b.mesh.position.x = Math.cos(b.angle) * b.dist + Math.sin(now * 0.008 + b.wobble) * 0.06;
                    if (b.mesh.position.y > -0.45) {
                        b.mesh.position.y = -3.3;
                    }
                });
            }

            // 5. Smooth Camera Transition if triggered by lesson tab
            if (camGoal.active) {
                camera.position.lerp(camGoal.pos, 0.07);
                controls.target.lerp(camGoal.target, 0.07);
            }

            controls.update();
            renderer.render(scene, camera);

            // 6. Update 2D Canvases & Floating Labels
            renderMolecularView();
            renderTelemetryGraph();
            updateFloatingLabels();
        }

        // Window Resize Handler
        window.addEventListener('resize', () => {
            camera.aspect = window.innerWidth / window.innerHeight;
            camera.updateProjectionMatrix();
            renderer.setSize(window.innerWidth, window.innerHeight);
        });

        // Initialize Default Scene
        updateEnvironmentVisuals();
        updateThermometerGeometry();
        selectLesson(1);
        requestAnimationFrame(animate);
