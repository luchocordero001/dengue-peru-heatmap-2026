# Revisión Epidemiológica: Pirámide de Vigilancia del Dengue y Límites de Modelamiento (Perú 2026)

**Autor:** `@epidemiologist` · **Fecha:** 21 de diciembre de 2026 · **Corte analizado:** `2026-SE49` (`2026-01-04` al `2026-12-12`)  
**Fuentes de datos locales inspeccionadas:** `web/data/distritos_index.json` (`170,922` notificados; `166,768` mapeados; `108,862` georreferenciados a domicilio) y `scripts/.cache/climate_2026_weekly.json` (Open-Meteo ERA5, `22` departamentos).

> **Aviso de alcance:** Las cifras de subregistro y factores de expansión corresponden a rangos empíricos de literatura revisada por pares (cohortes prospectivas y estudios multicéntricos en Perú y América Latina). **No** deben aplicarse como un multiplicador fijo sin incertidumbre a un distrito aislado, porque varían según serotipo, inmunidad previa, fase epidémica, acceso a salud y capacidad operativa de notificación.

---

## 1. Pirámide de vigilancia del dengue: fracciones reales

La vigilancia epidemiológica pasiva oficial (NotiWeb / CDC Perú) solo observa la punta visible de un iceberg de transmisión comunitaria. Los eslabones críticos de pérdida se cuantifican a continuación.

### 1.1 Fracción de infectados que presentan síntomas (aparentes vs. inaparentes)

| Contexto / Estudio | Fracción aparente (sintomática) | Fracción inaparente / asintomática | Ratio aparente : inaparente |
|---|---:|---:|---:|
| **Global — Bhatt et al. (2013), *Nature*** | **~24.6 %** (`96 M / 390 M`, IC 95 %: `67–136 M / 284–528 M`) | **~75.4 %** (`~294 M`) | `~1 : 3.1` |
| **Revisión sistemática global — Grange et al. (2014), *Front. Immunol.*** | **10–25 %** | **75–90 %** | `~1 : 3` a `1 : 9` |
| **Cohorte Iquitos, Perú (DENV-3) — Olkowski et al. (2013), *J. Infect. Dis.*** | **~7.1 %** | **~92.9 %** | **`1 : 13`** |
| **Cohorte Iquitos, Perú (DENV-4) — Olkowski et al. (2013), *J. Infect. Dis.*** | **~10.0 %** | **~90.0 %** | **`1 : 9`** |
| **Iquitos, Perú (1999–2005) — Morrison et al. (2010), *PLoS NTD*** | Muy variable según fase epidémica | Dominante en fases tardías / interepidémicas | **`5 : 1`** (inicio de ola DENV-3) hasta **`1 : 24–1 : 40`** (fases tardías) |

**¿De qué depende esta fracción?**
1. **Historia inmunitaria previa (primaria vs. secundaria vs. postsecundaria):**
   - Grange et al. (2014) encontraron que las infecciones primarias y secundarias pueden tener probabilidades similares de ser inaparentes, aunque la infección secundaria eleva marcadamente el riesgo de *enfermedad grave*.
   - En Iquitos, **Olkowski et al. (2013)** demostraron que las infecciones **postsecundarias** (3.ª o 4.ª infección en la vida) tienen un riesgo significativamente menor de enfermedad clínica que las secundarias, por inmunidad cruzada acumulada.
   - **Forshey et al. (2016)** documentaron durante la gran epidemia DENV-2 de Iquitos (2010–2011) que incluso la protección homotípica puede ser **incompleta** 15 años después, permitiendo reinfecciones con enfermedad clínica.
2. **Serotipo y linaje viral (DENV-1 / 2 / 3 / 4):** Diferencias de virulencia y afinidad determinan distintas tasas de manifestación clínica (p. ej., `1:13` en DENV-3 vs. `1:9` en DENV-4 en el mismo entorno de Iquitos).
3. **Fuerza de infección y fase epidémica:** Cuando se introduce un serotipo en una población con baja inmunidad (como ocurrió en la expansión hacia la costa peruana / Lima Sur), aumenta la fracción aparente; en escenarios hiperendémicos o fases avanzadas de onda, predomina la infección inaparente (Morrison et al., 2010).

