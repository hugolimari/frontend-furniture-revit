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

  // Mesa Reuniones
  {
    id: 'mesa_sala_juntas_280',
    templateId: 'mesa_reuniones',
    label: {
      es: 'Sala de Juntas 8 Personas 2.8m',
      en: '8-Person Meeting Table 2.8m',
    },
    description: {
      es: 'Mesa rectangular de 2.8m con 2 pedestales, faldón central y 2 cajas pasacables.',
      en: '2.8m rectangular boardroom table with 2 pedestals, central spine, and 2 power boxes.',
    },
    params: {
      forma_cubierta: 'rectangular',
      largo_total: 2.8,
      ancho_total: 1.2,
      altura_total: 0.75,
      espesor_cubierta: 0.035,
      num_pedestales: 2,
      num_pases_cables: 2,
      Mostrar_Faldon: true,
      Mostrar_Pase_Cables: true,
    },
  },
  {
    id: 'mesa_consejo_capsula_420',
    templateId: 'mesa_reuniones',
    label: {
      es: 'Mesa Consejo Cápsula 4.2m',
      en: 'Capsule Boardroom 4.2m',
    },
    description: {
      es: 'Mesa ejecutiva ovalada de 4.2m con 3 pedestales y 3 cajas de conectividad.',
      en: '4.2m capsule executive table with 3 pedestals and 3 power/data boxes.',
    },
    params: {
      forma_cubierta: 'capsula',
      largo_total: 4.2,
      ancho_total: 1.4,
      altura_total: 0.75,
      espesor_cubierta: 0.04,
      num_pedestales: 3,
      num_pases_cables: 3,
      Mostrar_Faldon: true,
      Mostrar_Pase_Cables: true,
    },
  },
  {
    id: 'mesa_trabajo_compacta_180',
    templateId: 'mesa_reuniones',
    label: {
      es: 'Mesa Colaborativa 1.8m',
      en: 'Collaborative Table 1.8m',
    },
    description: {
      es: 'Mesa compacta para 4–6 personas sin faldón central ni pasacables.',
      en: 'Compact 4–6 person meeting table without modesty beam or grommets.',
    },
    params: {
      forma_cubierta: 'rectangular',
      largo_total: 1.8,
      ancho_total: 1.0,
      altura_total: 0.74,
      espesor_cubierta: 0.03,
      num_pedestales: 2,
      num_pases_cables: 1,
      Mostrar_Faldon: false,
      Mostrar_Pase_Cables: false,
    },
  },

  // Banca Jardinera
  {
    id: 'banca_plaza_240',
    templateId: 'banca_jardinera',
    label: {
      es: 'Banca Plaza con Jardinera 2.4m',
      en: 'Plaza Bench with Planter 2.4m',
    },
    description: {
      es: 'Banca exterior de 2.4m con 6 listones, respaldo completo y jardinera derecha.',
      en: '2.4m outdoor bench with 6 timber slats, backrest, and integrated right planter.',
    },
    params: {
      largo_total: 2.4,
      profundidad_total: 0.65,
      altura_asiento: 0.45,
      ancho_jardinera: 0.7,
      cantidad_listones: 6,
      Mostrar_Respaldo: true,
      Mostrar_Jardinera: true,
    },
  },
  {
    id: 'banca_lobby_sin_respaldo_300',
    templateId: 'banca_jardinera',
    label: {
      es: 'Banca Lobby Sin Respaldo 3.0m',
      en: 'Backless Lobby Bench 3.0m',
    },
    description: {
      es: 'Banca amplia de 3.0m de doble acceso sin respaldo con jardinera ornamental.',
      en: 'Wide 3.0m backless lobby bench with ornamental planter module.',
    },
    params: {
      largo_total: 3.0,
      profundidad_total: 0.75,
      altura_asiento: 0.45,
      ancho_jardinera: 0.85,
      cantidad_listones: 8,
      Mostrar_Respaldo: false,
      Mostrar_Jardinera: true,
    },
  },

  // Estación de Trabajo
  {
    id: 'estacion_isla_4_puestos',
    templateId: 'estacion_trabajo',
    label: {
      es: 'Isla Operativa 4 Puestos',
      en: '4-Seat Back-to-Back Pod',
    },
    description: {
      es: 'Isla doble de 2x2 puestos (2.8 x 1.5m) con mampara acústica y cajoneras.',
      en: '2x2 back-to-back workstation island (2.8 x 1.5m) with acoustic divider and pedestals.',
    },
    params: {
      modo: 'doble',
      num_puestos: 2,
      ancho_puesto: 1.4,
      profundidad_puesto: 0.75,
      altura_cubierta: 0.75,
      altura_mampara: 0.4,
      Mostrar_Mampara: true,
      Mostrar_Cajonera: true,
      Abrir_Cajon: false,
    },
  },
  {
    id: 'estacion_lineal_3_puestos',
    templateId: 'estacion_trabajo',
    label: {
      es: 'Bench Lineal 3 Puestos',
      en: '3-Desk Linear Bench',
    },
    description: {
      es: 'Fila simple de 3 puestos contra muro con mampara baja y cajones cerrados.',
      en: 'Single-row 3-desk bench with low privacy screen and under-desk pedestals.',
    },
    params: {
      modo: 'simple',
      num_puestos: 3,
      ancho_puesto: 1.35,
      profundidad_puesto: 0.7,
      altura_cubierta: 0.75,
      altura_mampara: 0.35,
      Mostrar_Mampara: true,
      Mostrar_Cajonera: true,
      Abrir_Cajon: false,
    },
  },
  {
    id: 'estacion_individual_abierta',
    templateId: 'estacion_trabajo',
    label: {
      es: 'Escritorio Individual 1.5m',
      en: 'Single Executive Desk 1.5m',
    },
    description: {
      es: 'Puesto individual limpio de 1.5m sin mampara con cajón superior abierto.',
      en: 'Clean 1.5m individual workstation without screen and open top drawer.',
    },
    params: {
      modo: 'simple',
      num_puestos: 1,
      ancho_puesto: 1.5,
      profundidad_puesto: 0.8,
      altura_cubierta: 0.75,
      altura_mampara: 0.4,
      Mostrar_Mampara: false,
      Mostrar_Cajonera: true,
      Abrir_Cajon: true,
    },
  },

  // Isla Cocina
  {
    id: 'isla_cocina_parrilla_260',
    templateId: 'isla_cocina',
    label: {
      es: 'Isla Parrilla y Barra 2.6m',
      en: 'Cooktop Island & Bar 2.6m',
    },
    description: {
      es: 'Isla de 2.6m con cascada de cuarzo, parrilla de inducción, reposapiés y taburetes.',
      en: '2.6m waterfall island with induction cooktop, metal footrest, and bar stools.',
    },
    params: {
      largo_total: 2.6,
      ancho_total: 1.05,
      altura_cubierta: 0.92,
      voladizo_barra: 0.3,
      equipamiento: 'parrilla',
      Mostrar_Taburetes: true,
      Mostrar_Reposapies: true,
      Mostrar_Zocalo: true,
    },
  },
  {
    id: 'isla_cocina_tarja_300',
    templateId: 'isla_cocina',
    label: {
      es: 'Isla con Tarja Integrada 3.0m',
      en: 'Sink Island 3.0m',
    },
    description: {
      es: 'Isla amplia de 3.0m con tarja central, grifería alta y 4 taburetes.',
      en: 'Wide 3.0m island with integrated sink cutout, tall faucet, and 4 bar stools.',
    },
    params: {
      largo_total: 3.0,
      ancho_total: 1.15,
      altura_cubierta: 0.92,
      voladizo_barra: 0.34,
      equipamiento: 'tarja',
      Mostrar_Taburetes: true,
      Mostrar_Reposapies: true,
      Mostrar_Zocalo: true,
    },
  },
  {
    id: 'isla_preparacion_200',
    templateId: 'isla_cocina',
    label: {
      es: 'Isla Preparación Lisa 2.0m',
      en: 'Clean Prep Island 2.0m',
    },
    description: {
      es: 'Cubierta lisa de trabajo de 2.0m sin taburetes para cocinas compactas.',
      en: 'Clean 2.0m prep island without stools for compact kitchens.',
    },
    params: {
      largo_total: 2.0,
      ancho_total: 0.95,
      altura_cubierta: 0.9,
      voladizo_barra: 0.25,
      equipamiento: 'lisa',
      Mostrar_Taburetes: false,
      Mostrar_Reposapies: false,
      Mostrar_Zocalo: true,
    },
  },

  // Mueble TV Alistonado
  {
    id: 'tv_salon_240',
    templateId: 'mueble_tv_alistonado',
    label: {
      es: 'Centro TV Salón 2.4m',
      en: 'Living Room Media Wall 2.4m',
    },
    description: {
      es: 'Módulo completo de 2.4m con panel alistonado de 24 listones, repisa y TV.',
      en: 'Full 2.4m media wall with 24 vertical slats, floating shelf, and TV display.',
    },
    params: {
      ancho_total: 2.4,
      alto_total: 2.2,
      profundidad_credenza: 0.42,
      alto_credenza: 0.48,
      num_modulos: 4,
      cantidad_listones: 24,
      Mostrar_Panel_Alistonado: true,
      Mostrar_Repisa_Superior: true,
      Mostrar_Pantalla_TV: true,
      Mostrar_Zocalo: true,
    },
  },
  {
    id: 'tv_credenza_baja_180',
    templateId: 'mueble_tv_alistonado',
    label: {
      es: 'Credenza TV Compacta 1.8m',
      en: 'Compact TV Credenza 1.8m',
    },
    description: {
      es: 'Credenza baja de 1.8m con TV sobre muro liso sin panel alistonado.',
      en: 'Compact 1.8m low credenza with wall TV and no slatted backing.',
    },
    params: {
      ancho_total: 1.8,
      alto_total: 1.9,
      profundidad_credenza: 0.4,
      alto_credenza: 0.46,
      num_modulos: 3,
      cantidad_listones: 18,
      Mostrar_Panel_Alistonado: false,
      Mostrar_Repisa_Superior: false,
      Mostrar_Pantalla_TV: true,
      Mostrar_Zocalo: true,
    },
  },

  // Cama Cabecera
  {
    id: 'cama_queen_160',
    templateId: 'cama_cabecera',
    label: {
      es: 'Recámara Queen 1.6m + Burós',
      en: 'Queen Bed 1.6m + Nightstands',
    },
    description: {
      es: 'Cama Queen de 1.60x2.00m con cabecera extendida, burós y ropa de cama.',
      en: 'Queen 1.60x2.00m bed with extended headboard, nightstands, and bedding.',
    },
    params: {
      ancho_colchon: 1.6,
      largo_colchon: 2.0,
      alto_cabecera: 1.2,
      ancho_buro: 0.5,
      Mostrar_Buros: true,
      Mostrar_Almohadas: true,
    },
  },
  {
    id: 'cama_king_hotel_200',
    templateId: 'cama_cabecera',
    label: {
      es: 'Suite Hotel King 2.0m',
      en: 'Hotel King Suite 2.0m',
    },
    description: {
      es: 'Cama King de 2.00x2.10m con cabecera alta de 1.40m y burós amplios.',
      en: 'King 2.00x2.10m hotel bed with 1.40m tall headboard and wide nightstands.',
    },
    params: {
      ancho_colchon: 2.0,
      largo_colchon: 2.1,
      alto_cabecera: 1.4,
      ancho_buro: 0.6,
      Mostrar_Buros: true,
      Mostrar_Almohadas: true,
    },
  },
  {
    id: 'cama_individual_100',
    templateId: 'cama_cabecera',
    label: {
      es: 'Cama Individual 1.0m Sin Burós',
      en: 'Twin Bed 1.0m No Nightstands',
    },
    description: {
      es: 'Cama individual compacta de 1.00x1.90m sin burós laterales.',
      en: 'Compact twin 1.00x1.90m bed without flanking nightstands.',
    },
    params: {
      ancho_colchon: 1.0,
      largo_colchon: 1.9,
      alto_cabecera: 1.05,
      ancho_buro: 0.45,
      Mostrar_Buros: false,
      Mostrar_Almohadas: true,
    },
  },

  // Booth Restaurante
  {
    id: 'booth_restaurante_doble_135',
    templateId: 'booth_restaurante',
    label: {
      es: 'Booth Restaurante 4 Personas',
      en: '4-Person Diner Booth',
    },
    description: {
      es: 'Cabina doble enfrentada de 1.35x1.85m con mesa central y panel lateral.',
      en: 'Opposing double booth (1.35x1.85m) with central pedestal table and side wall.',
    },
    params: {
      configuracion: 'doble_cara',
      ancho_booth: 1.35,
      profundidad_total: 1.85,
      alto_respaldo: 1.15,
      altura_asiento: 0.46,
      Mostrar_Mesa: true,
      Mostrar_Panel_Lateral: true,
      Mostrar_Techo_Acustico: false,
    },
  },
  {
    id: 'booth_oficina_acustico_160',
    templateId: 'booth_restaurante',
    label: {
      es: 'Cabina Reunión Acústica',
      en: 'Acoustic Meeting Pod',
    },
    description: {
      es: 'Cabina de oficina de respaldo alto con techo acústico envolvente y mesa.',
      en: 'High-back office meeting pod with acoustic overhead canopy and table.',
    },
    params: {
      configuracion: 'doble_cara',
      ancho_booth: 1.6,
      profundidad_total: 2.0,
      alto_respaldo: 1.45,
      altura_asiento: 0.46,
      Mostrar_Mesa: true,
      Mostrar_Panel_Lateral: true,
      Mostrar_Techo_Acustico: true,
    },
  },
  {
    id: 'booth_banca_muro_180',
    templateId: 'booth_restaurante',
    label: {
      es: 'Banqueta Muro Simple 1.8m',
      en: 'Single Wall Banquette 1.8m',
    },
    description: {
      es: 'Banqueta corrida de una cara de 1.8m para alinear contra muro de restaurante.',
      en: 'Single-sided 1.8m upholstered banquette for wall-aligned dining.',
    },
    params: {
      configuracion: 'cara_simple',
      ancho_booth: 1.8,
      profundidad_total: 1.85,
      alto_respaldo: 1.05,
      altura_asiento: 0.46,
      Mostrar_Mesa: true,
      Mostrar_Panel_Lateral: false,
      Mostrar_Techo_Acustico: false,
    },
  },
];

export function getStudioPresetsForTemplate(templateId: string): StudioPreset[] {
  return STUDIO_PRESETS.filter((preset) => preset.templateId === templateId);
}
