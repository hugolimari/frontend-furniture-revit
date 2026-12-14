export * from './types';
export * from './geometry/transforms';
export * from './geometry/sanitizer';
export * from './geometry/tessellation';
export * from './geometry/origin';
export * from './compiler/compileRevit2027';
export * from './bridge/protocol';
export * from './nesting';
export * from './custom';
export * from './room';
export {
  filterActivePrimitives,
  filterActiveSymbolicLines,
  sampleArcBandPoints,
  sampleLoopPoints,
  sampleStadiumPoints,
} from './export/shared';
export { computeBomSummary, exportBomCsv } from './export/exportBomCsv';
export type { BomRow, BomSummary } from './export/exportBomCsv';
export { exportDrawingSvg, exportSingleViewSvg } from './export/exportDrawingSvg';
export type {
  DrawingViewKind,
  ExportDrawingSvgOptions,
  ExportSingleViewSvgOptions,
} from './export/exportDrawingSvg';
export { exportCadDxf } from './export/exportCadDxf';
export {
  collectSharedParameterEntries,
  deterministicSharedParamGuid,
  exportSharedParametersTxt,
  SHARED_PARAMETERS_FILENAME,
  toSharedParameterName,
} from './export/exportSharedParametersTxt';
export type {
  ExportSharedParametersOptions,
  SharedParamDataType,
  SharedParameterEntry,
} from './export/exportSharedParametersTxt';
export * from './templates/catalog';
export * from './templates/thumbnails';
export * from './templates/materialFinishes';
export * from './templates/studioPresets';
export { estanteriaTemplate } from './templates/estanteria';
export { lavamanosTemplate } from './templates/lavamanos';
export { mostradorCajaTemplate } from './templates/mostradorCaja';
export { cocinaModularTemplate } from './templates/cocinaModular';
export { closetVestidorTemplate } from './templates/closetVestidor';
export { recepcionCurvaTemplate } from './templates/recepcionCurva';
export { mesaReunionesTemplate } from './templates/mesaReuniones';
export { bancaJardineraTemplate } from './templates/bancaJardinera';
export { estacionTrabajoTemplate } from './templates/estacionTrabajo';
export { islaCocinaTemplate } from './templates/islaCocina';
export { muebleTvAlistonadoTemplate } from './templates/muebleTvAlistonado';
export { camaCabeceraTemplate } from './templates/camaCabecera';
export { boothRestauranteTemplate } from './templates/boothRestaurante';
