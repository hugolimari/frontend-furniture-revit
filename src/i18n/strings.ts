import { Language } from '../core';

export type UiMessageKey =
  | 'app.title'
  | 'topbar.template'
  | 'topbar.openCatalog'
  | 'catalog.title'
  | 'catalog.subtitle'
  | 'catalog.close'
  | 'catalog.searchLabel'
  | 'catalog.searchPlaceholder'
  | 'catalog.clearSearch'
  | 'catalog.filterAll'
  | 'catalog.resultsCount'
  | 'catalog.emptyTitle'
  | 'catalog.emptyHint'
  | 'catalog.resetFilters'
  | 'catalog.activeBadge'
  | 'catalog.selectBtn'
  | 'catalog.solidsBadge'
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
  | 'topbar.bridgeStatus'
  | 'topbar.sendToRevit'
  | 'topbar.settings'
  | 'topbar.settingsLanguage'
  | 'topbar.settingsUnits'
  | 'topbar.settingsWorkspace'
  | 'topbar.cuttingCosts'
  | 'topbar.copyLink'
  | 'topbar.linkCopied'
  | 'topbar.linkCopyFailed'
  | 'share.loadedNotice'
  | 'share.loadedClampedNotice'
  | 'share.invalidLink'
  | 'share.unknownTemplate'
  | 'share.tooLarge'
  | 'share.copiedBanner'
  | 'share.copyFailedBanner'
  | 'pdf.title'
  | 'pdf.subtitle'
  | 'pdf.downloadBtn'
  | 'pdf.generating'
  | 'pdf.settingsToggle'
  | 'pdf.studioLabel'
  | 'pdf.studioPlaceholder'
  | 'pdf.projectLabel'
  | 'pdf.projectPlaceholder'
  | 'pdf.codeLabel'
  | 'pdf.codePlaceholder'
  | 'pdf.dateLabel'
  | 'pdf.notesLabel'
  | 'pdf.notesPlaceholder'
  | 'pdf.includeNestingLabel'
  | 'pdf.resetTitleBlock'
  | 'pdf.generatedSuccess'
  | 'pdf.generatedError'
  | 'cutting.title'
  | 'cutting.subtitle'
  | 'cutting.close'
  | 'cutting.tab.layout'
  | 'cutting.tab.materials'
  | 'cutting.tab.budget'
  | 'cutting.kpi.sheets'
  | 'cutting.kpi.pieces'
  | 'cutting.kpi.yield'
  | 'cutting.kpi.waste'
  | 'cutting.kpi.edgeBand'
  | 'cutting.kpi.totalCost'
  | 'cutting.exportCsv'
  | 'cutting.exportSvgAll'
  | 'cutting.exportSvgSheet'
  | 'cutting.resetDefaults'
  | 'cutting.sheetFormat'
  | 'cutting.editCatalog'
  | 'cutting.addCustomSheet'
  | 'cutting.customSheetName'
  | 'cutting.customSheetLength'
  | 'cutting.customSheetWidth'
  | 'cutting.addSheetBtn'
  | 'cutting.removeSheetBtn'
  | 'cutting.kerfLabel'
  | 'cutting.trimLabel'
  | 'cutting.algorithmLabel'
  | 'cutting.algorithm.maxrects'
  | 'cutting.algorithm.guillotine'
  | 'cutting.groupsTitle'
  | 'cutting.noPanels'
  | 'cutting.grainLocked'
  | 'cutting.grainFree'
  | 'cutting.sheetCounter'
  | 'cutting.prevSheet'
  | 'cutting.nextSheet'
  | 'cutting.unplacedWarning'
  | 'cutting.pieceInspectorEmpty'
  | 'cutting.pieceCoords'
  | 'cutting.pieceDims'
  | 'cutting.pieceRotation'
  | 'cutting.rotatedYes'
  | 'cutting.rotatedNo'
  | 'cutting.pieceEdges'
  | 'cutting.edgeLegend'
  | 'cutting.edgeBandingTitle'
  | 'cutting.edgeWastePct'
  | 'cutting.edgeThin045'
  | 'cutting.edgeThick20'
  | 'cutting.edgeNet'
  | 'cutting.edgeGross'
  | 'cutting.edgeNone'
  | 'cutting.hardwareTitle'
  | 'cutting.hardwareEmpty'
  | 'cutting.hardwareDoorsDrawers'
  | 'cutting.budgetTitle'
  | 'cutting.currencyLabel'
  | 'cutting.overheadPctLabel'
  | 'cutting.defaultSheetPrice'
  | 'cutting.unitPricesTitle'
  | 'cutting.pricePerSheet'
  | 'cutting.pricePerMeter'
  | 'cutting.pricePerUnit'
  | 'cutting.boardsSubtotal'
  | 'cutting.edgeSubtotal'
  | 'cutting.hardwareSubtotal'
  | 'cutting.overheadAmount'
  | 'cutting.grandTotal'
  | 'cutting.applyToBimCost'
  | 'cutting.appliedToBimCost'
  | 'cutting.colMaterial'
  | 'cutting.colItem'
  | 'cutting.colQty'
  | 'cutting.colUnit'
  | 'cutting.colUnitPrice'
  | 'cutting.colSubtotal'
  | 'cutting.colBasis'
  | 'bridge.title'
  | 'bridge.subtitle'
  | 'bridge.status.offline'
  | 'bridge.status.checking'
  | 'bridge.status.unauthorized'
  | 'bridge.status.connected'
  | 'bridge.status.error'
  | 'bridge.sendBtn'
  | 'bridge.sending'
  | 'bridge.checkBtn'
  | 'bridge.settingsToggle'
  | 'bridge.portLabel'
  | 'bridge.tokenLabel'
  | 'bridge.tokenPlaceholder'
  | 'bridge.autoConnectLabel'
  | 'bridge.actionLabel'
  | 'bridge.action.generate_active_rfa'
  | 'bridge.action.create_and_load_rvt'
  | 'bridge.rftPathLabel'
  | 'bridge.rftPathPlaceholder'
  | 'bridge.saveDirLabel'
  | 'bridge.saveDirPlaceholder'
  | 'bridge.overwriteExistingLabel'
  | 'bridge.replaceFormsLabel'
  | 'bridge.docType.family'
  | 'bridge.docType.project'
  | 'bridge.docType.none'
  | 'bridge.offlineHint'
  | 'bridge.unauthorizedHint'
  | 'bridge.error.unreachable'
  | 'bridge.error.unauthorized'
  | 'bridge.error.invalidToken'
  | 'bridge.error.originForbidden'
  | 'bridge.error.generic'
  | 'bridge.sentSummary'
  | 'bridge.securityNote'
  | 'bridge.pairBtn'
  | 'bridge.pairing'
  | 'bridge.pairCodeHint'
  | 'bridge.setupTitle'
  | 'bridge.setupStep1'
  | 'bridge.setupStep2'
  | 'bridge.downloadConnectorBtn'
  | 'bridge.autoTargetFamily'
  | 'bridge.autoTargetProject'
  | 'bridge.autoTargetNone'
  | 'bridge.rftAutoDetected'
  | 'bridge.error.pairDenied'
  | 'bridge.error.pairBusy'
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
  | 'inspector.manualHintToggle'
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
  | 'inspector.manufacturerLabel'
  | 'inspector.modelCodeLabel'
  | 'inspector.keynoteLabel'
  | 'inspector.classificationCodeLabel'
  | 'inspector.unitCostLabel'
  | 'inspector.urlLabel'
  | 'inspector.sharedParamsTitle'
  | 'inspector.sharedParamsPathLabel'
  | 'inspector.sharedParamsPathPlaceholder'
  | 'inspector.sharedParamsHint'
  | 'inspector.sharedParamsDownload'
  | 'inspector.typeVariantsTitle'
  | 'inspector.typeVariantsHint'
  | 'inspector.typeVariantsEmpty'
  | 'inspector.typeVariantsNamePlaceholder'
  | 'inspector.typeVariantsAdd'
  | 'inspector.typeVariantsApply'
  | 'inspector.typeVariantsDelete'
  | 'inspector.typeVariantsDuplicateError'
  | 'inspector.typeVariantsInvalidChars'
  | 'inspector.mepConnectorsTitle'
  | 'inspector.mepConnectorsScope'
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
  | 'export.typeVariantsCount'
  | 'export.mepConnectorsCount'
  | 'export.sharedParamsActive'
  | 'export.formatSharedParams'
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
  | 'export.sectionRevit'
  | 'export.sectionDocs'
  | 'export.sectionInterop'
  | 'export.otherFormatsTitle'
  | 'export.otherFormatsHint'
  | 'export.formatGlb'
  | 'export.formatUsdz'
  | 'export.formatIfc'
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
  | 'viewport.viewsTitle'
  | 'viewport.renderModeLabel'
  | 'viewport.renderMode.cad'
  | 'viewport.renderMode.presentation'
  | 'viewport.boundsTitle'
  | 'viewport.toggleBounds'
  | 'viewport.lodLabel'
  | 'viewport.lod.all'
  | 'viewport.lod.plan'
  | 'viewport.lod.coarse'
  | 'viewport.scaleWall'
  | 'viewport.scaleHuman'
  | 'viewport.toggleMep'
  | 'viewport.mep.cold_water'
  | 'viewport.mep.hot_water'
  | 'viewport.mep.sanitary'
  | 'viewport.mep.electrical'
  | 'viewport.mep.data'
  | 'viewport.pieceHudTitle'
  | 'viewport.pieceMaterial'
  | 'viewport.pieceSizeMm'
  | 'viewport.pieceClose'
  | 'viewport.bayHudTitle'
  | 'viewport.bayClearSize'
  | 'viewport.bayContents'
  | 'viewport.hudAction.focusConfig'
  | 'viewport.hudAction.changeFinish'
  | 'viewport.hudAction.deletePart'
  | 'viewport.hudAction.clearBay'
  | 'viewport.hudAction.mergeBay'
  | 'viewport.hudAction.finishPaletteHint'
  | 'viewport.hudAction.openMaterials'
  | 'viewport.shortcutsHint'
  | 'viewport.brepErrorBadge'
  | 'topbar.customBuilder'
  | 'topbar.customBuilderTooltip'
  | 'catalog.customBadge'
  | 'catalog.filterCustom'
  | 'catalog.openBuilder'
  | 'catalog.editCustom'
  | 'catalog.createCustomTitle'
  | 'catalog.createCustomSubtitle'
  | 'catalog.createCustomRoomSubtitle'
  | 'catalog.createCustomBadge'
  | 'catalog.editDesign'
  | 'catalog.duplicateCustom'
  | 'catalog.deleteCustom'
  | 'catalog.duplicatedBanner'
  | 'builder.title'
  | 'builder.subtitle'
  | 'builder.close'
  | 'builder.selectTemplate'
  | 'builder.newBlank'
  | 'builder.duplicateFromExample'
  | 'builder.duplicateCurrent'
  | 'builder.deleteTemplate'
  | 'builder.importJson'
  | 'builder.exportJson'
  | 'builder.saveApply'
  | 'builder.saveAndPlaceInRoom'
  | 'builder.savedBanner'
  | 'builder.savedPlacedInRoomBanner'
  | 'builder.roomReturnHint'
  | 'builder.deletedBanner'
  | 'builder.importedBanner'
  | 'builder.importedRenamedBanner'
  | 'builder.importReadError'
  | 'builder.exportInvalidHint'
  | 'builder.statusValid'
  | 'builder.statusErrors'
  | 'builder.click3dHint'
  | 'builder.tab.parts'
  | 'builder.tab.params'
  | 'builder.tab.materials'
  | 'builder.tab.meta'
  | 'builder.parts.title'
  | 'builder.parts.addPart'
  | 'builder.parts.addRepeat'
  | 'builder.parts.empty'
  | 'builder.parts.selectHint'
  | 'builder.parts.kind'
  | 'builder.parts.id'
  | 'builder.parts.material'
  | 'builder.parts.role'
  | 'builder.parts.subcategory'
  | 'builder.parts.visibilityParam'
  | 'builder.parts.none'
  | 'builder.parts.when'
  | 'builder.parts.transformTitle'
  | 'builder.parts.enableRotation'
  | 'builder.parts.voidTitle'
  | 'builder.parts.isVoid'
  | 'builder.parts.cutTargets'
  | 'builder.parts.shorthandRepeat'
  | 'builder.parts.repeatConfig'
  | 'builder.parts.repeatVarName'
  | 'builder.parts.repeatIndexVar'
  | 'builder.parts.repeatCount'
  | 'builder.parts.repeatStart'
  | 'builder.parts.repeatStep'
  | 'builder.parts.repeatVars'
  | 'builder.parts.repeatChildren'
  | 'builder.parts.addChildPart'
  | 'builder.parts.vertices'
  | 'builder.parts.addVertex'
  | 'builder.parts.profileRz'
  | 'builder.parts.addPoint'
  | 'builder.parts.sweepPath'
  | 'builder.parts.addLineSeg'
  | 'builder.parts.addArcSeg'
  | 'builder.parts.holes'
  | 'builder.parts.addHole'
  | 'builder.params.title'
  | 'builder.params.addNumber'
  | 'builder.params.addBoolean'
  | 'builder.params.addEnum'
  | 'builder.params.clampsTitle'
  | 'builder.params.addClamp'
  | 'builder.params.varsTitle'
  | 'builder.params.addVar'
  | 'builder.materials.title'
  | 'builder.materials.add'
  | 'builder.symbolic.title'
  | 'builder.symbolic.addLine'
  | 'builder.symbolic.addArc'
  | 'builder.symbolic.addRepeat'
  | 'builder.meta.title'
  | 'builder.meta.rawJsonTitle'
  | 'builder.meta.applyJson'
  | 'builder.formula.availableVars'
  | 'builder.formula.invalid'
  | 'builder.emptySavedHint'
  | 'builder.test.title'
  | 'builder.test.reset'
  | 'builder.test.hint'
  | 'builder.test.empty'
  | 'builder.draft.restored'
  | 'builder.draft.nativeChoice'
  | 'builder.draft.editSaved'
  | 'builder.draft.dismiss'
  | 'builder.params.name'
  | 'builder.params.isCount'
  | 'builder.params.advancedToggle'
  | 'builder.params.otherLang'
  | 'builder.params.varNamePlaceholder'
  | 'builder.params.renameError'
  | 'builder.materials.name'
  | 'builder.materials.fineTune'
  | 'builder.materials.otherLang'
  | 'builder.meta.name'
  | 'builder.meta.description'
  | 'builder.meta.advancedToggle'
  | 'builder.meta.otherLangName'
  | 'builder.meta.otherLangDesc'
  | 'builder.angles.degHint'
  | 'builder.angles.radHint'
  | 'builder.mode.label'
  | 'builder.mode.modular'
  | 'builder.mode.simple'
  | 'builder.mode.expert'
  | 'builder.modular.archetypesTitle'
  | 'builder.modular.archetype.base_cabinet'
  | 'builder.modular.archetype.wall_cabinet'
  | 'builder.modular.archetype.bookcase'
  | 'builder.modular.archetype.tall_cabinet'
  | 'builder.modular.archetype.credenza'
  | 'builder.modular.archetype.desk'
  | 'builder.modular.unlockFreeParts'
  | 'builder.modular.unlockHint'
  | 'builder.modular.shellTitle'
  | 'builder.modular.name'
  | 'builder.modular.environment'
  | 'builder.modular.width'
  | 'builder.modular.depth'
  | 'builder.modular.height'
  | 'builder.modular.thickness'
  | 'builder.modular.baseLabel'
  | 'builder.modular.base.floor'
  | 'builder.modular.base.plinth'
  | 'builder.modular.base.legs'
  | 'builder.modular.base.wall_hung'
  | 'builder.modular.baseHeight'
  | 'builder.modular.topLabel'
  | 'builder.modular.top.inset'
  | 'builder.modular.top.overlay'
  | 'builder.modular.top.open'
  | 'builder.modular.backLabel'
  | 'builder.modular.back.inset'
  | 'builder.modular.back.full'
  | 'builder.modular.back.none'
  | 'builder.modular.finishesTitle'
  | 'builder.modular.finishRole.carcass'
  | 'builder.modular.finishRole.front'
  | 'builder.modular.finishRole.countertop'
  | 'builder.modular.finishRole.hardware'
  | 'builder.modular.diagramTitle'
  | 'builder.modular.diagramAria'
  | 'builder.modular.diagramHint'
  | 'builder.modular.bayInspectorTitle'
  | 'builder.modular.bayClearSize'
  | 'builder.modular.splitTitle'
  | 'builder.modular.split2Cols'
  | 'builder.modular.split3Cols'
  | 'builder.modular.splitVertical'
  | 'builder.modular.mergeParent'
  | 'builder.modular.selectParent'
  | 'builder.modular.maxDepthHint'
  | 'builder.modular.sizingTitle'
  | 'builder.modular.sizingWidth'
  | 'builder.modular.sizingHeight'
  | 'builder.modular.sizingAuto'
  | 'builder.modular.sizingFixed'
  | 'builder.modular.interiorTitle'
  | 'builder.modular.shelves'
  | 'builder.modular.hangingRail'
  | 'builder.modular.frontTitle'
  | 'builder.modular.front.open'
  | 'builder.modular.front.door1'
  | 'builder.modular.front.door2'
  | 'builder.modular.front.drawers'
  | 'builder.modular.hingeLabel'
  | 'builder.modular.hingeLeft'
  | 'builder.modular.hingeRight'
  | 'builder.modular.doorStyleLabel'
  | 'builder.modular.doorStyleOverlay'
  | 'builder.modular.doorStyleInset'
  | 'builder.modular.drawerCountLabel'
  | 'builder.modular.hasHandles'
  | 'builder.modular.summary.openEmpty'
  | 'builder.modular.summary.openShelves'
  | 'builder.modular.summary.openRail'
  | 'builder.modular.summary.door1'
  | 'builder.modular.summary.door2'
  | 'builder.modular.summary.drawers'
  | 'builder.modular.splitContainerHint'
  | 'builder.tab.metaSimple'
  | 'builder.kind.box'
  | 'builder.kind.cylinder'
  | 'builder.kind.stadium'
  | 'builder.kind.arc_band'
  | 'builder.kind.polygon'
  | 'builder.kind.revolve'
  | 'builder.kind.sweep'
  | 'builder.kind.blend'
  | 'builder.kind.advancedGroup'
  | 'builder.role.panel'
  | 'builder.role.trim'
  | 'builder.role.hardware'
  | 'builder.role.fixture'
  | 'builder.simple.partName'
  | 'builder.simple.thicknessTitle'
  | 'builder.simple.linkThickness'
  | 'builder.simple.edgeBandingTitle'
  | 'builder.simple.edge.none'
  | 'builder.simple.edge.front_2mm'
  | 'builder.simple.edge.front_2mm_3_045mm'
  | 'builder.simple.edge.all_2mm'
  | 'builder.simple.placementTitle'
  | 'builder.simple.axisX'
  | 'builder.simple.axisY'
  | 'builder.simple.axisZ'
  | 'builder.simple.anchor.x.start'
  | 'builder.simple.anchor.x.center'
  | 'builder.simple.anchor.x.end'
  | 'builder.simple.anchor.x.stretch_inner'
  | 'builder.simple.anchor.x.stretch_full'
  | 'builder.simple.anchor.y.start'
  | 'builder.simple.anchor.y.center'
  | 'builder.simple.anchor.y.end'
  | 'builder.simple.anchor.y.stretch_inner'
  | 'builder.simple.anchor.y.stretch_full'
  | 'builder.simple.anchor.z.start'
  | 'builder.simple.anchor.z.center'
  | 'builder.simple.anchor.z.end'
  | 'builder.simple.anchor.z.stretch_inner'
  | 'builder.simple.anchor.z.stretch_full'
  | 'builder.simple.sizeLabel'
  | 'builder.simple.offsetLabel'
  | 'builder.simple.centerOffsetLabel'
  | 'builder.simple.clearanceLabel'
  | 'builder.simple.overhangLabel'
  | 'builder.simple.diameterLabel'
  | 'builder.simple.orientationLabel'
  | 'builder.simple.axisZVert'
  | 'builder.simple.axisXHoriz'
  | 'builder.simple.axisYHoriz'
  | 'builder.simple.lengthAxis'
  | 'builder.simple.centerPos'
  | 'builder.simple.repeatToggle'
  | 'builder.simple.repeatAxis'
  | 'builder.simple.repeatCount'
  | 'builder.simple.repeatCountFixed'
  | 'builder.simple.repeatCountParam'
  | 'builder.simple.repeatModeDistribute'
  | 'builder.simple.repeatModeFixedStep'
  | 'builder.simple.repeatSpanInner'
  | 'builder.simple.repeatSpanFull'
  | 'builder.simple.repeatStartMargin'
  | 'builder.simple.repeatEndMargin'
  | 'builder.simple.repeatStep'
  | 'builder.simple.repeatControlledHint'
  | 'builder.simple.advancedFormulaTitle'
  | 'builder.simple.advancedFormulaBody'
  | 'builder.simple.openExpertBtn'
  | 'builder.simple.convertAnchorBtn'
  | 'builder.simple.advancedRepeatTitle'
  | 'builder.simple.advancedRepeatBody'
  | 'builder.simple.advancedShapeTitle'
  | 'builder.simple.advancedShapeBody'
  | 'builder.simple.expertHintParams'
  | 'topbar.mode.furniture'
  | 'topbar.mode.room'
  | 'topbar.modeLabel'
  | 'room.title'
  | 'room.tab.furniture'
  | 'room.tab.envelope'
  | 'room.tab.alerts'
  | 'room.statusValid'
  | 'room.statusCollisions'
  | 'room.statusCirculations'
  | 'room.addFurniture'
  | 'room.furnitureListTitle'
  | 'room.furnitureEmpty'
  | 'room.selectedTitle'
  | 'room.selectHint'
  | 'room.instanceName'
  | 'room.posX'
  | 'room.posY'
  | 'room.posZ'
  | 'room.rotation'
  | 'room.rotateLeft'
  | 'room.rotateRight'
  | 'room.snapTitle'
  | 'room.snapEnabled'
  | 'room.snapWallN'
  | 'room.snapWallS'
  | 'room.snapWallE'
  | 'room.snapWallW'
  | 'room.centerItem'
  | 'room.duplicate'
  | 'room.delete'
  | 'room.quickParamsTitle'
  | 'room.quickMaterialsTitle'
  | 'room.editInSingleMode'
  | 'room.envelopeTitle'
  | 'room.roomName'
  | 'room.width'
  | 'room.depth'
  | 'room.ceilingHeight'
  | 'room.wallThickness'
  | 'room.minCirculation'
  | 'room.wallsTitle'
  | 'room.wall.north'
  | 'room.wall.south'
  | 'room.wall.east'
  | 'room.wall.west'
  | 'room.openingsTitle'
  | 'room.addDoor'
  | 'room.addWindow'
  | 'room.openingsEmpty'
  | 'room.opening.door'
  | 'room.opening.window'
  | 'room.opening.wall'
  | 'room.opening.offset'
  | 'room.opening.width'
  | 'room.opening.height'
  | 'room.opening.sill'
  | 'room.opening.swingDir'
  | 'room.opening.inward'
  | 'room.opening.outward'
  | 'room.opening.hinge'
  | 'room.opening.hingeLeft'
  | 'room.opening.hingeRight'
  | 'room.opening.angle'
  | 'room.presetsTitle'
  | 'room.preset.office'
  | 'room.preset.kitchen'
  | 'room.preset.bath'
  | 'room.preset.bedroom'
  | 'room.preset.reception'
  | 'room.preset.empty'
  | 'room.autoLayoutBtn'
  | 'room.autoLayoutTitle'
  | 'room.autoLayoutImproved'
  | 'room.autoLayoutClean'
  | 'room.autoLayoutNoChange'
  | 'room.autoLayoutUndoBtn'
  | 'topbar.undo'
  | 'topbar.redo'
  | 'topbar.undoTitle'
  | 'topbar.redoTitle'
  | 'room.alertsTitle'
  | 'room.alertsAllClear'
  | 'room.alertsCollisionsTitle'
  | 'room.alertsCirculationsTitle'
  | 'room.alert.furnFurn'
  | 'room.alert.furnWall'
  | 'room.alert.furnCeiling'
  | 'room.alert.doorSwing'
  | 'room.alert.circFurn'
  | 'room.alert.circWall'
  | 'room.alert.circDoor'
  | 'room.metricsArea'
  | 'room.metricsOccupied'
  | 'room.metricsFree'
  | 'room.hud.wallsLabel'
  | 'room.hud.wallsTranslucent'
  | 'room.hud.wallsCutaway'
  | 'room.hud.wallsSolid'
  | 'room.hud.dimensions'
  | 'room.hud.clickSelectHint'
  | 'room.hud.draggingHint'
  | 'room.catalogPickerTitle'
  | 'room.catalogPickerSelect'
  | 'topbar.exportRoom'
  | 'room.exportBtn'
  | 'room.export.title'
  | 'room.export.subtitle'
  | 'room.export.close'
  | 'room.export.tabBundle'
  | 'room.export.tabProduction'
  | 'room.export.zipTitle'
  | 'room.export.zipDesc'
  | 'room.export.zipButton'
  | 'room.export.generating'
  | 'room.export.zipSuccess'
  | 'room.export.error'
  | 'room.export.validationWarning'
  | 'room.export.individualTitle'
  | 'room.export.dlSvg'
  | 'room.export.dlSvgSub'
  | 'room.export.dlDxf'
  | 'room.export.dlDxfSub'
  | 'room.export.dlGlb'
  | 'room.export.dlGlbSub'
  | 'room.export.dlIfc'
  | 'room.export.dlIfcSub'
  | 'room.export.dlRevitMaster'
  | 'room.export.dlRevitMasterSub'
  | 'room.export.dlBomCsv'
  | 'room.export.dlBomCsvSub'
  | 'room.export.dlNestingCsv'
  | 'room.export.dlNestingCsvSub'
  | 'room.export.dlNestingSvg'
  | 'room.export.dlNestingSvgSub'
  | 'room.export.manifestTitle'
  | 'room.export.colCode'
  | 'room.export.colName'
  | 'room.export.colCoords'
  | 'room.export.colScript'
  | 'room.export.floorplanPreviewToggle'
  | 'room.export.emptyRoom'
  | 'room.export.kpiPieces'
  | 'room.export.kpiSheets'
  | 'room.export.kpiYield'
  | 'room.export.kpiEdgeBand'
  | 'room.export.kpiBudget'
  | 'room.export.perFurnitureTitle'
  | 'room.export.boardGroupsTitle'
  | 'room.export.noPanels'
  | 'room.export.hardwareTitle'
  | 'room.export.noHardware'
  | 'room.export.costTitle'
  | 'room.export.costBoards'
  | 'room.export.costEdgeBand'
  | 'room.export.costHardware'
  | 'room.export.costOverhead'
  | 'room.export.costGrandTotal';

