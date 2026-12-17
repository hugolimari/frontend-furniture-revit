# Plan de Rediseño UX — Constructor de Muebles para Arquitectos (Sin Programación)

> **Propósito:** Transformar el creador de muebles de **KubicBIM** —actualmente expuesto como un editor técnico del AST/JSON `CustomTemplateSpecV1`— en una **herramienta rápida, visual e intuitiva para arquitectos** que no requieren conocimientos de programación, fórmulas ni coordenadas cartesianas, manteniendo el posicionamiento ágil del producto (crear un mueble BIM paramétrico listo para Revit, IFC, CAD y carpintería en menos de 1 minuto).
>
> **Principio clave de ingeniería (Cero ruptura del motor):**
> **`CustomTemplateSpecV1` y `ModelIR` se conservan intactos como "formato compilado" interno.** Las nuevas capas visuales (*Modo Modular por Vanos* y *Piezas por Tamaño + Anclaje*) compilan determinísticamente a `CustomTemplateSpecV1` dentro de `src/core/custom/`. Así se preserva el 100 % de compatibilidad con Revit 2024–2027 (`.py` y Live Bridge), IFC4, GLB/USDZ, DXF/SVG, Ficha PDF, Nesting 2D, Links `#s=...` y el Compositor de Ambientes.
>
> **Reglas de arquitectura innegociables:**
> 1. Mantener `frontend/src/core/` **100 % puro** en TypeScript (sin React, Three.js, DOM ni Node, verificado por `tsconfig.core.json` y `src/core/__tests__/purity.test.ts`).
> 2. Mantener la aplicación **100 % cliente y 100 % offline** (sin backend ni dependencias de IA/LLM).
> 3. Conservar retrocompatibilidad total con plantillas propias `.json`, enlaces compartidos y estados en `localStorage` ya existentes.
> 4. Al cerrar cada parte, validar en `frontend/` con:
>    `npm run typecheck && npm test && npm run build` (y `npm run test:e2e` cuando aplique).

---

## Diagnóstico que Resuelve este Plan

| Problema actual | Impacto en un arquitecto | Solución en este plan |
| :--- | :--- | :--- |
| **Geometría por 6 coordenadas crudas** (`x1, x2, y1, y2, zIni, zFin`) | Obliga a calcular álgebra espacial (`ancho - espesor`) hasta para poner un costado o mover una repisa. | **Constructor Modular por Vanos** (clic en hueco → dividir / repisas / puertas / cajones) + modo **Tamaño + Anclaje** (`[Izquierda] [Centro] [Derecha] [De lado a lado]`). |
| **Bucles de programación** (`varName`, `indexVarName`, `countExpr`, `startExpr`, `stepExpr`, `${idx}`) | Exige pensar en bucles `for` e interpolación de strings de JavaScript. | Switch visual **"Repetir pieza"** (*Eje*, *Cantidad* y *"Repartir en el espacio"* o *"Cada X mm"*). |
| **Unidades rotas en el constructor** (siempre en metros `0.018` y radianes `-PI * 0.75`) | Escribir `18` con la app en `mm` genera un tablero de 18 metros; nadie diseña muebles en radianes. | Respeto total de **`mm` / `m`** y ángulos siempre en **grados (`°`)** en la interfaz. |
| **Sin sliders de prueba ni `Ctrl+Z` real en el constructor** | No se puede probar si el mueble estira bien sin guardar y salir; `Ctrl+Z` modifica otro estado por detrás; cerrar borra el borrador. | **Barra "Probar medidas" en vivo**, historial `Undo/Redo` dedicado al borrador y **autoguardado de borrador** en `localStorage` (incluso con errores pendientes). |
| **Bug de pérdida de foco al renombrar variables** (`key={vName}`) | Al escribir 1 letra para renombrar una variable, el `<input>` se desmonta y pierde el cursor; además rompe fórmulas que la usaban. | Keys estables en UI + utilidad pura `renameCustomIdentifier()` que actualiza referencias automáticamente. |
| **Exceso de jerga técnica / BIM interno e inputs duplicados ES/EN** | `Exportar .py`, `OST_Casework`, `ALL_MODEL_DESCRIPTION`, `info_length`, `Shininess 0–128` y pedir todo en español e inglés frena el flujo. | Lenguaje arquitectónico limpio, **1 solo campo de nombre** (auto-sincroniza idioma e IDs), paleta de acabados en 1 clic y **Modo Experto** oculto tras un toggle opcional. |

---

## Estrategia de Ejecución: 1 Parte = 1 Chat = 1 Commit Limpio

