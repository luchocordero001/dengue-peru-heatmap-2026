# Revisión de Experto: Entomología Médica de *Aedes aegypti*, Control Vectorial y Evaluación Operativa del Visor 2026

> **Proyecto:** DGE Dengue Heatmap Perú (serie semanal en vivo 2026, `SE 01–SE 49`)  
> **Rol:** Especialista en dengue, entomología médica (*Aedes aegypti*) y control vectorial en Perú  
> **Corte analizado:** `2026-01-04` al `2026-12-12` (`166,768` casos notificados; `108,862` georreferenciados a domicilio = `65.3 %`; `44,900` referenciales = `26.9 %`; `13,006` otros = `7.8 %`)  
> **Propósito:** Traducir la biología del vector y la evidencia operativa de campo en recomendaciones concretas para municipalidades, DIRIS/DIRESA/GERESA y ciudadanía, evitando falsas interpretaciones del mapa de calor y de los focos ST-DBSCAN.

---

## Resumen ejecutivo

1. **Un mapa de casos notificados es un "espejo retrovisor" de 2 a 4+ semanas.** Cuando un foco brilla en el mapa, las hembras de *Aedes aegypti* que originaron esos contagios ya infectaron a la vecindad semanas atrás y sus huevos ya están esperando la próxima lluvia o llenado de cilindro.
2. **La nebulización espacial (ULV / fumigación) guiada solo por casos reactivos tiene impacto transitorio si no se acompaña de control larvario.** Solo alcanza a mosquitos adultos en vuelo expuestos al aerosol; **no mata huevos, larvas ni pupas**, enfrenta barreras de vivienda cerrada/renuencia y una creciente **resistencia a piretroides (`kdr`)** e indicios de menor susceptibilidad a malatión en el norte peruano.
3. **Para pasar de la "foto tardía" al "video entomológico"**, el camino realista y ya normado en el Perú (**NTS N.° 198-MINSA/DIGESA-2023**) es desplegar redes centinela de **ovitrampas semanales georreferenciadas** (**IPO** e **IDH**), complementadas estratégicamente con trampas de adultos (BG-Sentinel/GAT), xenomonitoreo molecular en zonas críticas y umbrales climáticos locales de periodo de incubación extrínseco (EIP).
4. **El visor actual acierta en su diseño más importante** —excluir `44,900` casos referenciales y `13,006` otros del solver ST-DBSCAN—, pero requiere **ajustes de interpretación y modelado** en: (a) lectura de vectores de desplazamiento (movilidad humana vs vuelo del zancudo), (b) partición artificial por frontera distrital en conurbaciones, (c) clima departamental sin rezago ni distinción clara entre calor/almacenamiento de agua y lluvias tipo FEN, (d) incertidumbre en distritos con `<50 %` georreferenciación y (e) sesgo de truncamiento en `SE 48–49`.

---

## 1. Por qué la fumigación guiada por mapas de casos notificados llega tarde

### 1.1 Línea de tiempo biológica vs. línea de tiempo operativa

Entre el momento en que una hembra de *Aedes aegypti* pica a un caso virémico y el día en que una brigada toca la puerta con una nebulizadora ULV ocurre un desfase acumulativo de **3 a 6 semanas desde la infección del vector** (y de **2 a 4+ semanas desde la picadura infectante al caso índice**):

