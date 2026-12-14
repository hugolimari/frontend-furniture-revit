# Plan Maestro "Next Level" — MuebleGen Revit Studio

> **Propósito:** Definir la hoja de ruta completa para evolucionar **MuebleGen** de un generador web de scripts pyRevit a una plataforma integral de diseño paramétrico BIM, carpintería/fabricación y composición de espacios.
>
> **Reglas de arquitectura innegociables:**
> 1. Mantener `frontend/src/core/` **100 % puro** en TypeScript (sin React, Three.js ni DOM, validado con `tsconfig.core.json` y `purity.test.ts`).
> 2. Conservar el funcionamiento **100 % cliente / offline-friendly** para toda la aplicación web base; cualquier integración local (`revit-bridge/`) o en la nube (`cloud-rfa/`) vivirá desacoplada en su propia carpeta y será estrictamente opcional.
> 3. Al cerrar cada parte, validar con:
>    `npm run typecheck && npm test && npm run build` (y `npm run test:e2e` a partir de la Parte 1) dentro de `frontend/`.

---

## Estrategia de Ejecución: ¿Mismo chat o chats separados?

**Recomendación firme: 1 chat nuevo y limpio por cada Parte** (y dividir en sub-chats `A/B` en las partes marcadas como *XL*).

### Por qué NO hacerlo todo en un solo chat
- Este plan abarca 12 bloques con dominios muy distintos (Playwright/CI, Revit API/IronPython, algoritmos de Nesting 2D, generación PDF, shaders/PBR, OpenBIM/IFC, geometría 3D avanzada, compilador de expresiones, compositor multi-mueble y pulido/empaquetado v1.0).
- En un solo chat el contexto se saturaría rápidamente, aumentando el riesgo de decisiones inconsistentes, diffs gigantes difíciles de revisar y regresiones cruzadas.
- Ya comprobaste con `improvements_plan.md` (Partes 1 a 6 completadas con 82 tests en verde) que el flujo **1 Parte = 1 Chat = 1 Commit/PR limpio** mantiene la calidad alta.

### Regla práctica de agrupación
- **Partes S / M (1 chat cada una):** Partes 1, 2, 3, 5, 6, 7, 11, 12.
- **Partes L / XL (1 chat o dividir en sub-partes A/B):**
  - **Parte 4** (Puente Revit): `4A` protocolo + receptor pyRevit local / `4B` integración UI web.
  - **Parte 8** (Motor 3D `sweep`/`revolve`/`void`): `8A` núcleo + sanitizer + Revit kernel / `8B` Three.js + exportadores + plantillas.
  - **Parte 9** (Creador de plantillas propias): `9A` esquema `CustomTemplateSpecV1` + parser seguro + `repeat` / `9B` editor visual en UI.
  - **Parte 10** (Compositor de ambientes): `10A` escena multi-mueble + muros + colisiones / `10B` exportación en lote `.zip` + BOM consolidado.

---

## Mapa General y Estado

