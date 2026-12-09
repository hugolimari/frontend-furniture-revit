# Plan Modular de Mejoras — MuebleGen Revit 2027 Studio

> **Propósito:** Dividir las mejoras de UX/UI, flujo arquitectónico BIM, exportadores, visor 3D y catálogo en **partes independientes**. Cada parte está pensada para ejecutarse en su propia sesión/chat sin mezclar cambios innecesarios.
>
> **Regla base del proyecto:** Mantener `src/core/` 100 % puro (sin React, Three.js ni DOM) y verificar al cerrar cada parte con:
> `npm run typecheck && npm test && npm run build` (en `frontend/`).

---

## Resumen de Partes y Estado

| Parte | Enfoque principal | Dependencias previas | Estado |
| :--- | :--- | :--- | :--- |
| **Parte 1** | UI Responsive (`TopBar` / `InspectorPanel`), `ExportModal` amigable para arquitectos, lazy-load de exportadores 3D y badge de override manual | Ninguna | `[x] Completada` |
| **Parte 2** | Metadatos BIM editables (`Type Name`, `Description`, `Type Comments`) y Presets de estudio en 1 clic | Ninguna | `[x] Completada` |
| **Parte 3** | Visor 3D/Planta arquitectónico: cotas en vivo, vista lateral, atajos, simulación LOD, referencia humana/muro y selección de pieza por clic | Ninguna | `[x] Completada` |
| **Parte 4** | Biblioteca rápida de acabados arquitectónicos (brillo/rugosidad) y despiece CSV agrupado por rol/cantidad | Ninguna | `[x] Completada` |
| **Parte 5** | Revit 2027 avanzado: Subcategorías de familia y líneas simbólicas 2D en planta (Revit + SVG/DXF) | Recomendado probar `.py` actual en Revit 2027 primero | `[x] Completada` |
| **Parte 6** | Nuevas plantillas (`cocina_modular`, `closet_vestidor`, `recepcion_curva`) — opcionalmente 1 chat por plantilla | Ninguna | `[x] Completada` |
| **Parte 7** | Pruebas E2E con Playwright y limpieza general (`backend/`, sincronización de docs) | Partes 1–4 recomendadas | `[x] Completada` |

---

## Parte 1 — UX/UI Responsive, Modal de Exportación y Badge de Override Manual

**Objetivo:** Hacer que la web sea cómoda en pantalla dividida (Revit a un lado + navegador al otro), menos intimidante para arquitectos al exportar y más ligera en la carga inicial.

### Alcance y archivos objetivo
- `frontend/src/ui/TopBar.tsx`:
  - Permitir que acciones secundarias (`Importar JSON`, `Guardar JSON`, `Restablecer`) se agrupen en un menú desplegable compacto o botones con icono en anchos medianos/estrechos, evitando desbordes en `h-[44px]`.
  - Añadir botón para colapsar/mostrar el panel lateral derecho.
- `frontend/src/App.tsx` e `frontend/src/ui/InspectorPanel.tsx`:
  - Permitir colapsar el inspector (`w-[340px]` abierto / oculto) para dar espacio completo al visor cuando se revisa el modelo.
- `frontend/src/ui/DraggableNumberInput.tsx`:
  - Mostrar un indicador discreto (`Manual` / `Custom`) cuando el valor editado manualmente supere el rango `[min, max]` del slider sin haber activado clamping físico.
- `frontend/src/ui/ExportModal.tsx` y `frontend/src/services/meshExporters.ts`:
  - Mostrar arriba una tarjeta resumen enfocada en flujo arquitectónico (**Paso 1: Descargar o Copiar `.py`**, resumen de categoría/sólidos/tamaño) y mover el bloque `<pre>` de código Python dentro de un `<details>` colapsado por defecto.
  - Cargar `meshExporters.ts` mediante `import()` dinámico al pulsar `.GLB`, `.STL` o `.OBJ` para reducir el bundle inicial.