**Implicancia directa para el control:** Las infecciones inaparentes **no son un callejón sin salida**. **Duong et al. (2015, *PNAS*)** demostraron empíricamente que las personas asintomáticas infectan a *Aedes aegypti* con alta eficiencia y mantienen su movilidad cotidiana; el modelamiento de **ten Bosch et al. (2018, *PLoS Pathogens*)** estima que las infecciones clínicamente inaparentes generan **`~84–88 %` de toda la transmisión** de dengue a los mosquitos.

### 1.2 De los sintomáticos a la notificación pasiva: factores de expansión (*Expansion Factors*)

El **factor de expansión (`EF`)** es el multiplicador entre la incidencia sintomática real (estimada por cohortes activas casa-por-casa) y la incidencia reportada por la vigilancia pasiva oficial (`EF = casos sintomáticos reales / casos notificados`).

- **Búsqueda de atención médica formal:** Según el análisis global de **Shepard et al. (2016, *Lancet Infect. Dis.*, `58.4 M` episodios sintomáticos)**, aproximadamente **`66 %`** de los sintomáticos recibe atención médica formal (`18 %` hospitalizado y `48 %` ambulatorio), mientras que **`~34 %`** se maneja fuera del sistema médico (automedicación / domicilio) y nunca es notificado.
- **Brecha por gravedad (hospitalizados vs. ambulatorios):** En América Latina (**Shepard et al., 2011, *AJTMH***; **Undurraga et al., 2013, *PLoS NTD***), los casos **hospitalizados** tienen subregistro bajo (**`EF = 1.4–3.4`**), mientras que los **ambulatorios** sufren el mayor subregistro (en casos leves/atípicos los multiplicadores pueden superar `10×`–`20×`).
- **Evidencia empírica en Perú y América Latina:**
  - **Iquitos, Perú** (estudios comparativos entre cohorte activa casa-por-casa y vigilancia rutinaria): **`EF` anual promedio de `~5`** para la vigilancia pasiva poblacional (`~20 %` de los sintomáticos captados) y **`~19`** para sitios centinela con confirmación de laboratorio al 100 %.
  - **Cinco países de América Latina** (**Sarti et al., 2016, *Int. J. Infect. Dis.***): la incidencia real en vigilancia activa (ensayos clínicos) fue frecuentemente **`>10×`** superior a la reportada por los sistemas nacionales pasivos.
  - **Managua, Nicaragua** (**Standish et al., 2010, *PLoS NTD***): la cohorte pediátrica detectó **`14×` a `28×`** más casos (media **`21.3×`**) que la vigilancia pasiva nacional.

**Pérdida adicional en el mapa 2026 (geocodificación domiciliaria):**
En nuestros datos oficiales DGE 2026 (`SE 01–SE 49`), de **`170,922` casos notificados**:
- **`166,768` (`97.6 %`)** aparecen en la capa mapeada.
- **`108,862` (`65.3 %` de mapeados / `63.7 %` de notificados)** tienen coordenada domiciliaria (`tipo_code == 0`); los restantes son `referenciales` (`44,900`, `26.9 %` — establecimientos de salud) u `otros` (`13,006`, `7.8 %`).
- Sin embargo, la pérdida es **muy desigual por distrito**: entre los **`189` distritos con `≥100` casos**, **`49` (`25.9 %`)** tienen **`<50 %`** georreferenciado a domicilio. Ejemplos clave:

| Distrito (`ubigeo`) | Casos acum. 2026 | `%` domicilio acum. | `%` domicilio en `SE 48` | Interpretación espacial |
|---|---:|---:|---:|---|
| **Chiclayo** (`140101`) | `9,097` | **`24.2 %`** | **`25.0 %`** (`226 / 905`) | 3 de cada 4 casos caen fuera de punto domiciliario (`5,577` referenciales) |
| **San Juan de Miraflores** (`150133`) | `1,327` | **`46.3 %`** | **`33.2 %`** (`112 / 337`) | Fuerte degradación de geocodificación durante el pico de brote |
| **Santiago de Surco** (`150140`) | `385` | **`45.7 %`** | **`36.5 %`** (`38 / 104`) | Subestimación severa de focos domiciliarios en pleno ascenso `SE 45–48` |
| **El Porvenir** (`130102`) | `8,302` | `80.1 %` | `74.1 %` (`397 / 536`) | Buena cobertura domiciliaria relativa |
| **Chimbote** (`021801`) | `2,535` | `92.3 %` | `96.9 %` (`465 / 480`) | Cobertura sobresaliente |
| **Iquitos** (`160101`) | `332` | `84.3 %` | `97.1 %` (`33 / 34`) | Cobertura alta |

