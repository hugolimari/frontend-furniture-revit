# MuebleGen — Diseñador Paramétrico 3D de Muebles para Revit

Aplicación web **100 % cliente** (sin backend ni base de datos) para diseñar mobiliario paramétrico en 3D con validación B-Rep preventiva y compilar scripts **IronPython 2.7 (pyRevit)** autocontenidos para **Autodesk Revit 2027**, además de exportar a **`.glb`**, **`.dxf`**, **`.svg`**, **`.csv` (despiece/BOM)**, **`.stl`** y **`.obj`**.

---

## Características Principales

- **13 Plantillas Paramétricas listas para producción:**
  1. `estanteria` — Estantería / Librero Modular (`OST_Furniture`)
  2. `lavamanos` — Lavamanos Recto / en L con bachas ovaladas (`OST_PlumbingFixtures`)
  3. `mostrador_caja` — Mostrador de Atención y Caja con gaveta doble estado (`OST_Furniture`)
  4. `cocina_modular` — Cocina / Mesón de Preparación Recto o en L (`OST_Casework`)
  5. `closet_vestidor` — Closet / Vestidor Modular con barra horizontal y cajonera (`OST_Casework`)
  6. `recepcion_curva` — Recepción Curva basada en `arc_band` concéntricos (`OST_Furniture`)
  7. `mesa_reuniones` — Mesa de Juntas / Trabajo rectangular o cápsula (`OST_Furniture`)
  8. `banca_jardinera` — Banca con Jardinera Integrada (`OST_Furniture`)
  9. `estacion_trabajo` — Estación de Trabajo Operativa simple o isla doble (`OST_Furniture`)
  10. `isla_cocina` — Isla de Cocina con barra y taburetes (`OST_Casework`)
  11. `mueble_tv_alistonado` — Mueble TV con panel alistonado (`OST_Furniture`)
  12. `cama_cabecera` — Cama con cabecera extendida y burós (`OST_Furniture`)
  13. `booth_restaurante` — Booth Acústico / Cabina de Restaurante (`OST_Furniture`)
- **Validación B-Rep preventiva (`src/core/`):**
  - Sistema de coordenadas nativo Z-up de Revit en metros con cuantización de `0.1 mm` (`1e-4 m`) y tolerancia mínima de segmento/cuerda `>= 0.003 m`.
  - Clamping físico no destructivo (`rawInput` vs `resolved`) con edición manual libre más allá de los sliders estándar.
  - Compilador `PAYLOAD_B64` + kernel estático IronPython 2.7 con `Transaction` única y `RollBack()` diagnóstico.
- **BIM y Documentación Técnica:**
  - Metadatos editables de tipo (`typeName`, `description`, `typeComments`) y presets de estudio en 1 clic.
  - Parámetros `Info_*` bloqueados por fórmula en `mm`, toggles dinámicos `Yes/No` (`IS_VISIBLE_PARAM`) y fórmulas derivadas `not(...)` / `and(...)`.
  - Visibilidad por LOD (`Coarse`, `Medium`, `Fine`, `Plan`), subcategorías de familia y líneas simbólicas 2D (`NewSymbolicCurve` + trazos discontinuos en SVG y DXF).
  - Paleta de acabados arquitectónicos (`rgb`, `shininess`, `smoothness`) y despiece BOM `.csv` agrupado por rol, dimensiones y áreas netas.
- **Visor CAD/WebGL interactivo:**
  - Vistas `Iso`, `Planta` ortográfica, `Frente`, `Posterior`, `Lateral` (`1`–`5`, `F` encuadrar), cotas en vivo `X/Y/Z`, simulador de LOD, silueta humana/muro de escala e inspección de pieza por clic.
  - Bilingüe (`ES | EN`), unidades `m | mm`, persistencia automática en `localStorage` e import/export de presets `.json`.

---

## Arquitectura

La aplicación mantiene una separación estricta en 4 capas unidireccionales:

```text
src/
├── core/        # TypeScript 100 % puro (sin React, Three.js ni DOM; verificado con tsconfig.core.json)
│   ├── types.ts             # Contratos ModelIR, SolidPrimitive, SymbolicLine2D, TemplateDefinition
│   ├── geometry/            # sanitizer.ts: validación B-Rep, cuantización y cálculo exacto de bounds
│   ├── compiler/            # compileRevit2027.ts + revitKernelTemplate.ts (IronPython 2.7)
│   ├── export/              # Exportadores puros: BOM .csv, planos .svg y CAD .dxf
│   └── templates/           # Catálogo de 13 plantillas, presets de estudio y acabados
├── viewport/    # Visor Three.js / React Three Fiber (Z-up -> Y-up, HUD, cámaras, WebGLErrorBoundary)
├── ui/          # Interfaz CAD (TopBar responsive, InspectorPanel, ExportModal, ErrorBoundary)
├── services/    # Persistencia localStorage, presets .json y exportadores 3D lazy-loaded (.glb/.stl/.obj)
└── i18n/        # Traducciones ES/EN y guía de plantillas .rft
```

---

## Inicio Rápido

Requisitos: **Node.js >= 20** y **npm**.

```bash
npm ci
npm run dev
```

### Scripts disponibles

| Comando | Descripción |
| :--- | :--- |
| `npm run dev` | Servidor de desarrollo Vite con HMR |
| `npm run build` | Compilación de producción en `dist/` |
| `npm run preview` | Vista previa local del build de producción |
| `npm run typecheck` | Verificación TypeScript de la app y del núcleo puro (`tsconfig.core.json`) |
| `npm test` | Suite unitaria y de componentes con Vitest |
| `npm run test:e2e` | Suite End-to-End en Chromium real con Playwright |

---

## Flujo de Uso en Autodesk Revit 2027

1. Configura la plantilla, medidas, materiales y categoría Revit (`OST_Furniture`, `OST_Casework`, `OST_PlumbingFixtures`, `OST_GenericModel`) en la web.
2. Abre **Exportar** y descarga (o copia) el archivo `<plantilla>_revit2027.py`.
3. En **Autodesk Revit 2027**, crea o abre una plantilla de familia métrica no hospedada (`.rft`, por ejemplo *Metric Furniture.rft* o *Metric Generic Model.rft*).
4. Ejecuta el script mediante **pyRevit** (motor **IronPython 2.7**, cabecera `#! python2`) o Revit Python Shell.
5. Guarda la familia `.rfa` resultante y cárgala en tu proyecto `.rvt`.

---

## Documentación y Roadmaps

- Especificación arquitectónica original: [docs/designs/parametric_furniture_revit2027.md](docs/designs/parametric_furniture_revit2027.md)
- Plan modular de mejoras v1 (completado): [docs/designs/improvements_plan.md](docs/designs/improvements_plan.md)
- Plan maestro de evolución (*Next Level*): [docs/designs/next_level_plan.md](docs/designs/next_level_plan.md)
- Registro histórico de roadmap: [docs/designs/future_roadmap.md](docs/designs/future_roadmap.md)

## Licencia

Consulta [LICENSE](LICENSE).