| Etapa | Qué ocurre | Duración típica | Fuente / Referencia |
|---|---|---:|---|
| 1. Periodo de incubación extrínseco (EIP) | El virus DENV se replica en el mosquito hasta llegar a las glándulas salivales (depende de temperatura: **~15 días a 25 °C**, **~6.5 días a 30 °C**). | **6 – 15+ días** | Chan & Johansson (2012), *PLoS ONE* |
| 2. Picadura infectante → incubación humana (IIP) | La persona infectada incuba el virus antes de iniciar fiebre y síntomas. | **4 – 10 días** (media ~5.9 d) | Chan & Johansson (2012), *PLoS ONE* |
| 3. Inicio de síntomas → consulta médica | Tiempo de espera en domicilio, automedicación o acceso al EESS. | **1 – 4 días** | Vigilancia pasiva / estudios de demanda |
| 4. Atención → diagnóstico y notificación | Toma de muestra (NS1/IgM/PCR) o definición clínica, digitación en NotiWeb/CDC. | **2 – 7 días** (más largo en picos) | CDC Perú / NotiWeb |
| 5. Consolidación → georreferenciación → corte semanal | Limpieza de direcciones, geocodificación domiciliaria y publicación del corte semanal (`SE`). | **3 – 7 días** | Flujo observado en dataset DGE 2026 (`SE 48 → 49`) |
| 6. Priorización → logística → brigada ULV | Asignación de presupuesto, insecticida, personal, perifoneo y 3 ciclos de nebulización espacial. | **3 – 10+ días** | Operación típica DIRIS/DIRESA |
| **Total desde picadura infectante (etapas 2–6)** | **Desfase del mapa reactivo de casos** | **~13 – 38 días (≈ 2 – 5.5 semanas)** | Estimación operativa acumulada |
| **Total desde infección del mosquito (etapas 1–6)** | **Desfase respecto a la cadena de transmisión real** | **~19 – 53 días (≈ 3 – 7.5 semanas)** | Estimación biológica + operativa |

*Evidencia directa en nuestros datos 2026:* la serie nacional cae bruscamente de **`17,725` casos en `SE 48`** a **`12,604` casos en `SE 49`** (`−28.9 %`). Esa caída **no** es el fin de la ola: es truncamiento por rezago de notificación (*right-truncation*) en el último corte semanal, una confirmación empírica de que las decisiones basadas en la última semana publicada llegan tarde e incompletas.

### 1.2 Qué hace (y qué NO hace) la nebulización espacial (ULV)

La evidencia sistemática (**Esu et al., 2010**, *Trop. Med. Int. Health*) demuestra que la nebulización espacial peridoméstica **no ofrece evidencia sólida como medida aislada** para interrumpir la transmisión de dengue; produce reducciones transitorias en índices entomológicos que se recuperan en días o pocas semanas si no se controla el estadio inmaduro dentro del Manejo Integrado de Vectores (MIV).

| Factor biológico / operativo | Consecuencia directa para la fumigación ULV reactiva |
|---|---|
| **Selectividad de estadio** | El aerosol frío (ULV) o termonebulización **solo impacta adultos expuestos en vuelo**. **0 % de efecto** sobre huevos, larvas y pupas sumergidos en tanques, cilindros, sansones, floreros o criaderos crípticos. |
| **Resistencia de los huevos a la desecación** | Los huevos de *Ae. aegypti* adheridos a la pared de un recipiente permanecen viables en seco durante **varios meses** y eclosionan horas después de volver a llenarse de agua. |
| **Endofilia y barreras de acceso** | La hembra adulta reposa en interiores (bajo camas, cortinas, roperos). Con **casas cerradas o renuencia vecinal** (frecuente en distritos urbanos de Lima como Surco, SJM o Chorrillos), la gota no penetra donde reposa el vector. |
| **Resistencia a insecticidas en Perú** | El INS ha documentado **amplia resistencia a piretroides** asociada a mutaciones ***kdr*** en el gen del canal de sodio (`F1534C`, `V1016I`, `V410L`). Aunque históricamente se rotó hacia **malatión** (organofosforado), reportes recientes en el norte peruano advierten **menor mortalidad/resistencia emergente también al malatión**. |
| **Asincronía espacial** | A 25–28 °C, en `2–4` semanas una nueva cohorte larval ya emergió y la movilidad humana ya sembró contagios en viviendas secundarias fuera del radio fumigado. |

**Conclusión operativa:** la fumigación espacial debe reservarse para **corte rápido de transmisión con alta densidad de adultos infectados (brotes confirmados)**, siempre en ciclos repetidos con control de calidad de cobertura intradomiciliaria y **simultáneamente** con control focal/larvario (tapado hermético, escobillado de paredes, larvicida biótico/químico autorizado y eliminación de inservibles).

### 1.3 El contraste costero real en 2026: `BWh` tropicalizado vs. lluvia FEN vs. Selva

Los datos reales 2026 de este proyecto (`clusters_2026_weekly.json` + ERA5) confirman un fenómeno crucial de la ecología urbana del dengue en Perú:

