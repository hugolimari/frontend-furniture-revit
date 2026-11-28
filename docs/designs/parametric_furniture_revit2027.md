# Diseñador Paramétrico 3D de Muebles y Generador pyRevit (Revit 2027)

*   **Author:** hugolimari
*   **Status:** Proposed
*   **Date:** 2026-11-27

--------------------------------------------------------------------------------

## Overview

Aplicación web 100 % del lado del cliente (SPA sin servidor ni base de datos, desplegable como sitio estático en Cloudflare Pages o Vercel desde `frontend/`) que permite configurar mobiliario paramétrico en 3D a partir de plantillas cerradas y exportar un único script Python (`.py`) autocontenido para ejecutarse manualmente mediante pyRevit dentro del Editor de Familias de **Autodesk Revit 2027** (motor IronPython 2.7).

La aplicación separa la lógica pura de dominio (`src/core/`, sin dependencias de React, Three.js ni del DOM) de la interfaz CAD y del visor WebGL (`@react-three/fiber`, `@react-three/drei`). Las plantillas operan en metros sobre coordenadas Z-up nativas de Revit, validan tolerancias geométricas en el navegador y se exportan combinando un payload **JSON IR codificado en Base64 (`PAYLOAD_B64`)** con un **núcleo estático en IronPython 2.7** dentro de un archivo `.py` único.

## The Problem

Crear familias paramétricas detalladas de mobiliario o equipamiento sanitario/comercial en Autodesk Revit exige construir manualmente planos de referencia, extrusiones, calados curvos, materiales y parámetros de visibilidad, o bien redactar scripts ad-hoc en IronPython que suelen fallar por problemas recurrentes:

1. **Desfase de unidades y tolerancias B-Rep:** Las APIs internas de Revit esperan pies decimales (`1 / 0.3048`) y rechazan segmentos o arcos inferiores a `Application.ShortCurveTolerance` (`~0.00079 m`, acotado en este sistema a un mínimo de `>= 0.003 m`). Un script manual con medidas acopladas que colisionan (p. ej. bachas en esquina L o columnas demasiado estrechas) aborta la transacción al ejecutarse en Revit.
2. **Acoplamiento a scripts rígidos e incompatibilidad de versión:** Editar medidas manualmente dentro de código Python disperso es lento y propenso a errores de sintaxis IronPython 2.7, incompatibilidades con `SpecTypeId` / `GroupTypeId` / `ElementId` de 64 bits de Revit 2027 o plantillas `.rft` (Revit Family Template) sin `CurrentType`.
3. **Desincronización entre geometría horneada y parámetros editables:** Exponer parámetros de longitud editables en Revit sobre geometría no restringida a planos de referencia induce a modificar cotas en Propiedades de Tipo sin alterar el sólido 3D.

**Solución propuesta:** Realizar la edición dimensional interactiva en el navegador con retroalimentación 3D en tiempo real, validación geométrica preventiva y clamping no destructivo, generando hacia Revit 2027 geometría horneada con precisión de cuantización de `0.1 mm` (`1e-4 m`) junto con metadatos informativos bloqueados en Propiedades de Tipo (`Info_*`) y parámetros `Yes/No` dinámicos vinculados a `IS_VISIBLE_PARAM`.

## Goals

*   **Ejecución 100 % cliente:** Operar íntegramente en el navegador (React + TypeScript + Vite + Tailwind CSS + Three.js + Lucide Icons) sin backend ni base de datos.
*   **Paridad dimensional Web–Revit 2027:** Mantener paridad geométrica dentro de la tolerancia de cuantización de `0.1 mm` (`1e-4 m`) en metros Z-up (rotación `-90°` en X en Three.js, vista de planta ortográfica con `+X` derecha y `+Y` Revit arriba) y conversión `M_TO_FT = 1.0 / 0.3048` hacia Revit 2027 (`SpecTypeId`, `GroupTypeId`, `ElementId` 64-bit).
*   **Validación B-Rep preventiva:** Verificar antes de exportar que toda primitiva emitida cumpla segmentos/espesores/cuerdas `>= 0.003 m`, `zFin > zIni`, `rExt > rInt`, y que la distribución paramétrica de cada plantilla mantenga los calados dentro de su contorno sin solaparse, mediante clamping no destructivo (`RequestedInputState` vs `ResolvedGeometryState`).
*   **Extensibilidad por configuración:** Permitir agregar nuevas plantillas (`TemplateDefinition`) en `src/core/` sin modificar el compilador Python, el visor 3D ni el inspector lateral.
*   **Integridad en Propiedades de Familia:** Mantener parámetros `Info_*` bloqueados por fórmula constante en milímetros enteros (`"1600 mm"`) como metadatos de solo lectura en Propiedades de Tipo (sin depender de Shared Parameters), mientras los controles `Yes/No` (y fórmulas `not(...)` de estados excluyentes) permanecen editables dinámicamente en Revit.
*   **Entrega verificable en 3 hitos:**
    *   *Hito A:* Andamiaje Vite, núcleo `src/core/`, compilador `PAYLOAD_B64` + núcleo estático IronPython 2.7, plantilla `estanteria`, visor 3D/Planta, i18n `ES | EN`, selector `m | mm`, persistencia `localStorage` y suite Vitest.
    *   *Hito B:* Plantilla `lavamanos` (recto y en L fija) con calados ovalados, bachas, desagües, griferías y distribución acoplada a `profundidad_meson`.
    *   *Hito C:* Plantilla `mostrador_caja` (barra alta L, listones, POS, gaveta doble estado con `not(...)`, tabique, silla con `arc_band`), guía `.rft` completa e import/export de presets `.json`.

## Non-Goals

*   Backend, base de datos, autenticación o almacenamiento remoto.
*   Retrocompatibilidad con Revit 2018–2023 (`ParameterType`, `BuiltInParameterGroup`, `DisplayUnitType`, `.IntegerValue`).
*   Generación de extensión `.zip` para pyRevit, empaquetado `fflate`, lectura automática del portapapeles de Windows o ejecución vía `execfile` en v1.
*   Shared Parameters (`DefinitionFile` / `ExternalDefinition`) para exponer `Info_*` en tablas de planificación o etiquetas de proyecto en v1.
*   Flexing dimensional paramétrico bidireccional dentro de Revit mediante restricciones de cotas y planos de referencia alineados (`NewAlignment`), ni creación de `ReferencePlane` en `ViewPlan`.
*   Conectores MEP (`PipeConnector`, `ElectricalConnector`), familias hospedadas en muro/techo o renderizado fotorrealista.
*   Exportación a otros formatos fuera de scripts Python para Revit 2027 (IFC, Rhino, AutoCAD, ArchiCAD).

## Critical User Journeys (CUJs)

### CUJ 1: Configurar un mueble con clamping dinámico y cambio de unidades
*   **Given**: El usuario abre la aplicación web en un navegador moderno; la plantilla activa carga sus valores por defecto (o los recuperados de `localStorage`).
*   **When**: Cambia la unidad visual a `mm`, arrastra el ancho total por debajo del mínimo necesario para la cantidad actual de módulos/bachas, o alterna el idioma `ES | EN`.
*   **Then**: El visor 3D actualiza la geometría sin reconstruir el estado solicitado por el usuario, aplica el conteo efectivo máximo válido mostrando un aviso no bloqueante de clamping, mantiene toda dimensión `>= 0.003 m` y guarda la configuración en `localStorage`.

### CUJ 2: Inspección espacial en 3D y planta ortográfica
*   **Given**: Existe un modelo activo con geometría en coordenadas positivas y/o negativas (p. ej. silla del cajero en `Y = -0.32 m`).
*   **When**: El usuario alterna entre vista Perspectiva 3D (orientada al lado de uso principal), Planta Ortográfica y vistas de alzado, o cambia un toggle `Yes/No` de visibilidad.
*   **Then**: La vista en planta muestra `+X` a la derecha y `+Y` de Revit arriba (con paneo/zoom activos y rotación bloqueada para evitar inversión de eje), los elementos cambian visibilidad sin reconstruir `ModelIR` ni regenerar `BufferGeometry`, la cámara no reencuadra durante el arrastre y el origen `(0,0,0)` permanece visible.