| Parte | Fase | Enfoque principal | Tamaño | Dependencias | Estado |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **Parte 1** | Fase 1: Base & BIM Pro | Higiene del repo, `README.md`, `.gitattributes`, CI GitHub Actions y suite E2E Playwright | M | Ninguna | `[x] Completada` |
| **Parte 2** | Fase 1: Base & BIM Pro | Revit 2024–2027 Pro: Parámetros de Material editables, Reference Planes fuertes y Punto de Inserción | M | Ninguna | `[x] Completada` |
| **Parte 3** | Fase 1: Base & BIM Pro | BIM Avanzado: Shared Parameters, Clasificación/Costo, Multi-Tipo y Conectores MEP | L | Parte 2 | `[x] Completada` |
| **Parte 4** | Fase 1: Base & BIM Pro | Puente Directo Web ↔ Revit ("Enviar a Revit en 1 clic" vía JSON `ModelIR` seguro) | L | Parte 2 | `[x] Completada` |
| **Parte 5** | Fase 2: Carpintería & Producto | Optimizador de Corte 2D (Nesting), Tapacantos, Herrajes y Presupuestador | L | Ninguna | `[x] Completada` |
| **Parte 6** | Fase 2: Carpintería & Producto | Ficha Técnica PDF Multipágina y Links Compartibles por URL sin backend | M | Parte 5 (opcional para incluir planchas) | `[x] Completada` |
| **Parte 7** | Fase 2: Carpintería & Producto | Catálogo Visual con miniaturas, Visor 3D Presentación (PBR procedural) y Export `.ifc` + `.usdz` | L | Ninguna | `[x] Completada` |
| **Parte 8** | Fase 3: Motor & Espacios | Motor 3D más allá del 2.5D: Rotaciones 3D, `sweep`, `revolve`, `blend` y `void` | XL | Parte 2 | `[x] Completada` |
| **Parte 9** | Fase 3: Motor & Espacios | Creador Visual de Plantillas Propias (`CustomTemplateSpecV1` + parser seguro + `repeat`) | XL | Ninguna (mejor tras Parte 8) | `[x] Completada` |
| **Parte 10** | Fase 3: Motor & Espacios | Compositor de Ambientes Multi-Mueble (muros, circulaciones, export `.zip` y BOM global) | XL | Parte 5 y Parte 7 recomendadas | `[x] Completada` |
| **Parte 11** | Fase 4: Pulido v1.0 & Ecosistema | Pulido v1.0 100 % offline: Drag 3D en ambiente, Undo/Redo (`Ctrl+Z`/`Ctrl+Y`), Auto-distribuidor determinista sin IA, Code-Splitting y `README.md` final | M | Parte 10 | `[x] Completada` |
| **Parte 12** | Fase 4: Pulido v1.0 & Ecosistema | *(Opcional SaaS)* Generador `.rfa` directo en la nube (Autodesk Platform Services) | XL | Parte 3 | `[ ] Opcional` |

---

## Fase 1 — Consolidación, Calidad y BIM Profesional en Revit

### Parte 1 — Higiene del Repositorio, Documentación, CI y Playwright E2E
> *Cierra la Parte 7 pendiente de `improvements_plan.md` y deja la base blindada antes de crecer.*

**Objetivo:** Eliminar deuda técnica operativa, evitar regresiones en navegador real y presentar el repositorio de forma profesional en GitHub.

**Alcance:**
- Revisar y commitear de forma ordenada los cambios locales pendientes (actualmente 26 archivos modificados).
- Crear `frontend/.gitattributes` fijando `text=auto eol=lf` (crítico en Windows para diffs limpios y scripts `.py` en LF).
- Crear `frontend/README.md` completo (propuesta de valor, arquitectura de capas, catálogo de 13 plantillas, guía rápida Revit, comandos de desarrollo y tests).
- Sincronizar encabezados y estado en `frontend/docs/designs/improvements_plan.md` y `frontend/docs/designs/future_roadmap.md`.
- Configurar `.github/workflows/ci.yml` ejecutando `npm ci`, `npm run typecheck`, `npm test`, `npm run build` y `npm run test:e2e`.
- Instalar `@playwright/test` y crear `frontend/e2e/` con los 5 flujos críticos:
  1. Smoke WebGL (`<canvas>` con tamaño > 0, cero `pageerror` / `console.error`).
  2. Cambio entre plantillas y vistas (`Iso`, `Planta`, `Frente`, `Posterior`, `Lateral`, `Encuadrar`).
  3. Edición manual libre + límites físicos con aviso de clamping + recarga (`localStorage`).
  4. Ciclo completo de Preset `.json` + cambio de idioma `ES/EN` y unidades `m/mm`.
  5. Inspección estructural del `.py` descargado (decodificación de `PAYLOAD_B64` a JSON válido) y descargas `.svg`/`.dxf`/`.csv`.

**Criterios de aceptación:**
1. `git status` limpio y `CI` en verde.
2. Los 5 tests E2E corren de forma determinista sobre `vite preview`.

---

### Parte 2 — Revit 2024–2027 Pro: Parámetros de Material, Reference Planes Fuertes y Punto de Inserción

**Objetivo:** Hacer que las familias `.rfa` generadas se comporten como familias nativas de estudio BIM moderno desde Revit 2024 hasta 2027.