*(También se observan brechas agudas a nivel departamental en `LAMBAYEQUE`: `34.8 %` geo en `29,372` mapeados, y `LIMA`: `59.3 %` geo en `22,174` mapeados).*

### 1.3 Cascada real: de cada 100 infecciones en la comunidad, cuántas llegan como punto domiciliario al mapa

| Etapa de la cascada | Escenario A: Hiperendémico / ola avanzada (Iquitos; 10 % sint., EF=5–10) | Escenario B: Central Perú / global (Bhatt; 25 % sint., EF=5) | Escenario C: Brote agudo / alerta alta (25 % sint., EF=3) |
|---|---:|---:|---:|
| **1. Infecciones reales totales** | `100` | `100` | `100` |
| **2. Sintomáticos (aparentes)** | `10` | `25` | `25` |
| **3. Buscan atención médica formal** (~66 %; Shepard 2016) | `6.6` | `16.5` | `16.5` |
| **4. Diagnosticados y notificados** (NotiWeb / vigilancia pasiva) | **`1.0–2.0`** | **`5.0`** | **`8.3`** |
| **5. Mapeados en DGE 2026** (`97.6 %` de notificados) | `1.0–2.0` | `4.9` | `8.1` |
| **6a. Punto domiciliario — Nacional (`65.3 %` geo)** | **`0.6–1.3`** | **`3.2`** | **`5.3`** |
| **6b. Punto domiciliario — Surco / SJM (`~33–37 %` geo en SE 48)** | `0.3–0.7` | **`1.6–1.8`** | `2.7–3.0` |
| **6c. Punto domiciliario — Chiclayo (`24.2 %` geo)** | `0.2–0.5` | **`1.2`** | `2.0` |

**Lectura operativa:** Bajo el escenario central (B), **por cada `1` punto domiciliario visible en el mapa nacional existen aproximadamente `~31` infecciones reales en la comunidad** (rango plausible considerando incertidumbre biológica y de vigilancia: **`19` a `160` infecciones reales por punto** a escala nacional). En distritos con baja geocodificación como **Chiclayo (`24.2 %`)**, un solo punto domiciliario puede representar **`~80+` infecciones reales** en su entorno comunitario.

*(Nota sobre el extremo de Iquitos: en olas con `1:13` DENV-3 [~7.1 % sintomáticos] y `EF = 5`, solo `~0.9` puntos domiciliarios aparecen por cada 100 infecciones; si el foco está en brote inicial con alta detección clínica, la fracción sube hacia el Escenario C).*

---

## 2. ¿Es posible modelar y predecir la curva epidémica 2026?

### 2.1 Diagnóstico de la serie real semanal 2026 (`SE 01–SE 49`)

La curva nacional muestra tres fases claras:
1. **Estacionalidad moderada (`SE 01–SE 29`):** asciende de `428` (`SE 01`) a meseta `~1,480–1,830` casos/semana (`SE 15–SE 29`).
2. **Aceleración sostenida (`SE 30–SE 48`):** pasa de `1,650` (`SE 30`) a **`17,725` (`SE 48`)**. Entre `SE 40` (`4,591`) y `SE 48` (`17,725`), la tasa media de crecimiento fue **`+18.4 % / semana`**, equivalente a un **tiempo de duplicación de `4.1 semanas` (`28.7 días`)**.
   - **Epicentro emergente Lima (`SE 42–SE 48`):** `431 → 602 → 1,011 → 1,461 → 2,127 → 2,954 → 4,251` (**`+46.4 % / semana`**, **duplicación cada `1.82 semanas` / `12.7 días`**).
3. **Caída aparente en `SE 49` (`17,725 → 12,604`, `−28.9 %`):** **no debe interpretarse como fin o pico del brote.**