### CUJ 3: Exportar y ejecutar el script en Revit 2027 (pyRevit)
*   **Given**: El usuario selecciona la `BuiltInCategory` deseada en la pestaña `Revit / LOD` y abre una plantilla métrica no hospedada `.rft` en Revit 2027.
*   **When**: Copia o descarga el archivo `.py` autocontenido desde la web, revisa la guía `.rft` (`ES/EN`) y lo ejecuta manualmente mediante pyRevit (motor IronPython 2.7).
*   **Then**: El script valida entorno (`doc.IsFamilyDocument`, motor IronPython 2.7, detección de elementos `GenericForm` previos), crea materiales, metadatos `Info_*` bloqueados, parámetros `Yes/No` dinámicos, visibilidad LOD (`FamilyElementVisibility`) y sólidos dentro de una `Transaction` única con `RollBack()` ante error, cumpliendo las pruebas de aceptación definidas en la verificación.

--------------------------------------------------------------------------------

## Technical Plan (Architecture)

### 1. Estructura de Capas y Frontera de Pureza (`src/core/`)

El proyecto reside en la carpeta `frontend/` del repositorio (`frontend-furniture-revit.git`), dividido en cuatro capas unidireccionales:

```text
+-----------------------------------------------------------------------+
|  src/ui/ (React + Tailwind CSS + Lucide Icons)                        |
|  Topbar 44px | Inspector (Parametros/Materiales/Revit-LOD) | Export   |
+-------------------+-------------------------------+-------------------+
                    |                               |
                    v                               v
+-----------------------------------+   +-------------------------------+
|  src/viewport/ (R3F / Three.js)   |   |  src/services/ (Browser I/O)  |
|  - Adaptador SolidPrimitive->Mesh |   |  - localStorage (PresetV1)    |
|  - Root -90 deg X, bevel=false    |   |  - Import/Export .json (HitoC)|
|  - Camara Iso/Planta/Frente/Post  |   |  - Clipboard + Descarga .py   |
|  - .dispose() + ErrorBoundary     |   |  - Guia .rft (ES/EN)          |
+-------------------+---------------+   +---------------+---------------+
                    |                                   |
                    +-----------------+-----------------+
                                      |
                                      v
+-----------------------------------------------------------------------+
|  src/core/ (TypeScript puro — sin imports de React, Three.js ni DOM)  |
|  1. Catalogo de plantillas (TemplateDefinition)                       |
|  2. Resolucion 2 etapas: resolveParams(raw) -> buildModel(resolved)   |
|  3. Validador directo B-Rep (>= 0.003 m, arc_band, bounds)            |
|  4. Compilador Base64 JSON IR + Kernel Estatico IronPython 2.7        |
+-----------------------------------------------------------------------+
```

La exclusión de tipos del DOM y dependencias externas en `src/core/` se verifica estáticamente mediante `tsconfig.core.json` con `"lib": ["ES2022"]`, `"types": []` y exclusión de `src/core/__tests__/**`, complementado con una prueba Vitest de análisis de imports.

### 2. Contratos del Núcleo Geométrico (`types.ts` y `sanitizer.ts`)

Todas las coordenadas y dimensiones internas en `src/core/` operan en **metros** sobre el sistema **Z-up** nativo de Revit (`+X` derecha, `+Y` fondo, `+Z` altura). Todas las primitivas son extrusiones verticales válidas de `zIni` a `zFin` (`zFin - zIni >= 0.003 m`):

```typescript
type Language = 'es' | 'en';
type UnitMode = 'm' | 'mm';
type RevitCategoryId = 'OST_Furniture' | 'OST_Casework' | 'OST_PlumbingFixtures' | 'OST_GenericModel';
type ParamValue = number | boolean | string;
type Bounds3D = [number, number, number, number, number, number]; // [minX, maxX, minY, maxY, minZ, maxZ]

interface LodVisibility {
  coarse: boolean;
  medium: boolean;
  fine: boolean;
  plan: boolean;
}

type Loop2D =
  | { type: 'points'; points: Array<[number, number]> }
  | { type: 'circle'; cx: number; cy: number; radius: number }
  | { type: 'stadium'; cx: number; cy: number; rMinor: number; halfStraight: number; orientation: 'H' | 'V' };

type SolidPrimitive =
  | {
      kind: 'box';
      id: string;
      x1: number; y1: number; x2: number; y2: number;
      zIni: number; zFin: number;
      materialId: string;
      lod: LodVisibility;
      visibilityParamId?: string;
    }
  | {
      kind: 'cylinder';
      id: string;
      cx: number; cy: number; radius: number;
      zIni: number; zFin: number;
      materialId: string;
      lod: LodVisibility;
      visibilityParamId?: string;
    }
  | {
      kind: 'polygon';
      id: string;
      outer: Array<[number, number]>;
      holes?: Loop2D[];
      zIni: number; zFin: number;
      materialId: string;
      lod: LodVisibility;
      visibilityParamId?: string;
    }
  | {
      kind: 'stadium';
      id: string;
      cx: number; cy: number;
      rMinor: number; halfStraight: number; orientation: 'H' | 'V';
      innerHole?: { rMinor: number; halfStraight: number };
      zIni: number; zFin: number;
      materialId: string;
      lod: LodVisibility;
      visibilityParamId?: string;
    }
  | {
      kind: 'arc_band';
      id: string;
      cx: number; cy: number;
      rInt: number; rExt: number; angIni: number; angFin: number;
      zIni: number; zFin: number;
      materialId: string;
      lod: LodVisibility;
      visibilityParamId?: string;
    };

interface MaterialSpec {
  id: string;
  revitName: string;
  label: Record<Language, string>;
  rgb: [number, number, number];
  shininess: number;
  smoothness: number;
}

interface ParamDescriptor {
  id: string;
  kind: 'number' | 'boolean' | 'enum';
  label: Record<Language, string>;
  group: Record<Language, string>;
  revitBinding: 'structural' | 'info_length' | 'visibility_yesno';
  revitName?: string; // obligatorio cuando revitBinding !== 'structural'; regex ^[A-Za-z_][A-Za-z0-9_]*$
  defaultValue: ParamValue;
  min?: number;
  max?: number;
  step?: number;
  options?: Array<{ value: string; label: Record<Language, string> }>;
  visibleWhen?: Record<string, ParamValue>;
}

interface DerivedParam {
  id: string;
  revitName: string; // ^[A-Za-z_][A-Za-z0-9_]*$
  label: Record<Language, string>;
  op: 'not';
  sourceParamId: string;
}

interface ClampNotice {
  code: string;
  paramId: string;
  requested: number;
  applied: number;
  reasonKey: string;
  vars: Record<string, string | number>;
}

interface ModelIR {
  templateId: string;
  typeName: string;
  category: RevitCategoryId;
  primitives: SolidPrimitive[];
  materials: MaterialSpec[];
  infoParams: Array<{ revitName: string; meters: number }>;
  visibilityParams: Array<{ id: string; revitName: string; defaultValue: boolean }>;
  derivedParams: Array<{ id: string; revitName: string; op: 'not'; sourceRevitName: string; resolvedValue: boolean }>;
  identity: { description: string; typeComments: string };
  fullBounds: Bounds3D;
  activeBounds: Bounds3D;
}
```