| Distrito (UBIGEO) | Macro-región | Casos 2026 | % Domicilio (`geo`) | Pico semanal `geo` (SE) | `T_mean` pico (°C) | Lluvia 14 d pico (mm) | Lectura entomológica clave |
|---|---|---:|---:|---|---:|---:|---|
| **Chiclayo** (`140101`) | Costa norte | 9,097 | **24.2 %** | 230 (`SE 47`) | 27.9 °C | 68.7 mm | Calor + lluvias; **75.8 %** de casos sin domicilio exacto (sesgo severo si no se filtra). |
| **El Porvenir** (`130102`) | Costa norte | 8,302 | 80.1 % | 628 (`SE 45`) | 24.7 °C | **3.6 mm** | Alta densidad urbana + almacenamiento doméstico de agua; brote intenso sin lluvia fuerte. |
| **Chao** (`131202`) | Costa norte | 2,972 | 78.2 % | 181 (`SE 20`) | 21.6 °C | **0.0 mm** | Microclimas locales + infraestructura hídrica precaria; `k-dist p75 = 44.9 m`. |
| **Piura** (`200101`) | Costa norte | 4,015 | 78.3 % | 507 (`SE 48`) | 26.6 °C | **292.5 mm** | Perfil típico **FEN** (calor extremo + lluvias acumuladas que multiplican criaderos externos). |
| **Chimbote** (`021801`) | Costa centro-norte | 2,535 | 92.3 % | 489 (`SE 47`) | 26.9 °C | **3.1 mm** | **Costa `BWh` tropicalizada por calor:** EIP corto (~10–12 d) con mínima lluvia (`P14d máx 7.0 mm`). |
| **SJL** (`150132`) | Lima este | 2,269 | 82.0 % | 200 (`SE 48`) | 25.8 °C | 11.7 mm | Almacenamiento de agua + calor estacional sostenido; `k-dist p75 = 191.9 m` (más disperso). |
| **SJM** (`150133`) | Lima sur | 1,327 | **46.3 %** | 112 (`SE 48`) | 25.8 °C | 11.7 mm | Menos de la mitad con domicilio real; expansión rápida `SE 46–48` (`128 → 337` casos totales). |
| **Chorrillos** (`150108`) | Lima sur | 441 | **39.0 %** | 46 (`SE 49`) | 25.6 °C | ~12 mm | Crecimiento sostenido `SE 46–49` (`30 → 148` casos totales) **incluso con truncamiento en SE 49**. |
| **Santiago de Surco** (`150140`) | Lima sur | 385 | **45.7 %** | 38 (`SE 48`) | 25.8 °C | 11.7 mm | Alta cobertura incompleta (`54.3 %` sin domicilio real) y zonas mixtas residenciales/parques. |
| **Moyobamba** (`220101`) | Selva alta | 3,736 | 97.9 % | 221 (`SE 48`) | 24.4 °C | 168.3 mm | Endemicidad sostenida + olas por precipitación; altísima calidad de georreferenciación. |

**Hallazgo central para comunicadores y alcaldes:** en Perú existen **dos motores ecológicos distintos en la costa**: (1) **brote pluvial tipo FEN** (Piura, Lambayeque: lluvia `>50–300 mm` + criaderos externos encharcados) y (2) **brote térmico-hídrico en costa árida `BWh`** (Chimbote, El Porvenir, Chao, Lima: `P14d < 15 mm`, impulsado por calor que acorta el EIP y por almacenamiento de agua en recipientes domiciliarios). En ambos casos, **vigilar únicamente lluvias o solo fumigar calles fracasa**.

---

## 2. De la "foto" del barrido censal al "video" de la población de zancudos

### 2.1 Por qué el barrido censal tradicional (Índice Aédico / Breteau) es una foto limitada

Los indicadores clásicos de *Stegomyia* —Índice Aédico / de Vivienda (**IA/HI**), Índice de Recipientes (**IC/CI**) e Índice de Breteau (**IB/BI**)— miden la presencia de larvas/pupas durante inspecciones domiciliarias puntuales. La revisión sistemática de **Bowman et al. (2014)** (*PLoS Negl. Trop. Dis.*) concluyó que **la correlación entre estos índices y la transmisión real de dengue es débil o inconsistente**, y que en múltiples estudios ocurren brotes por debajo del umbral histórico `IB = 5`.

