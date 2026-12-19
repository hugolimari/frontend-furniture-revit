# MuebleGen Live Bridge (`revit-bridge/`)

Subproyecto desacoplado de integración local **Web ↔ Autodesk Revit 2024–2027** para **"Enviar a Revit en 1 clic"** mediante **JSON `ModelIR` validado** (sin copiar/pegar scripts `.py`).

> **100 % opcional:** La aplicación web MuebleGen sigue funcionando completamente offline en el navegador y conserva intacta la descarga tradicional de `.py` cuando este puente no está instalado o está apagado.

---

## Arquitectura y Seguridad (Cero RCE)

1. **Solo Loopback (`127.0.0.1`):** El servidor HTTP se enlaza exclusivamente a `127.0.0.1:<puerto>` (por defecto `48621`), nunca a `0.0.0.0`.
2. **Cero RCE por diseño:** El puente **nunca** recibe ni ejecuta código Python, comandos de shell ni `eval`/`exec` por red.
   - Toda petición `POST /api/v1/send` debe cumplir estrictamente el esquema versionado [`protocol/bridge_v1.schema.json`](protocol/bridge_v1.schema.json) (listas blancas de campos, primitivas, categorías `BuiltInCategory`, tolerancias B-Rep `>= 0.003 m`, nombres Revit seguros y límite máximo de `2 MB`).
   - La geometría y parámetros se construyen con el kernel estático embebido localmente en [`revit_kernel.py`](MuebleGenBridge.extension/lib/mueblegen_bridge/revit_kernel.py).
3. **Autenticación por token de sesión local:** Cada vez que inicias el puente en Revit, genera un token aleatorio de 48 caracteres hexadecimales (`os.urandom(24)`) validado en tiempo constante (`X-MuebleGen-Token`).
4. **CORS estrictamente restringido:** Solo acepta peticiones desde los orígenes configurados en `allowedOrigins` (por defecto `http://localhost:5173`, `http://127.0.0.1:5173`, `http://localhost:4173`, `http://127.0.0.1:4173`, `http://localhost:3000`, `http://127.0.0.1:3000`). Jamás devuelve `Access-Control-Allow-Origin: *`.
5. **Hilo seguro de Revit (`ExternalEvent`):** El servidor HTTP corre en un hilo daemon y despacha las operaciones al hilo principal de UI de Revit mediante `IExternalEventHandler` + `ExternalEvent`.

---

## Requisitos

- **Autodesk Revit 2024, 2025, 2026 o 2027** (Windows 64-bit).
- **pyRevit** instalado con motor **IronPython 2.7** (`#! python2`).

---

## Instalación en pyRevit (1 clic)

### Opción rápida (recomendada para usuarios finales)
1. Descarga **`KubicBIM-Revit-Bridge.zip`** (desde el botón **Descargar conector Revit (.zip)** en KubicBIM Web, o genéralo con `npm run package:bridge`).
2. Descomprime y haz doble clic en **`Instalar_KubicBIM_Bridge.bat`**.
3. Abre Revit (o pulsa **pyRevit → Reload**). Aparecerá la pestaña **MuebleGen → MuebleGen Live Bridge**.

### Opción desarrollador (directo desde el repo)
1. Abre **Revit 2024–2027** y ve a la pestaña **pyRevit → Settings**.
2. En la sección **Custom Extension Directories**, añade la carpeta que contiene `MuebleGenBridge.extension`, es decir:
   ```text
   <ruta-del-repo>/revit-bridge
   ```
3. Haz clic en **Save Settings and Reload** (o pulsa **pyRevit → Reload**).

> ¿Quieres un conector **sin pyRevit** con instalador `.exe` nativo en C#? Revisa [`../revit-addin/README.md`](../revit-addin/README.md).

---

## Uso Diario (sin copiar tokens ni rutas `.rft`)

1. En Revit pulsa **MuebleGen → MuebleGen Live Bridge** (arranca en `127.0.0.1:48621` con salto automático `48621–48625` y **auto-detecta la plantilla `.rft`** en español o inglés).
2. Pulsa **Abrir KubicBIM Web ya conectado** — o bien, desde KubicBIM Web pulsa **Conectar → Vincular con Revit** y acepta el aviso de verificación de 6 dígitos en Revit (`POST /api/v1/pair`).
3. Pulsa **Enviar a Revit**: el destino se detecta automáticamente según el documento abierto (`.rfa` o `.rvt`).

---

## Configuración Avanzada

Al guardar ajustes desde el puente se crea `%APPDATA%\MuebleGen\revit_bridge_config.json`:

```json
{
  "port": 48621,
  "allowedOrigins": [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
    "http://127.0.0.1:4173",
    "https://tu-dominio-mueblegen.example.com"
  ],
  "defaultRftPath": "C:\\ProgramData\\Autodesk\\RVT 2027\\Family Templates\\Spanish\\Mobiliario métrico.rft",
  "categoryRftPaths": {
    "OST_Furniture": "C:\\ProgramData\\Autodesk\\RVT 2027\\Family Templates\\Spanish\\Mobiliario métrico.rft",
    "OST_Casework": "C:\\ProgramData\\Autodesk\\RVT 2027\\Family Templates\\Spanish\\Muebles de obra métricos.rft",
    "OST_PlumbingFixtures": "C:\\ProgramData\\Autodesk\\RVT 2027\\Family Templates\\Spanish\\Aparato sanitario métrico.rft"
  },
  "defaultSaveDirectory": "C:\\Users\\TuUsuario\\Documents\\MuebleGen_Families",
  "requestTimeoutSeconds": 45
}
```

> Si sirves MuebleGen Web desde HTTPS (por ejemplo GitHub Pages o dominio corporativo), añade ese origen exacto a `allowedOrigins`. El puente responde automáticamente con `Access-Control-Allow-Private-Network: true` únicamente para orígenes autorizados.

---

## Protocolo HTTP v1

| Método | Ruta | Auth | Descripción |
| :--- | :--- | :---: | :--- |
| `OPTIONS` | `/api/v1/*` | No | Preflight CORS restringido a `allowedOrigins` + `Access-Control-Allow-Private-Network`. |
| `GET` | `/api/v1/health` | Opcional | Estado del puente (`authenticated`, `pairingSupported`, versión/documento activo y `.rft` auto-detectada). |
| `POST` | `/api/v1/pair` | **Confirmación en Revit** | Muestra un diálogo nativo con código de 6 dígitos en Revit y entrega el token de sesión al origen autorizado (cero copiar/pegar). |
| `POST` | `/api/v1/send` | **Sí** (`X-MuebleGen-Token`) | Valida `BridgeSendRequestV1` contra esquema (8 primitivas, rotaciones, vacíos) y ejecuta la acción en Revit. |

---

## Simulador Local y Pruebas (Sin Revit)

Para probar el flujo completo desde el navegador en un equipo sin Revit:

```bash
python revit-bridge/mock_bridge.py --doc-type project
```

Para correr la batería automatizada de pruebas (protocolo, cero-RCE, pairing, auto-`.rft`, CORS y servidor HTTP):

```bash
python -m unittest discover -s revit-bridge/tests -v
```
