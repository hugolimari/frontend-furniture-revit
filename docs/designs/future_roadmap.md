# Roadmap de Evolución — MuebleGen Revit 2027 Studio

> **Estado:** Actualizado — las 10 nuevas plantillas, los 6 formatos de exportación cliente (`.glb`, `.csv`, `.svg`, `.dxf`, `.stl`, `.obj`) y la suite E2E Playwright ya están implementados. La evolución siguiente continúa en [`next_level_plan.md`](./next_level_plan.md).

Este documento recoge las líneas de evolución planificadas sobre la arquitectura actual (`src/core/` puro en TypeScript, visor Three.js/R3F en `src/viewport/`, interfaz CAD en `src/ui/` y compilador IronPython 2.7 `compileRevit2027`).

---

## 1. Nuevas Plantillas Paramétricas Recomendadas

El motor geométrico ya soporta 5 primitivas extruidas en `Z-up` (`box`, `cylinder`, `polygon` con huecos `stadium`, `stadium` y `arc_band`), parámetros `Info_*` bloqueados por fórmula, `Yes/No` por instancia (`IS_VISIBLE_PARAM`), fórmulas derivadas `not(...)` y control de visibilidad por nivel de detalle (`LodVisibility`).

| ID propuesto | Nombre | Categoría Revit por defecto | Primitivas clave y mecánicas recomendadas |
| :--- | :--- | :--- | :--- |
| `cocina_modular` | Cocina / Mesón de Preparación (`Straight / L`) | `OST_Casework` | **[Implementada]** Reutiliza patrón `modo: 'L' \| 'straight'`, tarja simple/doble (`polygon` con hueco), zócalo sanitario, puertas/cajones y alacena superior. |
| `closet_vestidor` | Closet / Vestidor Modular | `OST_Casework` | **[Implementada]** Módulos verticales (`num_cuerpos`), tubo colgador cilíndrico horizontal (`axis: 'X'`), repisas y cajonera con estado abierto/cerrado (`not(...)`). |
| `mesa_reuniones` | Mesa de Juntas / Trabajo | `OST_Furniture` | **[Implementada]** Cubierta rectangular (`box`) o tipo cápsula (`stadium`), pasacables, faldón central y pedestales acoplados al largo. |
| `recepcion_curva` | Recepción Curva / Isla de Atención | `OST_Furniture` | **[Implementada]** Emplea `arc_band` concéntricos en distintos radios/ángulos (`angIni..angFin`) con repisa alta frontal y cubierta interna. |
| `banca_jardinera` | Banca con Jardinera Integrada | `OST_Furniture` | **[Implementada]** Base sólida, listones de asiento paramétricos, respaldo con toggle (`Mostrar_Respaldo`) y módulo jardinera lateral. |
| `estacion_trabajo` | Estación de Trabajo Operativa | `OST_Furniture` | **[Implementada]** Fila simple o isla doble espalda con espalda, mampara acústica, canaleta pasacables (`axis: 'X'`) y cajonera con estado abierto/cerrado. |
| `isla_cocina` | Isla de Cocina con Barra | `OST_Casework` | **[Implementada]** Cascada de cuarzo, voladizo desayunador, parrilla o tarja (`polygon`), reposapiés (`axis: 'X'`) y taburetes. |
| `mueble_tv_alistonado` | Mueble TV con Panel Alistonado | `OST_Furniture` | **[Implementada]** Credenza modular, listones verticales paramétricos, repisa flotante y pantalla TV opcional. |
| `cama_cabecera` | Cama con Cabecera y Burós | `OST_Furniture` | **[Implementada]** Colchón paramétrico, cabecera extendida, almohadas/pie de cama y burós laterales opcionales. |
| `booth_restaurante` | Booth Acústico / Cabina Restaurante | `OST_Furniture` | **[Implementada]** Cabina simple o doble enfrentada con mesa central, panel lateral y techo acústico opcional. |

---

## 2. Plan de Pruebas End-to-End (E2E) con Playwright *(Implementado)*

Las pruebas unitarias con Vitest cubren lógica pura, compilación, `localStorage`, presets y `ErrorBoundary` bajo `jsdom`. La capa E2E en `frontend/e2e/` verifica la aplicación completa en navegador real Chromium:

1. **Smoke de arranque y WebGL**
   - Iniciar `vite preview` y comprobar que `<canvas>` renderiza con dimensiones > `0`, sin `pageerror`, sin `console.error` y sin `[role="alert"]`.
2. **Navegación de plantillas y cámaras**
   - Alternar entre `estanteria`, `lavamanos` y `mostrador_caja`, probar vistas `Iso`, `Planta`, `Frente`, `Posterior` y `Encuadrar`.
3. **Barras estándar vs edición manual libre y límites físicos**
   - Ingresar un valor manual superior al rango estándar (ej. `5.5 m` en `ancho_total` de estantería), confirmar ausencia de aviso de recorte y persistencia tras recargar la página (`localStorage`).
   - Ingresar un valor físicamente incompatible (ej. `altura_escritorio = 1.5` con `altura_trabajo = 0.9` en `mostrador_caja`), verificar la aparición del aviso de ajuste automático sin caída ni pantalla en negro.