En la práctica municipal peruana, además:
- **Foto estática y costosa:** un distrito de 250,000–400,000 habitantes tarda semanas o meses en completarse en un barrido casa a casa; cuando se termina el sector C, el sector A ya cambió.
- **Sesgo de acceso (casas cerradas/renuentes):** suele omitir justo las viviendas desocupadas de día, azoteas con tanques elevados, cisternas, sótanos y obras en construcción (criaderos *crípticos* altamente productivos).
- **No mide hembras infectadas ni edad fisiológica:** 10 larvas de primer estadio en una casa no equivalen a 10 hembras adultas paridas portando DENV.
- **Fatiga operativa:** la calidad de la búsqueda disminuye en jornadas masivas y rara vez genera series semanales comparables por manzana.

### 2.2 Comparación de herramientas para construir el "video" vectorial en Perú

| Herramienta | Qué mide | Anticipación vs. casos | Costo relativo | Viabilidad en Perú (2026) | Limitación principal |
|---|---|---:|---|---|---|
| **Red centinela de ovitrampas semanales** (`IPO`, `IDH`) | Actividad reproductiva (huevos de hembras grávidas buscando oviponer). | **2 – 4 semanas** | **Bajo** | **Muy alta** — ya normada en **NTS N.° 198-MINSA/DIGESA-2023** (RM 228-2023-MINSA). | No distingue directamente especie si hay *Ae. albopictus* (requiere cría/ID puntual) ni carga viral. |
| **Trampas de adultos** (`BG-Sentinel`, `GAT` / autocidales) | Abundancia real de hembras adultas (las que pican y transmiten). | **1 – 3 semanas** | Medio | **Media-alta** en distritos piloto, aeropuertos, hospitales y universidades. | Requiere mantenimiento, atrayente/energía (BG) o mayor tiempo de campo; robo/vandalismo en vía pública. |
| **Xenomonitoreo molecular** (RT-qPCR en *pools*) | Presencia del virus DENV y **serotipo circulante** directamente en mosquitos capturados. | **1 – 3 semanas** (alerta de circulación silenciosa) | Medio-alto | **Selectiva** (articulada con INS / laboratorios referenciales en puntos centinela). | No viable como red masiva semanal; útil en focos priorizados o ingreso de nuevos serotipos. |
| **Trampas ópticas / sensores IoT** | Conteo automatizado continuo (frecuencia de aleteo/imagen) en tiempo real. | **1 – 3 semanas** | Alto | **Experimental / piloto** (cooperación académica / municipal). | Costo unitario, vandalismo, calibración frente a *Culex* y fauna urbana. |
| **Monitoreo climático local + umbral EIP** | Potencial térmico de replicación viral y persistencia de criaderos. | **2 – 6 semanas** (riesgo ambiental) | **Muy bajo** | **Inmediata** (SENAMHI / estaciones locales / ERA5). | Indica *aptitud*, **no** presencia real del mosquito ni del virus; requiere cruzar con ovitrampas. |

**Indicadores clave de ovitrampas (ya estándar en América Latina y Perú):**
- **IPO (Índice de Positividad de Ovitrampas):** `%` de ovitrampas revisadas con `≥ 1` huevo. Referencia operativa habitual: `< 40 %` bajo/vigilancia, `40–70 %` moderado, `> 70 %` alto (calibrar localmente en distritos de Lima con menor basal, donde incluso **`IPO > 10–20 %`** sostenido ya amerita alerta temprana).
- **IDH (Índice de Densidad de Huevos):** promedio de huevos por ovitrampa positiva (mide la *intensidad* reproductiva cuando el IPO ya está saturado).

### 2.3 Diseño Mínimo Viable (MVP) de vigilancia entomológica dinámica en Lima Sur

Tomando tres distritos reales del dataset 2026 —**Santiago de Surco** (~35–52 km² oficial; urbano efectivo ~35 km²), **Chorrillos** (~38.94 km²) y **San Juan de Miraflores** (~23.98 km², `1,327` casos en 2026)— se propone una **red centinela en cuadrícula** compatible con la NTS N.° 198-MINSA/DIGESA-2023 y directamente visualizable en este mismo visor WebGL:

