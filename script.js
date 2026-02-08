import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

let scene, camera, renderer, controls, gridHelper;
let orderList = [];
let jsonData = [];
const colorCache = {}; 

init3D();
loadJSON();

document.getElementById("addBtn").onclick = addToList;
document.getElementById("calcBtn").onclick = calculatePallets;

function init3D() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x111111);
    const container = document.getElementById("threeContainer");
    camera = new THREE.PerspectiveCamera(60, container.clientWidth / 500, 1, 50000);
    camera.position.set(2000, 2000, 2000);
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(container.clientWidth, 500);
    container.innerHTML = ""; 
    container.appendChild(renderer.domElement);
    controls = new OrbitControls(camera, renderer.domElement);
    scene.add(new THREE.AmbientLight(0xffffff, 0.8));
    const sun = new THREE.DirectionalLight(0xffffff, 0.6);
    sun.position.set(1000, 2000, 1000);
    scene.add(sun);
    updateGrid(5000); 
    animate();
}

function updateGrid(size) {
    if (gridHelper) scene.remove(gridHelper);
    gridHelper = new THREE.GridHelper(size, 50, 0x444444, 0x222222);
    scene.add(gridHelper);
}

function getColor(code) {
    if (!colorCache[code]) {
        colorCache[code] = new THREE.Color(`hsl(${Math.random() * 360}, 75%, 55%)`);
    }
    return colorCache[code];
}

async function loadJSON() {
    try {
        const res = await fetch("products.json");
        const data = await res.json();
        jsonData = data.products || data.items || data;
    } catch (e) { console.error("JSON Yükleme Hatası"); }
}

function addToList() {
    const codeInput = document.getElementById("productCode");
    const qtyInput = document.getElementById("productQty");
    const code = codeInput.value.trim().toUpperCase();
    const qty = parseInt(qtyInput.value);
    const product = jsonData.find(p => p.code === code);
    if (!product || !qty) return alert("Hatalı giriş!");
    orderList.push({ code, qty, details: product });
    const li = document.createElement("li");
    const colorHex = getColor(code).getStyle();
    li.innerHTML = `<span style="display:inline-block; width:10px; height:10px; background:${colorHex}; margin-right:8px; border-radius:50%;"></span><b>${code}</b> : ${qty} Adet`;
    document.getElementById("productList").appendChild(li);
    codeInput.value = ""; qtyInput.value = "";
}

function calculatePallets() {
    const items = [];
    scene.traverse(obj => { if (obj.userData.isPalletItem) items.push(obj); });
    items.forEach(i => scene.remove(i));

    let palletIdx = 0;
    const palletsPerRow = 3; 
    const gap = 300; 
    let reportHtml = "<h3>📊 Lojistik Planlama Raporu</h3>";

    orderList.forEach(order => {
        const p = order.details;
        const color = getColor(order.code);
        let remain = order.qty;
        let productPalletCount = 0;

        while (remain > 0) {
            const gridRow = Math.floor(palletIdx / palletsPerRow);
            const gridCol = palletIdx % palletsPerRow;
            const posX = gridCol * (p.palletWidth + gap);
            const posZ = gridRow * (p.palletDepth + gap);
            
            const placedCount = drawPallet(p, posX, posZ, remain, color);
            remain -= placedCount;
            palletIdx++;
            productPalletCount++;
        }

        reportHtml += `<div style="border-left: 5px solid ${color.getStyle()}; padding: 10px; background: #2a2a2a; margin-bottom: 10px;">
            <strong style="color: ${color.getStyle()}">${order.code}</strong><br>
            <small>• Kullanılan Palet: ${productPalletCount}</small></div>`;
    });

    document.getElementById("resultText").innerHTML = reportHtml;
    focusCameraAndGrid();
}

