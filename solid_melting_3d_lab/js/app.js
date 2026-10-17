/**
 * ====================================================================
 * 初中物理：探究固体熔化时温度的变化规律 3D实验室 (纯离线单机版)
 * 核心交互控制、物理传热仿真、微观粒子模拟与图表渲染主程序
 * 100% 纯原生 JavaScript 实现 · 零外部网络依赖 · 无框架构建链依赖
 * ====================================================================
 */

/**
         * Material Configurations (Crystalline vs Amorphous)
         */
        const MATERIALS = {
            ice: {
                id: 'ice',
                name: '冰 (Ice)',
                isCrystalline: true,
                initialTemp: -15,
                meltingPoint: 0,
                maxTemp: 20,
                tMeltStart: 4,     // min
                tMeltEnd: 9,       // min
                tTotal: 14,        // min
                bathInitial: 20,
                bathMax: 35,
                solidColor: 0xa5f3fc,
                liquidColor: 0x38bdf8,
                solidOpacity: 0.85,
                liquidOpacity: 0.55,
                yMin: -20,
                yMax: 40,
                yStep: 10,
                desc: '冰是典型的晶体，在标准大气压下熔点为 0°C。采用细碎小颗粒冰时受热均匀，4~9 min 期间固液共存态稳定，T₂ > T₁ 持续吸热。'
            },
            hypo: {
                id: 'hypo',
                name: '海波 (硫代硫酸钠)',
                isCrystalline: true,
                initialTemp: 30,
                meltingPoint: 48,
                maxTemp: 62,
                tMeltStart: 4,
                tMeltEnd: 9,
                tTotal: 14,
                bathInitial: 42,
                bathMax: 74,
                solidColor: 0xf1f5f9,
                liquidColor: 0xcbd5e1,
                solidOpacity: 0.92,
                liquidOpacity: 0.5,
                yMin: 25,
                yMax: 75,
                yStep: 10,
                desc: '海波熔点为 48°C。在 4~9 min 熔化阶段，试管内温度计 T₁ 恒定在 48°C，而水浴温度计 T₂ 始终高于 48°C，直观证明海波持续吸热。'
            },
            wax: {
                id: 'wax',
                name: '石蜡 (Paraffin Wax)',
                isCrystalline: false,
                initialTemp: 30,
                softStartTemp: 44,
                softEndTemp: 58,
                maxTemp: 72,
                tSoftStart: 3.5,
                tSoftEnd: 9.5,
                tTotal: 14,
                bathInitial: 42,
                bathMax: 82,
                solidColor: 0xfde68a,
                liquidColor: 0xf59e0b,
                solidOpacity: 0.95,
                liquidOpacity: 0.65,
                yMin: 25,
                yMax: 85,
                yStep: 10,
                desc: '石蜡是非晶体，没有固定的熔点，也没有大颗粒与小颗粒之分。加热过程中无固液共存态，随温度上升整体慢慢变软、变稠、变稀直至完全液化。'
            },
            rosin: {
                id: 'rosin',
                name: '松香 (Rosin)',
                isCrystalline: false,
                initialTemp: 35,
                softStartTemp: 52,
                softEndTemp: 68,
                maxTemp: 82,
                tSoftStart: 3.5,
                tSoftEnd: 9.5,
                tTotal: 14,
                bathInitial: 46,
                bathMax: 90,
                solidColor: 0xfb923c,
                liquidColor: 0xea580c,
                solidOpacity: 0.92,
                liquidOpacity: 0.7,
                yMin: 30,
                yMax: 90,
                yStep: 10,
                desc: '松香是非晶体，没有固定的熔点和颗粒之分。在水浴持续传热过程中无恒温阶段，随着吸热软化变形，温度 T₁ 持续升高。'
            }
        };

        // Global Simulation State
        let currentMat = MATERIALS.ice;
        let simTime = 0;          // 0 to 14 minutes
        let isHeating = false;
        let simSpeed = 1;         // 1x, 2x, 4x
        let showLabels = true;
        let hasBathThermometer = true;
        let isFineParticles = true; // true = 细碎小颗粒, false = 大块状 (仅对晶体有效)
        let lastFrameTime = performance.now();

        /**
         * Calculate substance temperature T1 at time t (minutes)
         */
        function getTemperatureAtTime(mat, t) {
            t = Math.max(0, Math.min(mat.tTotal, t));
            let baseTemp = 0;
            if (mat.isCrystalline) {
                if (t <= mat.tMeltStart) {
                    const ratio = t / mat.tMeltStart;
                    baseTemp = mat.initialTemp + ratio * (mat.meltingPoint - mat.initialTemp);
                } else if (t <= mat.tMeltEnd) {
                    baseTemp = mat.meltingPoint;
                } else {
                    const ratio = (t - mat.tMeltEnd) / (mat.tTotal - mat.tMeltEnd);
                    baseTemp = mat.meltingPoint + ratio * (mat.maxTemp - mat.meltingPoint);
                }
            } else {
                const p = t / mat.tTotal;
                const baseLinear = mat.initialTemp + p * (mat.maxTemp - mat.initialTemp);
                const curveOffset = Math.sin(p * Math.PI * 2) * 2.2;
                baseTemp = baseLinear + curveOffset;
            }

            if (mat.isCrystalline && !isFineParticles) {
                if (t > mat.tMeltStart && t < mat.tMeltEnd + 1) {
                    baseTemp += Math.sin((t - mat.tMeltStart) * 3) * 1.5;
                } else {
                    baseTemp -= 0.8 * (1 - t / mat.tTotal);
                }
            }
            return baseTemp;
        }

        function getBathTemperatureAtTime(mat, t) {
            t = Math.max(0, Math.min(mat.tTotal, t));
            const p = t / mat.tTotal;
            return mat.bathInitial + p * (mat.bathMax - mat.bathInitial);
        }

        function getMeltProgress(mat, t) {
            if (mat.isCrystalline) {
                if (t <= mat.tMeltStart) return 0;
                if (t >= mat.tMeltEnd) return 1;
                return (t - mat.tMeltStart) / (mat.tMeltEnd - mat.tMeltStart);
            } else {
                if (t <= mat.tSoftStart) return 0;
                if (t >= mat.tSoftEnd) return 1;
                return (t - mat.tSoftStart) / (mat.tSoftEnd - mat.tSoftStart);
            }
        }

        function getPhaseDescription(mat, t) {
            if (mat.isCrystalline) {
                if (t < mat.tMeltStart - 0.05) {
                    return { short: '固态', full: '固态 (吸热升温)', stage: 'ab', color: 'bg-cyan-400' };
                } else if (t <= mat.tMeltEnd + 0.05) {
                    return { short: '固液共存', full: '固液共存 (吸热温度不变)', stage: 'bc', color: 'bg-amber-400' };
                } else {
                    return { short: '液态', full: '液态 (吸热升温)', stage: 'cd', color: 'bg-emerald-400' };
                }
            } else {
                if (t < mat.tSoftStart) {
                    return { short: '固态', full: '固态 (吸热升温)', stage: 'ab', color: 'bg-cyan-400' };
                } else if (t <= mat.tSoftEnd) {
                    const p = (t - mat.tSoftStart) / (mat.tSoftEnd - mat.tSoftStart);
                    const sub = p < 0.35 ? '变软' : (p < 0.7 ? '变稠' : '变稀');
                    return { short: sub, full: `软化中·${sub} (吸热升温)`, stage: 'bc', color: 'bg-amber-400' };
                } else {
                    return { short: '液态', full: '液态 (吸热升温)', stage: 'cd', color: 'bg-emerald-400' };
                }
            }
        }

        // Three.js Globals
        let scene, camera, renderer;
        let flameGroup, outerFlameMesh, innerFlameMesh, flameLight;
        let solidChunkGroup, solidChunks = [];
        let largeChunkGroup, largeChunks = [];
        let liquidColumnMesh;
        let amorphousMassMesh;
        let mercuryColumnMesh;
        let bathThermometerGroup;
        let bathMercuryColumnMesh;
        let heatFlowArrows = [];
        let stirrerGroup;
        let bathBubbles = [];

        let camSpherical = { radius: 13.8, theta: 0.45, phi: 1.22 };
        let camTarget = new THREE.Vector3(0, 3.8, 0);
        let isDragging = false;
        let prevPointer = { x: 0, y: 0 };

        const labelAnchors = {
            'lbl-thermometer': new THREE.Vector3(0.15, 7.6, 0),
            'lbl-bath-thermometer': new THREE.Vector3(0.95, 6.8, 0),
            'lbl-stirrer': new THREE.Vector3(-0.35, 6.1, 0.2),
            'lbl-tube': new THREE.Vector3(0.45, 4.7, 0),
            'lbl-beaker': new THREE.Vector3(1.38, 3.5, 0),
            'lbl-burner': new THREE.Vector3(0.85, 1.1, 0)
        };

        function initThreeScene() {
            const container = document.getElementById('three-canvas-container');
            const w = container.clientWidth;
            const h = container.clientHeight;

            scene = new THREE.Scene();

            camera = new THREE.PerspectiveCamera(40, w / h, 0.1, 100);
            updateCameraPosition();

            renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
            renderer.setSize(w, h);
            renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
            renderer.shadowMap.enabled = true;
            container.appendChild(renderer.domElement);

            const ambientLight = new THREE.AmbientLight(0xdbeafe, 0.75);
            scene.add(ambientLight);

            const mainDirLight = new THREE.DirectionalLight(0xffffff, 0.95);
            mainDirLight.position.set(8, 14, 10);
            mainDirLight.castShadow = true;
            scene.add(mainDirLight);

            const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.45);
            rimLight.position.set(-8, 6, -8);
            scene.add(rimLight);

            buildLabTableAndStand();
            buildAlcoholBurner();
            buildWaterBathBeaker();
            buildTestTubeAndSubstance();
            buildThermometerAndStirrer();

            bindViewportControls(renderer.domElement);
        }

        function buildLabTableAndStand() {
            const benchGeo = new THREE.BoxGeometry(16, 0.5, 12);
            const benchMat = new THREE.MeshStandardMaterial({ color: 0x1e293b, roughness: 0.7, metalness: 0.1 });
            const bench = new THREE.Mesh(benchGeo, benchMat);
            bench.position.set(0, -0.25, 0);
            bench.receiveShadow = true;
            scene.add(bench);

            const grid = new THREE.GridHelper(16, 16, 0x334155, 0x1e293b);
            grid.position.y = 0.01;
            scene.add(grid);

            const darkIronMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.4 });
            const chromeMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.85, roughness: 0.2 });

            const standBase = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.25, 2.6), darkIronMat);
            standBase.position.set(-0.6, 0.125, 0);
            scene.add(standBase);

            const rod = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 9.6, 20), chromeMat);
            rod.position.set(-2.0, 4.8, 0);
            scene.add(rod);

            const ringArm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 2.0, 12), darkIronMat);
            ringArm.rotation.z = Math.PI / 2;
            ringArm.position.set(-1.0, 2.4, 0);
            scene.add(ringArm);

            const ironRing = new THREE.Mesh(new THREE.TorusGeometry(1.38, 0.07, 12, 36), darkIronMat);
            ironRing.rotation.x = Math.PI / 2;
            ironRing.position.set(0, 2.4, 0);
            scene.add(ironRing);

            const gauzeFrame = new THREE.Mesh(
                new THREE.BoxGeometry(2.9, 0.04, 2.9),
                new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.5, roughness: 0.6 })
            );
            gauzeFrame.position.set(0, 2.46, 0);
            scene.add(gauzeFrame);

            const ceramicCenter = new THREE.Mesh(
                new THREE.CylinderGeometry(1.05, 1.05, 0.05, 24),
                new THREE.MeshStandardMaterial({ color: 0xe2e8f0, roughness: 0.9 })
            );
            ceramicCenter.position.set(0, 2.46, 0);
            scene.add(ceramicCenter);

            const midArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.0, 12), darkIronMat);
            midArm.rotation.z = Math.PI / 2;
            midArm.position.set(-1.0, 5.4, 0);
            scene.add(midArm);

            const tubeClamp = new THREE.Mesh(new THREE.TorusGeometry(0.49, 0.05, 10, 24), darkIronMat);
            tubeClamp.rotation.x = Math.PI / 2;
            tubeClamp.position.set(0, 5.4, 0);
            scene.add(tubeClamp);

            const topArm = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.0, 12), darkIronMat);
            topArm.rotation.z = Math.PI / 2;
            topArm.position.set(-1.0, 8.9, 0);
            scene.add(topArm);

            [2.4, 5.4, 8.9].forEach(yPos => {
                const boss = new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.36, 0.36), darkIronMat);
                boss.position.set(-2.0, yPos, 0);
                scene.add(boss);
            });
        }

        function buildAlcoholBurner() {
            const burnerGroup = new THREE.Group();

            const lampGlassMat = new THREE.MeshPhysicalMaterial({
                color: 0xe0f2fe,
                transparent: true,
                opacity: 0.45,
                roughness: 0.1,
                depthWrite: false
            });
            const body = new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 1.05, 28), lampGlassMat);
            body.position.set(0, 0.65, 0);
            burnerGroup.add(body);

            const alcohol = new THREE.Mesh(
                new THREE.CylinderGeometry(0.72, 0.88, 0.65, 24),
                new THREE.MeshStandardMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.5 })
            );
            alcohol.position.set(0, 0.48, 0);
            burnerGroup.add(alcohol);

            const neck = new THREE.Mesh(
                new THREE.CylinderGeometry(0.24, 0.32, 0.3, 20),
                new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.6 })
            );
            neck.position.set(0, 1.28, 0);
            burnerGroup.add(neck);

            const wick = new THREE.Mesh(
                new THREE.CylinderGeometry(0.06, 0.06, 0.32, 12),
                new THREE.MeshStandardMaterial({ color: 0xd6d3d1 })
            );
            wick.position.set(0, 1.48, 0);
            burnerGroup.add(wick);

            scene.add(burnerGroup);

            flameGroup = new THREE.Group();
            flameGroup.position.set(0, 1.62, 0);

            const outerGeo = new THREE.ConeGeometry(0.32, 0.92, 20);
            outerGeo.translate(0, 0.46, 0);
            outerFlameMesh = new THREE.Mesh(outerGeo, new THREE.MeshBasicMaterial({ color: 0xf97316, transparent: true, opacity: 0.82 }));
            flameGroup.add(outerFlameMesh);

            const innerGeo = new THREE.ConeGeometry(0.18, 0.55, 16);
            innerGeo.translate(0, 0.25, 0);
            innerFlameMesh = new THREE.Mesh(innerGeo, new THREE.MeshBasicMaterial({ color: 0xfef08a, transparent: true, opacity: 0.95 }));
            flameGroup.add(innerFlameMesh);

            flameLight = new THREE.PointLight(0xf97316, 1.8, 7);
            flameLight.position.set(0, 0.5, 0);
            flameGroup.add(flameLight);

            flameGroup.visible = false;
            scene.add(flameGroup);
        }

        function buildWaterBathBeaker() {
            const glassMat = new THREE.MeshPhysicalMaterial({
                color: 0xffffff,
                transparent: true,
                opacity: 0.26,
                roughness: 0.08,
                metalness: 0.05,
                side: THREE.DoubleSide,
                depthWrite: false
            });

            const beakerWall = new THREE.Mesh(new THREE.CylinderGeometry(1.32, 1.32, 2.7, 36, 1, true), glassMat);
            beakerWall.position.set(0, 3.85, 0);
            beakerWall.renderOrder = 3;
            scene.add(beakerWall);

            const rim = new THREE.Mesh(new THREE.TorusGeometry(1.32, 0.04, 12, 36), glassMat);
            rim.rotation.x = Math.PI / 2;
            rim.position.set(0, 5.2, 0);
            scene.add(rim);

            const bathWater = new THREE.Mesh(
                new THREE.CylinderGeometry(1.28, 1.28, 2.1, 32),
                new THREE.MeshPhysicalMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.25, roughness: 0.15, depthWrite: false })
            );
            bathWater.position.set(0, 3.57, 0);
            bathWater.renderOrder = 2;
            scene.add(bathWater);

            const bubbleGeo = new THREE.SphereGeometry(0.045, 8, 8);
            const bubbleMat = new THREE.MeshBasicMaterial({ color: 0xe0f2fe, transparent: true, opacity: 0.65 });
            for (let i = 0; i < 22; i++) {
                const b = new THREE.Mesh(bubbleGeo, bubbleMat);
                resetBathBubble(b);
                b.visible = false;
                scene.add(b);
                bathBubbles.push(b);
            }
        }

        function resetBathBubble(bubble) {
            const angle = Math.random() * Math.PI * 2;
            const r = 0.55 + Math.random() * 0.62;
            bubble.position.set(
                Math.cos(angle) * r,
                2.58 + Math.random() * 1.9,
                Math.sin(angle) * r
            );
            bubble.userData.speed = 0.6 + Math.random() * 0.8;
        }

        function buildTestTubeAndSubstance() {
            const tubeGlassMat = new THREE.MeshPhysicalMaterial({
                color: 0xffffff,
                transparent: true,
                opacity: 0.32,
                roughness: 0.05,
                side: THREE.DoubleSide,
                depthWrite: false
            });

            const tubeCyl = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 3.05, 32, 1, true), tubeGlassMat);
            tubeCyl.position.set(0, 4.575, 0);
            tubeCyl.renderOrder = 4;
            scene.add(tubeCyl);

            const tubeBottom = new THREE.Mesh(
                new THREE.SphereGeometry(0.46, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2),
                tubeGlassMat
            );
            tubeBottom.position.set(0, 3.05, 0);
            tubeBottom.renderOrder = 4;
            scene.add(tubeBottom);

            const tubeRim = new THREE.Mesh(new THREE.TorusGeometry(0.46, 0.03, 10, 32), tubeGlassMat);
            tubeRim.rotation.x = Math.PI / 2;
            tubeRim.position.set(0, 6.1, 0);
            scene.add(tubeRim);

            // 1. Liquid column mesh for crystalline materials
            const liqGeo = new THREE.CylinderGeometry(0.43, 0.43, 1.45, 28);
            liqGeo.translate(0, 0.725, 0);
            const liqMat = new THREE.MeshPhysicalMaterial({
                color: currentMat.liquidColor,
                transparent: true,
                opacity: currentMat.liquidOpacity,
                roughness: 0.15
            });
            liquidColumnMesh = new THREE.Mesh(liqGeo, liqMat);
            liquidColumnMesh.position.set(0, 2.82, 0);
            liquidColumnMesh.scale.y = 0.001;
            liquidColumnMesh.renderOrder = 1;
            scene.add(liquidColumnMesh);

            // 2. Crystalline Small Particles Group
            solidChunkGroup = new THREE.Group();
            const chunkGeo = new THREE.DodecahedronGeometry(0.125, 0);
            const chunkMat = new THREE.MeshStandardMaterial({
                color: currentMat.solidColor,
                roughness: 0.35,
                metalness: 0.05,
                transparent: true,
                opacity: currentMat.solidOpacity
            });

            for (let i = 0; i < 42; i++) {
                const mesh = new THREE.Mesh(chunkGeo, chunkMat.clone());
                const layer = Math.floor(i / 7);
                const angle = (i % 7) * ((Math.PI * 2) / 7) + layer * 0.5;
                const radius = (i % 3 === 0) ? 0.08 : 0.25;
                const baseY = 2.88 + layer * 0.21 + (Math.random() * 0.05);

                mesh.position.set(
                    Math.cos(angle) * radius,
                    baseY,
                    Math.sin(angle) * radius
                );
                mesh.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3);
                mesh.userData = {
                    initX: Math.cos(angle) * radius,
                    initY: baseY,
                    initZ: Math.sin(angle) * radius,
                    initScale: 0.85 + Math.random() * 0.35
                };
                mesh.scale.setScalar(mesh.userData.initScale);
                solidChunkGroup.add(mesh);
                solidChunks.push(mesh);
            }
            scene.add(solidChunkGroup);

            // 3. Crystalline Large Chunks Group
            largeChunkGroup = new THREE.Group();
            const largeGeo = new THREE.BoxGeometry(0.38, 0.45, 0.38);
            for (let i = 0; i < 4; i++) {
                const lMesh = new THREE.Mesh(largeGeo, chunkMat.clone());
                const angle = i * (Math.PI / 2);
                const lX = Math.cos(angle) * 0.18;
                const lZ = Math.sin(angle) * 0.18;
                const lY = 3.1 + (i % 2) * 0.48;
                lMesh.position.set(lX, lY, lZ);
                lMesh.rotation.set(i * 0.3, i * 0.5, 0);
                lMesh.userData = { initX: lX, initY: lY, initZ: lZ };
                largeChunkGroup.add(lMesh);
                largeChunks.push(lMesh);
            }
            largeChunkGroup.visible = false;
            scene.add(largeChunkGroup);

            // 4. Amorphous Softening Paste Mesh (Paraffin / Rosin)
            const amorphGeo = new THREE.CylinderGeometry(0.42, 0.41, 1.35, 32, 16);
            amorphGeo.translate(0, 0.675, 0);
            const posAttr = amorphGeo.attributes.position;
            const origPos = new Float32Array(posAttr.count * 3);
            for (let i = 0; i < posAttr.count * 3; i++) {
                origPos[i] = posAttr.array[i];
            }
            amorphGeo.userData.origPos = origPos;

            const amorphMat = new THREE.MeshPhysicalMaterial({
                color: currentMat.solidColor,
                transparent: true,
                opacity: currentMat.solidOpacity,
                roughness: 0.65,
                metalness: 0.02
            });
            amorphousMassMesh = new THREE.Mesh(amorphGeo, amorphMat);
            amorphousMassMesh.position.set(0, 2.83, 0);
            amorphousMassMesh.visible = false;
            amorphousMassMesh.renderOrder = 2;
            scene.add(amorphousMassMesh);
        }

        function buildThermometerAndStirrer() {
            const stemMat = new THREE.MeshPhysicalMaterial({
                color: 0xf8fafc,
                transparent: true,
                opacity: 0.55,
                roughness: 0.1
            });
            const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 5.8, 16), stemMat);
            stem.position.set(0, 6.15, 0);
            stem.renderOrder = 5;
            scene.add(stem);

            const bulb = new THREE.Mesh(
                new THREE.SphereGeometry(0.11, 16, 16),
                new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.2 })
            );
            bulb.position.set(0, 3.22, 0);
            scene.add(bulb);

            const mercGeo = new THREE.CylinderGeometry(0.032, 0.032, 5.2, 12);
            mercGeo.translate(0, 2.6, 0);
            mercuryColumnMesh = new THREE.Mesh(mercGeo, new THREE.MeshBasicMaterial({ color: 0xef4444 }));
            mercuryColumnMesh.position.set(0, 3.25, 0);
            mercuryColumnMesh.scale.y = 0.2;
            scene.add(mercuryColumnMesh);

            bathThermometerGroup = new THREE.Group();

            const bathStem = new THREE.Mesh(new THREE.CylinderGeometry(0.065, 0.065, 5.6, 16), stemMat);
            bathStem.position.set(0.88, 5.8, 0);
            bathStem.renderOrder = 5;
            bathThermometerGroup.add(bathStem);

            const bathBulb = new THREE.Mesh(
                new THREE.SphereGeometry(0.11, 16, 16),
                new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.2 })
            );
            bathBulb.position.set(0.88, 2.95, 0);
            bathThermometerGroup.add(bathBulb);

            const bathMercGeo = new THREE.CylinderGeometry(0.032, 0.032, 5.0, 12);
            bathMercGeo.translate(0, 2.5, 0);
            bathMercuryColumnMesh = new THREE.Mesh(bathMercGeo, new THREE.MeshBasicMaterial({ color: 0xf97316 }));
            bathMercuryColumnMesh.position.set(0.88, 3.0, 0);
            bathMercuryColumnMesh.scale.y = 0.4;
            bathThermometerGroup.add(bathMercuryColumnMesh);

            const topSupportExtend = new THREE.Mesh(
                new THREE.CylinderGeometry(0.045, 0.045, 1.0, 12),
                new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.65, roughness: 0.4 })
            );
            topSupportExtend.rotation.z = Math.PI / 2;
            topSupportExtend.position.set(0.45, 8.55, 0);
            bathThermometerGroup.add(topSupportExtend);

            scene.add(bathThermometerGroup);

            const arrowMat = new THREE.MeshBasicMaterial({
                color: 0xf97316,
                transparent: true,
                opacity: 0.85
            });
            const arrowAngles = [0, Math.PI * 0.5, Math.PI, Math.PI * 1.5];
            const arrowHeights = [3.15, 3.65, 4.15];
            arrowHeights.forEach((h, hIdx) => {
                arrowAngles.forEach((ang, aIdx) => {
                    const arrowGroup = new THREE.Group();
                    const coneGeo = new THREE.ConeGeometry(0.065, 0.16, 10);
                    coneGeo.rotateZ(Math.PI / 2);
                    const cone = new THREE.Mesh(coneGeo, arrowMat.clone());
                    arrowGroup.add(cone);

                    const tailGeo = new THREE.CylinderGeometry(0.025, 0.025, 0.16, 8);
                    tailGeo.rotateZ(Math.PI / 2);
                    tailGeo.translate(0.12, 0, 0);
                    const tail = new THREE.Mesh(tailGeo, arrowGroup.children[0].material);
                    arrowGroup.add(tail);

                    arrowGroup.position.set(0, h, 0);
                    arrowGroup.rotation.y = ang;
                    arrowGroup.userData = {
                        baseRadius: 0.95,
                        targetRadius: 0.50,
                        phase: (hIdx * 0.33 + aIdx * 0.25) % 1,
                        angle: ang,
                        height: h
                    };
                    arrowGroup.visible = false;
                    scene.add(arrowGroup);
                    heatFlowArrows.push(arrowGroup);
                });
            });

            stirrerGroup = new THREE.Group();
            const rodMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.6, roughness: 0.25 });

            const stirRing = new THREE.Mesh(new THREE.TorusGeometry(0.28, 0.025, 10, 24), rodMat);
            stirRing.rotation.x = Math.PI / 2;
            stirRing.position.set(0, 3.35, 0);
            stirrerGroup.add(stirRing);

            const stirShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 3.3, 10), rodMat);
            stirShaft.position.set(-0.28, 5.0, 0);
            stirrerGroup.add(stirShaft);

            scene.add(stirrerGroup);
        }

        function updateCameraPosition() {
            if (!camera) return;
            const x = camTarget.x + camSpherical.radius * Math.sin(camSpherical.phi) * Math.sin(camSpherical.theta);
            const y = camTarget.y + camSpherical.radius * Math.cos(camSpherical.phi);
            const z = camTarget.z + camSpherical.radius * Math.sin(camSpherical.phi) * Math.cos(camSpherical.theta);
            camera.position.set(x, y, z);
            camera.lookAt(camTarget);
        }

        function resetCameraView() {
            camSpherical = { radius: 13.8, theta: 0.45, phi: 1.22 };
            updateCameraPosition();
            updateFloatingLabels();
        }

        function bindViewportControls(domElem) {
            domElem.addEventListener('mousedown', (e) => {
                isDragging = true;
                prevPointer = { x: e.clientX, y: e.clientY };
            });

            window.addEventListener('mousemove', (e) => {
                if (!isDragging) return;
                const dx = e.clientX - prevPointer.x;
                const dy = e.clientY - prevPointer.y;
                prevPointer = { x: e.clientX, y: e.clientY };

                camSpherical.theta -= dx * 0.007;
                camSpherical.phi = Math.max(0.4, Math.min(1.52, camSpherical.phi - dy * 0.007));
                updateCameraPosition();
            });

            window.addEventListener('mouseup', () => {
                isDragging = false;
            });

            domElem.addEventListener('wheel', (e) => {
                e.preventDefault();
                camSpherical.radius = Math.max(7.5, Math.min(20, camSpherical.radius + e.deltaY * 0.008));
                updateCameraPosition();
            }, { passive: false });

            domElem.addEventListener('touchstart', (e) => {
                if (e.touches.length === 1) {
                    isDragging = true;
                    prevPointer = { x: e.touches[0].clientX, y: e.touches[0].clientY };
                }
            }, { passive: true });

            domElem.addEventListener('touchmove', (e) => {
                if (!isDragging || e.touches.length !== 1) return;
                const dx = e.touches[0].clientX - prevPointer.x;
                const dy = e.touches[0].clientY - prevPointer.y;
                prevPointer = { x: e.touches[0].clientX, y: e.touches[0].clientY };

                camSpherical.theta -= dx * 0.007;
                camSpherical.phi = Math.max(0.4, Math.min(1.52, camSpherical.phi - dy * 0.007));
                updateCameraPosition();
            }, { passive: true });

            domElem.addEventListener('touchend', () => {
                isDragging = false;
            });
        }

        function update3DSceneVisuals(elapsedSec) {
            const temp = getTemperatureAtTime(currentMat, simTime);
            const meltFraction = getMeltProgress(currentMat, simTime);

            flameGroup.visible = isHeating;
            if (isHeating) {
                const sX = 1 + Math.sin(elapsedSec * 22) * 0.08;
                const sY = 1 + Math.cos(elapsedSec * 18) * 0.12;
                outerFlameMesh.scale.set(sX, sY, sX);
                innerFlameMesh.scale.set(1 + Math.cos(elapsedSec * 25) * 0.06, 1 + Math.sin(elapsedSec * 20) * 0.08, 1);
                flameLight.intensity = 1.6 + Math.sin(elapsedSec * 19) * 0.35;
            }

            if (isHeating && simTime < currentMat.tTotal) {
                let stirFreq = 5.5;
                let stirAmp = 0.28;
                if (!currentMat.isCrystalline && meltFraction > 0.05 && meltFraction < 0.75) {
                    stirFreq = 3.2;
                    stirAmp = 0.20;
                }
                stirrerGroup.position.y = Math.sin(elapsedSec * stirFreq) * stirAmp;
            } else {
                stirrerGroup.position.y = 0;
            }

            bathBubbles.forEach(b => {
                b.visible = isHeating;
                if (isHeating) {
                    b.position.y += b.userData.speed * 0.016 * simSpeed;
                    if (b.position.y > 4.55) {
                        b.position.y = 2.58;
                    }
                }
            });

            if (currentMat.isCrystalline) {
                if (solidChunkGroup) solidChunkGroup.visible = isFineParticles;
                if (largeChunkGroup) largeChunkGroup.visible = !isFineParticles;
                if (amorphousMassMesh) amorphousMassMesh.visible = false;

                const liqScale = Math.max(0.001, meltFraction * 0.92);
                liquidColumnMesh.scale.y = liqScale;
                liquidColumnMesh.visible = meltFraction > 0.01;

                if (isFineParticles) {
                    solidChunks.forEach((chunk) => {
                        const remain = Math.max(0, 1 - meltFraction * 1.05);
                        chunk.visible = remain > 0.03;
                        chunk.scale.setScalar(chunk.userData.initScale * remain);
                        chunk.position.set(
                            chunk.userData.initX,
                            chunk.userData.initY - meltFraction * 0.35,
                            chunk.userData.initZ
                        );
                    });
                } else {
                    largeChunks.forEach((lChunk) => {
                        const remain = Math.max(0, 1 - meltFraction * 1.05);
                        lChunk.visible = remain > 0.03;
                        lChunk.scale.setScalar(Math.max(0.2, remain));
                        lChunk.position.y = lChunk.userData.initY - meltFraction * 0.3;
                    });
                }
            } else {
                if (solidChunkGroup) solidChunkGroup.visible = false;
                if (largeChunkGroup) largeChunkGroup.visible = false;
                if (liquidColumnMesh) liquidColumnMesh.visible = false;
                if (amorphousMassMesh) amorphousMassMesh.visible = true;

                const cSolid = new THREE.Color(currentMat.solidColor);
                const cLiquid = new THREE.Color(currentMat.liquidColor);
                amorphousMassMesh.material.color.lerpColors(cSolid, cLiquid, meltFraction);
                amorphousMassMesh.material.roughness = 0.72 - meltFraction * 0.58;
                amorphousMassMesh.material.opacity = currentMat.solidOpacity * (1 - meltFraction) + currentMat.liquidOpacity * meltFraction;

                const geo = amorphousMassMesh.geometry;
                const pos = geo.attributes.position;
                const orig = geo.userData.origPos;
                const lumpiness = Math.max(0, 1 - meltFraction * 1.15);
                const viscosityWave = Math.sin(meltFraction * Math.PI) * 0.065;

                for (let i = 0; i < pos.count; i++) {
                    const ox = orig[i * 3];
                    const oy = orig[i * 3 + 1];
                    const oz = orig[i * 3 + 2];

                    const heightRatio = oy / 1.35;
                    const angle = Math.atan2(oz, ox);

                    const radialFill = 0.78 + 0.22 * Math.min(1, meltFraction * 1.4);
                    const surfaceBump = lumpiness * 0.055 * Math.sin(angle * 3 + oy * 6);

                    let yOffset = 0;
                    if (heightRatio > 0.7) {
                        const wave = isHeating ? Math.sin(elapsedSec * 3.5 + angle * 2) * viscosityWave : 0;
                        const slumpCurve = lumpiness * 0.12 * Math.cos(Math.sqrt(ox * ox + oz * oz) * 3.5);
                        yOffset = wave + slumpCurve;
                    }

                    pos.array[i * 3] = ox * radialFill + Math.cos(angle) * surfaceBump;
                    pos.array[i * 3 + 1] = oy * (0.98 - meltFraction * 0.12) + yOffset;
                    pos.array[i * 3 + 2] = oz * radialFill + Math.sin(angle) * surfaceBump;
                }
                pos.needsUpdate = true;
                geo.computeVertexNormals();
            }

            const normTemp = (temp - currentMat.yMin) / (currentMat.yMax - currentMat.yMin);
            mercuryColumnMesh.scale.y = Math.max(0.08, Math.min(0.96, normTemp));

            if (bathThermometerGroup) {
                bathThermometerGroup.visible = hasBathThermometer;
            }
            const bathTemp = getBathTemperatureAtTime(currentMat, simTime);
            const normBathTemp = (bathTemp - currentMat.yMin) / (currentMat.yMax - currentMat.yMin);
            if (bathMercuryColumnMesh && hasBathThermometer) {
                bathMercuryColumnMesh.scale.y = Math.max(0.08, Math.min(0.98, normBathTemp));
            }

            const deltaT = bathTemp - temp;
            heatFlowArrows.forEach(arrow => {
                const showArrow = isHeating && hasBathThermometer && deltaT > 1;
                arrow.visible = showArrow;
                if (showArrow) {
                    const cycle = (elapsedSec * 0.9 + arrow.userData.phase) % 1;
                    const r = arrow.userData.baseRadius - cycle * (arrow.userData.baseRadius - arrow.userData.targetRadius);
                    const ang = arrow.userData.angle;
                    arrow.position.set(Math.cos(ang) * r, arrow.userData.height, -Math.sin(ang) * r);
                    const alpha = Math.sin(cycle * Math.PI) * 0.85;
                    arrow.children.forEach(c => { c.material.opacity = alpha; });
                }
            });

            updateFloatingLabels();
        }

        function updateFloatingLabels() {
            const container = document.getElementById('three-canvas-container');
            const width = container.clientWidth;
            const height = container.clientHeight;

            Object.keys(labelAnchors).forEach(id => {
                const el = document.getElementById(id);
                if (!el) return;
                if (!showLabels || (id === 'lbl-bath-thermometer' && !hasBathThermometer)) {
                    el.style.opacity = '0';
                    return;
                }
                const worldPos = labelAnchors[id].clone();
                worldPos.project(camera);

                const x = (worldPos.x * 0.5 + 0.5) * width;
                const y = (-(worldPos.y * 0.5) + 0.5) * height;

                el.style.opacity = '1';
                el.style.transform = `translate(${Math.round(x + 14)}px, ${Math.round(y - 10)}px)`;
            });
        }

        const microCanvas = document.getElementById('micro-canvas');
        const microCtx = microCanvas.getContext('2d');

        function drawMicroscopicView(elapsedSec) {
            const w = microCanvas.width;
            const h = microCanvas.height;
            microCtx.clearRect(0, 0, w, h);

            const melt = getMeltProgress(currentMat, simTime);
            const temp = getTemperatureAtTime(currentMat, simTime);
            const normHeat = (temp - currentMat.yMin) / (currentMat.yMax - currentMat.yMin);

            const cols = 6;
            const rows = 3;
            const spacingX = 22;
            const spacingY = 22;
            const startX = 25;
            const startY = 22;

            for (let r = 0; r < rows; r++) {
                for (let c = 0; c < cols; c++) {
                    const idx = r * cols + c;
                    let gx = startX + c * spacingX;
                    let gy = startY + r * spacingY;

                    if (currentMat.isCrystalline) {
                        const isLiquidParticle = (idx / (rows * cols)) < melt;
                        const jitterAmp = isLiquidParticle ? (4.5 + normHeat * 3) : (0.9 + normHeat * 1.6);
                        const speed = isLiquidParticle ? 5.5 : 14.0;

                        const dx = Math.sin(elapsedSec * speed + idx * 1.7) * jitterAmp;
                        const dy = Math.cos(elapsedSec * (speed * 0.9) + idx * 2.3) * jitterAmp;

                        const px = gx + dx;
                        const py = gy + dy;

                        if (!isLiquidParticle) {
                            microCtx.strokeStyle = 'rgba(56, 189, 248, 0.25)';
                            microCtx.lineWidth = 1;
                            if (c < cols - 1) {
                                microCtx.beginPath();
                                microCtx.moveTo(px, py);
                                microCtx.lineTo(gx + spacingX, gy);
                                microCtx.stroke();
                            }
                            if (r < rows - 1) {
                                microCtx.beginPath();
                                microCtx.moveTo(px, py);
                                microCtx.lineTo(gx, gy + spacingY);
                                microCtx.stroke();
                            }
                        }

                        microCtx.beginPath();
                        microCtx.arc(px, py, 5.2, 0, Math.PI * 2);
                        microCtx.fillStyle = isLiquidParticle ? '#38bdf8' : '#a5f3fc';
                        microCtx.fill();
                    } else {
                        gx += Math.sin(idx * 2.7) * 5.5;
                        gy += Math.cos(idx * 3.1) * 5.5;

                        const uniformSoftening = 1.0 + melt * 5.2 + normHeat * 1.5;
                        const flowShift = Math.sin(elapsedSec * 1.8 + r * 0.9) * (melt * 6.5);
                        const dx = Math.sin(elapsedSec * (9 - melt * 4.5) + idx * 1.9) * uniformSoftening + flowShift;
                        const dy = Math.cos(elapsedSec * (8 - melt * 4.0) + idx * 2.4) * uniformSoftening;

                        const px = gx + dx;
                        const py = gy + dy;

                        if (c < cols - 1 && melt < 0.85) {
                            microCtx.strokeStyle = `rgba(251, 191, 36, ${(1 - melt) * 0.35})`;
                            microCtx.lineWidth = 1.5 * (1 - melt * 0.6);
                            microCtx.beginPath();
                            microCtx.moveTo(px, py);
                            microCtx.lineTo(gx + spacingX + Math.sin((idx + 1) * 2.7) * 5.5, gy);
                            microCtx.stroke();
                        }

                        microCtx.beginPath();
                        microCtx.arc(px, py, 5.2, 0, Math.PI * 2);
                        microCtx.fillStyle = melt < 0.3 ? '#fde68a' : (melt < 0.75 ? '#fbbf24' : '#f59e0b');
                        microCtx.fill();
                    }
                }
            }
        }

        const graphCanvas = document.getElementById('graph-canvas');
        const gCtx = graphCanvas.getContext('2d');

        function drawTemperatureGraph() {
            const rect = graphCanvas.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            if (graphCanvas.width !== Math.round(rect.width * dpr) || graphCanvas.height !== Math.round(rect.height * dpr)) {
                graphCanvas.width = Math.round(rect.width * dpr);
                graphCanvas.height = Math.round(rect.height * dpr);
            }

            gCtx.save();
            gCtx.scale(dpr, dpr);

            const W = rect.width;
            const H = rect.height;
            gCtx.clearRect(0, 0, W, H);

            const padL = 38, padR = 18, padT = 18, padB = 26;
            const plotW = W - padL - padR;
            const plotH = H - padT - padB;

            const xToPx = (t) => padL + (t / currentMat.tTotal) * plotW;
            const yToPx = (temp) => padT + plotH - ((temp - currentMat.yMin) / (currentMat.yMax - currentMat.yMin)) * plotH;

            gCtx.font = '10px Inter, sans-serif';
            gCtx.textAlign = 'right';
            gCtx.textBaseline = 'middle';

            for (let temp = currentMat.yMin; temp <= currentMat.yMax; temp += currentMat.yStep) {
                const y = yToPx(temp);
                gCtx.strokeStyle = 'rgba(51, 65, 85, 0.5)';
                gCtx.lineWidth = 1;
                gCtx.beginPath();
                gCtx.moveTo(padL, y);
                gCtx.lineTo(W - padR, y);
                gCtx.stroke();

                gCtx.fillStyle = '#94a3b8';
                gCtx.fillText(`${temp}°C`, padL - 5, y);
            }

            gCtx.textAlign = 'center';
            gCtx.textBaseline = 'top';
            for (let t = 0; t <= currentMat.tTotal; t += 2) {
                const x = xToPx(t);
                gCtx.strokeStyle = 'rgba(51, 65, 85, 0.4)';
                gCtx.beginPath();
                gCtx.moveTo(x, padT);
                gCtx.lineTo(x, H - padB);
                gCtx.stroke();

                gCtx.fillStyle = '#94a3b8';
                gCtx.fillText(`${t}`, x, H - padB + 6);
            }

            gCtx.fillStyle = '#64748b';
            gCtx.fillText('t/min', W - padR - 4, H - padB + 6);

            // Only show Crystalline Melting Point Line AFTER experiment completes (simTime >= tTotal)
            if (currentMat.isCrystalline && simTime >= currentMat.tTotal) {
                const mpY = yToPx(currentMat.meltingPoint);
                gCtx.save();
                gCtx.setLineDash([4, 4]);
                gCtx.strokeStyle = 'rgba(245, 158, 11, 0.75)';
                gCtx.lineWidth = 1.4;
                gCtx.beginPath();
                gCtx.moveTo(padL, mpY);
                gCtx.lineTo(W - padR, mpY);
                gCtx.stroke();
                gCtx.restore();

                gCtx.fillStyle = '#fbbf24';
                gCtx.textAlign = 'left';
                gCtx.font = 'bold 10px Inter, sans-serif';
                gCtx.fillText(`熔点 ${currentMat.meltingPoint}°C`, padL + 6, mpY - 8);
            }

            const showBathCurve = hasBathThermometer && document.getElementById('chk-show-bath-curve').checked;
            if (showBathCurve && simTime > 0.05) {
                gCtx.fillStyle = 'rgba(249, 115, 22, 0.11)';
                gCtx.beginPath();
                for (let t = 0; t <= simTime; t += 0.2) {
                    const x = xToPx(t);
                    const y = yToPx(getBathTemperatureAtTime(currentMat, t));
                    if (t === 0) gCtx.moveTo(x, y);
                    else gCtx.lineTo(x, y);
                }
                gCtx.lineTo(xToPx(simTime), yToPx(getBathTemperatureAtTime(currentMat, simTime)));
                gCtx.lineTo(xToPx(simTime), yToPx(getTemperatureAtTime(currentMat, simTime)));
                for (let t = simTime; t >= 0; t -= 0.2) {
                    const x = xToPx(t);
                    const y = yToPx(getTemperatureAtTime(currentMat, t));
                    gCtx.lineTo(x, y);
                }
                gCtx.closePath();
                gCtx.fill();

                gCtx.save();
                gCtx.setLineDash([5, 3]);
                gCtx.strokeStyle = '#f97316';
                gCtx.lineWidth = 2.2;
                gCtx.beginPath();
                for (let t = 0; t <= simTime; t += 0.1) {
                    const x = xToPx(t);
                    const y = yToPx(getBathTemperatureAtTime(currentMat, t));
                    if (t === 0) gCtx.moveTo(x, y);
                    else gCtx.lineTo(x, y);
                }
                const curBathX = xToPx(simTime);
                const curBathY = yToPx(getBathTemperatureAtTime(currentMat, simTime));
                gCtx.lineTo(curBathX, curBathY);
                gCtx.stroke();
                gCtx.restore();

                gCtx.fillStyle = '#f97316';
                gCtx.beginPath();
                gCtx.arc(curBathX, curBathY, 3.8, 0, Math.PI * 2);
                gCtx.fill();

                gCtx.fillStyle = '#fdba74';
                gCtx.font = 'bold 10px Inter, sans-serif';
                gCtx.textAlign = 'left';
                gCtx.fillText(`水浴 T₂`, Math.min(W - padR - 42, curBathX + 6), curBathY - 6);
            }

            if (simTime > 0.001) {
                gCtx.strokeStyle = currentMat.isCrystalline ? '#22d3ee' : '#f59e0b';
                gCtx.lineWidth = 2.8;
                gCtx.beginPath();
                const step = 0.1;
                for (let t = 0; t <= simTime; t += step) {
                    const x = xToPx(t);
                    const y = yToPx(getTemperatureAtTime(currentMat, t));
                    if (t === 0) gCtx.moveTo(x, y);
                    else gCtx.lineTo(x, y);
                }
                const curX = xToPx(simTime);
                const curY = yToPx(getTemperatureAtTime(currentMat, simTime));
                gCtx.lineTo(curX, curY);
                gCtx.stroke();

                const maxWholeMin = Math.floor(simTime);
                for (let m = 0; m <= maxWholeMin; m++) {
                    const px = xToPx(m);
                    const py = yToPx(getTemperatureAtTime(currentMat, m));
                    gCtx.fillStyle = '#0f172a';
                    gCtx.strokeStyle = currentMat.isCrystalline ? '#38bdf8' : '#fbbf24';
                    gCtx.lineWidth = 2;
                    gCtx.beginPath();
                    gCtx.arc(px, py, 3.2, 0, Math.PI * 2);
                    gCtx.fill();
                    gCtx.stroke();
                }

                if (currentMat.isCrystalline && simTime >= currentMat.tTotal) {
                    const pts = [
                        { label: 'A', t: 0 },
                        { label: 'B(开始熔化)', t: currentMat.tMeltStart },
                        { label: 'C(完全熔化)', t: currentMat.tMeltEnd },
                        { label: 'D', t: currentMat.tTotal }
                    ];
                    gCtx.font = 'bold 10px Inter, sans-serif';
                    pts.forEach(pt => {
                        const px = xToPx(pt.t);
                        const py = yToPx(getTemperatureAtTime(currentMat, pt.t));
                        gCtx.fillStyle = '#f8fafc';
                        gCtx.textAlign = 'center';
                        gCtx.fillText(pt.label, px, py - 11);
                    });
                }

                gCtx.fillStyle = '#ffffff';
                gCtx.beginPath();
                gCtx.arc(curX, curY, 4.5, 0, Math.PI * 2);
                gCtx.fill();
            }

            gCtx.restore();
        }

        function buildDataTableStructure() {
            const rowTime = document.getElementById('table-row-time');
            const rowTemp = document.getElementById('table-row-temp');
            const rowBathTemp = document.getElementById('table-row-bath-temp');
            const rowState = document.getElementById('table-row-state');

            rowTime.innerHTML = '<th class="py-1.5 px-2 text-left font-medium sticky left-0 bg-slate-900 border-r border-slate-800">时间 t/min</th>';
            rowTemp.innerHTML = '<td class="py-1.5 px-2 text-left font-sans font-medium text-cyan-300 sticky left-0 bg-slate-950 border-r border-slate-800">物质 T₁/°C</td>';
            rowBathTemp.innerHTML = '<td class="py-1.5 px-2 text-left font-sans font-medium text-orange-300 sticky left-0 bg-slate-950 border-r border-slate-800">水浴 T₂/°C</td>';
            rowState.innerHTML = '<td class="py-1.5 px-2 text-left font-medium text-slate-400 sticky left-0 bg-slate-950 border-r border-slate-800">状态</td>';

            for (let m = 0; m <= 14; m += 2) {
                rowTime.innerHTML += `<th class="py-1.5 px-2 font-mono">${m}</th>`;
                rowTemp.innerHTML += `<td id="cell-temp-${m}" class="py-1.5 px-2">--</td>`;
                rowBathTemp.innerHTML += `<td id="cell-bath-temp-${m}" class="py-1.5 px-2">--</td>`;
                rowState.innerHTML += `<td id="cell-state-${m}" class="py-1.5 px-1.5 text-slate-500">--</td>`;
            }
        }

        function updateUIAndReadouts() {
            const temp = getTemperatureAtTime(currentMat, simTime);
            const bathTemp = getBathTemperatureAtTime(currentMat, simTime);
            const deltaT = bathTemp - temp;
            const phase = getPhaseDescription(currentMat, simTime);
            const melt = getMeltProgress(currentMat, simTime);

            document.getElementById('hud-temp').textContent = temp.toFixed(1);
            document.getElementById('hud-bath-temp').textContent = bathTemp.toFixed(1);
            document.getElementById('hud-delta-temp').textContent = `+${deltaT.toFixed(1)}°C`;
            document.getElementById('hud-time').textContent = simTime.toFixed(1);
            document.getElementById('hud-state').textContent = phase.full;
            document.getElementById('hud-state-dot').className = `w-2 h-2 rounded-full animate-pulse ${phase.color}`;

            const bathCard = document.getElementById('hud-bath-card');
            const proofCard = document.getElementById('hud-heat-proof');
            const proofText = document.getElementById('hud-heat-transfer-text');
            const rowBathTemp = document.getElementById('table-row-bath-temp');

            if (hasBathThermometer) {
                bathCard.classList.remove('hidden');
                proofCard.classList.remove('hidden');
                if (rowBathTemp) rowBathTemp.classList.remove('hidden');

                if (currentMat.isCrystalline && phase.stage === 'bc') {
                    proofCard.className = 'glass-panel px-3 py-2 rounded-xl border border-amber-400 shadow-lg glow-amber';
                    proofText.innerHTML = `<span class="text-amber-400 animate-ping">●</span><span class="text-amber-300">T₂ &gt; T₁ (温差 ${deltaT.toFixed(1)}°C) · 铁证：仍在吸热！</span>`;
                } else {
                    proofCard.className = 'glass-panel px-3 py-2 rounded-xl border border-emerald-500/40 shadow-lg';
                    proofText.innerHTML = `<span class="text-orange-400">🔥</span><span>T₂ &gt; T₁ · 热量由水浴传向试管</span>`;
                }
            } else {
                bathCard.classList.add('hidden');
                proofCard.classList.add('hidden');
                if (rowBathTemp) rowBathTemp.classList.add('hidden');
            }

            const viscCard = document.getElementById('hud-viscosity-card');
            if (!currentMat.isCrystalline) {
                viscCard.classList.remove('hidden');
                const viscBar = document.getElementById('hud-viscosity-bar');
                const viscLabel = document.getElementById('hud-viscosity-label');
                const pct = Math.round(8 + melt * 92);
                viscBar.style.width = `${pct}%`;
                if (melt <= 0.02) viscLabel.textContent = '坚硬固体 (不流动)';
                else if (melt < 0.35) viscLabel.textContent = '开始变软 (可塑形)';
                else if (melt < 0.7) viscLabel.textContent = '粘稠膏状 (缓慢蠕动)';
                else if (melt < 0.98) viscLabel.textContent = '逐渐变稀 (半流质)';
                else viscLabel.textContent = '完全液态 (自由流动)';
            } else {
                viscCard.classList.add('hidden');
            }

            document.getElementById('time-slider').value = simTime;
            document.getElementById('slider-val').textContent = `${simTime.toFixed(1)}m`;

            const microTag = document.getElementById('micro-tag');
            const microDesc = document.getElementById('micro-desc');
            if (currentMat.isCrystalline) {
                if (phase.stage === 'ab') {
                    microTag.textContent = '规则晶格';
                    microDesc.textContent = '分子在规则晶格平衡位置附近振动，随温度升高热运动加剧。';
                } else if (phase.stage === 'bc') {
                    microTag.textContent = '晶格瓦解 (固液共存)';
                    microDesc.textContent = '吸收热量用于破坏晶格势能，分子平均动能不变，故温度保持恒定。';
                } else {
                    microTag.textContent = '自由流动';
                    microDesc.textContent = '晶格完全瓦解为液态，分子可自由移动，吸热后温度继续升高。';
                }
            } else {
                if (melt <= 0.02) {
                    microTag.textContent = '无规则硬态';
                    microDesc.textContent = '非晶体无规则晶格，分子间距较小，束缚较强，整体表现为坚硬固体。';
                } else if (melt < 0.98) {
                    microTag.textContent = '整体逐渐松弛 (无固液共存)';
                    microDesc.textContent = '无固液分界！所有分子同步吸热软化，表现为由硬变软、变稠、变稀，温度持续上升。';
                } else {
                    microTag.textContent = '无规则液态';
                    microDesc.textContent = '分子彻底摆脱固定束缚，流动性显著增强，完全转化为液态。';
                }
            }

            ['ab', 'bc', 'cd'].forEach(st => {
                const el = document.getElementById(`stage-${st}`);
                if (phase.stage === st) {
                    el.className = 'p-2 rounded-lg bg-slate-800/95 border border-cyan-500/60 shadow transition';
                } else {
                    el.className = 'p-2 rounded-lg bg-slate-900/90 border border-slate-800 opacity-65 transition';
                }
            });

            for (let m = 0; m <= 14; m += 2) {
                const tCell = document.getElementById(`cell-temp-${m}`);
                const bCell = document.getElementById(`cell-bath-temp-${m}`);
                const sCell = document.getElementById(`cell-state-${m}`);
                if (simTime >= m) {
                    const mTemp = getTemperatureAtTime(currentMat, m);
                    const mBathTemp = getBathTemperatureAtTime(currentMat, m);
                    const mPhase = getPhaseDescription(currentMat, m);
                    tCell.textContent = mTemp.toFixed(1);
                    tCell.className = (currentMat.isCrystalline && mPhase.stage === 'bc')
                        ? 'py-1.5 px-2 font-bold text-amber-400 bg-amber-500/10'
                        : 'py-1.5 px-2 text-cyan-300';
                    if (bCell) {
                        bCell.textContent = mBathTemp.toFixed(1);
                        bCell.className = (currentMat.isCrystalline && mPhase.stage === 'bc')
                            ? 'py-1.5 px-2 font-bold text-orange-400 bg-orange-500/10'
                            : 'py-1.5 px-2 text-orange-300';
                    }
                    sCell.textContent = mPhase.short;
                    sCell.className = 'py-1.5 px-1.5 text-slate-200 font-medium';
                } else {
                    tCell.textContent = '--';
                    tCell.className = 'py-1.5 px-2 text-slate-600';
                    if (bCell) {
                        bCell.textContent = '--';
                        bCell.className = 'py-1.5 px-2 text-slate-600';
                    }
                    sCell.textContent = '--';
                    sCell.className = 'py-1.5 px-1.5 text-slate-600';
                }
            }

            const expBox = document.getElementById('live-explanation');
            const footerTips = document.getElementById('analysis-footer-tips');
            const analysisHeading = document.getElementById('analysis-heading');

            if (currentMat.isCrystalline) {
                if (analysisHeading) analysisHeading.textContent = '核心探究：为什么晶体实验需要小颗粒？';
                if (footerTips) footerTips.style.display = 'grid';
                let sizeAdvice = isFineParticles
                    ? `<span class="text-cyan-400 font-bold">【当前状态：细碎小颗粒】</span> 细碎颗粒与试管内壁及温度计泡充分接触，受热均匀，测得的温度变化规律精准可靠。`
                    : `<span class="text-orange-400 font-bold">【当前状态：大块状固体】</span> <strong class="text-white">对比观察：</strong>大块固体内部导热慢、受热不均，温度计示数易滞后或波动，这正是实验要求必须将晶体砸碎成小颗粒的原因。`;

                if (expBox) {
                    expBox.innerHTML = `
                        <div>${sizeAdvice}</div>
                        <div class="text-slate-400 pt-1 border-t border-slate-800/80">${currentMat.desc}</div>
                    `;
                }
            } else {
                if (analysisHeading) analysisHeading.textContent = '非晶体软化规律：为什么没有颗粒区别？';
                if (footerTips) footerTips.style.display = 'none';
                if (expBox) {
                    expBox.innerHTML = `
                        <div><span class="text-amber-400 font-bold">【非晶体特性】</span> 石蜡和松香属于非晶体，没有固定的晶格结构，因此<strong class="text-white">不存在大颗粒与小颗粒的区别</strong>。在水浴加热过程中，它们受热后整体同步发生形变，慢慢变软、变稠并逐渐熔化。</div>
                        <div class="text-slate-400 pt-1 border-t border-slate-800/80">${currentMat.desc}</div>
                    `;
                }
            }
        }

        function selectMaterial(matKey) {
            currentMat = MATERIALS[matKey];
            simTime = 0;
            isHeating = false;
            updateHeatingButtonUI();

            document.querySelectorAll('.mat-btn').forEach(btn => {
                btn.className = 'mat-btn px-3 py-1.5 rounded-lg text-xs font-semibold transition-all text-slate-300 hover:text-white hover:bg-slate-800';
            });
            const activeMatBtn = document.getElementById(`mat-${matKey}`);
            if (activeMatBtn) {
                activeMatBtn.className = 'mat-btn px-3 py-1.5 rounded-lg text-xs font-semibold transition-all bg-cyan-600 text-white shadow';
            }

            const particleBtn = document.getElementById('btn-particle-size');
            if (particleBtn) {
                if (currentMat.isCrystalline) {
                    particleBtn.style.display = 'flex';
                } else {
                    particleBtn.style.display = 'none';
                    isFineParticles = true;
                }
            }

            if (liquidColumnMesh && liquidColumnMesh.material) {
                liquidColumnMesh.material.color.setHex(currentMat.liquidColor);
                liquidColumnMesh.material.opacity = currentMat.liquidOpacity;
            }

            if (amorphousMassMesh && amorphousMassMesh.material) {
                amorphousMassMesh.material.color.setHex(currentMat.solidColor);
                amorphousMassMesh.material.opacity = currentMat.solidOpacity;
            }

            solidChunks.forEach(c => {
                c.material.color.setHex(currentMat.solidColor);
                c.material.opacity = currentMat.solidOpacity;
            });
            largeChunks.forEach(c => {
                c.material.color.setHex(currentMat.solidColor);
                c.material.opacity = currentMat.solidOpacity;
            });

            const graphSub = document.getElementById('graph-subtitle');
            const matTypePill = document.getElementById('mat-type-pill');
            if (currentMat.isCrystalline) {
                if (graphSub) {
                    graphSub.textContent = `${currentMat.name} · 探究熔化规律`;
                    graphSub.className = 'text-xs px-2 py-0.5 rounded bg-cyan-500/10 text-cyan-300 border border-cyan-500/30 font-medium';
                }
                if (matTypePill) {
                    matTypePill.textContent = '晶体特征 (有固液共存态)';
                    matTypePill.className = 'text-xs px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-300 border border-emerald-500/30 font-semibold';
                }
                const stageAB = document.getElementById('stage-ab');
                const stageBC = document.getElementById('stage-bc');
                const stageCD = document.getElementById('stage-cd');
                if (stageAB) stageAB.innerHTML = `<div class="font-bold text-cyan-400">① AB段 (熔化前)</div><div class="text-slate-400 mt-0.5">固态 · 吸热升温</div>`;
                if (stageBC) stageBC.innerHTML = `<div class="font-bold text-amber-400">② BC段 (熔化中)</div><div class="text-slate-400 mt-0.5">固液共存 · 吸热温度不变</div>`;
                if (stageCD) stageCD.innerHTML = `<div class="font-bold text-emerald-400">③ CD段 (熔化后)</div><div class="text-slate-400 mt-0.5">液态 · 吸热升温</div>`;
            } else {
                if (graphSub) {
                    graphSub.textContent = `${currentMat.name} · 无固液共存态`;
                    graphSub.className = 'text-xs px-2 py-0.5 rounded bg-amber-500/10 text-amber-300 border border-amber-500/30 font-medium';
                }
                if (matTypePill) {
                    matTypePill.textContent = '非晶体特征 (无固液共存·持续变软)';
                    matTypePill.className = 'text-xs px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-300 border border-amber-500/30 font-semibold';
                }
                const stageAB = document.getElementById('stage-ab');
                const stageBC = document.getElementById('stage-bc');
                const stageCD = document.getElementById('stage-cd');
                if (stageAB) stageAB.innerHTML = `<div class="font-bold text-cyan-400">① 初始硬固态</div><div class="text-slate-400 mt-0.5">质地坚硬 · 吸热升温</div>`;
                if (stageBC) stageBC.innerHTML = `<div class="font-bold text-amber-400">② 慢慢变软→变稠→变稀</div><div class="text-slate-400 mt-0.5">无固液共存 · 温度持续上升</div>`;
                if (stageCD) stageCD.innerHTML = `<div class="font-bold text-emerald-400">③ 完全液态</div><div class="text-slate-400 mt-0.5">自由流动 · 吸热升温</div>`;
            }

            buildDataTableStructure();
            updateUIAndReadouts();
            drawTemperatureGraph();
        }

        function toggleParticleSize() {
            if (!currentMat.isCrystalline) return;
            isFineParticles = !isFineParticles;
            const btnText = document.getElementById('particle-size-text');
            const btn = document.getElementById('btn-particle-size');
            if (isFineParticles) {
                if (btnText) btnText.textContent = '颗粒状态: 细碎小颗粒';
                if (btn) btn.className = 'px-2.5 py-1.5 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 text-xs font-medium flex items-center gap-1.5 transition hover:bg-cyan-500/30';
            } else {
                if (btnText) btnText.textContent = '颗粒状态: 大块状固体 (对比)';
                if (btn) btn.className = 'px-2.5 py-1.5 rounded-lg bg-orange-500/20 text-orange-300 border border-orange-500/40 text-xs font-medium flex items-center gap-1.5 transition hover:bg-orange-500/30';
            }
            updateUIAndReadouts();
            drawTemperatureGraph();
        }

        function toggleHeating() {
            if (simTime >= currentMat.tTotal) {
                simTime = 0;
            }
            isHeating = !isHeating;
            updateHeatingButtonUI();
        }

        function updateHeatingButtonUI() {
            const btn = document.getElementById('btn-toggle-heat');
            const text = document.getElementById('heat-btn-text');
            const icon = document.getElementById('heat-icon');

            if (!btn) return;
            if (isHeating) {
                btn.className = 'px-4 py-2 rounded-xl font-bold text-xs sm:text-sm bg-gradient-to-r from-rose-600 to-red-600 hover:from-rose-500 hover:to-red-500 text-white shadow-lg shadow-rose-600/25 flex items-center gap-2 transition active:scale-95';
                if (icon) icon.textContent = '⏸️';
                if (text) text.textContent = '暂停加热与记录';
            } else {
                btn.className = 'px-4 py-2 rounded-xl font-bold text-xs sm:text-sm bg-gradient-to-r from-amber-500 to-orange-600 hover:from-amber-400 hover:to-orange-500 text-white shadow-lg shadow-orange-600/25 flex items-center gap-2 transition active:scale-95';
                if (icon) icon.textContent = '🔥';
                if (text) text.textContent = simTime > 0 && simTime < currentMat.tTotal ? '继续加热并记录' : '点燃酒精灯并开始记录';
            }
        }

        function resetExperiment() {
            isHeating = false;
            simTime = 0;
            updateHeatingButtonUI();
            updateUIAndReadouts();
            drawTemperatureGraph();
        }

        function onSliderScrub(val) {
            simTime = parseFloat(val);
            updateUIAndReadouts();
            drawTemperatureGraph();
        }

        function setSimSpeed(spd) {
            simSpeed = spd;
            document.querySelectorAll('.spd-btn').forEach(b => {
                b.className = 'spd-btn px-2 py-1 rounded-lg text-slate-400 hover:text-white';
            });
            const spdBtn = document.getElementById(`spd-${spd}`);
            if (spdBtn) spdBtn.className = 'spd-btn px-2 py-1 rounded-lg bg-cyan-600 text-white font-semibold';
        }

        function toggleBathThermometer(forceState) {
            if (typeof forceState === 'boolean') {
                hasBathThermometer = forceState;
            } else {
                hasBathThermometer = !hasBathThermometer;
            }

            const btn = document.getElementById('btn-bath-thermo');
            const chkIcon = document.getElementById('bath-thermo-check');
            if (hasBathThermometer) {
                if (btn) btn.className = 'px-2.5 py-1.5 rounded-lg bg-orange-500/20 text-orange-300 border border-orange-500/40 text-xs font-medium flex items-center gap-1.5 transition hover:bg-orange-500/30';
                if (chkIcon) {
                    chkIcon.className = 'w-3.5 h-3.5 rounded bg-orange-500 text-slate-950 flex items-center justify-center text-[10px] font-bold';
                    chkIcon.textContent = '✓';
                }
            } else {
                if (btn) btn.className = 'px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-400 border border-slate-700 text-xs font-medium flex items-center gap-1.5 transition hover:bg-slate-700 hover:text-slate-200';
                if (chkIcon) {
                    chkIcon.className = 'w-3.5 h-3.5 rounded bg-slate-700 text-transparent flex items-center justify-center text-[10px] font-bold border border-slate-600';
                    chkIcon.textContent = '';
                }
            }

            const graphChk = document.getElementById('chk-show-bath-curve');
            if (graphChk) graphChk.checked = hasBathThermometer;
            const graphTitle = document.getElementById('graph-main-title');
            if (graphTitle) {
                graphTitle.textContent = hasBathThermometer ? '双温度计对比 (T-t) 变化图像' : '温度-时间 (T-t) 变化图像';
            }

            const beakerLbl = document.getElementById('lbl-beaker');
            if (beakerLbl) {
                beakerLbl.innerHTML = hasBathThermometer
                    ? '💧 烧杯水浴 (T₂ &gt; T₁ 持续传热)'
                    : '💧 烧杯水浴 (使试管受热均匀)';
            }

            updateFloatingLabels();
            updateUIAndReadouts();
            drawTemperatureGraph();
        }

        function toggleLabels() {
            showLabels = !showLabels;
            const btn = document.getElementById('btn-labels');
            if (showLabels) {
                if (btn) btn.className = 'px-2.5 py-1.5 rounded-lg bg-cyan-500/20 text-cyan-300 border border-cyan-500/40 text-xs flex items-center gap-1 transition';
            } else {
                if (btn) btn.className = 'px-2.5 py-1.5 rounded-lg bg-slate-800 text-slate-400 border border-slate-700 text-xs flex items-center gap-1 transition';
            }
            updateFloatingLabels();
        }

        function toggleModal(show) {
            const modal = document.getElementById('exam-modal');
            if (!modal) return;
            if (show) {
                modal.classList.remove('hidden');
                modal.classList.add('flex');
            } else {
                modal.classList.add('hidden');
                modal.classList.remove('flex');
            }
        }

        function animate(now) {
            requestAnimationFrame(animate);

            const dt = (now - lastFrameTime) / 1000;
            lastFrameTime = now;
            const elapsedSec = now / 1000;

            if (isHeating) {
                simTime += dt * 0.65 * simSpeed;
                if (simTime >= currentMat.tTotal) {
                    simTime = currentMat.tTotal;
                    isHeating = false;
                    updateHeatingButtonUI();
                }
                updateUIAndReadouts();
                drawTemperatureGraph();
            }

            update3DSceneVisuals(elapsedSec);
            drawMicroscopicView(elapsedSec);
            renderer.render(scene, camera);
        }

        window.addEventListener('resize', () => {
            const container = document.getElementById('three-canvas-container');
            if (container && renderer && camera) {
                const w = container.clientWidth;
                const h = container.clientHeight;
                camera.aspect = w / h;
                camera.updateProjectionMatrix();
                renderer.setSize(w, h);
                updateFloatingLabels();
            }
            drawTemperatureGraph();
        });

        window.onload = function () {
            initThreeScene();
            buildDataTableStructure();
            selectMaterial('ice');
            lastFrameTime = performance.now();
            animate(lastFrameTime);
        };