| Distrito (ejemplo) | Superficie aprox. | Fase 1 MVP (malla `400 × 400 m` ≈ 16 ha) | Fase 2 Focalizada (zonas calientes `200 × 200 m`) | Ciclo operativo |
|---|---|---:|---:|---|
| **San Juan de Miraflores** (`150133`) | `~24 km²` | **~120 – 150 ovitrampas** | +40–60 en corredores críticos | Lectura/cambio de paleta **cada 7 días** |
| **Chorrillos** (`150108`) | `~39 km²` | **~150 – 180 ovitrampas** (área urbana habitable) | +40–60 en laderas / zonas húmedas / mercados | Lectura/cambio de paleta **cada 7 días** |
| **Santiago de Surco** (`150140`) | `~35 km²` urbano (`52 km²` oficial) | **~150 – 190 ovitrampas** | +40–60 en borde con SJM/Surquillo/parques | Lectura/cambio de paleta **cada 7 días** |

**Reglas mínimas de implementación MVP:**
1. **Ubicación fija y consentida:** viviendas centinela georreferenciadas (protegiendo PII: en el mapa público se publica el **centroide de la celda/cuadrícula de 250–400 m**, nunca la casa exacta — alineado con Ley N.° 29733), en exteriores sombreados y protegidos de lluvia directa.
2. **Protocolo semanal reproducible:** instalación de baja complejidad (recipiente negro + infusión de heno/agua + bajalengua/papel filtro codificado con QR); reemplazo cada 7 días para **evitar que la propia ovitrampa se convierta en criadero**; lectura centralizada (manual con lupa o conteo asistido por fotografía) → cálculo automático de `IPO`, `IDH` y variación `Δ SE`.
3. **Personal mínimo:** 1 técnico de campo puede revisar **25–35 ovitrampas/día** (125–175/semana en moto/ruta fija) — es decir, **1 a 2 técnicos por distrito** sostienen un "video" semanal continuo, a una fracción del costo de un barrido censal masivo.
4. **Integración directa en este visor WebGL (`dge-dengue-heatmap`):**
   - Nuevo contrato `web/data/ovitrampas_2026_weekly.json` (propiedades por celda: `cell_id`, `lng`, `lat`, `se`, `trampas_activas`, `positivas`, `ipo_pct`, `idh_mean`, `delta_ipo_2w`).
   - Capa opcional en MapLibre **`Ovitrampas (Alerta temprana)`** debajo o sobre los límites distritales (cuadrículas hexagonales o círculos graduados con `IPO × IDH`), permitiendo deslizar el `Play` semanal y **ver el encendido entomológico 2–4 semanas antes de que aparezcan los puntos rojos de casos**.
   - **Disparadores automáticos:** `IPO ≥ umbral local` o `IDH ↑ ≥ 50 %` durante 2 semanas consecutivas → orden de **inspección larvaria focal + eliminación de criaderos** en el cuadrante (antes del brote clínico), reservando ULV solo cuando se superpongan adultos altos o casos secundarios confirmados.

> **Nota sobre movilidad humana:** incluso con ovitrampas perfectas, *Ae. aegypti* vuela habitualmente solo **50–100 m** (Harrington et al., 2005). La propagación rápida entre barrios y distritos ocurre **casa-a-casa por movimiento humano** —visitas a familiares, amigos y segundas viviendas— como demostró la cohorte de Iquitos (Stoddard et al., 2013, *PNAS*). Por eso, la red entomológica debe cubrir **corredores interdistritales**, no solo manzanas aisladas.

---

## 3. Evaluación crítica del visor actual (`ST-DBSCAN` + regímenes `BWh ↔ FEN`)

### 3.1 Qué está muy bien resuelto (mantener)

- **Guardia epidemiológica `only_georreferenciado: true` (`tipo_code == 0`):** excluir **`44,900` casos referenciales** (EESS/hospitales/centros poblados) y **`13,006` otros** evita falsos megaclústeres sanitarios. La prueba de **Chiclayo (`140101`)** lo demuestra con rigor (`5,577` casos referenciales excluidos; foco máximo de `36` casos/semana en vez de una falsa bomba roja sobre el hospital).
- **Anti-percolación operativa:** limitar clústeres gigantes (`>1,200 m` o `>40 %` del distrito) mediante refinamiento a `100–150 m` produjo **`106` divisiones** (`0` clústeres `>1,200 m`; radio mediano **`180 m`**, P90 **`354 m`**), devolviendo focos accionables a escala de micro-sector/barrio.
- **Capa de límites distritales (`1,826` polígonos INEI):** crucial para la gestión municipal real, porque las brigadas y presupuestos se organizan por jurisdicción distrital.
- **Histéresis de 2 semanas en el detector de régimen:** evita saltos erráticos semana a semana entre `BWh_normal`, `Transicion` y `Brote_FEN`.

