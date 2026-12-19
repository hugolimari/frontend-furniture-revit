# KubicBIM Native Revit Connector (`revit-addin/`)

Add-in nativo en **C#** para **Autodesk Revit 2024, 2025, 2026 y 2027** (**cero dependencia de pyRevit**).

Arranca automáticamente al abrir Revit (`IExternalApplication.OnStartup`), expone el mismo protocolo loopback **Cero-RCE** (`127.0.0.1:48621–48625`) que el puente pyRevit, soporta **vinculación en 1 clic (`POST /api/v1/pair`) sin copiar tokens**, persiste el token cifrado por usuario con **Windows DPAPI** y **auto-detecta plantillas `.rft`** en español e inglés.

---

## Estructura de la Solución

| Proyecto | Target | Rol |
| :--- | :--- | :--- |
| `src/KubicBim.Protocol` | `net48;net8.0` | Contratos `ModelIR`, validador estricto Cero-RCE, servidor `LoopbackHttpServer`, config DPAPI y auto-detección `.rft`. |
| `src/KubicBim.RevitKernel` | `net48` (R24) / `net8.0-windows` (R25–R27) | Núcleo geométrico estático sobre `RevitAPI.dll` (8 primitivas B-Rep, rotaciones, vacíos booleanos, materiales, MEP, Shared Params, multi-tipo). Reutilizable en futuros workers headless (APS). |
| `src/KubicBim.RevitAddin` | `net48` (R24) / `net8.0-windows` (R25–R27) | `IExternalApplication`, Ribbon tab **KubicBIM**, `ExternalEvent` thread-safe, `TaskDialog` de vinculación con código de 6 dígitos y comprobador silencioso de actualizaciones. |
| `tests/KubicBim.Protocol.Tests` | `net8.0` (xUnit) | Pruebas automatizadas del validador Cero-RCE, descubrimiento `.rft`, CORS, emparejamiento y servidor HTTP (sin necesidad de Revit). |
| `installer/KubicBimConnector.iss` | Inno Setup 6 | Instalador `KubicBIM-Revit-Connector-Setup.exe` que detecta Revit 2024–2027 automáticamente e instala los binarios + `.addin` en `%ProgramData%\Autodesk\Revit\Addins\202X\`. |

---

## Compilación Local (requiere .NET 8 SDK, sin necesidad de tener Revit instalado)

Las referencias de la API de Revit se resuelven automáticamente vía NuGet (`Nice3point.Revit.Api.RevitAPI` y `RevitAPIUI`):

```powershell
cd revit-addin

# 1. Correr pruebas unitarias (xUnit)
dotnet test tests/KubicBim.Protocol.Tests/KubicBim.Protocol.Tests.csproj -c Release

# 2. Compilar para cada versión de Revit (2024 usa net48, 2025-2027 usan net8.0-windows)
foreach ($ver in @("2024", "2025", "2026", "2027")) {
  dotnet build src/KubicBim.RevitAddin/KubicBim.RevitAddin.csproj -c Release -p:RevitVersion=$ver -o "artifacts/$ver"
}

# 3. Generar instalador Windows (.exe) con Inno Setup 6
& "C:\Program Files (x86)\Inno Setup 6\ISCC.exe" installer\KubicBimConnector.iss
```

## Compilación y Empaquetado Automático en GitHub Actions

El workflow [`.github/workflows/revit-addin.yml`](../.github/workflows/revit-addin.yml) compila automáticamente las 4 versiones (Revit 2024–2027), ejecuta `dotnet test`, genera `KubicBIM-Revit-Connector-Setup-1.1.0.exe` y publica `latest.json`.

## Firma Digital (Recomendado para Producción)

Para evitar advertencias de Windows SmartScreen y el diálogo *"Always Load"* de Revit:
1. Firma las DLLs (`KubicBim.RevitAddin.dll`, `KubicBim.RevitKernel.dll`, `KubicBim.Protocol.dll`) antes de invocar `ISCC.exe`.
2. Descomenta `SignTool=...` en `installer/KubicBimConnector.iss` usando tu certificado Authenticode o **Azure Trusted Signing**.
