; MD Control — integração com o Explorador do Windows
;
; O Tauri já cria a associação base (.md → MDControl.Markdown, verbo "open").
; Aqui acrescentamos:
;   - ícone próprio para os arquivos .md
;   - "Abrir com MD Control" no clique direito, mesmo quando outro programa é o predefinido
;   - presença na lista "Abrir com" (OpenWithProgids e Applications)
;   - "Novo > Documento Markdown" no clique direito numa pasta
;   - registo em RegisteredApplications, para aparecer em Definições > Aplicações predefinidas
;
; SHCTX é HKCU numa instalação "só para mim" e HKLM numa instalação "para todos".

!define MDC_PROGID "MDControl.Markdown"
!define MDC_CAPS "Software\MDControl\Capabilities"
!define MDC_REGNAME "MDControl"

!macro MDC_EXT EXT
  WriteRegStr SHCTX "Software\Classes\.${EXT}\OpenWithProgids" "${MDC_PROGID}" ""
  WriteRegStr SHCTX "${MDC_CAPS}\FileAssociations" ".${EXT}" "${MDC_PROGID}"
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\SupportedTypes" ".${EXT}" ""
  WriteRegStr SHCTX "Software\Classes\.${EXT}" "Content Type" "text/markdown"
  WriteRegStr SHCTX "Software\Classes\.${EXT}" "PerceivedType" "text"
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\.${EXT}\shell\MDControl" "" "Abrir com MD Control"
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\.${EXT}\shell\MDControl" "Icon" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"
  WriteRegStr SHCTX "Software\Classes\SystemFileAssociations\.${EXT}\shell\MDControl\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""
!macroend

!macro MDC_UNEXT EXT
  DeleteRegValue SHCTX "Software\Classes\.${EXT}\OpenWithProgids" "${MDC_PROGID}"
  DeleteRegKey /ifempty SHCTX "Software\Classes\.${EXT}\OpenWithProgids"
  DeleteRegKey SHCTX "Software\Classes\SystemFileAssociations\.${EXT}\shell\MDControl"
!macroend

!macro NSIS_HOOK_POSTINSTALL
  ; Tipo de arquivo: nome, ícone e verbo em português
  WriteRegStr SHCTX "Software\Classes\${MDC_PROGID}" "" "Documento Markdown"
  WriteRegStr SHCTX "Software\Classes\${MDC_PROGID}" "FriendlyTypeName" "Documento Markdown"
  WriteRegStr SHCTX "Software\Classes\${MDC_PROGID}\DefaultIcon" "" "$\"$INSTDIR\md-file.ico$\""
  WriteRegStr SHCTX "Software\Classes\${MDC_PROGID}\shell\open" "" "Abrir com MD Control"
  WriteRegStr SHCTX "Software\Classes\${MDC_PROGID}\shell\open" "Icon" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"

  ; Aplicação conhecida pelo Explorador
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe" "FriendlyAppName" "MD Control"
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\DefaultIcon" "" "$\"$INSTDIR\md-file.ico$\""
  WriteRegStr SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe\shell\open\command" "" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\" $\"%1$\""

  ; Aplicações predefinidas
  WriteRegStr SHCTX "${MDC_CAPS}" "ApplicationName" "MD Control"
  WriteRegStr SHCTX "${MDC_CAPS}" "ApplicationDescription" "Leitor e editor de arquivos Markdown"
  WriteRegStr SHCTX "${MDC_CAPS}" "ApplicationIcon" "$\"$INSTDIR\${MAINBINARYNAME}.exe$\",0"
  WriteRegStr SHCTX "Software\RegisteredApplications" "${MDC_REGNAME}" "${MDC_CAPS}"

  !insertmacro MDC_EXT "md"
  !insertmacro MDC_EXT "markdown"
  !insertmacro MDC_EXT "mdown"
  !insertmacro MDC_EXT "mkd"

  ; Novo > Documento Markdown
  WriteRegStr SHCTX "Software\Classes\.md\ShellNew" "NullFile" ""

  ; Avisa o Explorador para recarregar ícones e menus
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend

!macro NSIS_HOOK_PREUNINSTALL
  !insertmacro MDC_UNEXT "md"
  !insertmacro MDC_UNEXT "markdown"
  !insertmacro MDC_UNEXT "mdown"
  !insertmacro MDC_UNEXT "mkd"

  DeleteRegKey SHCTX "Software\Classes\.md\ShellNew"
  DeleteRegKey SHCTX "Software\Classes\Applications\${MAINBINARYNAME}.exe"
  DeleteRegValue SHCTX "Software\RegisteredApplications" "${MDC_REGNAME}"
  DeleteRegKey SHCTX "Software\MDControl"
!macroend

!macro NSIS_HOOK_POSTUNINSTALL
  System::Call 'shell32::SHChangeNotify(i 0x08000000, i 0, p 0, p 0)'
!macroend