const DICTIONARY: Record<Language, Record<UiMessageKey, string>> = {
  es: {
    'app.title': 'KubicBIM',
    'topbar.template': 'Plantilla',
    'topbar.openCatalog': 'Abrir catálogo visual de plantillas',
    'catalog.title': 'Catálogo Visual de Plantillas Paramétricas',
    'catalog.subtitle':
      'Explora familias por ambiente, filtra en vivo y selecciona en un clic con vista previa vectorial automática.',
    'catalog.close': 'Cerrar catálogo',
    'catalog.searchLabel': 'Buscar plantilla',
    'catalog.searchPlaceholder': 'Buscar por nombre, ambiente, categoría o uso (ej. cocina, lavamanos, mesa)...',
    'catalog.clearSearch': 'Limpiar búsqueda',
    'catalog.filterAll': 'Todos',
    'catalog.resultsCount': '{shown} de {total} plantillas',
    'catalog.emptyTitle': 'Sin plantillas coincidentes',
    'catalog.emptyHint': 'Prueba otro término de búsqueda o restablece el filtro de ambiente.',
    'catalog.resetFilters': 'Mostrar todas',
    'catalog.activeBadge': 'Activa',
    'catalog.selectBtn': 'Usar plantilla',
    'catalog.solidsBadge': '{count} sólidos',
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
    'topbar.export': 'Exportar',
    'topbar.actionsMenu': 'Archivo',
    'topbar.toggleInspector': 'Mostrar u ocultar panel lateral',
    'topbar.bridgeStatus': 'Puente Revit',
    'topbar.sendToRevit': 'Enviar a Revit',
    'topbar.settings': 'Ajustes y archivo',
    'topbar.settingsLanguage': 'Idioma',
    'topbar.settingsUnits': 'Unidades',
    'topbar.settingsWorkspace': 'Espacio de trabajo',
    'topbar.cuttingCosts': 'Corte y Costos',
    'topbar.copyLink': 'Copiar enlace',
    'topbar.linkCopied': 'Enlace copiado',
    'topbar.linkCopyFailed': 'Error al copiar',
    'share.loadedNotice': 'Configuración cargada desde enlace compartido.',
    'share.loadedClampedNotice':
      'Configuración cargada desde enlace compartido ({count} parámetro(s) ajustado(s) al rango permitido).',
    'share.invalidLink':
      'El enlace compartido es inválido o está corrupto. Se mantuvo tu configuración local.',
    'share.unknownTemplate':
      'El enlace compartido apunta a una plantilla desconocida. Se mantuvo tu configuración local.',
    'share.tooLarge':
      'El enlace compartido excede el tamaño máximo permitido. Se mantuvo tu configuración local.',
    'share.copiedBanner': 'Enlace compartible copiado al portapapeles.',
    'share.copyFailedBanner': 'No se pudo copiar el enlace al portapapeles.',
    'pdf.title': 'Ficha Técnica / Dossier PDF Multipágina',
    'pdf.subtitle':
      'Captura 3D limpia, planta y alzados acotados, identidad BIM, acabados con muestra de color, despiece y costos.',
    'pdf.downloadBtn': 'Descargar Ficha PDF',
    'pdf.generating': 'Generando PDF...',
    'pdf.settingsToggle': 'Membrete / Cajetín',
    'pdf.studioLabel': 'Estudio / Empresa',
    'pdf.studioPlaceholder': 'Ej. MuebleGen Studio',
    'pdf.projectLabel': 'Proyecto / Obra',
    'pdf.projectPlaceholder': 'Ej. Residencia Norte',
    'pdf.codeLabel': 'Código de mueble',
    'pdf.codePlaceholder': 'Auto (SKU o código plantilla)',
    'pdf.dateLabel': 'Fecha',
    'pdf.notesLabel': 'Notas técnicas (opcional)',
    'pdf.notesPlaceholder': 'Observaciones de instalación, herrajes o acabados...',
    'pdf.includeNestingLabel': 'Incluir resumen de planchas, tapacantos y costos',
    'pdf.resetTitleBlock': 'Restablecer membrete',
    'pdf.generatedSuccess': 'Ficha Técnica PDF generada ({pages} páginas).',
    'pdf.generatedError': 'No se pudo generar la Ficha Técnica PDF.',
    'cutting.title': 'Corte y Costos — Nesting 2D, Tapacantos y Presupuestador',
    'cutting.subtitle':
      'Optimización determinista de planchas comerciales por material/espesor, metros de tapacanto, herrajes y cotización offline.',
    'cutting.close': 'Cerrar',
    'cutting.tab.layout': 'Plano de Corte 2D',
    'cutting.tab.materials': 'Tapacantos y Herrajes',
    'cutting.tab.budget': 'Presupuestador',
    'cutting.kpi.sheets': 'Planchas',
    'cutting.kpi.pieces': 'Piezas panel',
    'cutting.kpi.yield': 'Aprovechamiento',
    'cutting.kpi.waste': 'Desperdicio',
    'cutting.kpi.edgeBand': 'Tapacanto total',
    'cutting.kpi.totalCost': 'Presupuesto est.',
    'cutting.exportCsv': 'Exportar .CSV',
    'cutting.exportSvgAll': 'Plano .SVG (todas)',
    'cutting.exportSvgSheet': 'Plancha .SVG',
    'cutting.resetDefaults': 'Restablecer defaults',
    'cutting.sheetFormat': 'Plancha comercial',
    'cutting.editCatalog': 'Catálogo de planchas',
    'cutting.addCustomSheet': 'Agregar formato personalizado',
    'cutting.customSheetName': 'Nombre',
    'cutting.customSheetLength': 'Largo X (mm)',
    'cutting.customSheetWidth': 'Ancho Y (mm)',
    'cutting.addSheetBtn': 'Agregar',
    'cutting.removeSheetBtn': 'Quitar',
    'cutting.kerfLabel': 'Disco / Kerf (mm)',
    'cutting.trimLabel': 'Refilado / Trim (mm)',
    'cutting.algorithmLabel': 'Algoritmo',
    'cutting.algorithm.maxrects': 'MaxRects (BSSF)',
    'cutting.algorithm.guillotine': 'Guillotina (Sierra)',
    'cutting.groupsTitle': 'Grupos por material y espesor',
    'cutting.noPanels': 'El mueble actual no contiene piezas activas con rol panel.',
    'cutting.grainLocked': 'Veta bloqueada',
    'cutting.grainFree': 'Rotación libre',
    'cutting.sheetCounter': 'Plancha {current} de {total}',
    'cutting.prevSheet': 'Plancha anterior',
    'cutting.nextSheet': 'Plancha siguiente',
    'cutting.unplacedWarning':
      '{count} pieza(s) exceden el área útil de la plancha seleccionada ({usable}). Cambia a una plancha más grande o reduce el refilado.',
    'cutting.pieceInspectorEmpty':
      'Haz clic en una pieza del plano SVG para inspeccionar sus coordenadas exactas y cantos.',
    'cutting.pieceCoords': 'Coordenadas (X, Y)',
    'cutting.pieceDims': 'Corte (L × A)',
    'cutting.pieceRotation': 'Orientación',
    'cutting.rotatedYes': 'Rotada 90°',
    'cutting.rotatedNo': 'Normal 0°',
    'cutting.pieceEdges': 'Tapacantos (L1/L2/A1/A2)',
    'cutting.edgeLegend':
      'Naranja sólido = 2 mm ABS · Azul punteado = 0.45 mm PVC · Marco azul = área útil tras refilado',
    'cutting.edgeBandingTitle': 'Cálculo de Tapacantos (Edge Banding)',
    'cutting.edgeWastePct': 'Merma (%)',
    'cutting.edgeThin045': 'Canto fino 0.45 mm',
    'cutting.edgeThick20': 'Canto grueso 2 mm',
    'cutting.edgeNet': 'Neto (m)',
    'cutting.edgeGross': 'Con merma (m)',
    'cutting.edgeNone': 'Sin tapacantos calculados para las piezas activas.',
    'cutting.hardwareTitle': 'Conteo automático de Herrajes',
    'cutting.hardwareEmpty': 'No se detectaron herrajes activos en la configuración actual.',
    'cutting.hardwareDoorsDrawers': 'Puertas activas: {doors} · Cajones activos: {drawers}',
    'cutting.budgetTitle': 'Presupuestador rápido (guardado en localStorage)',
    'cutting.currencyLabel': 'Moneda',
    'cutting.overheadPctLabel': 'Mano de obra / margen (%)',
    'cutting.defaultSheetPrice': 'Precio base plancha',
    'cutting.unitPricesTitle': 'Precios unitarios editables',
    'cutting.pricePerSheet': 'Precio / plancha',
    'cutting.pricePerMeter': 'Precio / metro lineal',
    'cutting.pricePerUnit': 'Precio unitario',
    'cutting.boardsSubtotal': 'Subtotal tableros',
    'cutting.edgeSubtotal': 'Subtotal tapacantos',
    'cutting.hardwareSubtotal': 'Subtotal herrajes',
    'cutting.overheadAmount': 'Mano de obra / margen',
    'cutting.grandTotal': 'Total estimado',
    'cutting.applyToBimCost': 'Copiar a Costo BIM (Revit)',
    'cutting.appliedToBimCost': 'Aplicado a Costo BIM',
    'cutting.colMaterial': 'Material',
    'cutting.colItem': 'Concepto',
    'cutting.colQty': 'Cant.',
    'cutting.colUnit': 'Und.',
    'cutting.colUnitPrice': 'Precio unit.',
    'cutting.colSubtotal': 'Subtotal',
    'cutting.colBasis': 'Base de cálculo',
    'bridge.title': 'Puente Directo Revit (1 clic)',
    'bridge.subtitle':
      'Envía el mueble directamente a Revit abierto en tu PC sin descargar archivos intermedios.',
    'bridge.status.offline': 'Apagado (solo web)',
    'bridge.status.checking': 'Verificando...',
    'bridge.status.unauthorized': 'Token requerido',
    'bridge.status.connected': 'Conectado',
    'bridge.status.error': 'Error de puente',
    'bridge.sendBtn': 'Enviar a Revit',
    'bridge.sending': 'Enviando...',
    'bridge.checkBtn': 'Conectar',
    'bridge.settingsToggle': 'Configurar puerto y token',
    'bridge.portLabel': 'Puerto local (127.0.0.1)',
    'bridge.tokenLabel': 'Token de sesión (pyRevit)',
    'bridge.tokenPlaceholder': 'Pega el token mostrado por MuebleGen Live Bridge',
    'bridge.autoConnectLabel': 'Comprobar conexión al abrir Exportar',
    'bridge.actionLabel': 'Destino en Revit',
    'bridge.action.generate_active_rfa': 'Generar en familia .rfa activa',
    'bridge.action.create_and_load_rvt': 'Crear desde .rft y cargar en .rvt',
    'bridge.rftPathLabel': 'Plantilla .rft opcional (sobrescribe la del puente)',
    'bridge.rftPathPlaceholder': 'C:\\ProgramData\\Autodesk\\RVT 2027\\Family Templates\\Metric Furniture.rft',
    'bridge.saveDirLabel': 'Carpeta destino .rfa opcional',
    'bridge.saveDirPlaceholder': 'C:\\BIM\\Familias_MuebleGen',
    'bridge.overwriteExistingLabel': 'Sobrescribir familia y parámetros existentes al cargar en .rvt',
    'bridge.replaceFormsLabel': 'Reemplazar sólidos existentes en el .rfa activo',
    'bridge.docType.family': 'Familia .rfa',
    'bridge.docType.project': 'Proyecto .rvt',
    'bridge.docType.none': 'Sin documento',
    'bridge.offlineHint':
      'Puente local apagado. Puedes seguir descargando el script .py tradicional o iniciar "MuebleGen Live Bridge" en pyRevit.',
    'bridge.unauthorizedHint':
      'Puente detectado en 127.0.0.1. Pega el token de sesión de pyRevit y pulsa Conectar.',
    'bridge.error.unreachable':
      'No se detectó el puente local en 127.0.0.1. Inicia "MuebleGen Live Bridge" en Revit o usa Descargar .py.',
    'bridge.error.unauthorized': 'Token de sesión inválido o expirado. Copia el token actual desde pyRevit.',
    'bridge.error.invalidToken': 'Ingresa un token de sesión válido (8–128 caracteres) antes de enviar.',
    'bridge.error.originForbidden':
      'Origen web rechazado por CORS. Añade este origen a allowedOrigins en revit_bridge_config.json.',
    'bridge.error.generic': 'No se pudo completar el envío al puente de Revit.',
    'bridge.sentSummary':
      '{solids} sólidos · {materialParams} materiales · {referencePlanes} planos ref.',
    'bridge.securityNote':
      'Seguridad: solo loopback 127.0.0.1, vinculación aprobada en Revit y esquema JSON ModelIR estricto.',
    'bridge.pairBtn': 'Vincular con Revit',
    'bridge.pairing': 'Esperando confirmación en Revit...',
    'bridge.pairCodeHint': 'Acepta el aviso en Revit verificando el código {code}.',
    'bridge.setupTitle': '¿Primera vez usando envío en 1 clic?',
    'bridge.setupStep1': '1. Descarga el conector de Revit y ejecuta Instalar_KubicBIM_Bridge.bat (1 sola vez).',
    'bridge.setupStep2': '2. Abre Revit y pulsa MuebleGen → Live Bridge, luego haz clic en Conectar.',
    'bridge.downloadConnectorBtn': 'Descargar conector Revit (.zip)',
    'bridge.autoTargetFamily': 'Destino automático: Familia .rfa abierta',
    'bridge.autoTargetProject': 'Destino automático: Crear y cargar en proyecto .rvt',
    'bridge.autoTargetNone': 'Abre una familia (.rfa) o un proyecto (.rvt) en Revit para enviar.',
    'bridge.rftAutoDetected': 'Plantilla .rft auto-detectada',
    'bridge.error.pairDenied': 'Vinculación cancelada en Revit. Pulsa "Vincular con Revit" para reintentar.',
    'bridge.error.pairBusy': 'Ya hay un aviso de vinculación abierto en Revit. Acéptalo o ciérralo primero.',
    'presets.invalidJson': 'El archivo seleccionado no contiene JSON válido.',
    'presets.invalidSchema': 'El archivo JSON no corresponde a un preset válido (schemaVersion: 1).',
    'presets.readError': 'No se pudo leer el archivo seleccionado.',
    'presets.importedNotice': 'Preset cargado correctamente.',
    'presets.clampedNotice': 'Preset cargado con {count} parámetro(s) ajustado(s) al rango permitido.',
    'tabs.parameters': 'Parámetros',
    'tabs.materials': 'Materiales',
    'tabs.revit': 'Revit / BIM',
    'inspector.manualHintTitle': 'Medidas estándar y edición manual',
    'inspector.manualHintBody':
      'Las barras deslizan entre medidas estándar recomendadas. Si deseas otra medida, escribe el número directamente; solo se limitará si rompe una holgura física o lógica.',
    'inspector.manualHintToggle': 'Ayuda sobre medidas estándar y edición manual',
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
    'inspector.categoryLabel': 'Categoría BIM / Revit',
    'inspector.originModeTitle': 'Punto de inserción (Origen 0,0,0)',
    'inspector.originModeHint':
      'Desplaza el mueble respecto a la tríada (0,0,0) en visor 3D, Revit, DXF y SVG.',
    'inspector.originMode.corner': 'Esquina',
    'inspector.originMode.back-center': 'Centro posterior',
    'inspector.originMode.center': 'Centro',
    'inspector.materialParamsTitle': 'Parámetros de material editables (Tipo)',
    'inspector.materialParamsScope': 'Editables por tipo en propiedades de Material de Revit',
    'inspector.identityTitle': 'Identidad de Tipo BIM',
    'inspector.identityReset': 'Restablecer auto',
    'inspector.identityCustomBadge': 'Editado',
    'inspector.typeNameLabel': 'Nombre de Tipo',
    'inspector.typeNameInvalidChars':
      'Evita caracteres reservados de Revit (\\ : { } [ ] | ; < > ? ` ~) en el Nombre de Tipo.',
    'inspector.descriptionLabel': 'Descripción',
    'inspector.typeCommentsLabel': 'Comentarios de Tipo',
    'inspector.manufacturerLabel': 'Fabricante',
    'inspector.modelCodeLabel': 'Modelo / SKU',
    'inspector.keynoteLabel': 'Nota clave',
    'inspector.classificationCodeLabel': 'Clasificación OmniClass / Uniclass',
    'inspector.unitCostLabel': 'Costo unitario',
    'inspector.urlLabel': 'URL ficha técnica',
    'inspector.sharedParamsTitle': 'Parámetros compartidos (Tablas / Schedules)',
    'inspector.sharedParamsPathLabel': 'Ruta opcional del archivo .txt en tu PC',
    'inspector.sharedParamsPathPlaceholder': 'C:\\BIM\\MuebleGen_SharedParameters.txt',
    'inspector.sharedParamsHint':
      'Si indicas la ruta local, Revit enlaza las cotas Info_* y la clasificación como parámetros compartidos para tablas.',
    'inspector.sharedParamsDownload': 'Descargar MuebleGen_SharedParameters.txt',
    'inspector.typeVariantsTitle': 'Variantes Multi-Tipo (.rfa)',
    'inspector.typeVariantsHint':
      'Captura combinaciones de opciones Sí/No, acabados e identidad para generar múltiples tipos de familia en una sola ejecución.',
    'inspector.typeVariantsEmpty': 'Sin variantes guardadas (se generará solo el tipo principal).',
    'inspector.typeVariantsNamePlaceholder': 'Ej. Nogal Oscuro / Con Puertas',
    'inspector.typeVariantsAdd': 'Capturar tipo',
    'inspector.typeVariantsApply': 'Aplicar',
    'inspector.typeVariantsDelete': 'Quitar',
    'inspector.typeVariantsDuplicateError': 'Ya existe un tipo con ese nombre.',
    'inspector.typeVariantsInvalidChars': 'Nombre inválido: evita caracteres reservados de Revit.',
    'inspector.mepConnectorsTitle': 'Conectores MEP activos',
    'inspector.mepConnectorsScope': 'Conectores de tubería, electricidad y datos en Revit 2024–2027',
    'inspector.revitNotice':
      'Ajusta medidas y acabados aquí; Revit 2024–2027 recibe la familia lista con materiales editables, planos de alineación, cotas informativas y opciones Sí/No.',
    'inspector.infoParamsTitle': 'Parámetros informativos (solo lectura en Tipo)',
    'inspector.yesNoParamsTitle': 'Opciones Sí/No dinámicas (Ejemplar)',
    'inspector.derivedParamsTitle': 'Fórmulas derivadas (not)',
    'inspector.noParams': 'Sin parámetros en este grupo.',
    'inspector.lockedFormula': 'Fórmula constante bloqueada',
    'inspector.instanceScope': 'Control de visibilidad por ejemplar en Revit',
    'export.title': 'Exportar proyecto (BIM, CAD, 3D y PDF)',
    'export.subtitle':
      'Descarga tu diseño listo para Autodesk Revit, OpenBIM (IFC4), AutoCAD, visores 3D o entrega a cliente en PDF.',
    'export.copy': 'Copiar script',
    'export.copied': 'Copiado',
    'export.copyFailed': 'Error al copiar; selecciona el texto manualmente',
    'export.download': 'Descargar .py',
    'export.close': 'Cerrar',
    'export.guideToggle': 'Guía detallada de plantillas .rft y ejecución en pyRevit',
    'export.summaryTitle': 'Resumen de familia lista para Revit 2024–2027',
    'export.familyType': 'Tipo',
    'export.originMode': 'Origen',
    'export.typeVariantsCount': 'Tipos (.rfa)',
    'export.mepConnectorsCount': 'MEP',
    'export.sharedParamsActive': 'Shared Params (.txt)',
    'export.formatSharedParams': 'Shared Parameters BIM (GUIDs)',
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
    'export.sectionRevit': '1. Autodesk Revit 2024–2027',
    'export.sectionDocs': '2. Documentación, planos y despiece',
    'export.sectionInterop': '3. Interoperabilidad BIM y 3D',
    'export.otherFormatsTitle': 'Planos, CAD y despiece (sólidos visibles activos)',
    'export.otherFormatsHint':
      'Exporta el estado actual sin alterar el script principal de Revit 2024–2027.',
    'export.formatGlb': 'Malla PBR 3D (Blender / Rhino)',
    'export.formatUsdz': 'AR 1:1 iOS / iPadOS (Quick Look)',
    'export.formatIfc': 'OpenBIM IFC4 (Archicad / BlenderBIM)',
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
    'viewport.viewsTitle': 'Vistas de cámara',
    'viewport.renderModeLabel': 'Modo',
    'viewport.renderMode.cad': 'CAD',
    'viewport.renderMode.presentation': 'Presentación',
    'viewport.boundsTitle': 'Cotas activas',
    'viewport.toggleBounds': 'Cotas',
    'viewport.lodLabel': 'LOD',
    'viewport.lod.all': 'Todos',
    'viewport.lod.plan': 'Planta',
    'viewport.lod.coarse': 'Coarse',
    'viewport.scaleWall': 'Muro',
    'viewport.scaleHuman': '1.75 m',
    'viewport.toggleMep': 'MEP',
    'viewport.mep.cold_water': 'Agua fría',
    'viewport.mep.hot_water': 'Agua caliente',
    'viewport.mep.sanitary': 'Desagüe',
    'viewport.mep.electrical': 'Eléctrico',
    'viewport.mep.data': 'Datos',
    'viewport.pieceHudTitle': 'Pieza seleccionada',
    'viewport.pieceMaterial': 'Material',
    'viewport.pieceSizeMm': 'Dimensiones',
    'viewport.pieceClose': 'Deseleccionar pieza',
    'viewport.bayHudTitle': 'Vano seleccionado',
    'viewport.bayClearSize': 'Vano libre',
    'viewport.bayContents': 'Contenido',
    'viewport.hudAction.focusConfig': 'Ir a su configuración',
    'viewport.hudAction.changeFinish': 'Cambiar acabado',
    'viewport.hudAction.deletePart': 'Eliminar pieza',
    'viewport.hudAction.clearBay': 'Vaciar contenido',
    'viewport.hudAction.mergeBay': 'Fusionar vano',
    'viewport.hudAction.finishPaletteHint': 'Acabado rápido (1 clic)',
    'viewport.hudAction.openMaterials': 'Ver acabados',
    'viewport.shortcutsHint': '1–5 Vistas · F Encuadrar',
    'viewport.brepErrorBadge': '{count} pieza(s) con error B-Rep',
    'topbar.customBuilder': 'Crear mueble',
    'topbar.customBuilderTooltip': 'Crear o editar un mueble a medida',
    'catalog.customBadge': 'Propia',
    'catalog.filterCustom': 'Propias',
    'catalog.openBuilder': 'Crear mueble a medida',
    'catalog.editCustom': 'Editar diseño',
    'catalog.createCustomTitle': '+ Crear mueble a medida',
    'catalog.createCustomSubtitle':
      'Diseña por vanos o piezas sin escribir fórmulas. Listo para Revit, IFC, PDF y corte 2D.',
    'catalog.createCustomRoomSubtitle':
      'Diseña un mueble a medida y colócalo automáticamente en esta sala.',
    'catalog.createCustomBadge': 'Sin código',
    'catalog.editDesign': 'Editar diseño',
    'catalog.duplicateCustom': 'Duplicar',
    'catalog.deleteCustom': 'Eliminar',
    'catalog.duplicatedBanner': 'Mueble propio "{name}" duplicado en el catálogo.',
    'builder.title': 'Editor de Plantillas Propias',
    'builder.subtitle': 'Crea, duplica y edita familias paramétricas declarativas con vista 3D en vivo.',
    'builder.close': 'Cerrar editor',
    'builder.selectTemplate': 'Plantilla activa en editor',
    'builder.newBlank': 'Nueva desde cero',
    'builder.duplicateFromExample': 'Duplicar ejemplo',
    'builder.duplicateCurrent': 'Duplicar actual',
    'builder.deleteTemplate': 'Eliminar',
    'builder.importJson': 'Importar .json',
    'builder.exportJson': 'Exportar .json',
    'builder.saveApply': 'Guardar y usar',
    'builder.saveAndPlaceInRoom': 'Guardar y colocar en sala',
    'builder.savedBanner': 'Plantilla propia "{name}" guardada y activada.',
    'builder.savedPlacedInRoomBanner': 'Mueble "{name}" guardado y colocado en la sala.',
    'builder.roomReturnHint': 'Diseñando mueble para la sala activa. Al guardar se colocará automáticamente en el Ambiente.',
    'builder.deletedBanner': 'Plantilla propia eliminada.',
    'builder.importedBanner': 'Plantilla propia "{name}" importada correctamente.',
    'builder.importedRenamedBanner': 'Plantilla importada como "{name}" (ID renombrado para evitar colisión).',
    'builder.importReadError': 'No se pudo leer el archivo JSON de plantilla.',
    'builder.exportInvalidHint': 'Corrige los errores antes de exportar o guardar.',
    'builder.statusValid': 'Plantilla válida · {count} sólido(s)',
    'builder.statusErrors': '{count} error(es) detectado(s)',
    'builder.click3dHint': 'Haz clic en cualquier pieza del visor 3D para editarla aquí.',
    'builder.tab.parts': 'Piezas',
    'builder.tab.params': 'Parámetros',
    'builder.tab.materials': 'Materiales / 2D',
    'builder.tab.meta': 'General / JSON',
    'builder.parts.title': 'Árbol de piezas geométricas',
    'builder.parts.addPart': 'Añadir pieza',
    'builder.parts.addRepeat': '+ Repeat',
    'builder.parts.empty': 'Sin piezas todavía. Añade una primitiva o un bloque repeat.',
    'builder.parts.selectHint': 'Selecciona una pieza de la lista o haz clic en el visor 3D.',
    'builder.parts.kind': 'Tipo de geometría',
    'builder.parts.id': 'ID de pieza (admite ${var})',
    'builder.parts.material': 'Material',
    'builder.parts.role': 'Rol BOM',
    'builder.parts.subcategory': 'Subcategoría Revit',
    'builder.parts.visibilityParam': 'Visibilidad Yes/No',
    'builder.parts.none': 'Ninguna',
    'builder.parts.when': 'Condición estructural (when)',
    'builder.parts.transformTitle': 'Rotación 3D y Pivote',
    'builder.parts.enableRotation': 'Habilitar rotación 3D (°)',
    'builder.parts.voidTitle': 'Vacío / Corte Booleano (Void)',
    'builder.parts.isVoid': 'Marcar como volumen vacío (isVoid)',
    'builder.parts.cutTargets': 'IDs de sólidos a cortar (separados por coma)',
    'builder.parts.shorthandRepeat': 'Repetición directa (repeat) en esta pieza',
    'builder.parts.repeatConfig': 'Configuración del bloque repeat',
    'builder.parts.repeatVarName': 'Variable de iteración (varName)',
    'builder.parts.repeatIndexVar': 'Índice 0..N-1 opcional (indexVarName)',
    'builder.parts.repeatCount': 'Cantidad (countExpr)',
    'builder.parts.repeatStart': 'Inicio (startExpr)',
    'builder.parts.repeatStep': 'Paso (stepExpr)',
    'builder.parts.repeatVars': 'Variables locales del repeat',
    'builder.parts.repeatChildren': 'Piezas hijas del repeat',
    'builder.parts.addChildPart': '+ Pieza hija',
    'builder.parts.vertices': 'Vértices 2D [x, y]',
    'builder.parts.addVertex': '+ Vértice',
    'builder.parts.profileRz': 'Perfil 2D [radio, z]',
    'builder.parts.addPoint': '+ Punto',
    'builder.parts.sweepPath': 'Trayectoria 3D (line / arc)',
    'builder.parts.addLineSeg': '+ Línea',
    'builder.parts.addArcSeg': '+ Arco',
    'builder.parts.holes': 'Huecos interiores (holes)',
    'builder.parts.addHole': '+ Hueco círculo',
    'builder.params.title': 'Parámetros editables',
    'builder.params.addNumber': '+ Número',
    'builder.params.addBoolean': '+ Booleano',
    'builder.params.addEnum': '+ Enum',
    'builder.params.clampsTitle': 'Reglas de clamping',
    'builder.params.addClamp': '+ Regla',
    'builder.params.varsTitle': 'Variables y fórmulas globales',
    'builder.params.addVar': '+ Variable',
    'builder.materials.title': 'Materiales de la plantilla',
    'builder.materials.add': '+ Material',
    'builder.symbolic.title': 'Líneas simbólicas 2D (Planta / DXF / SVG)',
    'builder.symbolic.addLine': '+ Línea 2D',
    'builder.symbolic.addArc': '+ Arco 2D',
    'builder.symbolic.addRepeat': '+ Repeat 2D',
    'builder.meta.title': 'Metadatos e identidad BIM',
    'builder.meta.rawJsonTitle': 'JSON CustomTemplateSpecV1 (edición directa)',
    'builder.meta.applyJson': 'Aplicar JSON',
    'builder.formula.availableVars': 'Variables disponibles',
    'builder.formula.invalid': 'Error de fórmula',
    'builder.emptySavedHint': 'Aún no tienes plantillas guardadas. Crea una desde cero o duplica un ejemplo.',
    'builder.test.title': 'Probar mueble (Vista previa)',
    'builder.test.reset': 'Restablecer defaults',
    'builder.test.hint': 'Ajusta medidas y opciones para probar el mueble en 3D sin guardar.',
    'builder.test.empty': 'Esta plantilla no tiene parámetros editables.',
    'builder.draft.restored': 'Borrador en curso conservado. Puedes continuar o elegir otra opción:',
    'builder.draft.nativeChoice': 'Estás viendo una plantilla de catálogo. Empieza un mueble nuevo o edita uno propio:',
    'builder.draft.editSaved': 'Editar guardado',
    'builder.draft.dismiss': 'Ocultar aviso',
    'builder.params.name': 'Nombre',
    'builder.params.isCount': 'Es cantidad entera (ej. Nº repisas)',
    'builder.params.advancedToggle': 'ID técnico, segundo idioma y Revit',
    'builder.params.otherLang': 'Nombre (EN)',
    'builder.params.varNamePlaceholder': 'nombre_var',
    'builder.params.renameError': 'Nombre inválido o duplicado',
    'builder.materials.name': 'Nombre del material',
    'builder.materials.fineTune': 'Ajuste fino e ID técnico',
    'builder.materials.otherLang': 'Nombre (EN)',
    'builder.meta.name': 'Nombre del mueble',
    'builder.meta.description': 'Descripción',
    'builder.meta.advancedToggle': 'ID técnico y segundo idioma (EN)',
    'builder.meta.otherLangName': 'Nombre (EN)',
    'builder.meta.otherLangDesc': 'Descripción (EN)',
    'builder.angles.degHint': 'Grados (°)',
    'builder.angles.radHint': 'Radianes (rad)',
    'builder.mode.label': 'Modo del constructor',
    'builder.mode.modular': 'Asistente Modular',
    'builder.mode.simple': 'Modo Simple',
    'builder.mode.expert': 'Modo Experto',
    'builder.modular.archetypesTitle': 'Inicio rápido (6 arquetipos)',
    'builder.modular.archetype.base_cabinet': 'Gabinete bajo',
    'builder.modular.archetype.wall_cabinet': 'Aéreo',
    'builder.modular.archetype.bookcase': 'Librero',
    'builder.modular.archetype.tall_cabinet': 'Clóset',
    'builder.modular.archetype.credenza': 'Credenza',
    'builder.modular.archetype.desk': 'Escritorio',
    'builder.modular.unlockFreeParts': 'Desbloquear como piezas libres',
    'builder.modular.unlockHint': 'Convierte este mueble a piezas libres (Simple / Experto) para añadir geometrías especiales.',
    'builder.modular.shellTitle': 'Medidas y construcción',
    'builder.modular.name': 'Nombre del mueble',
    'builder.modular.environment': 'Ambiente',
    'builder.modular.width': 'Ancho',
    'builder.modular.depth': 'Profundidad',
    'builder.modular.height': 'Alto',
    'builder.modular.thickness': 'Espesor de tablero',
    'builder.modular.baseLabel': 'Apoyo / Base',
    'builder.modular.base.floor': 'Al piso',
    'builder.modular.base.plinth': 'Zócalo',
    'builder.modular.base.legs': 'Patas',
    'builder.modular.base.wall_hung': 'Suspendido',
    'builder.modular.baseHeight': 'Alto de base',
    'builder.modular.topLabel': 'Cubierta superior',
    'builder.modular.top.inset': 'Entre costados',
    'builder.modular.top.overlay': 'Con vuelo',
    'builder.modular.top.open': 'Abierta',
    'builder.modular.backLabel': 'Panel trasero',
    'builder.modular.back.inset': 'Con fondo',
    'builder.modular.back.full': 'Fondo estructural',
    'builder.modular.back.none': 'Abierto',
    'builder.modular.finishesTitle': 'Acabados rápidos',
    'builder.modular.finishRole.carcass': 'Casco',
    'builder.modular.finishRole.front': 'Frentes',
    'builder.modular.finishRole.countertop': 'Cubierta',
    'builder.modular.finishRole.hardware': 'Herrajes',
    'builder.modular.diagramTitle': 'Alzado frontal interactivo (clic en un vano)',
    'builder.modular.diagramAria': 'Diagrama frontal interactivo de vanos del mueble',
    'builder.modular.diagramHint': 'Haz clic en un vano aquí o en el visor 3D para dividirlo o equiparlo.',
    'builder.modular.bayInspectorTitle': 'Vano seleccionado',
    'builder.modular.bayClearSize': 'Medida útil',
    'builder.modular.splitTitle': 'Dividir vano',
    'builder.modular.split2Cols': '2 columnas',
    'builder.modular.split3Cols': '3 columnas',
    'builder.modular.splitVertical': 'Arriba / abajo',
    'builder.modular.mergeParent': 'Fusionar / Subir al padre',
    'builder.modular.selectParent': 'Ir al vano padre',
    'builder.modular.maxDepthHint': 'Nivel máximo de subdivisión alcanzado.',
    'builder.modular.sizingTitle': 'Medida de este tramo',
    'builder.modular.sizingWidth': 'Ancho de esta columna',
    'builder.modular.sizingHeight': 'Alto de este nivel',
    'builder.modular.sizingAuto': 'Automático proporcional',
    'builder.modular.sizingFixed': 'Medida fija',
    'builder.modular.interiorTitle': 'Interior del vano',
    'builder.modular.shelves': 'Repisas interiores',
    'builder.modular.hangingRail': 'Barra colgador (clóset)',
    'builder.modular.frontTitle': 'Frente del vano',
    'builder.modular.front.open': 'Abierto',
    'builder.modular.front.door1': '1 Puerta',
    'builder.modular.front.door2': '2 Puertas',
    'builder.modular.front.drawers': 'Cajones',
    'builder.modular.hingeLabel': 'Bisagra',
    'builder.modular.hingeLeft': 'Izquierda',
    'builder.modular.hingeRight': 'Derecha',
    'builder.modular.doorStyleLabel': 'Cierre',
    'builder.modular.doorStyleOverlay': 'Solapada',
    'builder.modular.doorStyleInset': 'Embutida',
    'builder.modular.drawerCountLabel': 'Cantidad de cajones',
    'builder.modular.hasHandles': 'Incluir tiradores',
    'builder.modular.summary.openEmpty': 'Abierto',
    'builder.modular.summary.openShelves': 'Abierto · {count} rep.',
    'builder.modular.summary.openRail': 'Colgador',
    'builder.modular.summary.door1': '1 Puerta',
    'builder.modular.summary.door2': '2 Puertas',
    'builder.modular.summary.drawers': '{count} Cajones',
    'builder.modular.splitContainerHint': 'Grupo dividido ({count} sub-vanos). Selecciona un hueco hijo o fusiónalo.',
    'builder.tab.metaSimple': 'General',
    'builder.kind.box': 'Tablero rectangular',
    'builder.kind.cylinder': 'Barra / Pata cilíndrica',
    'builder.kind.stadium': 'Cubierta cápsula',
    'builder.kind.arc_band': 'Faldón / Panel curvo',
    'builder.kind.polygon': 'Polígono con huecos',
    'builder.kind.revolve': 'Pieza torneada (Revolve)',
    'builder.kind.sweep': 'Perfil en trayectoria (Sweep)',
    'builder.kind.blend': 'Transición 3D (Blend)',
    'builder.kind.advancedGroup': 'Formas avanzadas',
    'builder.role.panel': 'Tablero de corte (entra a Nesting)',
    'builder.role.trim': 'Listón / Moldura',
    'builder.role.hardware': 'Herraje / Estructura metálica',
    'builder.role.fixture': 'Accesorio / Cubierta pétrea',
    'builder.simple.partName': 'Nombre de pieza',
    'builder.simple.thicknessTitle': 'Espesor rápido',
    'builder.simple.linkThickness': 'Espesor general',
    'builder.simple.edgeBandingTitle': 'Tapacantos rápidos (Nesting 2D)',
    'builder.simple.edge.none': 'Sin canto',
    'builder.simple.edge.front_2mm': 'Solo frente (2 mm)',
    'builder.simple.edge.front_2mm_3_045mm': 'Frente 2 mm + 3×0.45 mm',
    'builder.simple.edge.all_2mm': '4 cantos (2 mm)',
    'builder.simple.placementTitle': 'Tamaño y anclaje',
    'builder.simple.axisX': 'Ancho (X)',
    'builder.simple.axisY': 'Profundidad (Y)',
    'builder.simple.axisZ': 'Altura (Z)',
    'builder.simple.anchor.x.start': 'Izquierda',
    'builder.simple.anchor.x.center': 'Centro',
    'builder.simple.anchor.x.end': 'Derecha',
    'builder.simple.anchor.x.stretch_inner': 'Entre costados',
    'builder.simple.anchor.x.stretch_full': 'De lado a lado',
    'builder.simple.anchor.y.start': 'Frente',
    'builder.simple.anchor.y.center': 'Centro',
    'builder.simple.anchor.y.end': 'Fondo',
    'builder.simple.anchor.y.stretch_inner': 'Interior',
    'builder.simple.anchor.y.stretch_full': 'Fondo completo',
    'builder.simple.anchor.z.start': 'Piso',
    'builder.simple.anchor.z.center': 'Centro',
    'builder.simple.anchor.z.end': 'Arriba',
    'builder.simple.anchor.z.stretch_inner': 'Interior',
    'builder.simple.anchor.z.stretch_full': 'Altura completa',
    'builder.simple.sizeLabel': 'Medida',
    'builder.simple.offsetLabel': 'Margen',
    'builder.simple.centerOffsetLabel': 'Desplazamiento',
    'builder.simple.clearanceLabel': 'Holgura',
    'builder.simple.overhangLabel': 'Vuelo / Margen',
    'builder.simple.diameterLabel': 'Diámetro',
    'builder.simple.orientationLabel': 'Orientación',
    'builder.simple.axisZVert': 'Vertical (Z)',
    'builder.simple.axisXHoriz': 'Horizontal ancho (X)',
    'builder.simple.axisYHoriz': 'Horizontal fondo (Y)',
    'builder.simple.lengthAxis': 'Largo de la barra',
    'builder.simple.centerPos': 'Posición del centro',
    'builder.simple.repeatToggle': 'Repetir esta pieza',
    'builder.simple.repeatAxis': 'Eje de repetición',
    'builder.simple.repeatCount': 'Cantidad',
    'builder.simple.repeatCountFixed': 'Fija',
    'builder.simple.repeatCountParam': 'Parámetro',
    'builder.simple.repeatModeDistribute': 'Repartir en el espacio',
    'builder.simple.repeatModeFixedStep': 'Cada paso fijo',
    'builder.simple.repeatSpanInner': 'Espacio interior',
    'builder.simple.repeatSpanFull': 'Medida completa',
    'builder.simple.repeatStartMargin': 'Margen inicial',
    'builder.simple.repeatEndMargin': 'Margen final',
    'builder.simple.repeatStep': 'Cada',
    'builder.simple.repeatControlledHint': 'Posición controlada por la repetición en este eje.',
    'builder.simple.advancedFormulaTitle': 'Posición por fórmula avanzada',
    'builder.simple.advancedFormulaBody':
      'Esta pieza usa expresiones personalizadas que no corresponden a un anclaje estándar.',
    'builder.simple.openExpertBtn': 'Editar en Modo Experto',
    'builder.simple.convertAnchorBtn': 'Convertir a anclaje visual',
    'builder.simple.advancedRepeatTitle': 'Repetición con fórmulas avanzadas',
    'builder.simple.advancedRepeatBody':
      'Este bloque de repetición usa variables o múltiples piezas hijas. Cambia a Modo Experto para editarlo.',
    'builder.simple.advancedShapeTitle': 'Geometría B-Rep avanzada',
    'builder.simple.advancedShapeBody':
      'Esta forma avanzada se edita en detalle desde el Modo Experto.',
    'builder.simple.expertHintParams':
      'Las reglas de clamping y variables de fórmula están disponibles en Modo Experto.',
    'topbar.mode.furniture': 'Mueble',
    'topbar.mode.room': 'Ambiente',
    'topbar.modeLabel': 'Modo de trabajo',
    'room.title': 'Compositor de Ambiente',
    'room.tab.furniture': 'Muebles',
    'room.tab.envelope': 'Sala / Muros',
    'room.tab.alerts': 'Alertas',
    'room.statusValid': 'Espacio válido · Sin colisiones ni obstrucciones',
    'room.statusCollisions': '{count} colisión(es)',
    'room.statusCirculations': '{count} circulación(es) < {min} m',
    'room.addFurniture': 'Añadir mueble',
    'room.furnitureListTitle': 'Muebles en el ambiente ({count})',
    'room.furnitureEmpty': 'Aún no hay muebles en la sala. Haz clic en "Añadir mueble" para colocar plantillas nativas o propias.',
    'room.selectedTitle': 'Mueble seleccionado',
    'room.selectHint': 'Selecciona un mueble en la lista o haz clic directo en el visor 3D.',
    'room.instanceName': 'Nombre de instancia',
    'room.posX': 'Posición X',
    'room.posY': 'Posición Y',
    'room.posZ': 'Elevación Z',
    'room.rotation': 'Rotación Z (°)',
    'room.rotateLeft': '-90°',
    'room.rotateRight': '+90°',
    'room.snapTitle': 'Snap y alineación rápida',
    'room.snapEnabled': 'Snap magnético activo (muros, esquinas y muebles)',
    'room.snapWallN': 'Muro N',
    'room.snapWallS': 'Muro S',
    'room.snapWallE': 'Muro E',
    'room.snapWallW': 'Muro O',
    'room.centerItem': 'Centrar',
    'room.duplicate': 'Duplicar',
    'room.delete': 'Eliminar',
    'room.quickParamsTitle': 'Parámetros rápidos del mueble',
    'room.quickMaterialsTitle': 'Acabados rápidos',
    'room.editInSingleMode': 'Abrir en editor individual',
    'room.envelopeTitle': 'Envolvente del ambiente',
    'room.roomName': 'Nombre de la sala',
    'room.width': 'Ancho interior (X)',
    'room.depth': 'Fondo interior (Y)',
    'room.ceilingHeight': 'Altura de techo (Z)',
    'room.wallThickness': 'Espesor de muros',
    'room.minCirculation': 'Circulación mínima (accesibilidad)',
    'room.wallsTitle': 'Muros perimetrales',
    'room.wall.north': 'Norte (+Y)',
    'room.wall.south': 'Sur (-Y)',
    'room.wall.east': 'Este (+X)',
    'room.wall.west': 'Oeste (-X)',
    'room.openingsTitle': 'Puertas y ventanas',
    'room.addDoor': '+ Puerta',
    'room.addWindow': '+ Ventana',
    'room.openingsEmpty': 'Sin puertas ni ventanas definidas.',
    'room.opening.door': 'Puerta',
    'room.opening.window': 'Ventana',
    'room.opening.wall': 'Muro',
    'room.opening.offset': 'Desfase',
    'room.opening.width': 'Ancho',
    'room.opening.height': 'Alto',
    'room.opening.sill': 'Antepecho',
    'room.opening.swingDir': 'Abatimiento',
    'room.opening.inward': 'Interior',
    'room.opening.outward': 'Exterior',
    'room.opening.hinge': 'Bisagra',
    'room.opening.hingeLeft': 'Izquierda',
    'room.opening.hingeRight': 'Derecha',
    'room.opening.angle': 'Ángulo (°)',
    'room.presetsTitle': 'Ambientes de inicio rápido',
    'room.preset.office': 'Oficina',
    'room.preset.kitchen': 'Cocina',
    'room.preset.bath': 'Baño',
    'room.preset.bedroom': 'Dormitorio',
    'room.preset.reception': 'Recepción',
    'room.preset.empty': 'Sala vacía',
    'room.autoLayoutBtn': 'Auto-distribuir',
    'room.autoLayoutTitle':
      'Reacomoda automáticamente los muebles contra muros libres respetando puertas, ventanas y circulación (100 % offline)',
    'room.autoLayoutImproved':
      'Auto-distribuido: colisiones {beforeCol} → {afterCol} · circulaciones {beforeCirc} → {afterCirc}',
    'room.autoLayoutClean':
      'Distribución optimizada ({moved} mueble(s)) · Sin colisiones ni alertas.',
    'room.autoLayoutNoChange':
      'La distribución actual ya es la mejor encontrada para este ambiente.',
    'room.autoLayoutUndoBtn': 'Deshacer',
    'topbar.undo': 'Deshacer',
    'topbar.redo': 'Rehacer',
    'topbar.undoTitle': 'Deshacer (Ctrl+Z)',
    'topbar.redoTitle': 'Rehacer (Ctrl+Y / Ctrl+Shift+Z)',
    'room.alertsTitle': 'Validación espacial en vivo',
    'room.alertsAllClear': 'Sin colisiones ni circulaciones bloqueadas. Cumple con el paso libre mínimo de {min} m.',
    'room.alertsCollisionsTitle': 'Colisiones detectadas ({count})',
    'room.alertsCirculationsTitle': 'Circulaciones reducidas < {min} m ({count})',
    'room.alert.furnFurn': 'Colisión mueble–mueble: {a} y {b} (penetración {pen})',
    'room.alert.furnWall': 'Colisión con muro {wall}: {a} sobresale {pen}',
    'room.alert.furnCeiling': 'Colisión con techo: {a} excede altura por {pen}',
    'room.alert.doorSwing': 'Conflicto con abatimiento de puerta ({wall}): {a} invade {pen}',
    'room.alert.circFurn': 'Paso estrecho entre {a} y {b}: {gap} < {req}',
    'room.alert.circWall': 'Paso estrecho entre {a} y muro {wall}: {gap} < {req}',
    'room.alert.circDoor': 'Acceso obstruido en puerta ({wall}) por {a}: {gap} < {req}',
    'room.metricsArea': 'Área total',
    'room.metricsOccupied': 'Ocupación',
    'room.metricsFree': 'Área libre',
    'room.hud.wallsLabel': 'Muros',
    'room.hud.wallsTranslucent': 'Translúcido',
    'room.hud.wallsCutaway': 'Recorte',
    'room.hud.wallsSolid': 'Sólido',
    'room.hud.dimensions': 'Cotas',
    'room.hud.clickSelectHint': 'Arrastra cualquier mueble en el suelo 3D para mover con snap · Clic para seleccionar',
    'room.hud.draggingHint': 'Arrastrando en suelo XY (snap magnético activo)',
    'room.catalogPickerTitle': 'Añadir mueble al ambiente',
    'room.catalogPickerSelect': 'Añadir a sala',
    'topbar.exportRoom': 'Exportar Ambiente',
    'room.exportBtn': 'Exportar Ambiente (.zip)',
    'room.export.title': 'Exportar Ambiente Completo (Lote .zip)',
    'room.export.subtitle':
      'Genera 100 % en cliente el paquete completo: scripts Revit 2024–2027, escena GLB/IFC4, planta SVG/DXF y BOM/Nesting 2D consolidados.',
    'room.export.close': 'Cerrar exportación de ambiente',
    'room.export.tabBundle': 'Paquete .ZIP y Escena',
    'room.export.tabProduction': 'BOM, Nesting y Presupuesto',
    'room.export.zipTitle': 'Paquete Integral del Ambiente (.zip)',
    'room.export.zipDesc':
      '{count} script(s) .py individuales + script maestro Revit + escena .glb y .ifc + planta .svg/.dxf + BOM y plano de corte consolidados + manifiesto.',
    'room.export.zipButton': 'Descargar paquete completo (.zip)',
    'room.export.generating': 'Generando...',
    'room.export.zipSuccess': 'Paquete .zip generado ({files} archivos · {kb} KB).',
    'room.export.error': 'No se pudo generar la exportación del ambiente.',
    'room.export.validationWarning':
      'Aviso: el ambiente tiene {collisions} colisión(es) y {circulations} alerta(s) de circulación. La exportación sigue disponible y queda registrada en room_manifest.json.',
    'room.export.individualTitle': 'Descargas individuales del ambiente',
    'room.export.dlSvg': 'Planta Arquitectónica (.svg)',
    'room.export.dlSvgSub': 'Muros, puertas, cotas y muebles',
    'room.export.dlDxf': 'Plano / 3D CAD (.dxf)',
    'room.export.dlDxfSub': 'AutoCAD R12 por capas (metros)',
    'room.export.dlGlb': 'Escena 3D Unificada (.glb)',
    'room.export.dlGlbSub': 'Muros + mobiliario PBR (Blender/Rhino)',
    'room.export.dlIfc': 'OpenBIM IFC4 (.ifc)',
    'room.export.dlIfcSub': 'IfcSpace + muros + mobiliario',
    'room.export.dlRevitMaster': 'Script Maestro Revit (.py)',
    'room.export.dlRevitMasterSub': 'Colocación y rotación en proyecto .rvt',
    'room.export.dlBomCsv': 'BOM Consolidado (.csv)',
    'room.export.dlBomCsvSub': 'Despiece global sumado por mueble',
    'room.export.dlNestingCsv': 'Plano de Corte CSV (.csv)',
    'room.export.dlNestingCsvSub': 'Coordenadas de corte + presupuesto',
    'room.export.dlNestingSvg': 'Plano de Corte SVG (.svg)',
    'room.export.dlNestingSvgSub': 'Planchas 2D optimizadas con cantos',
    'room.export.manifestTitle': 'Muebles y archivos incluidos ({count})',
    'room.export.colCode': 'Cód.',
    'room.export.colName': 'Mueble',
    'room.export.colCoords': 'Coordenadas (X, Y, Z / Rot)',
    'room.export.colScript': 'Script Revit (.py)',
    'room.export.floorplanPreviewToggle': 'Vista previa de planta arquitectónica (.svg)',
    'room.export.emptyRoom': 'No hay muebles compilados en el ambiente. Igual puedes exportar la envolvente arquitectónica.',
    'room.export.kpiPieces': 'Piezas BOM',
    'room.export.kpiSheets': 'Planchas 2D',
    'room.export.kpiYield': 'Aprovechamiento',
    'room.export.kpiEdgeBand': 'Tapacanto total',
    'room.export.kpiBudget': 'Presupuesto est.',
    'room.export.perFurnitureTitle': 'Desglose por mueble',
    'room.export.boardGroupsTitle': 'Planchas consolidadas por material y espesor',
    'room.export.noPanels': 'Sin tableros de carpintería activos para optimizar.',
    'room.export.hardwareTitle': 'Herrajes consolidados del ambiente',
    'room.export.noHardware': 'Sin herrajes detectados en los muebles actuales.',
    'room.export.costTitle': 'Resumen de presupuesto consolidado',
    'room.export.costBoards': 'Tableros / Planchas',
    'room.export.costEdgeBand': 'Tapacantos (con merma)',
    'room.export.costHardware': 'Herrajes',
    'room.export.costOverhead': 'Mano de obra / margen ({pct}%)',
    'room.export.costGrandTotal': 'Total estimado del ambiente',
  },
  en: {
    'app.title': 'KubicBIM',
    'topbar.template': 'Template',
    'topbar.openCatalog': 'Open visual template catalog',
    'catalog.title': 'Visual Parametric Template Catalog',
    'catalog.subtitle':
      'Browse families by room environment, filter live, and select in one click with automatic vector thumbnails.',
    'catalog.close': 'Close catalog',
    'catalog.searchLabel': 'Search template',
    'catalog.searchPlaceholder': 'Search by name, environment, category, or use (e.g. kitchen, vanity, table)...',
    'catalog.clearSearch': 'Clear search',
    'catalog.filterAll': 'All',
    'catalog.resultsCount': '{shown} of {total} templates',
    'catalog.emptyTitle': 'No matching templates',
    'catalog.emptyHint': 'Try another search query or reset the environment filter.',
    'catalog.resetFilters': 'Show all',
    'catalog.activeBadge': 'Active',
    'catalog.selectBtn': 'Use template',
    'catalog.solidsBadge': '{count} solids',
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
    'topbar.export': 'Export',
    'topbar.actionsMenu': 'File',
    'topbar.toggleInspector': 'Show or hide inspector panel',
    'topbar.bridgeStatus': 'Revit Bridge',
    'topbar.sendToRevit': 'Send to Revit',
    'topbar.settings': 'Settings & file',
    'topbar.settingsLanguage': 'Language',
    'topbar.settingsUnits': 'Units',
    'topbar.settingsWorkspace': 'Workspace',
    'topbar.cuttingCosts': 'Cutting & Costs',
    'topbar.copyLink': 'Copy link',
    'topbar.linkCopied': 'Link copied',
    'topbar.linkCopyFailed': 'Copy failed',
    'share.loadedNotice': 'Configuration loaded from shared link.',
    'share.loadedClampedNotice':
      'Configuration loaded from shared link ({count} parameter(s) clamped to valid bounds).',
    'share.invalidLink':
      'The shared link is invalid or corrupted. Your local configuration was preserved.',
    'share.unknownTemplate':
      'The shared link references an unknown template. Your local configuration was preserved.',
    'share.tooLarge':
      'The shared link exceeds the maximum allowed size. Your local configuration was preserved.',
    'share.copiedBanner': 'Shareable link copied to clipboard.',
    'share.copyFailedBanner': 'Could not copy the shareable link to clipboard.',
    'pdf.title': 'Multi-Page Technical Dossier (PDF)',
    'pdf.subtitle':
      'Clean 3D capture, dimensioned plan & elevations, BIM identity, finishes with color swatches, BOM, and cutting costs.',
    'pdf.downloadBtn': 'Download PDF Dossier',
    'pdf.generating': 'Generating PDF...',
    'pdf.settingsToggle': 'Title Block',
    'pdf.studioLabel': 'Studio / Company',
    'pdf.studioPlaceholder': 'e.g. MuebleGen Studio',
    'pdf.projectLabel': 'Project',
    'pdf.projectPlaceholder': 'e.g. North Residence',
    'pdf.codeLabel': 'Furniture Code',
    'pdf.codePlaceholder': 'Auto (SKU or template code)',
    'pdf.dateLabel': 'Date',
    'pdf.notesLabel': 'Technical notes (optional)',
    'pdf.notesPlaceholder': 'Installation, hardware, or finish remarks...',
    'pdf.includeNestingLabel': 'Include cutting sheets, edge banding & cost summary',
    'pdf.resetTitleBlock': 'Reset title block',
    'pdf.generatedSuccess': 'Technical Dossier PDF generated ({pages} pages).',
    'pdf.generatedError': 'Could not generate the Technical Dossier PDF.',
    'cutting.title': 'Cutting & Costs — 2D Nesting, Edge Banding & Estimator',
    'cutting.subtitle':
      'Deterministic commercial sheet nesting grouped by material/thickness, edge banding meters, hardware counts, and offline costing.',
    'cutting.close': 'Close',
    'cutting.tab.layout': '2D Cutting Plan',
    'cutting.tab.materials': 'Edge Banding & Hardware',
    'cutting.tab.budget': 'Cost Estimator',
    'cutting.kpi.sheets': 'Sheets',
    'cutting.kpi.pieces': 'Panel pieces',
    'cutting.kpi.yield': 'Utilization',
    'cutting.kpi.waste': 'Waste',
    'cutting.kpi.edgeBand': 'Total banding',
    'cutting.kpi.totalCost': 'Est. budget',
    'cutting.exportCsv': 'Export .CSV',
    'cutting.exportSvgAll': 'Plan .SVG (all)',
    'cutting.exportSvgSheet': 'Sheet .SVG',
    'cutting.resetDefaults': 'Reset defaults',
    'cutting.sheetFormat': 'Commercial sheet',
    'cutting.editCatalog': 'Sheet catalog',
    'cutting.addCustomSheet': 'Add custom sheet size',
    'cutting.customSheetName': 'Name',
    'cutting.customSheetLength': 'Length X (mm)',
    'cutting.customSheetWidth': 'Width Y (mm)',
    'cutting.addSheetBtn': 'Add',
    'cutting.removeSheetBtn': 'Remove',
    'cutting.kerfLabel': 'Saw Kerf (mm)',
    'cutting.trimLabel': 'Perimeter Trim (mm)',
    'cutting.algorithmLabel': 'Algorithm',
    'cutting.algorithm.maxrects': 'MaxRects (BSSF)',
    'cutting.algorithm.guillotine': 'Guillotine (Panel Saw)',
    'cutting.groupsTitle': 'Groups by material & thickness',
    'cutting.noPanels': 'The active furniture model has no active panel-role pieces.',
    'cutting.grainLocked': 'Grain locked',
    'cutting.grainFree': 'Free rotation',
    'cutting.sheetCounter': 'Sheet {current} of {total}',
    'cutting.prevSheet': 'Previous sheet',
    'cutting.nextSheet': 'Next sheet',
    'cutting.unplacedWarning':
      '{count} piece(s) exceed the usable area of the selected sheet ({usable}). Switch to a larger board or reduce trim.',
    'cutting.pieceInspectorEmpty':
      'Click any piece in the SVG layout to inspect exact coordinates and edge banding.',
    'cutting.pieceCoords': 'Coordinates (X, Y)',
    'cutting.pieceDims': 'Cut size (L × W)',
    'cutting.pieceRotation': 'Orientation',
    'cutting.rotatedYes': 'Rotated 90°',
    'cutting.rotatedNo': 'Normal 0°',
    'cutting.pieceEdges': 'Edge banding (L1/L2/W1/W2)',
    'cutting.edgeLegend':
      'Solid amber = 2 mm ABS · Dashed cyan = 0.45 mm PVC · Dashed blue frame = usable area after trim',
    'cutting.edgeBandingTitle': 'Edge Banding Calculation',
    'cutting.edgeWastePct': 'Waste (%)',
    'cutting.edgeThin045': 'Thin edge 0.45 mm',
    'cutting.edgeThick20': 'Thick edge 2 mm',
    'cutting.edgeNet': 'Net (m)',
    'cutting.edgeGross': 'With waste (m)',
    'cutting.edgeNone': 'No edge banding calculated for active pieces.',
    'cutting.hardwareTitle': 'Automatic Hardware Count',
    'cutting.hardwareEmpty': 'No active hardware detected in the current configuration.',
    'cutting.hardwareDoorsDrawers': 'Active doors: {doors} · Active drawers: {drawers}',
    'cutting.budgetTitle': 'Quick Cost Estimator (persisted in localStorage)',
    'cutting.currencyLabel': 'Currency',
    'cutting.overheadPctLabel': 'Labor / overhead (%)',
    'cutting.defaultSheetPrice': 'Default sheet price',
    'cutting.unitPricesTitle': 'Editable unit prices',
    'cutting.pricePerSheet': 'Price / sheet',
    'cutting.pricePerMeter': 'Price / linear m',
    'cutting.pricePerUnit': 'Unit price',
    'cutting.boardsSubtotal': 'Boards subtotal',
    'cutting.edgeSubtotal': 'Edge banding subtotal',
    'cutting.hardwareSubtotal': 'Hardware subtotal',
    'cutting.overheadAmount': 'Labor / overhead',
    'cutting.grandTotal': 'Estimated total',
    'cutting.applyToBimCost': 'Copy to BIM Cost (Revit)',
    'cutting.appliedToBimCost': 'Applied to BIM Cost',
    'cutting.colMaterial': 'Material',
    'cutting.colItem': 'Item',
    'cutting.colQty': 'Qty',
    'cutting.colUnit': 'Unit',
    'cutting.colUnitPrice': 'Unit price',
    'cutting.colSubtotal': 'Subtotal',
    'cutting.colBasis': 'Calculation basis',
    'bridge.title': 'Direct Revit Bridge (1-click)',
    'bridge.subtitle':
      'Send your furniture directly to Revit running on your PC with no intermediate files.',
    'bridge.status.offline': 'Offline (web only)',
    'bridge.status.checking': 'Checking...',
    'bridge.status.unauthorized': 'Token required',
    'bridge.status.connected': 'Connected',
    'bridge.status.error': 'Bridge error',
    'bridge.sendBtn': 'Send to Revit',
    'bridge.sending': 'Sending...',
    'bridge.checkBtn': 'Connect',
    'bridge.settingsToggle': 'Configure port & token',
    'bridge.portLabel': 'Local port (127.0.0.1)',
    'bridge.tokenLabel': 'Session token (pyRevit)',
    'bridge.tokenPlaceholder': 'Paste the session token shown by MuebleGen Live Bridge',
    'bridge.autoConnectLabel': 'Check bridge connection when opening Export',
    'bridge.actionLabel': 'Revit target action',
    'bridge.action.generate_active_rfa': 'Generate in active .rfa family',
    'bridge.action.create_and_load_rvt': 'Create from .rft & load into .rvt',
    'bridge.rftPathLabel': 'Optional .rft template path (overrides bridge default)',
    'bridge.rftPathPlaceholder': 'C:\\ProgramData\\Autodesk\\RVT 2027\\Family Templates\\Metric Furniture.rft',
    'bridge.saveDirLabel': 'Optional .rfa output folder',
    'bridge.saveDirPlaceholder': 'C:\\BIM\\MuebleGen_Families',
    'bridge.overwriteExistingLabel': 'Overwrite existing family & parameter values when loading into .rvt',
    'bridge.replaceFormsLabel': 'Replace existing forms in active .rfa',
    'bridge.docType.family': 'Family .rfa',
    'bridge.docType.project': 'Project .rvt',
    'bridge.docType.none': 'No document',
    'bridge.offlineHint':
      'Local bridge is off. Keep using traditional .py downloads or start "MuebleGen Live Bridge" in pyRevit.',
    'bridge.unauthorizedHint':
      'Bridge detected on 127.0.0.1. Paste the pyRevit session token and click Connect.',
    'bridge.error.unreachable':
      'Local bridge not reachable on 127.0.0.1. Start "MuebleGen Live Bridge" in Revit or use Download .py.',
    'bridge.error.unauthorized': 'Invalid or expired session token. Copy the active token from pyRevit.',
    'bridge.error.invalidToken': 'Enter a valid session token (8–128 chars) before sending.',
    'bridge.error.originForbidden':
      'Web origin rejected by CORS. Add this origin to allowedOrigins in revit_bridge_config.json.',
    'bridge.error.generic': 'Could not complete sending to Revit bridge.',
    'bridge.sentSummary':
      '{solids} solids · {materialParams} materials · {referencePlanes} ref. planes',
    'bridge.securityNote':
      'Security: loopback 127.0.0.1 only, in-Revit pairing approval, and strict ModelIR JSON schema.',
    'bridge.pairBtn': 'Pair with Revit',
    'bridge.pairing': 'Waiting for approval in Revit...',
    'bridge.pairCodeHint': 'Approve the Revit dialog matching code {code}.',
    'bridge.setupTitle': 'First time using 1-click Revit send?',
    'bridge.setupStep1': '1. Download the Revit connector and run Instalar_KubicBIM_Bridge.bat (one-time setup).',
    'bridge.setupStep2': '2. Open Revit and click MuebleGen → Live Bridge, then click Connect.',
    'bridge.downloadConnectorBtn': 'Download Revit connector (.zip)',
    'bridge.autoTargetFamily': 'Auto target: Active .rfa family',
    'bridge.autoTargetProject': 'Auto target: Create & load into .rvt project',
    'bridge.autoTargetNone': 'Open a family (.rfa) or project (.rvt) in Revit to send.',
    'bridge.rftAutoDetected': 'Auto-detected .rft template',
    'bridge.error.pairDenied': 'Pairing was declined in Revit. Click "Pair with Revit" to retry.',
    'bridge.error.pairBusy': 'A pairing dialog is already open in Revit. Approve or close it first.',
    'presets.invalidJson': 'The selected file does not contain valid JSON.',
    'presets.invalidSchema': 'The JSON file is not a valid preset (expected schemaVersion: 1).',
    'presets.readError': 'Could not read the selected file.',
    'presets.importedNotice': 'Preset loaded successfully.',
    'presets.clampedNotice': 'Preset loaded with {count} parameter(s) clamped to valid bounds.',
    'tabs.parameters': 'Parameters',
    'tabs.materials': 'Materials',
    'tabs.revit': 'Revit / BIM',
    'inspector.manualHintTitle': 'Standard sliders & manual input',
    'inspector.manualHintBody':
      'Sliders span standard recommended sizes. For custom dimensions, type the number directly into any field; values are only constrained by physical or logical clearances.',
    'inspector.manualHintToggle': 'Help about standard dimensions and manual input',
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
    'inspector.categoryLabel': 'BIM / Revit Category',
    'inspector.originModeTitle': 'Insertion Point (Origin 0,0,0)',
    'inspector.originModeHint':
      'Shifts furniture relative to the (0,0,0) triad across 3D viewport, Revit, DXF, and SVG.',
    'inspector.originMode.corner': 'Corner',
    'inspector.originMode.back-center': 'Back center',
    'inspector.originMode.center': 'Center',
    'inspector.materialParamsTitle': 'Editable material parameters (Type)',
    'inspector.materialParamsScope': 'Editable by Type in Revit Material properties',
    'inspector.identityTitle': 'BIM Type Identity',
    'inspector.identityReset': 'Reset auto',
    'inspector.identityCustomBadge': 'Custom',
    'inspector.typeNameLabel': 'Type Name',
    'inspector.typeNameInvalidChars':
      'Avoid Revit reserved characters (\\ : { } [ ] | ; < > ? ` ~) in Type Name.',
    'inspector.descriptionLabel': 'Description',
    'inspector.typeCommentsLabel': 'Type Comments',
    'inspector.manufacturerLabel': 'Manufacturer',
    'inspector.modelCodeLabel': 'Model / SKU',
    'inspector.keynoteLabel': 'Keynote',
    'inspector.classificationCodeLabel': 'Classification (OmniClass / Uniclass)',
    'inspector.unitCostLabel': 'Unit Cost',
    'inspector.urlLabel': 'Spec Sheet URL',
    'inspector.sharedParamsTitle': 'Shared Parameters (Schedules)',
    'inspector.sharedParamsPathLabel': 'Optional local .txt file path',
    'inspector.sharedParamsPathPlaceholder': 'C:\\BIM\\MuebleGen_SharedParameters.txt',
    'inspector.sharedParamsHint':
      'When provided, Revit links Info_* dimensions and classification as Shared Parameters for schedules.',
    'inspector.sharedParamsDownload': 'Download MuebleGen_SharedParameters.txt',
    'inspector.typeVariantsTitle': 'Multi-Type Variants (.rfa)',
    'inspector.typeVariantsHint':
      'Snapshot Yes/No switches, material finishes, and BIM identity to generate multiple family types in one run.',
    'inspector.typeVariantsEmpty': 'No saved variants (only the primary type will be created).',
    'inspector.typeVariantsNamePlaceholder': 'e.g. Dark Walnut / With Doors',
    'inspector.typeVariantsAdd': 'Capture type',
    'inspector.typeVariantsApply': 'Apply',
    'inspector.typeVariantsDelete': 'Remove',
    'inspector.typeVariantsDuplicateError': 'A type with that name already exists.',
    'inspector.typeVariantsInvalidChars': 'Invalid name: avoid Revit reserved characters.',
    'inspector.mepConnectorsTitle': 'Active MEP Connectors',
    'inspector.mepConnectorsScope': 'Pipe, electrical & data connectors in Revit 2024–2027',
    'inspector.revitNotice':
      'Adjust dimensions and finishes here; Revit 2024–2027 receives a ready family with editable materials, alignment planes, info dimensions, and live Yes/No switches.',
    'inspector.infoParamsTitle': 'Informative parameters (read-only in Type Properties)',
    'inspector.yesNoParamsTitle': 'Dynamic Yes/No switches (Instance)',
    'inspector.derivedParamsTitle': 'Derived formulas (not)',
    'inspector.noParams': 'No parameters in this group.',
    'inspector.lockedFormula': 'Constant formula locked',
    'inspector.instanceScope': 'Per-instance visibility control in Revit',
    'export.title': 'Export project (BIM, CAD, 3D & PDF)',
    'export.subtitle':
      'Download your design ready for Autodesk Revit, OpenBIM (IFC4), AutoCAD, 3D viewers, or client PDF delivery.',
    'export.copy': 'Copy script',
    'export.copied': 'Copied',
    'export.copyFailed': 'Copy failed; select text manually',
    'export.download': 'Download .py',
    'export.close': 'Close',
    'export.guideToggle': 'Detailed .rft templates & pyRevit execution guide',
    'export.summaryTitle': 'Revit 2024–2027 family summary',
    'export.familyType': 'Type',
    'export.originMode': 'Origin',
    'export.typeVariantsCount': 'Types (.rfa)',
    'export.mepConnectorsCount': 'MEP',
    'export.sharedParamsActive': 'Shared Params (.txt)',
    'export.formatSharedParams': 'BIM Shared Parameters (GUIDs)',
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
    'export.sectionRevit': '1. Autodesk Revit 2024–2027',
    'export.sectionDocs': '2. Documentation, drawings & cut list',
    'export.sectionInterop': '3. BIM & 3D interoperability',
    'export.otherFormatsTitle': 'Drawings, CAD & cut list (currently visible solids)',
    'export.otherFormatsHint':
      'Exports the active configuration alongside the main Revit 2024–2027 script.',
    'export.formatGlb': 'PBR 3D Mesh (Blender / Rhino)',
    'export.formatUsdz': 'iOS / iPadOS AR 1:1 (Quick Look)',
    'export.formatIfc': 'OpenBIM IFC4 (Archicad / BlenderBIM)',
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
    'viewport.viewsTitle': 'Camera views',
    'viewport.renderModeLabel': 'Mode',
    'viewport.renderMode.cad': 'CAD',
    'viewport.renderMode.presentation': 'Presentation',
    'viewport.boundsTitle': 'Active bounds',
    'viewport.toggleBounds': 'Dims',
    'viewport.lodLabel': 'LOD',
    'viewport.lod.all': 'All',
    'viewport.lod.plan': 'Plan',
    'viewport.lod.coarse': 'Coarse',
    'viewport.scaleWall': 'Wall',
    'viewport.scaleHuman': '1.75 m',
    'viewport.toggleMep': 'MEP',
    'viewport.mep.cold_water': 'Cold water',
    'viewport.mep.hot_water': 'Hot water',
    'viewport.mep.sanitary': 'Sanitary',
    'viewport.mep.electrical': 'Electrical',
    'viewport.mep.data': 'Data',
    'viewport.pieceHudTitle': 'Selected part',
    'viewport.pieceMaterial': 'Material',
    'viewport.pieceSizeMm': 'Dimensions',
    'viewport.pieceClose': 'Deselect part',
    'viewport.bayHudTitle': 'Selected bay',
    'viewport.bayClearSize': 'Clear opening',
    'viewport.bayContents': 'Contents',
    'viewport.hudAction.focusConfig': 'Go to settings',
    'viewport.hudAction.changeFinish': 'Change finish',
    'viewport.hudAction.deletePart': 'Delete part',
    'viewport.hudAction.clearBay': 'Clear contents',
    'viewport.hudAction.mergeBay': 'Merge bay',
    'viewport.hudAction.finishPaletteHint': 'Quick finish (1-click)',
    'viewport.hudAction.openMaterials': 'All finishes',
    'viewport.shortcutsHint': '1–5 Views · F Fit',
    'viewport.brepErrorBadge': '{count} part(s) with B-Rep error',
    'topbar.customBuilder': 'Build furniture',
    'topbar.customBuilderTooltip': 'Create or edit a custom furniture piece',
    'catalog.customBadge': 'Custom',
    'catalog.filterCustom': 'Custom',
    'catalog.openBuilder': 'Create custom furniture',
    'catalog.editCustom': 'Edit design',
    'catalog.createCustomTitle': '+ Create custom furniture',
    'catalog.createCustomSubtitle':
      'Design by bays or free parts with zero formulas. Ready for Revit, IFC, PDF & 2D cut list.',
    'catalog.createCustomRoomSubtitle':
      'Design a custom piece and automatically place it in this room.',
    'catalog.createCustomBadge': 'No code',
    'catalog.editDesign': 'Edit design',
    'catalog.duplicateCustom': 'Duplicate',
    'catalog.deleteCustom': 'Delete',
    'catalog.duplicatedBanner': 'Custom furniture "{name}" duplicated in catalog.',
    'builder.title': 'Custom Template Builder',
    'builder.subtitle': 'Create, duplicate, and edit declarative parametric families with live 3D preview.',
    'builder.close': 'Close builder',
    'builder.selectTemplate': 'Active template in editor',
    'builder.newBlank': 'New from scratch',
    'builder.duplicateFromExample': 'Duplicate example',
    'builder.duplicateCurrent': 'Duplicate current',
    'builder.deleteTemplate': 'Delete',
    'builder.importJson': 'Import .json',
    'builder.exportJson': 'Export .json',
    'builder.saveApply': 'Save & use',
    'builder.saveAndPlaceInRoom': 'Save & place in room',
    'builder.savedBanner': 'Custom template "{name}" saved and activated.',
    'builder.savedPlacedInRoomBanner': 'Furniture "{name}" saved and placed in room.',
    'builder.roomReturnHint': 'Designing furniture for the active room. Saving will automatically place it in Room mode.',
    'builder.deletedBanner': 'Custom template deleted.',
    'builder.importedBanner': 'Custom template "{name}" imported successfully.',
    'builder.importedRenamedBanner': 'Template imported as "{name}" (ID renamed to avoid collision).',
    'builder.importReadError': 'Could not read the template JSON file.',
    'builder.exportInvalidHint': 'Fix validation errors before exporting or saving.',
    'builder.statusValid': 'Valid template · {count} solid(s)',
    'builder.statusErrors': '{count} error(s) detected',
    'builder.click3dHint': 'Click any part in the 3D viewport to select and edit it here.',
    'builder.tab.parts': 'Parts',
    'builder.tab.params': 'Parameters',
    'builder.tab.materials': 'Materials / 2D',
    'builder.tab.meta': 'General / JSON',
    'builder.parts.title': 'Geometric parts tree',
    'builder.parts.addPart': 'Add part',
    'builder.parts.addRepeat': '+ Repeat',
    'builder.parts.empty': 'No parts yet. Add a primitive or a repeat block.',
    'builder.parts.selectHint': 'Select a part from the list or click directly in the 3D viewport.',
    'builder.parts.kind': 'Geometry kind',
    'builder.parts.id': 'Part ID (supports ${var})',
    'builder.parts.material': 'Material',
    'builder.parts.role': 'BOM role',
    'builder.parts.subcategory': 'Revit subcategory',
    'builder.parts.visibilityParam': 'Yes/No visibility',
    'builder.parts.none': 'None',
    'builder.parts.when': 'Structural guard (when)',
    'builder.parts.transformTitle': '3D Rotation & Pivot',
    'builder.parts.enableRotation': 'Enable 3D rotation (°)',
    'builder.parts.voidTitle': 'Void / Boolean Cut',
    'builder.parts.isVoid': 'Mark as void volume (isVoid)',
    'builder.parts.cutTargets': 'Target solid IDs to cut (comma-separated)',
    'builder.parts.shorthandRepeat': 'Direct repeat on this part',
    'builder.parts.repeatConfig': 'Repeat block settings',
    'builder.parts.repeatVarName': 'Loop variable (varName)',
    'builder.parts.repeatIndexVar': 'Optional 0..N-1 index (indexVarName)',
    'builder.parts.repeatCount': 'Count (countExpr)',
    'builder.parts.repeatStart': 'Start (startExpr)',
    'builder.parts.repeatStep': 'Step (stepExpr)',
    'builder.parts.repeatVars': 'Repeat local variables',
    'builder.parts.repeatChildren': 'Child parts inside repeat',
    'builder.parts.addChildPart': '+ Child part',
    'builder.parts.vertices': '2D Vertices [x, y]',
    'builder.parts.addVertex': '+ Vertex',
    'builder.parts.profileRz': '2D Profile [radius, z]',
    'builder.parts.addPoint': '+ Point',
    'builder.parts.sweepPath': '3D Path (line / arc)',
    'builder.parts.addLineSeg': '+ Line',
    'builder.parts.addArcSeg': '+ Arc',
    'builder.parts.holes': 'Inner holes',
    'builder.parts.addHole': '+ Circle hole',
    'builder.params.title': 'Editable parameters',
    'builder.params.addNumber': '+ Number',
    'builder.params.addBoolean': '+ Boolean',
    'builder.params.addEnum': '+ Enum',
    'builder.params.clampsTitle': 'Clamping rules',
    'builder.params.addClamp': '+ Rule',
    'builder.params.varsTitle': 'Global formula variables',
    'builder.params.addVar': '+ Variable',
    'builder.materials.title': 'Template materials',
    'builder.materials.add': '+ Material',
    'builder.symbolic.title': '2D Symbolic lines (Plan / DXF / SVG)',
    'builder.symbolic.addLine': '+ 2D Line',
    'builder.symbolic.addArc': '+ 2D Arc',
    'builder.symbolic.addRepeat': '+ 2D Repeat',
    'builder.meta.title': 'Metadata & BIM identity',
    'builder.meta.rawJsonTitle': 'CustomTemplateSpecV1 JSON (direct edit)',
    'builder.meta.applyJson': 'Apply JSON',
    'builder.formula.availableVars': 'Available variables',
    'builder.formula.invalid': 'Formula error',
    'builder.emptySavedHint': 'No custom templates saved yet. Create one from scratch or duplicate an example.',
    'builder.test.title': 'Test furniture (Live preview)',
    'builder.test.reset': 'Reset defaults',
    'builder.test.hint': 'Stretch dimensions and options in 3D without saving or closing the builder.',
    'builder.test.empty': 'This template has no editable parameters.',
    'builder.draft.restored': 'In-progress draft preserved. Continue editing or choose another option:',
    'builder.draft.nativeChoice': 'You are viewing a catalog template. Start fresh or pick one of your saved templates:',
    'builder.draft.editSaved': 'Edit saved',
    'builder.draft.dismiss': 'Dismiss',
    'builder.params.name': 'Name',
    'builder.params.isCount': 'Integer count (e.g. # of shelves)',
    'builder.params.advancedToggle': 'Technical ID, second language & Revit',
    'builder.params.otherLang': 'Name (ES)',
    'builder.params.varNamePlaceholder': 'var_name',
    'builder.params.renameError': 'Invalid or duplicate name',
    'builder.materials.name': 'Material name',
    'builder.materials.fineTune': 'Fine tune & technical ID',
    'builder.materials.otherLang': 'Name (ES)',
    'builder.meta.name': 'Furniture name',
    'builder.meta.description': 'Description',
    'builder.meta.advancedToggle': 'Technical ID & second language (ES)',
    'builder.meta.otherLangName': 'Name (ES)',
    'builder.meta.otherLangDesc': 'Description (ES)',
    'builder.angles.degHint': 'Degrees (°)',
    'builder.angles.radHint': 'Radians (rad)',
    'builder.mode.label': 'Builder mode',
    'builder.mode.modular': 'Modular Wizard',
    'builder.mode.simple': 'Simple Mode',
    'builder.mode.expert': 'Expert Mode',
    'builder.modular.archetypesTitle': 'Quick start (6 archetypes)',
    'builder.modular.archetype.base_cabinet': 'Base cabinet',
    'builder.modular.archetype.wall_cabinet': 'Wall unit',
    'builder.modular.archetype.bookcase': 'Bookcase',
    'builder.modular.archetype.tall_cabinet': 'Wardrobe',
    'builder.modular.archetype.credenza': 'Credenza',
    'builder.modular.archetype.desk': 'Desk',
    'builder.modular.unlockFreeParts': 'Unlock as free parts',
    'builder.modular.unlockHint': 'Convert this cabinet to free parts (Simple / Expert) to add custom shapes.',
    'builder.modular.shellTitle': 'Dimensions & construction',
    'builder.modular.name': 'Furniture name',
    'builder.modular.environment': 'Room environment',
    'builder.modular.width': 'Width',
    'builder.modular.depth': 'Depth',
    'builder.modular.height': 'Height',
    'builder.modular.thickness': 'Board thickness',
    'builder.modular.baseLabel': 'Base / Support',
    'builder.modular.base.floor': 'Floor',
    'builder.modular.base.plinth': 'Plinth',
    'builder.modular.base.legs': 'Legs',
    'builder.modular.base.wall_hung': 'Wall-hung',
    'builder.modular.baseHeight': 'Base height',
    'builder.modular.topLabel': 'Top / Countertop',
    'builder.modular.top.inset': 'Inset',
    'builder.modular.top.overlay': 'Overhang',
    'builder.modular.top.open': 'Open',
    'builder.modular.backLabel': 'Back panel',
    'builder.modular.back.inset': 'Back panel',
    'builder.modular.back.full': 'Full structural',
    'builder.modular.back.none': 'Open',
    'builder.modular.finishesTitle': 'Quick finishes',
    'builder.modular.finishRole.carcass': 'Carcass',
    'builder.modular.finishRole.front': 'Fronts',
    'builder.modular.finishRole.countertop': 'Top',
    'builder.modular.finishRole.hardware': 'Hardware',
    'builder.modular.diagramTitle': 'Interactive front elevation (click a bay)',
    'builder.modular.diagramAria': 'Interactive front elevation diagram of cabinet bays',
    'builder.modular.diagramHint': 'Click any bay here or in the 3D viewport to split or outfit it.',
    'builder.modular.bayInspectorTitle': 'Selected bay',
    'builder.modular.bayClearSize': 'Clear opening',
    'builder.modular.splitTitle': 'Split bay',
    'builder.modular.split2Cols': '2 columns',
    'builder.modular.split3Cols': '3 columns',
    'builder.modular.splitVertical': 'Top / bottom',
    'builder.modular.mergeParent': 'Merge / Up to parent',
    'builder.modular.selectParent': 'Select parent bay',
    'builder.modular.maxDepthHint': 'Maximum subdivision depth reached.',
    'builder.modular.sizingTitle': 'Bay span sizing',
    'builder.modular.sizingWidth': 'Column width',
    'builder.modular.sizingHeight': 'Tier height',
    'builder.modular.sizingAuto': 'Auto proportional',
    'builder.modular.sizingFixed': 'Fixed size',
    'builder.modular.interiorTitle': 'Bay interior',
    'builder.modular.shelves': 'Interior shelves',
    'builder.modular.hangingRail': 'Hanging rail (closet)',
    'builder.modular.frontTitle': 'Bay front',
    'builder.modular.front.open': 'Open',
    'builder.modular.front.door1': '1 Door',
    'builder.modular.front.door2': '2 Doors',
    'builder.modular.front.drawers': 'Drawers',
    'builder.modular.hingeLabel': 'Hinge',
    'builder.modular.hingeLeft': 'Left',
    'builder.modular.hingeRight': 'Right',
    'builder.modular.doorStyleLabel': 'Mount',
    'builder.modular.doorStyleOverlay': 'Overlay',
    'builder.modular.doorStyleInset': 'Inset',
    'builder.modular.drawerCountLabel': 'Drawer count',
    'builder.modular.hasHandles': 'Include pulls',
    'builder.modular.summary.openEmpty': 'Open',
    'builder.modular.summary.openShelves': 'Open · {count} sh.',
    'builder.modular.summary.openRail': 'Hanging rail',
    'builder.modular.summary.door1': '1 Door',
    'builder.modular.summary.door2': '2 Doors',
    'builder.modular.summary.drawers': '{count} Drawers',
    'builder.modular.splitContainerHint': 'Split group ({count} sub-bays). Select a child bay or merge it.',
    'builder.tab.metaSimple': 'General',
    'builder.kind.box': 'Rectangular board',
    'builder.kind.cylinder': 'Bar / Cylindrical leg',
    'builder.kind.stadium': 'Capsule tabletop',
    'builder.kind.arc_band': 'Curved apron / panel',
    'builder.kind.polygon': 'Polygon with holes',
    'builder.kind.revolve': 'Turned part (Revolve)',
    'builder.kind.sweep': 'Swept profile (Sweep)',
    'builder.kind.blend': '3D Transition (Blend)',
    'builder.kind.advancedGroup': 'Advanced shapes',
    'builder.role.panel': 'Cut board (included in Nesting)',
    'builder.role.trim': 'Slat / Molding',
    'builder.role.hardware': 'Hardware / Metal frame',
    'builder.role.fixture': 'Accessory / Stone top',
    'builder.simple.partName': 'Part name',
    'builder.simple.thicknessTitle': 'Quick thickness',
    'builder.simple.linkThickness': 'General thickness',
    'builder.simple.edgeBandingTitle': 'Quick edge banding (2D Nesting)',
    'builder.simple.edge.none': 'No edging',
    'builder.simple.edge.front_2mm': 'Front only (2 mm)',
    'builder.simple.edge.front_2mm_3_045mm': 'Front 2 mm + 3×0.45 mm',
    'builder.simple.edge.all_2mm': '4 edges (2 mm)',
    'builder.simple.placementTitle': 'Size & anchoring',
    'builder.simple.axisX': 'Width (X)',
    'builder.simple.axisY': 'Depth (Y)',
    'builder.simple.axisZ': 'Height (Z)',
    'builder.simple.anchor.x.start': 'Left',
    'builder.simple.anchor.x.center': 'Center',
    'builder.simple.anchor.x.end': 'Right',
    'builder.simple.anchor.x.stretch_inner': 'Between sides',
    'builder.simple.anchor.x.stretch_full': 'Full width',
    'builder.simple.anchor.y.start': 'Front',
    'builder.simple.anchor.y.center': 'Center',
    'builder.simple.anchor.y.end': 'Back',
    'builder.simple.anchor.y.stretch_inner': 'Interior',
    'builder.simple.anchor.y.stretch_full': 'Full depth',
    'builder.simple.anchor.z.start': 'Floor',
    'builder.simple.anchor.z.center': 'Center',
    'builder.simple.anchor.z.end': 'Top',
    'builder.simple.anchor.z.stretch_inner': 'Interior',
    'builder.simple.anchor.z.stretch_full': 'Full height',
    'builder.simple.sizeLabel': 'Size',
    'builder.simple.offsetLabel': 'Margin',
    'builder.simple.centerOffsetLabel': 'Shift',
    'builder.simple.clearanceLabel': 'Clearance',
    'builder.simple.overhangLabel': 'Overhang / Margin',
    'builder.simple.diameterLabel': 'Diameter',
    'builder.simple.orientationLabel': 'Orientation',
    'builder.simple.axisZVert': 'Vertical (Z)',
    'builder.simple.axisXHoriz': 'Horizontal width (X)',
    'builder.simple.axisYHoriz': 'Horizontal depth (Y)',
    'builder.simple.lengthAxis': 'Bar length',
    'builder.simple.centerPos': 'Center position',
    'builder.simple.repeatToggle': 'Repeat this part',
    'builder.simple.repeatAxis': 'Repeat axis',
    'builder.simple.repeatCount': 'Count',
    'builder.simple.repeatCountFixed': 'Fixed',
    'builder.simple.repeatCountParam': 'Parameter',
    'builder.simple.repeatModeDistribute': 'Distribute evenly',
    'builder.simple.repeatModeFixedStep': 'Every fixed step',
    'builder.simple.repeatSpanInner': 'Inner span',
    'builder.simple.repeatSpanFull': 'Full span',
    'builder.simple.repeatStartMargin': 'Start margin',
    'builder.simple.repeatEndMargin': 'End margin',
    'builder.simple.repeatStep': 'Step every',
    'builder.simple.repeatControlledHint': 'Position along this axis is controlled by Repeat.',
    'builder.simple.advancedFormulaTitle': 'Custom formula placement',
    'builder.simple.advancedFormulaBody':
      'This part uses custom expressions that do not match a standard anchor.',
    'builder.simple.openExpertBtn': 'Edit in Expert Mode',
    'builder.simple.convertAnchorBtn': 'Convert to visual anchor',
    'builder.simple.advancedRepeatTitle': 'Advanced formula repeat block',
    'builder.simple.advancedRepeatBody':
      'This repeat block uses custom variables or multiple child parts. Switch to Expert Mode to edit it.',
    'builder.simple.advancedShapeTitle': 'Advanced B-Rep geometry',
    'builder.simple.advancedShapeBody':
      'This advanced shape is edited in detail from Expert Mode.',
    'builder.simple.expertHintParams':
      'Clamping rules and global formula variables are available in Expert Mode.',
    'topbar.mode.furniture': 'Furniture',
    'topbar.mode.room': 'Room',
    'topbar.modeLabel': 'Workspace mode',
    'room.title': 'Room Composer',
    'room.tab.furniture': 'Furniture',
    'room.tab.envelope': 'Room / Walls',
    'room.tab.alerts': 'Alerts',
    'room.statusValid': 'Valid layout · No collisions or blocked clearances',
    'room.statusCollisions': '{count} collision(s)',
    'room.statusCirculations': '{count} clearance(s) < {min} m',
    'room.addFurniture': 'Add furniture',
    'room.furnitureListTitle': 'Furniture in room ({count})',
    'room.furnitureEmpty': 'No furniture in this room yet. Click "Add furniture" to place native or custom templates.',
    'room.selectedTitle': 'Selected furniture',
    'room.selectHint': 'Select a furniture item from the list or click directly in the 3D viewport.',
    'room.instanceName': 'Instance name',
    'room.posX': 'Position X',
    'room.posY': 'Position Y',
    'room.posZ': 'Elevation Z',
    'room.rotation': 'Z Rotation (°)',
    'room.rotateLeft': '-90°',
    'room.rotateRight': '+90°',
    'room.snapTitle': 'Snap & quick alignment',
    'room.snapEnabled': 'Magnetic snap enabled (walls, corners & furniture)',
    'room.snapWallN': 'Wall N',
    'room.snapWallS': 'Wall S',
    'room.snapWallE': 'Wall E',
    'room.snapWallW': 'Wall W',
    'room.centerItem': 'Center',
    'room.duplicate': 'Duplicate',
    'room.delete': 'Delete',
    'room.quickParamsTitle': 'Quick furniture parameters',
    'room.quickMaterialsTitle': 'Quick finishes',
    'room.editInSingleMode': 'Open in single editor',
    'room.envelopeTitle': 'Room envelope',
    'room.roomName': 'Room name',
    'room.width': 'Interior width (X)',
    'room.depth': 'Interior depth (Y)',
    'room.ceilingHeight': 'Ceiling height (Z)',
    'room.wallThickness': 'Wall thickness',
    'room.minCirculation': 'Min. circulation (accessibility)',
    'room.wallsTitle': 'Perimeter walls',
    'room.wall.north': 'North (+Y)',
    'room.wall.south': 'South (-Y)',
    'room.wall.east': 'East (+X)',
    'room.wall.west': 'West (-X)',
    'room.openingsTitle': 'Doors & windows',
    'room.addDoor': '+ Door',
    'room.addWindow': '+ Window',
    'room.openingsEmpty': 'No doors or windows defined.',
    'room.opening.door': 'Door',
    'room.opening.window': 'Window',
    'room.opening.wall': 'Wall',
    'room.opening.offset': 'Offset',
    'room.opening.width': 'Width',
    'room.opening.height': 'Height',
    'room.opening.sill': 'Sill height',
    'room.opening.swingDir': 'Swing',
    'room.opening.inward': 'Inward',
    'room.opening.outward': 'Outward',
    'room.opening.hinge': 'Hinge',
    'room.opening.hingeLeft': 'Left',
    'room.opening.hingeRight': 'Right',
    'room.opening.angle': 'Angle (°)',
    'room.presetsTitle': 'Quick starter rooms',
    'room.preset.office': 'Office',
    'room.preset.kitchen': 'Kitchen',
    'room.preset.bath': 'Bathroom',
    'room.preset.bedroom': 'Bedroom',
    'room.preset.reception': 'Reception',
    'room.preset.empty': 'Empty room',
    'room.autoLayoutBtn': 'Auto-layout',
    'room.autoLayoutTitle':
      'Deterministically arranges furniture against clear walls respecting doors, windows, and circulation (100% offline)',
    'room.autoLayoutImproved':
      'Auto-laid out: collisions {beforeCol} → {afterCol} · clearances {beforeCirc} → {afterCirc}',
    'room.autoLayoutClean':
      'Layout optimized ({moved} piece(s)) · Zero collisions or alerts.',
    'room.autoLayoutNoChange':
      'Current layout is already the cleanest fit for this room.',
    'room.autoLayoutUndoBtn': 'Undo',
    'topbar.undo': 'Undo',
    'topbar.redo': 'Redo',
    'topbar.undoTitle': 'Undo (Ctrl+Z)',
    'topbar.redoTitle': 'Redo (Ctrl+Y / Ctrl+Shift+Z)',
    'room.alertsTitle': 'Live spatial validation',
    'room.alertsAllClear': 'No collisions or blocked clearances. Meets the {min} m minimum circulation width.',
    'room.alertsCollisionsTitle': 'Collisions detected ({count})',
    'room.alertsCirculationsTitle': 'Tight clearances < {min} m ({count})',
    'room.alert.furnFurn': 'Furniture–furniture collision: {a} & {b} (overlap {pen})',
    'room.alert.furnWall': 'Wall collision ({wall}): {a} protrudes {pen}',
    'room.alert.furnCeiling': 'Ceiling collision: {a} exceeds height by {pen}',
    'room.alert.doorSwing': 'Door swing conflict ({wall}): {a} intrudes {pen}',
    'room.alert.circFurn': 'Narrow walkway between {a} & {b}: {gap} < {req}',
    'room.alert.circWall': 'Narrow walkway between {a} & {wall} wall: {gap} < {req}',
    'room.alert.circDoor': 'Blocked door access ({wall}) by {a}: {gap} < {req}',
    'room.metricsArea': 'Total area',
    'room.metricsOccupied': 'Occupancy',
    'room.metricsFree': 'Free area',
    'room.hud.wallsLabel': 'Walls',
    'room.hud.wallsTranslucent': 'Translucent',
    'room.hud.wallsCutaway': 'Cutaway',
    'room.hud.wallsSolid': 'Solid',
    'room.hud.dimensions': 'Dimensions',
    'room.hud.clickSelectHint': 'Drag any furniture on the 3D floor to move with snap · Click to select',
    'room.hud.draggingHint': 'Dragging on XY floor (live magnetic snap)',
    'room.catalogPickerTitle': 'Add furniture to room',
    'room.catalogPickerSelect': 'Add to room',
    'topbar.exportRoom': 'Export Room',
    'room.exportBtn': 'Export Room (.zip)',
    'room.export.title': 'Export Complete Room (Batch .zip)',
    'room.export.subtitle':
      'Generate 100% client-side full bundle: Revit 2024–2027 scripts, unified GLB/IFC4 scene, SVG/DXF floorplan, and consolidated BOM/2D Nesting.',
    'room.export.close': 'Close room export',
    'room.export.tabBundle': '.ZIP Bundle & Scene',
    'room.export.tabProduction': 'BOM, Nesting & Budget',
    'room.export.zipTitle': 'Complete Room Bundle (.zip)',
    'room.export.zipDesc':
      '{count} individual .py script(s) + Revit master script + unified .glb & .ifc scene + .svg/.dxf floorplan + consolidated BOM & 2D cutting plan + manifest.',
    'room.export.zipButton': 'Download complete bundle (.zip)',
    'room.export.generating': 'Generating...',
    'room.export.zipSuccess': '.zip bundle generated ({files} files · {kb} KB).',
    'room.export.error': 'Could not generate the room export.',
    'room.export.validationWarning':
      'Notice: room has {collisions} collision(s) and {circulations} clearance alert(s). Export remains available and status is recorded in room_manifest.json.',
    'room.export.individualTitle': 'Individual room downloads',
    'room.export.dlSvg': 'Architectural Floorplan (.svg)',
    'room.export.dlSvgSub': 'Walls, door swings, dimensions & furniture',
    'room.export.dlDxf': 'CAD Plan / 3D (.dxf)',
    'room.export.dlDxfSub': 'Layered AutoCAD R12 (meters)',
    'room.export.dlGlb': 'Unified 3D Scene (.glb)',
    'room.export.dlGlbSub': 'Walls + PBR furniture (Blender/Rhino)',
    'room.export.dlIfc': 'OpenBIM IFC4 (.ifc)',
    'room.export.dlIfcSub': 'IfcSpace + walls + furniture',
    'room.export.dlRevitMaster': 'Revit Master Script (.py)',
    'room.export.dlRevitMasterSub': 'Auto-placement & rotation in .rvt project',
    'room.export.dlBomCsv': 'Consolidated BOM (.csv)',
    'room.export.dlBomCsvSub': 'Global cut-list summed across furniture',
    'room.export.dlNestingCsv': 'Cutting Plan CSV (.csv)',
    'room.export.dlNestingCsvSub': 'Cut coordinates + budget breakdown',
    'room.export.dlNestingSvg': 'Cutting Plan SVG (.svg)',
    'room.export.dlNestingSvgSub': 'Optimized 2D sheets with edge banding',
    'room.export.manifestTitle': 'Included furniture & scripts ({count})',
    'room.export.colCode': 'Code',
    'room.export.colName': 'Furniture',
    'room.export.colCoords': 'Coordinates (X, Y, Z / Rot)',
    'room.export.colScript': 'Revit Script (.py)',
    'room.export.floorplanPreviewToggle': 'Architectural floorplan preview (.svg)',
    'room.export.emptyRoom': 'No compiled furniture in the room yet. You can still export the architectural envelope.',
    'room.export.kpiPieces': 'BOM Pieces',
    'room.export.kpiSheets': '2D Sheets',
    'room.export.kpiYield': 'Board Yield',
    'room.export.kpiEdgeBand': 'Edge Banding',
    'room.export.kpiBudget': 'Est. Budget',
    'room.export.perFurnitureTitle': 'Breakdown by furniture',
    'room.export.boardGroupsTitle': 'Consolidated boards by material & thickness',
    'room.export.noPanels': 'No active carpentry panels to optimize.',
    'room.export.hardwareTitle': 'Consolidated room hardware',
    'room.export.noHardware': 'No hardware items detected in current furniture.',
    'room.export.costTitle': 'Consolidated budget summary',
    'room.export.costBoards': 'Boards / Commercial Sheets',
    'room.export.costEdgeBand': 'Edge Banding (incl. waste)',
    'room.export.costHardware': 'Hardware',
    'room.export.costOverhead': 'Labor / overhead ({pct}%)',
    'room.export.costGrandTotal': 'Estimated room total',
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
