# KubicBIM v1.0 — Diseñador Paramétrico 3D de Mobiliario y Ambientes para Revit 2024–2027

Aplicación web **100 % cliente y 100 % offline** (sin backend, sin base de datos y sin dependencias de IA/LLM) para diseñar mobiliario paramétrico en 3D con validación B-Rep preventiva, crear plantillas propias declarativas, componer ambientes completos multi-mueble y exportar paquetes profesionales para **Autodesk Revit 2024–2027**, **OpenBIM (IFC4)**, **Apple AR (USDZ)**, **CAD 2D/3D** y **carpintería/fabricación**.

---

## Características Principales (Partes 1–11)

### 1. Catálogo Visual de 13 Plantillas Paramétricas Nativas
Selector visual con búsqueda instantánea, filtros por ambiente (`Cocina`, `Baño`, `Oficina`, `Comercio`, `Hogar`, `Propias`) y miniaturas vectoriales SVG automáticas:

1. `estanteria` — Estantería / Librero Modular (`OST_Furniture`)
2. `lavamanos` — Lavamanos Recto / en L con bachas ovaladas, grifería `sweep` y conectores MEP (`OST_PlumbingFixtures`)
3. `mostrador_caja` — Mostrador de Atención y Caja con gaveta doble estado (`OST_Furniture`)
4. `cocina_modular` — Cocina / Mesón de Preparación Recto o en L con grifería curva y conectores MEP (`OST_Casework`)
5. `closet_vestidor` — Clóset / Vestidor Modular con barra colgador, cajonera y puertas (`OST_Casework`)
6. `recepcion_curva` — Recepción Curva paramétrica basada en `arc_band` concéntricos (`OST_Furniture`)
7. `mesa_reuniones` — Mesa de Juntas / Trabajo rectangular o cápsula con patas inclinadas 3D (`OST_Furniture`)
8. `banca_jardinera` — Banca Urbana con Jardinera Integrada (`OST_Furniture`)
9. `estacion_trabajo` — Estación de Trabajo Operativa simple o isla doble con conectores eléctricos/datos (`OST_Furniture`)
10. `isla_cocina` — Isla de Cocina con barra, taburetes y conectores MEP (`OST_Casework`)
11. `mueble_tv_alistonado` — Mueble TV con Panel Alistonado (`OST_Furniture`)
12. `cama_cabecera` — Cama con Cabecera Extendida y Burós (`OST_Furniture`)
13. `booth_restaurante` — Booth Acústico / Cabina de Restaurante con respaldo inclinado (`OST_Furniture`)

### 2. Motor Geométrico 3D Avanzado y Validación B-Rep Preventiva (`src/core/`)
- Sistema de coordenadas nativo **Z-up de Revit** en metros con cuantización de `0.1 mm` (`1e-4 m`) y tolerancia mínima B-Rep `>= 0.003 m`.
- Primitivas soportadas con paridad multi-target (Three.js, Revit 2024–2027, IFC4, GLB/USDZ, DXF, SVG, BOM):
  - `box`, `cylinder`, `extrusion` (con huecos interiores), `arc_band`, `revolve`, `sweep`, `blend`, rotaciones 3D `ZYX` con `pivot` y vacíos booleanos `void` (`isVoid` + `cutTargetIds`).
- Clamping físico no destructivo (`rawInput` vs `resolved`) con edición manual libre más allá de los sliders estándar.

### 3. BIM Profesional para Autodesk Revit 2024–2027 y Puente Directo
- **Scripts IronPython 2.7 (pyRevit) autocontenidos** (`PAYLOAD_B64` + kernel estático, `Transaction` única y `RollBack()` diagnóstico).
- **Parámetros de Material editables** (`Mat_*` en `GroupTypeId.Materials`, asociados vía `MATERIAL_ID_PARAM`), **Reference Planes fuertes (`StrongReference`)** envolventes y **Punto de Inserción configurable** (`Esquina`, `Centro posterior`, `Centro`).
- **BIM Avanzado:** Metadatos (`manufacturer`, `modelCode`, `keynote`, `classificationCode`, `unitCost`, `url`), generador determinista de **Shared Parameters `.txt`** con GUIDs estables, variantes **Multi-Tipo** en un solo `.rfa`, y **Conectores MEP** (`cold_water`, `hot_water`, `sanitary`, `electrical`, `data`).
- **Puente Directo Web ↔ Revit (`revit-bridge/` opcional):** Envío en 1 clic por HTTP loopback (`127.0.0.1`) autenticado por token de sesión y JSON `ModelIR` validado (cero ejecución remota de Python).