### 3.2 Hallazgos críticos detectados en el código y métricas reales

Al revisar [`scripts/solve_spatiotemporal_clusters.py`](../scripts/solve_spatiotemporal_clusters.py) y [`web/data/solver_metrics.json`](../web/data/solver_metrics.json):

1. **Riesgo de sobre-interpretar la "velocidad" de los focos (`speed_m_wk`) como vuelo del mosquito.**  
   Los parámetros actuales (`eps_s` entre `170–250 m`, enlace de tracker hasta `1,800 m`, estado `desplazando` si `speed ≥ 150 m/sem`) arrojan en los datos reales una velocidad **mediana de `105 m/sem`**, **P90 de `351 m/sem`** y **máximo de `1,241 m/sem`**. Para el lector no técnico, una flecha roja de `400 m/sem` sugiere "un enjambre migrando 4 cuadras por semana". Biológicamente, *Ae. aegypti* suele desplazarse `<100 m` en su vida; esos saltos reflejan **movilidad humana casa-a-casa**, **encendido simultáneo de criaderos vecinos** o **corrimiento del centroide por cambio de cobertura de georreferenciación**.
2. **Partición estricta por `didx` (frontera distrital artificial en el solver).**  
   Tanto ST-DBSCAN (línea `1233`) como el tracker `SE t-1 → SE t` (línea `953`) corren **de forma aislada por distrito**. En áreas metropolitanas continuas como **Lima Sur (`Surco–SJM–Chorrillos–VES`)**, **Trujillo (`Trujillo–El Porvenir–Huanchaco`)** o **Chiclayo–Pimentel–La Victoria**, un foco real que cruza una avenida limítrofe queda partido en dos clústeres independientes y pierde su `track_id` si se desplaza al distrito vecino.
3. **Clima departamental sin rezago (lag) y etiqueta `Brote_FEN` ambigua en costa árida.**  
   `climate_2026_weekly.json` usa **22 centroides departamentales** (`ERA5`) evaluados en la **misma semana `SE`** (sin rezago de `2–4` semanas por ciclo huevo→adulto→EIP→síntomas). En regiones heterogéneas (Lima, La Libertad, Áncash, Piura), el centroide puede diferir del litoral. Más importante aún: la regla `epi_surge and (climate_fen or curr >= 30)` etiqueta **`Brote_FEN`** en **Chimbote (`P14d máx = 7.0 mm`)** y **Chao (`T_mean = 21.6 °C`, `P14d = 0.0 mm`)**. Llamar "FEN" a un brote sin lluvia confunde a las autoridades locales sobre la causa ecológica.
4. **Falsa sensación de "zona segura" en distritos con baja georreferenciación (`<50 %`).**  
   Aunque el visor muestra alertas ámbar, un usuario en **Villa El Salvador (`18.1 %` geo)**, **Chiclayo (`24.2 %` geo)**, **Pimentel (`28.8 %` geo)**, **VMT (`32.7 %` geo)**, **Chorrillos (`39.0 %` geo)** o **Surco (`45.7 %` geo)** podría asumir que un barrio sin elipse ST-DBSCAN está "libre de dengue", cuando en realidad **hasta 3 de cada 4 casos no tienen coordenada domiciliaria**.
5. **Un solo `eps_s` por régimen ignora la heterogeneidad morfológica urbana (`k-distance`).**  
   La propia calibración empírica del solver en `solver_metrics.json` muestra que distritos compactos como **Chao (`p75 = 44.9 m`)**, **Moyobamba (`p75 = 65.9 m`)** y **El Porvenir (`p75 = 67.4 m`)** tienen vecinos 3× más cercanos que distritos más extensos como **SJL (`p75 = 191.9 m`)** o **Puente Piedra (`p75 = 169.4 m`)**. Por eso Chao y Chulucanas concentran buena parte de los `106` cortes anti-percolación.