**Validación directa en `sanitizer.ts`:**
1. **Cuantización y tolerancia mínima:** `quantizeMeters(v)` redondea a `1e-4 m` (`0.1 mm`) y rechaza valores no finitos (`!Number.isFinite`). Cada primitiva debe cumplir `zFin - zIni >= 0.003 m`, `x2 - x1 >= 0.003 m`, `y2 - y1 >= 0.003 m` y `radius >= 0.003 m`.
2. **`polygon` y `stadium`:** Se verifica que `outer` tenga al menos 3 vértices y que cada segmento lineal mida `>= 0.003 m`, normalizando sentido `CCW` exterior y `CW` en `holes` mediante área signada. Cuando `halfStraight < 0.0015 m` en `stadium` (primitiva o hueco), se reemplaza por un `circle` de dos arcos semicirculares. La no colisión entre huecos y contorno se garantiza por la matemática paramétrica de cada plantilla.
3. **`arc_band`:** Convención `0 rad = +X`, `+pi/2 = +Y`, sentido CCW con `angFin > angIni` y barrido `0.05 rad <= sweep <= 1.95 * pi`. Se valida `rExt - rInt >= 0.003 m` y cuerda interna mínima `>= 0.003 m` en ambos casos: `2 * rInt * sin(sweep / 2) >= 0.003 m` cuando `sweep <= pi`, y `2 * rInt * sin(sweep / 4) >= 0.003 m` cuando `sweep > pi` (subdivisión en dos mitades iguales).
4. **Evaluación compartida de visibilidad y bounds:** `evalVisibilityParam(paramId, resolvedParams, derivedParams)` (residiendo en `sanitizer.ts` / `types.ts`, sin archivo `visibility.ts` separado) determina si cada primitiva está activa para calcular `activeBounds`, incluyendo extremos cardinales (`0, pi/2, pi, 3*pi/2`) en `arc_band` y coordenadas negativas (`Y < 0`). Ante violaciones B-Rep irrecuperables, `validateModelIR(model)` lanza un `GeometryValidationError` tipado (`{ primitiveId, code, message }`) y bloquea la exportación.

### 3. Contrato `TemplateDefinition` y Resolución en Dos Etapas

```typescript
interface TemplateDefinition {
  id: string;
  version: number;
  label: Record<Language, string>;
  description: Record<Language, string>;
  defaultCategory: RevitCategoryId;
  viewportHint: {
    usageDirection: [number, number, number];
    frontSideLabel: '+Y' | '-Y' | '+X' | '-X';
  };
  params: ParamDescriptor[];
  derivedParams: DerivedParam[];
  defaultMaterials: MaterialSpec[];
  resolveParams(raw: Record<string, ParamValue>): {
    resolved: Record<string, ParamValue>;
    notices: ClampNotice[];
  };
  buildModel(resolved: Record<string, ParamValue>, materials: Record<string, MaterialSpec>): ModelIR;
}
```

*   `rawInput` permanece intacto en memoria y en `localStorage`; `resolveParams(raw)` es puro e idempotente.
*   Los parámetros `visibility_yesno` y `derivedParams` no suprimen primitivas dentro de `buildModel()`; todas las primitivas se emiten etiquetadas con `visibilityParamId` (p. ej. `'Abrir_Gaveta_Dinero'` o `'Vis_Gaveta_Cerrada'`).

### 4. Especificación Paramétrica Exacta de las 3 Plantillas (Hitos A, B y C)

1.  **Hito A — `estanteria` (default `OST_Furniture`):**
    *   Parámetros: `ancho_total` (`0.60–3.00 m`, `1.60`, `Info_Ancho_Total`), `alto_total` (`0.80–2.60 m`, `2.00`, `Info_Alto_Total`), `profundidad` (`0.25–0.60 m`, `0.35`, `Info_Profundidad`), `espesor_tablero` (`0.015–0.040 m`, `0.025`, structural), `alto_zocalo` (`0.05–0.15 m`, `0.08`, structural), `columnas` (`1–6`, `3`, structural), `niveles` (compartimentos verticales `2–8`, `5`, structural).
    *   Clamping: `maxCols = floor((ancho_total - t) / (0.25 + t))`; `maxNiveles = floor((alto_total - alto_zocalo - t) / (0.22 + t))` (generando `niveles + 1` tableros horizontales).
    *   Geometría en metros (`X: [0, ancho_total]`, `Y: [0, profundidad]`, `Z: [0, alto_total]`):
        *   Costados laterales izquierdo `[0, t]` y derecho `[ancho_total - t, ancho_total]`: `Y: [0, yBodyMax]`, `Z: [0, alto_total]` (bajan hasta `Z = 0` para que ocultar el zócalo en Revit no deje sólidos flotantes), donde `yBodyMax = profundidad - 0.006`.
        *   Tableros horizontales (`i = 0..niveles`): en `[t, ancho_total - t]`, `Y: [0, yBodyMax]`, `Z` repartidos uniformemente desde `alto_zocalo` hasta `alto_total - t`.
        *   Divisores verticales internos (`j = 1..columnas - 1`): `Z: [alto_zocalo + t, alto_total - t]`, `Y: [0, yBodyMax]`.
        *   Panel trasero (`Mostrar_Panel_Trasero`, `Yes/No`, default `true`, `lod.plan = true`): `box` en `[0, ancho_total]`, `Y: [profundidad - 0.006, profundidad]`, `Z: [0, alto_total]`.
        *   Zócalo frontal y trasero (`Mostrar_Zocalo`, `Yes/No`, default `true`, `lod.plan = false`): `box` frontal retranqueado `Y: [0.03, 0.03 + t]` y trasero `Y: [yBodyMax - t, yBodyMax]`, `X: [t, ancho_total - t]`, `Z: [0, alto_zocalo]`.
        *   Puertas inferiores (`Mostrar_Puertas_Inferiores`, `Yes/No`, default `false`, `lod.plan = true`): cubren únicamente el **primer compartimento inferior** (`Z: [alto_zocalo + t + 0.003, alto_zocalo + t + altoVano - 0.003]`), en `Y: [-0.020, -0.002]` (frente al tablero). Si el vano de columna `<= 0.55 m`: 1 hoja con holgura perimetral `0.003 m`; si `> 0.55 m`: 2 hojas simétricas con junta central `0.003 m`. Cada hoja lleva un tirador cilíndrico vertical (`radius = 0.007 m`, altura `0.12 m`, centrado verticalmente en la hoja y a `0.035 m` del borde de apertura en `Y = -0.030 m`).
    *   Materiales: Estructura (`206, 174, 134`), Fondo (`238, 240, 242`), Zócalo y Herrajes (`58, 62, 68`).
    *   Cámara inicial: `usageDirection: [-0.65, -1.0, 0.55]`, `frontSideLabel: '-Y'`.