Siguiendo la metodología probada en `improvements_plan.md` y `next_level_plan.md`, el plan se divide en **6 partes modulares** ordenadas de menor a mayor abstracción para entregar valor inmediato desde la Parte 1 sin regresiones.

## Mapa General y Estado

| Parte | Fase | Enfoque principal | Tamaño | Dependencias | Estado |
| :--- | :--- | :--- | :---: | :--- | :--- |
| **Parte 1** | Fase 1: Fricción Cero & Bugs | Lenguaje arquitectónico en toda la app (`Exportar / BIM`, nombres humanos para `OST_*`, limpieza de etiquetas API Revit) | S/M | Ninguna | `[x] Completada` |
| **Parte 2** | Fase 1: Fricción Cero & Bugs | Corrección integral del Constructor actual: `Ctrl+Z` propio, autoguardado de borrador, sliders "Probar medidas", soporte `mm` y grados `°`, fix de foco/renombrado, idioma único y paleta rápida de acabados | M/L | Ninguna | `[x] Completada` |
| **Parte 3** | Fase 2: Piezas Sin Código | **Modo Arquitecto vs Modo Experto**: edición de piezas por **Tamaño + Anclaje**, espesores rápidos y **Repetición visual en 1 switch** (ocultando fórmulas/JSON por defecto) | L | Parte 2 | `[x] Completada` |
| **Parte 4** | Fase 3: Constructor por Vanos | Núcleo puro de Carpintería Modular (`ModularCabinetSpecV1` → `CustomTemplateSpecV1`): gabinetes, estanterías, clósets y escritorios con división recursiva de vanos, repisas, puertas, cajones y simbología 2D automática | L | Ninguna (puro `src/core/`) | `[x] Completada` |
| **Parte 5** | Fase 3: Constructor por Vanos | Interfaz Visual del **Constructor por Vanos**: 6 arquetipos en 1 clic, esquema frontal interactivo + clic directo en huecos 3D para dividir/amoblar sin escribir ni una fórmula | L | Parte 2 y Parte 4 | `[x] Completada` |
| **Parte 6** | Fase 3: Pulido & Flujo Integral | Tarjeta `+ Crear mueble a medida` en Catálogo/Ambiente, acciones rápidas sobre pieza en el HUD 3D, suite E2E Playwright y actualización de `README.md` | M | Parte 3 y Parte 5 | `[x] Completada` |

---

## Fase 1 — Corrección de Bugs, Fricción Cero y Lenguaje Arquitectónico

### Parte 1 — Limpieza de Jerga de Programación y API de Revit en Toda la Interfaz

**Objetivo:** Eliminar la sensación de "herramienta para programadores" en el flujo principal, haciendo visibles los entregables arquitectónicos (BIM, CAD, PDF, 3D) y traduciendo constantes internas de la API de Revit a lenguaje de estudio de arquitectura.

#### Alcance y archivos objetivo
- `frontend/src/ui/TopBar.tsx` y `frontend/src/i18n/strings.ts`:
  - Cambiar el CTA principal de `Exportar .py` (con icono `<Code2 />`) a **`Exportar`** o **`Exportar BIM / CAD`** (con icono `<Download />`), para que el arquitecto entienda de inmediato que allí obtiene IFC4, DXF, GLB, Planos 2D, Ficha PDF y Revit.
  - Renombrar el botón `Plantillas Propias` a **`Crear / Editar Mueble`** (tooltip claro orientado a diseño a medida).
- `frontend/src/ui/ExportModal.tsx`:
  - Reorganizar visualmente las secciones por **entregable arquitectónico** sin quitar ninguna función:
    1. **Autodesk Revit 2024–2027** (Puente Directo en 1 clic + Descarga de generador `.py` con guía rápida y código fuente siempre colapsado por defecto).
    2. **Documentación y Presentación** (**Ficha Técnica PDF**, Plano 2D `.svg`, CAD `.dxf`, Despiece BOM `.csv`).
    3. **Interoperabilidad BIM y 3D** (**OpenBIM `.ifc`**, Malla PBR `.glb`, Apple AR `.usdz`, Impresión 3D `.stl`/`.obj`).
