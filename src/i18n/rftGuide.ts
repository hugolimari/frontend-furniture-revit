import { Language } from '../core';

export interface RftGuideSection {
  title: string;
  items: string[];
}

export const RFT_GUIDE: Record<Language, RftGuideSection[]> = {
  es: [
    {
      title: '1. Plantilla de Familia (.rft) recomendada en Revit 2027',
      items: [
        'Abre Archivo -> Nuevo -> Familia y selecciona una plantilla métrica NO hospedada (sin muro ni cara):',
        'Mobiliario / Mostradores: "Metric Furniture.rft" (o "Muebles métricos.rft").',
        'Lavamanos / Sanitarios: "Metric Plumbing Fixture.rft" (o "Aparatos sanitarios métricos.rft") — evita las variantes "wall based".',
        'Alternativa universal: "Metric Generic Model.rft" ("Modelo genérico métrico.rft"); el script reasigna automáticamente la categoría elegida.',
        'No ejecutes el script dentro de un proyecto (.rvt); el kernel abortará de forma segura con un aviso.',
      ],
    },
    {
      title: '2. Ejecución manual en pyRevit (Motor IronPython 2.7)',
      items: [
        'Verifica en pyRevit Settings que el motor activo por defecto o para el botón de ejecución sea IronPython 2.7 (la cabecera incluye #! python2).',
        'Descarga el archivo .py (o copia el código) y ejecútalo desde tu script runner de pyRevit / RevitPythonShell dentro de la plantilla .rft abierta.',
        'Si la familia ya tiene elementos GenericForm previos, el script mostrará un cuadro Yes/No para evitar duplicar sólidos accidentalmente.',
      ],
    },
    {
      title: '3. Comportamiento dentro de Revit 2027',
      items: [
        'Los parámetros Info_* aparecen bloqueados con su valor en milímetros enteros ("1600 mm") dentro de Propiedades de Tipo (no son editables ni se tabulan en schedules de proyecto en v1).',
        'Los toggles Yes/No (p. ej. Mostrar_Panel_Trasero, Mostrar_Zocalo, Mostrar_Puertas_Inferiores) son parámetros de Instancia activos vinculados a IS_VISIBLE_PARAM.',
        'Cada sólido respeta su nivel de detalle (Coarse / Medium / Fine / Plan) mediante FamilyElementVisibility.',
      ],
    },
  ],
  en: [
    {
      title: '1. Recommended Family Template (.rft) in Revit 2027',
      items: [
        'Open File -> New -> Family and choose a NON-hosted metric template (no wall or face host):',
        'Furniture / Counters: "Metric Furniture.rft".',
        'Sinks / Plumbing: "Metric Plumbing Fixture.rft" — avoid "wall based" variants.',
        'Universal fallback: "Metric Generic Model.rft"; the script reassigns the selected BuiltInCategory automatically.',
        'Do not run the script inside a project (.rvt) document; preflight validation will abort cleanly.',
      ],
    },
    {
      title: '2. Manual execution in pyRevit (IronPython 2.7 Engine)',
      items: [
        'Ensure pyRevit runs the script under IronPython 2.7 (header includes #! python2).',
        'Download the .py file (or copy the script) and run it via pyRevit / RevitPythonShell with the .rft family open.',
        'If the open family already contains GenericForm elements, a Yes/No TaskDialog warns before adding new geometry.',
      ],
    },
    {
      title: '3. Behavior inside Revit 2027',
      items: [
        'Info_* parameters are formula-locked in integer millimeters ("1600 mm") inside Type Properties (read-only metadata; not project-schedulable Shared Parameters in v1).',
        'Yes/No toggles (e.g. Mostrar_Panel_Trasero, Mostrar_Zocalo, Mostrar_Puertas_Inferiores) are live Instance parameters bound to IS_VISIBLE_PARAM.',
        'Each solid honors Coarse / Medium / Fine / Plan visibility via FamilyElementVisibility.',
      ],
    },
  ],
};
