/* ============================================================================
   Dataset de respaldo mínimo (solo se usa si web/data/dengue_points.geojson
   aún no existe o no responde). Permite probar la interfaz en paralelo.
   ============================================================================ */

window.DENGUE_FALLBACK_DATA = (function buildFallback() {
  const seeds = [
    ["200601", "PIURA", "SULLANA", "SULLANA", -4.9039, -80.6853, 840],
    ["200101", "PIURA", "PIURA", "PIURA", -5.1945, -80.6328, 760],
    ["200104", "PIURA", "PIURA", "CASTILLA", -5.1886, -80.6203, 520],
    ["200115", "PIURA", "PIURA", "VEINTISEIS DE OCTUBRE", -5.1764, -80.6656, 480],
    ["200401", "PIURA", "MORROPON", "CHULUCANAS", -5.0925, -80.1625, 310],
    ["140101", "LAMBAYEQUE", "CHICLAYO", "CHICLAYO", -6.7714, -79.8409, 640],
    ["140106", "LAMBAYEQUE", "CHICLAYO", "LA VICTORIA", -6.7878, -79.8397, 360],
    ["140301", "LAMBAYEQUE", "LAMBAYEQUE", "LAMBAYEQUE", -6.7011, -79.9061, 290],
    ["130101", "LA LIBERTAD", "TRUJILLO", "TRUJILLO", -8.1116, -79.0288, 690],
    ["130102", "LA LIBERTAD", "TRUJILLO", "EL PORVENIR", -8.0819, -78.9992, 540],
    ["130105", "LA LIBERTAD", "TRUJILLO", "LA ESPERANZA", -8.0764, -79.0442, 470],
    ["021801", "ANCASH", "SANTA", "CHIMBOTE", -9.0745, -78.5936, 410],
    ["021809", "ANCASH", "SANTA", "NUEVO CHIMBOTE", -9.1244, -78.5322, 330],
    ["150132", "LIMA", "LIMA", "SAN JUAN DE LURIGANCHO", -11.9835, -77.0012, 920],
    ["150110", "LIMA", "LIMA", "COMAS", -11.9333, -77.0497, 510],
    ["150103", "LIMA", "LIMA", "ATE", -12.0258, -76.9186, 430],
    ["150133", "LIMA", "LIMA", "SAN JUAN DE MIRAFLORES", -12.1631, -76.9636, 390],
    ["150142", "LIMA", "LIMA", "VILLA EL SALVADOR", -12.2131, -76.9372, 350],
    ["150143", "LIMA", "LIMA", "VILLA MARIA DEL TRIUNFO", -12.1628, -76.9394, 410],
    ["150135", "LIMA", "LIMA", "SAN MARTIN DE PORRES", -12.0019, -77.0911, 370],
    ["070106", "CALLAO", "CALLAO", "VENTANILLA", -11.8764, -77.1278, 290],
    ["110101", "ICA", "ICA", "ICA", -14.0678, -75.7286, 620],
    ["110201", "ICA", "CHINCHA", "CHINCHA ALTA", -13.4189, -76.1322, 460],
    ["110501", "ICA", "PISCO", "PISCO", -13.7103, -76.2053, 280],
    ["160101", "LORETO", "MAYNAS", "IQUITOS", -3.7491, -73.2538, 710],
    ["160108", "LORETO", "MAYNAS", "PUNCHANA", -3.7222, -73.2492, 420],
    ["160112", "LORETO", "MAYNAS", "BELEN", -3.7656, -73.2464, 380],
    ["160113", "LORETO", "MAYNAS", "SAN JUAN BAUTISTA", -3.7889, -73.2969, 490],
    ["160201", "LORETO", "ALTO AMAZONAS", "YURIMAGUAS", -5.9019, -76.1025, 340],
    ["250101", "UCAYALI", "CORONEL PORTILLO", "CALLERIA", -8.3791, -74.5539, 610],
    ["250105", "UCAYALI", "CORONEL PORTILLO", "YARINACOCHA", -8.3567, -74.5964, 440],
    ["250107", "UCAYALI", "CORONEL PORTILLO", "MANANTAY", -8.4142, -74.5681, 390],
    ["220901", "SAN MARTIN", "SAN MARTIN", "TARAPOTO", -6.4825, -76.3736, 470],
    ["220101", "SAN MARTIN", "MOYOBAMBA", "MOYOBAMBA", -6.0342, -76.9717, 290],
    ["220601", "SAN MARTIN", "MARISCAL CACERES", "JUANJUI", -7.1794, -76.7267, 230],
    ["170101", "MADRE DE DIOS", "TAMBOPATA", "TAMBOPATA", -12.5933, -69.1891, 360],
    ["100601", "HUANUCO", "LEONCIO PRADO", "RUPA-RUPA", -9.2953, -76.0006, 260],
    ["120601", "JUNIN", "SATIPO", "SATIPO", -11.2533, -74.6369, 280],
    ["120301", "JUNIN", "CHANCHAMAYO", "CHANCHAMAYO", -11.0558, -75.3292, 240],
    ["010201", "AMAZONAS", "BAGUA", "BAGUA", -5.6378, -78.5311, 210],
    ["240101", "TUMBES", "TUMBES", "TUMBES", -3.5669, -80.4515, 340],
    ["060801", "CAJAMARCA", "JAEN", "JAEN", -5.7089, -78.8075, 390],
    ["080901", "CUSCO", "LA CONVENCION", "SANTA ANA", -12.8633, -72.6928, 190],
    ["050401", "AYACUCHO", "HUANTA", "HUANTA", -12.9403, -74.2483, 140],
    ["040201", "AREQUIPA", "CAMANA", "CAMANA", -16.6231, -72.7106, 85],
    ["180101", "MOQUEGUA", "MARISCAL NIETO", "MOQUEGUA", -17.1939, -70.9353, 55],
    ["230101", "TACNA", "TACNA", "TACNA", -18.0066, -70.2463, 45],
    ["211201", "PUNO", "SANDIA", "SANDIA", -14.3164, -69.4694, 40],
  ];

  // Generador pseudoaleatorio determinista para reproducibilidad
  let s = 202501;
  const rand = () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };

  const features = [];
  const distritos = [];

  for (const [ubigeo, departamento, provincia, distrito, lat, lng, total] of seeds) {
    const numPts = Math.max(8, Math.min(28, Math.round(total / 28)));
    let remaining = total;
    let minLng = Infinity, minLat = Infinity, maxLng = -Infinity, maxLat = -Infinity;

    for (let i = 0; i < numPts; i++) {
      const angle = rand() * Math.PI * 2;
      const dist = (rand() * 0.65 + rand() * 0.35) * 0.022;
      const pLng = Number((lng + Math.cos(angle) * dist * 1.15).toFixed(6));
      const pLat = Number((lat + Math.sin(angle) * dist).toFixed(6));
      const w = i === numPts - 1
        ? Math.max(1, remaining)
        : Math.max(1, Math.round((total / numPts) * (0.45 + rand() * 1.1)));
      remaining = Math.max(1, remaining - w);

      minLng = Math.min(minLng, pLng);
      minLat = Math.min(minLat, pLat);
      maxLng = Math.max(maxLng, pLng);
      maxLat = Math.max(maxLat, pLat);

      features.push({
        type: "Feature",
        geometry: { type: "Point", coordinates: [pLng, pLat] },
        properties: {
          weight: w,
          departamento,
          provincia,
          distrito,
          ubigeo,
          semana: 10 + (i % 6),
          anio: 2025,
          tipo: "respaldo",
        },
      });
    }

    distritos.push({
      ubigeo,
      departamento,
      provincia,
      distrito,
      lat,
      lng,
      casos: total,
      puntos: numPts,
      bbox: [minLng, minLat, maxLng, maxLat],
    });
  }

  return {
    geojson: {
      type: "FeatureCollection",
      metadata: {
        source: "Respaldo local embebido",
        is_live_dge: false,
        is_fallback: true,
        generated_at: new Date().toISOString(),
        total_puntos: features.length,
        total_casos: seeds.reduce((acc, row) => acc + row[6], 0),
        total_distritos: seeds.length,
        note: "Mostrando datos de respaldo porque aún no se encontró web/data/dengue_points.geojson.",
      },
      features,
    },
    index: {
      distritos,
    },
  };
})();
