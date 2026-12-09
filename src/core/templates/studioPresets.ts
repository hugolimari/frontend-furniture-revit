import { StudioPreset } from '../types';

export const STUDIO_PRESETS: StudioPreset[] = [
  // Estantería
  {
    id: 'estanteria_archivo_240',
    templateId: 'estanteria',
    label: {
      es: 'Estantería Archivo 2.4m',
      en: 'Archive Shelving 2.4m',
    },
    description: {
      es: 'Estantería alta de 4 columnas con puertas inferiores para archivo de oficina.',
      en: 'Tall 4-column shelving unit with lower doors for office archive storage.',
    },
    params: {
      ancho_total: 2.4,
      alto_total: 2.2,
      profundidad: 0.4,
      espesor_tablero: 0.025,
      alto_zocalo: 0.08,
      columnas: 4,
      niveles: 5,
      Mostrar_Panel_Trasero: true,
      Mostrar_Zocalo: true,
      Mostrar_Puertas_Inferiores: true,
    },
  },
  {
    id: 'estanteria_librero_160',
    templateId: 'estanteria',
    label: {
      es: 'Librero Estudio 1.6m',
      en: 'Study Bookcase 1.6m',
    },
    description: {
      es: 'Configuración abierta estándar de 3 columnas y 5 niveles.',
      en: 'Standard open 3-column, 5-level bookcase configuration.',
    },
    params: {
      ancho_total: 1.6,
      alto_total: 2.0,
      profundidad: 0.35,
      espesor_tablero: 0.025,
      alto_zocalo: 0.08,
      columnas: 3,
      niveles: 5,
      Mostrar_Panel_Trasero: true,
      Mostrar_Zocalo: true,
      Mostrar_Puertas_Inferiores: false,
    },
  },
  {
    id: 'estanteria_credenza_180',
    templateId: 'estanteria',
    label: {
      es: 'Credenza Baja 1.8m',
      en: 'Low Credenza 1.8m',
    },
    description: {
      es: 'Módulo bajo cerrado con puertas inferiores para sala de juntas.',
      en: 'Low closed storage credenza with lower doors for meeting rooms.',
    },
    params: {
      ancho_total: 1.8,
      alto_total: 0.9,
      profundidad: 0.45,
      espesor_tablero: 0.025,
      alto_zocalo: 0.05,
      columnas: 3,
      niveles: 2,
      Mostrar_Panel_Trasero: true,
      Mostrar_Zocalo: false,
      Mostrar_Puertas_Inferiores: true,
    },
  },

  // Lavamanos
  {
    id: 'lavamanos_bano_publico_3_bachas',
    templateId: 'lavamanos',
    label: {
      es: 'Lavamanos Baño Público 3 Bachas',
      en: 'Public Restroom Sink (3 Basins)',
    },
    description: {
      es: 'Encimera recta de 2.1m con 3 bachas para baños de alto tráfico.',
      en: '2.1m straight countertop with 3 basins for high-traffic restrooms.',
    },
    params: {
      modo: 'straight',
      ancho_total_x: 2.1,
      largo_total_y: 1.58,
      profundidad_meson: 0.6,
      altura_total: 0.88,
      cantidad_bachas: 3,
      Mostrar_Gabinete_Inferior: true,
      Mostrar_Zocalo_Superior_Muro: true,
    },
  },
  {
    id: 'lavamanos_esquina_l_3',
    templateId: 'lavamanos',
    label: {
      es: 'Esquinero en L 3 Bachas',
      en: 'L-Shape Corner 3 Basins',
    },
    description: {
      es: 'Módulo en L con aprovechamiento de esquina y zócalo sanitario.',
      en: 'L-shaped corner counter with sanitary wall backsplash.',
    },
    params: {
      modo: 'L',
      ancho_total_x: 1.4,
      largo_total_y: 1.58,
      profundidad_meson: 0.6,
      altura_total: 0.9,
      cantidad_bachas: 3,
      Mostrar_Gabinete_Inferior: true,
      Mostrar_Zocalo_Superior_Muro: true,
    },
  },
  {
    id: 'lavamanos_pmr_1_bacha',
    templateId: 'lavamanos',
    label: {
      es: 'Accesible PMR 1 Bacha',
      en: 'Accessible ADA 1 Basin',
    },
    description: {
      es: 'Módulo recto suspendido a 0.80m sin gabinete inferior para accesibilidad.',
      en: 'Compact 0.80m straight sink without lower cabinet for wheelchair clearance.',
    },
    params: {
      modo: 'straight',
      ancho_total_x: 1.0,
      largo_total_y: 1.58,
      profundidad_meson: 0.6,
      altura_total: 0.8,
      cantidad_bachas: 1,
      Mostrar_Gabinete_Inferior: false,
      Mostrar_Zocalo_Superior_Muro: true,
    },
  },

  // Mostrador Caja
  {
    id: 'mostrador_cafe_compacto_260',
    templateId: 'mostrador_caja',
    label: {
      es: 'Mostrador Café Compacto 2.6m',
      en: 'Compact Cafe Counter 2.6m',
    },
    description: {
      es: 'Mostrador compacto de 2.6m con módulo de caja de 1.0m para café o boutique.',
      en: 'Compact 2.6m service counter with 1.0m cashier bay for cafes or boutiques.',
    },
    params: {
      largo_total_x: 2.6,
      largo_modulo_caja_x: 1.0,
      fondo_mostrador_y: 0.7,
      altura_atencion: 1.1,
      altura_trabajo: 0.9,
      altura_escritorio: 0.76,
      cantidad_listones: 14,
      Abrir_Gaveta_Dinero: false,
      Mostrar_Silla_Cajero: true,
      Mostrar_Tabique_Lateral: true,
      Mostrar_Equipo_POS: true,
    },
  },
  {
    id: 'mostrador_retail_540',
    templateId: 'mostrador_caja',
    label: {
      es: 'Tienda Retail 5.4m',
      en: 'Retail Store 5.4m',
    },
    description: {
      es: 'Mostrador comercial amplio con 28 listones frontales y puesto POS completo.',
      en: 'Wide commercial counter with 28 front slats and complete POS station.',
    },
    params: {
      largo_total_x: 5.4,
      largo_modulo_caja_x: 1.2,
      fondo_mostrador_y: 0.8,
      altura_atencion: 1.1,
      altura_trabajo: 0.9,
      altura_escritorio: 0.78,
      cantidad_listones: 28,
      Abrir_Gaveta_Dinero: false,
      Mostrar_Silla_Cajero: true,
      Mostrar_Tabique_Lateral: true,
      Mostrar_Equipo_POS: true,
    },
  },
  {
    id: 'mostrador_atencion_abierta_380',
    templateId: 'mostrador_caja',
    label: {
      es: 'Recepción Atención 3.8m',
      en: 'Service Reception 3.8m',
    },
    description: {
      es: 'Mostrador limpio de 3.8m sin tabique lateral ni equipo POS visible.',
      en: 'Clean 3.8m service counter without side partition or visible POS hardware.',
    },
    params: {
      largo_total_x: 3.8,
      largo_modulo_caja_x: 1.1,
      fondo_mostrador_y: 0.75,
      altura_atencion: 1.08,
      altura_trabajo: 0.88,
      altura_escritorio: 0.75,
      cantidad_listones: 20,
      Abrir_Gaveta_Dinero: false,
      Mostrar_Silla_Cajero: false,
      Mostrar_Tabique_Lateral: false,
      Mostrar_Equipo_POS: false,
    },
  },

  // Cocina Modular
  {
    id: 'cocina_lineal_240',
    templateId: 'cocina_modular',
    label: {
      es: 'Cocina Lineal Compacta 2.4m',
      en: 'Compact Straight Kitchen 2.4m',
    },
    description: {
      es: 'Cocina recta de 2.4m con tarja simple, cajoneras laterales y alacena superior.',
      en: '2.4m straight kitchen run with single sink, side drawers, and wall cabinets.',
    },
    params: {
      modo: 'straight',
      ancho_total_x: 2.4,
      largo_total_y: 1.8,
      profundidad_bajo: 0.62,
      altura_cubierta: 0.9,
      altura_alacena: 0.72,
      tipo_tarja: 'simple',
      Mostrar_Alacena_Superior: true,
      Mostrar_Zocalo: true,
      Mostrar_Salpicadero: true,
    },
  },
  {
    id: 'cocina_en_l_300',
    templateId: 'cocina_modular',
    label: {
      es: 'Cocina en L 3.0 x 2.1m',
      en: 'L-Shape Kitchen 3.0 x 2.1m',
    },
    description: {
      es: 'Cocina esquinera en L con tarja doble, salpicadero de cuarzo y alacena completa.',
      en: 'Corner L-shaped kitchen with double sink, quartz backsplash, and full wall cabinets.',
    },
    params: {
      modo: 'L',
      ancho_total_x: 3.0,
      largo_total_y: 2.1,
      profundidad_bajo: 0.65,
      altura_cubierta: 0.9,
      altura_alacena: 0.78,
      tipo_tarja: 'doble',
      Mostrar_Alacena_Superior: true,
      Mostrar_Zocalo: true,
      Mostrar_Salpicadero: true,
    },
  },
  {
    id: 'cocina_abierta_isla_280',
    templateId: 'cocina_modular',
    label: {
      es: 'Barra Sin Alacena 2.8m',
      en: 'Open Run No Wall Cabinets 2.8m',
    },
    description: {
      es: 'Módulo bajo lineal de 2.8m con tarja doble sin alacena superior para muro con ventana.',
      en: '2.8m straight base run with double sink and no upper cabinets for windowed walls.',
    },
    params: {
      modo: 'straight',
      ancho_total_x: 2.8,
      largo_total_y: 1.8,
      profundidad_bajo: 0.65,
      altura_cubierta: 0.92,
      altura_alacena: 0.72,
      tipo_tarja: 'doble',
      Mostrar_Alacena_Superior: false,
      Mostrar_Zocalo: true,
      Mostrar_Salpicadero: true,
    },
  },

  // Clóset Vestidor
  {
    id: 'closet_vestidor_210',
    templateId: 'closet_vestidor',
    label: {
      es: 'Vestidor Abierto 2.1m',
      en: 'Open Walk-In Closet 2.1m',
    },
    description: {
      es: 'Vestidor abierto de 3 cuerpos con tubos colgadores, repisas y cajonera inferior.',
      en: '3-bay open walk-in closet with hanging rods, shelves, and lower drawer banks.',
    },
    params: {
      ancho_total: 2.1,
      alto_total: 2.2,
      profundidad: 0.6,
      espesor_tablero: 0.02,
      num_cuerpos: 3,
      repisas_por_cuerpo: 3,
      num_cajones: 3,
      Abrir_Cajonera: false,
      Mostrar_Puertas: false,
      Mostrar_Zocalo: true,
      Mostrar_Panel_Trasero: true,
    },
  },
  {
    id: 'closet_ropero_puertas_240',
    templateId: 'closet_vestidor',
    label: {
      es: 'Ropero Cerrado 2.4m',
      en: 'Closed Wardrobe 2.4m',
    },
    description: {
      es: 'Clóset de 4 cuerpos con puertas batientes frontales y tiradores metálicos.',
      en: '4-bay enclosed wardrobe with hinged front doors and metal handles.',
    },
    params: {
      ancho_total: 2.4,
      alto_total: 2.4,
      profundidad: 0.62,
      espesor_tablero: 0.02,
      num_cuerpos: 4,
      repisas_por_cuerpo: 4,
      num_cajones: 3,
      Abrir_Cajonera: false,
      Mostrar_Puertas: true,
      Mostrar_Zocalo: true,
      Mostrar_Panel_Trasero: true,
    },
  },
  {
    id: 'closet_compacto_150',
    templateId: 'closet_vestidor',
    label: {
      es: 'Clóset Habitación 1.5m',
      en: 'Bedroom Closet 1.5m',
    },
    description: {
      es: 'Módulo compacto de 2 cuerpos con cajonera abierta para inspección.',
      en: 'Compact 2-bay bedroom closet with lower drawers open for inspection.',
    },
    params: {
      ancho_total: 1.5,
      alto_total: 2.1,
      profundidad: 0.58,
      espesor_tablero: 0.02,
      num_cuerpos: 2,
      repisas_por_cuerpo: 3,
      num_cajones: 3,
      Abrir_Cajonera: true,
      Mostrar_Puertas: false,
      Mostrar_Zocalo: true,
      Mostrar_Panel_Trasero: true,
    },
  },

  // Recepción Curva
  {
    id: 'recepcion_lobby_120',
    templateId: 'recepcion_curva',
    label: {
      es: 'Recepción Lobby 120°',
      en: 'Lobby Reception 120°',
    },
    description: {
      es: 'Mostrador curvo de 1.60m de radio con repisa de mármol y 2 pases de cables.',
      en: '1.60m radius curved reception desk with marble visitor ledge and 2 cable grommets.',
    },
    params: {
      radio_exterior: 1.6,
      profundidad_mostrador: 0.75,
      angulo_barrido_deg: 120,
      altura_atencion: 1.12,
      altura_trabajo: 0.76,
      altura_zocalo: 0.1,
      num_pases_cables: 2,
      Mostrar_Repisa_Atencion: true,
      Mostrar_Zocalo: true,
      Mostrar_Pase_Cables: true,
    },
  },
  {
    id: 'recepcion_clinica_180',
    templateId: 'recepcion_curva',
    label: {
      es: 'Recepción Semicircular 180°',
      en: 'Semicircular Reception 180°',
    },
    description: {
      es: 'Módulo envolvente de 180° y radio 2.0m para clínicas u hoteles.',
      en: 'Wrap-around 180° reception desk with 2.0m outer radius for clinics or hotels.',
    },
    params: {
      radio_exterior: 2.0,
      profundidad_mostrador: 0.85,
      angulo_barrido_deg: 180,
      altura_atencion: 1.1,
      altura_trabajo: 0.76,
      altura_zocalo: 0.1,
      num_pases_cables: 4,
      Mostrar_Repisa_Atencion: true,
      Mostrar_Zocalo: true,
      Mostrar_Pase_Cables: true,
    },
  },
  {
    id: 'recepcion_pmr_baja_90',
    templateId: 'recepcion_curva',
    label: {
      es: 'Mesa Curva Accesible 90°',
      en: 'Accessible Curved Desk 90°',
    },
    description: {
      es: 'Mostrador curvo compacto de 90° sin repisa alta para atención accesible.',
      en: 'Compact 90° curved desk without raised ledge for wheelchair-accessible service.',
    },
    params: {
      radio_exterior: 1.4,
      profundidad_mostrador: 0.75,
      angulo_barrido_deg: 90,
      altura_atencion: 1.1,
      altura_trabajo: 0.76,
      altura_zocalo: 0.08,
      num_pases_cables: 2,
      Mostrar_Repisa_Atencion: false,
      Mostrar_Zocalo: true,
      Mostrar_Pase_Cables: true,
    },
  },
];

export function getStudioPresetsForTemplate(templateId: string): StudioPreset[] {
  return STUDIO_PRESETS.filter((preset) => preset.templateId === templateId);
}