- `frontend/src/ui/InspectorPanel.tsx`, `frontend/src/ui/TemplateCatalogModal.tsx`, `frontend/src/ui/customBuilder/CustomTemplateBuilderPanel.tsx` y `frontend/src/i18n/strings.ts`:
  - Crear un helper compartido de etiquetas amigables para `RevitCategoryId`:
    - `OST_Furniture` → **Mobiliario (`Furniture`)**
    - `OST_Casework` → **Carpintería fija / Obra (`Casework`)**
    - `OST_PlumbingFixtures` → **Aparatos sanitarios (`Plumbing`)**
    - `OST_GenericModel` → **Modelo genérico (`Generic Model`)**
  - En la pestaña `Revit / BIM` de `InspectorPanel`, limpiar de las etiquetas principales los nombres crudos de constantes internas (`ALL_MODEL_DESCRIPTION`, `ALL_MODEL_TYPE_COMMENTS`, `KEYNOTE_PARAM`, `GroupTypeId.Materials (MATERIAL_ID_PARAM)`, `IS_VISIBLE_PARAM`), dejándolos únicamente en `title`/tooltip informativo para coordinadores BIM.
- Tests UI existentes (`frontend/src/ui/__tests__/` y `frontend/e2e/`):
  - Ajustar selectores por texto si alguno dependía literalmente de `"Exportar .py"` o `"OST_Furniture"` (preservando todos los `data-testid` y `value` internos).

#### Criterios de aceptación
1. Ningún botón principal ni `<select>` de categoría muestra constantes crudas `OST_*` ni `.py` como única salida aparente.
2. Todos los flujos de exportación (Revit Bridge, `.py`, `.ifc`, `.dxf`, `.glb`, `.pdf`, `.csv`) siguen funcionando exactamente igual.
3. `npm run typecheck`, `npm test` y `npm run build` pasan en verde.

---

### Parte 2 — Corrección de Bugs Críticos, Unidades (`mm`/`°`), Sliders de Prueba y Simplificación de Formularios en el Constructor

**Objetivo:** Corregir los 7 problemas técnicos y de usabilidad del constructor actual para que editar un mueble sea seguro (con `Ctrl+Z` y sin perder borradores), coherente con las unidades elegidas (`mm` o `m`, grados `°`) y rápido de llenar.

#### Alcance y archivos objetivo
- **1. Historial `Undo / Redo` dedicado y autoguardado resiliente de borrador (`frontend/src/App.tsx`, `frontend/src/services/customTemplates.ts`):**
  - Gestionar `draftCustomSpec` con `useUndoableState` (o pila de historial dedicada cuando `isCustomBuilderOpen === true`) y conectar `handleUndo` / `handleRedo` (`Ctrl+Z`, `Ctrl+Y`, `Ctrl+Shift+Z` y botones de `TopBar`) al borrador del constructor mientras esté abierto, evitando que muten `workspaceHistory` por accidente.
  - Persistir automáticamente el borrador en edición en `localStorage` (`mueblegen:custom-builder-draft:v1`), **incluso cuando `preview.isValid === false`**, para que cerrar el panel o recargar el navegador nunca destruya trabajo a medio terminar.
  - Si el usuario abre el constructor estando posicionado sobre una **plantilla nativa** (y no hay un borrador propio activo para esa plantilla), no saltar silenciosamente a otra plantilla: mantener el último borrador sin guardar con un aviso claro o permitir elegir en 1 clic entre *"Nuevo mueble"*, *"Duplicar ejemplo base"* o *"Editar mis muebles guardados"*.
- **2. Acordeón "Probar medidas en vivo" dentro del Constructor (`frontend/src/ui/customBuilder/CustomTemplateBuilderPanel.tsx`, `frontend/src/App.tsx`):**
  - Mantener un mapa `builderTestParams` en vivo sincronizado con los `params` del borrador.
  - Mostrar arriba de las pestañas del constructor un bloque plegable **"Probar mueble (Vista previa)"** con `DraggableNumberInput`, switches booleanos y selectores `enum` (más botón *"Restablecer defaults"*) para estirar y probar el mueble en 3D sin tener que guardar ni cerrar el editor.
- **3. Fix de pérdida de foco al renombrar variables y refactor automático (`frontend/src/core/custom/`, `ParamsAndLogicTab.tsx`, `PartEditorForm.tsx`):**
  - En `src/core/custom/`, crear una función pura `renameCustomIdentifier(spec, oldName, newName)` que renombre de forma segura un parámetro o variable global actualizando tokens exactos (vía tokenizador de `expression.ts`, no `replace` ingenuo) en `variables`, `clampRules`, `parts`, `symbolicLines`, `connectors` e `identity`.
  - En `ParamsAndLogicTab.tsx` y `PartEditorForm.tsx`, eliminar `key={vName}` en inputs controlados de nombres de variable: editar el nombre en un borrador local y confirmar en `onBlur` / `Enter` (evitando el desmontaje de React en cada tecla).
