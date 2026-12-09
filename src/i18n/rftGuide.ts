import { Language } from '../core';

export interface RftGuideSection {
  title: string;
  items: string[];
}

export const RFT_GUIDE: Record<Language, RftGuideSection[]> = {
  es: [
    {
      title: '1. Plantilla de Familia (.rft) recomendada en Revit 2024–2027',
      items: [
        'Abre Archivo -> Nuevo -> Familia y selecciona una plantilla métrica NO hospedada (sin muro ni cara):',
        'Mobiliario / Mostradores: "Metric Furniture.rft" (o "Muebles métricos.rft").',
        'Lavamanos / Sanitarios: "Metric Plumbing Fixture.rft" (o "Aparatos sanitarios métricos.rft") — evita las variantes "wall based".',
        'Alternativa universal: "Metric Generic Model.rft" ("Modelo genérico métrico.rft"); el script reasigna automáticamente la categoría elegida.',
        'Compatible oficialmente con Revit 2024, 2025, 2026 y 2027 (API 64-bit SpecTypeId / GroupTypeId). No ejecutes el script dentro de un proyecto (.rvt).',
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
      title: '3. Comportamiento dentro de Revit 2024–2027',
      items: [
        'Cada material crea un parámetro de Tipo editable (Mat_*, GroupTypeId.Materials) vinculado a MATERIAL_ID_PARAM en todas las extrusiones.',
        'Se generan 5 Planos de Referencia fuertes (MG_Ref_Izquierda, Derecha, Frente, Fondo, Superior) con StrongReference para alinear (AL) y acotar (DI) en proyectos .rvt sin duplicarse al re-ejecutar.',
        'El Punto de Inserción (Esquina, Centro posterior o Centro) posiciona la geometría respecto al origen (0,0,0) de la familia.',
        'Los parámetros Info_* aparecen bloqueados con su valor en milímetros enteros ("1600 mm") dentro de Propiedades de Tipo (o enlazados como Shared Parameters si suministras MuebleGen_SharedParameters.txt); los toggles Yes/No son parámetros de Instancia vinculados a IS_VISIBLE_PARAM.',
        'Los metadatos BIM extendidos (Fabricante, Modelo, Keynote, Costo, URL y Clasificación OmniClass/Uniclass) y las variantes Multi-Tipo generan múltiples FamilyTypes listos para Tablas de Planificación.',
        'En plantillas sanitarias, de cocina y oficinas se crean conectores MEP nativos (ConnectorElement de tubería, eléctrico y datos) posicionados en los puntos exactos de desagüe, alimentación y tomas.',
        'Cada sólido respeta su nivel de detalle (Coarse / Medium / Fine / Plan) mediante FamilyElementVisibility.',
      ],
    },
  ],
  en: [
    {
      title: '1. Recommended Family Template (.rft) in Revit 2024–2027',
      items: [
        'Open File -> New -> Family and choose a NON-hosted metric template (no wall or face host):',
        'Furniture / Counters: "Metric Furniture.rft".',
        'Sinks / Plumbing: "Metric Plumbing Fixture.rft" — avoid "wall based" variants.',
        'Universal fallback: "Metric Generic Model.rft"; the script reassigns the selected BuiltInCategory automatically.',
        'Officially supports Revit 2024, 2025, 2026, and 2027 (64-bit SpecTypeId / GroupTypeId API). Do not run inside a project (.rvt) document.',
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
      title: '3. Behavior inside Revit 2024–2027',
      items: [
        'Each material generates an editable Type parameter (Mat_*, GroupTypeId.Materials) associated to MATERIAL_ID_PARAM across all extrusions.',
        'Five perimeter Strong Reference Planes (MG_Ref_Izquierda, Derecha, Frente, Fondo, Superior) are generated with StrongReference for snapping, aligning (AL), and dimensioning (DI) in .rvt projects without duplicating on re-run.',
        'The Insertion Point (Corner, Back center, or Center) shifts all geometry deterministically relative to the family origin (0,0,0).',
        'Info_* parameters are formula-locked in integer millimeters ("1600 mm") inside Type Properties (or bound as Shared Parameters when MuebleGen_SharedParameters.txt is provided); Yes/No toggles are live Instance parameters bound to IS_VISIBLE_PARAM.',
        'Extended BIM metadata (Manufacturer, Model, Keynote, Cost, URL, and OmniClass/Uniclass Classification) plus Multi-Type variants create multiple schedule-ready FamilyTypes in a single run.',
        'Sanitary, kitchen, and workstation templates emit native Revit MEP connectors (Pipe, Electrical, and Data ConnectorElement) at exact drain, supply, and outlet coordinates.',
        'Each solid honors Coarse / Medium / Fine / Plan visibility via FamilyElementVisibility.',
      ],
    },
  ],
};
