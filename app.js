// 全局变量
let map;
let aisData = [];
let filteredData = [];
let trajectoryLayers = [];
let heatmapLayer = null;
let drawControl = null;
let drawnItems = new L.FeatureGroup();
let analysisArea = null;
let crossSection = null;

// 初始化地图
function initMap() {
    map = L.map('map').setView([26.2, 119.85], 12);
    
    // 添加OpenStreetMap图层
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19
    }).addTo(map);

    // 添加绘制控件
    drawnItems.addTo(map);
    
    // 初始化绘制工具
    initDrawControls();
}

// 初始化绘制控件
function initDrawControls() {
    drawControl = new L.Control.Draw({
        draw: {
            polygon: {
                allowIntersection: false,
                showArea: true
            },
            polyline: {
                allowIntersection: false
            },
            rectangle: true,
            circle: false,
            marker: false,
            circlemarker: false
        },
        edit: {
            featureGroup: drawnItems,
            remove: true
        }
    });
    
    map.addControl(drawControl);

    // 监听绘制事件
    map.on(L.Draw.Event.CREATED, function(e) {
        const layer = e.layer;
        drawnItems.addLayer(layer);
        
        if (e.layerType === 'polygon' || e.layerType === 'rectangle') {
            analysisArea = layer;
            updateInfo('已选择分析区域');
        } else if (e.layerType === 'polyline') {
            crossSection = layer;
            updateInfo('已绘制横截面');
        }
    });
}

// 加载AIS数据
function loadAISData(file) {
    Papa.parse(file, {
        header: true,
        skipEmptyLines: true,
        complete: function(results) {
            aisData = results.data.map(row => ({
                id: row.id,
                mmsi: row.mmsi,
                time: new Date(row.time),
                speed: parseFloat(row.speed) || 0,
                course: parseFloat(row.course) || 0,
                heading: parseFloat(row.heading) || 0,
                lon: parseFloat(row.lon) || 0,
                lat: parseFloat(row.lat) || 0
            })).filter(row => row.lon !== 0 && row.lat !== 0);
            
            filteredData = [...aisData];
            
            updateDataInfo();
            displayTrajectories();
            updateShipCount();
        },
        error: function(error) {
            alert('数据加载失败: ' + error.message);
        }
    });
}

// 更新数据信息
function updateDataInfo() {
    const uniqueShips = new Set(aisData.map(d => d.mmsi)).size;
    const totalPoints = aisData.length;
    const timeRange = getTimeRange(aisData);
    
    document.getElementById('dataInfo').innerHTML = `
        <strong>数据统计:</strong><br>
        船舶数量: ${uniqueShips}<br>
        轨迹点数: ${totalPoints}<br>
        时间范围: ${timeRange}
    `;
}

// 获取时间范围
function getTimeRange(data) {
    if (data.length === 0) return '无数据';
    const times = data.map(d => d.time).filter(t => !isNaN(t.getTime()));
    if (times.length === 0) return '无有效时间';
    const min = new Date(Math.min(...times));
    const max = new Date(Math.max(...times));
    return `${min.toLocaleString()} - ${max.toLocaleString()}`;
}