6. **Etiqueta `"apagandose"` engañosa en el corte más reciente (`SE 48–49`).**  
   El tracker marca `"apagandose"` si `cases_delta_pct <= -25 %`, justo el efecto mecánico del rezago de notificación en las últimas 1–2 semanas (`SE 49: −28.9 %` nacional). Un alcalde viendo `"apagandose"` en `SE 49` podría desmovilizar brigadas en pleno ascenso epidémico.

### 3.3 Cinco recomendaciones concretas y accionables para el proyecto

| # | Prioridad | Recomendación | Dónde implementarla | Impacto en salud pública / UX |
|---|---|---|---|---|
| **1** | **Alta** | **Corregir interpretación de vectores y `SE 48–49` (ética comunicacional):** en popups y leyenda, explicar explícitamente que la flecha (`m/sem`) muestra *desplazamiento del foco de casos (movilidad humana + propagación local)*, **no** vuelo directo del mosquito. Añadir badge **`Corte provisional (rezago)`** en las últimas 2 semanas (`se >= ultima_semana - 1`) para suprimir o matizar el estado `"apagandose"`. | `web/js/cluster-layers.js`, `web/index.html` (modal Metodología) | Evita desmovilización prematura de brigadas y mitos sobre "enjambres migrando". |
| **2** | **Alta** | **Separar visualmente los motores de brote (`Brote térmico-hídrico` vs. `Brote pluvial FEN`) e incorporar rezago climático `2–4 sem`:** desdoblar `Brote_FEN` usando `precip_14d` (con lag) vs. `t_mean` (proxy EIP), y migrar de 22 centroides departamentales a **grilla provincial / distrital** (o estaciones SENAMHI). | `scripts/fetch_climate_2026.py`, `scripts/solve_spatiotemporal_clusters.py` | Ayuda a cada municipio a distinguir si debe priorizar **agua almacenada/tapas/larvicidas** vs. **drenaje/lluvias/inservibles**. |
| **3** | **Alta** | **Clustering transdistrital opcional en áreas metropolitanas:** permitir agrupar puntos contiguos sin cortar en el borde del `didx` (asignando cada foco al distrito mayoritario + lista `distritos_involucrados`). Así, con la capa `Límites distritales`, las municipalidades vecinas (ej. Surco–SJM–Chorrillos) ven de inmediato cuándo deben coordinar una **brigada conjunta de frontera**. | `scripts/solve_spatiotemporal_clusters.py`, `web/js/boundary-layers.js` | Elimina particiones artificiales en avenidas limítrofes y fomenta coordinación interdistrital. |
| **4** | **Media** | **Etiquetar incertidumbre de georreferenciación y priorizar control integrado (no solo ULV):** en distritos `<50 %` geo, agregar advertencia en el popup de focos (*"Basado en solo X % de casos con domicilio; pueden existir focos ocultos"*). En la ficha operativa del foco, recomendar primero **inspección larvaria / control focal + comunicación vecinal**, reservando ULV como complemento focalizado. | `web/js/cluster-layers.js`, `web/js/app.js` | Evita decisiones ciegas en distritos como Chiclayo (`24.2 %`), VES (`18.1 %`) o Surco (`45.7 %`). |
| **5** | **Media** | **Calibrar `eps_s` por densidad urbana (`k-distance` local) y preparar la capa `Ovitrampas` (`IPO/IDH`):** usar un `eps_s` base acotado localmente (ej. `clip(100, 220, 1.15 × kdist_p75)`) para reducir dependencia del anti-percolado, y dejar definido el esquema JSON de **ovitrampas semanales** como futura capa predictiva adelantada al mapa de casos. | `scripts/solve_spatiotemporal_clusters.py`, `web/data/` (esquema v2) | Focos más fieles al trazo urbano peruano y hoja de ruta lista para vigilancia anticipativa. |

---

## 4. Glosario operativo para autoridades locales y ciudadanía