- **4. Coherencia de Unidades (`mm` vs `m`) y Ángulos en Grados (`°`) (`ParamsAndLogicTab.tsx`, `PartEditorForm.tsx`, `MaterialsAndSymbolicTab.tsx`, `FormulaInput.tsx`):**
  - Pasar `unitMode: UnitMode` a `CustomTemplateBuilderPanel` y sus sub-pestañas.
  - En `ParamsAndLogicTab`, mostrar y editar `Default`, `Min`, `Max` y `Step` de parámetros de longitud en **`mm`** cuando `unitMode === 'mm'` (convirtiendo internamente a metros para `ParamDescriptor`, distinguiendo conteos enteros con un checkbox explícito *"Es cantidad entera (ej. Nº repisas)"*).
  - En `FormulaInput` (modo numérico), cuando el preview evalúe una dimensión y `unitMode === 'mm'`, mostrar la pista equivalente legible (ej. `= 0.018 m (18 mm)`).
  - En rotaciones 3D y ángulos de arcos (`arc_band`, `revolve`, líneas simbólicas arco), ofrecer entrada en **grados (`°`)** por defecto (almacenando números convertidos o expresiones limpias `deg2rad(...)` cuando sean fórmulas).
- **5. Unificación de idioma / IDs automáticos + Paleta `ARCHITECTURAL_FINISHES` (`CustomTemplateBuilderPanel.tsx`, `ParamsAndLogicTab.tsx`, `MaterialsAndSymbolicTab.tsx`):**
  - En modo normal, pedir **un solo `Nombre`** (en el idioma actual) al crear/editar la plantilla, un parámetro o un material: autogenerar `id` `snake_case` válido (si el usuario no lo fijó manualmente), `revitName` y rellenar automáticamente ambos idiomas `{ es, en }` con ese texto.
  - En `MaterialsAndSymbolicTab`, añadir los chips en 1 clic de `ARCHITECTURAL_FINISHES` (*Melamina Blanca, Roble, Nogal, Mármol, Latón, Acero...*) igual que en `InspectorPanel`, colapsando los sliders `Shininess`/`Smoothness` en *"Ajuste fino"*.

#### Criterios de aceptación
1. Con `unitMode === 'mm'`, un parámetro con default `0.018` se ve y se edita como `18 mm` sin romper el esquema en metros.
2. Renombrar una variable o parámetro no pierde el foco al teclear y actualiza automáticamente las fórmulas dependientes.
3. `Ctrl+Z` / `Ctrl+Y` deshace y rehace cambios dentro del borrador del constructor sin tocar `workspaceHistory`.
4. Los sliders de *"Probar mueble"* deforman la vista previa 3D en tiempo real dentro del constructor.
5. Cerrar el constructor con un borrador en progreso y volver a abrirlo conserva el borrador intacto.

---

## Fase 2 — Modo Arquitecto: Piezas por Dimensiones, Anclajes y Repetición Sin Código

### Parte 3 — Edición de Piezas por "Tamaño + Anclaje", Repetición Visual y Toggle Modo Experto

**Objetivo:** Permitir que un arquitecto arme o modifique piezas libres pensando en **dimensiones reales y cómo se apoyan/anclan dentro del mueble** en lugar de escribir coordenadas `[x1, x2, y1, y2, zIni, zFin]` ni fórmulas de bucles `repeat`.

#### Alcance y archivos objetivo
- **Núcleo puro `frontend/src/core/custom/architectParts.ts` (Nuevo, 100 % puro):**
  - Diseñar un adaptador bidireccional puro (**reconocedor + compilador de expresiones**) sobre `CustomBoxPartSpec`, `CustomCylinderPartSpec` y `CustomPartRepeatBlock` usando los parámetros principales de envolvente de la plantilla (`ancho`, `profundidad`, `alto`, `espesor` — detectados automáticamente por rol/nombre estándar o configurables):
    - **Anclaje por eje (`AxisPlacementSpec` para X, Y y Z):**
      - `stretch_inner`: *Entre costados / interior* (ej. `espesor` → `ancho - espesor`, con holgura/remetido opcional).
      - `stretch_full`: *Medida completa* (ej. `0` → `ancho`, con vuelo/saliente opcional).
      - `start`: *Pegado al inicio* (Izquierda / Frente / Piso: `offset` → `offset + size`).
      - `center`: *Centrado* (`(total - size) * 0.5 + offset`).
      - `end`: *Pegado al final* (Derecha / Fondo / Arriba: `total - offset - size` → `total - offset`).
    - `compileAnchoredBoxToCustomBox(...)` genera las 6 expresiones limpias `x1..zFin` en `CustomBoxPartSpec`.
    - `inferAnchoredBoxFromCustomBox(...)` inspecciona una pieza `box` existente: si coincide con uno de los patrones estándar (como los de `createBlankCustomTemplateSpec` o piezas creadas en Modo Arquitecto), la abre directamente en controles visuales de **Tamaño + Anclaje**; si tiene una fórmula artesanal arbitraria, muestra un aviso *"Posición por fórmula avanzada"* con botón para editar en Modo Experto o convertir a anclaje.
  - **Asistente puro de Repetición Simple (`SimpleRepeatConfig` ↔ `CustomPartRepeatBlock`):**
    - Soportar 2 modos visuales sobre un eje (`X`, `Y` o `Z`):
      1. **Repartir `N` piezas equitativamente** en un rango (ej. `N` repisas entre piso/base y tapa, o `N` listones en el ancho interior).
      2. **Repetir cada paso fijo** (ej. cada `100 mm` desde un margen inicial).
    - Genera automáticamente el `CustomPartRepeatBlock` válido con variables limpias e `id` interpolado (`${idx}`) sin exponer `varName`, `indexVarName`, `startExpr` ni `stepExpr`.