#### Evidencia de *right-truncation* (rezago de notificación) en `SE 48 → SE 49`

| Departamento | `SE 46` | `SE 47` | `SE 48` | `SE 49` (provisional) | Variación `SE 48→49` |
|---|---:|---:|---:|---:|---:|
| **Lambayeque** | `3,032` | `2,979` | `2,784` | `1,276` | **`−54.2 %`** |
| **La Libertad** | `3,159` | `3,249` | `2,778` | `1,526` | **`−45.1 %`** |
| **Ucayali** | `413` | `462` | `478` | `301` | **`−37.0 %`** |
| **Piura** | `2,659` | `2,589` | `2,637` | `1,852` | **`−29.8 %`** |
| **Tumbes** | `431` | `408` | `490` | `344` | **`−29.8 %`** |
| **Áncash** | `854` | `1,138` | `1,141` | `864` | **`−24.3 %`** |
| **Loreto** | `531` | `610` | `644` | `511` | **`−20.7 %`** |
| **Lima** | `2,127` | `2,954` | `4,251` | `3,638` | **`−14.4 %`** |
| **Madre de Dios** | `229` | `261` | `111` | `122` | `+9.9 %` |

La caída simultánea y generalizada exclusivamente en la última semana cerrada (`SE 49`) —incluso en **Lima**, que venía creciendo `+46 %/semana`, y en distritos en pleno ascenso exponencial como **SJM (`230 → 337 → 201`)**— es la firma clásica de **truncamiento por la derecha (*right-truncation*)**: retraso administrativo, diagnóstico y de geocodificación entre inicio de síntomas y consolidación en NotiWeb. En sistemas análogos como **InfoDengue** en Brasil (**Bastos et al., 2019**), `<50 %` de los casos entra en la primera semana y `<75 %` antes de las cuatro semanas.

#### Señal climática real en `climate_2026_weekly.json` (advertencia crítica costa vs. selva)

Correlación lineal exploratoria de Pearson entre clima en `t - lag` (`0–8` semanas) y `log(notificados(t) + 1)` en `SE 01–SE 48`:

| Región | `T` media `SE 21–39` → `SE 40–49` | Lluvia acum. 2026 | Mejor `r(T)` y rezago | Mejor `r(rain_14d)` y rezago |
|---|---:|---:|---:|---:|
| **Loreto** (selva) | `25.9 → 27.1 °C` | `2,568 mm` | **`+0.71` (lag `7 sem`)** | `−0.48` (lag `7 sem`) |
| **Ucayali** (selva) | `25.5 → 26.8 °C` | `3,128 mm` | **`+0.67` (lag `7 sem`)** | `+0.36` (lag `0 sem`) |
| **Áncash** (costa `BWh`) | `22.1 → 25.7 °C` | `96 mm` | **`+0.50` (lag `0 sem`)** | `−0.40` (lag `8 sem`) |
| **La Libertad** (costa `BWh`) | `21.7 → 24.6 °C` | `237 mm` | `+0.29` (lag `0 sem`) | **`−0.65` (lag `3 sem`)** |
| **Lima** (costa `BWh`) | `20.8 → 24.3 °C` | `189 mm` | `−0.11` (lag `0 sem`) | **`−0.49` (lag `5 sem`)** |
| **Lambayeque** (costa) | `24.3 → 27.0 °C` | `458 mm` | `−0.36` (lag `8 sem`) | `−0.50` (lag `7 sem`) |
| **Piura** (costa norte) | `25.7 → 26.9 °C` | `949 mm` | `−0.18` (lag `8 sem`) | `−0.27` (lag `5 sem`) |

**Hallazgo clave:** En la **selva** (`Loreto`, `Ucayali`) la temperatura muestra una señal positiva rezagada fuerte (`r ≈ +0.67–0.71`, lag `7 sem`). En la **costa árida (`BWh`)**, la correlación cruda con **lluvia es negativa (`−0.40` a `−0.65`)** porque los brotes de `SE 40–48` coinciden con el **calentamiento primaveral seco** (`+3.5 °C` en Lima y Áncash entre `SE 21–39` y `SE 40–49`), donde los criaderos dependen del **almacenamiento doméstico de agua** y no de la lluvia local. *Un modelo climático genérico basado en precipitación fallaría en la costa peruana.*