- **No se "fumiga por rutina" sin evidencia:** sin eliminar criaderos ni tapar recipientes con agua, el zancudo vuelve en **7–10 días** (huevo → adulto en clima cálido).
- **Qué significa un foco en este mapa:** una concentración de domicilios con casos *notificados y georreferenciados* en las últimas 2–3 semanas; **no** muestra la totalidad de infecciones reales (muchas son leves/asintomáticas o no tienen coordenada domiciliaria).
- **Qué debe priorizar una municipalidad cuando se enciende un foco:**
  1. Inspección y control larvario en un anillo mínimo de **100–200 m** (3–5 manzanas alrededor) y verificación de tanques elevados, cisternas, cilindros, floreros y patios.
  2. Coordinación con la **DIRIS/DIRESA/GERESA** local para vigilar casas renuentes/cerradas y, si cruza frontera distrital, acción conjunta con el distrito vecino.
  3. **Nebulización espacial (ULV)** únicamente según criterio técnico epidemiológico y entomológico, acompañada de sensibilización puerta a puerta y monitoreo de susceptibilidad a insecticidas.
  4. **Inversión sostenida en ovitrampas semanales** en temporada fría/interepidémica para anticipar el pico del verano y no reaccionar tarde.

---

## 5. Referencias científicas y normativas verificadas

1. **MINSA Perú (2023).** *Norma Técnica de Salud N.° 198-MINSA/DIGESA-2023: Vigilancia Entomológica y Control de Aedes aegypti, vector de Arbovirosis y la Vigilancia del Ingreso de Aedes albopictus en el territorio nacional* (Resolución Ministerial N.° 228-2023-MINSA). Estandariza estaciones de ovitrampas e indicadores entomológicos en el país.
2. **Bowman, L. R., Runge-Ranzinger, S., & McCall, P. J. (2014).** Assessing the Relationship between Vector Indices and Dengue Transmission: A Systematic Review of the Evidence. *PLoS Neglected Tropical Diseases*, 8(5), e2848. [DOI / PubMed](https://pubmed.ncbi.nlm.nih.gov/24810901/)
3. **Esu, E., Lenhart, A., Smith, L., & Horstick, O. (2010).** Effectiveness of peridomestic space spraying with insecticide on dengue transmission; systematic review. *Tropical Medicine & International Health*, 15(5), 619–631. [PubMed](https://pubmed.ncbi.nlm.nih.gov/20214764/)
4. **Chan, M., & Johansson, M. A. (2012).** The Incubation Periods of Dengue Viruses. *PLoS ONE*, 7(11), e50972. [PLoS ONE](https://journals.plos.org/plosone/article?id=10.1371/journal.pone.0050972)
5. **Mordecai, E. A., et al. (2017).** Detecting the impact of temperature on transmission of Zika, dengue, and chikungunya using mechanistic models. *PLoS Neglected Tropical Diseases*, 11(4), e0005568. [PubMed](https://pubmed.ncbi.nlm.nih.gov/28448507/)
6. **Harrington, L. C., et al. (2005).** Dispersal of the dengue vector *Aedes aegypti* within and between rural communities. *American Journal of Tropical Medicine and Hygiene*, 72(2), 209–220. [PubMed](https://pubmed.ncbi.nlm.nih.gov/15741559/)
7. **Stoddard, S. T., Forshey, B. M., Morrison, A. C., et al. (2013).** House-to-house human movement drives dengue virus transmission. *Proceedings of the National Academy of Sciences (PNAS)*, 110(3), 994–999 (cohorte en Iquitos, Perú). [PubMed](https://pubmed.ncbi.nlm.nih.gov/23277539/)
8. **Instituto Nacional de Salud (INS) — Perú.** Reportes técnicos y vigilancia de susceptibilidad/resistencia de *Aedes aegypti* a piretroides (`kdr`: `F1534C`, `V1016I`, `V410L`) y seguimiento de susceptibilidad a organofosforados (malatión). *Laboratorio de Referencia Nacional de Entomología, INS / SciELO Salud Pública*.
9. **Organización Panamericana de la Salud (OPS/OMS).** *Estrategia de Gestión Integrada para la prevención y control de las enfermedades arbovirales (EGI-Arbovirosis)* y lineamientos de *Manejo Integrado de Vectores (MIV)* en las Américas. [paho.org](https://www.paho.org/)
10. **Datos del proyecto (2026):** `web/data/distritos_index.json`, `web/data/clusters_2026_weekly.json`, `web/data/solver_metrics.json` y `scripts/solve_spatiotemporal_clusters.py` (corte `SE 01–SE 49`, `2026-01-04` al `2026-12-12`).