2.  **Hito B — `lavamanos` (default `OST_PlumbingFixtures`, basado en `frontend/docs/references/lavamanos_l.py`):**
    *   Parámetros: `modo` (`'L' | 'straight'`, default `'L'`, structural), `ancho_total_x` (`Info_Ancho_Total_X`), `largo_total_y` (`Info_Largo_Total_Y`, visible cuando `modo === 'L'`), `profundidad_meson` (`0.50–0.80 m`, default `0.60`, `Info_Profundidad_Meson`), `altura_total` (`0.75–1.00 m`, default `0.90`, `Info_Altura_Total`), `cantidad_bachas` (`1–6`, default `3`, structural). Orientación en L fija (tramo inferior sobre `+X` en `Y: [0, profundidad_meson]` y brazo derecho sobre `+Y` en `X: [ancho_total_x - profundidad_meson, ancho_total_x]`, muro en `Y = 0` y `X = ancho_total_x`).
    *   Clamping dinámico en función de `profundidad_meson`:
        *   En `'straight'`: `ancho_total_x` en `[0.65, 3.00 m]` (default `1.40 m`); `maxBachas = max(1, floor((ancho_total_x - 0.16) / 0.52))`.
        *   En `'L'`: `minArm = profundidad_meson + 0.65` para garantizar tramo libre fuera de la esquina (`profundidad_meson x profundidad_meson`); así `ancho_total_x` y `largo_total_y` se acotan dinámicamente a `[profundidad_meson + 0.65, 3.00 m]` (con default `1.40 m` y `1.58 m` a profundidad `0.60 m`, cumpliendo `1.40 >= 1.25`). La capacidad en cada brazo libre es `capX = floor((ancho_total_x - profundidad_meson - 0.16) / 0.52)` y `capY = floor((largo_total_y - profundidad_meson - 0.16) / 0.52)`, con `maxBachas = max(1, capX + capY)`. Las bachas se reparten proporcionalmente entre ambos brazos dentro de sus zonas libres sin invadir el cuadrado de esquina `[ancho_total_x - profundidad_meson, ancho_total_x] x [0, profundidad_meson]`.
    *   Geometría: Encimera `polygon` (`Z: [altura_total - 0.14, altura_total]`) con huecos `stadium` (`rMinor = 0.145 m`, `halfStraight = 0.065 m`), pared de bacha (`stadium` con `rMinor = 0.167 m` e `innerHole`, `Z: [altura_total - 0.22, altura_total + 0.008]`), fondo (`Z: [altura_total - 0.24, altura_total - 0.22]`), desagüe (`r = 0.032 m`, `Z: [altura_total - 0.22, altura_total - 0.215]`), sifón (`r = 0.022 m`, `Z: [altura_total - 0.40, altura_total - 0.24]`, `lod.plan = false`), grifería (`roseta r=0.028`, `cuerpo r=0.020`, `pico box 0.024 x 0.13`, `Z` desde `altura_total` hasta `altura_total + 0.145`), zócalo superior de muro `0.02 m` espesor × `0.08 m` altura (`Mostrar_Zocalo_Superior_Muro`, `Yes/No`, `lod.coarse = false`), y gabinete inferior retranqueado `0.06 m` (`Z: [0, 0.10]` zócalo y `[0.10, altura_total - 0.14]` cuerpo, `Mostrar_Gabinete_Inferior`, `Yes/No`, `lod.plan = false`).
    *   Cámara inicial: `usageDirection: [-0.85, 0.85, 0.70]`, `frontSideLabel: '+Y'`.

3.  **Hito C — `mostrador_caja` (default `OST_Furniture`, basado en `frontend/docs/references/mostrador_caja.py`):**
    *   Parámetros: `largo_total_x` (`2.20–7.00 m`, `5.40`, `Info_Largo_Total_X`), `largo_modulo_caja_x` (`1.00–1.80 m`, `1.20`, `Info_Largo_Modulo_Caja_X`, acotado a `<= largo_total_x - 1.00`), `fondo_mostrador_y` (`0.65–1.10 m`, `0.80`, `Info_Profundidad_Mostrador_Y`), `altura_atencion` (`1.00–1.25 m`, `1.10`, `Info_Altura_Mostrador_Atencion`), `altura_trabajo` (`0.80–1.00 m`, `0.90`, `Info_Altura_Mesa_Trabajo`), `altura_escritorio` (`0.70–0.82 m`, `0.78`, structural), `cantidad_listones` (`4–40`, `28`, clamped por `(x_ini_caja - 0.10) / 0.035`).
    *   Toggles y fórmula derivada: `Abrir_Gaveta_Dinero` (default `false`), `Vis_Gaveta_Cerrada` (`DerivedParam` `not(Abrir_Gaveta_Dinero)`), `Mostrar_Silla_Cajero` (default `true`), `Mostrar_Tabique_Lateral` (default `true`), `Mostrar_Equipo_POS` (default `true`).
    *   Geometría y offsets principales: Zócalo latón `[0.02, largo_total_x - 0.02] x [0.02, fondo - 0.02]`, `Z: [0, 0.08]` (`lod.plan = false`); cuerpo bajo izquierdo `[0.80, x_ini_caja] x [0, y_med]`, `Z: [0.08, altura_trabajo]`; barra alta L `polygon` (`Z: [0.08, altura_atencion]`) con canto latón y tope mármol `0.035 m`; listones `0.02 m` en `Y: [-0.015, 0]`, `Z: [0.08, altura_trabajo]`; módulo de caja `[x_ini_caja, x_tot]` dividido en bloque lateral `0.34 m` y zona cobro (`Z: [0.08, altura_trabajo]` + protector mármol/latón hasta `altura_atencion`); equipo POS (`Mostrar_Equipo_POS`); escritorio cajero `Z: [altura_escritorio - 0.04, altura_escritorio]`; carcasa gaveta siempre visible, frente + cerradura vinculados a `Vis_Gaveta_Cerrada`, y bandeja extraída `-0.275 m` hacia `-Y` vinculada a `Abrir_Gaveta_Dinero`; tabique lateral `x_tot - 0.08..x_tot`, `Y: [-0.45, 0]` (`Mostrar_Tabique_Lateral`); silla de cajero en `cy = -0.32 m` (`base r=0.20`, `piston r=0.028`, `aro r=0.16`, `asiento r=0.21` y respaldo `arc_band` `rInt=0.18`, `rExt=0.22`, `angIni=1.15*pi`, `angFin=1.85*pi`, `Z: [0.50, 0.84]`) vinculada a `Mostrar_Silla_Cajero`.
    *   Cámara inicial: `usageDirection: [-0.55, -1.0, 0.65]`, `frontSideLabel: '-Y'`.

### 5. Compilador hacia Revit 2027 (`PAYLOAD_B64` + Kernel Estático IronPython 2.7)

`compileRevit2027(model: ModelIR, options?: { typeName?: string }): string` valida `model` con `validateModelIR(model)`, serializa el payload a UTF-8 Base64 (`PAYLOAD_B64 = "..."`, ASCII puro) y lo ensambla con un único kernel estático para IronPython 2.7 en Revit 2027:

```text
Archivo generado: <template_id>_revit2027.py (LF \n, sin BOM)
├── Linea 1: # -*- coding: utf-8 -*-
├── Linea 2: #! python2
├── Linea 3: from __future__ import division
├── Imports Revit 2027 (.NET / IronPython 2.7): base64, json, math, sys, clr,
│   System.Int64, Autodesk.Revit.DB (Transaction, XYZ, Plane, SketchPlane, Line,
│   Arc, CurveArray, CurveArrArray, Material, Color, FilteredElementCollector,
│   BuiltInParameter, BuiltInCategory, Category, GenericForm, FamilyElementVisibility,
│   FamilyElementVisibilityType, SpecTypeId, GroupTypeId), Autodesk.Revit.UI (TaskDialog, TaskDialogCommonButtons, TaskDialogResult)
├── PAYLOAD_B64 = "..."
└── Kernel estatico IronPython 2.7:
    ├── 1. Preflight motor y documento:
    │      verificar 'IronPython' in sys.version y sys.version_info[0] == 2;
    │      obtener doc = __revit__.ActiveUIDocument.Document; abortar si not doc.IsFamilyDocument
    ├── 2. Preflight duplicacion:
    │      si FilteredElementCollector(doc).OfClass(GenericForm).GetElementCount() > 0:
    │      mostrar TaskDialog Yes/No advirtiendo que ya existe geometria previa y cancelar si el usuario no confirma
    ├── 3. Transaction global unica ('t = Transaction(doc, ...)'):
    │      tracking de current_prim_id, current_prim_kind y current_z_range; RollBack() + TaskDialog en except
    ├── 4. Categoria 64-bit:
    │      bic = getattr(BuiltInCategory, payload["category"]); cat = Category.GetCategory(doc, bic);
    │      si cat is not None y doc.OwnerFamily.IsAppropriateCategoryId(cat.Id): asignar FamilyCategory = cat
    ├── 5. Materiales:
    │      buscar por nombre en FilteredElementCollector(doc).OfClass(Material); si no existe, Material.Create y asignar Color(r,g,b), Shininess, Smoothness
    ├── 6. FamilyManager:
    │      si fm.CurrentType is None: fm.NewType("Default") (o payload["typeName"]);
    │      Info_* -> AddParameter(name, GroupTypeId.IdentityData, SpecTypeId.Length, False) + SetFormula(p, "<int_mm> mm") (NUNCA fm.Set() despues de SetFormula);
    │      Yes/No -> AddParameter(name, GroupTypeId.Visibility, SpecTypeId.Boolean.YesNo, True) + fm.Set(p, 1 o 0);
    │      Derived -> AddParameter(name, GroupTypeId.Visibility, SpecTypeId.Boolean.YesNo, True) + SetFormula(p, "not(<source>)") (NUNCA fm.Set())
    ├── 7. Cache de SketchPlane y Constructores B-Rep (M_TO_FT = 1.0 / 0.3048):
    │      SketchPlane compartido por z_ini_ft redondeado; todos los XYZ del perfil con Z = z_ini_ft;
    │      box, cylinder (2 semi-arcos 0..pi, pi..2*pi), polygon (outer + holes points/circle/stadium),
    │      stadium (con degradacion circular), arc_band (biseccion > pi en 2 arcos iguales + CreateReversed() + GetEndPoint compartido)
    └── 8. Material, LOD y Visibilidad por Extrusion:
           asignar MATERIAL_ID_PARAM; aplicar FamilyElementVisibility (IsShownInCoarse/Medium/Fine/TopBottom);
           si visibilityParamId existe, llamar fm.AssociateElementParameterToFamilyParameter(ext.get_Parameter(BuiltInParameter.IS_VISIBLE_PARAM), fam_param)
```