---

### 2.2 Evaluación honesta: qué SÍ y qué NO se puede modelar

| Horizonte | Viabilidad | Métodos recomendados | Incertidumbre y límites reales |
|---|---|---|---|
| **Nowcasting (`SE 48–49`, últimas `1–2` semanas)** | **Alta** (si se guardan *snapshots* semanales) | Triángulo de rezago (*run-off triangle*) con modelos bayesianos jerárquicos (**Bastos et al., 2019** / **InfoDengue**; **McGough et al., 2020 — `NobBS`**). | **Límite actual:** la API pública del visor DGE entrega corte acumulado sin `fecha_notificación` por fila. Mientras no se archiven *snapshots* semanales propios (`t = SE 49, 50, 51…`) para medir cuánto se "rellena" cada semana pasada, **solo se puede marcar `SE 48–49` como provisionales** (o usar una banda conservadora basada en el rezago histórico una vez reunidas `≥6–8` semanas de *snapshots*). |
| **Corto plazo (`2–4` semanas adelante)** | **Moderada** (útil para alerta táctica) | (1) **`R_t` efectivo** (*EpiEstim*, **Cori et al., 2013**) usando intervalo serial dependiente de temperatura (`~15–20 días`, **Chan & Johansson, 2012**; **Siraj et al., 2017**). (2) **GAM / DLNM / ARIMAX negativo-binomial** con `tmean` y `tmin` rezagados `2–6` sem (y lluvia solo donde aplique régimen pluvial). (3) **Ensamble probabilístico** (cuantiles `P10–P50–P90`). | Con un solo año (`49` puntos), los modelos complejos se sobreajustan fácilmente. Como referencia exploratoria sobre la serie cruda nacional (intervalo generacional `~2.5 sem`), el `R_t` proxy subió de **`1.24` (`SE 38`) a `1.67` (`SE 45`)** y **`1.47` (`SE 47`)**; la caída aparente a `0.81` en `SE 49` es un artefacto del rezago. Debe calcularse **solo sobre semanas consolidadas o corregidas por *nowcasting***. |
| **Mediano plazo (`>4–6` semanas, pico y fecha exacta del pico)** | **Baja / NO confiable** | Solo escenarios cualitativos de sensibilidad (no predicciones puntuales). | En el **Dengue Forecasting Project** (**Johansson et al., 2019, *PNAS***; `16` equipos, `8` temporadas en **Iquitos** y San Juan), la habilidad temprana fue **muy baja**, fue **peor en las epidemias más severas**, y los modelos autorreportados/simples superaron en promedio a los modelos climáticos complejos. Sin **(a) inmunidad por serotipo (`DENV-1/2/3/4`)**, **(b) densidad vectorial (ovitrampas)**, **(c) movilidad humana** e **(d) intervenciones de control**, ningún modelo puede predecir cuándo se agota la población susceptible o si un nuevo serotipo reiniciará la curva. |

---

## 3. Propuesta de módulo realista y científicamente honesto para este proyecto

Se propone implementar una fase ligera (`scripts/forecast_short_term.py` → `web/data/forecast_2026.json`) con **cuatro componentes estrictos**:

1. **Archivo de *snapshots* semanales (habilitador de *nowcasting*):**
   - El workflow `.github/workflows/weekly-update.yml` guarda cada lunes un pequeño JSON histórico (`data/snapshots/YYYY-SEXX_counts.json`, ~5 KB por semana: `departamento × SE × notificados/geo`).
   - Tras `6–8` lunes consecutivos, se calibra automáticamente el triángulo de rezago empírico por departamento para corregir `SE t` y `SE t-1` (**estilo InfoDengue / NobBS**). *Antes de contar con esos snapshots, no inventar una corrección: mostrar `SE 49` con etiqueta `"provisional (rezago)"`.*