**Alcance:**
- **Soporte oficial Revit 2024–2027:** Actualizar validación/mensajes en `revitKernelTemplate.ts`, `rftGuide.ts` y textos UI (la API 64-bit `SpecTypeId`, `GroupTypeId`, `ElementId.Value` cubre Revit 2024, 2025, 2026 y 2027).
- **Parámetros de Material editables:** En `revitKernelTemplate.ts`, crear un `FamilyParameter` por cada `MaterialSpec` (`GroupTypeId.Materials`, `SpecTypeId.Reference.Material`, Tipo por defecto), asignar su material inicial en el tipo actual y asociar `MATERIAL_ID_PARAM` de cada extrusión mediante `fm.AssociateElementParameterToFamilyParameter(...)`.
- **Planos de Referencia fuertes (`StrongReference`):** Crear `ReferencePlane` envolventes (Izquierda, Derecha, Frente, Fondo, Superior) a partir de `activeBounds` con `IsReference = StrongReference` para poder alinear (`AL`) y acotar (`DI`) el mueble en proyectos `.rvt`.
- **Punto de Inserción (`originMode`):** Añadir opción en `WorkspacePresetV1` y `ModelIR` (`'corner' | 'back-center' | 'center'`) con desplazamiento determinista en `src/core/` (reflejado en el visor 3D respecto a la tríada `(0,0,0)`, en Revit, en DXF y en SVG).

**Criterios de aceptación:**
1. En el `.py` generado, toda extrusión enlaza `MATERIAL_ID_PARAM` a un parámetro de material de la familia.
2. Existen `ReferencePlane` perimetrales con `StrongReference` sin duplicarse si se re-ejecuta.
3. Cambiar `originMode` mueve el mueble respecto al origen `(0,0,0)` en WebGL, Revit y DXF con paridad exacta.

---

### Parte 3 — Estándar BIM Avanzado: Shared Parameters, Clasificación/Costo, Multi-Tipo y Conectores MEP

**Objetivo:** Habilitar tablas de planificación (Schedules), variantes múltiples en un solo `.rfa` y coordinación MEP real.

**Alcance:**
- **Metadatos BIM extendidos:** Añadir `manufacturer`, `modelCode`, `keynote`, `classificationCode` (OmniClass/Uniclass), `unitCost` y `url` en `IdentityOverride` / `ModelIR` mapeados a sus `BuiltInParameter` en Revit (`ALL_MODEL_MANUFACTURER`, `ALL_MODEL_MODEL`, `KEYNOTE_PARAM`, `ALL_MODEL_COST`, `ALL_MODEL_URL`).
- **Shared Parameters opcionales:** Generador puro `exportSharedParametersTxt()` con GUIDs deterministas por nombre de parámetro `MuebleGen_*` y modo opcional en el kernel para enlazar `Info_*` como Shared Parameters cuando el usuario suministra la ruta del archivo `.txt`.
- **Multi-Tipo en un mismo `.rfa`:** Permitir guardar una lista de variantes de tipo (`typeVariants`: nombre de tipo + toggles `Yes/No` + acabados/materiales + identidad) para que el kernel cree todos los `FamilyType` en una sola ejecución.
- **Conectores MEP (`MepConnectorSpec`):** Extender `ModelIR` con `connectors?: MepConnectorSpec[]` (`cold_water`, `hot_water`, `sanitary`, `electrical`, `data`, posición XYZ, normal y diámetro/voltaje). Emitirlos en `lavamanos`, `cocina_modular`, `isla_cocina` y `estacion_trabajo`; generar `ConnectorElement.CreatePipeConnector` / `CreateElectricalConnector` en Revit y mostrar marcadores opcionales en el visor 3D.

**Criterios de aceptación:**
1. Exportación determinista de `MuebleGen_SharedParameters.txt` y tests unitarios de multi-tipo y conectores.
2. Los conectores MEP aparecen en los puntos exactos de desagüe/alimentación/tomas en el visor y en el kernel Python.

---

### Parte 4 — Puente Directo Web ↔ Revit ("Enviar a Revit en 1 clic")

**Objetivo:** Eliminar la fricción manual de copiar/pegar `.py` permitiendo enviar y actualizar familias directamente en Revit con un botón.