- `frontend/src/i18n/strings.ts`:
  - Añadir claves ES/EN nuevas para menú compacto, colapso del inspector, badge manual y toggle de código en el modal.

### Criterios de aceptación
1. En ventana de `1024px` (o media pantalla `960px`), `TopBar` no corta ni desborda botones principales.
2. El inspector puede ocultarse y volver a abrirse sin perder estado ni reiniciar la cámara.
3. En `ExportModal`, el código fuente Python aparece colapsado y los botones `.GLB`/`.STL`/`.OBJ` funcionan con carga diferida.
4. `npm run typecheck`, `npm test` y `npm run build` pasan sin errores.

---

## Parte 2 — Metadatos BIM Editables y Presets de Estudio

**Objetivo:** Permitir que el arquitecto personalice la identidad del tipo antes de exportar a Revit y pueda arrancar desde configuraciones reales de estudio en 1 clic.

### Alcance y archivos objetivo
- `frontend/src/core/types.ts`, `frontend/src/services/storage.ts`, `frontend/src/services/presets.ts`:
  - Extender `WorkspacePresetV1` de forma retrocompatible (campos opcionales por plantilla, p. ej. `identityOverrides`) para guardar `typeName`, `description` y `typeComments`.
- `frontend/src/App.tsx` e `frontend/src/ui/InspectorPanel.tsx` (pestaña `Revit / LOD`):
  - Añadir campos editables para **Nombre de Tipo (`typeName`)**, **Descripción (`ALL_MODEL_DESCRIPTION`)** y **Comentarios de Tipo (`ALL_MODEL_TYPE_COMMENTS`)** con botón para restablecer los generados automáticamente por la plantilla.
  - Pasar esos overrides a `ModelIR` antes de compilar (`compileRevit2027`) y exportar `.GLB`/`.DXF`/`.SVG`/`.CSV`.
- `frontend/src/core/templates/` (o nuevo `frontend/src/core/templates/studioPresets.ts`):
  - Definir 2–3 presets curados por plantilla (ej. *Estantería Archivo 2.4m*, *Lavamanos Baño Público 3 Bachas*, *Mostrador Café Compacto 2.6m*) y un selector rápido en `InspectorPanel.tsx` o `TopBar.tsx`.
- `frontend/src/services/__tests__/storage.test.ts` y `presets.test.ts`:
  - Verificar retrocompatibilidad con presets v1 previos que no traigan `identityOverrides`.

### Criterios de aceptación
1. Al editar `typeName`, `description` o `typeComments`, el `.py` exportado refleja esos valores en `PAYLOAD_B64` y en la transacción de Revit.
2. Presets `.json` antiguos (sin `identityOverrides`) siguen cargando sin errores.
3. Seleccionar un preset de estudio actualiza parámetros y encuadra la vista correctamente.

---

## Parte 3 — Contexto Arquitectónico en el Visor 3D y Vistas de Elevación

**Objetivo:** Convertir el visor 3D en una herramienta de revisión espacial real para arquitectos (dimensiones visibles, escala humana, vista lateral, inspección de piezas y simulación de LOD).

### Alcance y archivos objetivo
- `frontend/src/viewport/ViewportControls.tsx` y `frontend/src/ui/TopBar.tsx`:
  - Añadir vista **`Lateral` (`left` / `right`)** junto a `Iso | Planta | Frente | Posterior`.
  - Añadir atajos de teclado (`1`–`5` para vistas, `F` para encuadrar, ignorados cuando el foco está en un `<input>`/`<select>`/`<textarea>`).
- `frontend/src/viewport/FurnitureScene.tsx`:
  - Agregar controles flotantes discretos sobre el lienzo (sin tapar el mueble):
    - **Cotas en vivo (`X / Y / Z`)** sobre `activeBounds` en la unidad activa (`m` o `mm`).
    - **Simulador de LOD** (`Todos` / `Planta` / `Coarse`) usando `primitive.lod` para previsualizar qué se oculta en planos de Revit.
    - **Referencia de escala** opcional (muro trasero semitransparente y/o silueta humana de `1.75 m` junto al frente del mueble).