### 6. Visor 3D Three.js, UI CAD, i18n y Persistencia

*   **Paridad Three.js (`src/viewport/`):**
    *   Grupo raíz con `rotation={[-Math.PI / 2, 0, 0]}`; grilla métrica en `Z = 0`; tríada `(0,0,0)` y rótulos de orientación en suelo posicionados según `viewportHint.frontSideLabel`.
    *   `PrimitiveMesh.tsx`: `ExtrudeGeometry` recibe `{ depth: zFin - zIni, bevelEnabled: false, curveSegments: 32 }` con `position={[0, 0, zIni]}`; `BoxGeometry` se centra en `(zIni + zFin) / 2`; `CylinderGeometry` rota `+Math.PI / 2` en X y se centra en `(zIni + zFin) / 2`; huecos de `polygon` y `stadium.innerHole` se trazan en sentido `CW` (`THREE.Path`). Las `BufferGeometry` previas se liberan con `.dispose()` en `useEffect`.
    *   `ViewportControls.tsx`: Gestiona `PerspectiveCamera` (FOV `45°`) y `OrthographicCamera` a partir de `activeBounds`, con `OrbitControls`. En vista `Planta`, fija `camera.up.set(0, 0, -1)` mirando hacia `-Y` mundial y **bloquea la rotación (`enableRotate = false`, manteniendo zoom y paneo)**; al salir de `Planta` hacia `Iso`, `Frente` o `Posterior`, restaura `camera.up.set(0, 1, 0)` y `enableRotate = true`. La cámara solo reencuadra al cambiar de plantilla o pulsar `Encuadrar`.
    *   `<Canvas>` envuelto en `WebGLErrorBoundary` con escucha de `webglcontextlost` para conservar operativo el flujo de exportación.
*   **UI CAD y Controles (`src/ui/`):**
    *   Barra superior de `44 px` (`TopBar.tsx`): selector de plantilla, botones de vista (`Iso | Planta | Frente | Posterior | Encuadrar`), selector `m | mm`, conmutador `ES | EN`, importar/exportar `.json` (habilitado en Hito C), restablecer plantilla y botón `Exportar .py`.
    *   Inspector lateral derecho (`InspectorPanel.tsx`) con pestañas `Parámetros`, `Materiales` (selector de color RGB/hex por `MaterialSpec` y botón restablecer) y `Revit / LOD` (selector de `BuiltInCategory` y tabla de parámetros `Info_*` / `Yes/No` / fórmulas derivadas).
    *   Inputs numéricos `tabular-nums` con buffer de edición (validación al pulsar `Enter` o `blur`, `Esc` cancela) y control deslizante/arrastrable con paso sensible al rango, más avisos no bloqueantes de clamping.
    *   Compilación Python bajo demanda al abrir `ExportModal.tsx` o pulsar Copiar/Descargar, junto a guía `.rft` bilingüe (`ES/EN`) indicando el uso de plantillas métricas no hospedadas y motor **IronPython 2.7**.
*   **Persistencia (`WorkspacePresetV1`):**
    *   Clave en `localStorage`: `mueblegen:workspace:v1`, escrita con *debounce* `250 ms` bajo `try/catch`.

    ```typescript
    interface WorkspacePresetV1 {
      schemaVersion: 1;
      language: Language;
      unitMode: UnitMode;
      activeTemplateId: string;
      categoryOverrides: Partial<Record<string, RevitCategoryId>>;
      paramsByTemplate: Record<string, Record<string, ParamValue>>;
      materialsByTemplate: Record<string, Record<string, [number, number, number]>>;
    }
    ```

    *   Si `schemaVersion !== 1`, falla `JSON.parse`, o un campo no supera validación de tipo/rango (`Number.isFinite`, categoría en `RevitCategoryId`, RGB `[0..255]`), se restablece limpiamente a los valores por defecto pasando siempre por `resolveParams()`.

--------------------------------------------------------------------------------

## Alternatives Considered

### Alternative A: Soporte multi-versión de Revit (2018–2026+) vs. Objetivo exclusivo Revit 2027
*   **Pros**: Permitiría ejecutar scripts generados en instalaciones anteriores que usan `ParameterType` y `BuiltInParameterGroup`.
*   **Cons**: Obliga a mantener detección en 3 niveles (`<=2021`, `2022–2023`, `2024+`), bifurcaciones en `ElementId` de 32 vs 64 bits y pruebas cruzadas en múltiples versiones.
*   **Reason for Rejection**: El proyecto apunta exclusivamente a **Revit 2027**; usar directamente `SpecTypeId`, `GroupTypeId` y `ElementId` de 64 bits simplifica el núcleo Python y elimina ramas heredadas sin uso.

### Alternative B: Mini-extensión `.zip` de pyRevit con puente `execfile` desde portapapeles
*   **Pros**: Permite ejecutar el diseño en un clic dentro de Revit sin guardar archivos `.py`.
*   **Cons**: Introduce empaquetado `.zip` en cliente, bloqueo *Mark-of-the-Web* (`Zone.Identifier`) en Windows, superficie RCE en el portapapeles y errores de IronPython 2.7 por codificación UTF-8, BOM y namespaces de `execfile`.
*   **Reason for Rejection**: En v1 se prioriza ejecución manual copiando o descargando un `.py` autocontenido para pyRevit dentro de Revit 2027.

### Alternative C: Emisión imperativa de Python por plantilla vs. `PAYLOAD_B64` + Kernel estático IronPython 2.7
*   **Pros**: La emisión imperativa produce scripts más cortos cuando solo se usan cajas.
*   **Cons**: Exige rastrear dependencias de helpers para *tree-shaking*, duplica lógica de escape en TypeScript y expone errores de comillas/escapes al incrustar JSON literal en Python.
*   **Reason for Rejection**: Codificar el JSON IR en Base64 (`PAYLOAD_B64`) junto a un único kernel estático IronPython 2.7 elimina errores de sintaxis en cadenas y unifica las pruebas del generador.

### Alternative D: Shared Parameters (`DefinitionFile`) vs. `Info_*` editables vs. `Info_*` bloqueados en Propiedades
*   **Pros**: Los Shared Parameters permitirían tabular `Info_*` en schedules de proyecto.
*   **Cons**: Generar archivos temporales `.txt` de parámetros compartidos y mutar `Application.SharedParametersFilename` introduce estado frágil en disco y colisiones de GUID; dejar `Info_*` editables sin vínculo geométrico desincroniza dimensiones respecto al sólido.
*   **Reason for Rejection**: Se bloquean `Info_*` con fórmula constante en milímetros enteros (`"1600 mm"`) como metadatos de solo lectura en Propiedades de Tipo, manteniendo los Shared Parameters fuera del alcance v1.

