' Blankfire · genera los vídeos de hoy sin abrir ninguna ventana (lo usa la tarea programada de Windows).
Set sh = CreateObject("WScript.Shell")
dir = CreateObject("Scripting.FileSystemObject").GetParentFolderName(WScript.ScriptFullName)
sh.CurrentDirectory = dir
sh.Run "node make.mjs --today", 0, False
