
        // ================= 实验核心物理参数与状态 =================
        const state = {
            liquidMode: 'hot',              // 'hot' (热水 60~80°C) | 'subzero' (过冷浓盐水 -18~-8°C)
            step: 1,                        // 当前实验阶段 1~4
            selectedThermometer: null,      // 'weather' | 'lab' | 'clinical'
            roomTemp: 24.0,                 // 室温 (°C)
            targetLiquidTemp: 68.0,         // 待测液体真实温度 (°C)
            displayedTemp: 24.0,            // 温度计当前液柱温度 (°C)
            
            // 温度计玻璃泡中心在3D世界中的坐标 (烧杯中心在 X=0, Z=0)
            // 烧杯内底面 Y = 1.25, 液面高度 Y = 3.85, 烧杯内半径 R = 1.62
            bulbX: 0.0,
            bulbY: 5.20,
            
            // 规范性诊断状态
            isImmersed: false,              // 玻璃泡是否完全浸入
            isTouchingWall: false,          // 是否触碰杯壁
            isTouchingBottom: false,        // 是否触碰杯底
            isStable: false,                // 示数是否已经稳定
            stabilityProgress: 0,           // 稳定度 0 ~ 100
            hasReachedStableOnce: false,    // 是否曾经在液体中达到过稳定
            
            // 视线模式: 'none' | 'down' (俯视) | 'level' (平视) | 'up' (仰视)
            eyeMode: 'none',
            
            // 3D 交互控制
            isDraggingThermometer: false,
            isOrbitingCamera: false,
            prevMouse: { x: 0, y: 0 },
            cameraAngle: { theta: 0.35, phi: 0.22, distance: 11.5 },
            targetCameraAngle: { theta: 0.35, phi: 0.22, distance: 11.5 }
        };

        // 烧杯与温度计几何边界常量
        const BEAKER_CONST = {
            bottomY: 1.25,          // 烧杯内部底面高度
            waterLevelY: 3.85,      // 烧杯内液面高度
            innerRadius: 1.62,      // 烧杯内壁半径
            bulbRadius: 0.20,       // 温度计玻璃泡半径
            bulbHeight: 0.55        // 玻璃泡整体高度
        };

        // ================= Three.js 场景全局变量 =================
        let scene, camera, renderer;
        let thermometerGroup, mercuryMesh, bulbMesh;
        let waterMesh, meniscusMesh, iceGroup;
        let eyeHelperGroup, sightLineMesh;
        let steamParticles = [];
        let raycaster, mouse, dragPlane;
        let dragOffset = new THREE.Vector2();

        // 2D 放大镜 Canvas 上下文
        const scopeCanvas = document.getElementById('scope-canvas');
        const scopeCtx = scopeCanvas.getContext('2d');

        function initThreeScene() {
            const container = document.getElementById('canvas-container');
            scene = new THREE.Scene();
            scene.background = new THREE.Color(0x0b1120);
            scene.fog = new THREE.FogExp2(0x0b1120, 0.025);

            camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 100);

            renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
            renderer.setSize(window.innerWidth, window.innerHeight);
            renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
            renderer.shadowMap.enabled = true;
            renderer.shadowMap.type = THREE.PCFSoftShadowMap;
            container.appendChild(renderer.domElement);

            // 灯光布置
            const ambientLight = new THREE.AmbientLight(0xffffff, 0.65);
            scene.add(ambientLight);

            const dirLight = new THREE.DirectionalLight(0xf8fafc, 0.9);
            dirLight.position.set(6, 12, 8);
            dirLight.castShadow = true;
            dirLight.shadow.mapSize.width = 1024;
            dirLight.shadow.mapSize.height = 1024;
            scene.add(dirLight);

            const rimLight = new THREE.PointLight(0x38bdf8, 0.6, 20);
            rimLight.position.set(-6, 5, -5);
            scene.add(rimLight);

            // 创建实验桌面与铁架台底座
            createLabBench();
            // 创建透明烧杯与热水
            createBeakerAndWater();
            // 创建可交互3D温度计
            createThermometer3D();
            // 创建视线辅助3D指示器
            createSightIndicator3D();

            // 交互拾取工具
            raycaster = new THREE.Raycaster();
            mouse = new THREE.Vector2();
            dragPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);

            bindInteractionEvents();
            window.addEventListener('resize', onWindowResize);
        }

        function createLabBench() {
            // 实验桌面
            const tableGeo = new THREE.BoxGeometry(18, 0.6, 12);
            const tableMat = new THREE.MeshStandardMaterial({
                color: 0x1e293b,
                roughness: 0.6,
                metalness: 0.1
            });
            const tableMesh = new THREE.Mesh(tableGeo, tableMat);
            tableMesh.position.set(0, 0.7, 0);
            tableMesh.receiveShadow = true;
            scene.add(tableMesh);

            // 桌面刻度网格装饰
            const grid = new THREE.GridHelper(16, 16, 0x334155, 0x1e293b);
            grid.position.y = 1.01;
            scene.add(grid);

            // 石棉网/杯垫
            const padGeo = new THREE.CylinderGeometry(2.1, 2.2, 0.18, 36);
            const padMat = new THREE.MeshStandardMaterial({ color: 0x475569, roughness: 0.4, metalness: 0.5 });
            const padMesh = new THREE.Mesh(padGeo, padMat);
            padMesh.position.set(0, 1.09, 0);
            padMesh.receiveShadow = true;
            scene.add(padMesh);
        }

        function createBeakerAndWater() {
            const beakerGroup = new THREE.Group();

            // 烧杯内液体 (热水或零下过冷浓盐水)
            const waterHeight = BEAKER_CONST.waterLevelY - BEAKER_CONST.bottomY;
            const waterGeo = new THREE.CylinderGeometry(BEAKER_CONST.innerRadius - 0.02, BEAKER_CONST.innerRadius - 0.02, waterHeight, 48);
            const waterMat = new THREE.MeshPhysicalMaterial({
                color: 0x38bdf8,
                transparent: true,
                opacity: 0.42,
                roughness: 0.1,
                transmission: 0.6,
                depthWrite: false
            });
            waterMesh = new THREE.Mesh(waterGeo, waterMat);
            waterMesh.position.y = BEAKER_CONST.bottomY + waterHeight / 2;
            beakerGroup.add(waterMesh);

            // 水面高亮圈 (弯月面)
            const meniscusGeo = new THREE.RingGeometry(0.01, BEAKER_CONST.innerRadius - 0.01, 48);
            const meniscusMat = new THREE.MeshBasicMaterial({
                color: 0x7dd3fc,
                transparent: true,
                opacity: 0.5,
                side: THREE.DoubleSide,
                depthWrite: false
            });
            meniscusMesh = new THREE.Mesh(meniscusGeo, meniscusMat);
            meniscusMesh.rotation.x = -Math.PI / 2;
            meniscusMesh.position.y = BEAKER_CONST.waterLevelY;
            beakerGroup.add(meniscusMesh);

            // 零下冰盐水专属：漂浮冰块组与外壁白霜
            iceGroup = new THREE.Group();
            const iceMat = new THREE.MeshPhysicalMaterial({
                color: 0xe0f2fe,
                transparent: true,
                opacity: 0.78,
                roughness: 0.15,
                metalness: 0.05
            });
            const iceOffsets = [
                { x: -0.75, z: 0.55, r: 0.34, ry: 0.4 },
                { x: 0.82, z: -0.45, r: 0.30, ry: 1.1 },
                { x: -0.55, z: -0.78, r: 0.28, ry: 2.0 },
                { x: 0.60, z: 0.75, r: 0.26, ry: 0.8 }
            ];
            iceOffsets.forEach(cfg => {
                const cube = new THREE.Mesh(new THREE.DodecahedronGeometry(cfg.r, 0), iceMat);
                cube.position.set(cfg.x, BEAKER_CONST.waterLevelY - 0.12, cfg.z);
                cube.rotation.set(cfg.ry, cfg.ry * 0.7, 0);
                cube.scale.set(1, 0.65, 1);
                iceGroup.add(cube);
            });
            iceGroup.visible = false;
            beakerGroup.add(iceGroup);

            // 烧杯外壁 (半透明玻璃)
            const beakerHeight = 3.6;
            const outerGeo = new THREE.CylinderGeometry(1.72, 1.72, beakerHeight, 48, 1, true);
            const glassMat = new THREE.MeshPhysicalMaterial({
                color: 0xe2e8f0,
                transparent: true,
                opacity: 0.28,
                roughness: 0.08,
                metalness: 0.1,
                side: THREE.DoubleSide,
                depthWrite: false
            });
            const outerGlass = new THREE.Mesh(outerGeo, glassMat);
            outerGlass.position.y = 1.18 + beakerHeight / 2;
            beakerGroup.add(outerGlass);

            // 烧杯厚玻璃底
            const bottomGeo = new THREE.CylinderGeometry(1.72, 1.72, 0.12, 48);
            const bottomMesh = new THREE.Mesh(bottomGeo, glassMat);
            bottomMesh.position.y = 1.21;
            beakerGroup.add(bottomMesh);

            // 烧杯口加强圈
            const rimGeo = new THREE.TorusGeometry(1.72, 0.05, 16, 48);
            const rimMesh = new THREE.Mesh(rimGeo, glassMat);
            rimMesh.rotation.x = Math.PI / 2;
            rimMesh.position.y = 1.18 + beakerHeight;
            beakerGroup.add(rimMesh);

            // 烧杯外壁白漆容量刻度线 (100ml, 200ml, 300ml, 400ml)
            for (let i = 1; i <= 4; i++) {
                const yPos = BEAKER_CONST.bottomY + i * 0.65;
                const arcGeo = new THREE.CylinderGeometry(1.73, 1.73, 0.025, 24, 1, true, -0.35, 0.7);
                const arcMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc, side: THREE.DoubleSide });
                const arcMesh = new THREE.Mesh(arcGeo, arcMat);
                arcMesh.position.y = yPos;
                beakerGroup.add(arcMesh);
            }

            scene.add(beakerGroup);

            // 创建热气粒子
            const steamGeo = new THREE.SphereGeometry(0.12, 8, 8);
            const steamMat = new THREE.MeshBasicMaterial({
                color: 0xf1f5f9,
                transparent: true,
                opacity: 0.22,
                depthWrite: false
            });
            for (let i = 0; i < 18; i++) {
                const p = new THREE.Mesh(steamGeo, steamMat.clone());
                resetSteamParticle(p, true);
                scene.add(p);
                steamParticles.push(p);
            }
        }

        function resetSteamParticle(p, randomY = false) {
            const angle = Math.random() * Math.PI * 2;
            const r = Math.random() * 1.1;
            p.position.x = Math.cos(angle) * r;
            p.position.z = Math.sin(angle) * r;
            p.position.y = randomY ? BEAKER_CONST.waterLevelY + Math.random() * 2.2 : BEAKER_CONST.waterLevelY + 0.05;
            p.userData = {
                speedY: 0.008 + Math.random() * 0.01,
                driftX: (Math.random() - 0.5) * 0.005,
                scale: 0.6 + Math.random() * 0.9
            };
            p.scale.setScalar(p.userData.scale);
        }

        function createThermometer3D() {
            thermometerGroup = new THREE.Group();

            // 1. 底部感温玻璃泡 (水银/红液泡)
            const bulbGeo = new THREE.CylinderGeometry(0.14, 0.16, 0.45, 24);
            const bulbMat = new THREE.MeshStandardMaterial({
                color: 0xef4444,
                roughness: 0.2,
                metalness: 0.3
            });
            bulbMesh = new THREE.Mesh(bulbGeo, bulbMat);
            bulbMesh.position.y = 0; // 玻璃泡中心位于局部坐标 Y = 0
            thermometerGroup.add(bulbMesh);

            const bulbBottomSphere = new THREE.Mesh(new THREE.SphereGeometry(0.16, 24, 16), bulbMat);
            bulbBottomSphere.position.y = -0.22;
            thermometerGroup.add(bulbBottomSphere);

            // 2. 内部红色毛细管液柱 (随温度动态伸缩)
            // 0°C 对应局部高度 y = 0.85, 100°C 对应局部高度 y = 3.85 (每 1°C 对应 0.03 单位长度)
            const mercuryGeo = new THREE.CylinderGeometry(0.045, 0.045, 1, 16);
            // 将几何体原点移到底部，方便直接用 scale.y 控制液柱高度
            mercuryGeo.translate(0, 0.5, 0);
            const mercuryMat = new THREE.MeshBasicMaterial({ color: 0xef4444 });
            mercuryMesh = new THREE.Mesh(mercuryGeo, mercuryMat);
            mercuryMesh.position.y = 0.22; // 液柱起点与玻璃泡顶端相连
            thermometerGroup.add(mercuryMesh);

            // 3. 白色背衬板 (方便看清刻度)
            const backPlateGeo = new THREE.BoxGeometry(0.22, 4.1, 0.02);
            const backPlateMat = new THREE.MeshBasicMaterial({ color: 0xf8fafc });
            const backPlate = new THREE.Mesh(backPlateGeo, backPlateMat);
            backPlate.position.set(0, 2.35, -0.04);
            thermometerGroup.add(backPlate);

            // 4. 绘制带刻度的纹理贴图贴在玻璃杆正面
            const scaleTexture = createThermometerScaleTexture();
            const scalePlaneGeo = new THREE.PlaneGeometry(0.26, 4.0);
            const scalePlaneMat = new THREE.MeshBasicMaterial({
                map: scaleTexture,
                transparent: true,
                depthWrite: false
            });
            const scalePlane = new THREE.Mesh(scalePlaneGeo, scalePlaneMat);
            scalePlane.position.set(0, 2.35, 0.16);
            thermometerGroup.add(scalePlane);

            // 5. 透明玻璃外管
            const stemGeo = new THREE.CylinderGeometry(0.15, 0.15, 4.3, 32);
            const stemGlassMat = new THREE.MeshPhysicalMaterial({
                color: 0xffffff,
                transparent: true,
                opacity: 0.35,
                roughness: 0.05,
                transmission: 0.8,
                depthWrite: false
            });
            const stemMesh = new THREE.Mesh(stemGeo, stemGlassMat);
            stemMesh.position.y = 2.35;
            thermometerGroup.add(stemMesh);

            // 6. 顶部悬挂环 (方便手捏或悬挂)
            const topCap = new THREE.Mesh(
                new THREE.SphereGeometry(0.15, 24, 16),
                new THREE.MeshStandardMaterial({ color: 0x0284c7, roughness: 0.3 })
            );
            topCap.position.y = 4.52;
            thermometerGroup.add(topCap);

            const ring = new THREE.Mesh(
                new THREE.TorusGeometry(0.14, 0.035, 12, 24),
                new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.3 })
            );
            ring.position.y = 4.72;
            thermometerGroup.add(ring);

            // 7. 隐形交互碰撞体 (大幅扩大拾取与拖拽判定范围，确保鼠标抓取百发百中、手感极致跟手)
            const hitBoxGeo = new THREE.CylinderGeometry(0.38, 0.38, 5.2, 16);
            const hitBoxMat = new THREE.MeshBasicMaterial({ visible: false });
            const hitBoxMesh = new THREE.Mesh(hitBoxGeo, hitBoxMat);
            hitBoxMesh.position.y = 2.25;
            hitBoxMesh.name = 'thermometerHitBox';
            thermometerGroup.add(hitBoxMesh);

            thermometerGroup.position.set(state.bulbX, state.bulbY, 0);
            thermometerGroup.visible = false; // 第一步选对温度计后再显示
            scene.add(thermometerGroup);
        }

        // 生成3D温度计杆上的精细刻度贴图 (-20°C ~ 110°C)
        function createThermometerScaleTexture() {
            const canvas = document.createElement('canvas');
            canvas.width = 128;
            canvas.height = 1024;
            const ctx = canvas.getContext('2d');

            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.textAlign = 'right';
            ctx.textBaseline = 'middle';

            // 对应关系：局部Y从 0.35 到 4.35 (高度4.0)，0°C在 y=0.85, 100°C在 y=3.85
            for (let t = -20; t <= 110; t += 2) {
                const localY = 0.85 + t * 0.03;
                const normY = (localY - 0.35) / 4.0; // 0 ~ 1
                const py = canvas.height * (1 - normY);

                const isZero = (t === 0);
                const isSubzero = (t < 0);
                ctx.fillStyle = isZero ? '#dc2626' : (isSubzero ? '#0369a1' : '#0f172a');
                ctx.strokeStyle = isZero ? '#dc2626' : (isSubzero ? '#0369a1' : '#0f172a');

                ctx.beginPath();
                if (t % 10 === 0) {
                    ctx.lineWidth = isZero ? 5 : 4;
                    ctx.moveTo(76, py);
                    ctx.lineTo(122, py);
                    ctx.stroke();
                    ctx.font = 'bold 21px sans-serif';
                    ctx.fillText(t.toString(), 70, py);
                } else if (t % 5 === 0) {
                    ctx.lineWidth = 3;
                    ctx.moveTo(90, py);
                    ctx.lineTo(122, py);
                    ctx.stroke();
                } else {
                    ctx.lineWidth = 1.5;
                    ctx.moveTo(102, py);
                    ctx.lineTo(122, py);
                    ctx.stroke();
                }
            }

            const texture = new THREE.CanvasTexture(canvas);
            texture.anisotropy = 4;
            return texture;
        }

        function createSightIndicator3D() {
            eyeHelperGroup = new THREE.Group();

            // 视线虚线管道
            const lineGeo = new THREE.CylinderGeometry(0.02, 0.02, 2.3, 12);
            lineGeo.rotateZ(Math.PI / 2);
            const lineMat = new THREE.MeshBasicMaterial({ color: 0x38bdf8 });
            sightLineMesh = new THREE.Mesh(lineGeo, lineMat);
            sightLineMesh.position.x = 1.35;
            eyeHelperGroup.add(sightLineMesh);

            // 视线箭头圆锥
            const coneGeo = new THREE.ConeGeometry(0.08, 0.24, 16);
            coneGeo.rotateZ(Math.PI / 2);
            const coneMesh = new THREE.Mesh(coneGeo, lineMat);
            coneMesh.position.x = 0.3;
            eyeHelperGroup.add(coneMesh);

            // 眼球图标模型
            const eyeSphere = new THREE.Mesh(
                new THREE.SphereGeometry(0.18, 24, 24),
                new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.2 })
            );
            eyeSphere.position.x = 2.55;
            eyeHelperGroup.add(eyeSphere);

            const pupilSphere = new THREE.Mesh(
                new THREE.SphereGeometry(0.09, 16, 16),
                new THREE.MeshBasicMaterial({ color: 0x0284c7 })
            );
            pupilSphere.position.x = 2.42;
            eyeHelperGroup.add(pupilSphere);

            eyeHelperGroup.visible = false;
            scene.add(eyeHelperGroup);
        }

        // 切换待测液体任务：'hot' (热水) | 'subzero' (零下过冷浓盐水)
        function switchLiquidMode(mode) {
            state.liquidMode = mode;

            const btnHot = document.getElementById('btn-mode-hot');
            const btnSubzero = document.getElementById('btn-mode-subzero');
            const badge = document.getElementById('task-badge');
            const iconBox = document.getElementById('header-icon-box');
            const step1Desc = document.getElementById('step1-task-desc');
            const subzeroTip = document.getElementById('subzero-reading-tip');
            const signHint = document.getElementById('record-sign-hint');
            const modalSwitchBtn = document.getElementById('modal-switch-mode-btn');

            if (mode === 'subzero') {
                // 生成一个 -16°C ~ -11°C 的零下整数温度（避开 -10，便于考察零下读数如 -14°C vs -6°C）
                const candidates = [-16, -15, -14, -13, -12, -11, -9, -8, -7, -6];
                state.targetLiquidTemp = candidates[Math.floor(Math.random() * candidates.length)];

                btnSubzero.className = 'px-2.5 py-1 rounded-lg bg-cyan-500/25 text-cyan-300 border border-cyan-500/40 font-bold transition flex items-center gap-1 cursor-pointer';
                btnHot.className = 'px-2.5 py-1 rounded-lg text-slate-400 hover:text-slate-200 transition flex items-center gap-1 cursor-pointer';

                badge.className = 'text-xs px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 font-normal';
                badge.textContent = '过冷浓盐水 -18°C~-5°C';
                iconBox.className = 'w-10 h-10 rounded-xl bg-gradient-to-br from-cyan-500 to-indigo-600 flex items-center justify-center shadow-lg shadow-cyan-500/30 transition-all';

                step1Desc.innerHTML = '当前任务：测量烧杯中一杯<strong class="text-cyan-300">零下过冷浓盐水冷却液（预估温度约 -18°C ~ -5°C）</strong>。请选择最恰当的实验仪器：';
                subzeroTip.classList.remove('hidden');
                signHint.innerHTML = '<span class="text-cyan-300 font-bold">注意零下负号“-”</span>';
                modalSwitchBtn.textContent = '切换测热水 (零上)';

                if (waterMesh) {
                    waterMesh.material.color.setHex(0x67e8f9);
                    waterMesh.material.opacity = 0.50;
                    meniscusMesh.material.color.setHex(0xa5f3fc);
                    iceGroup.visible = true;
                }
            } else {
                state.targetLiquidTemp = 68.0;

                btnHot.className = 'px-2.5 py-1 rounded-lg bg-amber-500/25 text-amber-300 border border-amber-500/40 font-bold transition flex items-center gap-1 cursor-pointer';
                btnSubzero.className = 'px-2.5 py-1 rounded-lg text-slate-400 hover:text-slate-200 transition flex items-center gap-1 cursor-pointer';

                badge.className = 'text-xs px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30 font-normal';
                badge.textContent = '热水 60°C~80°C';
                iconBox.className = 'w-10 h-10 rounded-xl bg-gradient-to-br from-sky-500 to-blue-600 flex items-center justify-center shadow-lg shadow-sky-500/30 transition-all';

                step1Desc.innerHTML = '当前任务：测量烧杯中一杯<strong class="text-amber-300">刚刚加热的热水（预估温度约 60°C ~ 80°C）</strong>。请选择最恰当的温度计：';
                subzeroTip.classList.add('hidden');
                signHint.textContent = '保留整数即可';
                modalSwitchBtn.textContent = '挑战测量零下冷却液';

                if (waterMesh) {
                    waterMesh.material.color.setHex(0x38bdf8);
                    waterMesh.material.opacity = 0.42;
                    meniscusMesh.material.color.setHex(0x7dd3fc);
                    iceGroup.visible = false;
                }
            }

            resetExperiment(false);
        }

        // 输入框快捷切换正负号
        function toggleMinusSign() {
            const input = document.getElementById('input-temp-val');
            let val = input.value.trim();
            if (!val) {
                input.value = '-';
                input.focus();
                return;
            }
            if (val.startsWith('-')) {
                input.value = val.substring(1);
            } else {
                input.value = '-' + val;
            }
        }

        function selectThermometer(type) {
            const errorBox = document.getElementById('step1-error');
            const errorText = document.getElementById('step1-error-text');

            if (type === 'weather') {
                errorBox.classList.remove('hidden');
                if (state.liquidMode === 'hot') {
                    errorText.innerHTML = '<strong>量程偏小！</strong>寒暑表最大量程只有 50°C，而待测热水约 60°C~80°C，贸然放入会导致液柱涨破玻璃泡！请重新选择。';
                } else {
                    errorText.innerHTML = '<strong>结构不适合液体实验！</strong>寒暑表固定在背板上专用于测量空气温度，无法规范悬置浸入烧杯液体内部。请选用<strong>B. 实验室用温度计（量程 -20°C~110°C，包含零下刻度）</strong>。';
                }
                return;
            }
            if (type === 'clinical') {
                errorBox.classList.remove('hidden');
                if (state.liquidMode === 'hot') {
                    errorText.innerHTML = '<strong>量程过小！</strong>医用体温计量程仅为 35°C~42°C，专用于测量人体温度，放入热水中会损坏体温计！请重新选择。';
                } else {
                    errorText.innerHTML = '<strong>无法测零下低温！</strong>医用体温计最低刻度为 35°C，没有 0°C 及零下刻度，无法测量 -18°C~-5°C 的过冷盐水！请重新选择。';
                }
                return;
            }

            // 选择了正确的实验室用温度计
            errorBox.classList.add('hidden');
            state.selectedThermometer = 'lab';
            state.step = 2;

            // 更新UI面板显示
            document.getElementById('panel-step-1').classList.add('hidden');
            document.getElementById('panel-workspace').classList.remove('hidden');
            document.getElementById('diagnostic-panel').classList.remove('opacity-0');
            document.getElementById('magnifier-panel').classList.remove('opacity-0');
            document.getElementById('current-therm-label').textContent = '实验室温度计 (-20~110°C)';

            thermometerGroup.visible = true;
            updateStepIndicators();
        }

        // 更新顶部 1-2-3-4 步骤高亮
        function updateStepIndicators() {
            for (let i = 1; i <= 4; i++) {
                const el = document.getElementById(`step-ind-${i}`);
                const badge = el.querySelector('span:first-child');
                if (i < state.step) {
                    el.className = 'step-item flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 whitespace-nowrap';
                    badge.className = 'w-5 h-5 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center text-[11px] font-black';
                    badge.innerHTML = '<i class="fa-solid fa-check"></i>';
                } else if (i === state.step) {
                    el.className = 'step-item flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-bold bg-sky-500/20 text-sky-300 border border-sky-500/40 whitespace-nowrap';
                    badge.className = 'w-5 h-5 rounded-full bg-sky-500 text-white flex items-center justify-center text-[11px]';
                    badge.textContent = i;
                } else {
                    el.className = 'step-item flex items-center gap-1.5 px-2.5 py-1 rounded-xl text-xs font-medium text-slate-400 whitespace-nowrap';
                    badge.className = 'w-5 h-5 rounded-full bg-slate-700 text-slate-300 flex items-center justify-center text-[11px]';
                    badge.textContent = i;
                }
            }
        }

        // 快速预设位置按钮（包含标准位置与典型错误位置演示）
        function setQuickPosition(preset) {
            if (!state.selectedThermometer) return;

            if (preset === 'standard') {
                // 标准位置：位于液体中央，不碰底不碰壁
                state.bulbX = 0.0;
                state.bulbY = 2.40;
            } else if (preset === 'wall') {
                // 错误演示：紧贴右侧烧杯壁
                state.bulbX = 1.44;
                state.bulbY = 2.40;
            } else if (preset === 'bottom') {
                // 错误演示：触碰烧杯底部
                state.bulbX = 0.0;
                state.bulbY = 1.50;
            } else if (preset === 'shallow') {
                // 错误演示：玻璃泡只浸入一半
                state.bulbX = 0.0;
                state.bulbY = 3.72;
            } else if (preset === 'out') {
                // 错误演示：提起温度计离开液面读数
                state.bulbX = 0.0;
                state.bulbY = 4.90;
            }

            syncSlidersFromState();
        }

        function syncSlidersFromState() {
            document.getElementById('slider-x').value = state.bulbX;
            document.getElementById('slider-y').value = state.bulbY;
        }

        // 每帧物理与规范检测
        function updatePhysicsAndDiagnostics(dt) {
            if (!state.selectedThermometer) return;

            // 限制烧杯物理碰撞边界：当玻璃泡低于烧杯口(Y < 4.8)时，限制X在烧杯内壁范围内
            if (state.bulbY < 4.85) {
                const maxR = BEAKER_CONST.innerRadius - BEAKER_CONST.bulbRadius;
                state.bulbX = Math.max(-maxR, Math.min(maxR, state.bulbX));
                state.bulbY = Math.max(BEAKER_CONST.bottomY + 0.25, state.bulbY);
            }

            // 更新3D温度计位置
            thermometerGroup.position.set(state.bulbX, state.bulbY, 0);

            // 1. 判断玻璃泡是否完全浸入液体 (玻璃泡顶端 Y = bulbY + 0.25 需低于液面 3.85)
            const bulbTopY = state.bulbY + 0.25;
            const bulbBottomY = state.bulbY - 0.30;
            const inHorizontalBounds = Math.abs(state.bulbX) <= (BEAKER_CONST.innerRadius - BEAKER_CONST.bulbRadius + 0.02);

            state.isImmersed = inHorizontalBounds && (bulbTopY <= BEAKER_CONST.waterLevelY) && (bulbBottomY >= BEAKER_CONST.bottomY);
            const isPartiallyInWater = inHorizontalBounds && (bulbBottomY < BEAKER_CONST.waterLevelY);

            // 2. 判断是否触碰杯壁 (距离杯壁过近)
            state.isTouchingWall = isPartiallyInWater && (Math.abs(state.bulbX) >= 1.28);

            // 3. 判断是否触碰杯底 (距离杯底过近)
            state.isTouchingBottom = isPartiallyInWater && (state.bulbY <= 1.62);

            // 计算当前环境目标温度（不同错误位置会导致测得温度偏差）
            let targetTemp = state.roomTemp;
            if (state.isImmersed) {
                targetTemp = state.targetLiquidTemp;
                if (state.isTouchingWall) {
                    // 热水时杯壁散热偏低；零下冷却液时杯壁受室温传热而偏高
                    targetTemp += (state.liquidMode === 'subzero' ? 4.0 : -4.0);
                } else if (state.isTouchingBottom) {
                    targetTemp += (state.liquidMode === 'subzero' ? 2.5 : -2.5);
                }
            } else if (isPartiallyInWater) {
                // 仅部分浸入，受空气影响明显偏向室温
                targetTemp = (state.targetLiquidTemp + state.roomTemp) * 0.52;
            } else {
                // 离开水面在空气中，示数迅速回归室温
                targetTemp = state.roomTemp;
            }

            // 温度计热传导动态插值
            const diff = targetTemp - state.displayedTemp;
            const responseSpeed = state.isImmersed ? 1.6 : 0.9;
            state.displayedTemp += diff * Math.min(1, dt * responseSpeed);

            // 计算热平衡稳定进度 (仅在完全规范浸入时累积到100%)
            const isPlacementValid = state.isImmersed && !state.isTouchingWall && !state.isTouchingBottom;
            if (isPlacementValid) {
                const tempError = Math.abs(state.targetLiquidTemp - state.displayedTemp);
                const totalSpan = Math.max(1, Math.abs(state.targetLiquidTemp - state.roomTemp));
                const rawProgress = Math.max(0, Math.min(100, (1 - tempError / totalSpan) * 105));
                state.stabilityProgress = Math.round(rawProgress);
                if (tempError < 0.12) {
                    state.displayedTemp = state.targetLiquidTemp;
                    state.stabilityProgress = 100;
                    state.isStable = true;
                    state.hasReachedStableOnce = true;
                    if (state.step === 2) {
                        state.step = 3;
                        updateStepIndicators();
                    }
                } else {
                    state.isStable = false;
                }
            } else {
                state.isStable = false;
                state.stabilityProgress = Math.max(0, state.stabilityProgress - Math.round(dt * 45));
            }

            // 更新3D红色液柱长度 (0°C 对应局部 y=0.85, 每度 0.03，液柱起点在 y=0.22)
            const columnTopLocalY = 0.85 + state.displayedTemp * 0.03;
            const columnLength = Math.max(0.1, columnTopLocalY - 0.22);
            mercuryMesh.scale.y = columnLength;

            // 玻璃泡违规碰撞时闪烁琥珀色提醒
            if (state.isTouchingWall || state.isTouchingBottom) {
                bulbMesh.material.color.setHex(0xf59e0b);
            } else {
                bulbMesh.material.color.setHex(0xef4444);
            }

            // 更新3D视线辅助线位置（始终跟随液柱顶端）
            updateSightHelper3D(columnTopLocalY);

            // 更新左侧诊断面板与右侧放大镜
            updateDiagnosticUI(isPartiallyInWater);
            drawMagnifierScope();
        }

        function updateSightHelper3D(columnTopLocalY) {
            if (state.eyeMode === 'none') {
                eyeHelperGroup.visible = false;
                return;
            }
            eyeHelperGroup.visible = true;
            const worldMeniscusY = state.bulbY + columnTopLocalY;
            eyeHelperGroup.position.set(state.bulbX, worldMeniscusY, 0);

            if (state.eyeMode === 'level') {
                eyeHelperGroup.rotation.z = 0;
                sightLineMesh.material.color.setHex(0x10b981);
            } else if (state.eyeMode === 'down') {
                eyeHelperGroup.rotation.z = 0.42; // 俯视从高处往下看
                sightLineMesh.material.color.setHex(0xf43f5e);
            } else if (state.eyeMode === 'up') {
                eyeHelperGroup.rotation.z = -0.42; // 仰视从低处往上看
                sightLineMesh.material.color.setHex(0xf59e0b);
            }
        }

        function updateDiagnosticUI(isPartiallyInWater) {
            // 1. 浸入状态
            const elImmersed = document.getElementById('check-immersed').querySelector('.status-badge');
            if (state.isImmersed) {
                elImmersed.className = 'status-badge px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold';
                elImmersed.textContent = '已全浸入 ✓';
            } else if (isPartiallyInWater) {
                elImmersed.className = 'status-badge px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 font-bold';
                elImmersed.textContent = '未完全浸入 !';
            } else {
                elImmersed.className = 'status-badge px-2 py-0.5 rounded bg-slate-700 text-slate-400 font-medium';
                elImmersed.textContent = '在液面外';
            }

            // 2. 杯壁状态
            const elWall = document.getElementById('check-wall').querySelector('.status-badge');
            if (state.isTouchingWall) {
                elWall.className = 'status-badge px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold';
                elWall.textContent = '触碰杯壁 ✗';
            } else {
                elWall.className = 'status-badge px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-medium';
                elWall.textContent = '正常 ✓';
            }

            // 3. 杯底状态
            const elBottom = document.getElementById('check-bottom').querySelector('.status-badge');
            if (state.isTouchingBottom) {
                elBottom.className = 'status-badge px-2 py-0.5 rounded bg-rose-500/20 text-rose-300 font-bold';
                elBottom.textContent = '触碰杯底 ✗';
            } else {
                elBottom.className = 'status-badge px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-medium';
                elBottom.textContent = '正常 ✓';
            }

            // 4. 稳定状态
            const elStable = document.getElementById('check-stable').querySelector('.status-badge');
            if (state.isStable) {
                elStable.className = 'status-badge px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 font-bold';
                elStable.textContent = '已稳定 ✓';
            } else if (state.isImmersed && !state.isTouchingWall && !state.isTouchingBottom) {
                elStable.className = 'status-badge px-2 py-0.5 rounded bg-sky-500/20 text-sky-300 font-medium';
                elStable.textContent = state.liquidMode === 'subzero' ? '降温收缩中...' : '升温膨胀中...';
            } else {
                elStable.className = 'status-badge px-2 py-0.5 rounded bg-slate-700 text-slate-400 font-medium';
                elStable.textContent = '未稳定';
            }

            document.getElementById('stability-percent').textContent = `${state.stabilityProgress}%`;
            document.getElementById('stability-bar').style.width = `${state.stabilityProgress}%`;

            // 实时文字引导
            const feedbackBox = document.getElementById('live-feedback');
            const feedbackText = document.getElementById('live-feedback-text');

            if (state.isTouchingWall) {
                feedbackBox.className = 'mt-3 p-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2 leading-relaxed';
                feedbackText.innerHTML = '<strong>警告：玻璃泡紧贴烧杯壁！</strong>容器壁温度受外界空气影响较大，请将温度计向烧杯中央移动。';
            } else if (state.isTouchingBottom) {
                feedbackBox.className = 'mt-3 p-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2 leading-relaxed';
                feedbackText.innerHTML = '<strong>警告：玻璃泡触碰烧杯底！</strong>杯底温度与液体内部存在差异，请将温度计稍微向上提起。';
            } else if (!state.isImmersed && isPartiallyInWater) {
                feedbackBox.className = 'mt-3 p-2.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-xs text-amber-200 flex items-start gap-2 leading-relaxed';
                feedbackText.innerHTML = '<strong>注意：玻璃泡未完全浸入！</strong>请继续向下移动温度计，使感温玻璃泡全部浸没在待测液体中。';
            } else if (!state.isImmersed && state.hasReachedStableOnce) {
                feedbackBox.className = 'mt-3 p-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2 leading-relaxed';
                feedbackText.innerHTML = state.liquidMode === 'subzero'
                    ? '<strong>操作错误：读数时温度计不能离开被测液体！</strong>拿出液面后受室温空气加热，液柱会迅速上升！'
                    : '<strong>操作错误：读数时温度计不能离开被测液体！</strong>实验室温度计没有缩口，拿出液面后示数会立即下降！';
            } else if (state.isImmersed && !state.isStable) {
                feedbackBox.className = 'mt-3 p-2.5 rounded-xl bg-sky-500/15 border border-sky-500/30 text-xs text-sky-200 flex items-start gap-2 leading-relaxed';
                feedbackText.innerHTML = state.liquidMode === 'subzero'
                    ? '放置位置正确！液柱正在遇冷收缩下降至 0°C 以下，请<strong>等待示数稳定后再读数</strong>...'
                    : '放置位置正确！液柱正在受热上升，请<strong>等待示数稳定后再读数</strong>...';
            } else if (state.isStable) {
                if (state.eyeMode !== 'level') {
                    feedbackBox.className = 'mt-3 p-2.5 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-xs text-emerald-200 flex items-start gap-2 leading-relaxed';
                    feedbackText.innerHTML = '液柱已完全稳定！请在底部选择<strong>“平视”</strong>角度观察右侧放大镜，保持温度计在液体中读数。';
                } else {
                    feedbackBox.className = 'mt-3 p-2.5 rounded-xl bg-emerald-500/20 border border-emerald-500/40 text-xs text-emerald-200 flex items-start gap-2 leading-relaxed';
                    feedbackText.innerHTML = state.liquidMode === 'subzero'
                        ? '<strong>平视对准完成！</strong>注意液面位于 <strong>0°C 以下</strong>，请从 0 刻度往下数格，并在右下角输入<strong>负数（带“-”号）和单位</strong>。'
                        : '<strong>平视对准完成！</strong>请根据右侧放大镜读出液面对应的刻度，并在右下角输入<strong>数值和单位</strong>。';
                }
            } else {
                feedbackBox.className = 'mt-3 p-2.5 rounded-xl bg-sky-500/15 border border-sky-500/30 text-xs text-sky-200 flex items-start gap-2 leading-relaxed';
                feedbackText.innerHTML = '请拖动3D画面中的温度计或点击“一键规范浸入”，使玻璃泡完全浸入待测液体中央。';
            }
        }

        // 切换读数视线角度 ('none' | 'down' | 'level' | 'up')
        function setEyeMode(mode) {
            state.eyeMode = mode;

            const btnDown = document.getElementById('btn-view-down');
            const btnLevel = document.getElementById('btn-view-level');
            const btnUp = document.getElementById('btn-view-up');
            const badge = document.getElementById('view-angle-badge');
            const hint = document.getElementById('parallax-hint');

            const defaultClass = 'px-2.5 py-1.5 rounded-xl text-xs bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 flex items-center justify-between transition cursor-pointer';
            if (btnDown) btnDown.className = defaultClass;
            if (btnLevel) btnLevel.className = defaultClass;
            if (btnUp) btnUp.className = defaultClass;

            if (mode === 'down') {
                if (btnDown) btnDown.className = 'px-2.5 py-1.5 rounded-xl text-xs bg-rose-500/25 text-rose-200 border border-rose-500/50 font-bold flex items-center justify-between transition cursor-pointer';
                if (badge) {
                    badge.textContent = '俯视 (偏大)';
                    badge.className = 'text-[11px] px-2 py-0.5 rounded-full bg-rose-500/20 text-rose-300 border border-rose-500/40 font-bold';
                }
                if (hint) {
                    hint.innerHTML = '<span class="text-rose-300 font-bold">俯视错误：</span>视线从上方斜向下看，视线与刻度交点偏高，导致读数比真实值偏大！';
                }
            } else if (mode === 'level') {
                if (btnLevel) btnLevel.className = 'px-2.5 py-1.5 rounded-xl text-xs bg-emerald-500/25 text-emerald-200 border border-emerald-500/50 font-bold flex items-center justify-between transition cursor-pointer';
                if (badge) {
                    badge.textContent = '平视 (正确)';
                    badge.className = 'text-[11px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bold';
                }
                if (hint) {
                    hint.innerHTML = '<span class="text-emerald-300 font-bold">平视正确：</span>视线与温度计液柱上表面相平，此时读取的刻度最为准确！';
                }
                if (state.step === 3 && state.isStable) {
                    state.step = 4;
                    updateStepIndicators();
                }
            } else if (mode === 'up') {
                if (btnUp) btnUp.className = 'px-2.5 py-1.5 rounded-xl text-xs bg-amber-500/25 text-amber-200 border border-amber-500/50 font-bold flex items-center justify-between transition cursor-pointer';
                if (badge) {
                    badge.textContent = '仰视 (偏小)';
                    badge.className = 'text-[11px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/40 font-bold';
                }
                if (hint) {
                    hint.innerHTML = '<span class="text-amber-300 font-bold">仰视错误：</span>视线从下方斜向上看，视线与刻度交点偏低，导致读数比真实值偏小！';
                }
            } else {
                if (badge) {
                    badge.textContent = '未对准';
                    badge.className = 'text-[11px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30';
                }
                if (hint) {
                    hint.textContent = '提示：俯视读数偏大，仰视读数偏小。读数时玻璃泡必须继续留在液体中！';
                }
            }

            drawMagnifierScope();
        }

        // 绘制右上角高倍刻度放大镜（动态模拟俯视/平视/仰视视差，强化0°C基准线与零下刻度）
        function drawMagnifierScope() {
            const w = scopeCanvas.width;
            const h = scopeCanvas.height;
            scopeCtx.clearRect(0, 0, w, h);

            // 视差偏移量：俯视时视线交于较高位置的刻度 (+2°C)，仰视时交于较低位置的刻度 (-2°C)
            let parallaxTempOffset = 0;
            if (state.eyeMode === 'down') parallaxTempOffset = 2.0;
            if (state.eyeMode === 'up') parallaxTempOffset = -2.0;

            const centerTemp = state.displayedTemp + parallaxTempOffset;
            const pxPerDegree = 14; // 每 1°C 占 14 像素

            // 1. 绘制温度计玻璃管背景
            scopeCtx.fillStyle = '#ffffff';
            scopeCtx.fillRect(w / 2 - 42, 0, 84, h);
            scopeCtx.strokeStyle = '#94a3b8';
            scopeCtx.lineWidth = 3;
            scopeCtx.strokeRect(w / 2 - 42, -5, 84, h + 10);

            // 若 0°C 以下区域可见，为 0°C 以下区域铺一层淡淡的冰蓝底色提示零下区
            const zeroY = h / 2 - (0 - centerTemp) * pxPerDegree;
            if (zeroY < h) {
                const startY = Math.max(0, zeroY);
                scopeCtx.fillStyle = 'rgba(186, 230, 253, 0.32)';
                scopeCtx.fillRect(w / 2 - 40, startY, 80, h - startY);
            }

            // 2. 绘制红色液柱
            const meniscusY = h / 2 + (centerTemp - state.displayedTemp) * pxPerDegree;
            scopeCtx.fillStyle = '#ef4444';
            scopeCtx.fillRect(w / 2 - 10, meniscusY, 20, h - meniscusY + 10);

            // 液柱顶端平液面高光
            scopeCtx.fillStyle = '#b91c1c';
            scopeCtx.fillRect(w / 2 - 10, meniscusY - 1.5, 20, 3);

            // 3. 绘制温度计刻度线与数字 (分度值 1°C)
            const minVisibleT = Math.max(-25, Math.floor(centerTemp - 9));
            const maxVisibleT = Math.min(115, Math.ceil(centerTemp + 9));

            scopeCtx.textAlign = 'right';
            scopeCtx.textBaseline = 'middle';

            for (let t = minVisibleT; t <= maxVisibleT; t++) {
                const y = h / 2 - (t - centerTemp) * pxPerDegree;
                const isZero = (t === 0);
                const isSubzero = (t < 0);

                scopeCtx.fillStyle = isZero ? '#dc2626' : (isSubzero ? '#0369a1' : '#0f172a');
                scopeCtx.strokeStyle = isZero ? '#dc2626' : (isSubzero ? '#0369a1' : '#0f172a');

                scopeCtx.beginPath();
                if (t % 10 === 0) {
                    scopeCtx.lineWidth = isZero ? 3.2 : 2.8;
                    scopeCtx.moveTo(w / 2 + 10, y);
                    scopeCtx.lineTo(w / 2 + 40, y);
                    scopeCtx.stroke();

                    scopeCtx.font = 'bold 14px sans-serif';
                    scopeCtx.fillText(`${t}`, w / 2 - 14, y);
                } else if (t % 5 === 0) {
                    scopeCtx.lineWidth = 2;
                    scopeCtx.moveTo(w / 2 + 18, y);
                    scopeCtx.lineTo(w / 2 + 40, y);
                    scopeCtx.stroke();
                } else {
                    scopeCtx.lineWidth = 1.2;
                    scopeCtx.moveTo(w / 2 + 25, y);
                    scopeCtx.lineTo(w / 2 + 40, y);
                    scopeCtx.stroke();
                }
            }

            // 顶部标注 °C 符号与零上/零下方向提示
            scopeCtx.fillStyle = '#0284c7';
            scopeCtx.font = 'bold 13px sans-serif';
            scopeCtx.fillText('°C', w / 2 + 36, 22);

            if (centerTemp < 5) {
                scopeCtx.save();
                scopeCtx.fillStyle = '#0369a1';
                scopeCtx.font = 'bold 10px sans-serif';
                scopeCtx.textAlign = 'left';
                scopeCtx.fillText('↓零下递增', 10, h - 28);
                scopeCtx.restore();
            }
        }

        function submitRecord() {
            const valInput = document.getElementById('input-temp-val').value.trim();
            const unitInput = document.getElementById('input-temp-unit').value;
            const feedbackBox = document.getElementById('live-feedback');
            const feedbackText = document.getElementById('live-feedback-text');

            // 1. 检查温度计是否依然浸在液体中
            if (!state.isImmersed) {
                feedbackBox.className = 'mt-3 p-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2 leading-relaxed';
                feedbackText.innerHTML = '<strong>提交失败：</strong>读数时温度计玻璃泡必须继续留在待测液体中，不能拿出来读数！';
                return;
            }

            // 2. 检查是否触碰杯底或杯壁
            if (state.isTouchingWall || state.isTouchingBottom) {
                feedbackBox.className = 'mt-3 p-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2 leading-relaxed';
                feedbackText.innerHTML = '<strong>提交失败：</strong>温度计玻璃泡碰触了容器底或容器壁，测量数据不准确！';
                return;
            }

            // 3. 检查示数是否已经稳定
            if (!state.isStable) {
                feedbackBox.className = 'mt-3 p-2.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-xs text-amber-200 flex items-start gap-2 leading-relaxed';
                feedbackText.innerHTML = '<strong>请稍候：</strong>温度计液柱尚未完全稳定，请等待进度达到 100% 后再读数。';
                return;
            }

            // 4. 检查是否选择了平视
            if (state.eyeMode !== 'level') {
                feedbackBox.className = 'mt-3 p-2.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-xs text-amber-200 flex items-start gap-2 leading-relaxed';
                feedbackText.innerHTML = '<strong>视线未平视：</strong>请先点击底部<strong>“平视 (正确)”</strong>按钮，确保视线与液柱上表面相平后再读数。';
                return;
            }

            // 5. 检查数值与单位
            if (valInput === '') {
                feedbackBox.className = 'mt-3 p-2.5 rounded-xl bg-amber-500/20 border border-amber-500/40 text-xs text-amber-200 flex items-start gap-2 leading-relaxed';
                feedbackText.innerHTML = '<strong>缺少数据：</strong>请在输入框中填写您读取到的温度数值。';
                return;
            }

            if (unitInput !== '°C') {
                feedbackBox.className = 'mt-3 p-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2 leading-relaxed';
                feedbackText.innerHTML = '<strong>单位错误或遗漏：</strong>没有单位的数字没有物理意义！本实验使用的是摄氏温度计，请选择单位 <strong>°C</strong>。';
                return;
            }

            const numVal = parseFloat(valInput);

            // 针对零下温度测量的专项易错点诊断：
            if (state.targetLiquidTemp < 0) {
                // 易错点 A：漏写负号（例如 -14°C 写成了 14°C）
                if (Math.abs(numVal - Math.abs(state.targetLiquidTemp)) < 0.6) {
                    feedbackBox.className = 'mt-3 p-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2 leading-relaxed';
                    feedbackText.innerHTML = `<strong>漏写了负号“-”！</strong>液面在 0°C 刻度线以下，表示<strong>零下温度</strong>，您读出了刻度格数 ${Math.abs(state.targetLiquidTemp)}，但必须记为负数 <strong>${state.targetLiquidTemp}°C</strong>！`;
                    return;
                }

                // 易错点 B：零下刻度方向读反（例如真实是 -14°C，学生从 -10 往上数4格读成了 -6°C；或从 -20 往上数读成了 -26°C）
                const wrongUpFromMinus10 = -10 + (-10 - state.targetLiquidTemp); // 如 -14 误读成 -6，或 -6 误读成 -14
                const wrongUpFromMinus20 = -20 - (state.targetLiquidTemp - (-20)); // 如 -14 误读成 -26
                if (Math.abs(numVal - wrongUpFromMinus10) < 0.6 || Math.abs(Math.abs(numVal) - Math.abs(wrongUpFromMinus10)) < 0.6 || Math.abs(numVal - wrongUpFromMinus20) < 0.6) {
                    feedbackBox.className = 'mt-3 p-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2 leading-relaxed';
                    feedbackText.innerHTML = `<strong>零下刻度读数方向反了！</strong>您填写的 ${numVal}°C 是常见误区：在 0°C 以下，<strong>越往下数字越大</strong>（0 → -10 → -20），应当从上方的 0°C 或 -10°C <strong>往下数小格</strong>！请重新核对放大镜刻度。`;
                    return;
                }
            }

            if (Math.abs(numVal - state.targetLiquidTemp) > 0.6) {
                feedbackBox.className = 'mt-3 p-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-xs text-rose-200 flex items-start gap-2 leading-relaxed';
                feedbackText.innerHTML = `<strong>读数有偏差：</strong>您填写的 ${numVal}°C 与放大镜中平视显示的刻度不符（注意看清分度值为 1°C，且区分零上与零下方向），请仔细核对！`;
                return;
            }

            // 全部正确，弹出实验完成总结
            const modeLabel = state.liquidMode === 'subzero' ? '零下过冷浓盐水' : '待测热水';
            document.getElementById('success-summary').innerHTML = 
                `您规范地选用了实验室用温度计，将玻璃泡完全浸入${modeLabel}中央且未触碰杯底与杯壁，待液柱稳定后保持在液体中平视读数，准确记录下温度为 <strong class="text-emerald-400 text-base">${state.targetLiquidTemp} °C</strong>！`;
            document.getElementById('success-modal').classList.remove('hidden');
            document.getElementById('success-modal').classList.add('flex');
        }

        function resetExperiment(newRandomTemp = false) {
            if (newRandomTemp) {
                if (state.liquidMode === 'subzero') {
                    const candidates = [-17, -16, -15, -14, -13, -12, -11, -9, -8, -7, -6];
                    state.targetLiquidTemp = candidates[Math.floor(Math.random() * candidates.length)];
                } else {
                    // 生成一个 58 ~ 82 之间的整数温度
                    state.targetLiquidTemp = Math.floor(58 + Math.random() * 25);
                }
            }
            state.step = 1;
            state.selectedThermometer = null;
            state.displayedTemp = state.roomTemp;
            state.bulbX = 0.0;
            state.bulbY = 5.20;
            state.isImmersed = false;
            state.isTouchingWall = false;
            state.isTouchingBottom = false;
            state.isStable = false;
            state.stabilityProgress = 0;
            state.hasReachedStableOnce = false;
            state.eyeMode = 'none';

            thermometerGroup.visible = false;
            eyeHelperGroup.visible = false;

            document.getElementById('panel-step-1').classList.remove('hidden');
            document.getElementById('panel-workspace').classList.add('hidden');
            document.getElementById('diagnostic-panel').classList.add('opacity-0');
            document.getElementById('magnifier-panel').classList.add('opacity-0');
            document.getElementById('step1-error').classList.add('hidden');
            document.getElementById('input-temp-val').value = '';
            document.getElementById('input-temp-unit').value = '';

            setEyeMode('none');
            document.getElementById('view-angle-badge').textContent = '未对准';
            document.getElementById('view-angle-badge').className = 'text-[11px] px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300 border border-amber-500/30';

            syncSlidersFromState();
            updateStepIndicators();
        }

        function closeModalAndNewTemp(action = 'same') {
            document.getElementById('success-modal').classList.add('hidden');
            document.getElementById('success-modal').classList.remove('flex');
            if (action === 'switch') {
                switchLiquidMode(state.liquidMode === 'hot' ? 'subzero' : 'hot');
            } else {
                resetExperiment(true);
            }
        }

        function bindInteractionEvents() {
            const dom = renderer.domElement;

            // 滑块事件绑定
            document.getElementById('slider-x').addEventListener('input', (e) => {
                state.bulbX = parseFloat(e.target.value);
            });
            document.getElementById('slider-y').addEventListener('input', (e) => {
                state.bulbY = parseFloat(e.target.value);
            });

            // 鼠标按下 / 触摸开始
            const onPointerDown = (clientX, clientY, e) => {
                mouse.x = (clientX / window.innerWidth) * 2 - 1;
                mouse.y = -(clientY / window.innerHeight) * 2 + 1;

                if (thermometerGroup.visible) {
                    raycaster.setFromCamera(mouse, camera);
                    const intersects = raycaster.intersectObjects(thermometerGroup.children, true);
                    if (intersects.length > 0) {
                        state.isDraggingThermometer = true;
                        document.body.style.cursor = 'grabbing';
                        if (e && e.pointerId && dom.setPointerCapture) {
                            try { dom.setPointerCapture(e.pointerId); } catch (_) {}
                        }
                        const hitPoint = new THREE.Vector3();
                        if (raycaster.ray.intersectPlane(dragPlane, hitPoint)) {
                            // 记录抓取瞬间的物理相对偏移，彻底消除突发跳变，实现真正点哪抓哪
                            dragOffset.x = state.bulbX - hitPoint.x;
                            dragOffset.y = state.bulbY - hitPoint.y;
                        } else {
                            dragOffset.x = 0;
                            dragOffset.y = 0;
                        }
                        return;
                    }
                }

                state.isOrbitingCamera = true;
                state.prevMouse.x = clientX;
                state.prevMouse.y = clientY;
            };

            // 鼠标移动 / 触摸移动
            const onPointerMove = (clientX, clientY) => {
                mouse.x = (clientX / window.innerWidth) * 2 - 1;
                mouse.y = -(clientY / window.innerHeight) * 2 + 1;

                if (state.isDraggingThermometer) {
                    raycaster.setFromCamera(mouse, camera);
                    const hitPoint = new THREE.Vector3();
                    if (raycaster.ray.intersectPlane(dragPlane, hitPoint)) {
                        const targetX = hitPoint.x + dragOffset.x;
                        const targetY = hitPoint.y + dragOffset.y;

                        // 烧杯物理边界限制与折返零死区平滑算法
                        const insideBeaker = (targetY < 4.85);
                        const minX = insideBeaker ? -(BEAKER_CONST.innerRadius - BEAKER_CONST.bulbRadius) : -2.2;
                        const maxX = insideBeaker ? (BEAKER_CONST.innerRadius - BEAKER_CONST.bulbRadius) : 2.2;
                        const minY = BEAKER_CONST.bottomY + 0.25;
                        const maxY = 6.2;

                        state.bulbX = Math.max(minX, Math.min(maxX, targetX));
                        state.bulbY = Math.max(minY, Math.min(maxY, targetY));

                        // 碰触物理壁面时动态补偿偏移量，反向回移时瞬间响应，杜绝脱手死区
                        dragOffset.x = state.bulbX - hitPoint.x;
                        dragOffset.y = state.bulbY - hitPoint.y;

                        // 立即更新三维模型位置，确保 1:1 毫秒级跟手
                        thermometerGroup.position.set(state.bulbX, state.bulbY, 0);
                        syncSlidersFromState();
                    }
                    return;
                }

                if (state.isOrbitingCamera) {
                    const dx = clientX - state.prevMouse.x;
                    const dy = clientY - state.prevMouse.y;
                    state.targetCameraAngle.theta -= dx * 0.007;
                    state.targetCameraAngle.phi = Math.max(-0.25, Math.min(0.85, state.targetCameraAngle.phi + dy * 0.006));
                    state.prevMouse.x = clientX;
                    state.prevMouse.y = clientY;
                    return;
                }

                // 悬停光标反馈
                if (thermometerGroup.visible) {
                    raycaster.setFromCamera(mouse, camera);
                    const intersects = raycaster.intersectObjects(thermometerGroup.children, true);
                    document.body.style.cursor = intersects.length > 0 ? 'grab' : 'default';
                }
            };

            const onPointerUp = (e) => {
                if (state.isDraggingThermometer) {
                    state.isDraggingThermometer = false;
                    if (e && e.pointerId && dom.releasePointerCapture) {
                        try { dom.releasePointerCapture(e.pointerId); } catch (_) {}
                    }
                }
                state.isOrbitingCamera = false;
                document.body.style.cursor = 'default';
            };

            dom.addEventListener('pointerdown', e => onPointerDown(e.clientX, e.clientY, e));
            window.addEventListener('pointermove', e => onPointerMove(e.clientX, e.clientY));
            window.addEventListener('pointerup', e => onPointerUp(e));
            window.addEventListener('pointercancel', e => onPointerUp(e));

            // 鼠标滚轮缩放相机距离
            dom.addEventListener('wheel', e => {
                state.targetCameraAngle.distance = Math.max(7.0, Math.min(16.0, state.targetCameraAngle.distance + e.deltaY * 0.005));
            }, { passive: true });
        }

        function onWindowResize() {
            camera.aspect = window.innerWidth / window.innerHeight;
            camera.updateProjectionMatrix();
            renderer.setSize(window.innerWidth, window.innerHeight);
        }

        let lastTime = performance.now();

        function animate() {
            requestAnimationFrame(animate);

            const now = performance.now();
            const dt = Math.min(0.1, (now - lastTime) / 1000);
            lastTime = now;

            // 1. 更新热气/冷雾粒子动画（热水向上升腾，零下冰盐水贴近液面缓慢飘散）
            steamParticles.forEach(p => {
                if (state.liquidMode === 'subzero') {
                    p.position.y += p.userData.speedY * 0.35;
                    p.position.x += p.userData.driftX * 2.2;
                    const progress = (p.position.y - BEAKER_CONST.waterLevelY) / 0.85;
                    p.material.opacity = Math.max(0, (1 - progress) * 0.28);
                    if (progress >= 1) {
                        resetSteamParticle(p, false);
                    }
                } else {
                    p.position.y += p.userData.speedY;
                    p.position.x += p.userData.driftX;
                    const progress = (p.position.y - BEAKER_CONST.waterLevelY) / 2.3;
                    p.material.opacity = Math.max(0, (1 - progress) * 0.22);
                    if (progress >= 1) {
                        resetSteamParticle(p, false);
                    }
                }
            });

            // 冰块轻微浮动效果
            if (iceGroup && iceGroup.visible) {
                iceGroup.position.y = Math.sin(now * 0.0025) * 0.025;
            }

            // 2. 更新温度计物理与规范状态
            updatePhysicsAndDiagnostics(dt);

            // 3. 平滑插值相机轨道视角
            state.cameraAngle.theta += (state.targetCameraAngle.theta - state.cameraAngle.theta) * 0.1;
            state.cameraAngle.phi += (state.targetCameraAngle.phi - state.cameraAngle.phi) * 0.1;
            state.cameraAngle.distance += (state.targetCameraAngle.distance - state.cameraAngle.distance) * 0.1;

            const lookTargetY = 3.2;
            const r = state.cameraAngle.distance;
            camera.position.x = r * Math.sin(state.cameraAngle.theta) * Math.cos(state.cameraAngle.phi);
            camera.position.y = lookTargetY + r * Math.sin(state.cameraAngle.phi);
            camera.position.z = r * Math.cos(state.cameraAngle.theta) * Math.cos(state.cameraAngle.phi);
            camera.lookAt(0, lookTargetY, 0);

            renderer.render(scene, camera);
        }

        window.onload = function () {
            initThreeScene();
            animate();
        };
    