// 显示船舶轨迹
function displayTrajectories() {
    // 清除现有轨迹
    clearTrajectories();
    
    if (!document.getElementById('showTrajectories').checked) {
        return;
    }
    
    // 按MMSI分组数据
    const shipGroups = {};
    filteredData.forEach(point => {
        if (!shipGroups[point.mmsi]) {
            shipGroups[point.mmsi] = [];
        }
        shipGroups[point.mmsi].push(point);
    });
    
    // 为每艘船绘制轨迹
    Object.keys(shipGroups).forEach(mmsi => {
        const points = shipGroups[mmsi].sort((a, b) => a.time - b.time);
        const latlngs = points.map(p => [p.lat, p.lon]);
        
        const polyline = L.polyline(latlngs, {
            color: getColorBySpeed(points[0].speed),
            weight: 2,
            opacity: 0.7
        }).addTo(map);
        
        // 添加起点和终点标记
        if (points.length > 0) {
            L.marker([points[0].lat, points[0].lon], {
                icon: L.divIcon({
                    className: 'start-marker',
                    html: '<div style="background: green; width: 10px; height: 10px; border-radius: 50%;"></div>',
                    iconSize: [10, 10]
                })
            }).addTo(map).bindPopup(`起点: MMSI ${mmsi}`);
            
            L.marker([points[points.length - 1].lat, points[points.length - 1].lon], {
                icon: L.divIcon({
                    className: 'end-marker',
                    html: '<div style="background: red; width: 10px; height: 10px; border-radius: 50%;"></div>',
                    iconSize: [10, 10]
                })
            }).addTo(map).bindPopup(`终点: MMSI ${mmsi}`);
        }
        
        trajectoryLayers.push(polyline);
    });
    
    // 自动调整视图
    if (filteredData.length > 0) {
        const bounds = L.latLngBounds(filteredData.map(d => [d.lat, d.lon]));
        map.fitBounds(bounds, { padding: [50, 50] });
    }
}

// 根据速度获取颜色
function getColorBySpeed(speed) {
    if (speed < 5) return '#00CED1'; // 低速 - 青色
    if (speed < 10) return '#32CD32'; // 中速 - 绿色
    if (speed < 15) return '#FFD700'; // 中高速 - 金色
    return '#FF4500'; // 高速 - 橙红色
}

// 清除轨迹
function clearTrajectories() {
    trajectoryLayers.forEach(layer => map.removeLayer(layer));
    trajectoryLayers = [];
}

// 显示热力图
function displayHeatmap() {
    if (heatmapLayer) {
        map.removeLayer(heatmapLayer);
        heatmapLayer = null;
    }
    
    if (!document.getElementById('showHeatmap').checked) {
        return;
    }
    
    const heatmapData = filteredData.map(point => [point.lat, point.lon, 1]);
    
    heatmapLayer = L.heatLayer(heatmapData, {
        radius: 25,
        blur: 15,
        maxZoom: 17,
        max: 1.0,
        gradient: {
            0.0: 'blue',
            0.5: 'cyan',
            0.7: 'lime',
            0.9: 'yellow',
            1.0: 'red'
        }
    }).addTo(map);
}

// 筛选船舶
function filterShips(mmsi) {
    if (!mmsi || mmsi.trim() === '') {
        filteredData = [...aisData];
    } else {
        filteredData = aisData.filter(d => d.mmsi.toString().includes(mmsi.trim()));
    }
    
    updateShipCount();
    displayTrajectories();
    displayHeatmap();
}

// 更新船舶数量
function updateShipCount() {
    const uniqueShips = new Set(filteredData.map(d => d.mmsi)).size;
    document.getElementById('shipCount').innerHTML = `
        <strong>当前显示:</strong> ${uniqueShips} 艘船舶
    `;
}

// 执行区域分析
function analyzeArea() {
    if (!analysisArea) {
        alert('请先选择分析区域！');
        return;
    }
    
    const areaBounds = analysisArea.getBounds();
    const areaPoints = filteredData.filter(point => 
        areaBounds.contains([point.lat, point.lon])
    );
    
    if (areaPoints.length === 0) {
        alert('选定区域内没有船舶数据！');
        return;
    }
    
    // 计算统计指标
    const uniqueShips = new Set(areaPoints.map(p => p.mmsi)).size;
    const avgSpeed = areaPoints.reduce((sum, p) => sum + p.speed, 0) / areaPoints.length;
    
    // 计算区域面积（平方公里）
    const areaKm2 = calculateArea(analysisArea.getLatLngs()[0]);
    
    // 计算船舶密度
    const density = uniqueShips / areaKm2;
    
    // 计算交通流量（假设时间窗口为1小时，需要根据实际数据调整）
    const timeWindow = 3600000; // 1小时（毫秒）
    const timeRange = getTimeRangeInArea(areaPoints);
    const timeSpan = timeRange.max - timeRange.min;
    const trafficFlow = (uniqueShips / (timeSpan / timeWindow)) || 0;
    
    // 显示结果
    document.getElementById('trafficFlow').textContent = trafficFlow.toFixed(2) + ' 艘/小时';
    document.getElementById('avgSpeed').textContent = avgSpeed.toFixed(2);
    document.getElementById('shipDensity').textContent = density.toFixed(2);
    document.getElementById('shipNumber').textContent = uniqueShips;
    
    // 高亮显示分析区域
    analysisArea.setStyle({
        color: '#ff0000',
        fillColor: '#ff0000',
        fillOpacity: 0.2,
        weight: 3
    });
}

