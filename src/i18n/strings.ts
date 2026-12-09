import { Language } from '../core';

export type UiMessageKey =
  | 'app.title'
  | 'topbar.template'
  | 'topbar.view.iso'
  | 'topbar.view.plan'
  | 'topbar.view.front'
  | 'topbar.view.back'
  | 'topbar.view.lateral'
  | 'topbar.view.lateralLeft'
  | 'topbar.view.lateralRight'
  | 'topbar.view.fit'
  | 'topbar.reset'
  | 'topbar.importJson'
  | 'topbar.exportJson'
  | 'topbar.export'
  | 'topbar.actionsMenu'
  | 'topbar.toggleInspector'
  | 'presets.invalidJson'
  | 'presets.invalidSchema'
  | 'presets.readError'
  | 'presets.importedNotice'
  | 'presets.clampedNotice'
  | 'tabs.parameters'
  | 'tabs.materials'
  | 'tabs.revit'
  | 'inspector.manualHintTitle'
  | 'inspector.manualHintBody'
  | 'inspector.studioPresetsTitle'
  | 'inspector.studioPresetsHint'
  | 'inspector.customRange'
  | 'inspector.customRangeTitle'
  | 'inspector.clampTitle'
  | 'inspector.requestedVsApplied'
  | 'inspector.materialsReset'
  | 'inspector.materialFinishPalette'
  | 'inspector.materialShininess'
  | 'inspector.materialSmoothness'
  | 'inspector.categoryLabel'
  | 'inspector.originModeTitle'
  | 'inspector.originModeHint'
  | 'inspector.originMode.corner'
  | 'inspector.originMode.back-center'
  | 'inspector.originMode.center'
  | 'inspector.materialParamsTitle'
  | 'inspector.materialParamsScope'
  | 'inspector.identityTitle'
  | 'inspector.identityReset'
  | 'inspector.identityCustomBadge'
  | 'inspector.typeNameLabel'
  | 'inspector.typeNameInvalidChars'
  | 'inspector.descriptionLabel'
  | 'inspector.typeCommentsLabel'
  | 'inspector.revitNotice'
  | 'inspector.infoParamsTitle'
  | 'inspector.yesNoParamsTitle'
  | 'inspector.derivedParamsTitle'
  | 'inspector.noParams'
  | 'inspector.lockedFormula'
  | 'inspector.instanceScope'
  | 'export.title'
  | 'export.subtitle'
  | 'export.copy'
  | 'export.copied'
  | 'export.copyFailed'
  | 'export.download'
  | 'export.close'
  | 'export.guideToggle'
  | 'export.summaryTitle'
  | 'export.familyType'
  | 'export.originMode'
  | 'export.step1Title'
  | 'export.step1Body'
  | 'export.step2Title'
  | 'export.step2Body'
  | 'export.step3Title'
  | 'export.step3Body'
  | 'export.codeToggle'
  | 'export.generatingFormat'
  | 'export.errorTitle'
  | 'export.bytes'
  | 'export.primitivesCount'
  | 'export.otherFormatsTitle'
  | 'export.otherFormatsHint'
  | 'export.formatGlb'
  | 'export.formatDxf'
  | 'export.formatSvg'
  | 'export.formatCsv'
  | 'export.formatStl'
  | 'export.formatObj'
  | 'export.otherError'
  | 'clamp.colsMinClear'
  | 'clamp.levelsMinClear'
  | 'clamp.generic'
  | 'error.appTitle'
  | 'error.viewportTitle'
  | 'error.subtitle'
  | 'error.resetTemplate'
  | 'error.resetWorkspace'
  | 'error.reload'
  | 'viewport.boundsTitle'
  | 'viewport.toggleBounds'
  | 'viewport.lodLabel'
  | 'viewport.lod.all'
  | 'viewport.lod.plan'
  | 'viewport.lod.coarse'
  | 'viewport.scaleWall'
  | 'viewport.scaleHuman'
  | 'viewport.pieceHudTitle'
  | 'viewport.pieceMaterial'
  | 'viewport.pieceSizeMm'
  | 'viewport.pieceClose'
  | 'viewport.shortcutsHint';

