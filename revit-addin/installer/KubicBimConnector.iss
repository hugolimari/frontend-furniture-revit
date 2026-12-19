; KubicBIM Live Connector for Autodesk Revit 2024-2027 (Inno Setup 6)
; Automatically detects installed Revit 2024..2027 versions and installs the matching
; .NET Framework 4.8 (Revit 2024) or .NET 8 (Revit 2025-2027) native Add-in.

#define MyAppName "KubicBIM Live Connector para Revit"
#define MyAppVersion "1.1.0"
#define MyAppPublisher "KubicBIM"
#define MyAppURL "https://kubicbim.example"

[Setup]
AppId={{9F6E24C7-8C12-4A4E-B69D-4F5A88D3E101}
AppName={#MyAppName}
AppVersion={#MyAppVersion}
AppPublisher={#MyAppPublisher}
AppPublisherURL={#MyAppURL}
AppSupportURL={#MyAppURL}
DefaultDirName={commonappdata}\Autodesk\Revit\Addins
DisableDirPage=yes
DisableProgramGroupPage=yes
PrivilegesRequired=admin
OutputDir=dist
OutputBaseFilename=KubicBIM-Revit-Connector-Setup-{#MyAppVersion}
Compression=lzma2/ultra64
SolidCompression=yes
WizardStyle=modern
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
; Uncomment in CI when Authenticode certificate is configured:
; SignTool=signtool sign /fd SHA256 /tr http://timestamp.digicert.com /td SHA256 $f

[Languages]
Name: "spanish"; MessagesFile: "compiler:Languages\Spanish.isl"
Name: "english"; MessagesFile: "compiler:Default.isl"

[Components]
Name: "revit2024"; Description: "Autodesk Revit 2024 (.NET 4.8)"; Types: full custom; Check: IsRevitInstalled('2024')
Name: "revit2025"; Description: "Autodesk Revit 2025 (.NET 8)"; Types: full custom; Check: IsRevitInstalled('2025')
Name: "revit2026"; Description: "Autodesk Revit 2026 (.NET 8)"; Types: full custom; Check: IsRevitInstalled('2026')
Name: "revit2027"; Description: "Autodesk Revit 2027 (.NET 8)"; Types: full custom; Check: IsRevitInstalled('2027')

[Files]
; Revit 2024
Source: "..\artifacts\2024\*"; DestDir: "{commonappdata}\Autodesk\Revit\Addins\2024\KubicBimConnector"; Flags: ignoreversion recursesubdirs createallsubdirs; Components: revit2024
Source: "..\manifests\KubicBim.RevitAddin.addin"; DestDir: "{commonappdata}\Autodesk\Revit\Addins\2024"; Flags: ignoreversion; Components: revit2024

; Revit 2025
Source: "..\artifacts\2025\*"; DestDir: "{commonappdata}\Autodesk\Revit\Addins\2025\KubicBimConnector"; Flags: ignoreversion recursesubdirs createallsubdirs; Components: revit2025
Source: "..\manifests\KubicBim.RevitAddin.addin"; DestDir: "{commonappdata}\Autodesk\Revit\Addins\2025"; Flags: ignoreversion; Components: revit2025

; Revit 2026
Source: "..\artifacts\2026\*"; DestDir: "{commonappdata}\Autodesk\Revit\Addins\2026\KubicBimConnector"; Flags: ignoreversion recursesubdirs createallsubdirs; Components: revit2026
Source: "..\manifests\KubicBim.RevitAddin.addin"; DestDir: "{commonappdata}\Autodesk\Revit\Addins\2026"; Flags: ignoreversion; Components: revit2026

; Revit 2027
Source: "..\artifacts\2027\*"; DestDir: "{commonappdata}\Autodesk\Revit\Addins\2027\KubicBimConnector"; Flags: ignoreversion recursesubdirs createallsubdirs; Components: revit2027
Source: "..\manifests\KubicBim.RevitAddin.addin"; DestDir: "{commonappdata}\Autodesk\Revit\Addins\2027"; Flags: ignoreversion; Components: revit2027

[Code]
function IsRevitInstalled(RevitYear: String): Boolean;
begin
  Result :=
    DirExists(ExpandConstant('{autopf}\Autodesk\Revit ' + RevitYear)) or
    DirExists(ExpandConstant('{commonappdata}\Autodesk\Revit\Addins\' + RevitYear)) or
    DirExists(ExpandConstant('{commonappdata}\Autodesk\RVT ' + RevitYear));
end;

function InitializeSetup(): Boolean;
begin
  Result := True;
  if not (IsRevitInstalled('2024') or IsRevitInstalled('2025') or IsRevitInstalled('2026') or IsRevitInstalled('2027')) then
  begin
    if MsgBox(
      'No se detectó Autodesk Revit 2024–2027 instalado en este equipo.' + #13#10 +
      '¿Deseas continuar de todos modos?',
      mbConfirmation, MB_YESNO
    ) = IDNO then
    begin
      Result := False;
    end;
  end;
end;