- **Interfaz `Modo Arquitecto` vs `Modo Experto` (`CustomTemplateBuilderPanel.tsx`, `PartEditorForm.tsx`, `ParamsAndLogicTab.tsx`):**
  - Añadir en la cabecera del constructor un selector limpio: **`Modo Simple` (por defecto)** | **`Modo Experto`**.
  - En **`Modo Simple`:**
    - Selector de piezas con vocabulario arquitectónico: **Tablero rectangular**, **Barra / Pata cilíndrica**, **Cubierta cápsula**, **Faldón / Panel curvo** (dejando `polygon`, `revolve`, `sweep`, `blend` y `void` bajo *"Formas avanzadas"* o en `Modo Experto`).
    - Botones de **espesor estándar en 1 clic** para tableros: `15 mm`, `18 mm`, `25 mm`, `36 mm` o *"Vincular al espesor general del mueble"*.
    - Selector visual de **Tapacantos rápidos** para paneles (con impacto directo en Nesting 2D): *Sin canto*, *Solo frente (2 mm)*, *Frente 2 mm + 3 cantos 0.45 mm*, *4 cantos (2 mm)*.
    - Etiquetas humanas para `partRole`: *Tablero de corte (entra a Nesting)*, *Listón / Moldura*, *Herraje / Estructura metálica*, *Accesorio / Cubierta pétrea*.
    - Switch **"Repetir esta pieza"** con los controles de eje, cantidad y distribución.
    - Ocultar pestañas/bloques de código (`JSON CustomTemplateSpecV1`, `clampRules` manuales, `when`, `revitBinding`).
  - En **`Modo Experto`:**
    - Exponer el 100 % de las herramientas avanzadas actuales (fórmulas libres con autocompletado, las 8 primitivas B-Rep, `isVoid` + `cutTargetIds`, bloques `repeat` anidados, `clampRules` y editor JSON directo).
- **Tests unitarios (`frontend/src/core/__tests__/architectParts.test.ts`):**
  - Verificar ida y vuelta (`compile` ↔ `infer`), validez B-Rep con `validateCustomTemplateSpec` y que estirar `ancho`/`profundidad`/`alto` mantiene los tableros perfectamente ensamblados sin solapes ni espesores negativos.

#### Criterios de aceptación
1. En `Modo Simple`, un usuario sin conocimientos de programación puede agregar un tablero, elegir su espesor (`18 mm`), anclarlo *"Entre costados"* y repetirlo *"3 veces repartidas en altura"* sin escribir ni ver una sola fórmula ni variable de bucle.
2. Activar `Modo Experto` sobre el mismo mueble muestra las expresiones limpias generadas y permite edición avanzada sin pérdida de datos.

---

## Fase 3 — Constructor Rápido por Vanos (Crear un Mueble Completo en 30 Segundos)

### Parte 4 — Motor Puro de Carpintería Modular por Vanos (`ModularCabinetSpecV1` → `CustomTemplateSpecV1`)

**Objetivo:** Construir en `src/core/custom/modular/` un generador paramétrico declarativo por **zonas/vanos arquitectónicos** capaz de producir el 85 % del mobiliario de arquitectura e interiorismo (muebles de cocina, clósets, libreros, credenzas, muebles de baño, escritorios) compilando directamente a `CustomTemplateSpecV1`.