### Alternative E: Motor pyRevit CPython 3, Add-in nativo C# o kernel WASM B-Rep
*   **Pros**: Un Add-in C# (.NET) evita scripts Python manuales; CPython 3 usa Python moderno; WASM (Manifold/OpenCascade.js) resuelve booleanas 3D generales.
*   **Cons**: Un Add-in C# requiere compilador MSBuild/Visual Studio e instalador MSI en máquinas de estudio; CPython 3 en pyRevit presenta menor estabilidad histórica con envoltorios COM/CLR en algunas utilidades de Revit; WASM añade megabytes al bundle cliente para geometría que aquí es puramente extrusión 2.5D.
*   **Reason for Rejection**: El núcleo estático IronPython 2.7 sobre extrusiones 2.5D mantiene el bundle ligero, cero compilación nativa y ejecución inmediata en pyRevit.

### Alternative F: Recorte de plantillas o simplificación de `LodVisibility`
*   **Pros**: Reducir a 1–2 plantillas o eliminar `LodVisibility` acorta los contratos iniciales.
*   **Cons**: Recortar `lavamanos` y `mostrador_caja` deja fuera calados ovalados y `arc_band`; eliminar `LodVisibility` impide ocultar sifones, zócalos y gabinetes en vistas de planta de Revit.
*   **Reason for Rejection**: Se conservan las 3 plantillas en entregas escalonadas (Hitos A/B/C) y se mantiene `LodVisibility` vinculado a `FamilyElementVisibility`.

--------------------------------------------------------------------------------

## Risks & Mitigations

*   **Escalabilidad de primitivas y tamaño de script:** Si una plantilla futura emitiera miles de sólidos, el tiempo de regeneración en Revit y el tamaño de `PAYLOAD_B64` crecerían linealmente. Mitigación: limitar v1 a plantillas cerradas (< 200 primitivas por mueble) y mantener `ModelIR` compacto.
*   **Entorno Revit 2027 incompatible o geometría previa:** Ejecutar el script en un `.rvt` de proyecto, en `.rft` imperial/hospedado por muro, con motor CPython 3 activo o sobre un `.rfa` que ya tiene sólidos provoca errores o duplicación. Mitigación: preflight explícito en Python (`#! python2`, chequeo `'IronPython' in sys.version`, `doc.IsFamilyDocument`, aviso `TaskDialog` ante `GenericForm` existentes) y guía `.rft` integrada ES/EN.
*   **Seguridad y resiliencia en navegador:** Un `.json` manipulado o `localStorage` corrupto/sin cuota en sesiones VDI/RDP puede romper el renderizado WebGL. Mitigación: validación estricta de esquema en `storage.ts`/`presets.ts` bajo `try/catch` con restablecimiento a valores por defecto, `ErrorBoundary` + `webglcontextlost` y compilación `.py` únicamente bajo demanda.

--------------------------------------------------------------------------------

## Non-Functional Requirements

*   **Seguridad y Aislamiento:** Ejecución estática sin red ni backend; `src/core/` carece de acceso al DOM y `PAYLOAD_B64` aísla cualquier texto de usuario respecto al código Python ejecutable.
*   **Rendimiento WebGL y Latencia UI:** Las actualizaciones de geometría y mallas durante el arrastre apuntan a un presupuesto `<= 16 ms` liberando `BufferGeometry` previas con `.dispose()`; la escritura a `localStorage` aplica *debounce* de `250 ms` y la compilación del `.py` corre bajo demanda.
*   **Resiliencia ante Fallos:** `<Canvas>` protegido con `WebGLErrorBoundary`; hidratación protegida por `schemaVersion === 1` + validación finita; en Revit 2027, `Transaction` única con `RollBack()` y reporte diagnóstico con `id`, `kind` y rango `Z` de la primitiva fallida.

--------------------------------------------------------------------------------

## Additional Resources

*   Script de referencia 1 (a crear en Hito B): [lavamanos_l.py](../references/lavamanos_l.py)
*   Script de referencia 2 (a crear en Hito C): [mostrador_caja.py](../references/mostrador_caja.py)

--------------------------------------------------------------------------------

## Detailed Implementation Plan

Todas las rutas son relativas a la raíz del workspace (`D:\generar muebles patito`). La ejecución se organiza en **Hito A**, **Hito B** y **Hito C**.

### Target Files (Hito A — Base, Núcleo, Compilador, Estantería y Workbench)

#### 1. `frontend/.gitignore` (Create)
*   **Type / Scope**: Configuración Git
*   **Proposed Changes**: Ignorar `node_modules/`, `dist/`, `.vite/` y `coverage/` en el repositorio `frontend-furniture-revit.git`.

#### 2. `frontend/package.json` (Create)
*   **Type / Scope**: Manifiesto de dependencias y scripts
*   **Proposed Changes**: Configurar `"type": "module"` y fijar rangos semver compatibles: `dependencies` (`react@^19.0.0`, `react-dom@^19.0.0`, `three@^0.174.0`, `@react-three/fiber@^9.0.0`, `@react-three/drei@^10.0.0`, `lucide-react@^0.475.0`) y `devDependencies` (`@vitejs/plugin-react@^4.3.4`, `typescript@^5.7.2`, `vite@^6.0.0`, `tailwindcss@^4.0.0`, `@tailwindcss/vite@^4.0.0`, `@types/three@^0.174.0`, `@types/react@^19.0.0`, `@types/react-dom@^19.0.0`, `@types/node@^22.0.0`, `vitest@^3.0.0`, `jsdom@^26.0.0`). Scripts: `dev`, `build`, `typecheck` (`tsc --noEmit && tsc -p tsconfig.core.json --noEmit`), `test` (`vitest run`).

#### 3. `frontend/tsconfig.json` (Create)
*   **Type / Scope**: Configuración TypeScript de aplicación
*   **Proposed Changes**: Configurar `target: "ES2022"`, `lib: ["ES2022", "DOM", "DOM.Iterable"]`, `module: "ESNext"`, `moduleResolution: "bundler"`, `jsx: "react-jsx"`, `strict: true`, `noEmit: true` incluyendo `src` y `vitest.config.ts`.

#### 4. `frontend/tsconfig.core.json` (Create)
*   **Type / Scope**: Configuración TypeScript estricta para núcleo puro
*   **Proposed Changes**: Configurar `target: "ES2022"`, `lib: ["ES2022"]`, `types: []`, `module: "ESNext"`, `moduleResolution: "bundler"`, `strict: true`, `noEmit: true`, `include: ["src/core/**/*.ts"]` y `exclude: ["src/core/__tests__/**"]` para rechazar en compilación cualquier referencia al DOM, Node, React o Three.js.

#### 5. `frontend/vite.config.ts` y `frontend/vitest.config.ts` (Create)
*   **Type / Scope**: Configuración Vite y Vitest
*   **Proposed Changes**:
    *   `vite.config.ts`: Registrar `react()` (`@vitejs/plugin-react`) y `tailwindcss()` (`@tailwindcss/vite`).
    *   `vitest.config.ts`: Configurar entorno por defecto `node` para `src/core/__tests__/` y entorno `jsdom` por anotación `@vitest-environment jsdom` para pruebas de servicios/UI.

#### 6. `frontend/index.html`, `frontend/src/main.tsx` y `frontend/src/index.css` (Create)
*   **Type / Scope**: Entrada HTML, montaje React y hoja de estilos CAD
*   **Proposed Changes**:
    *   `index.html`: Documento raíz HTML5 con título de aplicación y `<div id="root"></div>`, sin peticiones CDN externas (compatible con entornos offline/VDI).
    *   `src/main.tsx`: Punto de entrada con `createRoot` renderizando `<App />` e importando `./index.css`.
    *   `src/index.css`: Incluir `@import "tailwindcss";`, pila monoespaciada local (`"JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace` con `font-variant-numeric: tabular-nums`) y variables/clases de superficie (`#0E1013`, `#141619`, `#2A2F38`, `#2563EB`), sin gradientes ni glassmorphism.