const DICTIONARY: Record<Language, Record<UiMessageKey, string>> = {
  es: {
    'app.title': 'MUEBLEGEN // REVIT 2024–2027',
    'topbar.template': 'Plantilla',
    'topbar.view.iso': 'Iso',
    'topbar.view.plan': 'Planta',
    'topbar.view.front': 'Frente',
    'topbar.view.back': 'Posterior',
    'topbar.view.lateral': 'Lateral',
    'topbar.view.lateralLeft': 'I',
    'topbar.view.lateralRight': 'D',
    'topbar.view.fit': 'Encuadrar',
    'topbar.reset': 'Restablecer',
    'topbar.importJson': 'Importar JSON',
    'topbar.exportJson': 'Guardar JSON',
    'topbar.export': 'Exportar .py',
    'topbar.actionsMenu': 'Archivo',
    'topbar.toggleInspector': 'Mostrar u ocultar panel lateral',
    'presets.invalidJson': 'El archivo seleccionado no contiene JSON válido.',
    'presets.invalidSchema': 'El archivo JSON no corresponde a un preset válido (schemaVersion: 1).',
    'presets.readError': 'No se pudo leer el archivo seleccionado.',
    'presets.importedNotice': 'Preset cargado correctamente.',
    'presets.clampedNotice': 'Preset cargado con {count} parámetro(s) ajustado(s) al rango permitido.',
    'tabs.parameters': 'Parámetros',
    'tabs.materials': 'Materiales',
    'tabs.revit': 'Revit / LOD',
    'inspector.manualHintTitle': 'Medidas estándar y edición manual',
    'inspector.manualHintBody':
      'Las barras deslizan entre medidas estándar recomendadas. Si deseas otra medida, escribe el número directamente; solo se limitará si rompe una holgura física o lógica.',
    'inspector.studioPresetsTitle': 'Presets de estudio',
    'inspector.studioPresetsHint': '1 clic',
    'inspector.customRange': 'Manual',
    'inspector.customRangeTitle':
      'Valor manual fuera del rango estándar de la barra (sin recorte).',
    'inspector.clampTitle': 'Ajuste geométrico automático',
    'inspector.requestedVsApplied': 'Solicitado: {requested} -> Aplicado: {applied}',
    'inspector.materialsReset': 'Restablecer materiales',
    'inspector.materialFinishPalette': 'Acabado rápido',
    'inspector.materialShininess': 'Brillo (Shininess)',
    'inspector.materialSmoothness': 'Suavidad (Smoothness)',
    'inspector.categoryLabel': 'Categoría Revit (BuiltInCategory)',
    'inspector.originModeTitle': 'Punto de inserción (Origen 0,0,0)',
    'inspector.originModeHint':
      'Desplaza el mueble respecto a la tríada (0,0,0) en visor 3D, Revit, DXF y SVG.',
    'inspector.originMode.corner': 'Esquina',
    'inspector.originMode.back-center': 'Centro posterior',
    'inspector.originMode.center': 'Centro',
    'inspector.materialParamsTitle': 'Parámetros de material editables (Tipo)',
    'inspector.materialParamsScope': 'Tipo -> GroupTypeId.Materials (MATERIAL_ID_PARAM)',
    'inspector.identityTitle': 'Identidad de Tipo BIM (Revit)',
    'inspector.identityReset': 'Restablecer auto',
    'inspector.identityCustomBadge': 'Editado',
    'inspector.typeNameLabel': 'Nombre de Tipo (typeName)',
    'inspector.typeNameInvalidChars':
      'Evita caracteres reservados de Revit (\\ : { } [ ] | ; < > ? ` ~) en el Nombre de Tipo.',
    'inspector.descriptionLabel': 'Descripción (ALL_MODEL_DESCRIPTION)',
    'inspector.typeCommentsLabel': 'Comentarios de Tipo (ALL_MODEL_TYPE_COMMENTS)',
    'inspector.revitNotice':
      'La edición dimensional ocurre en la web; Revit 2024–2027 recibe geometría horneada con materiales editables (Mat_*), Reference Planes fuertes, cotas Info_* y controles Yes/No dinámicos.',
    'inspector.infoParamsTitle': 'Parámetros informativos (solo lectura en Tipo)',
    'inspector.yesNoParamsTitle': 'Parámetros dinámicos Yes/No (Instancia)',
    'inspector.derivedParamsTitle': 'Fórmulas derivadas (not)',
    'inspector.noParams': 'Sin parámetros en este grupo.',
    'inspector.lockedFormula': 'Fórmula constante bloqueada',
    'inspector.instanceScope': 'Instancia -> IS_VISIBLE_PARAM',
    'export.title': 'Exportar script para Revit 2024–2027 (pyRevit)',
    'export.subtitle':
      'Script Python único autocontenido (PAYLOAD_B64 + núcleo IronPython 2.7). Ejecútalo manualmente en el Editor de Familias.',
    'export.copy': 'Copiar script',
    'export.copied': 'Copiado',
    'export.copyFailed': 'Error al copiar; selecciona el texto manualmente',
    'export.download': 'Descargar .py',
    'export.close': 'Cerrar',
    'export.guideToggle': 'Guía detallada de plantillas .rft y ejecución en pyRevit',
    'export.summaryTitle': 'Resumen de familia lista para Revit 2024–2027',
    'export.familyType': 'Tipo',
    'export.originMode': 'Origen',
    'export.step1Title': '1. Descarga o copia el .py',
    'export.step1Body': 'Guarda el archivo o cópialo al portapapeles.',
    'export.step2Title': '2. Abre una .rft métrica',
    'export.step2Body': 'Usa una plantilla métrica no hospedada en Revit 2024–2027.',
    'export.step3Title': '3. Ejecuta en pyRevit',
    'export.step3Body': 'Corre el script con motor IronPython 2.7 (#! python2).',
    'export.codeToggle': 'Ver código fuente Python (.py)',
    'export.generatingFormat': 'Generando archivo...',
    'export.errorTitle': 'Error de validación geométrica',
    'export.bytes': 'Tamaño',
    'export.primitivesCount': 'Sólidos',
    'export.otherFormatsTitle': 'Otros formatos opcionales (solo sólidos visibles activos)',
    'export.otherFormatsHint':
      'Exporta el estado actual sin alterar el script principal de Revit 2024–2027.',
    'export.formatGlb': 'Malla PBR 3D (Blender / Rhino)',
    'export.formatDxf': 'CAD 3D por capas (AutoCAD)',
    'export.formatSvg': 'Plano 2D Planta + Elevación',
    'export.formatCsv': 'Lista de despiece (BOM mm)',
    'export.formatStl': 'Impresión 3D binaria',
    'export.formatObj': 'Geometría Wavefront',
    'export.otherError': 'No se pudo generar el archivo solicitado.',
    'clamp.colsMinClear':
      'Columnas reducidas de {requested} a {applied} para mantener vano libre mínimo de {minClear}.',
    'clamp.levelsMinClear':
      'Niveles reducidos de {requested} a {applied} para mantener altura libre mínima de {minClear}.',
    'clamp.generic': 'Parámetro ajustado de {requested} a {applied}.',
    'error.appTitle': 'Error de renderizado en la aplicación',
    'error.viewportTitle': 'No se pudo renderizar la vista 3D',
    'error.subtitle':
      'Se capturó una excepción inesperada para evitar una pantalla en negro. Puedes restablecer los parámetros o recargar el entorno.',
    'error.resetTemplate': 'Restablecer plantilla',
    'error.resetWorkspace': 'Limpiar estado guardado y recargar',
    'error.reload': 'Recargar página',
    'viewport.boundsTitle': 'Cotas activas',
    'viewport.toggleBounds': 'Cotas',
    'viewport.lodLabel': 'LOD',
    'viewport.lod.all': 'Todos',
    'viewport.lod.plan': 'Planta',
    'viewport.lod.coarse': 'Coarse',
    'viewport.scaleWall': 'Muro',
    'viewport.scaleHuman': '1.75 m',
    'viewport.pieceHudTitle': 'Pieza seleccionada',
    'viewport.pieceMaterial': 'Material',
    'viewport.pieceSizeMm': 'Dimensiones',
    'viewport.pieceClose': 'Deseleccionar pieza',
    'viewport.shortcutsHint': '1–5 Vistas · F Encuadrar',
  },
  en: {
    'app.title': 'MUEBLEGEN // REVIT 2024–2027',
    'topbar.template': 'Template',
    'topbar.view.iso': 'Iso',
    'topbar.view.plan': 'Plan',
    'topbar.view.front': 'Front',
    'topbar.view.back': 'Back',
    'topbar.view.lateral': 'Side',
    'topbar.view.lateralLeft': 'L',
    'topbar.view.lateralRight': 'R',
    'topbar.view.fit': 'Fit',
    'topbar.reset': 'Reset',
    'topbar.importJson': 'Import JSON',
    'topbar.exportJson': 'Save JSON',
    'topbar.export': 'Export .py',
    'topbar.actionsMenu': 'File',
    'topbar.toggleInspector': 'Show or hide inspector panel',
    'presets.invalidJson': 'The selected file does not contain valid JSON.',
    'presets.invalidSchema': 'The JSON file is not a valid preset (expected schemaVersion: 1).',
    'presets.readError': 'Could not read the selected file.',
    'presets.importedNotice': 'Preset loaded successfully.',
    'presets.clampedNotice': 'Preset loaded with {count} parameter(s) clamped to valid bounds.',
    'tabs.parameters': 'Parameters',
    'tabs.materials': 'Materials',
    'tabs.revit': 'Revit / LOD',
    'inspector.manualHintTitle': 'Standard sliders & manual input',
    'inspector.manualHintBody':
      'Sliders span standard recommended sizes. For custom dimensions, type the number directly into any field; values are only constrained by physical or logical clearances.',
    'inspector.studioPresetsTitle': 'Studio presets',
    'inspector.studioPresetsHint': '1-click',
    'inspector.customRange': 'Custom',
    'inspector.customRangeTitle':
      'Manual dimension outside the standard slider range (not clamped).',
    'inspector.clampTitle': 'Automatic geometry clamp',
    'inspector.requestedVsApplied': 'Requested: {requested} -> Applied: {applied}',
    'inspector.materialsReset': 'Reset materials',
    'inspector.materialFinishPalette': 'Quick finish',
    'inspector.materialShininess': 'Shininess',
    'inspector.materialSmoothness': 'Smoothness',
    'inspector.categoryLabel': 'Revit Category (BuiltInCategory)',
    'inspector.originModeTitle': 'Insertion Point (Origin 0,0,0)',
    'inspector.originModeHint':
      'Shifts furniture relative to the (0,0,0) triad across 3D viewport, Revit, DXF, and SVG.',
    'inspector.originMode.corner': 'Corner',
    'inspector.originMode.back-center': 'Back center',
    'inspector.originMode.center': 'Center',
    'inspector.materialParamsTitle': 'Editable material parameters (Type)',
    'inspector.materialParamsScope': 'Type -> GroupTypeId.Materials (MATERIAL_ID_PARAM)',
    'inspector.identityTitle': 'BIM Type Identity (Revit)',
    'inspector.identityReset': 'Reset auto',
    'inspector.identityCustomBadge': 'Custom',
    'inspector.typeNameLabel': 'Type Name (typeName)',
    'inspector.typeNameInvalidChars':
      'Avoid Revit reserved characters (\\ : { } [ ] | ; < > ? ` ~) in Type Name.',
    'inspector.descriptionLabel': 'Description (ALL_MODEL_DESCRIPTION)',
    'inspector.typeCommentsLabel': 'Type Comments (ALL_MODEL_TYPE_COMMENTS)',
    'inspector.revitNotice':
      'Dimensional flexing happens in the web designer; Revit 2024–2027 receives baked geometry with editable material parameters (Mat_*), Strong Reference Planes, Info_* metadata, and live Yes/No switches.',
    'inspector.infoParamsTitle': 'Informative parameters (read-only in Type Properties)',
    'inspector.yesNoParamsTitle': 'Dynamic Yes/No parameters (Instance)',
    'inspector.derivedParamsTitle': 'Derived formulas (not)',
    'inspector.noParams': 'No parameters in this group.',
    'inspector.lockedFormula': 'Constant formula locked',
    'inspector.instanceScope': 'Instance -> IS_VISIBLE_PARAM',
    'export.title': 'Export script for Revit 2024–2027 (pyRevit)',
    'export.subtitle':
      'Self-contained Python script (PAYLOAD_B64 + static IronPython 2.7 kernel). Run manually inside the Family Editor.',
    'export.copy': 'Copy script',
    'export.copied': 'Copied',
    'export.copyFailed': 'Copy failed; select text manually',
    'export.download': 'Download .py',
    'export.close': 'Close',
    'export.guideToggle': 'Detailed .rft templates & pyRevit execution guide',
    'export.summaryTitle': 'Revit 2024–2027 family summary',
    'export.familyType': 'Type',
    'export.originMode': 'Origin',
    'export.step1Title': '1. Download or copy .py',
    'export.step1Body': 'Save the script file or copy it to clipboard.',
    'export.step2Title': '2. Open metric .rft',
    'export.step2Body': 'Use an unhosted metric family template in Revit 2024–2027.',
    'export.step3Title': '3. Run via pyRevit',
    'export.step3Body': 'Execute with the IronPython 2.7 engine (#! python2).',
    'export.codeToggle': 'View Python source code (.py)',
    'export.generatingFormat': 'Generating file...',
    'export.errorTitle': 'Geometry validation error',
    'export.bytes': 'Size',
    'export.primitivesCount': 'Solids',
    'export.otherFormatsTitle': 'Other optional formats (currently visible solids)',
    'export.otherFormatsHint':
      'Exports the active configuration alongside the main Revit 2024–2027 script.',
    'export.formatGlb': 'PBR 3D Mesh (Blender / Rhino)',
    'export.formatDxf': 'Layered 3D CAD (AutoCAD)',
    'export.formatSvg': '2D Plan + Elevation Sheet',
    'export.formatCsv': 'Cut list / BOM (mm)',
    'export.formatStl': '3D Printing Binary',
    'export.formatObj': 'Wavefront Geometry',
    'export.otherError': 'Could not generate the requested export file.',
    'clamp.colsMinClear':
      'Columns clamped from {requested} to {applied} to preserve {minClear} minimum clear bay width.',
    'clamp.levelsMinClear':
      'Levels clamped from {requested} to {applied} to preserve {minClear} minimum clear bay height.',
    'clamp.generic': 'Parameter clamped from {requested} to {applied}.',
    'error.appTitle': 'Application rendering error',
    'error.viewportTitle': 'Unable to render 3D viewport',
    'error.subtitle':
      'An unexpected runtime exception was caught to prevent a blank screen. You can reset the template parameters or reload the workspace.',
    'error.resetTemplate': 'Reset template',
    'error.resetWorkspace': 'Clear saved workspace & reload',
    'error.reload': 'Reload page',
    'viewport.boundsTitle': 'Active bounds',
    'viewport.toggleBounds': 'Dims',
    'viewport.lodLabel': 'LOD',
    'viewport.lod.all': 'All',
    'viewport.lod.plan': 'Plan',
    'viewport.lod.coarse': 'Coarse',
    'viewport.scaleWall': 'Wall',
    'viewport.scaleHuman': '1.75 m',
    'viewport.pieceHudTitle': 'Selected part',
    'viewport.pieceMaterial': 'Material',
    'viewport.pieceSizeMm': 'Dimensions',
    'viewport.pieceClose': 'Deselect part',
    'viewport.shortcutsHint': '1–5 Views · F Fit',
  },
};

export function translate(
  lang: Language,
  key: string,
  vars?: Record<string, string | number>
): string {
  const table = DICTIONARY[lang];
  const template = (table as Record<string, string>)[key] ?? key;
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (_m, k) =>
    k in vars ? String(vars[k]) : `{${k}}`
  );
}