### 4. Constructor Visual de Muebles a Medida para Arquitectos (3 Niveles Progresivos)
Diseña familias paramétricas propias desde la tarjeta **`+ Crear mueble a medida`** del Catálogo Visual (tanto en modo **Mueble** como directamente desde **Añadir mueble** en el **Compositor de Ambientes**, con botón **`Guardar y colocar en sala`**):

- **Asistente Modular por Vanos (`ModularCabinetSpecV1` → `CustomTemplateSpecV1`, modo por defecto):**
  - **6 arquetipos en 1 clic:** *Gabinete bajo de cocina*, *Alacena / Aéreo*, *Estantería / Librero*, *Clóset / Vestidor*, *Credenza / Mueble TV* y *Escritorio con cajonera*.
  - **Diagrama frontal interactivo 2D + sincronización directa con el visor 3D:** Haz clic en cualquier hueco (en 2D o 3D) para dividirlo en 2/3 columnas o tramos verticales, fijar medidas en `mm` o `m`, añadir repisas, barra colgador, 1–2 puertas (con abatimiento 2D automático) o 1–6 cajones sin escribir ni una fórmula.
  - **Envolvente y acabados rápidos:** Espesor en 1 clic (`15 / 18 / 25 mm`), apoyo (*Piso / Zócalo / Patas / Suspendido*), cubierta (*Entre costados / Con vuelo / Abierta*), fondo y paleta `ARCHITECTURAL_FINISHES` por rol (*Casco*, *Frentes*, *Cubierta*, *Herrajes*).
- **Modo Simple — Piezas por Tamaño + Anclaje (`architectParts.ts`):**
  - Desbloquea cualquier mueble o arma piezas libres con vocabulario arquitectónico (*Tablero rectangular*, *Barra/Pata cilíndrica*, *Cubierta cápsula*, *Panel curvo*), anclajes visuales por eje (*Izquierda / Centro / Derecha / Entre costados / Medida completa*), tapacantos rápidos y switch visual **"Repetir pieza"** sin escribir bucles.
- **Modo Experto (`CustomTemplateSpecV1`):**
  - Control total con parser aritmético **100 % seguro** (sin `eval()` ni `Function()`), las 8 primitivas B-Rep, vacíos booleanos (`isVoid` + `cutTargetIds`), bloques `repeat` anidados, `clampRules`, editor JSON directo y refactor seguro de variables (`renameCustomIdentifier`).
- **Experiencia segura en el Constructor:**
  - Historial **`Ctrl+Z` / `Ctrl+Y` dedicado al borrador**, autoguardado resiliente en `localStorage`, acordeón **"Probar mueble (Vista previa)"** en vivo, respeto total de unidades **`mm`/`m`** y ángulos en **grados (`°`)**, acciones contextuales rápidas en el **HUD 3D** (*Ir a su configuración*, *Cambiar acabado*, *Eliminar pieza / Vaciar contenido*) y acciones rápidas en el catálogo (*Editar diseño*, *Duplicar*, *Eliminar*).
  - Compatibilidad 100 % nativa: toda plantilla propia funciona en el Catálogo Visual, Compositor de Ambientes, Nesting 2D (`Corte y Costos`) y todos los exportadores (Revit `.py`/Live Bridge, IFC4, GLB, USDZ, DXF, SVG, PDF, `#s=...`).

