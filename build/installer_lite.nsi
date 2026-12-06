!include "MUI2.nsh"

!ifndef APP_VERSION
  !define APP_VERSION "1.0.0"
!endif
!ifndef STAGE_DIR
  !define STAGE_DIR "..\dist\lite-stage"
!endif
!ifndef OUT_FILE
  !define OUT_FILE "..\dist\REKON-BOSP-AMBULU-Setup-${APP_VERSION}-Lite.exe"
!endif

Name "REKON BOSP AMBULU"
OutFile "${OUT_FILE}"
InstallDir "$LOCALAPPDATA\Programs\REKON BOSP AMBULU"
InstallDirRegKey HKCU "Software\RekonBospAmbulu" "InstallDir"
RequestExecutionLevel user
SetCompressor /SOLID lzma
SetCompressorDictSize 32

!define MUI_ICON "icon.ico"
!define MUI_UNICON "icon.ico"
!define MUI_ABORTWARNING
!define MUI_FINISHPAGE_RUN "$INSTDIR\REKON BOSP AMBULU.exe"
!define MUI_FINISHPAGE_RUN_TEXT "Buka Aplikasi REKON BOSP AMBULU Sekarang"

!insertmacro MUI_PAGE_WELCOME
!insertmacro MUI_PAGE_DIRECTORY
!insertmacro MUI_PAGE_INSTFILES
!insertmacro MUI_PAGE_FINISH

!insertmacro MUI_UNPAGE_CONFIRM
!insertmacro MUI_UNPAGE_INSTFILES

!insertmacro MUI_LANGUAGE "Indonesian"

Section "Aplikasi Utama" SecMain
  SetOutPath "$INSTDIR"
  File /r "${STAGE_DIR}\*"

  WriteUninstaller "$INSTDIR\Uninstall.exe"

  CreateDirectory "$SMPROGRAMS\REKON BOSP AMBULU"
  CreateShortcut "$SMPROGRAMS\REKON BOSP AMBULU\REKON BOSP AMBULU.lnk" "$INSTDIR\REKON BOSP AMBULU.exe" "" "$INSTDIR\REKON BOSP AMBULU.exe" 0
  CreateShortcut "$SMPROGRAMS\REKON BOSP AMBULU\Hapus Aplikasi.lnk" "$INSTDIR\Uninstall.exe"
  CreateShortcut "$DESKTOP\REKON BOSP AMBULU.lnk" "$INSTDIR\REKON BOSP AMBULU.exe" "" "$INSTDIR\REKON BOSP AMBULU.exe" 0

  WriteRegStr HKCU "Software\RekonBospAmbulu" "InstallDir" "$INSTDIR"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RekonBospAmbulu" "DisplayName" "REKON BOSP AMBULU (40 SDN Kec. Ambulu)"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RekonBospAmbulu" "DisplayVersion" "${APP_VERSION}"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RekonBospAmbulu" "Publisher" "Operator BOSP Kecamatan Ambulu"
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RekonBospAmbulu" "UninstallString" '"$INSTDIR\Uninstall.exe"'
  WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RekonBospAmbulu" "DisplayIcon" "$INSTDIR\REKON BOSP AMBULU.exe"
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RekonBospAmbulu" "NoModify" 1
  WriteRegDWORD HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RekonBospAmbulu" "NoRepair" 1
SectionEnd

Section "Uninstall"
  ExecWait 'taskkill /F /IM "REKON BOSP AMBULU.exe" /T'
  RMDir /r "$INSTDIR"
  Delete "$DESKTOP\REKON BOSP AMBULU.lnk"
  RMDir /r "$SMPROGRAMS\REKON BOSP AMBULU"
  DeleteRegKey HKCU "Software\Microsoft\Windows\CurrentVersion\Uninstall\RekonBospAmbulu"
  DeleteRegKey HKCU "Software\RekonBospAmbulu"
SectionEnd
