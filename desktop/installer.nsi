Unicode true
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 32
!include "MUI2.nsh"
!include "FileFunc.nsh"
!include "x64.nsh"
!define UNKEY "Software\Microsoft\Windows\CurrentVersion\Uninstall\ChaoShiYuJi"
!define MUI_ICON "..\frontend\public\favicon.ico"
!define MUI_UNICON "..\frontend\public\favicon.ico"
Name "字里行间"
OutFile "..\release\windows\ZiLiHangJian-Setup-x64.exe"
InstallDir "$LOCALAPPDATA\Programs\ZiLiHangJian"
InstallDirRegKey HKCU "${UNKEY}" "InstallLocation"
VIProductVersion "0.2.4.0"
VIAddVersionKey "ProductName" "字里行间"
VIAddVersionKey "ProductVersion" "0.2.4"
VIAddVersionKey "FileDescription" "字里行间 Windows 安装程序"
VIAddVersionKey "FileVersion" "0.2.4"
VIAddVersionKey "LegalCopyright" "字里行间"
!define MUI_FINISHPAGE_RUN "$INSTDIR\ZiLiHangJian.exe"
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH
!define MUI_UNCONFIRMPAGE_TEXT_TOP "将卸载字里行间。文章、风格档案、导出文件和本机凭据会保留。如果启用了定时热点刷新，请先在应用内取消定时任务。"
!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES
!insertmacro MUI_LANGUAGE "SimpChinese"

!macro RequireClosed
  System::Call 'kernel32::OpenMutexW(i 0x100000, i 0, w "Local\ChaoShiYuJi.Desktop.7E4B25D3") p.r0'
  StrCmp $0 0 done
    System::Call 'kernel32::CloseHandle(p r0)'
    MessageBox MB_ICONEXCLAMATION|MB_OK "请先退出字里行间，再继续操作。" /SD IDOK
    Abort
  done:
!macroend

Function .onInit
  ${IfNot} ${RunningX64}
    MessageBox MB_OK "需要 64 位 Windows。" /SD IDOK
    Abort
  ${EndIf}
  !insertmacro RequireClosed
FunctionEnd

Function un.onInit
  !insertmacro RequireClosed
FunctionEnd

Section
  SetShellVarContext current
  SetOutPath "$INSTDIR"
  StrCpy $2 0
  IfFileExists "$INSTDIR\ChaoShiYuJi.exe" 0 unpack
  IfFileExists "$INSTDIR\service\RainService.exe" 0 unpack
  StrCpy $2 1
  unpack:
  File /r "..\.work\desktop\app\*"
  StrCmp $2 1 0 installed
  !include "remove-0.2.0.nsh"
  Delete "$INSTDIR\ChaoShiYuJi.exe"
  installed:
  ${GetParameters} $0
  ClearErrors
  ${GetOptions} $0 "/EXTRACT" $1
  IfErrors install
  Goto done
  install:
  WriteUninstaller "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\字里行间.lnk" "$INSTDIR\ZiLiHangJian.exe"
  CreateShortcut "$SMPROGRAMS\字里行间.lnk" "$INSTDIR\ZiLiHangJian.exe"
  StrCmp $2 1 0 registered
  Delete "$DESKTOP\潮湿雨季.lnk"
  Delete "$SMPROGRAMS\潮湿雨季.lnk"
  registered:
  WriteRegStr HKCU "${UNKEY}" "DisplayName" "字里行间"
  WriteRegStr HKCU "${UNKEY}" "DisplayVersion" "0.2.4"
  WriteRegStr HKCU "${UNKEY}" "DisplayIcon" "$INSTDIR\ZiLiHangJian.exe"
  WriteRegStr HKCU "${UNKEY}" "InstallLocation" "$INSTDIR"
  WriteRegStr HKCU "${UNKEY}" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegDWORD HKCU "${UNKEY}" "NoModify" 1
  WriteRegDWORD HKCU "${UNKEY}" "NoRepair" 1
  done:
SectionEnd

Section "Uninstall"
  SetShellVarContext current
  Delete "$DESKTOP\字里行间.lnk"
  Delete "$SMPROGRAMS\字里行间.lnk"
  DeleteRegKey HKCU "${UNKEY}"
  !include "..\.work\desktop\remove-files.nsh"
  Delete "$INSTDIR\Uninstall.exe"
  RMDir "$INSTDIR"
SectionEnd
