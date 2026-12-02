import { Language } from '../core';

export type UiMessageKey =
  | 'app.title'
  | 'topbar.template'
  | 'topbar.view.iso'
  | 'topbar.view.plan'
  | 'topbar.view.front'
  | 'topbar.view.back'
  | 'topbar.view.fit'
  | 'topbar.reset'
  | 'topbar.importJson'
  | 'topbar.exportJson'
  | 'topbar.export'
  | 'presets.invalidJson'
  | 'presets.invalidSchema'
  | 'presets.importedNotice'
  | 'presets.clampedNotice'
  | 'tabs.parameters'
  | 'tabs.materials'
  | 'tabs.revit'
  | 'inspector.manualHintTitle'
  | 'inspector.manualHintBody'
  | 'inspector.clampTitle'
  | 'inspector.requestedVsApplied'
  | 'inspector.materialsReset'
  | 'inspector.categoryLabel'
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
  | 'error.reload';

const DICTIONARY: Record<Language, Record<UiMessageKey, string>> = {
  es: {
    'app.title': 'MUEBLEGEN // REVIT 2027',
    'topbar.template': 'Plantilla',
    'topbar.view.iso': 'Iso',
    'topbar.view.plan': 'Planta',
    'topbar.view.front': 'Frente',
    'topbar.view.back': 'Posterior',
    'topbar.view.fit': 'Encuadrar',
    'topbar.reset': 'Restablecer',
    'topbar.importJson': 'Importar JSON',
    'topbar.exportJson': 'Guardar JSON',
    'topbar.export': 'Exportar .py',
    'presets.invalidJson': 'El archivo seleccionado no contiene JSON válido.',
    'presets.invalidSchema': 'El archivo JSON no corresponde a un preset válido (schemaVersion: 1).',
    'presets.importedNotice': 'Preset cargado correctamente.',
    'presets.clampedNotice': 'Preset cargado con {count} parámetro(s) ajustado(s) al rango permitido.',
    'tabs.parameters': 'Parámetros',
    'tabs.materials': 'Materiales',
    'tabs.revit': 'Revit / LOD',
    'inspector.manualHintTitle': 'Medidas estándar y edición manual',
    'inspector.manualHintBody':
      'Las barras deslizan entre medidas estándar recomendadas. Si deseas otra medida, escribe el número directamente; solo se limitará si rompe una holgura física o lógica.',
    'inspector.clampTitle': 'Ajuste geométrico automático',
    'inspector.requestedVsApplied': 'Solicitado: {requested} -> Aplicado: {applied}',
    'inspector.materialsReset': 'Restablecer materiales',
    'inspector.categoryLabel': 'Categoría Revit (BuiltInCategory)',
    'inspector.revitNotice':
      'La edición dimensional ocurre en la web; Revit 2027 recibe geometría horneada con cotas Info_* bloqueadas por fórmula y controles Yes/No dinámicos.',
    'inspector.infoParamsTitle': 'Parámetros informativos (solo lectura en Tipo)',
    'inspector.yesNoParamsTitle': 'Parámetros dinámicos Yes/No (Instancia)',
    'inspector.derivedParamsTitle': 'Fórmulas derivadas (not)',
    'inspector.noParams': 'Sin parámetros en este grupo.',
    'inspector.lockedFormula': 'Fórmula constante bloqueada',
    'inspector.instanceScope': 'Instancia -> IS_VISIBLE_PARAM',
    'export.title': 'Exportar script para Revit 2027 (pyRevit)',
    'export.subtitle':
      'Script Python único autocontenido (PAYLOAD_B64 + núcleo IronPython 2.7). Ejecútalo manualmente en el Editor de Familias.',
    'export.copy': 'Copiar script',
    'export.copied': 'Copiado',
    'export.copyFailed': 'Error al copiar; selecciona el texto manualmente',
    'export.download': 'Descargar .py',
    'export.close': 'Cerrar',
    'export.guideToggle': 'Guía de plantillas .rft y ejecución en pyRevit',
    'export.errorTitle': 'Error de validación geométrica',
    'export.bytes': 'Tamaño',
    'export.primitivesCount': 'Sólidos',
    'export.otherFormatsTitle': 'Otros formatos opcionales (solo sólidos visibles activos)',
    'export.otherFormatsHint':
      'Exporta el estado actual sin alterar el script principal de Revit 2027.',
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
  },
  en: {
    'app.title': 'MUEBLEGEN // REVIT 2027',
    'topbar.template': 'Template',
    'topbar.view.iso': 'Iso',
    'topbar.view.plan': 'Plan',
    'topbar.view.front': 'Front',
    'topbar.view.back': 'Back',
    'topbar.view.fit': 'Fit',
    'topbar.reset': 'Reset',
    'topbar.importJson': 'Import JSON',
    'topbar.exportJson': 'Save JSON',
    'topbar.export': 'Export .py',
    'presets.invalidJson': 'The selected file does not contain valid JSON.',
    'presets.invalidSchema': 'The JSON file is not a valid preset (expected schemaVersion: 1).',
    'presets.importedNotice': 'Preset loaded successfully.',
    'presets.clampedNotice': 'Preset loaded with {count} parameter(s) clamped to valid bounds.',
    'tabs.parameters': 'Parameters',
    'tabs.materials': 'Materials',
    'tabs.revit': 'Revit / LOD',
    'inspector.manualHintTitle': 'Standard sliders & manual input',
    'inspector.manualHintBody':
      'Sliders span standard recommended sizes. For custom dimensions, type the number directly into any field; values are only constrained by physical or logical clearances.',
    'inspector.clampTitle': 'Automatic geometry clamp',
    'inspector.requestedVsApplied': 'Requested: {requested} -> Applied: {applied}',
    'inspector.materialsReset': 'Reset materials',
    'inspector.categoryLabel': 'Revit Category (BuiltInCategory)',
    'inspector.revitNotice':
      'Dimensional flexing happens in the web designer; Revit 2027 receives baked geometry with formula-locked Info_* metadata and live Yes/No switches.',
    'inspector.infoParamsTitle': 'Informative parameters (read-only in Type Properties)',
    'inspector.yesNoParamsTitle': 'Dynamic Yes/No parameters (Instance)',
    'inspector.derivedParamsTitle': 'Derived formulas (not)',
    'inspector.noParams': 'No parameters in this group.',
    'inspector.lockedFormula': 'Constant formula locked',
    'inspector.instanceScope': 'Instance -> IS_VISIBLE_PARAM',
    'export.title': 'Export script for Revit 2027 (pyRevit)',
    'export.subtitle':
      'Self-contained Python script (PAYLOAD_B64 + static IronPython 2.7 kernel). Run manually inside the Family Editor.',
    'export.copy': 'Copy script',
    'export.copied': 'Copied',
    'export.copyFailed': 'Copy failed; select text manually',
    'export.download': 'Download .py',
    'export.close': 'Close',
    'export.guideToggle': '.rft templates and pyRevit execution guide',
    'export.errorTitle': 'Geometry validation error',
    'export.bytes': 'Size',
    'export.primitivesCount': 'Solids',
    'export.otherFormatsTitle': 'Other optional formats (currently visible solids)',
    'export.otherFormatsHint':
      'Exports the active configuration alongside the main Revit 2027 script.',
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