2. **Estimador `R_t` regional (`EpiEstim` simplificado en Python/SciPy):**
   - **Entradas:** serie semanal consolidada (excluyendo `SE t` provisional mientras no exista *nowcast*) por departamento y nacional; intervalo serial Gamma parametrizado por `tmean` regional (**Chan & Johansson, 2012**: EIP `15 d` a `25 °C`, `6.5 d` a `30 °C`; IIP `~5.9 d`).
   - **Salidas:** `R_t` mediano e **intervalo creíble 90 %** para `SE 04..SE(t-1)`.
3. **Ensamble de pronóstico a corto plazo (`+1 a +4 semanas`, no más):**
   - Combina **(i) modelo base autorregresivo negativo-binomial** (referencia obligada según Johansson et al., 2019) + **(ii) GLM/GAM suave con `tmean` rezagado `2–6` sem** (y `rain_14d` **únicamente** en macro-región pluvial/Selva, nunca forzado en costa `BWh`).
   - **Salidas:** bandas probabilísticas **`P10 / P50 / P90`** (nunca una sola línea determinista), evaluadas semanalmente con *rolling backtest* (`CRPS` / cobertura del intervalo 80–90 %).
4. **Reglas obligatorias de honestidad visual en la UI:**
   - Sombreado gris/rayado en las últimas `1–2` semanas: **`"Datos provisionales — rezago de notificación"`**.
   - **Prohibido** publicar predicciones de pico estacional o curvas a `>4 semanas` con apariencia de certeza.
   - **Advertencia explícita:** `R_t` y las proyecciones operan sobre **casos notificados**, no sobre infecciones totales en la comunidad; un descenso de `R_t` aparente en `SE 48–49` no autoriza suspender medidas de control larvario ni vigilancia.

---

## 4. Párrafo breve listo para el modal de Metodología del visor

> **Subregistro y rezago de notificación:** Los puntos del mapa muestran únicamente casos sintomáticos **notificados** a la vigilancia pasiva del CDC Perú / MINSA y con coordenada domiciliaria válida (`65.3 %` nacional en 2026; `<50 %` en distritos como Chiclayo, SJM o Surco). Según estudios de cohorte en Perú (Iquitos) y América Latina, **`75–90 %` de las infecciones son inaparentes/asintomáticas** y solo una fracción de los sintomáticos llega a notificarse (factores de expansión típicos **`~5×`**, rango `3–10×`), por lo que `1` punto domiciliario representa del orden de **`~20–160` infecciones reales** (aprox. **`~31`** en el escenario central nacional). Además, las últimas `1–2` semanas (p. ej. **`SE 48 → SE 49`**: `17,725 → 12,604`, `−28.9 %`) son **provisionales por rezago de notificación** y no indican necesariamente el fin o descenso del brote.

---

## 5. Referencias verificadas

