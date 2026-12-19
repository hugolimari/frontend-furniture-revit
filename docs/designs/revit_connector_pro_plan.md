# Plan de Implementación Profesional — Conector Web ↔ Autodesk Revit (Fases 1 y 2)

> **Estado:** `[x] Fase 1 Implementada y verificada` · `[x] Fase 2 Implementada (solución C# + xUnit + Inno Setup + CI Windows)` · `[ ] Fase 3 (Cloud APS — opcional / futura)`

---

## Principio de Diseño (Cero Fricción para el Arquitecto)

El usuario final nunca debería tener que clonar un repositorio, copiar tokens de 48 caracteres, configurar directorios internos ni escribir rutas manuales a plantillas `.rft`.

### Fase 1 — UX Simplificada y Distribución Limpia (sobre `revit-bridge/` + Web)

1. **Auto-detección de plantillas `.rft` (`revit_kernel.py`):**
   - Inspecciona `Application.FamilyTemplatePath` y `C:\ProgramData\Autodesk\RVT 2024..2027\Family Templates\{Spanish,English,...}`.
   - Prioriza plantilla por categoría (`OST_Furniture`, `OST_Casework`, `OST_PlumbingFixtures`, `OST_GenericModel`) en español e inglés con fallback automático a `Modelo genérico métrico.rft` / `Metric Generic Model.rft`.
2. **Paridad geométrica completa en el puente (`protocol.py` + `revit_kernel.py`):**
   - Soporte de las 8 primitivas `ModelIR` (`box`, `cylinder`, `polygon`, `stadium`, `arc_band`, `revolve`, `sweep`, `blend`), rotaciones 3D `ZYX` (`rotation`/`pivot`) y vacíos booleanos (`isVoid`/`cutTargetIds`).
3. **Emparejamiento en 1 clic sin copiar tokens (`POST /api/v1/pair` + `#bridge-pair`):**
   - Desde la web: botón **“Vincular con Revit”** muestra un código visual de 6 dígitos y dispara un `TaskDialog` nativo en Revit para aprobar la conexión.
   - Desde Revit: botón **“Abrir KubicBIM Web ya conectado”** abre la web con `#bridge-pair=<token>&port=<port>`, que la web consume y borra inmediatamente del historial vía `history.replaceState`.
4. **Destino automático y sonda multi-puerto (`48621–48625`):**
   - `resolveAutoBridgeAction()` selecciona automáticamente `generate_active_rfa` si Revit tiene un `.rfa` abierto o `create_and_load_rvt` si tiene un `.rvt`.
   - `discoverLocalBridge()` escanea `48621–48625` si el puerto por defecto está ocupado por otra instancia de Revit.
5. **Empaquetado descargable directo desde la web:**
   - `npm run package:bridge` genera `public/downloads/KubicBIM-Revit-Bridge.zip` (limpio, sin `__pycache__`) con `Instalar_KubicBIM_Bridge.bat` + `install_pyrevit_bridge.ps1` (copia automática a `%APPDATA%\pyRevit\Extensions\`).
   - Tarjeta guiada en 2 pasos en `ExportModal.tsx` cuando el conector está apagado.
   - Simulador offline (`revit-bridge/mock_bridge.py`) para probar todo el flujo en equipos sin Revit.

---

### Fase 2 — Add-in Nativo de Revit en C# + Instalador `.exe` (`revit-addin/`)

Elimina completamente la dependencia de **pyRevit** e **IronPython 2.7**:

1. **`KubicBim.Protocol` (`net48;net8.0`):**
   - Mismo contrato HTTP v1 (`127.0.0.1:48621–48625`, `/api/v1/health`, `/api/v1/pair`, `/api/v1/send`), validador estricto Cero-RCE, `LoopbackHttpServer`, auto-detección `.rft` y persistencia segura del token con **Windows DPAPI** (`ProtectedData`).
2. **`KubicBim.RevitKernel` (`net48` para Revit 2024 / `net8.0-windows` para Revit 2025–2027):**
   - Port completo en C# sobre `Nice3point.Revit.Api.RevitAPI`, desacoplado de `RevitAPIUI` para poder reutilizarse en futuros workers headless (Fase 3 APS).
3. **`KubicBim.RevitAddin`:**
   - `IExternalApplication` que arranca el conector automáticamente al iniciar Revit (`AutoStart`), añade la pestaña **KubicBIM** en la cinta de Revit, despacha tareas vía `ExternalEvent`, muestra el `TaskDialog` de vinculación y comprueba actualizaciones en segundo plano (`latest.json`).
4. **Instalador Windows + CI:**
   - `revit-addin/installer/KubicBimConnector.iss` (Inno Setup 6) detecta Revit 2024–2027 y despliega los binarios y `.addin` en `%ProgramData%\Autodesk\Revit\Addins\202X\`.
   - `.github/workflows/revit-addin.yml` compila las 4 versiones de Revit, corre xUnit (`KubicBim.Protocol.Tests`) y genera el `.exe` instalador automáticamente en `windows-latest`.