### 5. Compositor de Ambientes Multi-Mueble (Room Composer)
- Modo **Ambiente / Sala** con envolvente paramétrica (muros habilitables, altura de techo, espesor, puertas con arco de abatimiento 2D/3D y ventanas con antepecho).
- **6 ambientes de inicio rápido** válidos y sin colisiones: `Oficina`, `Cocina`, `Baño`, `Dormitorio`, `Recepción` y `Sala vacía`.
- **Arrastre directo 3D en el plano XY del suelo** con snap magnético en vivo a muros, esquinas y muebles vecinos (desactivando automáticamente `OrbitControls` durante el arrastre), cotas dinámicas de separación y visualización de muros (`Translúcido`, `Recorte`, `Sólido`).
- **Detector espacial en vivo:** Colisiones (`mueble–mueble`, `mueble–muro`, `mueble–techo`, `abatimiento de puerta`) y alertas de circulación mínima (`< 0.90 m` / accesibilidad).
- **Auto-Distribuidor Determinista 100 % Offline (`autoLayoutRoomScene`):** Reacomoda automáticamente los muebles contra muros libres respetando puertas, arcos de abatimiento, ventanas y circulación mínima, con métricas antes/después y **Deshacer en 1 clic**.
- **Exportación en lote del ambiente (`.zip` 100 % cliente):** Scripts `.py` individuales por mueble + script maestro `assemble_room_revit2027.py` + `room_manifest.json` + escena unificada `.glb` e `.ifc` (IFC4 con `IfcSpace`) + planta arquitectónica `.svg` y `.dxf` + BOM/Nesting 2D/presupuesto consolidados.

### 6. Carpintería, Documentación y Experiencia de Producto
- **Optimizador de Corte 2D (Nesting MaxRects / Guillotine):** Agrupación por material/espesor, respeto de veta, disco (`kerf`), refilado (`trim`), cálculo de **tapacantos** (`0.45 mm` / `2 mm`), conteo de **herrajes**, presupuestador offline y exportación `.csv`/`.svg`.
- **Ficha Técnica PDF Multipágina** (lazy-loaded en cliente): Captura 3D HD, planta y alzados acotados, identidad BIM, paleta de acabados, despiece BOM y resumen de planchas/costos con cajetín configurable.
- **Links Compartibles sin backend (`#s=...`):** Serialización comprimida en base64url para compartir configuraciones y plantillas propias.
- **Visor 3D Dual (`CAD` vs `Presentación` PBR procedural):** Sombras de contacto, texturas procedurales offline en `<canvas>`, vistas rápidas (`1`–`5`, `F`), simulador LOD, marcadores MEP y escala humana/muro.
- **Historial Deshacer / Rehacer (`Ctrl+Z` / `Ctrl+Y` / `Ctrl+Shift+Z`):** Independiente para modo Mueble y modo Ambiente (respeta el foco dentro de inputs/textareas), con botones discretos en `TopBar`.
- **Bilingüe (`ES | EN`), unidades (`m | mm`), persistencia en `localStorage` y Code-Splitting optimizado** (todos los chunks `< 800 kB`, 100 % offline).

---

## Arquitectura de Capas

La aplicación mantiene una separación estricta en 4 capas unidireccionales verificada automáticamente en CI (`tsconfig.core.json` y `src/core/__tests__/purity.test.ts`):

```text
frontend/src/
├── core/            # TypeScript 100 % puro (sin React, Three.js, DOM ni Node)
│   ├── types.ts             # Contratos ModelIR, SolidPrimitive, MepConnectorSpec, TemplateDefinition
│   ├── geometry/            # sanitizer.ts, transforms.ts, tessellation.ts, origin.ts
│   ├── compiler/            # compileRevit2027.ts + revitKernelTemplate.ts (IronPython 2.7)
│   ├── bridge/              # protocol.ts (contratos seguros Web <-> Revit Bridge)
│   ├── export/              # BOM .csv, planos .svg, CAD .dxf, Shared Parameters .txt
│   ├── nesting/             # Nesting 2D MaxRects/Guillotine, tapacantos, herrajes, costos
│   ├── custom/              # CustomTemplateSpecV1, parser seguro sin eval(), repeat y preview
│   ├── room/                # RoomSceneSpecV1, OBB2D/SAT, snap, colisiones, autoLayout.ts, lote Revit/CAD/BOM
│   └── templates/           # Catálogo de 13 plantillas nativas, miniaturas SVG, acabados y presets
├── viewport/        # Visor Three.js / R3F (FurnitureScene, RoomScene con Drag 3D XY, PBR procedural, HUD)
├── ui/              # Interfaz CAD bilingüe (TopBar, InspectorPanel, Modales lazy, customBuilder/, room/)
├── services/        # Persistencia localStorage, undoHistory, urlShare, Revit Bridge, exportadores lazy (.glb/.usdz/.ifc/.pdf/.zip)
└── i18n/            # Diccionario bilingüe ES/EN y guía de plantillas .rft
```