#### Alcance y archivos objetivo
- `frontend/src/core/custom/modular/schema.ts` (Nuevo, 100 % puro):
  - Definir `ModularCabinetSpecV1`:
    - **Arquetipo (`archetype`):** `'base_cabinet' | 'wall_cabinet' | 'tall_cabinet' | 'bookcase' | 'credenza' | 'desk'`.
    - **Dimensiones y rangos base:** `width`, `depth`, `height`, `boardThickness` (default `0.018`), `backThickness` (default `0.006`).
    - **Construcción exterior (`shell`):**
      - `baseType`: `'floor'` (al piso) | `'plinth'` (zócalo remetido con `baseHeight` y `plinthSetback`) | `'legs'` (4 patas cilíndricas con `baseHeight`) | `'wall_hung'` (suspendido).
      - `topType`: `'inset'` (entre costados) | `'overlay'` (pisando costados, con `topOverhangFront` y `topOverhangSides` opcionales para mesones/escritorios) | `'open'` (sin tapa superior).
      - `backPanel`: `'none'` | `'inset'` (fondo delgado ranurado/trasero) | `'full'` (mismo espesor estructural).
    - **Árbol recursivo de Vanos (`rootBay: ModularBayNode`, profundidad acotada `<= 4`):**
      - **Nodo dividido (`kind: 'split'`):**
        - `axis`: `'horizontal'` (columnas izq → der) | `'vertical'` (tramos abajo → arriba).
        - `children`: lista de `2..6` sub-vanos, cada uno con `sizing`: `{ mode: 'flex', weight: number }` (proporcional elástico al estirar el mueble) o `{ mode: 'fixed', meters: number }` (ej. cajonera fija de `0.45 m` y el resto flexible), separadas automáticamente por divisores internos de `espesor_tablero`.
      - **Nodo hoja / contenido (`kind: 'leaf'`):**
        - `shelvesCount`: `0..10` repisas interiores repartidas equitativamente (remetidas `20 mm` respecto al frente).
        - `hangingRail`: `boolean` (barra colgador cilíndrica superior para clósets).
        - `front`:
          - `{ type: 'open' }`
          - `{ type: 'doors', count: 1 | 2, hinge?: 'left' | 'right', style?: 'Overlay' | 'Inset', hasHandles: boolean }`
          - `{ type: 'drawers', count: 1 | 2 | 3 | 4 | 5 | 6, hasHandles: boolean }`
    - **Paleta de materiales por rol semántico:** `carcassMaterial` (estructura/casco), `frontMaterial` (puertas y frentes de cajón), `countertopMaterial` (cubierta opcional independiente), `hardwareMaterial` (patas, tiradores y barra).
- `frontend/src/core/custom/modular/compiler.ts` (Nuevo, 100 % puro):
  - Implementar `compileModularCabinetToCustomSpec(modular: ModularCabinetSpecV1): CustomTemplateSpecV1`:
    - Genera parámetros editables limpios (`ancho`, `profundidad`, `alto`, `espesor_tablero`, `alto_base` cuando aplique, más toggles `Yes/No` de Revit como `Mostrar_Puertas`, `Mostrar_Fondo` cuando existan puertas/fondo).
    - Genera `clampRules` automáticas que garantizan que el usuario nunca pueda encoger `ancho` o `alto` por debajo de la suma de vanos fijos + espesores + holgura mínima B-Rep (`>= 3 mm`).
    - Emite piezas `box` y `cylinder` (con `repeat` para repisas y frentes de cajones), asignando `partRole: 'panel' | 'hardware'`, `edgeBanding` realista (2 mm en frentes de puertas/cajones y cantos frontales de casco; 0.45 mm en cantos ocultos) y **líneas simbólicas 2D (`symbolicLines`) automáticas** de abatimiento de puertas y proyección en planta.
- `frontend/src/core/custom/modular/presets.ts` (Nuevo, 100 % puro):
  - Incluir **6 arquetipos listos en 1 clic**:
    1. *Gabinete Bajo de Cocina* (zócalo, cubierta con vuelo, 1 cajón superior + 2 puertas inferiores).
    2. *Alacena / Mueble Aéreo* (suspendido, 2 puertas, 2 repisas interiores).
    3. *Estantería / Librero Modular* (al piso, 3 columnas con repisas asimétricas/simétricas).
    4. *Clóset / Vestidor 2 Cuerpos* (barra colgador + maletero superior a la izquierda; cajonera + repisas a la derecha).
    5. *Credenza / Mueble TV* (patas, 3 vanos: puertas laterales y vano central abierto con repisa).
    6. *Escritorio / Mesa con Cajonera* (cubierta con vuelo, faldón/costados y columna lateral de 3 cajones).