#### 7. `frontend/src/core/types.ts` (Create)
*   **Type / Scope**: Contratos públicos de `src/core/`
*   **Proposed Changes**: Exportar los tipos definidos en Sección 2 y 3 (`Language`, `UnitMode`, `RevitCategoryId`, `ParamValue`, `Bounds3D`, `LodVisibility`, `Loop2D`, `SolidPrimitive`, `MaterialSpec`, `ParamDescriptor`, `DerivedParam`, `ClampNotice`, `ModelIR`, `TemplateDefinition`) y `evalVisibilityParam`.

#### 8. `frontend/src/core/geometry/sanitizer.ts` (Create)
*   **Type / Scope**: Validación directa B-Rep y bounds en metros
*   **Proposed Changes**: Exportar `quantizeMeters(v)`, `GeometryValidationError`, `validateModelIR(model)` y `computeBounds(primitives, visibleOnly)` validando valores finitos, longitudes/espesores `>= 0.003 m`, sentido CCW/CW en `polygon`, reemplazo circular de `stadium` (`halfStraight < 0.0015 m`), cuerda mínima `>= 0.003 m` en `arc_band` para `sweep <= pi` y `sweep > pi`, y cálculo exacto de AABB incluyendo extremos cardinales en `arc_band`.

#### 9. `frontend/src/core/compiler/revitKernelTemplate.ts` (Create)
*   **Type / Scope**: Kernel estático IronPython 2.7 para Revit 2027
*   **Proposed Changes**: Implementar en una plantilla de texto validada los bloques 1–8 de la Sección 5: cabecera `# -*- coding: utf-8 -*-` / `#! python2` / `from __future__ import division`, decodificación `json.loads(base64.b64decode(PAYLOAD_B64).decode('utf-8'))`, preflight (`IronPython`, `IsFamilyDocument`, aviso `TaskDialog` si existen `GenericForm`), `Transaction` única con `RollBack()` y reporte de `current_prim_id`/`current_prim_kind`/`current_z_range`, categoría 64-bit (`Category.GetCategory` + `ElementId.Value`), creación/búsqueda de `Material`, `FamilyManager` (`NewType`, `Info_*` con fórmula entera `"<int> mm"` sin `fm.Set`, `Yes/No` Instance con `fm.Set`, `DerivedParam` `not(...)` sin `fm.Set`), caché de `SketchPlane`, constructores de las 5 primitivas (incluyendo `circle` en dos semi-arcos y bisección de `arc_band > pi` con `CreateReversed()` y `GetEndPoint`), asignación de `MATERIAL_ID_PARAM`, `SetVisibility` (`FamilyElementVisibility`) y `AssociateElementParameterToFamilyParameter` para `IS_VISIBLE_PARAM`.

#### 10. `frontend/src/core/compiler/compileRevit2027.ts` (Create)
*   **Type / Scope**: Compilador JSON Base64 -> `.py`
*   **Proposed Changes**: Exportar `compileRevit2027(model: ModelIR, options?: { typeName?: string }): string` ejecutando `validateModelIR(model)`, comprobando identificadores `revitName` (`^[A-Za-z_][A-Za-z0-9_]*$`), codificando el IR a UTF-8 Base64 puro ASCII (`PAYLOAD_B64`) e insertándolo en `revitKernelTemplate.ts` con saltos LF (`\n`) sin BOM.

#### 11. `frontend/src/core/templates/estanteria.ts` y `frontend/src/core/templates/catalog.ts` (Create)
*   **Type / Scope**: Plantilla `estanteria` y registro central
*   **Proposed Changes**:
    *   `estanteria.ts`: Implementar `estanteriaTemplate` con las dimensiones, clamping `maxCols`/`maxNiveles`, puertas inferiores en primer compartimento y materiales definidos en Sección 4.1.
    *   `catalog.ts`: Exportar `getTemplateById(id)` y `listTemplates()`.

#### 12. `frontend/src/viewport/FurnitureScene.tsx` (Create)
*   **Type / Scope**: Escena principal Three.js / R3F
*   **Proposed Changes**: Montar grupo raíz con `rotation={[-Math.PI / 2, 0, 0]}`, iluminación estándar (`ambientLight` + `directionalLight`), grilla métrica en `Z = 0`, tríada `(0,0,0)` y rótulos `FRENTE / FRONT` y `MURO / WALL` orientados según `viewportHint.frontSideLabel`.

#### 13. `frontend/src/viewport/PrimitiveMesh.tsx` (Create)
*   **Type / Scope**: Adaptador `SolidPrimitive` -> `THREE.BufferGeometry`
*   **Proposed Changes**: Construir y memoizar mallas para `box` (centrado Z), `cylinder` (`+Math.PI / 2` en X, centrado Z), `polygon` (`ExtrudeGeometry` con `bevelEnabled: false`, `curveSegments: 32`, `position={[0,0,zIni]}` y `THREE.Path` CW en `holes`), `stadium` (con `innerHole` CW) y `arc_band`, evaluando visibilidad por primitiva vía `evalVisibilityParam`, aplicando `MeshStandardMaterial` y liberando geometrías previas con `.dispose()`.

#### 14. `frontend/src/viewport/ViewportControls.tsx` y `frontend/src/viewport/WebGLErrorBoundary.tsx` (Create)
*   **Type / Scope**: Rig de cámaras y resiliencia WebGL
*   **Proposed Changes**:
    *   `ViewportControls.tsx`: Gestionar `PerspectiveCamera` (FOV `45°`) y `OrthographicCamera` según el modo recibido por props desde `App`/`TopBar`, calculando encuadre desde `activeBounds` solo al cambiar plantilla o `fitTrigger`, bloqueando rotación en `Planta` con `camera.up.set(0, 0, -1)` y restaurando `camera.up.set(0, 1, 0)` + `enableRotate = true` al salir.
    *   `WebGLErrorBoundary.tsx`: Capturar errores del árbol WebGL y `webglcontextlost` mostrando mensaje de respaldo mientras el panel de exportación sigue operativo.

#### 15. `frontend/src/i18n/strings.ts` y `frontend/src/i18n/rftGuide.ts` (Create)
*   **Type / Scope**: Diccionarios UI `ES | EN` y guía `.rft`
*   **Proposed Changes**:
    *   `strings.ts`: Diccionarios tipados con interpolación para interfaz y avisos de clamping.
    *   `rftGuide.ts`: Guía bilingüe para abrir plantillas `.rft` métricas no hospedadas en Revit 2027 (`Metric Furniture.rft` / `Muebles métricos.rft`, `Metric Generic Model.rft`, `Metric Plumbing Fixture.rft`) y ejecutar el `.py` en pyRevit con motor IronPython 2.7.

#### 16. `frontend/src/services/storage.ts` y `frontend/src/services/exporter.ts` (Create)
*   **Type / Scope**: Persistencia `localStorage` y descarga/copia `.py`
*   **Proposed Changes**:
    *   `storage.ts`: Persistir `WorkspacePresetV1` bajo clave `mueblegen:workspace:v1` con *debounce* `250 ms` y `try/catch`; al leer, validar `schemaVersion === 1`, tipos finitos y pasar por `resolveParams()` con restablecimiento seguro ante fallo.
    *   `exporter.ts`: Copiar texto al portapapeles con fallback `document.execCommand('copy')` y descargar `<template_id>_revit2027.py` con LF y sin BOM.