4. **Ciclo completo de Presets `.json` e i18n**
   - Cambiar idioma `ES -> EN`, unidades `m -> mm`, color RGB y un interruptor `Yes/No`; exportar `.json` interceptando evento `download`, pulsar **Restablecer**, reimportar vía `setInputFiles` y validar restauración exacta.
5. **Validación estructural del script `.py` descargado**
   - Interceptar descarga desde **Exportar .py**, decodificar `PAYLOAD_B64` a JSON válido y comprobar compilación sintáctica Python 2 si el entorno de CI dispone de intérprete compatible.

---

## 3. Plan para Creador de Muebles Propios por el Usuario

Objetivo: permitir que el usuario diseñe sus propias familias sin escribir TypeScript ni Python, compilando siempre hacia el mismo `ModelIR` validado por `validateModelIR` y exportado por `compileRevit2027`.

### Fase 1 — Especificación declarativa `CustomTemplateSpecV1` (MVP)
- Definir esquema JSON versionado (`schemaVersion: 1`) almacenado en `localStorage` junto a la librería del usuario.
- El usuario declara parámetros propios (`number` con rango estándar de barra y `boolean` para `Yes/No`) y materiales RGB.
- Agrega piezas geométricas (`box`, `cylinder`, `stadium`, `arc_band`, `polygon`) cuyas coordenadas aceptan valores numéricos o expresiones seguras evaluadas mediante un parser aritmético sin `eval()` (`+`, `-`, `*`, `/`, `min()`, `max()`), ej. `Ancho - 0.04`.
- `validateModelIR` evalúa cada cambio en vivo y marca en rojo únicamente la pieza con error (< `0.003 m` o vértices degenerados) sin tumbar el visor 3D.

### Fase 2 — Arreglos / Repeticiones y Edición Visual
- Incorporar bloques repetidores (`repeat: { countExpr, stepExpr }`) para generar repisas, listones o divisiones sin bucles imperativos.
- Permitir clic directo sobre piezas en el visor Three.js (`onPointerDown` con `raycast`) para seleccionarlas en el inspector lateral.

### Fase 3 — Biblioteca Compartible
- Exportar/importar `.json` de muebles personalizados completos para compartir plantillas propias entre equipos y generar sus `.py` para Revit 2027.

---

## 4. Evaluación de Nuevos Formatos de Exportación

Partiendo del `ModelIR` existente y las utilidades incluidas en `three@0.174.0`:

| Formato | Esfuerzo | Mecanismo en navegador (100% cliente) | Qué conserva | Uso recomendado |
| :--- | :--- | :--- | :--- | :--- |
| **GLB / glTF 2.0 (`.glb`)** | Muy bajo | `GLTFExporter` incluido en `three/examples/jsm/exporters` (rotación raíz `Z-up -> Y-up`) | Mallas, jerarquía por `id`, materiales PBR aproximados desde RGB | Blender, Rhino, Twinmotion, Unreal, SketchUp/visores 3D |
| **Lista de corte / BOM (`.csv`)** | Muy bajo | Función pura en `src/core/` leyendo dimensiones netas y material de cada primitiva | Largo, ancho, espesor en `mm`, material y pieza | Carpintería, despiece y presupuestos |
| **Planos vectoriales 2D (`.svg`)** | Bajo | Función pura en `src/core/` proyectando planta (`XY`) y frente (`XZ`) + cotas `Info_*` | Trazos vectoriales exactos sin dependencias externas | Fichas técnicas, catálogos web e impresión limpia |
| **CAD 2D/3D (`.dxf`)** | Bajo-Medio | Generador ASCII puro (`LWPOLYLINE`, `CIRCLE`, `LINE` por capa/material) | Capas separadas y geometría escalada en `m`/`mm` | AutoCAD, Rhino y carga en Revit vía *Importar CAD* |
| **Impresión 3D / Malla (`.stl`, `.obj`)** | Muy bajo | `STLExporter` / `OBJExporter` incluidos en `three/examples/jsm/exporters` | Geometría cerrada (`.obj` + `.mtl` básico) | Maquetas 3D físicas o intercambio mesh simple |
| **AR Apple Quick Look (`.usdz`)** | Bajo | `USDZExporter` incluido en `three/examples/jsm/exporters` | Escala real 1:1 y materiales | Visualización en iPhone/iPad sobre el espacio real |
| **OpenBIM (`.ifc`)** | Medio-Alto | Requiere librería externa (`web-ifc`) y mapeo `IfcFurniture` / `IfcSanitaryTerminal` | Entidades BIM y *Property Sets* | Solo si se requiere BIM abierto sin pasar por Revit |
| **`.rfa` / `.dwg` nativo sin Revit** | No viable en cliente | Formatos propietarios binarios cerrados | N/A | Requiere Autodesk Revit API local (flujo `.py` actual) o servicios en la nube (APS) |

### Estado de formatos cliente
1. **Implementados:** `.glb`, `.csv` (despiece/BOM agrupado), `.svg` (planta/alzados + líneas simbólicas), `.dxf` (3DFACE + líneas simbólicas), `.stl` y `.obj`.
2. **Planificados en [`next_level_plan.md`](./next_level_plan.md):** `.usdz` (AR iOS), `.ifc` (OpenBIM) y generación `.rfa` vía puente local / APS.
