; Установник для Windows (Inno Setup 6). Ставить лише для поточного користувача, тому пароль адміністратора не потрібен.
; Збірка: iscc /DAppVer=2.0 packaging\setup.iss — чекає на "Training Trade.exe" у dist\win
[Setup]
AppId={{6E0B7A52-3C1D-4B7E-9C55-7A1D0F2B8E34}
AppName=Training Trade
AppVersion={#AppVer}
AppPublisher=Training Trade
AppPublisherURL=https://github.com/vityasharnenkov-dev/trading_trade
VersionInfoVersion={#AppVer}
DefaultDirName={localappdata}\Programs\Training Trade
DefaultGroupName=Training Trade
PrivilegesRequired=lowest
DisableProgramGroupPage=yes
DisableDirPage=auto
ArchitecturesAllowed=x64compatible
MinVersion=10.0
WizardStyle=modern
SetupIconFile=icon.ico
UninstallDisplayIcon={app}\Training Trade.exe
UninstallDisplayName=Training Trade
OutputDir=..\dist
OutputBaseFilename=Training-Trade-Setup
Compression=lzma2/max
SolidCompression=yes
CloseApplications=no

[Languages]
Name: "uk"; MessagesFile: "compiler:Languages\Ukrainian.isl"

[Tasks]
Name: "desktopicon"; Description: "Створити ярлик на робочому столі"

[Files]
Source: "..\dist\win\Training Trade.exe"; DestDir: "{app}"; Flags: ignoreversion

[Icons]
Name: "{autoprograms}\Training Trade"; Filename: "{app}\Training Trade.exe"
Name: "{autodesktop}\Training Trade"; Filename: "{app}\Training Trade.exe"; Tasks: desktopicon

[Run]
Filename: "{app}\Training Trade.exe"; Description: "Відкрити Training Trade"; Flags: nowait postinstall skipifsilent

[UninstallDelete]
Type: filesandordirs; Name: "{userappdata}\TrainingTrade\bin"
Type: filesandordirs; Name: "{userappdata}\TrainingTrade\live"

[Code]
procedure StopApp;
var R: Integer;
begin
  Exec(ExpandConstant('{sys}\taskkill.exe'), '/F /IM "Training Trade.exe"', '', SW_HIDE, ewWaitUntilTerminated, R);
  Sleep(500);
end;

function PrepareToInstall(var NeedsRestart: Boolean): String;
begin
  StopApp;
  Result := '';
end;

procedure CurUninstallStepChanged(S: TUninstallStep);
begin
  if S = usUninstall then StopApp;
  if (S = usPostUninstall) and DirExists(ExpandConstant('{userappdata}\TrainingTrade\history')) then
    if SuppressibleMsgBox('Видалити й завантажену історію свічок? Якщо плануєте встановити програму знову, залиште її.', mbConfirmation, MB_YESNO or MB_DEFBUTTON2, IDNO) = IDYES then
      DelTree(ExpandConstant('{userappdata}\TrainingTrade'), True, True, True);
end;