- Persistencia opcional de fuente modular (`frontend/src/core/custom/schema.ts` o `frontend/src/services/customTemplates.ts`):
  - Permitir asociar de forma retrocompatible `modularSpec?: ModularCabinetSpecV1` (o guardarlo sincronizado en `customTemplates.ts`) para que cualquier plantilla creada con el asistente modular se reabra directamente en el editor visual de vanos, conservando además la compatibilidad 100 % estándar al exportar `.custom-template.json` y enlaces `#s=...`.
- `frontend/src/core/__tests__/modularCabinet.test.ts`:
  - Validar los 6 arquetipos, divisiones anidadas mixtas (`fixed` + `flex`), ausencia de errores B-Rep en rangos extremos (`min`/`max`), conteo correcto en Nesting 2D (puertas, frentes, costados, repisas, herrajes) y compilación exitosa con `compileRevit2027()`.

#### Criterios de aceptación
1. `src/core/` sigue siendo 100 % puro (`purity.test.ts` y `tsconfig.core.json` en verde).
2. Los 6 arquetipos y cualquier combinación válida de `ModularCabinetSpecV1` compilan a un `CustomTemplateSpecV1` con `0` errores de validación y `0` errores B-Rep, tanto en sus medidas por defecto como al estirar `ancho`, `profundidad` y `alto` a sus extremos.

---

### Parte 5 — Interfaz Visual del Constructor por Vanos + Selección Directa de Huecos en 2D/3D

**Objetivo:** Poner el motor de la Parte 4 en manos del arquitecto con una experiencia visual inmediata: elegir un arquetipo, hacer clic en un vano (en el diagrama frontal o en el visor 3D) y dividirlo o cerrarlo con puertas/cajones/repisas en segundos.

#### Alcance y archivos objetivo
- `frontend/src/ui/customBuilder/ModularBayBuilderView.tsx` (Nuevo) y `CustomTemplateBuilderPanel.tsx`:
  - Hacer que al crear un mueble nuevo la experiencia predeterminada sea **`Asistente Modular (Rápido)`**, con opción clara para cambiar o **"Desbloquear como piezas libres"** (pasando al `Modo Simple / Experto` de la Parte 3 si el usuario desea agregar geometrías especiales fuera de la caja).
  - **1. Galería superior de inicio rápido (6 arquetipos visuales):** Botones compactos para arrancar desde *Gabinete bajo*, *Aéreo*, *Librero*, *Clóset*, *Credenza* o *Escritorio* en 1 clic.
  - **2. Controles de envolvente y acabados:**
    - `Nombre del mueble` + `Ambiente` (`Cocina`, `Baño`, `Oficina`, `Comercio`, `Hogar`).
    - Medidas base (`Ancho`, `Profundidad`, `Alto`) con `DraggableNumberInput` en `mm` o `m`.
    - Selector visual de **Espesor** (`15 / 18 / 25 mm`), **Apoyo** (*Piso / Zócalo / Patas / Suspendido*), **Cubierta** (*Entre costados / Con vuelo / Abierta*) y **Fondo** (*Con fondo / Abierto*).
    - Selector rápido de **Acabados** (*Casco*, *Frentes de puerta/cajón*, *Cubierta*, *Herrajes*) usando `ARCHITECTURAL_FINISHES`.
  - **3. Diagrama Frontal Interactivo 2D + Inspector del Vano Seleccionado:**
    - Renderizar un alzado frontal SVG limpio y proporcional de los vanos del mueble donde cada hueco muestra su medida útil en vivo (en `mm` o `m`) y su contenido (*Abierto · 2 repisas*, *2 Puertas*, *3 Cajones*).
    - Al hacer clic en un vano, resaltar el hueco y mostrar sus **acciones en 1 clic**:
      - **Dividir hueco:** `[Dividir en 2 columnas]` `[Dividir en 3 columnas]` `[Dividir arriba / abajo]` (y botón `[Fusionar / Subir al vano padre]` para deshacer una división).
      - **Ancho / Alto de este tramo:** `[Automático proporcional]` o `[Medida fija]` (en `mm` / `m`).
      - **Interior:** Stepper `- / +` de **Repisas** (`0..8`) + toggle **Barra colgador**.
      - **Frente:** Chips visuales **`Abierto`** | **`1 Puerta`** *(Izq/Der)* | **`2 Puertas`** | **`Cajones`** *(selector `1..6`)*.
- `frontend/src/viewport/FurnitureScene.tsx`:
  - Sincronizar la selección entre el visor 3D y el árbol de vanos: al hacer clic en una repisa, puerta, cajón o divisor perteneciente a un vano en el visor 3D (o en un volumen guía sutil cuando el vano está vacío), seleccionar automáticamente ese vano en `ModularBayBuilderView` y resaltarlo en 3D.