// 3D ÇEVİRME VE BOŞLUK DOLDURMA SİHRİ
function drawPallet(p, x, z, remain, color) {
    const pGeo = new THREE.BoxGeometry(p.palletWidth, 12, p.palletDepth);
    const pMesh = new THREE.Mesh(pGeo, new THREE.MeshStandardMaterial({ color: 0x4a2f1b }));
    pMesh.position.set(x, 6, z);
    pMesh.userData.isPalletItem = true;
    scene.add(pMesh);

    let placed = 0;
    const layerH = p.boxHeight;
    const maxLayers = Math.floor(p.maxHeight / layerH);

    for (let l = 0; l < maxLayers; l++) {
        // Her katman için dinamik boşluk takibi
        let spaces = [{ x: 0, z: 0, w: p.palletWidth, d: p.palletDepth, h: layerH }];

        while (spaces.length > 0 && placed < remain) {
            let space = spaces.shift();
            let finalW, finalD, finalH;
            let success = false;

            // DÖNÜŞ MODLARI DENEMESİ
            // 1. Mod: Normal Yatay (Tablet yüzü yukarı)
            if (p.boxWidth <= space.w && p.boxDepth <= space.d) {
                finalW = p.boxWidth; finalD = p.boxDepth; finalH = p.boxHeight;
                success = true;
            } 
            // 2. Mod: 90 Derece Yatay Çevrilmiş (Yüzü yukarı ama yan dönmüş)
            else if (p.boxDepth <= space.w && p.boxWidth <= space.d) {
                finalW = p.boxDepth; finalD = p.boxWidth; finalH = p.boxHeight;
                success = true;
            }
            // 3. Mod: "ÖN YÜZÜ BİZE BAKMAYAN" (Tableti sırtı bize bakacak şekilde dikiyoruz)
            else if (p.boxWidth <= space.w && p.boxHeight <= space.d) {
                finalW = p.boxWidth; finalD = p.boxHeight; finalH = p.boxDepth;
                success = true;
            }
            // 4. Mod: İyice sıkıştırma (Hem dik hem yan çevrilmiş)
            else if (p.boxHeight <= space.w && p.boxWidth <= space.d) {
                finalW = p.boxHeight; finalD = p.boxWidth; finalH = p.boxDepth;
                success = true;
            }

            if (success) {
                const bGeo = new THREE.BoxGeometry(finalW - 1, finalH - 1, finalD - 1);
                const box = new THREE.Mesh(bGeo, new THREE.MeshStandardMaterial({ color: color }));
                
                const px = x + (space.x - p.palletWidth / 2 + finalW / 2);
                const py = 12 + (l * p.boxHeight + finalH / 2);
                const pz = z + (space.z - p.palletDepth / 2 + finalD / 2);

                box.position.set(px, py, pz);
                box.add(new THREE.LineSegments(new THREE.EdgesGeometry(bGeo), new THREE.LineBasicMaterial({color: 0x000000, opacity: 0.2, transparent: true})));
                box.userData.isPalletItem = true;
                scene.add(box);

                placed++;

                // Boşlukları bölüp listeye geri ekle (Sıradaki kutu için boş yerleri tanımla)
                if (space.w - finalW > 0) {
                    spaces.unshift({ x: space.x + finalW, z: space.z, w: space.w - finalW, d: space.d });
                }
                if (space.d - finalD > 0) {
                    spaces.push({ x: space.x, z: space.z + finalD, w: finalW, d: space.d - finalD });
                }
            }
        }
    }
    return placed;
}

function focusCameraAndGrid() {
    const box = new THREE.Box3();
    scene.traverse(obj => { if (obj.userData.isPalletItem) box.expandByObject(obj); });
    if (box.isEmpty()) return;
    const center = new THREE.Vector3(); box.getCenter(center);
    const size = new THREE.Vector3(); box.getSize(size);
    updateGrid(Math.max(size.x, size.z) * 2 + 1000);
    const dist = Math.max(size.x, size.y, size.z) / (2 * Math.tan(Math.PI * camera.fov / 360));
    camera.position.set(center.x + dist * 1.5, center.y + dist * 1.5, center.z + dist * 1.5);
    controls.target.copy(center);
    controls.update();
}

function animate() { requestAnimationFrame(animate); renderer.render(scene, camera); }