// 计算多边形面积（平方公里）
function calculateArea(latlngs) {
    if (latlngs.length < 3) return 0;
    
    let area = 0;
    const R = 6371; // 地球半径（公里）
    
    for (let i = 0; i < latlngs.length; i++) {
        const j = (i + 1) % latlngs.length;
        const lat1 = latlngs[i].lat * Math.PI / 180;
        const lat2 = latlngs[j].lat * Math.PI / 180;
        const dLon = (latlngs[j].lng - latlngs[i].lng) * Math.PI / 180;
        
        area += Math.atan2(
            Math.sin(dLon) * Math.cos(lat2),
            Math.cos(lat1) * Math.sin(lat2) - Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon)
        );
    }
    
    area = Math.abs(area * R * R);
    return area;
}

// 获取区域内的时间范围
function getTimeRangeInArea(points) {
    const times = points.map(p => p.time).filter(t => !isNaN(t.getTime()));
    return {
        min: new Date(Math.min(...times)),
        max: new Date(Math.max(...times))
    };
}

// 执行横截面分析
function analyzeCrossSection() {
    if (!crossSection) {
        alert('请先绘制横截面！');
        return;
    }
    
    const line = crossSection.getLatLngs();
    if (line.length < 2) {
        alert('横截面至少需要两个点！');
        return;
    }
    
    // 找到横截面附近的船舶点
    const nearbyPoints = findPointsNearLine(line, filteredData, 0.01); // 0.01度约1公里
    
    if (nearbyPoints.length === 0) {
        alert('横截面附近没有船舶数据！');
        return;
    }
    
    // 计算统计指标
    const uniqueShips = new Set(nearbyPoints.map(p => p.mmsi)).size;
    const avgSpeed = nearbyPoints.reduce((sum, p) => sum + p.speed, 0) / nearbyPoints.length;
    
    // 计算横截面长度
    const lineLength = calculateLineLength(line);
    
    // 计算密度（船舶数/公里）
    const density = uniqueShips / lineLength;
    
    // 显示结果
    document.getElementById('trafficFlow').textContent = uniqueShips.toFixed(0) + ' 艘';
    document.getElementById('avgSpeed').textContent = avgSpeed.toFixed(2);
    document.getElementById('shipDensity').textContent = density.toFixed(2) + ' 艘/公里';
    document.getElementById('shipNumber').textContent = uniqueShips;
    
    // 高亮显示横截面
    crossSection.setStyle({
        color: '#ff0000',
        weight: 5
    });
}

// 找到线附近的点
function findPointsNearLine(line, points, threshold) {
    return points.filter(point => {
        return pointToLineDistance([point.lat, point.lon], line) < threshold;
    });
}

// 计算点到线的距离
function pointToLineDistance(point, line) {
    let minDist = Infinity;
    
    for (let i = 0; i < line.length - 1; i++) {
        const dist = pointToSegmentDistance(point, [line[i].lat, line[i].lng], [line[i+1].lat, line[i+1].lng]);
        minDist = Math.min(minDist, dist);
    }
    
    return minDist;
}