- `frontend/src/ui/__tests__/ModularBuilderUi.test.tsx`:
  - Pruebas de interacción verificando: selección de arquetipo, división de un vano en 2 columnas, asignación de cajones a la izquierda y puertas a la derecha, cambio de unidades a `mm` y guardado exitoso en el catálogo.

#### Criterios de aceptación
1. Crear desde cero un mueble de cocina o clóset personalizado con múltiples divisiones, cajones, puertas y repisas toma **menos de 45 segundos y 0 caracteres de código/fórmulas**.
2. El mueble guardado aparece en el Catálogo Visual con su miniatura SVG, conserva sus sliders elásticos (`Ancho`, `Profundidad`, `Alto`) en `InspectorPanel`, genera planos de corte exactos en `Corte y Costos` y puede arrastrarse en el `Compositor de Ambientes`.

---

### Parte 6 — Flujo Integral Catálogo ↔ Constructor ↔ Ambiente, Acciones HUD 3D y Suite Playwright E2E

**Objetivo:** Conectar todos los puntos de entrada de la aplicación para que descubrir y usar el nuevo constructor sea natural tanto diseñando un mueble aislado como armando un ambiente completo, cerrando con cobertura End-to-End en Chromium real.

#### Alcance y archivos objetivo
- `frontend/src/ui/TemplateCatalogModal.tsx` y `frontend/src/App.tsx`:
  - Añadir una primera tarjeta destacada **`+ Crear mueble a medida`** en la grilla del Catálogo Visual (además del botón de cabecera), disponible tanto en modo **Mueble** como al pulsar *"Añadir mueble"* desde el **Compositor de Ambientes** (si viene desde Ambiente, al pulsar *"Guardar y colocar en sala"* inserta automáticamente el nuevo mueble en el ambiente y vuelve al modo Ambiente).
  - En las tarjetas de muebles propios del catálogo, añadir acciones rápidas claras: **`Editar diseño`**, **`Duplicar`** y **`Eliminar`**.
- `frontend/src/viewport/ViewportHud.tsx` y `frontend/src/App.tsx`:
  - Cuando el constructor esté abierto y haya una pieza o vano seleccionado en 3D, enriquecer la tarjeta `Pieza seleccionada` del HUD con botones contextuales rápidos (*Ir a su configuración*, *Cambiar acabado*, *Eliminar pieza/contenido*) para reducir viajes visuales entre el lienzo 3D y el panel lateral.
- `frontend/e2e/architect-builder.spec.ts` (Nuevo) y `frontend/README.md`:
  - Crear suite Playwright E2E cubriendo el recorrido completo de un arquitecto sin programación:
    1. Cambiar unidades a `mm`, abrir `+ Crear mueble a medida` y elegir un arquetipo en el **Asistente Modular por Vanos**.
    2. Dividir un vano en columnas, configurar cajones y puertas, probar el slider de `Ancho` en vivo, aplicar `Ctrl+Z` y `Ctrl+Y`, y guardar el mueble.
    3. Verificar que calcula tableros/tapacantos/herrajes en `Corte y Costos`, compila un script Revit `.py` válido (`PAYLOAD_B64` decodificable con `SymbolicLines` y `Mat_*`) y se coloca sin colisiones en el `Compositor de Ambientes`.
  - Actualizar `frontend/README.md` documentando el nuevo flujo para arquitectos (*Asistente Modular por Vanos*, *Modo Piezas por Anclaje* y *Modo Experto*).

#### Criterios de aceptación
1. Toda la suite unitaria (`npm test`), verificación de tipos (`npm run typecheck`), build de producción (`npm run build`, manteniendo chunks `< 800 kB`) y suite E2E completa (`npm run test:e2e`) pasan al 100 %.
2. Un arquitecto puede ir desde el catálogo o desde una sala en modo Ambiente, diseñar un mueble a medida en milímetros sin escribir ninguna fórmula, colocarlo en el espacio y exportarlo a Revit / IFC / PDF / Corte 2D en un flujo continuo.

---

## Cómo usar este plan en nuevos chats

Para mantener cada implementación limpia, enfocada y fácil de revisar, ejecuta **una Parte por sesión** con un prompt como:

> *"Lee `frontend/docs/designs/architect_builder_plan.md` y ejecuta únicamente la **Parte X**. Respeta la pureza de `src/core/`, corre `npm run typecheck && npm test && npm run build` en `frontend/` al terminar y marca la Parte X como `[x] Completada` en la tabla del plan."*