---

## Inicio Rápido y Comandos

Requisitos: **Node.js >= 20** y **npm**.

```bash
cd frontend
npm ci
npm run dev
```

### Scripts disponibles (`frontend/`)

| Comando | Descripción |
| :--- | :--- |
| `npm run dev` | Servidor de desarrollo Vite con HMR |
| `npm run build` | Compilación de producción con code-splitting optimizado en `dist/` |
| `npm run preview` | Vista previa local del build de producción |
| `npm run typecheck` | Verificación TypeScript de la app y del núcleo puro (`tsconfig.core.json`) |
| `npm test` | Suite unitaria, pureza y componentes UI con Vitest |
| `npm run test:e2e` | Suite End-to-End en Chromium real con Playwright |

### Atajos de Teclado
- `1`–`5`: Vistas rápidas de cámara (`Iso`, `Planta`, `Frente`, `Posterior`, `Lateral`)
- `F`: Encuadrar modelo o ambiente en pantalla
- `Ctrl+Z` / `Cmd+Z`: Deshacer (modo Mueble o Ambiente)
- `Ctrl+Y` / `Ctrl+Shift+Z` / `Cmd+Shift+Z`: Rehacer

---

## Flujo de Uso en Autodesk Revit 2024–2027

### Opción A — Script `.py` autocontenido (100 % offline)
1. Configura una plantilla nativa o propia (o diseña un ambiente completo en modo **Ambiente**).
2. Abre **Exportar** y descarga `<plantilla>_revit2027.py` (o el paquete `.zip` completo del ambiente).
3. En **Autodesk Revit 2024–2027**, abre una plantilla métrica no hospedada (`.rft`, ej. *Metric Furniture.rft*).
4. Ejecuta el script mediante **pyRevit** (`#! python2`, motor IronPython 2.7) o Revit Python Shell.
5. Guarda la familia `.rfa` resultante (con materiales `Mat_*`, Reference Planes fuertes, `Info_*`, Multi-Tipo y conectores MEP) y cárgala en tu `.rvt`.

### Opción B — Puente Directo Web ↔ Revit (`revit-bridge/`)
1. Inicia **MuebleGen Live Bridge** en pyRevit (servidor local `127.0.0.1` con token de sesión).
2. Pega el token en **Enviar a Revit** dentro de KubicBIM para crear o actualizar la familia `.rfa` directamente con 1 clic.

---

## Documentación y Roadmaps

- Plan de Rediseño UX — Constructor de Muebles para Arquitectos (Partes 1–6 completadas): [docs/designs/architect_builder_plan.md](docs/designs/architect_builder_plan.md)
- Plan maestro de evolución (*Next Level*, Partes 1–11 completadas): [docs/designs/next_level_plan.md](docs/designs/next_level_plan.md)
- Especificación arquitectónica original: [docs/designs/parametric_furniture_revit2027.md](docs/designs/parametric_furniture_revit2027.md)
- Plan modular de mejoras v1 (completado): [docs/designs/improvements_plan.md](docs/designs/improvements_plan.md)
- Registro histórico de roadmap: [docs/designs/future_roadmap.md](docs/designs/future_roadmap.md)

## Licencia

Consulta [LICENSE](LICENSE).