- `frontend/src/viewport/PrimitiveMesh.tsx`:
  - Soportar `onClick` / hover opcional para resaltar una pieza seleccionada y mostrar un pequeño HUD con su `id`, `materialId` y dimensiones netas (`dx × dy × dz` en mm).

### Criterios de aceptación
1. Las cotas en vivo coinciden exactamente con `activeBounds` y cambian entre `m` y `mm`.
2. Activar modo `Planta` o `Coarse` en el simulador LOD oculta zócalos/sifones según `LodVisibility`.
3. Los atajos de teclado no interfieren al escribir números en `DraggableNumberInput`.

---

## Parte 4 — Acabados Arquitectónicos en Materiales y Despiece CSV Profesional

**Objetivo:** Pasar de colores RGB planos a acabados arquitectónicos realistas y convertir el CSV en una lista de corte/presupuesto realmente usable por carpinteros.

### Alcance y archivos objetivo
- `frontend/src/core/types.ts`, `frontend/src/services/storage.ts`, `frontend/src/ui/InspectorPanel.tsx`:
  - Permitir editar también `shininess` y `smoothness` (o elegir desde una paleta rápida de **acabados arquitectónicos** predefinidos: *Melamina Blanca*, *Roble Natural*, *Nogal*, *Acero Cepillado*, *Latón*, *Mármol Claro*, *Cerámico*) desde la pestaña `Materiales`.
  - Mantener compatibilidad de `WorkspacePresetV1` al cargar `localStorage` o `.json` antiguos que solo guarden `rgb`.
- `frontend/src/core/export/exportBomCsv.ts` y `frontend/src/core/types.ts`:
  - Añadir un campo opcional de rol/categoría de pieza en `SolidPrimitive` (ej. `partRole?: 'panel' | 'trim' | 'hardware' | 'fixture'`) o clasificación explícita en las plantillas.
  - Emitir en el CSV columnas claras en español/inglés o estándar técnico (`role`, `quantity`, `part_name`, `material`, `length_mm`, `width_mm`, `thickness_mm`, `area_m2`, `volume_m3`), agrupando piezas idénticas de carpintería y separando accesorios/sanitarios.
- `frontend/src/core/__tests__/exporters.test.ts`:
  - Verificar agrupación de cantidades, cálculo de espesor/largo/ancho y preservación de escape CSV.

### Criterios de aceptación
1. Cambiar un acabado actualiza tanto el render PBR en Three.js como `Shininess`/`Smoothness` en el `.py` de Revit y `.GLB`.
2. El `.csv` agrupa piezas repetidas (p. ej. `N` repisas o listones iguales con su cantidad total).

---

## Parte 5 — Revit 2027 Avanzado: Subcategorías y Líneas Simbólicas 2D

**Objetivo:** Elevar la calidad BIM del `.rfa` generado en Revit 2027 para que en planos arquitectónicos 1:50 funcione igual que una familia nativa de estudio. *(Recomendado abordar después de validar manualmente los `.py` actuales en Revit 2027).*

### Alcance y archivos objetivo
- `frontend/src/core/types.ts` y `frontend/src/core/geometry/sanitizer.ts`:
  - Soportar `subcategory?: string` en `SolidPrimitive`.
  - Definir un contrato opcional `SymbolicLine2D` en `ModelIR` (líneas rectas y arcos 2D en `Z = 0` para vistas de planta/frente, p. ej. arco de abatimiento de puertas en `estanteria` o proyección de gaveta en `mostrador_caja`).