1. **Bhatt, S., Gething, P. W., Brady, O. J., et al. (2013).** *The global distribution and burden of dengue.* **Nature**, 496(7446), 504–507. (`390 M` infecciones/año; `96 M` aparentes).
2. **Grange, L., Simon-Loriere, E., Sakuntabhai, A., Gresh, L., Paul, R., & Harris, E. (2014).** *Epidemiological risk factors associated with high global frequency of inapparent dengue virus infections.* **Frontiers in Immunology**, 5, 280. (`75–90 %` inaparentes).
3. **Morrison, A. C., Minnick, S. L., Rocha, C., Forshey, B. M., Stoddard, S. T., Getis, A., et al. (2010).** *Epidemiology of dengue virus in Iquitos, Peru 1999 to 2005: interepidemic and epidemic patterns of transmission.* **PLoS Neglected Tropical Diseases**, 4(5), e670. (Ratios dinámicos `5:1` hasta `1:24–1:40`).
4. **Olkowski, S., Forshey, B. M., Morrison, A. C., Rocha, C., Vilcarromero, S., Halsey, E. S., et al. (2013).** *Reduced risk of disease during postsecondary dengue virus infections.* **The Journal of Infectious Diseases**, 208(6), 1026–1033. (`doi:10.1093/infdis/jit273`; ratios Iquitos `DENV-3: 1:13`, `DENV-4: 1:9`).
5. **Forshey, B. M., Reiner, R. C., Olkowski, S., Morrison, A. C., Espinoza, A., Long, K. C., et al. (2016).** *Incomplete protection against dengue virus type 2 re-infection in Peru.* **PLoS Neglected Tropical Diseases**, 10(2), e0004398.
6. **Duong, V., Lambrechts, L., Paul, R. E., et al. (2015).** *Asymptomatic humans transmit dengue virus to mosquitoes.* **PNAS**, 112(47), 14688–14693.
7. **ten Bosch, Q. A., Clapham, H. E., Lambrechts, L., et al. (2018).** *Contributions from the silent majority dominate dengue virus transmission.* **PLoS Pathogens**, 14(5), e1006965. (`84–88 %` transmisión desde inaparentes).
8. **Shepard, D. S., Coudeville, L., Halasa, Y. A., Zambrano, B., & Dayan, G. H. (2011).** *Economic impact of dengue illness in the Americas.* **American Journal of Tropical Medicine and Hygiene**, 84(2), 200–207. (EF hospitalizados `1.4–3.4`).
9. **Shepard, D. S., Undurraga, E. A., Halasa, Y. A., & Stanaway, J. D. (2016).** *The global economic burden of dengue: a systematic analysis.* **The Lancet Infectious Diseases**, 16(8), 935–941. (`58.4 M` sintomáticos; `18 %` hosp., `48 %` ambulatorio, `34 %` sin atención médica formal).
10. **Undurraga, E. A., Halasa, Y. A., & Shepard, D. S. (2013).** *Use of expansion factors to estimate the burden of dengue in Southeast Asia: a systematic analysis.* **PLoS Neglected Tropical Diseases**, 7(2), e2056.
11. **Sarti, E., L'Azou, M., Mercado, M., et al. (2016).** *A comparative study on active and passive epidemiological surveillance for dengue in five countries of Latin America.* **International Journal of Infectious Diseases**, 44, 44–49.
12. **Standish, K., Kuan, G., Avilés, W., Balmaseda, A., & Harris, E. (2010).** *High dengue case capture rate in four years of a cohort study in Nicaragua compared to national surveillance data.* **PLoS Neglected Tropical Diseases**, 4(3), e633. (`14–28×`, media `21.3×`).
13. **Bastos, L. S., Economou, T., Gomes, M. F. C., Villela, D. A. M., Coelho, F. C., Cruz, O. G., Stoner, O., Bailey, T., & Codeço, C. T. (2019).** *A modelling approach for correcting reporting delays in disease surveillance data.* **Statistics in Medicine**, 38(22), 4363–4377. (`doi:10.1002/sim.8303`; base de *nowcasting* en InfoDengue).
14. **McGough, S. F., Johansson, M. A., Lipsitch, M., & Menzies, N. A. (2020).** *Nowcasting by Bayesian Smoothing: A flexible, generalizable model for real-time epidemic tracking.* **PLoS Computational Biology**, 16(4), e1007735. (`NobBS`, validado en dengue Puerto Rico).
15. **Cori, A., Ferguson, N. M., Fraser, C., & Cauchemez, S. (2013).** *A new framework and software to estimate time-varying reproduction numbers during epidemics.* **American Journal of Epidemiology**, 178(9), 1505–1512. (`EpiEstim`).
16. **Chan, M., & Johansson, M. A. (2012).** *The incubation periods of dengue viruses.* **PLoS ONE**, 7(11), e50972. (EIP `15 d` a `25 °C`, `6.5 d` a `30 °C`; IIP `~5.9 d`).
17. **Siraj, A. S., Oidtman, R. J., Huber, J. H., Kraemer, M. U. G., Brady, O. J., Johansson, M. A., & Perkins, T. A. (2017).** *Temperature modulates dengue epidemic growth rates through its effects on reproduction numbers and generation intervals.* **PLoS Neglected Tropical Diseases**, 11(7), e0005797.
18. **Johansson, M. A., Apfeldorf, K. M., Dobson, S., et al. (2019).** *An open challenge to advance probabilistic forecasting for dengue epidemics.* **PNAS**, 116(48), 24268–24274. (Dengue Forecasting Project: Iquitos y San Juan).
19. **Stoddard, S. T., Wearing, H. J., Reiner, R. C. Jr., et al. (2014).** *Long-term and seasonal dynamics of dengue in Iquitos, Peru.* **PLoS Neglected Tropical Diseases**, 8(7), e3003.