// 计算点到线段的距离
function pointToSegmentDistance(point, segStart, segEnd) {
    const A = point[0] - segStart[0];
    const B = point[1] - segStart[1];
    const C = segEnd[0] - segStart[0];
    const D = segEnd[1] - segStart[1];
    
    const dot = A * C + B * D;
    const lenSq = C * C + D * D;
    let param = -1;
    
    if (lenSq !== 0) param = dot / lenSq;
    
    let xx, yy;
    
    if (param < 0) {
        xx = segStart[0];
        yy = segStart[1];
    } else if (param > 1) {
        xx = segEnd[0];
        yy = segEnd[1];
    } else {
        xx = segStart[0] + param * C;
        yy = segStart[1] + param * D;
    }
    
    const dx = point[0] - xx;
    const dy = point[1] - yy;
    
    // 转换为度数距离（简化计算）
    return Math.sqrt(dx * dx + dy * dy);
}

// 计算线长度（公里）
function calculateLineLength(line) {
    let length = 0;
    const R = 6371; // 地球半径（公里）
    
    for (let i = 0; i < line.length - 1; i++) {
        const lat1 = line[i].lat * Math.PI / 180;
        const lat2 = line[i+1].lat * Math.PI / 180;
        const dLat = (line[i+1].lat - line[i].lat) * Math.PI / 180;
        const dLon = (line[i+1].lng - line[i].lng) * Math.PI / 180;
        
        const a = Math.sin(dLat/2) * Math.sin(dLat/2) +
                  Math.cos(lat1) * Math.cos(lat2) *
                  Math.sin(dLon/2) * Math.sin(dLon/2);
        const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1-a));
        
        length += R * c;
    }
    
    return length;
}

// 清除分析
function clearAnalysis() {
    drawnItems.clearLayers();
    analysisArea = null;
    crossSection = null;
    
    document.getElementById('trafficFlow').textContent = '-';
    document.getElementById('avgSpeed').textContent = '-';
    document.getElementById('shipDensity').textContent = '-';
    document.getElementById('shipNumber').textContent = '-';
}

// 更新信息
function updateInfo(message) {
    console.log(message);
}

// 事件监听器
document.addEventListener('DOMContentLoaded', function() {
    initMap();
    
    // 文件加载
    document.getElementById('loadDataBtn').addEventListener('click', function() {
        const fileInput = document.getElementById('aisFileInput');
        if (fileInput.files.length > 0) {
            loadAISData(fileInput.files[0]);
        } else {
            alert('请先选择CSV文件！');
        }
    });
    
    // 筛选
    document.getElementById('filterBtn').addEventListener('click', function() {
        const mmsi = document.getElementById('mmsiFilter').value;
        filterShips(mmsi);
    });
    
    document.getElementById('clearFilterBtn').addEventListener('click', function() {
        document.getElementById('mmsiFilter').value = '';
        filterShips('');
    });
    
    // 分析工具
    document.getElementById('drawAreaBtn').addEventListener('click', function() {
        clearAnalysis();
        drawControl._toolbars.draw._modes.polygon.handler.enable();
    });
    
    document.getElementById('drawCrossSectionBtn').addEventListener('click', function() {
        clearAnalysis();
        drawControl._toolbars.draw._modes.polyline.handler.enable();
    });
    
    document.getElementById('analyzeBtn').addEventListener('click', function() {
        if (analysisArea) {
            analyzeArea();
        } else if (crossSection) {
            analyzeCrossSection();
        } else {
            alert('请先选择分析区域或绘制横截面！');
        }
    });
    
    document.getElementById('clearAnalysisBtn').addEventListener('click', function() {
        clearAnalysis();
    });
    
    // 可视化选项
    document.getElementById('showTrajectories').addEventListener('change', function() {
        displayTrajectories();
    });
    
    document.getElementById('showHeatmap').addEventListener('change', function() {
        displayHeatmap();
    });
    
    // 重置视图
    document.getElementById('resetViewBtn').addEventListener('click', function() {
        if (filteredData.length > 0) {
            const bounds = L.latLngBounds(filteredData.map(d => [d.lat, d.lon]));
            map.fitBounds(bounds, { padding: [50, 50] });
        } else {
            map.setView([26.2, 119.85], 12);
        }
    });
});