#### 17. `frontend/src/ui/TopBar.tsx`, `frontend/src/ui/DraggableNumberInput.tsx`, `frontend/src/ui/InspectorPanel.tsx`, `frontend/src/ui/ExportModal.tsx` y `frontend/src/App.tsx` (Create)
*   **Type / Scope**: Componentes de la interfaz CAD
*   **Proposed Changes**:
    *   `App.tsx`: Coordinar estado `rawParams`, `resolved` + `notices`, categoría activa, materiales modificados, vista de cámara, `unitMode` (`m | mm`) e idioma (`es | en`).
    *   `TopBar.tsx`: Barra de `44 px` con selector de plantilla, botones de vista (`Iso | Planta | Frente | Posterior | Encuadrar`), selector `m | mm`, selector `ES | EN`, restablecer plantilla y botón `Exportar .py`.
    *   `DraggableNumberInput.tsx`: Input `tabular-nums` con buffer de edición (`Enter`/`blur` confirma, `Esc` cancela) + arrastre horizontal / slider adaptado a `m` o `mm`.
    *   `InspectorPanel.tsx`: Pestañas `Parámetros` (con avisos no bloqueantes de clamping), `Materiales` (selectores RGB/hex + reset) y `Revit / LOD` (selector `BuiltInCategory` + listado de `Info_*`, `Yes/No` y fórmulas derivadas).
    *   `ExportModal.tsx`: Compilar bajo demanda vía `compileRevit2027`, mostrar vista previa del `.py`, botones Copiar / Descargar `.py` y acordeón con `rftGuide.ts`.

#### 18. Pruebas Vitest Hito A (`frontend/src/core/__tests__/purity.test.ts`, `sanitizer.test.ts`, `compiler.test.ts`, `estanteria.test.ts` y `frontend/src/services/__tests__/storage.test.ts`) (Create)
*   **Type / Scope**: Pruebas automatizadas Hito A
*   **Proposed Changes**:
    *   `purity.test.ts`: Verificar que ningún archivo productivo de `src/core/` importe `react`, `three`, `@react-three/*` o acceda a `window`/`localStorage`.
    *   `sanitizer.test.ts`: Verificar redondeo `1e-4 m`, fallos `< 0.003 m`, degradación circular de `stadium`, cuerda de `arc_band` `<= pi` y `> pi`, y cálculo de `fullBounds`/`activeBounds`.
    *   `compiler.test.ts`: Verificar extensibilidad con una plantilla sintética sin modificar `compileRevit2027.ts`, presencia de `# -*- coding: utf-8 -*-`, `#! python2`, `from __future__ import division`, decodificación válida de `PAYLOAD_B64`, ausencia de `ParameterType`/`BuiltInParameterGroup`/`.IntegerValue`/f-strings/type hints y formato entero `"<int> mm"` en `Info_*`.
    *   `estanteria.test.ts`: Probar matriz de medidas mínimas/máximas y toggles verificando `maxCols`/`maxNiveles`, costados a `Z = 0`, holgura de puertas `>= 0.003 m` y `ClampNotice` sin mutar `rawInput`.
    *   `storage.test.ts`: Verificar hidratación, fallback ante JSON corrupto o `schemaVersion !== 1`, y manejo de errores de cuota en `localStorage` (`jsdom`).

---

### Target Files (Hito B — Lavamanos Público)

#### 19. `frontend/docs/references/lavamanos_l.py` (Create)
*   **Type / Scope**: Archivo de referencia del autor
*   **Proposed Changes**: Guardar en disco el Script de Referencia 1 provisto durante el diseño como referencia histórica de `lavamanos`.

#### 20. `frontend/src/core/templates/lavamanos.ts` (Create) y `frontend/src/core/templates/catalog.ts` (Modify)
*   **Type / Scope**: Plantilla 2 (`lavamanos`) y registro
*   **Proposed Changes**: Implementar `lavamanosTemplate` con `modo: 'L' | 'straight'`, clamping dinámico acoplado a `profundidad_meson`, distribución proporcional de bachas evitando la esquina L, huecos `stadium` en `polygon`, `LodVisibility` en sifón/zócalo/gabinete y `OST_PlumbingFixtures` por defecto. Registrar en `catalog.ts`.

#### 21. `frontend/src/core/__tests__/lavamanos.test.ts` (Create)
*   **Type / Scope**: Pruebas de `lavamanos`
*   **Proposed Changes**: Probar matriz `straight/L × profundidades 0.50..0.80 m × anchos mínimos/máximos × 1..6 bachas × toggles`, validando clamping mínimo dinámico (`profundidad_meson + 0.65`), contención de bachas sin invadir esquina L y compilación válida con `compileRevit2027`.

---

### Target Files (Hito C — Mostrador con Caja, Presets JSON y Pulido)

#### 22. `frontend/docs/references/mostrador_caja.py` (Create)
*   **Type / Scope**: Archivo de referencia del autor
*   **Proposed Changes**: Guardar en disco el Script de Referencia 2 provisto durante el diseño (cerrando el bloque final de visibilidad de silla y `t.Commit()` como referencia histórica).

#### 23. `frontend/src/core/templates/mostradorCaja.ts` (Create) y `frontend/src/core/templates/catalog.ts` (Modify)
*   **Type / Scope**: Plantilla 3 (`mostrador_caja`) y registro
*   **Proposed Changes**: Implementar `mostradorCajaTemplate` con barra alta L, cuerpo bajo, listones con clamping, módulo de caja, equipo POS (`Mostrar_Equipo_POS`), gaveta cerrada (`Vis_Gaveta_Cerrada = not(Abrir_Gaveta_Dinero)`) vs abierta hacia `-Y`, tabique lateral, silla `arc_band` en `Y = -0.32 m`, `OST_Furniture` por defecto y cámara desde `-Y`. Registrar en `catalog.ts`.

#### 24. `frontend/src/services/presets.ts` (Create) y `frontend/src/ui/TopBar.tsx` (Modify)
*   **Type / Scope**: Importación / exportación de presets `.json`
*   **Proposed Changes**: Exportar e importar archivos `.json` bajo `WorkspacePresetV1` con validación estricta de tipos, cambio automático de plantilla activa y saneamiento por `resolveParams()` cuando los valores excedan rangos válidos. Agregar botones Importar / Exportar JSON en `TopBar.tsx`.

#### 25. `frontend/src/core/__tests__/mostradorCaja.test.ts` y `frontend/src/services/__tests__/presets.test.ts` (Create)
*   **Type / Scope**: Pruebas de `mostrador_caja` y presets `.json`
*   **Proposed Changes**: Verificar `fullBounds`/`activeBounds` con `Y < 0`, bisección y cuerda de `arc_band`, emisión de `Vis_Gaveta_Cerrada = not(Abrir_Gaveta_Dinero)` sin `fm.Set()` sobre el derivado, y rechazo/restablecimiento de presets `.json` malformados o con `schemaVersion !== 1` (`jsdom`).

---

### Verification Plan

Todos los comandos CLI se ejecutan con directorio de trabajo `frontend/` (`D:\generar muebles patito\frontend`):

*   **Hito A Checkpoint**: `npm run typecheck`, `npm run build` (código de salida `0`, sin errores ni advertencias de Vite por chunking inesperado), `npm test` (`purity`, `sanitizer`, `compiler`, `estanteria`, `storage` con código de salida `0` y `0` casos omitidos) y smoke check en navegador verificando render WebGL de `estanteria`, conmutación `Iso/Planta`, `m|mm`, `ES|EN` y descarga `.py`.
*   **Hito B Checkpoint**: `npm run typecheck && npm run build && npm test` (incluyendo `lavamanos.test.ts`) con código de salida `0`.
*   **Hito C / Final Gate**: `npm run typecheck && npm run build && npm test` (todas las suites en verde con código de salida `0` y `0` omitidos).
*   **Manual Integration Smoke Check (Revit 2027)**: Abrir en Autodesk Revit 2027 una plantilla métrica no hospedada (`Metric Furniture.rft` / `Metric Plumbing Fixture.rft` / `Metric Generic Model.rft`), ejecutar manualmente vía pyRevit (motor IronPython 2.7) un script `.py` generado por cada una de las 3 plantillas, y comprobar: (1) escala en metros (`+- 0.5 mm` en cotas medidas), (2) `Info_*` bloqueados en Propiedades de Tipo, (3) actualización correcta de sólidos al alternar cada `Yes/No` y niveles de detalle `Coarse/Medium/Fine/Plan`, y (4) disparo del aviso `TaskDialog` al re-ejecutar sobre la familia ya poblada.

--------------------------------------------------------------------------------

<!-- Provenance: Indicates initial structural drafting via EGM. -->

*Drafted with EGM*