- `frontend/src/core/compiler/revitKernelTemplate.ts`:
  - Crear/reutilizar subcategorías bajo `doc.OwnerFamily.FamilyCategory.SubCategories` (`doc.Settings.Categories.NewSubcategory(...)`) y asignar `Subcategory` a las extrusiones cuando corresponda.
  - Emitir `doc.FamilyCreate.NewSymbolicCurve(...)` en plano de referencia horizontal para las líneas simbólicas 2D con visibilidad exclusiva en planta/frente.
- `frontend/src/core/export/exportDrawingSvg.ts` y `frontend/src/core/export/exportCadDxf.ts`:
  - Dibujar también las líneas simbólicas 2D (en trazo discontinuo) en la vista en planta de `.SVG` y `.DXF`.
- `frontend/src/core/__tests__/compiler.test.ts` y `exporters.test.ts`:
  - Añadir aserciones de tokens Revit 2027 para subcategorías y `NewSymbolicCurve`.

### Criterios de aceptación
1. El `.py` sigue siendo 100 % compatible con IronPython 2.7 y la API de Revit 2027 (verificado manualmente en Revit).
2. Los exportadores `.SVG` y `.DXF` dibujan correctamente los arcos/proyecciones simbólicas en planta.

---

## Parte 6 — Nuevas Plantillas Paramétricas de Alta Demanda

**Objetivo:** Ampliar el catálogo con tipologías de uso frecuente en proyectos reales de arquitectura e interiorismo, reutilizando el núcleo actual sin tocar el compilador.

> **Nota:** Esta parte puede dividirse fácilmente en **1 chat por plantilla**.

### Plantillas propuestas
1. **`cocina_modular` (`OST_Casework`):**
   - Módulo bajo + opción de alacena superior (`Mostrar_Alacena_Superior`), modo `'straight' | 'L'`, tarja simple/doble con `polygon` + hueco, zócalo sanitario retranqueado, puertas/cajones modulados por ancho y grifería.
2. **`closet_vestidor` (`OST_Casework`):**
   - Módulos verticales (`num_cuerpos`), tubo colgador (`cylinder`), repisas regulables, cajonera inferior con toggle abierto/cerrado (`not(...)`) y puertas opcionales con tiradores.
3. **`recepcion_curva` (`OST_Furniture`):**
   - Mostrador curvo basado en `arc_band` concéntricos (ángulo de barrido y radios parametrizables), cubierta interna de trabajo (`altura_trabajo`), repisa alta de atención (`altura_atencion`), zócalo retranqueado y pase de cables.

### Criterios de aceptación por plantilla
1. Registrada en `frontend/src/core/templates/catalog.ts` con `resolveParams()` + `buildModel()` pasando `validateModelIR()`.
2. Suite Vitest dedicada por plantilla verificando clamping, `activeBounds`, visibilidad `Yes/No` y compilación con `compileRevit2027()`.

---

## Parte 7 — Pruebas E2E con Playwright y Limpieza de Repositorio

**Objetivo:** Blindar la aplicación completa en navegador real Chromium y mantener la documentación sincronizada.

### Alcance y archivos objetivo
- `frontend/package.json` y carpeta `frontend/e2e/` (Nuevo):
  - Implementar los 5 flujos descritos en `frontend/docs/designs/future_roadmap.md` (arranque WebGL sin errores de consola, cambio de plantillas/cámara, overrides manuales + persistencia `localStorage`, ciclo `.json` + i18n, e inspección estructural del `.py` y exportaciones adicionales).
- Limpieza general:
  - Revisar o eliminar la carpeta vacía `backend/` si el proyecto permanece 100 % cliente.
  - Actualizar `frontend/docs/designs/future_roadmap.md` marcando lo ya implementado.

---

## Cómo usar este plan en nuevos chats

Cuando quieras ejecutar una parte en un chat nuevo, puedes usar un prompt corto como:

> *"Lee `frontend/docs/designs/improvements_plan.md` y ejecuta únicamente la **Parte X**. Al terminar, corre `npm run typecheck && npm test && npm run build` en `frontend/` y actualiza la tabla de estado en ese `.md`."*
