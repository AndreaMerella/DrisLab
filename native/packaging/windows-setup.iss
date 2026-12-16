; NOKT for Windows: the VST3 plugin into the shared VST3 folder, the app into Program Files.
#ifndef SrcDir
  #define SrcDir "..\..\dist\NOKT"
#endif
[Setup]
AppId={{6C1C9E1A-4F0B-4E8E-9C61-5E2B0D7A1F3B}
AppName=NOKT
AppVersion=1.0
AppPublisher=NOKT
DefaultDirName={autopf}\NOKT
DefaultGroupName=NOKT
DisableProgramGroupPage=yes
OutputBaseFilename=NOKT Setup
Compression=lzma2
SolidCompression=yes
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
PrivilegesRequired=admin
WizardStyle=modern

[Types]
Name: "full"; Description: "Plugin and app"
Name: "custom"; Description: "Choose"; Flags: iscustom

[Components]
Name: "vst3"; Description: "VST3 plugin (for your DAW)"; Types: full
Name: "app"; Description: "NOKT app (no DAW needed)"; Types: full

[Files]
Source: "{#SrcDir}\NOKT.vst3\*"; DestDir: "{commoncf64}\VST3\NOKT.vst3"; Components: vst3; Flags: recursesubdirs createallsubdirs ignoreversion
Source: "{#SrcDir}\NOKT.exe"; DestDir: "{app}"; Components: app; Flags: ignoreversion
Source: "{#SrcDir}\dris-render.exe"; DestDir: "{app}"; Components: app; Flags: ignoreversion
Source: "{#SrcDir}\INSTALL.txt"; DestDir: "{app}"; DestName: "NOKT guide.txt"; Flags: ignoreversion

[Icons]
Name: "{group}\NOKT"; Filename: "{app}\NOKT.exe"; Components: app
Name: "{autodesktop}\NOKT"; Filename: "{app}\NOKT.exe"; Components: app; Tasks: desktopicon

[Tasks]
Name: "desktopicon"; Description: "Desktop shortcut"; Components: app

[Run]
Filename: "{app}\NOKT.exe"; Description: "Open NOKT now"; Components: app; Flags: postinstall nowait skipifsilent