**Alcance:**
- **Subproyecto desacoplado `revit-bridge/`:**
  - Mini-extensión pyRevit (o Add-in C# ligero) con un botón **"MuebleGen Live Bridge"** que levanta un servidor HTTP local en `127.0.0.1:<puerto>` con token de sesión local y CORS restringido al origen autorizado.
  - **Seguridad por diseño (cero RCE):** El puente **nunca** ejecuta Python recibido por red. Solo acepta JSON `ModelIR` validado contra esquema y ejecuta el kernel estático embebido localmente en Revit.
  - Acciones soportadas:
    1. Generar familia en documento `.rfa` activo.
    2. Crear `.rfa` en segundo plano a partir de la `.rft` configurada, guardarlo en carpeta del proyecto y cargarlo/actualizarlo directamente en el `.rvt` abierto (`LoadFamily` con `IFamilyLoadOptions`).
- **Integración UI en `frontend/`:**
  - Indicador discreto de conexión en `TopBar` / `ExportModal` + botón **"Enviar a Revit"** (y configuración de puerto/token en modal).
  - El flujo tradicional de descarga `.py` permanece intacto cuando el puente no está activo.

**Criterios de aceptación:**
1. Validación estricta del payload JSON en el puente (rechaza payloads malformados o tokens inválidos).
2. La web detecta disponibilidad del puente sin errores molestos en consola cuando está apagado.

---

## Fase 2 — Carpintería, Fabricación y Experiencia de Producto

### Parte 5 — Optimizador de Corte de Tableros (Nesting 2D), Tapacantos y Presupuestador

**Objetivo:** Convertir MuebleGen en una herramienta indispensable también para carpinteros, fabricantes de mobiliario a medida y cotización rápida.

**Alcance:**
- **Núcleo puro `src/core/nesting/`:**
  - Catálogo editable de planchas comerciales (ej. `2440×1220 mm`, `2750×1830 mm`, `2150×2440 mm`), espesor de disco (`kerf`, default `4 mm`), margen de refilado perimetral (`trim`, default `10 mm`) y respeto de dirección de veta por material.
  - Algoritmo determinista de **Nesting 2D** (MaxRects / Guillotine) agrupando piezas de rol `panel` por material y espesor.
  - Métricas calculadas: cantidad de planchas por material/espesor, % de aprovechamiento, % de desperdicio y coordenadas exactas de cada pieza en cada plancha.
- **Tapacantos (Edge Banding) y Herrajes:**
  - Inferir o declarar caras visibles con canto por plantilla/pieza (`edgeBanding`: largo 1/2, ancho 1/2 en `0.45 mm` o `2 mm`), sumando metros lineales totales + margen de merma.
  - Conteo automático de herrajes desde los roles `hardware` y parámetros (tiradores, bisagras estimadas por puerta, correderas por cajón).
- **Presupuestador rápido + Vista UI:**
  - Nueva pestaña o modal **"Corte y Costos"** con precios unitarios editables (persistidos en `localStorage`), visualización SVG interactiva de las planchas cortadas y exportación CSV/SVG de plano de corte.

**Criterios de aceptación:**
1. Ninguna pieza se solapa ni se sale del área útil de la plancha (verificado por tests unitarios en `src/core/__tests__/nesting.test.ts`).
2. Respeta rotación permitida/bloqueada según dirección de veta.

---

### Parte 6 — Ficha Técnica / Dossier PDF Multipágina y Links Compartibles por URL

**Objetivo:** Permitir entregar documentación profesional lista para cliente/taller en 1 clic y compartir configuraciones por enlace sin backend.

**Alcance:**
- **Ficha Técnica PDF (`src/services/pdfDossier.ts`, carga diferida con `import()`):**
  - Captura de alta resolución del visor 3D (vista isométrica limpia).
  - Inserción vectorial/HD de planta y alzados acotados desde `exportDrawingSvg.ts`.
  - Tabla de identidad BIM, lista de acabados (con muestra de color), resumen de despiece BOM y resumen de planchas (si Parte 5 está activa).
  - Cajetín/membrete configurable (nombre del estudio, proyecto, código de mueble, fecha, notas).
- **Links compartibles sin backend (`src/services/urlShare.ts`):**
  - Botón **"Copiar enlace"** en `TopBar` que serializa únicamente la plantilla activa (parámetros, materiales, categoría, identidad) comprimida en base64url en el hash `#s=...`.
  - Hidratación segura al abrir el enlace pasando por las mismas validaciones de `presets.ts` y `resolveParams()`, con aviso visual *"Configuración cargada desde enlace compartido"*.

**Criterios de aceptación:**
1. El PDF se genera 100 % en el navegador sin afectar el bundle inicial (lazy-loaded).
2. Abrir un enlace compartido restaura exactamente el diseño en un navegador limpio y rechaza sin crashear hashes corruptos.

---

### Parte 7 — Catálogo Visual, Visor 3D de Presentación y Exportación `.ifc` + `.usdz`

**Objetivo:** Elevar el acabado visual y la interoperabilidad más allá de Revit (Archicad, BlenderBIM, clientes en iPhone/iPad).

**Alcance:**
- **Catálogo Visual de Plantillas:**
  - Reemplazar el `<select>` simple en `TopBar.tsx` por un selector visual (modal/drawer) con búsqueda en vivo, filtros por ambiente (`Cocina`, `Baño`, `Oficina`, `Comercio`, `Hogar`) y miniaturas vectoriales generadas automáticamente desde la proyección de cada plantilla.
- **Modo Presentación en Visor 3D (`CAD` vs `Presentación`):**
  - Generador offline de texturas procedurales ligeras en `<canvas>` (veta madera, mármol, metal cepillado, textil) aplicadas según el acabado arquitectónico.
  - Sombras de contacto suaves (`ContactShadows`) e iluminación de estudio opcional sin perder el modo CAD técnico de alto contraste.
- **Nuevos exportadores (lazy-loaded):**
  - **`.usdz`** mediante `USDZExporter` de `three` para Realidad Aumentada 1:1 en iOS/iPadOS.
  - **`.ifc` (OpenBIM IFC4)** mediante `web-ifc` (carga diferida) mapeando entidades (`IfcFurniture`, `IfcSanitaryTerminal`, `IfcBuildingElementProxy`), geometría B-Rep/mesh, materiales y `PropertySets` con `Info_*` e identidad.

**Criterios de aceptación:**
1. El catálogo escala cómodamente a 20+ plantillas y permite filtrar en < 2 clics.
2. El bundle inicial no crece por `web-ifc` ni `USDZExporter` (ambos lazy-loaded).
3. El `.ifc` generado valida su cabecera/entidades en tests automatizados.

---

## Fase 3 — Motor Geométrico 3D, Plantillas Propias y Compositor de Espacios

### Parte 8 — Expansión del Motor Geométrico (Rotaciones 3D, `sweep`, `revolve`, `blend` y `void`)

**Objetivo:** Superar el límite de extrusiones ortogonales 2.5D para diseñar mobiliario real con formas orgánicas, inclinadas y vaciados.

**Alcance:**
- **Contratos en `src/core/types.ts` y `sanitizer.ts`:**
  - Soporte opcional de transformación local (`rotation?: [rx, ry, rz]`, `pivot?: [x, y, z]`) en primitivas.
  - Nuevas primitivas:
    - `revolve` (perfil 2D + eje + ángulo de revolución → patas torneadas, bases cónicas, lavabos redondos).
    - `sweep` (perfil 2D + trayectoria 3D de líneas/arcos → grifería cuello de cisne, barandas, cantos moldurados).
    - `blend` (perfil inferior + perfil superior → patas ahusadas, mesas cónicas).
    - `void` (`isVoid?: boolean`, `cutTargetIds?: string[]` → ranuras, rebajes, jaladores integrados, huecos en caras laterales).
- **Paridad multi-target:**
  - `revitKernelTemplate.ts`: `NewRevolution`, `NewSweep`, `NewBlend`, `NewExtrusion(False, ...)` + `CombineElements` / `InstanceVoidCutUtils` y `ElementTransformUtils.RotateElement`.
  - `src/viewport/primitiveGeometry.ts`: `LatheGeometry`, `TubeGeometry` / extrusión por trayectoria, geometría `blend` y previsualización limpia de vacíos (CSG ligero o representación diferenciada).
  - Actualización de `exportBomCsv.ts`, `exportCadDxf.ts` y `exportDrawingSvg.ts`.
- **Validación en plantillas reales:** Mejorar al menos 2–3 plantillas existentes (ej. grifería curva en `lavamanos`/`cocina_modular`, patas inclinadas en `mesa_reuniones`, respaldo inclinado en `booth_restaurante`).

**Criterios de aceptación:**
1. Toda nueva primitiva pasa validación B-Rep preventiva en `sanitizer.ts` (`>= 0.003 m`, ángulos válidos, sin auto-intersecciones obvias).
2. Paridad dimensional verificada entre Three.js y el kernel Python de Revit.

> **Estado de ejecución:**
> - `[x] Parte 8A` — Núcleo puro (`types.ts`, `transforms.ts`, `sanitizer.ts`, `origin.ts`), validación B-Rep preventiva (`revolve`, `sweep`, `blend`, `rotation`/`pivot`, `isVoid`/`cutTargetIds`), kernel Revit 2024–2027 (`NewRevolution`, `NewSweep`, `NewBlend`, `NewExtrusion(False, ...)`, `InstanceVoidCutUtils` / `SolidSolidCutUtils` / `CombineElements`, `ElementTransformUtils.RotateElement`) y suite unitaria exhaustiva.
> - `[x] Parte 8B` — Renderizado 3D completo en Three.js (mallas teseladas para `revolve`, `sweep` sin torsión, `blend`, rotaciones `ZYX` con `pivot` y previsualización translúcida de `void`), exportadores geométricos avanzados (BOM CSV, Nesting, DXF, SVG, Thumbnails, IFC4, GLB/STL/OBJ/USDZ, PDF) y actualización de plantillas reales (`lavamanos`, `cocina_modular`, `mesa_reuniones`, `booth_restaurante`).

---

### Parte 9 — Creador Visual de Plantillas Propias (`CustomTemplateSpecV1`)

**Objetivo:** Permitir que arquitectos y carpinteros creen sus propias familias paramétricas reutilizables sin escribir código TypeScript ni Python.

**Alcance:**
- **Sub-parte 9A — Motor declarativo (`src/core/custom/`):**
  - Esquema JSON versionado `CustomTemplateSpecV1` (parámetros `number`/`boolean`/`enum`, materiales, piezas geométricas, líneas simbólicas y reglas de clamping).
  - Parser y evaluador de expresiones aritméticas **100 % seguro sin `eval()` ni `Function()`** (`+`, `-`, `*`, `/`, paréntesis, `min`, `max`, `floor`, `ceil`, `round`, `clamp`, `if(cond, a, b)`).
  - Bloques repetidores `repeat: { varName, countExpr, startExpr, stepExpr }` para generar listones, repisas o módulos dinámicamente.
  - Adaptador `compileCustomTemplate(spec): TemplateDefinition` para que cualquier plantilla del usuario funcione de forma idéntica a las 13 nativas (mismos exportadores, presets, nesting y Revit).
- **Sub-parte 9B — Editor Visual (`src/ui/customBuilder/`):**
  - UI para crear/duplicar/editar plantillas propias: panel de parámetros, lista de piezas, editor de fórmulas con autocompletado de variables y validación en vivo.
  - Selección directa por clic 3D en el visor, resaltado en rojo solo de la pieza con error B-Rep (sin tumbar el visor) y exportación/importación `.json` para compartir plantillas dentro de un estudio.

**Criterios de aceptación:**
1. El parser rechaza sintaxis inválida, referencias circulares y divisiones por cero con mensajes claros.
2. Una plantilla creada por el usuario se exporta a `.py`, `.glb`, `.dxf`, `.svg` y `.csv` igual que una nativa.

> **Estado de ejecución:**
> - `[x] Parte 9A` — Motor declarativo puro en `src/core/custom/` (`CustomTemplateSpecV1`, parser/evaluador seguro de expresiones sin `eval`/`Function`, bloques `repeat`, reglas de clamping topológicas, validación/normalización estricta JSON, adaptador `compileCustomTemplate(spec): TemplateDefinition`, 2 plantillas de ejemplo y suite unitaria exhaustiva de extremo a extremo).
> - `[x] Parte 9B` — Editor visual bilingüe ES/EN en UI (`src/ui/customBuilder/`), persistencia y registro en `localStorage` (`src/services/customTemplates.ts`), integración total en catálogo visual/miniaturas SVG/URL compartible y todos los exportadores, motor de vista previa resiliente con diagnóstico por pieza (`src/core/custom/preview.ts`), selección directa 3D sincronizada, resaltado en rojo exclusivo de piezas con error B-Rep sin tumbar el visor, importación/exportación `.json` de estudio y cobertura unitaria + Playwright E2E.

---

### Parte 10 — Compositor de Ambientes (Multi-Mueble / Room Composer)

**Objetivo:** Pasar de configurar muebles aislados a diseñar, validar y documentar un espacio completo (cocina, oficina, recepción o baño).

**Alcance:**
- **Sub-parte 10A — Escena y validación espacial (`src/core/room/` + `src/viewport/`):**
  - Nuevo modo **Ambiente / Sala** con definición de envolvente (muros, altura de techo, puertas y ventanas con abatimiento).
  - Colocación de múltiples instancias de muebles (nativos o personalizados) con posición `(x, y, z)`, rotación, arrastre con snap a muros/esquinas/otros muebles y cotas dinámicas de separación.
  - Detector en vivo de **colisiones** (mueble–mueble y mueble–muro) y alerta de **circulaciones mínimas** (`< 0.90 m` / accesibilidad).
- **Sub-parte 10B — Exportación por lote del ambiente:**
  - Exportar un paquete `.zip` (100 % cliente) con:
    - Cada mueble en su `.py` individual + un script maestro de colocación/ensamblaje en proyecto Revit.
    - Escena unificada en `.glb` / `.ifc` / `.dxf` / planta SVG completa del ambiente.
    - **BOM y Nesting 2D consolidados** sumando las planchas y presupuesto de todos los muebles del proyecto.

**Criterios de aceptación:**
1. Editar un mueble dentro del ambiente actualiza colisiones, BOM global y vista 3D en tiempo real.
2. El `.zip` exportado contiene todos los archivos nombrados de forma consistente y sin colisiones.

> **Estado de ejecución:**
> - `[x] Parte 10A` — Núcleo puro en `src/core/room/` (`RoomSceneSpecV1`, envolvente de muros perforados con puertas/ventanas y abatimiento 2D/3D, instancias nativas y personalizadas de Parte 9 con OBB2D/AABB3D exactos, snap determinista a muros/esquinas/muebles, cotas dinámicas de separación, detector en vivo de colisiones y validador de circulaciones mínimas `< 0.90 m`), persistencia tolerante en `localStorage` (`src/services/roomStorage.ts`), escena 3D completa en `src/viewport/RoomScene.tsx` (muros translúcidos/recortables/sólidos, arcos de abatimiento, cotas dinámicas, selección por clic 3D y resaltado visual de colisiones/circulaciones), modo bilingüe ES/EN **Mueble / Ambiente** en KubicBIM (`TopBar` + `src/ui/room/RoomComposerPanel.tsx`), y cobertura unitaria + Playwright E2E.
> - `[x] Parte 10B` — Utilidades puras de exportación por lote en `src/core/room/` (nombrado determinista sin colisiones para plantillas nativas y propias de Parte 9, script maestro Revit 2024–2027 `assemble_room_revit2027.py` + `room_manifest.json` + `README.md`, planta arquitectónica completa `.svg` y `.dxf` con muros perforados/abatimientos/cotas/muebles colocados, y consolidación global de BOM `.csv` + Nesting 2D + tapacantos + herrajes + presupuesto), exportadores 100 % cliente lazy-loaded en `src/services/` (escena unificada `.glb`, OpenBIM IFC4 `.ifc` con `IfcSpace`/muros/puertas/ventanas/mobiliario y empaquetador `.zip` con `fflate`), modal bilingüe ES/EN **Exportar Ambiente** (`src/ui/room/RoomExportModal.tsx` integrado en `TopBar` y `RoomComposerPanel`), y suite unitaria + Playwright E2E con inspección real del `.zip` descomprimido.

---

## Fase 4 — Pulido v1.0 (100 % Offline) y Ecosistema Cloud Opcional

### Parte 11 — Pulido v1.0: Drag 3D, Undo/Redo, Auto-Distribuidor Determinista, Code-Splitting y Documentación Final

**Objetivo:** Dejar **KubicBIM v1.0** listo para producción 100 % cliente/offline (sin LLM ni backend), con interacción directa fluida en el visor 3D, historial deshacer/rehacer, optimización de carga y documentación actualizada.

**Alcance:**
- **Auto-distribuidor determinista 100 % offline (`src/core/room/autoLayout.ts`):**
  - Algoritmo puro y determinista (sin IA/LLM) que reacomoda automáticamente los muebles actuales del ambiente contra muros libres respetando puertas, abatimientos, ventanas y circulación mínima (`>= minCirculationMeters`), reportando antes/después de colisiones y alertas.
  - Nuevos ambientes de inicio rápido en el compositor (`bath` / Baño, `bedroom` / Dormitorio, `reception` / Recepción) además de Oficina, Cocina y Sala vacía.
- **Interacción 3D directa y Undo/Redo (`src/viewport/RoomScene.tsx` + `src/App.tsx`):**
  - Arrastre directo con puntero en el plano XY del suelo 3D en modo Ambiente (con snap magnético en vivo a muros, esquinas y muebles vecinos + desactivación automática de OrbitControls durante el arrastre).
  - Historial **Deshacer / Rehacer (`Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`)** en modo Mueble y modo Ambiente con botones discretos en UI.
- **Optimización de bundle (`vite.config.ts` + carga diferida):**
  - Dividir el chunk principal (`index-*.js` actualmente ~955 kB) con `React.lazy` / `manualChunks` para que el bundle inicial quede holgadamente por debajo del aviso de 800 kB sin romper ningún flujo offline.
- **Documentación y preparación de release (`frontend/README.md`):**
  - Actualizar `frontend/README.md` reflejando KubicBIM v1.0 completo (Partes 1–11, arquitectura de capas, 13 plantillas + Creador Propio + Compositor de Ambientes + Export `.zip`/IFC4/USDZ/Nesting/PDF/Revit Bridge).

**Criterios de aceptación:**
1. El auto-distribuidor determinista resuelve colisiones y respeta puertas/circulación mínima en tests unitarios sin dependencias externas.
2. Arrastrar un mueble en 3D y usar `Ctrl+Z` / `Ctrl+Y` funciona de forma fluida en navegador real (verificado en Playwright E2E).
3. `npm run build` no emite advertencias de chunks `> 800 kB` y `npm run typecheck && npm test && npm run test:e2e` pasan al 100 %.

> **Estado de ejecución:**
> - `[x] Parte 11` — Auto-distribuidor determinista 100 % offline en `src/core/room/autoLayout.ts` (multi-estrategia contra muros libres respetando puertas, arcos de abatimiento, ventanas, instancias bloqueadas y circulación mínima `>= minCirculationMeters` con métricas antes/después), 3 nuevos ambientes de inicio rápido sin colisiones (`bath`, `bedroom`, `reception`) en `src/core/room/schema.ts`, arrastre directo 3D en el plano XY del suelo en `src/viewport/RoomScene.tsx` con snap magnético en vivo y desactivación automática de `OrbitControls`, historial Deshacer/Rehacer independiente para modo Mueble y modo Ambiente (`src/services/undoHistory.ts`, botones en `TopBar` y atajos `Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z` ignorando foco en inputs/textareas), botón **Auto-distribuir** con deshacer en 1 clic en `RoomComposerPanel`, code-splitting con `React.lazy` + `manualChunks` en `vite.config.ts` (cero warnings de chunks `> 800 kB`, bundle inicial reducido de ~955 kB a ~222 kB), `frontend/README.md` actualizado a KubicBIM v1.0 y cobertura unitaria, UI y Playwright E2E al 100 %.

---

### Parte 12 — *(Opcional / Visión SaaS)* Generador `.rfa` Directo en la Nube (Autodesk Platform Services)

**Objetivo:** Permitir descargar archivos `.rfa` binarios listos para arrastrar a Revit sin tener pyRevit ni Revit instalado en la máquina del usuario.

**Alcance:**
- Servicio backend independiente (`cloud-rfa/`) usando **Autodesk Platform Services (APS) — Design Automation API for Revit**.
- AppBundle C# que consume el mismo `ModelIR` JSON y genera el `.rfa` en el worker cloud de Autodesk, devolviendo un enlace de descarga temporal.
- Integración opcional en `ExportModal.tsx` (solo visible cuando se configura la URL del servicio cloud), con control de cuotas y cola de estado.

**Criterios de aceptación:**
1. Cero acoplamiento con el frontend estático (si no hay endpoint configurado, la UI funciona igual que hoy).
2. El `.rfa` descargado abre limpiamente en Revit 2024–2027 con los mismos parámetros, materiales y LOD que el script `.py`.

---

## Cómo ejecutar este plan en nuevos chats

Al abrir un chat nuevo para cualquier parte, usa un prompt como este:

> *"Lee `frontend/docs/designs/next_level_plan.md` y ejecuta únicamente la **Parte X** (o **Parte XA**). Respeta la pureza de `src/core/`, corre `npm run typecheck && npm test && npm run build` en `frontend/` al terminar y actualiza la tabla de estado en `next_level_plan.md`."*
