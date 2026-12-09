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

## Instalación en pyRevit (Paso a Paso)

1. Abre **Revit 2024–2027** y ve a la pestaña **pyRevit → Settings**.
2. En la sección **Custom Extension Directories**, añade la carpeta que contiene `MuebleGenBridge.extension`, es decir:
   ```text
   <ruta-del-repo>/revit-bridge
   ```
3. Haz clic en **Save Settings and Reload** (o pulsa **pyRevit → Reload**).
4. Aparecerá una nueva pestaña **MuebleGen** en la cinta de Revit con el botón **MuebleGen Live Bridge**.

---

## Uso Diario

### 1. Iniciar el puente en Revit
1. Haz clic en **MuebleGen → MuebleGen Live Bridge**.
2. El puente inicia en `http://127.0.0.1:48621` y **copia automáticamente el token de sesión** al portapapeles.
3. *(Opcional)* Si deseas crear familias desde `.rft` y cargarlas en un proyecto `.rvt`, vuelve a hacer clic en **MuebleGen Live Bridge → Seleccionar plantilla .rft por defecto**.

### 2. Conectar desde MuebleGen Web
1. Abre MuebleGen Web y haz clic en el indicador **Bridge** en la barra superior (o abre **Exportar .py**).
2. En la sección **Puente Directo Revit (1 clic)**, pega el token de sesión, verifica el puerto (`48621`) y pulsa **Conectar**.
3. El indicador cambiará a **Conectado** mostrando la versión de Revit y el documento activo (`.rfa` o `.rvt`).

### 3. Acciones soportadas en 1 clic
- **`generate_active_rfa` (Generar en `.rfa` activo):** Genera sólidos, parámetros de material (`Mat_*`), Reference Planes fuertes (`MG_Ref_*`), líneas simbólicas 2D, conectores MEP, Shared Parameters y variantes Multi-Tipo en la familia `.rfa`/`.rft` abierta en Revit.
- **`create_and_load_rvt` (Crear desde `.rft` y cargar en `.rvt`):** Crea una familia nueva en segundo plano a partir de tu `.rft` métrica configurada, genera toda la geometría y metadatos, guarda el archivo `.rfa` en tu carpeta de familias y lo carga/actualiza en el proyecto `.rvt` activo mediante `LoadFamily` + `IFamilyLoadOptions`.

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
| `OPTIONS` | `/api/v1/*` | No | Preflight CORS restringido a `allowedOrigins`. |
| `GET` | `/api/v1/health` | Opcional | Estado del puente (`authenticated: true` + versión/documento activo solo si el token es válido). |
| `POST` | `/api/v1/send` | **Sí** (`X-MuebleGen-Token`) | Valida `BridgeSendRequestV1` contra esquema y ejecuta la acción en Revit. |

---

## Pruebas Automatizadas del Receptor

Las pruebas del validador, seguridad (cero RCE, token, CORS) y servidor HTTP corren sin necesidad de tener Revit abierto:

```bash
python -m unittest discover -s revit-bridge/tests -v
```
